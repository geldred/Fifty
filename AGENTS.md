# Fifty Render branch

- `main` is the original Fifty Node server for static assets and NFL public data. The maintained Cloudflare version is on `codex/season-companion`
- Render was suspended on November 26, 2026. The Dockerfile and native blueprint pin Node 24 LTS for any future restart
- Verify with `node --check server.js` and a local `GET /health`. The production Cloudflare release is managed separately
