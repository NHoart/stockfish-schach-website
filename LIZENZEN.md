# Lizenz- und Herkunftshinweise

Diese Website bündelt fremde Open-Source-Bestandteile im Projekt. Alle
Bestandteile bleiben unter ihren jeweiligen Lizenzen; die vollständigen Lizenztexte
liegen im Ordner `licenses/`.

## 1. Stockfish 19 (eingebaute WebAssembly-Engine)

* Dateien: `engine/stockfish-19-lite-single.js`, `engine/stockfish-19-lite-single.wasm`
* Herkunft: Stockfish.js 19.0.1 von Nathan Rugg – <https://github.com/nmrugg/stockfish.js>
  (Release `v19.0.1`), basierend auf Stockfish – <https://github.com/official-stockfish/Stockfish>
* Build-Variante: „Lite, single-threaded“ (kleineres NNUE-Netz, keine SharedArrayBuffer-Abhängigkeit)
* Lizenz: **GNU General Public License v3.0** – vollständiger Text in
  `licenses/stockfish-GPL-3.0.txt`
* Der Quelltext der Engine ist über die oben genannten Projekte öffentlich verfügbar.
  Die hier verwendeten Build-Dateien sind unverändert übernommen.
* Lokal läuft sie nur, wenn keine Stockfish-EXE gefunden wird. Auf einer rein
  statischen Fassung ohne lokalen Server (z. B. Freebuff Sites) ist sie die Engine.

## 2. Stockfish-EXE auf dem Desktop (nicht Teil dieses Projekts)

* Nur in der lokalen Fassung startet die Website die vom Nutzer selbst bereitgestellte
  Stockfish-EXE (Standard: `stockfish-windows-x86-64-universal.exe`) als lokalen
  Kindprozess und steuert sie über das UCI-Protokoll.
* In der Online-Fassung ohne lokalen Server (z. B. Freebuff Sites) wird keine EXE
  gestartet; dort rechnet die eingebaute WebAssembly-Engine im Browser.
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
  Der gesamte Quelltext dieser Website liegt ebenfalls offen im Repository
  <https://github.com/NHoart/stockfish-schach-website> (`index.html`, `css/`, `js/`),
  wie es die GPL verlangt.

## 4. chess.js 1.4.0 (Schachregeln)

* Datei: `vendor/chess.js`
* Herkunft: <https://github.com/jhlywa/chess.js>
* Lizenz: **BSD-2-Clause** – Text in `licenses/chess.js-BSD-2-Clause.txt`
* Copyright (c) 2025, Jeff Hlywa

## 5. Eigener Code dieser Website

`index.html`, `css/app.css`, `js/main.js`, `js/game.js`, `js/engine.js`, `js/ui.js`,
`server.ps1`, `Start Chess.bat`, `engine-path.txt` – erstellt für dieses Projekt.
Durch die Einbindung von Chessground (GPL-3.0) steht das Gesamtwerk unter
**GPL-3.0-or-later**.

© 2026 NHoart – veröffentlicht unter GPL-3.0-or-later; der vollständige Lizenztext
liegt in `LICENSE`.

## 6. Keine Netzwerkabhängigkeiten

Zur Laufzeit werden keine Dateien von externen Servern geladen. Es gibt keine
CDN-Verweise, keine Web-Fonts und keine Analyse- oder Tracking-Skripte.

## 7. Prüfsummen der eingebundenen Dateien

Die SHA-256-Prüfsummen beziehen sich auf die Dateien, wie sie in diesem Repository
liegen. Damit lässt sich jede gebündelte Datei genau einer der oben genannten Versionen
zuordnen und nach einem Download prüfen (Windows: `Get-FileHash <Datei> -Algorithm SHA256`).

| Datei | Herkunft / Version | SHA-256 |
| --- | --- | --- |
| `engine/stockfish-19-lite-single.js` | stockfish.js 19.0.1 | `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a` |
| `engine/stockfish-19-lite-single.wasm` | stockfish.js 19.0.1 | `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` |
| `vendor/chessground.min.js` | Chessground 10.1.1 | `878c755e2aa1105d646d149266817fd96ecabe9bbefca65f445306273ab7196b` |
| `vendor/chessground.base.css` | Chessground 10.1.1 | `fbfa4b0e791c58c9e793161e543ce712d85663318a82e547aee7db8f817770f2` |
| `vendor/chessground.cburnett.css` | Chessground 10.1.1 | `f9216192b5383a83e62a81de1cf58520f7c251f6f24930f5710a3c797f78ced4` |
| `vendor/chess.js` | chess.js 1.4.0 | `6ec742c5b513c309938634dbc29b7fa302b37da6e8adebcded0694290582a22a` |
