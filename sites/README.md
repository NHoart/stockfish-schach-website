# Online-Fassung (Freebuff Sites)

`public/` ist Build-Ausgabe und wird nicht eingecheckt. Vor jedem Deploy neu bauen:

```
npm run build:sites        # oder: node sites/build.mjs
```

Deployt wird aus einem **Cloud-Chat**, nicht aus dem lokalen Chat: `sites/manifest.json`
(Worker `worker.js`, Assets `public/`, `spa:false`) an `sites_deploy` übergeben.

Ablauf: Repository in Cloud öffnen → `npm run build:sites` → Sites-Projekt anlegen →
Preview deployen und auf der echten URL prüfen (WASM spielt, keine `/api`-Requests) →
Production separat veröffentlichen. Deploy ist nicht Publish; auch Preview ist öffentlich.
