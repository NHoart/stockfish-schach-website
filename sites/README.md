# Online-Fassung (Freebuff Sites)

* **Production:** https://schach-gegen-stockfish-gz1tyj.freebuff.site
* **Preview:** https://schach-gegen-stockfish-gz1tyj-preview.freebuff.site

`public/` ist Build-Ausgabe und wird nicht eingecheckt. Vor jedem Deploy neu bauen:

```
npm run build:sites        # oder: node sites/build.mjs
```

## Deploy-Ablauf

Das Deployment-Manifest liegt im Projektstamm: `deploy.json` (Worker `sites/worker.js`,
Assets `sites/public`, `spa:false`). Der Dateiname muss dort stehen, weil der
**Publish**-Knopf nur `deploy.json`, `sites.manifest.json` oder `freebuff-site.json`
im Projektstamm erkennt; `sites/public` baut er über `npm run build` selbst.

1. Änderung auf `main` pushen und das Repository öffnen (Cloud-Chat oder Publish-Knopf).
2. `npm run build:sites` ausführen (der Publish-Knopf ruft dasselbe über `npm run build`).
3. Preview mit `deploy.json` deployen und auf der Preview-URL prüfen
   (WASM spielt, keine `/api`-Requests).
4. Production separat deployen und veröffentlichen.

Deploy ist nicht Publish; auch Preview ist öffentlich. Das Sites-Projekt
„Schach gegen Stockfish“ existiert bereits; die Community-Listung bleibt bestehen
und zeigt auf die Production-URL.
