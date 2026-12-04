# Lizenz- und Herkunftshinweise

Diese Website bündelt fremde Open-Source-Bestandteile lokal im Ordner. Alle
Bestandteile bleiben unter ihren jeweiligen Lizenzen; die vollständigen Lizenztexte
liegen im Ordner `licenses/`.

## 1. Stockfish 19 (eingebaute WebAssembly-Engine, Fallback)

* Dateien: `engine/stockfish-19-lite-single.js`, `engine/stockfish-19-lite-single.wasm`
* Herkunft: Stockfish.js 19.0.1 von Nathan Rugg – <https://github.com/nmrugg/stockfish.js>
  (Release `v19.0.1`), basierend auf Stockfish – <https://github.com/official-stockfish/Stockfish>
* Build-Variante: „Lite, single-threaded“ (kleineres NNUE-Netz, keine SharedArrayBuffer-Abhängigkeit)
* Lizenz: **GNU General Public License v3.0** – vollständiger Text in
  `licenses/stockfish-GPL-3.0.txt`
* Der Quelltext der Engine ist über die oben genannten Projekte öffentlich verfügbar.
  Die hier verwendeten Build-Dateien sind unverändert übernommen.
* Diese Engine läuft nur, wenn keine Stockfish-EXE gefunden wird.

## 2. Stockfish-EXE auf dem Desktop (nicht Teil dieses Projekts)

* Die Website startet die vom Nutzer selbst bereitgestellte Stockfish-EXE
  (Standard: `stockfish-windows-x86-64-universal.exe`) als lokalen Kindprozess und
  steuert sie über das UCI-Protokoll.
* Es werden **keine Dateien dieser EXE kopiert, verändert oder weitergegeben**. Sie
  liegt außerhalb des Projektordners und bleibt allein Sache des Nutzers.
* Stockfish steht unter der **GNU General Public License v3.0**; der Quelltext ist
  öffentlich unter <https://github.com/official-stockfish/Stockfish> verfügbar.
  Die genaue Version zeigt die Seite zur Laufzeit unter dem Brett an.
* Der Pfad lässt sich in `engine-path.txt` ändern; ein anderer Build muss lediglich
  UCI sprechen.

## 3. Chessground 10.1.1 (Brettdarstellung)

* Dateien: `vendor/chessground.min.js`, `vendor/chessground.base.css`,
  `vendor/chessground.cburnett.css` (Figuren als eingebettete SVG-Data-URIs)
* Herkunft: lichess.org – <https://github.com/lichess-org/chessground>
* Lizenz: **GNU General Public License v3.0 oder später** – Text in
  `licenses/chessground-GPL-3.0.txt`
* Der Quelltext von Chessground ist im oben genannten Repository öffentlich verfügbar.
  Der gesamte Quelltext dieser Website liegt ebenfalls offen im Projektordner
  (`index.html`, `css/`, `js/`), wie es die GPL verlangt.

## 4. chess.js 1.4.0 (Schachregeln)

* Datei: `vendor/chess.js`
* Herkunft: <https://github.com/jhlywa/chess.js>
* Lizenz: **BSD-2-Clause** – Text in `licenses/chess.js-BSD-2-Clause.txt`
* Copyright (c) 2025, Jeff Hlywa

## 5. Eigener Code dieser Website

`index.html`, `css/app.css`, `js/main.js`, `js/game.js`, `js/engine.js`, `js/ui.js`,
`server.ps1`, `Start Chess.bat`, `engine-path.txt` – erstellt für dieses Projekt.
Durch die Einbindung von Chessground (GPL-3.0) steht das Gesamtwerk unter GPL-3.0.

## 6. Keine Netzwerkabhängigkeiten

Zur Laufzeit werden keine Dateien von externen Servern geladen. Es gibt keine
CDN-Verweise, keine Web-Fonts und keine Analyse- oder Tracking-Skripte.
