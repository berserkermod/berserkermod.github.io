# BERSERKERMOD

El código de la app, la web y el Worker. Se edita acá: GitHub Pages publica la rama `main` tal cual, así que lo que se sube queda en producción.

- `BERSERKERMOD.html`, `app/`, `core/`: la app
- `sw.js`, `manifest.json`, `icon-*.png`: lo que hace que se instale y abra sin conexión
- `index.html`: la web. `en/` y `pt/` se generan con `node tools/landing-langs.mjs`
- `privacy.html`, `terms.html`: privacidad y términos. En inglés y portugués se generan con `node tools/legal-langs.mjs`
- `worker/`: el servidor (Cloudflare Workers). Se publica aparte: `worker/README-DEPLOY.md`
- `test/`, `worker/test/`: las pruebas

Si cambia un archivo de la app, hay que subir la versión en `sw.js` y en los `?v=` de `BERSERKERMOD.html`, y correr `node test/release.test.mjs --update`. Antes de subir: `npm test` y `npm run lint`.
