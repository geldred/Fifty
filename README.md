# Fifty / NFL game companion

A fast mobile web companion for following the NFL season: live scores, win probability, the plays that matter, and a quick read when you return to the game.

**Live: https://fifty.geldred.workers.dev**

## Run

Use Node 24 for local development and deployment tooling.

```sh
HOST=127.0.0.1 PORT=3000 npm start
npm test
```

Open **http://localhost:3000**. The Node server has no runtime dependencies or build step. Cloudflare deployment uses the pinned Wrangler development dependency. `npm run dev` restarts the server when source changes; reload the browser after frontend edits.

**Interactive demo:** http://localhost:3000/?demo=1. The persistent demo banner identifies simulated data. “Play next moment” toggles a scoring moment, changes the probability, and exercises score feedback. Normal app routes always use real ESPN data.

## The experience

- **Pick a game:** current-season schedule, week/season navigation, live-first selection. Save games on this device with the star.
- **Follow the pulse:** scores, clock, possession, venue/broadcast, home-team probability chart, and the biggest recorded probability swing. Drag the chart slider to revisit a play.
- **Catch me up:** a short automatically assembled brief using recorded scores, swings, scoring plays, and stats. This is deterministic text, not LLM output, and requires no AI credentials.
- **Plays and stats:** scoring timeline, drive log, quarter scoring (including OT), team comparisons, and passing/rushing/receiving leaders.
- **Around the game:** ESPN team/matchup headlines with links to the original coverage. X posts are optional; direct X and r/nfl search links work without API credentials.
- **Share:** native device sharing when available, then clipboard fallback. `?game=<ESPN event ID>` remains selected even if the game is outside the current week; optional `season`, `week`, and `type` parameters preserve schedule context.

## Data and performance

The frontend is plain JavaScript and CSS with no framework runtime. Cloudflare compresses frontend assets; HTML/CSS/JS total about 31 KB with gzip, excluding remote fonts, logos, and news images. UI feedback generally lasts 140–280ms, prefers transform/opacity, and respects reduced motion. The catch-up sheet uses native dialog semantics and focus handling.

One polling loop refreshes every 20 seconds for a live selected game, otherwise every 60 seconds. It pauses when hidden/offline, cancels outdated selections, and refreshes on return. ESPN may lag real action. Errors retain the last received game with an explicit notice.

Scores, summaries, and news load directly from ESPN’s public CORS endpoints in the browser. `public/feed.js` bounds requests with timeouts and coalesces/caches them per tab: scoreboard 15 seconds, summary 12 seconds, team news 5 minutes. Cancellation detaches obsolete consumers while allowing bounded shared work to finish. The optional X feed stays server-side and is cached for 2 minutes. News/social load separately from scores, and each in-memory cache is capped at 200 entries.

Probability is labeled pregame/live/final/unavailable. Missing data remains missing; a final tie is represented as a tie outcome. The chart uses regulation time only when every play has ordered, usable regulation timestamps; otherwise it explicitly uses recorded-play order (including overtime). Catch-up text describes association with a probability change, not a causal model.

## Environment

`.env` is loaded on the server; values already in the process environment take precedence. Do not commit secrets.

- `PORT`: default `3000`.
- `HOST`: default `0.0.0.0`; use `127.0.0.1` for a computer-only preview.
- `X_BEARER_TOKEN`: optional. Keep server-side. X recent search access and any provider charges belong to the configured account. No key is required for scores/news. Before enabling X publicly, establish request limits and a usage budget appropriate to the hosting traffic.

Reddit is a link-out only. Its unauthenticated JSON endpoint returned 403 during the original audit and is no longer retried.

## Local Node API routes

The following normalized proxy routes remain available in the local Node server for development. ESPN rejected server-origin requests from both Cloudflare and Vercel during launch; the deployed UI uses direct browser CORS requests instead. Do not treat the hosted scoreboard/game/context proxy responses as the app’s feed-health check.

- `GET /health` — deployment metadata; works on the public host.
- `GET /api/scoreboard` with optional `date=YYYYMMDD`, or `season=YYYY&week=N&type=1|2|3` (preseason, regular, postseason).
- `GET /api/game/:eventId` — normalized game, probability, drives, scoring plays, stats, leaders, and related summary news.
- `GET /api/context/:eventId` — independently cached team news and optional X posts.
- `GET /api/social?home=Team&away=Team` — optional X results or an explicit unavailable state with conversation links.

## Deploy

Cloudflare hosts Fifty at **https://fifty.geldred.workers.dev**. Static assets serve `public/`; a small Worker provides health metadata and optional X search. The browser reads ESPN’s public CORS feeds directly, with no custom server headers or credentials. `public/espn.js` normalizes provider data, and `public/feed.js` supplies shared feed logic; the local Node adapters re-export these modules.

```sh
npm ci
npm test
npm run dev:cloudflare  # http://127.0.0.1:8787
npm run deploy:check
npx wrangler whoami
npm run deploy -- --var RELEASE_SHA:YOUR_COMMIT_SHA
```

`wrangler.jsonc` targets the `fifty` Worker in Gabe's Cloudflare account. Only `public/` is uploaded as static content; `.assetsignore` excludes local metadata. `/health` includes the release identifier. Verify the actual browser’s populated scoreboard, selected-game deep link, stats, news, and catch-up sheet after deploying. Also check `/api/social`, public asset bytes, and missing private-file routes.

Worker secrets use Wrangler; local `.env` files are not uploaded. X remains optional and unconfigured at launch. Deployment is manual: pushing Git alone does not deploy this Worker. The temporary Vercel project was removed after Cloudflare verification; `render.yaml` and `Dockerfile` remain optional Node 24 alternatives.

## Verification and next steps

`npm test` uses Node’s test runner without network dependencies, covering probability/result semantics, time axes, stats mapping, news scope, sorting, catch-up facts, cache coalescing, and route validation. Live API smoke checks and mobile/desktop interaction checks are recorded in [docs/season-companion.md](docs/season-companion.md).

The next generative feature to explore is **“Explain this moment”**: a source-grounded explanation of a selected play with a data timestamp and citations, optional football vocabulary explanations, and a clear unavailable state when data is thin. Agree on the provider/credentials and cost controls before API implementation. No AI service or placeholder AI feature is wired into this version.
