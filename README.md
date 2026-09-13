# Fifty / NFL game companion

A fast mobile web companion for following the NFL season: live scores, win probability, the plays that matter, and a quick read when you return to the game.

## Run

Use Node 24 (the deployment target; Node 22+ supported).

```sh
HOST=127.0.0.1 PORT=3000 npm start
npm test
```

Open **http://localhost:3000**. No package dependencies or build step are required. `npm run dev` restarts the server when source changes; reload the browser after frontend edits.

**Interactive demo:** http://localhost:3000/?demo=1. The persistent demo banner identifies simulated data. “Play next moment” toggles a scoring moment, changes the probability, and exercises score feedback. Normal app routes always use real ESPN data.

## The experience

- **Pick a game:** current-season schedule, week/season navigation, live-first selection. Save games on this device with the star.
- **Follow the pulse:** scores, clock, possession, venue/broadcast, home-team probability chart, and the biggest recorded probability swing. Drag the chart slider to revisit a play.
- **Catch me up:** a short automatically assembled brief using recorded scores, swings, scoring plays, and stats. This is deterministic text, not LLM output, and requires no AI credentials.
- **Plays and stats:** scoring timeline, drive log, quarter scoring (including OT), team comparisons, and passing/rushing/receiving leaders.
- **Around the game:** ESPN team/matchup headlines with links to the original coverage. X posts are optional; direct X and r/nfl search links work without API credentials.
- **Share:** native device sharing when available, then clipboard fallback. `?game=<ESPN event ID>` remains selected even if the game is outside the current week; optional `season`, `week`, and `type` parameters preserve schedule context.

## Data and performance

The frontend is plain JavaScript and CSS with no framework runtime. The server gzip-compresses frontend assets; HTML/CSS/JS total about 24 KB compressed, excluding remote fonts, logos, and news images. UI feedback generally lasts 140–280ms, prefers transform/opacity, and respects reduced motion. The catch-up sheet uses native dialog semantics and focus handling.

One polling loop refreshes every 20 seconds for a live selected game, otherwise every 60 seconds. It pauses when hidden/offline, cancels outdated selections, and refreshes on return. ESPN may lag real action. Errors retain the last received game with an explicit notice.

Server requests are bounded by timeouts, coalesced, and cached: scoreboard 15 seconds, summary 12 seconds, team news 5 minutes, X 2 minutes. News/social load separately from scores. In-memory cache is capped at 200 entries.

Probability is labeled pregame/live/final/unavailable. Missing data remains missing; a final tie is represented as a tie outcome. The chart uses regulation time only when every play has ordered, usable regulation timestamps; otherwise it explicitly uses recorded-play order (including overtime). Catch-up text describes association with a probability change, not a causal model.

## Environment

`.env` is loaded on the server; values already in the process environment take precedence. Do not commit secrets.

- `PORT`: default `3000`.
- `HOST`: default `0.0.0.0`; use `127.0.0.1` for a computer-only preview.
- `X_BEARER_TOKEN`: optional. Keep server-side. X recent search access and any provider charges belong to the configured account. No key is required for scores/news. Before enabling X publicly, establish request limits and a usage budget appropriate to the hosting traffic.

Reddit is a link-out only. Its unauthenticated JSON endpoint returned 403 during the original audit and is no longer retried.

## API routes

- `GET /health`
- `GET /api/scoreboard` with optional `date=YYYYMMDD`, or `season=YYYY&week=N&type=1|2|3` (preseason, regular, postseason).
- `GET /api/game/:eventId` — normalized game, probability, drives, scoring plays, stats, leaders, and related summary news.
- `GET /api/context/:eventId` — independently cached team news and optional X posts.
- `GET /api/social?home=Team&away=Team` — optional X results or an explicit unavailable state with conversation links.

## Deploy

`render.yaml` defines a free Render Node web service with Node 24, `/health`, and `npm start`. Connect this repository and select the intended release branch. X is optional and is intentionally not a required Blueprint secret. The Docker alternative uses `node:24-alpine`.

No public deployment has been verified in this relaunch. The previous Render dashboard session required sign-in. After deploying, verify the actual host’s health/API routes, mobile game switching, a shared game URL, and feed updates. A local preview is not a public launch.

## Verification and next steps

`npm test` uses Node’s test runner without network dependencies, covering probability/result semantics, time axes, stats mapping, news scope, sorting, catch-up facts, cache coalescing, and route validation. Live API smoke checks and mobile/desktop interaction checks are recorded in [docs/season-companion.md](docs/season-companion.md).

The next generative feature to explore is **“Explain this moment”**: a source-grounded explanation of a selected play with a data timestamp and citations, optional football vocabulary explanations, and a clear unavailable state when data is thin. Agree on the provider/credentials and cost controls before API implementation. No AI service or placeholder AI feature is wired into this version.
