# Schach gegen Stockfish – Anleitung

Diese Website läuft komplett auf deinem PC. Als Gegner spielt **deine eigene
Stockfish-EXE vom Desktop**: Der kleine lokale Server (`server.ps1`) startet sie
als Kindprozess und schickt ihr die Züge über das UCI-Protokoll. Ist keine EXE
auffindbar, springt automatisch die eingebaute WebAssembly-Version ein.

Es wird nichts aus dem Internet geladen – kein CDN, keine API, kein Cloud-Dienst.

---

## 1. Starten

### Der richtige Weg: Doppelklick auf `Start Chess.bat`

1. Öffne den Ordner `Stockfish-Schach-Website` auf dem Desktop.
2. Doppelklick auf **`Start Chess.bat`**.
3. Ein kleines schwarzes Fenster öffnet sich, startet den lokalen Server und öffnet
   die Seite automatisch in deinem Standardbrowser (Standardadresse
   `http://localhost:8811/`; die tatsächlich verwendete steht im Fenster).
4. **Das schwarze Fenster offen lassen**, solange du spielst. Es beherbergt sowohl den
   Server als auch die Stockfish-EXE. Schließt du es, werden beide beendet.

Der **Browser-Tab** lässt sich dagegen jederzeit schließen: Server und Stockfish-EXE
laufen im schwarzen Fenster weiter, eine laufende Suche wird dabei abgebrochen, und die
Seite ist sofort wieder da – allerdings mit einer neuen Partie, denn gespeichert wird nichts.
Zwei gleichzeitig offene Tabs teilen sich dieselbe Engine: Das Öffnen des zweiten unterbricht
die Suche des ersten, gespielt wird also in einem Tab; das Schließen des einen stoppt auch eine
laufende Suche des anderen.

Wird das Fenster während einer Partie geschlossen, ist die Partie verloren: Die offene Seite
zeigt unter dem Brett ein „Engine-Problem: …“ (beim Rechnen sofort, sonst mit dem nächsten
Zug), deine Züge werden nicht mehr beantwortet, und ein Neuladen der Adresse schlägt fehl.
Herunterfahren und Neustart beenden Server und EXE – danach wieder `Start Chess.bat` starten.
Im Standby bzw. Ruhezustand werden beide nur pausiert und laufen nach dem Aufwachen weiter;
eine Suche, die den Standby überdauert, endet an ihrer Zeitgrenze (120 Sekunden lokal,
5 Minuten online).

Gespielt wird immer über die Adresse, die im schwarzen Fenster steht: Ist 8811 belegt, ist es
eine zwischen 8812 und 8831. Die Online-Fassung (siehe `README.md`) hat kein Serverfenster:
Dort läuft die Engine im Browser-Tab selbst und endet mit ihm.

Es wird nichts installiert: Der Server ist ein kleines PowerShell-Skript
(`server.ps1`) und nutzt nur Windows-Bordmittel. **Python und Node.js sind nicht nötig.**

Das Fenster zeigt beim Start, welche Engine gefunden wurde:

```
  Schach gegen Stockfish
  Adresse: http://localhost:8811/
  Engine:  C:\Users\...\stockfish-windows-x86-64-universal.exe
```

### Kann ich stattdessen `index.html` doppelklicken?

Ausprobieren kannst du es, aber in **Chrome, Edge und Firefox funktioniert es nicht** –
und zwar nicht wegen dieser Website, sondern wegen der Browser-Sicherheitsregeln:

* Eine mit `file://` geöffnete Seite darf aus Sicherheitsgründen **keine
  JavaScript-Module/Web-Worker starten** und keine Verbindung zur lokalen
  Engine-Schnittstelle aufbauen.
* Genau das braucht die Engine-Anbindung aber (Worker bzw. `/api/…`).

Deshalb zeigt die Seite bei `file://` einen deutlichen Hinweis an. Sobald sie über
`http://localhost` läuft (also über `Start Chess.bat`), ist der Hinweis weg und alles
funktioniert. Kurz gesagt:

| Startart | Ergebnis |
| --- | --- |
| Doppelklick auf `Start Chess.bat` | ✅ funktioniert in Chrome, Edge, Firefox |
| Doppelklick auf `index.html` | ❌ Browser blockiert Module/Engine-Schnittstelle (Hinweis wird angezeigt) |

---

## 2. Welche Engine spielt?

### Standard: deine Stockfish-EXE

`server.ps1` sucht beim Start in dieser Reihenfolge nach einer Engine:

1. der mit `-EnginePath` übergebene Pfad (falls angegeben – er geht `engine-path.txt` vor),
2. der Pfad in **`engine-path.txt`** (eine Zeile, relativ oder absolut),
3. der Pfad aus `Stockfish-Schachberater\stockfish_path.json` (falls vorhanden),
4. `Desktop\stockfish-windows-x86-64-universal\stockfish\stockfish-windows-x86-64-universal.exe`,
5. eine Suche nach `stockfish*.exe` auf dem Desktop – erst in `Desktop\stockfish*`-Ordnern
   (eine vollständige Installation hat Vorrang), dann als lose Datei direkt auf dem Desktop.

Die gefundene EXE wird als Kindprozess gestartet und über UCI gesteuert. Die Seite
holt sich Züge und Bewertungen über `http://localhost:<Port>/api/…`.

Unter dem Brett steht dann zum Beispiel:

> Stockfish 19 (deine EXE) ist bereit – alle Züge werden lokal berechnet.

Fährst du mit der Maus über diese Zeile, zeigt der Tooltip den vollen Pfad der EXE.

### Andere EXE verwenden

Öffne `engine-path.txt` mit einem Texteditor und trage den gewünschten Pfad ein,
zum Beispiel:

```
C:\Users\DeinName\Desktop\stockfish-windows-x86-64-universal\stockfish\stockfish-windows-x86-64-universal.exe
```

Danach `Start Chess.bat` neu starten. Alternativ kannst du den Pfad direkt übergeben:

```
powershell -NoProfile -ExecutionPolicy Bypass -File server.ps1 -EnginePath "D:\Tools\stockfish.exe"
```

### Fallback: eingebaute WebAssembly-Engine

Wird keine EXE gefunden (oder lässt sie sich nicht starten), nutzt die Seite
`engine/stockfish-19-lite-single.js` samt `.wasm` im Browser. Unter dem Brett steht
dann, warum die EXE nicht verwendet wurde:

> Die Stockfish-EXE konnte nicht verwendet werden: … Es läuft die eingebaute
> WebAssembly-Version.

Die Seite bleibt so auch dann spielbar, wenn die EXE verschoben oder gelöscht wurde.

### Auf einem anderen PC

Das Projekt läuft auf Windows 10/11 ohne Installation. **Ohne Stockfish-EXE spielt die
eingebaute WebAssembly-Engine** – es muss also nichts heruntergeladen werden, damit die
Seite funktioniert. Wer die stärkere EXE will, legt den Stockfish-Ordner so auf den Desktop,
dass sein Name mit `stockfish` beginnt (dann wird er automatisch gefunden), oder trägt den
Pfad in `engine-path.txt` ein. Ein Ordner mit anderem Namen wird nicht automatisch
gefunden – dafür ist der Eintrag in `engine-path.txt` da. Ein relativer Pfad dort gilt ab
dem Projektordner; so lässt sich der ganze Ordner samt Engine kopieren. Ein
`engine-path.txt`, das noch auf den Pfad eines anderen PCs zeigt, wird einfach ignoriert.

### Technische Details

* Die EXE läuft mit **maximal 4 Threads** und **256 MB Hash** (bei weniger Kernen
  entsprechend weniger Threads) und spielt in voller Stärke.
* Die Suche endet bei der eingestellten **Suchtiefe**; nach spätestens 120 Sekunden
  wird sie vom Server abgebrochen, damit nie dauerhaft CPU belegt wird.
* Beim Schließen des Serverfensters endet die EXE mit: Sie liest ihre Befehle vom Server
  und bricht ab, wenn diese Verbindung wegfällt. Ein hängender Prozess wird dabei nicht
  aktiv beendet.
* Ein PowerShell-Prozess behält das Skript im Speicher, das er beim Start geladen
  hat. Deshalb prüft jeder Start, ob noch eine ältere Instanz läuft: veraltete
  Instanzen werden beendet, damit die aktuelle Fassung den Port bekommt. Läuft
  bereits genau diese Fassung, startet der Starter keinen zweiten Server, sondern
  öffnet nur deren Adresse erneut – sie kann auch 8812–8831 sein.

---

## 3. Spielen

1. **Seite abwarten:** Unter dem Brett steht zunächst „Engine wird geladen …“.
   Beim ersten Laden startet der Server die EXE (je nach PC ein bis drei Sekunden).
   Sobald dort „… ist bereit“ steht, kann es losgehen.
2. **Seite wählen** – Feld „Stockfish spielt“:
   * **Schwarz** (Standard): Du spielst Weiß und machst den ersten Zug.
   * **Weiß**: Stockfish eröffnet automatisch, du spielst Schwarz.
   Ein Wechsel startet sofort eine neue Partie.
3. **Ziehen:** Figur anklicken (oder mit der Maus ziehen) – die möglichen Zielfelder
   erscheinen als Punkte, bei Schlagzügen als Ring. Zielfeld anklicken, fertig.
4. **Stockfish antwortet automatisch**, sobald es am Zug ist. Währenddessen steht im
   Status „Stockfish rechnet …“, die Engine-Zeile darunter zeigt Tiefe, Bewertung und
   Knotenzahl, und das Brett ist gesperrt – es können also nicht versehentlich mehrere
   Engine-Züge gleichzeitig starten.
5. **Suchtiefe** mit dem Schieberegler einstellen (Standard **18**, Bereich 1–30).
   Höher = stärker, aber langsamer. Die Einstellung gilt ab dem nächsten Engine-Zug.
   Mit der echten EXE ist Tiefe 18 meist in deutlich unter einer Sekunde erreicht –
   höhere Tiefen sind also problemlos spielbar.
6. **Zug zurücknehmen** nimmt deinen letzten Zug *und* die Antwort von Stockfish zurück,
   sodass du wieder am Zug bist.
7. **Neue Partie** setzt das Brett zurück und lässt Stockfish – falls es Weiß spielt –
   sofort eröffnen.
8. **Farbschema** unter „Darstellung“ wählen: sechs Themes von „Mitternacht“ über
   „Tageslicht“ und „Sandstein“ bis „Ozean“, „Wald“ und „Samt“. Alternativ folgt
   „Automatisch (System)“ dem hellen bzw. dunklen System-Theme (hell: Tageslicht,
   dunkel: Mitternacht) und wechselt mit, sobald Windows oder der Browser das
   Farbschema ändert. Die Wahl gilt sofort für Oberfläche und Brett und wird lokal
   auf diesem Gerät gespeichert.

### Was die Anzeigen bedeuten

* **Status:** „Weiß/Schwarz ist am Zug“, „Schach – …“, „Matt – … gewinnt“ oder ein
  Remis-Grund (Patt, dreifache Stellungswiederholung, 50-Züge-Regel,
  unzureichendes Material).
* **Zugliste:** alle Züge in Schachnotation (SAN), der letzte Zug ist hervorgehoben.
* **Engine-Zeile:** aktuelle Suchtiefe, Bewertung aus Weiß-Sicht (z. B. `+0,35`) und
  Anzahl der berechneten Stellungen.

### Regeln

Alle normalen Schachregeln sind aktiv: Rochade (auch die lange), en passant,
Umwandlung mit Figurenauswahl (Dialog erscheint automatisch), Schach, Matt und Remis.
Illegale Züge lassen sich gar nicht erst ausführen.

---

## 4. Funktioniert es komplett offline?

**Ja.** Die Seite lädt ausschließlich Dateien aus diesem Ordner und spricht nur mit
dem lokalen Server auf `localhost`:

* keine CDN-Links, keine Web-Fonts, keine externen Skripte,
* Engine (EXE bzw. `.js` + `.wasm`), Brett-Darstellung, Figuren-Grafiken und Regeln
  liegen lokal.

Du kannst also WLAN/Internet abschalten und trotzdem spielen. Nur der lokale Server
muss laufen – der braucht kein Netzwerk.

---

## 5. Dateien im Projekt

```
index.html                      Einstiegspunkt der Seite
Start Chess.bat                 Ein-Klick-Starter (Windows)
server.ps1                      lokaler Server + UCI-Brücke zur Stockfish-EXE
engine-path.txt                 Pfad zur verwendeten Stockfish-EXE
css/app.css                     Aussehen der Seite
js/main.js                      Ablaufsteuerung (verbindet alles)
js/game.js                      Schachregeln und Status (basiert auf chess.js)
js/engine.js                    Engine-Anbindung: EXE über /api (Standard), WASM als Fallback
js/ui.js                        Brett- und Bedienoberfläche (Chessground)
engine/stockfish-19-lite-single.js / .wasm   eingebaute WebAssembly-Engine (Fallback)
vendor/                         lokale Kopien von chess.js, Chessground + CSS
licenses/                       vollständige Lizenztexte
LIZENZEN.md                     Lizenz- und Herkunftshinweise
README.md                       Kurzüberblick, Funktionen und Online-Fassung
Anleitung.md                    diese Datei
```

`package.json` dokumentiert die Versionen der eingebundenen Bibliotheken (chess.js 1.4.0,
Chessground 10.1.1) und enthält die Build-Skripte `build`/`build:sites` (nur für die
Online-Fassung). Zum Spielen wird es **nicht** gebraucht, ebenso wenig npm oder Node.js.

---

## 6. Wenn etwas nicht klappt

| Problem | Lösung |
| --- | --- |
| „Bitte über ‚Start Chess.bat‘ öffnen“ | Du hast `index.html` direkt geöffnet. Stattdessen `Start Chess.bat` doppelklicken. |
| Schwarzes Fenster schließt sich sofort | `server.ps1` per Rechtsklick → „Mit PowerShell ausführen“ starten und die Fehlermeldung lesen. |
| „Die Stockfish-EXE konnte nicht verwendet werden: …“ | Die EXE wurde nicht gefunden oder ließ sich nicht starten. Pfad in `engine-path.txt` prüfen, danach Server neu starten. Die Seite spielt in der Zwischenzeit mit der WebAssembly-Version. |
| „Engine-Problem: Die Stockfish-EXE wurde beendet.“ (gegebenenfalls mit der ersten Fehlerzeile der EXE dahinter) | Die EXE ist abgestürzt oder wurde geschlossen. Serverfenster schließen und `Start Chess.bat` neu starten. |
| „Engine-Problem: Die Stockfish-EXE reagiert nicht mehr. Bitte „Neue Partie“ wählen.“ | Die Engine hat auf „stop“ nicht geantwortet und wurde beendet. „Neue Partie“ wählen – der Server startet die EXE beim nächsten Zug neu. |
| „Engine-Problem: Die Stockfish-EXE hat nicht auf … geantwortet.“ | Die EXE reagiert nicht (z. B. blockiert ein Virenscanner den Start). Pfad prüfen, EXE testweise direkt starten, Server neu starten. |
| „Engine-Problem: … konnte nicht gestartet werden“ | Meist ein falscher Pfad in `engine-path.txt` oder eine fehlende Datei. |
| Alte Version läuft noch auf 8811 | Beim Start erkennt der Server eine ältere Instanz (z. B. nach einem Update) und beendet sie automatisch, damit wieder die aktuelle Version auf `http://localhost:8811/` läuft. Ihr schwarzes Fenster schließt sich dabei von selbst; nur wenn sie sich nicht beenden ließ, bleibt es offen und kann dann gefahrlos geschlossen werden (der neue Server ist davon nicht betroffen). |
| Port 8811 belegt | Hält ein **anderes** Programm oder eine nicht beendbare alte Server-Instanz den Port, sucht der Starter den nächsten freien Port (8811–8831) und zeigt die Adresse im Fenster an. |
| Nichts reagiert / Brett gesperrt | Stockfish rechnet noch, oder die Partie ist beendet. „Neue Partie“ hilft immer. |
| Windows zeigt eine Sicherheitswarnung | Die Dateien liegen lokal und sind nicht signiert – „Weitere Informationen“ → „Trotzdem ausführen“. |

Willst du eine andere Engine-Version oder eine stärkere WebAssembly-Variante, ersetze
einfach die Datei in `engine/` bzw. den Pfad in `engine-path.txt`. Für die
WebAssembly-Variante muss zusätzlich `ENGINE_URL` in `js/engine.js` passen.
