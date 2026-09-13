const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const gzip = promisify(require("node:zlib").gzip);
const ESPN = require("./lib/espn");

// Keep secrets server-side and preserve explicit environment overrides.
if (fs.existsSync(path.join(__dirname, ".env"))) {
  for (const line of fs
    .readFileSync(path.join(__dirname, ".env"), "utf8")
    .split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !(match[1] in process.env))
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
const STATIC_DIR = path.join(__dirname, "public");
const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";
const cache = new Map(),
  pending = new Map();
async function cached(key, ttl, work) {
  const existing = cache.get(key);
  if (existing?.expires > Date.now()) return existing.value;
  if (pending.has(key)) return pending.get(key);
  const promise = (async () => {
    const value = await work();
    if (cache.size >= 200) {
      for (const [k, item] of cache)
        if (item.expires <= Date.now()) cache.delete(k);
      if (cache.size >= 200) cache.delete(cache.keys().next().value);
    }
    cache.set(key, { value, expires: Date.now() + ttl });
    return value;
  })();
  pending.set(key, promise);
  try {
    return await promise;
  } finally {
    pending.delete(key);
  }
}
async function fetchJson(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Fifty/2.0",
      Accept: "application/json",
      ...headers,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
  return response.json();
}
async function scoreboard(params) {
  const endpoint = new URL(ESPN_BASE + "/scoreboard");
  endpoint.searchParams.set("limit", "300");
  for (const [local, upstream] of [
    ["date", "dates"],
    ["season", "dates"],
    ["week", "week"],
    ["type", "seasontype"],
  ]) {
    if (params.has(local))
      endpoint.searchParams.set(upstream, params.get(local));
  }
  return cached(endpoint.href, 15000, async () => {
    const raw = await fetchJson(endpoint);
    const league = raw.leagues?.[0] || {};
    const games = (raw.events || []).map(ESPN.event);
    return {
      ok: true,
      fetchedAt: new Date().toISOString(),
      season: league.season,
      week: raw.week,
      calendar: (league.calendar || []).flatMap((group) =>
        (group.entries || []).map((e) => ({
          type: group.value,
          week: e.value,
          label: e.label,
          detail: e.detail,
        })),
      ),
      count: games.length,
      games,
    };
  });
}
async function game(id) {
  return cached("game:" + id, 12000, async () =>
    ESPN.summary(await fetchJson(ESPN_BASE + "/summary?event=" + id), id),
  );
}
function searchLinks(home, away) {
  return {
    x:
      "https://x.com/search?q=" +
      encodeURIComponent(`"${home}" "${away}"`) +
      "&f=live",
    reddit:
      "https://www.reddit.com/r/nfl/search/?q=" +
      encodeURIComponent(`${home} ${away}`) +
      "&restrict_sr=1&sort=new",
  };
}
async function social(home, away) {
  const links = searchLinks(home, away);
  if (!process.env.X_BEARER_TOKEN)
    return {
      ok: true,
      available: false,
      source: "x",
      reason: "not_configured",
      posts: [],
      links,
    };
  return cached(`social:${home}:${away}`, 120000, async () => {
    try {
      const url = new URL("https://api.x.com/2/tweets/search/recent");
      url.searchParams.set("query", `"${home}" "${away}" -is:retweet lang:en`);
      url.searchParams.set("max_results", "10");
      url.searchParams.set("tweet.fields", "created_at,author_id");
      url.searchParams.set("expansions", "author_id");
      url.searchParams.set("user.fields", "name,username");
      const raw = await fetchJson(url, {
        Authorization: `Bearer ${process.env.X_BEARER_TOKEN}`,
      });
      const users = new Map((raw.includes?.users || []).map((u) => [u.id, u]));
      return {
        ok: true,
        available: true,
        source: "x",
        fetchedAt: new Date().toISOString(),
        links,
        posts: (raw.data || []).map((p) => ({
          id: p.id,
          text: p.text,
          createdAt: p.created_at,
          author: users.get(p.author_id)?.username || "Unknown",
          url: `https://x.com/i/status/${p.id}`,
        })),
      };
    } catch {
      return {
        ok: true,
        available: false,
        source: "x",
        reason: "temporarily_unavailable",
        posts: [],
        links,
      };
    }
  });
}
async function context(id) {
  const detail = await game(id),
    teams = [detail.game.awayTeam, detail.game.homeTeam];
  const results = await Promise.allSettled(
    teams.map((t) =>
      cached("news:" + t.id, 300000, async () => {
        const raw = await fetchJson(
          ESPN_BASE + "/news?team=" + t.id + "&limit=12",
        );
        return raw.articles || [];
      }),
    ),
  );
  const news = [
    ...new Map(
      [
        ...detail.news,
        ...results.flatMap((r) =>
          r.status === "fulfilled" ? ESPN.relatedNews(r.value, teams, id) : [],
        ),
      ].map((n) => [n.url, n]),
    ).values(),
  ]
    .sort((a, b) => new Date(b.published) - new Date(a.published))
    .slice(0, 8);
  return {
    ok: true,
    fetchedAt: new Date().toISOString(),
    news,
    newsUnavailable:
      results.every((r) => r.status === "rejected") && !news.length,
    social: await social(teams[0].name, teams[1].name),
  };
}
function json(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
async function serve(req, res) {
  try {
    if (!["GET", "HEAD"].includes(req.method)) {
      res.setHeader("Allow", "GET, HEAD");
      return json(res, 405, { ok: false, error: "Method not allowed" });
    }
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health")
      return json(res, 200, {
        ok: true,
        service: "fifty-web",
        timestamp: new Date().toISOString(),
      });
    if (url.pathname === "/api/scoreboard") {
      for (const [key, pattern] of [
        ["date", /^\d{8}$/],
        ["season", /^20\d{2}$/],
        ["week", /^(?:[1-9]|[1-2]\d)$/],
        ["type", /^[1-3]$/],
      ])
        if (
          url.searchParams.has(key) &&
          !pattern.test(url.searchParams.get(key))
        )
          return json(res, 400, { ok: false, error: `Invalid ${key}` });
      if (url.searchParams.has("season") && url.searchParams.has("date"))
        return json(res, 400, { ok: false, error: "Choose a date or season" });
      return json(res, 200, await scoreboard(url.searchParams));
    }
    if (/^\/api\/(game|context)\//.test(url.pathname)) {
      const match = /^\/api\/(game|context)\/(\d{6,12})$/.exec(url.pathname);
      if (!match)
        return json(res, 400, { ok: false, error: "Invalid game ID" });
      return json(
        res,
        200,
        await (match[1] === "game" ? game(match[2]) : context(match[2])),
      );
    }
    if (url.pathname === "/api/social") {
      const home = url.searchParams.get("home") || "",
        away = url.searchParams.get("away") || "";
      if (![home, away].every((s) => /^[a-zA-Z0-9 .'-]{1,80}$/.test(s)))
        return json(res, 400, {
          ok: false,
          error: "Two valid team names are required",
        });
      return json(res, 200, await social(home, away));
    }
    if (url.pathname.startsWith("/api/"))
      return json(res, 404, { ok: false, error: "Route not found" });
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return json(res, 400, { ok: false, error: "Invalid path" });
    }
    const target = path.resolve(
      STATIC_DIR,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!target.startsWith(STATIC_DIR + path.sep))
      return json(res, 403, { ok: false, error: "Forbidden" });
    let body;
    try {
      body = await fsp.readFile(target);
    } catch {
      return json(res, 404, { ok: false, error: "File not found" });
    }
    const ext = path.extname(target);
    const compressed =
      [".html", ".js", ".css", ".svg", ".webmanifest"].includes(ext) &&
      /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    if (compressed) body = await gzip(body);
    res.writeHead(200, {
      "Content-Type": mime[ext] || "application/octet-stream",
      "Cache-Control": [".html", ".js", ".css"].includes(ext)
        ? "no-cache"
        : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      Vary: "Accept-Encoding",
      ...(compressed ? { "Content-Encoding": "gzip" } : {}),
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    console.error("Fifty request failed:", error.message);
    json(res, 502, {
      ok: false,
      error: "The game feed is temporarily unavailable. Please try again.",
    });
  }
}
const server = http.createServer(serve);
if (require.main === module)
  server.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "0.0.0.0",
    () =>
      console.log(
        `Fifty listening on http://${process.env.HOST || "0.0.0.0"}:${process.env.PORT || 3000}`,
      ),
  );
module.exports = { server, cached };
