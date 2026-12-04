# Lokaler Webserver fuer die Schach-Website.
# Reine Windows-Bordmittel (Windows PowerShell), kein Python, kein Node, keine Installation.
# Wird von "Start Chess.bat" gestartet und beendet sich, wenn das Fenster geschlossen wird.
#
# Zusaetzlich zur Website startet dieses Skript die Stockfish-EXE vom Desktop als
# Kindprozess und spricht UCI mit ihr. Die Seite holt Zuege und Bewertungen ueber
# die Endpunkte /api/engine, /api/search und /api/stop ab.
#
# Aufruf:
#   powershell -NoProfile -ExecutionPolicy Bypass -File server.ps1 [-Port 8811] [-EnginePath "C:\...\stockfish.exe"]

param(
    [int]$Port = 8811,
    [string]$EnginePath = ''
)

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# Grundpfade
# ---------------------------------------------------------------------------

$script:root = $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($script:root)) { $script:root = Split-Path -Parent $MyInvocation.MyCommand.Path }
$script:root = [System.IO.Path]::GetFullPath($script:root)
$script:rootPrefix = $script:root.TrimEnd('\') + '\'
$script:enginePathArgument = $EnginePath

# ---------------------------------------------------------------------------
# Zustand: Engine-Prozess und laufende Suche
# ---------------------------------------------------------------------------

$script:engine = @{
    Proc    = $null
    Writer  = $null
    Reader  = $null
    Pending = $null
    ErrTask = $null
    Name    = $null
    Path    = $null
    Error   = $null
    Threads = 0
    Hash    = 0
    UciOk   = $false
    ReadyOk = $false
    Ready   = $false
}

$script:search = @{
    Id            = 0
    Active        = $false
    Bestmove      = $null
    Info          = $null
    Error         = $null
    Started       = $null
    StopRequested = $false
    StopAt        = $null
}

$script:engineStartTimeoutMs = 20000   # Start einer 100-MB-EXE inkl. NNUE-Netz
$script:stopGraceSeconds = 5           # so lange darf "stop" brauchen, dann wird neu gestartet
$script:loopTickMs = 50                # Takt der Anfrageschleife / Engine-Ausgabe
$script:maxSearchSeconds = 120         # harte Obergrenze pro Suche

# ---------------------------------------------------------------------------
# Kennung dieser Server-Instanz
# ---------------------------------------------------------------------------

$script:appId = 'stockfish-schach-website'
$script:scriptPath = Join-Path $script:root 'server.ps1'
$script:scriptHash = $null
$script:activePort = $Port
$script:startedAt = Get-Date

# ---------------------------------------------------------------------------
# Engine-Pfad ermitteln
# ---------------------------------------------------------------------------

function Resolve-EnginePath {
    param([string]$Explicit)

    $candidates = New-Object System.Collections.Generic.List[string]

    if (-not [string]::IsNullOrWhiteSpace($Explicit)) {
        if ([System.IO.Path]::IsPathRooted($Explicit)) {
            $candidates.Add($Explicit)
        } else {
            $candidates.Add([System.IO.Path]::GetFullPath([System.IO.Path]::Combine($script:root, $Explicit)))
        }
    }

    # 1. engine-path.txt neben server.ps1 (eine Zeile, # ist Kommentar).
    $configFile = Join-Path $script:root 'engine-path.txt'
    if (Test-Path -LiteralPath $configFile -PathType Leaf) {
        foreach ($rawLine in (Get-Content -LiteralPath $configFile -ErrorAction SilentlyContinue)) {
            $line = ([string]$rawLine).Trim()
            if ([string]::IsNullOrWhiteSpace($line)) { continue }
            if ($line.StartsWith('#')) { continue }
            $line = $line.Trim([char]'"')
            if ([string]::IsNullOrWhiteSpace($line)) { continue }
            if (-not [System.IO.Path]::IsPathRooted($line)) {
                $line = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($script:root, $line))
            }
            $candidates.Add($line)
            break
        }
    }

    # 2. Pfad aus dem Nachbarprojekt "Stockfish-Schachberater" uebernehmen.
    $beraterJson = Join-Path (Split-Path -Parent $script:root) 'Stockfish-Schachberater\stockfish_path.json'
    if (Test-Path -LiteralPath $beraterJson -PathType Leaf) {
        try {
            $berater = Get-Content -LiteralPath $beraterJson -Raw | ConvertFrom-Json
            if ($berater -and $berater.stockfish_path) { $candidates.Add([string]$berater.stockfish_path) }
        } catch { }
    }

    # 3. Bekannter Desktop-Ordner und Suche nach stockfish*.exe auf dem Desktop.
    $desktop = [Environment]::GetFolderPath('Desktop')
    if ([string]::IsNullOrWhiteSpace($desktop)) { $desktop = Split-Path -Parent $script:root }
    if (-not [string]::IsNullOrWhiteSpace($desktop)) {
        $candidates.Add([System.IO.Path]::Combine($desktop, 'stockfish-windows-x86-64-universal\stockfish\stockfish-windows-x86-64-universal.exe'))

        if (Test-Path -LiteralPath $desktop -PathType Container) {
            # Erst die Ordner durchsuchen: eine vollstaendige Installation hat
            # Vorrang vor einer einzelnen EXE, die direkt auf dem Desktop liegt.
            $folders = Get-ChildItem -LiteralPath $desktop -Directory -Filter 'stockfish*' -ErrorAction SilentlyContinue
            foreach ($folder in $folders) {
                $exes = Get-ChildItem -LiteralPath $folder.FullName -Filter 'stockfish*.exe' -File -Recurse -Depth 3 -ErrorAction SilentlyContinue
                foreach ($exe in $exes) { $candidates.Add($exe.FullName) }
            }

            # EXE, die direkt auf dem Desktop liegt (ohne eigenen Ordner).
            $desktopExes = Get-ChildItem -LiteralPath $desktop -Filter 'stockfish*.exe' -File -ErrorAction SilentlyContinue
            foreach ($exe in $desktopExes) { $candidates.Add($exe.FullName) }
        }
    }

    foreach ($candidate in $candidates) {
        if ([string]::IsNullOrWhiteSpace($candidate)) { continue }
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            return (Resolve-Path -LiteralPath $candidate).ProviderPath
        }
    }

    return $null
}

# ---------------------------------------------------------------------------
# Laufende Server-Instanzen dieses Projekts
# ---------------------------------------------------------------------------
# PowerShell laedt ein Skript nur einmal. Wird server.ps1 im Betrieb geaendert,
# laeuft der alte Prozess mit dem alten Code weiter und besetzt den Port. Der
# Starter wich bisher still auf den naechsten Port aus - dann spielte man gegen
# die alte Version. Deshalb erkennt der Start jetzt Geschwisterprozesse, prueft
# ihre Version und beendet veraltete Instanzen, bevor der Port belegt wird.

function Get-ScriptHash {
    if ($script:scriptHash) { return $script:scriptHash }

    try {
        $file = Get-FileHash -LiteralPath $script:scriptPath -Algorithm SHA256 -ErrorAction Stop
        $script:scriptHash = $file.Hash.ToLowerInvariant()
    } catch {
        $script:scriptHash = ''
    }

    return $script:scriptHash
}

function Get-SiblingServers {
    $found = New-Object System.Collections.Generic.List[object]

    try {
        $procs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction Stop
    } catch {
        return $found
    }

    foreach ($proc in $procs) {
        if ([int]$proc.ProcessId -eq $PID) { continue }

        $line = [string]$proc.CommandLine
        if ([string]::IsNullOrWhiteSpace($line)) { continue }
        if ($line.IndexOf($script:scriptPath, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }

        $found.Add($proc)
    }

    return $found
}

function Get-InstanceInfo {
    param(
        [int]$ProcessId,
        [int[]]$Ports
    )

    foreach ($candidate in $Ports) {
        if (Test-FreePort $candidate) { continue }

        try {
            $request = [System.Net.HttpWebRequest]::Create("http://localhost:$candidate/api/version")
            $request.Proxy = $null
            $request.Timeout = 500
            $request.ReadWriteTimeout = 500

            $response = $request.GetResponse()
            $reader = New-Object System.IO.StreamReader($response.GetResponseStream())
            try { $text = $reader.ReadToEnd() } finally { $reader.Dispose(); $response.Close() }

            $info = $text | ConvertFrom-Json
            if (-not $info) { continue }
            if ([string]$info.app -ne $script:appId) { continue }
            if ([int]$info.pid -ne $ProcessId) { continue }

            return [pscustomobject]@{ Port = $candidate; Info = $info }
        } catch {
            # Antwortet der Prozess nicht wie die aktuelle Version, ist er veraltet.
        }
    }

    return $null
}

function Stop-ProjectInstance {
    param($Process)

    $instanceId = [int]$Process.ProcessId

    # Die Engine haengt als Kind an dem Prozess und wuerde sonst weiterlaufen.
    try {
        Get-CimInstance Win32_Process -Filter "ParentProcessId=$instanceId" -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -like '*stockfish*' } |
            ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    } catch { }

    try {
        Stop-Process -Id $instanceId -Force -ErrorAction Stop
        return $true
    } catch {
        Write-Host "  Warnung: Die alte Server-Instanz (PID $instanceId) liess sich nicht beenden: $($_.Exception.Message)" -ForegroundColor Red
        return $false
    }
}

function Resolve-ServerInstances {
    param(
        [int]$BasePort,
        [int]$MaxOffset = 20
    )

    $ports = @($BasePort..($BasePort + $MaxOffset))
    $siblings = @(Get-SiblingServers)
    if ($siblings.Count -eq 0) { return }

    $ownHash = Get-ScriptHash
    $stopped = $false

    foreach ($sibling in $siblings) {
        $instanceId = [int]$sibling.ProcessId
        $instance = Get-InstanceInfo -ProcessId $instanceId -Ports $ports

        $instanceHash = ''
        $instancePort = 0
        if ($instance) {
            $instanceHash = [string]$instance.Info.hash
            $instancePort = [int]$instance.Port
        }

        # Antwortet die Instanz mit genau diesem Skript-Hash, laeuft bereits die
        # aktuelle Version: dann keinen zweiten Server starten.
        if ($ownHash -and $instance -and $instanceHash -eq $ownHash -and $instancePort -gt 0) {
            $url = "http://localhost:$instancePort/"
            Write-Host "  Es laeuft bereits die aktuelle Version des Servers (PID $instanceId)." -ForegroundColor Yellow
            Write-Host "  Adresse: $url" -ForegroundColor Cyan
            Write-Host "  Bitte das bereits offene Serverfenster weiter verwenden." -ForegroundColor DarkGray
            Start-Process $url
            exit 0
        }

        $startText = 'unbekannt'
        try { $startText = (Get-Process -Id $instanceId -ErrorAction Stop).StartTime.ToString('HH:mm:ss') } catch { }

        if ($instancePort -gt 0) {
            Write-Host "  Veraltete Server-Instanz auf Port $instancePort gefunden (PID $instanceId, gestartet $startText) - wird beendet." -ForegroundColor Yellow
        } else {
            Write-Host "  Veraltete Server-Instanz ohne /api-Endpunkte gefunden (PID $instanceId, gestartet $startText) - wird beendet." -ForegroundColor Yellow
        }

        if (Stop-ProjectInstance -Process $sibling) { $stopped = $true }
    }

    if ($stopped) {
        # Dem beendeten Prozess Zeit geben, Registrierung und Port freizugeben.
        $deadline = (Get-Date).AddSeconds(8)
        while ((Get-Date) -lt $deadline -and -not (Test-FreePort $BasePort)) {
            Start-Sleep -Milliseconds 250
        }

        if (Test-FreePort $BasePort) {
            Write-Host "  Port $BasePort ist wieder frei." -ForegroundColor DarkGray
        } else {
            Write-Host "  Port $BasePort ist noch belegt - es wird der naechste freie Port verwendet." -ForegroundColor Yellow
        }
    }
}

# ---------------------------------------------------------------------------
# UCI-Kommunikation
# ---------------------------------------------------------------------------

function Send-EngineLine {
    param([string]$Line)

    $state = $script:engine
    if (-not $state.Proc -or -not $state.Writer) { return $false }
    if ($state.Proc.HasExited) { return $false }

    try {
        $state.Writer.WriteLine($Line)
        return $true
    } catch {
        $state.Error = "Befehl konnte nicht an die EXE gesendet werden: $($_.Exception.Message)"
        return $false
    }
}

function Stop-EngineProcess {
    $state = $script:engine
    $proc = $state.Proc

    $state.Proc = $null
    $state.Writer = $null
    $state.Reader = $null
    $state.Pending = $null
    $state.ErrTask = $null
    $state.Ready = $false
    $state.UciOk = $false
    $state.ReadyOk = $false
    $state.Threads = 0
    $state.Hash = 0

    if ($script:search.Active) {
        $script:search.Active = $false
        $script:search.Bestmove = $null
    }

    if ($proc) {
        try { if (-not $proc.HasExited) { $proc.Kill() } } catch { }
        try { $proc.WaitForExit(3000) | Out-Null } catch { }
        try { $proc.Dispose() } catch { }
    }
}

function Complete-EngineExit {
    $state = $script:engine

    $message = 'Die Stockfish-EXE wurde beendet.'
    if ($state.ErrTask -and $state.ErrTask.IsCompleted) {
        try {
            $stderr = [string]$state.ErrTask.Result
            if (-not [string]::IsNullOrWhiteSpace($stderr)) {
                $firstLine = (($stderr.Trim() -split "`r?`n") | Select-Object -First 1)
                if (-not [string]::IsNullOrWhiteSpace($firstLine)) { $message = "$message $firstLine" }
            }
        } catch { }
    }

    $state.Ready = $false
    $state.Error = $message
    $state.Pending = $null

    if ($script:search.Active) {
        $script:search.Active = $false
        $script:search.Error = $message
    }
}

function Process-EngineLine {
    param([string]$Line)

    if ([string]::IsNullOrWhiteSpace($Line)) { return }
    $trim = $Line.Trim()

    if ($trim -eq 'uciok') { $script:engine.UciOk = $true; return }
    if ($trim -eq 'readyok') { $script:engine.ReadyOk = $true; return }

    if ($trim.StartsWith('id name ')) {
        $name = $trim.Substring(8).Trim()
        if ($name) { $script:engine.Name = $name }
        return
    }

    if ($trim.StartsWith('bestmove')) {
        $parts = $trim.Split(' ', [System.StringSplitOptions]::RemoveEmptyEntries)
        $move = ''
        if ($parts.Length -ge 2) { $move = $parts[1] }
        $script:search.Active = $false
        $script:search.Bestmove = $move
        $script:search.StopRequested = $false
        $script:search.StopAt = $null
        return
    }

    if ($trim.StartsWith('info')) {
        # "info string ..." und Zeilen ohne Bewertung sind fuer die Anzeige unbrauchbar.
        if ($trim -match '\bstring\b') { return }

        $depthMatch = [regex]::Match($trim, '\bdepth (\d+)')
        if (-not $depthMatch.Success) { return }

        $scoreMatch = [regex]::Match($trim, '\bscore (cp|mate) (-?\d+)')
        if (-not $scoreMatch.Success) { return }

        $multipvMatch = [regex]::Match($trim, '\bmultipv (\d+)')
        if ($multipvMatch.Success -and [int]$multipvMatch.Groups[1].Value -ne 1) { return }

        $nodes = [long]0
        $nodesMatch = [regex]::Match($trim, '\bnodes (\d+)')
        if ($nodesMatch.Success) { $nodes = [long]$nodesMatch.Groups[1].Value }

        $script:search.Info = @{
            depth      = [int]$depthMatch.Groups[1].Value
            nodes      = $nodes
            scoreType  = $scoreMatch.Groups[1].Value
            scoreValue = [int]$scoreMatch.Groups[2].Value
        }
    }
}

function Update-EngineOutput {
    $state = $script:engine
    if (-not $state.Proc -or -not $state.Reader -or -not $state.Pending) { return }

    $processed = 0
    while ($state.Pending -and $state.Pending.IsCompleted) {
        $line = $null
        try { $line = $state.Pending.Result } catch { $line = $null }
        $state.Pending = $null

        if ($null -eq $line) {
            Complete-EngineExit
            return
        }

        Process-EngineLine -Line $line

        $state = $script:engine
        if (-not $state.Proc -or $state.Proc.HasExited -or -not $state.Reader) { return }

        try {
            $state.Pending = $state.Reader.ReadLineAsync()
        } catch {
            Complete-EngineExit
            return
        }

        $processed += 1
        # Nicht die ganze Anfrageschleife mit Engine-Zeilen blockieren.
        if ($processed -ge 500) { return }
    }
}

function Wait-EngineFlag {
    param(
        [ValidateSet('UciOk', 'ReadyOk')]
        [string]$Key,
        [int]$TimeoutMs
    )

    $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
    while ((Get-Date) -lt $deadline) {
        Update-EngineOutput
        if ($script:engine[$Key]) { return $true }
        if (-not $script:engine.Proc -or $script:engine.Proc.HasExited) { return $false }
        Start-Sleep -Milliseconds 15
    }
    return $false
}

function Start-EngineProcess {
    $state = $script:engine

    if ($state.Proc -and -not $state.Proc.HasExited) {
        if ($state.Ready) { return $true }
        Stop-EngineProcess
    }
    if ($state.Proc) { Stop-EngineProcess }

    $path = $state.Path
    if ($path -and -not (Test-Path -LiteralPath $path -PathType Leaf)) { $path = $null }
    if (-not $path) { $path = Resolve-EnginePath -Explicit $script:enginePathArgument }

    if (-not $path) {
        $state.Path = $null
        $state.Error = 'Die Stockfish-EXE wurde nicht gefunden. Trage den Pfad in engine-path.txt ein.'
        return $false
    }

    $state.Path = $path
    $state.Name = $null
    $state.Error = $null
    $state.UciOk = $false
    $state.ReadyOk = $false
    $state.Ready = $false

    try {
        $psi = New-Object System.Diagnostics.ProcessStartInfo
        $psi.FileName = $path
        $psi.WorkingDirectory = Split-Path -Parent $path
        $psi.UseShellExecute = $false
        $psi.CreateNoWindow = $true
        $psi.RedirectStandardInput = $true
        $psi.RedirectStandardOutput = $true
        $psi.RedirectStandardError = $true
        $utf8 = New-Object System.Text.UTF8Encoding($false)
        $psi.StandardOutputEncoding = $utf8
        $psi.StandardErrorEncoding = $utf8

        $proc = New-Object System.Diagnostics.Process
        $proc.StartInfo = $psi
        if (-not $proc.Start()) { throw 'Process.Start() hat false zurueckgegeben.' }
    } catch {
        $state.Error = "Die Stockfish-EXE konnte nicht gestartet werden: $($_.Exception.Message)"
        return $false
    }

    $state.Proc = $proc
    $state.Writer = $proc.StandardInput
    $state.Reader = $proc.StandardOutput
    $state.Writer.AutoFlush = $true

    try { $state.ErrTask = $proc.StandardError.ReadToEndAsync() } catch { $state.ErrTask = $null }
    try { $state.Pending = $proc.StandardOutput.ReadLineAsync() } catch { $state.Pending = $null }

    if (-not (Send-EngineLine 'uci')) {
        $state.Error = 'Die Stockfish-EXE hat den UCI-Befehl nicht angenommen.'
        Stop-EngineProcess
        return $false
    }

    if (-not (Wait-EngineFlag -Key 'UciOk' -TimeoutMs $script:engineStartTimeoutMs)) {
        $state.Error = 'Die Stockfish-EXE hat nicht auf "uci" geantwortet.'
        Stop-EngineProcess
        return $false
    }

    $threads = [Math]::Max(1, [Math]::Min(4, [Environment]::ProcessorCount))
    $hash = 256
    Send-EngineLine "setoption name Threads value $threads" | Out-Null
    Send-EngineLine "setoption name Hash value $hash" | Out-Null
    $state.Threads = $threads
    $state.Hash = $hash
    $state.ReadyOk = $false
    Send-EngineLine 'isready' | Out-Null

    if (-not (Wait-EngineFlag -Key 'ReadyOk' -TimeoutMs $script:engineStartTimeoutMs)) {
        $state.Error = 'Die Stockfish-EXE hat nicht auf "isready" geantwortet.'
        Stop-EngineProcess
        return $false
    }

    $state.Ready = $true
    $state.Error = $null

    $label = $state.Name
    if (-not $label) { $label = 'Stockfish (EXE)' }
    Write-Host "  Engine bereit: $label" -ForegroundColor Green
    Write-Host "  Threads: $threads, Hash: $hash MB" -ForegroundColor DarkGray

    return $true
}

function Ensure-Engine {
    $state = $script:engine

    if ($state.Ready -and $state.Proc -and -not $state.Proc.HasExited) { return $true }
    if ($state.Proc) { Stop-EngineProcess }

    return (Start-EngineProcess)
}

# ---------------------------------------------------------------------------
# Suche steuern
# ---------------------------------------------------------------------------

function Start-EngineSearch {
    param(
        [string]$Fen,
        [int]$Depth
    )

    $fenPattern = '^[rnbqkpRNBQKP1-8]+(/[rnbqkpRNBQKP1-8]+){7} [wb] (-|[KQkq]{1,4}) (-|[a-h][36])( \d+ \d+)?$'
    if ($Fen -notmatch $fenPattern) {
        return @{ ok = $false; error = 'Ungueltige Stellung (FEN).' }
    }

    if (-not (Ensure-Engine)) {
        return @{ ok = $false; error = $script:engine.Error }
    }

    if ($script:search.Active) {
        return @{ ok = $false; busy = $true }
    }

    if ($Depth -lt 1) { $Depth = 1 }
    if ($Depth -gt 40) { $Depth = 40 }

    $script:search.Id += 1
    $script:search.Active = $true
    $script:search.Bestmove = $null
    $script:search.Info = $null
    $script:search.Error = $null
    $script:search.StopRequested = $false
    $script:search.StopAt = $null
    $script:search.Started = Get-Date

    if (-not (Send-EngineLine "position fen $Fen") -or -not (Send-EngineLine "go depth $Depth")) {
        $script:search.Active = $false
        $message = $script:engine.Error
        if (-not $message) { $message = 'Die Suche konnte nicht gestartet werden.' }
        return @{ ok = $false; error = $message }
    }

    return @{ ok = $true; id = $script:search.Id }
}

function Stop-EngineSearch {
    if (-not $script:search.Active) { return @{ ok = $true } }

    if (-not $script:search.StopRequested) {
        $script:search.StopRequested = $true
        $script:search.StopAt = Get-Date
        Send-EngineLine 'stop' | Out-Null
    }

    return @{ ok = $true }
}

function Get-SearchPayload {
    $s = $script:search
    return @{
        active   = $s.Active
        id       = $s.Id
        bestmove = $s.Bestmove
        info     = $s.Info
        error    = $s.Error
    }
}

function Update-SearchTimeouts {
    $s = $script:search
    if (-not $s.Active) { return }

    $now = Get-Date

    if ($s.StopRequested) {
        # Notausgang: reagiert die Engine nicht auf "stop", wird sie beendet und
        # beim naechsten Zug neu gestartet. Damit kann ein spaet eintreffendes
        # "bestmove" nicht faelschlich einer neuen Suche zugeordnet werden.
        if ($s.StopAt -and ($now - $s.StopAt).TotalSeconds -gt $script:stopGraceSeconds) {
            Stop-EngineProcess
            $script:search.Error = 'Die Stockfish-EXE reagiert nicht mehr. Bitte "Neue Partie" waehlen.'
        }
        return
    }

    if ($s.Started -and ($now - $s.Started).TotalSeconds -gt $script:maxSearchSeconds) {
        $s.StopRequested = $true
        $s.StopAt = $now
        Send-EngineLine 'stop' | Out-Null
    }
}

# ---------------------------------------------------------------------------
# HTTP-Hilfen
# ---------------------------------------------------------------------------

function Write-Json {
    param(
        $Response,
        $Payload,
        [int]$Status = 200
    )

    $json = $Payload | ConvertTo-Json -Depth 8 -Compress
    if ([string]::IsNullOrWhiteSpace($json)) { $json = '{}' }

    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)

    try {
        $Response.StatusCode = $Status
        $Response.ContentType = 'application/json; charset=utf-8'
        $Response.Headers['Cache-Control'] = 'no-store'
        $Response.ContentLength64 = $bytes.Length
        $Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
        # Browser hat die Verbindung abgebrochen (z. B. Neuladen) - kein Grund fuer eine Fehlermeldung.
    }
}

function Read-JsonBody {
    param($Request)

    try {
        $reader = New-Object System.IO.StreamReader($Request.InputStream, [System.Text.Encoding]::UTF8)
        try { $text = $reader.ReadToEnd() } finally { $reader.Dispose() }
    } catch {
        return $null
    }

    if ([string]::IsNullOrWhiteSpace($text)) { return $null }

    try { return ($text | ConvertFrom-Json) } catch { return $null }
}

# API-Vertrag (JSON, UTF-8, nur localhost):
#   GET  /api/engine  -> { available, name, path, threads, hash, error }
#   POST /api/search  { fen, depth } -> { ok, id } | { ok: false, busy: true } | { ok: false, error }
#   GET  /api/search  -> { active, id, bestmove, info: { depth, nodes, scoreType, scoreValue }, error }
#   POST /api/stop    -> { ok }
function Invoke-ApiRequest {
    param($Context)

    $request = $Context.Request
    $response = $Context.Response
    $route = $request.Url.AbsolutePath.TrimEnd('/').ToLowerInvariant()
    $method = $request.HttpMethod.ToUpperInvariant()

    switch ($route) {
        '/api/version' {
            if ($method -ne 'GET') {
                Write-Json -Response $response -Payload @{ ok = $false; error = 'Nur GET erlaubt.' } -Status 405
                return
            }

            # Dient dem eigenen Starter zur Erkennung laufender Instanzen.
            Write-Json -Response $response -Payload @{
                ok      = $true
                app     = $script:appId
                pid     = $PID
                port    = $script:activePort
                root    = $script:root
                hash    = (Get-ScriptHash)
                started = $script:startedAt.ToString('o')
            }
            return
        }

        '/api/engine' {
            if ($method -ne 'GET') {
                Write-Json -Response $response -Payload @{ ok = $false; error = 'Nur GET erlaubt.' } -Status 405
                return
            }

            $available = Ensure-Engine
            $state = $script:engine

            $name = 'Stockfish (EXE)'
            if ($state.Name) { $name = $state.Name }

            $errorText = $null
            if (-not $available) {
                $errorText = $state.Error
                if (-not $errorText) { $errorText = 'Die Stockfish-EXE ist nicht verfuegbar.' }
            }

            Write-Json -Response $response -Payload @{
                available = $available
                name      = $name
                path      = $state.Path
                threads   = $state.Threads
                hash      = $state.Hash
                error     = $errorText
            }
            return
        }

        '/api/search' {
            if ($method -eq 'POST') {
                $body = Read-JsonBody -Request $request
                if (-not $body) {
                    Write-Json -Response $response -Payload @{ ok = $false; error = 'Kein gueltiger JSON-Body.' } -Status 400
                    return
                }

                $fen = [string]$body.fen
                $depth = 18
                if ($null -ne $body.depth) {
                    $parsedDepth = 0
                    if (-not [int]::TryParse([string]$body.depth, [ref]$parsedDepth)) {
                        Write-Json -Response $response -Payload @{ ok = $false; error = 'Ungueltige Suchtiefe.' } -Status 400
                        return
                    }
                    $depth = $parsedDepth
                }

                $result = Start-EngineSearch -Fen $fen -Depth $depth
                Write-Json -Response $response -Payload $result
                return
            }

            Write-Json -Response $response -Payload (Get-SearchPayload)
            return
        }

        '/api/stop' {
            Write-Json -Response $response -Payload (Stop-EngineSearch)
            return
        }

        default {
            Write-Json -Response $response -Payload @{ ok = $false; error = 'Unbekannter Endpunkt.' } -Status 404
            return
        }
    }
}

# ---------------------------------------------------------------------------
# Anfragen beantworten
# ---------------------------------------------------------------------------

$script:mime = @{
    '.html' = 'text/html; charset=utf-8'
    '.htm'  = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'text/javascript; charset=utf-8'
    '.mjs'  = 'text/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.wasm' = 'application/wasm'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.ico'  = 'image/x-icon'
    '.md'   = 'text/plain; charset=utf-8'
    '.txt'  = 'text/plain; charset=utf-8'
}

function Serve-Request {
    param($Context)

    $request = $Context.Request
    $response = $Context.Response

    # Vor jeder Antwort die Ausgabe der Engine abholen, damit weder der
    # Pipe-Puffer volllaeuft noch eine fertige Suche liegen bleibt.
    Update-EngineOutput
    Update-SearchTimeouts

    if ($request.Url.AbsolutePath.StartsWith('/api/', [System.StringComparison]::OrdinalIgnoreCase)) {
        Invoke-ApiRequest -Context $Context
        return
    }

    $status = 200
    $contentType = 'text/plain; charset=utf-8'
    $bytes = $null

    try {
        $relative = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath).TrimStart('/')
        if ([string]::IsNullOrWhiteSpace($relative)) { $relative = 'index.html' }

        $candidate = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($script:root, $relative.Replace('/', '\')))

        if (-not $candidate.StartsWith($script:rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            $status = 403
            $bytes = [System.Text.Encoding]::UTF8.GetBytes('Zugriff verweigert.')
        } elseif (Test-Path -LiteralPath $candidate -PathType Container) {
            $candidate = [System.IO.Path]::Combine($candidate, 'index.html')
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                $bytes = [System.IO.File]::ReadAllBytes($candidate)
                $contentType = $script:mime['.html']
            } else {
                $status = 404
                $bytes = [System.Text.Encoding]::UTF8.GetBytes('Nicht gefunden.')
            }
        } elseif (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
            $status = 404
            $bytes = [System.Text.Encoding]::UTF8.GetBytes("Nicht gefunden: $relative")
        } else {
            $extension = [System.IO.Path]::GetExtension($candidate).ToLowerInvariant()
            if ($script:mime.ContainsKey($extension)) { $contentType = $script:mime[$extension] }
            $bytes = [System.IO.File]::ReadAllBytes($candidate)
        }
    } catch {
        $status = 500
        $contentType = 'text/plain; charset=utf-8'
        $bytes = [System.Text.Encoding]::UTF8.GetBytes("Serverfehler: $($_.Exception.Message)")
    }

    try {
        $response.StatusCode = $status
        $response.ContentType = $contentType
        $response.Headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        # Erlaubt spaeter auch mehrthreadige Stockfish-Builds (SharedArrayBuffer).
        $response.Headers['Cross-Origin-Opener-Policy'] = 'same-origin'
        $response.Headers['Cross-Origin-Embedder-Policy'] = 'require-corp'

        if ($bytes) { $response.ContentLength64 = $bytes.Length }
        if ($request.HttpMethod -ne 'HEAD' -and $bytes) {
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        }
    } catch {
        # Browser hat die Verbindung abgebrochen (z. B. Neuladen) - Server laeuft weiter.
    }
}

# ---------------------------------------------------------------------------
# Port finden
# ---------------------------------------------------------------------------

function Test-FreePort {
    param([int]$Candidate)

    $probe = $null
    try {
        $probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Candidate)
        $probe.Start()
        $probe.Stop()
        return $true
    } catch {
        if ($probe) { try { $probe.Stop() } catch { } }
        return $false
    }
}

# Hash der beim Start geladenen Fassung festschreiben (nicht spaeter von der
# Datei lesen - die kann inzwischen geaendert sein).
$null = Get-ScriptHash

# Zuerst veraltete Instanzen dieses Projekts beenden, damit die aktuelle
# Version den dokumentierten Port bekommt statt still auf einen Ersatzport
# auszuweichen.
Resolve-ServerInstances -BasePort $Port -MaxOffset 20

$listener = $null
$startPort = $Port
$candidates = @($startPort..($startPort + 20))

foreach ($candidate in $candidates) {
    # Direkt nach dem Beenden einer alten Instanz braucht der Wunschport
    # manchmal einen Moment; deshalb dort mehrfach versuchen.
    $attempts = 1
    if ($candidate -eq $startPort) { $attempts = 6 }

    for ($attempt = 0; $attempt -lt $attempts; $attempt++) {
        if (-not (Test-FreePort $candidate)) { break }

        $tryListener = New-Object System.Net.HttpListener
        $tryListener.Prefixes.Add("http://localhost:$candidate/")
        try {
            $tryListener.Start()
            $listener = $tryListener
            $Port = $candidate
            $script:activePort = $Port
            break
        } catch {
            try { $tryListener.Close() } catch { }
            Start-Sleep -Milliseconds 400
        }
    }

    if ($listener) { break }
}

if (-not $listener) {
    Write-Host ""
    Write-Host "FEHLER: Kein freier Port zwischen $startPort und $($startPort + 20) gefunden." -ForegroundColor Red
    Write-Host "Bitte andere Programme schliessen und erneut starten."
    Write-Host ""
    Read-Host "Enter zum Beenden"
    exit 1
}

if ($Port -ne $startPort) {
    Write-Host "  Hinweis: Port $startPort war belegt, deshalb laeuft der Server auf $Port." -ForegroundColor Yellow
}

# ---------------------------------------------------------------------------
# Start
# ---------------------------------------------------------------------------

$script:engine.Path = Resolve-EnginePath -Explicit $script:enginePathArgument

$url = "http://localhost:$Port/"

Write-Host ""
Write-Host "  Schach gegen Stockfish" -ForegroundColor Cyan
Write-Host "  Adresse: $url" -ForegroundColor Cyan
if ($script:engine.Path) {
    Write-Host "  Engine:  $($script:engine.Path)" -ForegroundColor DarkGray
} else {
    Write-Host "  Engine:  keine Stockfish-EXE gefunden (engine-path.txt anpassen)" -ForegroundColor Yellow
}
Write-Host ""
Write-Host "  Dieses Fenster offen lassen, solange gespielt wird."
Write-Host "  Fenster schliessen beendet Server und Engine."
Write-Host ""

Start-Process $url

try {
    while ($listener.IsListening) {
        $context = $null
        $task = $null

        # Auf Anfragen warten und dabei alle 50 ms die Engine-Ausgabe abholen.
        while ($listener.IsListening) {
            if (-not $task) {
                try { $task = $listener.GetContextAsync() } catch { break }
            }

            $ready = $false
            try {
                $ready = $task.Wait($script:loopTickMs)
            } catch {
                if (-not $listener.IsListening) { break }
                $task = $null
                continue
            }

            Update-EngineOutput
            Update-SearchTimeouts

            if ($ready) {
                try { $context = $task.Result } catch { $context = $null }
                break
            }
        }

        if (-not $context) { break }

        try {
            Serve-Request -Context $context
        } catch {
            Write-Host "  Anfrage-Fehler: $($_.Exception.Message)" -ForegroundColor DarkYellow
            try {
                $bytes = [System.Text.Encoding]::UTF8.GetBytes("Serverfehler: $($_.Exception.Message)")
                $context.Response.StatusCode = 500
                $context.Response.ContentType = 'text/plain; charset=utf-8'
                $context.Response.ContentLength64 = $bytes.Length
                $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
            } catch { }
        } finally {
            try { $context.Response.Close() } catch { }
        }
    }
} catch {
    if ($_.Exception.Message -notmatch 'der Thread wurde abgebrochen|Thread was being aborted|abgebrochen') {
        Write-Host ""
        Write-Host "Serverfehler: $($_.Exception.Message)" -ForegroundColor Red
        Read-Host "Enter zum Beenden"
    }
} finally {
    Stop-EngineProcess
    try { if ($listener.IsListening) { $listener.Stop() } } catch { }
    try { $listener.Close() } catch { }
}
