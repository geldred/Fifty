# Fifty

## Purpose and project map
- Mobile NFL companion: live scores, probability, scoring plays, drives, stats, team news, optional X posts, deterministic catch-up briefs.
- Production: **https://fifty.geldred.workers.dev**. Cloudflare Worker `fifty`, configured in `wrangler.jsonc`; deployment is manual.
- `public/index.html`, `styles.css`, `app.js`: framework-free mobile app. `game-model.js`: pure shared logic. `espn.js`: provider normalization. `feed.js`: browser CORS fetching, bounded/coalesced per-tab cache, optional server-side X support. `mock-data.js`: explicit `?demo=1` / legacy `?mock=1` only.
- `worker.mjs`: Cloudflare entry point and static asset binding. `server.js`: local Node HTTP server and portable request-handler export. `lib/api.js` / `lib/espn.js` re-export the shared public modules.
- `test/`: Node test runner. `docs/season-companion.md`: design and verification. `WORKSTREAMS.md`: branch/release state.
- GitHub: https://github.com/geldred/Fifty (public). Never commit credentials or `.env` values.

## Verified commands
- Node 24 is pinned. No runtime dependencies; Wrangler 4.131.1 is a locked dev dependency.
- Local: `HOST=127.0.0.1 PORT=3000 npm start`. `npm run dev` restarts Node; reload browser for frontend edits.
- Tests: `npm test` (or `npx --yes --package=node@24 node --test`).
- Cloudflare: `npm ci`, `npm run dev:cloudflare`, `npm run deploy:check`, `npx wrangler whoami`, `npm run deploy -- --var RELEASE_SHA:<commit>`.
- Launch checks: `/health`, `/api/social?home=Dolphins&away=Raiders`, exact public asset bytes, actual browser game selection/stats/news/catch-up, 390px layout, and console errors. Verify public game links, pregame/live/final states, and continued polling.

## Data contracts and gotchas
- **ESPN returned 403 to both Cloudflare and Vercel server fetches.** Its public endpoints returned `Access-Control-Allow-Origin: *` and work directly in the deployed browser. The app now uses direct browser feeds. Hosted scoreboard/game/context proxy endpoints are not the app’s data path and can still return 502; local Node proxy routes remain development tools. Do not revert to server proxying without a working provider agreement/integration.
- Core feed credentials are never needed in the browser. Optional X search goes through `/api/social` and keeps credentials server-side. X is unconfigured; link-outs work. Reddit JSON previously returned 403 and is link-out only; no bypassing.
- Probability: use a pregame predictor only before kickoff, never invent missing 50/50 data, and use the actual final/tie result. Use regulation-time chart spacing only with valid ordered regulation timestamps; otherwise label recorded-play order, including OT.
- Filter summary/team news by matchup/team references or narrow team tags. Cache raw per-team news, then filter by matchup. Preserve safe DOM text and URL handling.
- Preserve stale-consumer cancellation, one polling loop, visibility/offline handling, saved games, and shared game URLs. Reduced-motion preferences suppress animation.
- Catch-up is deterministic from ESPN facts, not an LLM. No AI key or provider is configured.

## Release verification — 2026-09-13
- Cloudflare app release `ebdbfbd`, Worker version `9f990b81-61b3-4c57-8436-ec383046e2c5`. See workstream register for the latest documentation/source checkpoint.
- 26 tests pass on Node 24. All nine public assets match local bytes; first-party HTML/CSS/JS is 30,733 bytes with gzip (remote media/fonts excluded). Health and optional social routes return 200; repo files, env files, and Finder metadata return 404.
- Public browser verified real live scores, probability, stats/leaders, news, catch-up sheet, and game switching at 390px without overflow or console errors. Earlier implementation checks covered 320px and 1440px, saves, week selection, and demo score feedback.
- The temporary Vercel project `fifty` was deleted after Cloudflare succeeded. Render remains an unverified optional alternative. No paid data provider or AI service was enabled.
- The Node preview was left on port 3000; verify its process before reuse. Cloudflare local dev on 8787 was stopped.
