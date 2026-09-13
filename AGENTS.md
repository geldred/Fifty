# Fifty

## Purpose and project map
- Recreate the Fifty NFL experience: scoreboard, win probability chart, recent drives, and optional game chatter.
- `server.js`: dependency-free Node HTTP server, static serving, ESPN proxy/normalization, short-lived in-memory cache, optional X search and Reddit fallback.
- `public/index.html`, `public/styles.css`, `public/app.js`: plain HTML/CSS/JS frontend. `public/mock-data.js` supports `?mock=1`.
- `render.yaml`: Render Node service blueprint. `Dockerfile`: alternative container deployment. Both currently pin Node 20; check supported runtime versions before deploying.
- GitHub: https://github.com/geldred/Fifty (public). Never commit credentials or `.env`.

## Commands and conventions
- Run locally: `HOST=127.0.0.1 PORT=3000 npm start` (binds only to this computer). No package dependencies or build step.
- Development: `npm run dev`.
- Syntax checks: `node --check server.js` and `node --check public/app.js`.
- Smoke checks: `/health`, `/api/scoreboard`, `/api/game/<id from scoreboard>`, and the browser UI. Test both a completed and upcoming game when possible.
- No automated test script or CI workflow exists at the September 2026 checkpoint.
- Read README for environment variables and deployment instructions. X credentials are optional for the core football experience.

## Verified status and relaunch queue — 2026-09-12 UTC
- Repository initially clean; `main` and live GitHub `main` both at `df20e3d`, the sole commit (February 6, 2026 EST). No additional remote branches, PRs, Actions runs, GitHub deployments, or homepage URL found. This does not prove no external deployment exists.
- Local startup, syntax checks, health route, page, and ESPN integration passed on Node v23.11.0. Current scoreboard returned 16 games; completed game `401872656` returned 180 probability points and five recent drives; upcoming game `401872925` returned a predictor. No in-progress game was available to verify real-time changes.
- Browser confirmed populated scores, probability chart, and drives. Local preview was started on port 3000 for the status check; verify the process is still running in future sessions.
- Render dashboard redirected to sign-in. Existing hosted service/public URL remain unverified. Inspect the authenticated Render account or obtain the old URL before claiming a public restoration.
- Relaunch priorities: replace fixed Super Bowl LX branding; add game selection and prioritize live/upcoming games; implement `?game=` links (README claims them, but frontend currently only reads `?mock=1` and selects the first scoreboard game).
- Chatter currently fails: no local `.env`; unauthenticated Reddit request returned upstream 403 and local `/api/social` returned 500. UI incorrectly presents this as no matching posts. Handle unavailability clearly or omit chatter until an approved working provider is configured; do not try to bypass the 403.
- Probability UI labels completed-game timelines as Live and renders neutral fallback as 50/50. Chart positions use play index despite kickoff/halftime/final labels. Address data-state labeling before a polished relaunch.
- Upstream social/drive strings are interpolated into `innerHTML`; replace with safe text rendering before enabling external content on a public relaunch.
- Status check made no app-code or deployment changes; this file records the project context and next steps.
