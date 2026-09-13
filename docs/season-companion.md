# Season companion — September 13, 2026

## Design direction

Visual thesis: a dark broadcast-inspired workspace, bold condensed scores, warm off-white type, and one electric field-green accent. Team marks and the probability graph carry the visual identity; the app opens directly into the games.

Content plan: season/week navigation and game rail; selected matchup; Pulse / Plays / Stats / Around the game; a catch-up sheet available directly below the score.

Interaction thesis: short press feedback, a brief transition on deliberate game/tab changes, and score-change motion with a moving probability balance. Native horizontal scrolling and the chart range control respond immediately. Motion is suppressed for reduced-motion preferences; keyboard-triggered panel transitions are omitted.

## Delivered behavior

- Replaced fixed championship branding with the Fifty wordmark and app icon; removed the unused championship image.
- Added live-first schedule navigation, saved games, deep links, native sharing/clipboard fallback, and browser back/forward support.
- Added normalized stats, quarter scores, player leaders, richer drives, matchup/team news, and explicitly unavailable social states.
- Removed unauthenticated Reddit fetching; X/r/nfl link-outs are available. Optional X credentials remain server-side.
- Replaced upstream HTML interpolation with DOM text nodes and validated external links.
- Added deterministic catch-up text and a biggest-swing feature. No AI API/key was created or used.
- Updated Render/Docker runtime to Node 24 and added the Render health route.

## Verification

- 20 automated tests passed on the Node 24 runtime selected for deployment (an earlier pass also succeeded on installed Node v23.11.0).
- Gzip responses verified; first-party HTML/CSS/JS totals 24,192 compressed bytes, excluding external fonts/logos/news imagery.
- Live ESPN: scoreboard and summaries checked for upcoming, in-progress, and completed games; stats, player leaders, drives, probability, and team news returned populated data.
- Saints–Lions was observed progressing from the end of Q4 into overtime in the browser, including the OT clock, new possession, additional quarter column, and updated stats.
- Week 2 of 2026 and Week 1 of 2025 returned the expected dates/season. Browser week selection produced a new matchup and preserved context in the URL.
- Saved-game filtering persisted across reload; verification save was removed afterward.
- Mobile catch-up sheet opened/closed, chart/score content rendered, stats/news/scoring/drive tabs loaded, rapid game switches retained the last selection, and a simulated scoring update changed both the score and probability.
- Small-phone overflow was found at 320px and corrected. Verified 320px and 390px layouts; desktop 1440px composition checked. No browser warning/error logs in the checked sessions.
- Reduced-motion behavior is implemented via CSS media query plus runtime motion preference; a physical iPhone Safari pass remains useful before launch. Native share delivery was not sent during verification.

## Release state and future work

Published on Cloudflare: **https://fifty.geldred.workers.dev**. Application release `ebdbfbd`, Worker version `9f990b81-61b3-4c57-8436-ec383046e2c5`.

Launch required moving scores/news to ESPN’s public browser CORS endpoints: server fetches from both Cloudflare and Vercel returned 403. Browser requests use no custom server headers or credentials. Shared normalization and bounded/coalesced caching now live in `public/espn.js` and `public/feed.js`; Node compatibility adapters re-export them. Obsolete consumers cancel without cancelling active shared consumers. Optional X remains server-side and unconfigured.

The public release passed 26 tests, exact-byte checks for all nine assets, health/social checks, and 404 checks for env/repo/Finder files. First-party HTML/CSS/JS now totals 30,733 gzip bytes. Public mobile verification at 390px covered a real Dolphins–Raiders game, catch-up, populated stats/leaders and news, and switching to Packers–Vikings with the game ID reflected in the URL. No horizontal overflow or browser errors were found. The temporary Vercel project was removed; Cloudflare is the canonical deployment. See `WORKSTREAMS.md` for source state.

For an AI layer, prefer an on-demand “Explain this moment” response grounded in one selected play and a compact current game snapshot. Include freshness/source references, cache by play ID, and avoid fictional strategy/causal claims or unsupported player facts. Provider and credential setup are a separate explicit decision.
