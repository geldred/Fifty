# Fifty

## Purpose and project map
- Mobile NFL game companion: live scores, win probability, scoring plays, drives, stats, team news, optional X posts, and deterministic catch-up briefs.
- `server.js`: dependency-free Node HTTP/static server. `worker.mjs`: Cloudflare entry point. Both use portable `lib/api.js` for validated API routes, bounded/coalesced memory cache, ESPN fetching and optional X search.
- `lib/espn.js`: upstream normalization, team/stat mapping, game-state probability semantics, safe URLs, scoped team news.
- `public/index.html`, `styles.css`, `app.js`: plain HTML/CSS/JS app, mobile-first. `game-model.js` contains shared pure logic. `mock-data.js` supports explicitly labeled `?demo=1` (legacy `?mock=1` also works).
- `test/`: Node test runner; `docs/season-companion.md`: design decisions, verification, and next-feature notes.
- GitHub: https://github.com/geldred/Fifty (public). Never commit `.env` or credentials.

## Verified commands and conventions
- Node 24 for tooling/local Node server (`.nvmrc`, Render and Docker); Node 22+ supported. No runtime dependencies. Wrangler is a pinned dev dependency with a lockfile.
- Cloudflare: `npm ci`, `npm run dev:cloudflare`, `npm run deploy:check`, `npx wrangler whoami`, `npm run deploy -- --var RELEASE_SHA:<commit>`. Only `public/` is uploaded as assets. API implementation is shared with Node.
- Local: `HOST=127.0.0.1 PORT=3000 npm start`. Development: `npm run dev` (reload browser for frontend edits).
- Tests: `npm test`. Node 24 validation: `npx --yes --package=node@24 node --test`.
- Smoke: `/health`, `/api/scoreboard`, `/api/game/<scoreboard ID>`, `/api/context/<ID>`, and actual browser interactions. Check pregame/live/final states.
- Frontend updates must preserve stale-request cancellation, one polling loop, visibility/offline handling, local saved games, shared game URLs, and safe DOM text rendering.
- Motion uses short transform/opacity feedback and respects reduced motion. Keep CSS/JS readable and avoid adding a runtime framework without a clear need.

## Data contracts and pitfalls
- Use `lib/espn.js` for provider parsing. Scoreboard and summary must expose the same normalized status/team shape.
- Probability: pregame predictor only before kickoff; no artificial 50/50 for absent data; completed games use actual result and explicit tie outcomes. Charts use game-time spacing only when all timestamps are valid/ordered regulation plays; otherwise label recorded-play order.
- Summary news may include unrelated league headlines. Filter by matchup/team references or narrow team tags. Cache raw per-team news, then filter per selected matchup (avoid cross-game cache contamination).
- Reddit JSON returned 403 during the original audit; it is now link-out only. No bypassing. Missing/failed X access is an explicit unavailable state; optional credentials stay server-side. Review traffic limits/cost controls before enabling X on a public host.
- Catch-up text is generated deterministically from ESPN facts, not an LLM. No OpenAI key or AI API is wired in. An “Explain this moment” AI feature is a separate future credential/provider decision.

## Current release / verification — 2026-09-13
- Original baseline: `df20e3d`, February 6, 2026. September status check was clean against GitHub; no deployment URL was recorded.
- Season companion implemented on `codex/season-companion`; see `WORKSTREAMS.md` and `docs/season-companion.md`.
- 23 tests pass on Node 24, including the Worker adapter. Browser checked at 320px/390px and 1440px; live ESPN feeds exercised, including a game transitioning into overtime, saved-game persistence, week switching, stats/news, and demo scoring feedback.
- Public launch is NOT verified. Render dashboard previously redirected to sign-in. Inspect the intended authenticated service/branch and verify its actual public host before claiming deployment completion.
- Local server was left on port 3000 for preview. Verify the process is still alive in later sessions.
