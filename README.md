# Schach gegen Stockfish

Eine Schach-Website, die gegen **deine eigene Stockfish-Engine** auf deinem PC spielt.
Alles läuft lokal: kein Internet, kein Cloud-Dienst, keine Installation, kein Python und
kein Node.js. Ein Doppelklick startet einen kleinen PowerShell-Server, der die
Stockfish-EXE als Kindprozess über UCI steuert und die Seite im Browser öffnet.

**Windows 10/11 · keine Installation · kein Internet · kein Python, kein Node.js**

## Funktionen

* **Echte Stockfish-EXE als Gegner** – gestartet als Kindprozess, gesteuert über das
  UCI-Protokoll, in voller Stärke (max. 4 Threads, 256 MB Hash).
* **Eingebaute WebAssembly-Engine als Fallback** – Stockfish 19 (lite, single-threaded)
  läuft direkt im Browser, falls keine EXE gefunden wird.
* **Vollständige Schachregeln** – Rochade, en passant, Umwandlung mit Figurenauswahl,
  Schach, Matt, Patt, dreifache Stellungswiederholung, 50-Züge-Regel, unzureichendes Material.
* **Brett mit Chessground** – Klicken oder Ziehen, legale Zielfelder, letzter Zug hervorgehoben.
* **Zugliste in SAN**, Suchtiefe 1–30, Seite wählbar, „Zug zurücknehmen“ nimmt deinen Zug
  und die Antwort der Engine zurück.
* **Null Netzwerkverkehr** – keine CDN-Links, keine Web-Fonts, kein Tracking; WLAN kann
  ausgeschaltet bleiben.

## Starten

1. Ordner herunterladen bzw. klonen.
2. Doppelklick auf **`Start Chess.bat`**.
3. Das schwarze Fenster offen lassen, solange gespielt wird (dort laufen Server und Engine).
   Die Seite öffnet sich automatisch unter `http://localhost:8811/`.

`index.html` direkt zu öffnen funktioniert **nicht**: Browser blockieren bei `file://`
JavaScript-Module und den Zugriff auf die lokale Engine-Schnittstelle. Die Seite zeigt in
diesem Fall einen entsprechenden Hinweis.

## Welche Engine spielt?

`server.ps1` sucht beim Start in dieser Reihenfolge:

1. den Pfad in **`engine-path.txt`** (relativ zum Projektordner oder absolut),
2. den Pfad aus `Stockfish-Schachberater\stockfish_path.json` (falls vorhanden),
3. `Desktop\stockfish-windows-x86-64-universal\stockfish\stockfish-windows-x86-64-universal.exe`,
4. eine Suche nach `stockfish*.exe` auf dem Desktop.

Wird nichts gefunden, spielt die eingebaute WebAssembly-Version – die Seite bleibt also
auch ohne EXE voll spielbar. Für eine andere Engine einfach den Pfad in `engine-path.txt`
eintragen oder beim Start übergeben:

```
powershell -NoProfile -ExecutionPolicy Bypass -File server.ps1 -EnginePath "D:\Tools\stockfish.exe"
```

## Projektstruktur

```
index.html                     Einstiegspunkt der Seite
Start Chess.bat                Ein-Klick-Starter (Windows)
server.ps1                     lokaler Server + UCI-Brücke zur Stockfish-EXE
engine-path.txt                Pfad zur verwendeten Stockfish-EXE
css/app.css                    Aussehen der Seite
js/main.js                     Ablaufsteuerung
js/game.js                     Schachregeln und Status (basiert auf chess.js)
js/engine.js                   Engine-Anbindung: EXE über /api, WASM als Fallback
js/ui.js                       Brett- und Bedienoberfläche (Chessground)
engine/                        eingebaute WebAssembly-Engine (Fallback)
vendor/                        lokale Kopien von chess.js und Chessground
licenses/                      vollständige Lizenztexte
Anleitung.md                   ausführliche Bedienungs- und Fehlerbehebungshilfe
LIZENZEN.md                    Lizenz- und Herkunftshinweise
```

`package.json` dokumentiert nur die Versionen der eingebundenen Bibliotheken
(chess.js 1.4.0, Chessground 10.1.1). Zum Spielen werden weder npm noch Node.js benötigt.

## Technik

Ein PowerShell-`HttpListener` liefert die statischen Dateien aus und stellt unter
`/api/…` eine kleine Brücke zur Stockfish-EXE bereit (`uci`, `isready`, `position`,
`go depth n`, `stop`). Das Frontend ruft diese Endpunkte per `fetch` auf; die Antworten
werden als JSON zurückgegeben, die Analysezeilen (`info depth … score …`) streamt der
Server während der Suche. Ist keine EXE verfügbar, startet `js/engine.js` stattdessen
`engine/stockfish-19-lite-single.js` als Web Worker und spricht dort direkt UCI.

## Dokumentation

* **[Anleitung.md](Anleitung.md)** – Start, Engine-Auswahl, Bedienung, Fehlerbehebung
* **[LIZENZEN.md](LIZENZEN.md)** – Herkunft und Lizenzen aller Bestandteile

## Lizenzen

Dieses Projekt bündelt fremde Open-Source-Bestandteile lokal:

| Bestandteil | Version | Lizenz |
| --- | --- | --- |
| [Stockfish.js](https://github.com/nmrugg/stockfish.js) (WebAssembly-Build) | 19.0.1 | GPL-3.0 |
| [Chessground](https://github.com/lichess-org/chessground) | 10.1.1 | GPL-3.0 |
| [chess.js](https://github.com/jhlywa/chess.js) | 1.4.0 | BSD-2-Clause |

Durch die Einbindung von Chessground (GPL-3.0) steht das Gesamtwerk unter
**GPL-3.0-or-later**. Die vollständigen Lizenztexte liegen in `licenses/`, Details in
[LIZENZEN.md](LIZENZEN.md). Die vom Nutzer bereitgestellte Stockfish-EXE ist nicht Teil
dieses Projekts.
