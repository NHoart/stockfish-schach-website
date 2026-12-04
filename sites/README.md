# Online-Fassung (Freebuff Sites)

* **Production:** https://schach-gegen-stockfish-gz1tyj.freebuff.site
* **Preview:** https://schach-gegen-stockfish-gz1tyj-preview.freebuff.site

`public/` ist Build-Ausgabe und wird nicht eingecheckt. Vor jedem Deploy neu bauen:

```
npm run build:sites        # oder: node sites/build.mjs
```

## Deploy-Ablauf

Deployt wird aus einem **Cloud-Chat**, nicht aus dem lokalen Chat: `sites/manifest.json`
(Worker `worker.js`, Assets `public/`, `spa:false`) an `sites_deploy` übergeben.

1. Änderung auf `main` pushen und im Cloud-Chat das Repository öffnen.
2. `npm run build:sites` ausführen.
3. Preview mit `sites/manifest.json` deployen und auf der Preview-URL prüfen
   (WASM spielt, keine `/api`-Requests).
4. Production separat deployen und veröffentlichen.

Deploy ist nicht Publish; auch Preview ist öffentlich. Das Sites-Projekt
„Schach gegen Stockfish“ existiert bereits; die Community-Listung bleibt bestehen
und zeigt auf die Production-URL.
