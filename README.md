# Brain Trust MTG

Private Commander table at https://mtg.joelkoopman.com.

- `app/src` — Preact app (engine, UI, Firebase sync)
- `app/public` — static files copied into the build
- `dist` — the built site that gets deployed
- `carddb.json` — card data for the four Final Fantasy precons

Build: `cd app && npm install && node build.mjs --min`, then copy `app/dist` to `dist`.

Deploy: cPanel Git Version Control pulls this repo and `.cpanel.yml` copies `dist/` into the site folder.
