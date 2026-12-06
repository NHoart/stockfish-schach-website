# Schach gegen Stockfish

Eine Schach-Website, die gegen **deine eigene Stockfish-Engine** auf deinem PC spielt.
Alles läuft lokal: kein Internet, kein Cloud-Dienst, keine Installation, kein Python und
kein Node.js. Ein Doppelklick startet einen kleinen PowerShell-Server, der die
Stockfish-EXE über UCI steuert und die Seite im Browser öffnet.

## Funktionen

* **Echte Stockfish-EXE als Gegner** – als Kindprozess gestartet, über UCI gesteuert,
  in voller Stärke (max. 4 Threads, 256 MB Hash).
* **Eingebaute WebAssembly-Engine als Fallback** – Stockfish 19 (lite, single-threaded)
  läuft im Browser, falls keine EXE gefunden wird.
* **Vollständige Schachregeln** – Rochade, en passant, Umwandlung mit Figurenauswahl,
  Schach, Matt, Patt, dreifache Stellungswiederholung, 50-Züge-Regel, unzureichendes Material.
* **Brett mit Chessground** – Klicken oder Ziehen, legale Zielfelder, letzter Zug hervorgehoben.
* **Zugliste in SAN**, Suchtiefe 1–30, wählbare Seite, „Zug zurücknehmen“ nimmt deinen Zug
  und die Antwort der Engine zurück.
* **Sechs Farbschemata plus Automatik** – von „Mitternacht“ über „Tageslicht“,
  „Sandstein“, „Ozean“ und „Wald“ bis „Samt“, auswählbar unter „Darstellung“;
  „Automatisch (System)“ folgt dem hellen bzw. dunklen System-Theme. Die Wahl gilt
  sofort und wird lokal gespeichert.
* **Null Netzwerkverkehr** – keine CDN-Links, keine Web-Fonts, kein Tracking; WLAN kann
  ausgeschaltet bleiben.

## Starten

1. Repository klonen oder als ZIP herunterladen.
2. Doppelklick auf **`Start Chess.bat`**.
3. Das schwarze Fenster offen lassen, solange gespielt wird – dort laufen Server und Engine.
   Die Seite öffnet sich unter `http://localhost:8811/`; ist der Port belegt, weicht der
   Starter auf einen freien Port zwischen 8811 und 8831 aus und zeigt die Adresse im Fenster –
   gespielt wird dann über diese Adresse, nicht über 8811.

Den Browser-Tab kannst du jederzeit schließen – nur eine laufende Suche wird dabei abgebrochen,
Server und Engine laufen im schwarzen Fenster weiter; beim nächsten Öffnen beginnt eine neue
Partie, denn gespeichert wird nichts. Zwei gleichzeitig offene Tabs teilen sich dieselbe Engine:
Das Öffnen des zweiten unterbricht die Suche des ersten, gespielt wird also in einem Tab; das
Schließen des einen stoppt auch eine laufende Suche des anderen.

Das Schließen des Fensters beendet beides: Eine laufende Partie ist dann verloren – die offene
Seite zeigt ein „Engine-Problem: …“ (beim Rechnen sofort, sonst mit dem nächsten Zug), Stockfish
antwortet nicht mehr, und ein Neuladen der Adresse schlägt fehl. Herunterfahren oder Neustart des
PCs wirkt genauso; Standby bzw. Ruhezustand pausiert beide nur, und eine Suche, die ihn
überdauert, endet an ihrer Zeitgrenze (120 Sekunden lokal, 5 Minuten online).

`index.html` direkt zu öffnen funktioniert **nicht**: Browser blockieren bei `file://`
JavaScript-Module und den Zugriff auf die lokale Engine-Schnittstelle. Die Seite weist
in diesem Fall darauf hin.

## Welche Engine spielt?

`server.ps1` nimmt die Stockfish-EXE, wenn sie in `engine-path.txt` eingetragen ist oder
automatisch auf dem Desktop gefunden wird (Ordner `stockfish*` bzw. eine `stockfish*.exe`);
sonst spielt die eingebaute WebAssembly-Version – die Seite bleibt also auch ohne EXE
voll spielbar. Alle Wege, ein anderes Binary zu verwenden, stehen in
[Anleitung.md](Anleitung.md#2-welche-engine-spielt).

## Online-Fassung

* **Production:** https://schach-gegen-stockfish-gz1tyj.freebuff.site
* **Preview:** https://schach-gegen-stockfish-gz1tyj-preview.freebuff.site

Online spielt die eingebaute WebAssembly-Engine im Besucher-Browser; die lokale
Stockfish-EXE wird dort nicht verwendet. Ein Serverfenster gibt es dort nicht – die Engine
läuft im Browser-Tab selbst und endet mit ihm; die Startanleitung oben gilt nur für die lokale
Fassung. Deployt wird aus einem Cloud-Chat:
Änderung auf `main` pushen → Cloud-Chat mit dem Repository öffnen →
`npm run build:sites` → `sites_deploy` mit `deploy.json`, zuerst Preview,
dann Production. Der Publish-Knopf baut und deployt dieselbe Fassung. Deploy und Veröffentlichung sind getrennte Schritte; auch die
Preview-URL ist öffentlich. Details in [sites/README.md](sites/README.md).

## Technik

Ein PowerShell-`HttpListener` liefert die statischen Dateien aus und stellt unter
`/api/engine`, `/api/search` und `/api/stop` eine JSON-Brücke zur Stockfish-EXE bereit
(`position`, `go depth n`, `stop`). Während der Suche fragt das Frontend `GET /api/search`
zyklisch ab. Ohne EXE startet `js/engine.js` stattdessen
`engine/stockfish-19-lite-single.js` als Web Worker und spricht dort direkt UCI.

## Dokumentation

* **[Anleitung.md](Anleitung.md)** – Start, Engine-Auswahl, Bedienung, Fehlerbehebung
* **[LIZENZEN.md](LIZENZEN.md)** – Herkunft und Lizenzen aller Bestandteile
* **[sites/README.md](sites/README.md)** – Online-Fassung für Freebuff Sites (Build und Deploy)
* **[LICENSE](LICENSE)** – vollständiger Lizenztext (GPL-3.0)

## Lizenz

Das Projekt bündelt Stockfish.js 19.0.1 (WebAssembly-Build), Chessground 10.1.1 und
chess.js 1.4.0 lokal. Durch Chessground (GPL-3.0) steht das Gesamtwerk unter
**GPL-3.0-or-later**; die Lizenztexte liegen in `licenses/`, Details und Prüfsummen der
eingebundenen Dateien in [LIZENZEN.md](LIZENZEN.md). Die vom Nutzer bereitgestellte
Stockfish-EXE ist nicht Teil dieses Projekts.

© 2026 NHoart – veröffentlicht unter GPL-3.0-or-later, siehe [LICENSE](LICENSE).
