(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./espn"));
  else root.FiftyFeed = factory(root.FiftyESPN);
})(typeof globalThis !== "undefined" ? globalThis : this, function (ESPN) {
// Shared feed logic: public CORS requests in browsers, optional proxy in Node.
const IN_BROWSER = typeof window !== "undefined";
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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, {
      headers: {
        ...(!IN_BROWSER ? { "User-Agent": "Fifty/2.0" } : {}),
        Accept: "application/json",
        ...headers,
      },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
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
async function social(home, away, token) {
  const links = searchLinks(home, away);
  if (IN_BROWSER) {
    try {
      return await fetchJson(
        "/api/social?" + new URLSearchParams({ home, away }),
      );
    } catch {
      return { ok: true, available: false, source: "x", reason: "temporarily_unavailable", posts: [], links };
    }
  }
  if (!token)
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
        Authorization: `Bearer ${token}`,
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
async function context(id, token) {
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
    social: await social(teams[0].name, teams[1].name, token),
  };
}
function json(code, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status: code,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}
async function route(request, env) {
  try {
    if (!["GET", "HEAD"].includes(request.method))
      return json(405, { ok: false, error: "Method not allowed" }, { Allow: "GET, HEAD" });
    const url = new URL(request.url);
    if (url.pathname === "/health")
      return json(200, {
        ok: true,
        service: "fifty-web",
        release: env.RELEASE_SHA || env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "local",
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
          return json(400, { ok: false, error: `Invalid ${key}` });
      if (url.searchParams.has("season") && url.searchParams.has("date"))
        return json(400, { ok: false, error: "Choose a date or season" });
      return json(200, await scoreboard(url.searchParams));
    }
    if (/^\/api\/(game|context)\//.test(url.pathname)) {
      const match = /^\/api\/(game|context)\/(\d{6,12})$/.exec(url.pathname);
      if (!match)
        return json(400, { ok: false, error: "Invalid game ID" });
      return json(
        200,
        await (match[1] === "game" ? game(match[2]) : context(match[2], env.X_BEARER_TOKEN)),
      );
    }
    if (url.pathname === "/api/social") {
      const home = url.searchParams.get("home") || "",
        away = url.searchParams.get("away") || "";
      if (![home, away].every((s) => /^[a-zA-Z0-9 .'-]{1,80}$/.test(s)))
        return json(400, {
          ok: false,
          error: "Two valid team names are required",
        });
      return json(200, await social(home, away, env.X_BEARER_TOKEN));
    }
    return json(404, { ok: false, error: "Route not found" });
  } catch (error) {
    console.error("Fifty API request failed:", error.message);
    return json(502, {
      ok: false,
      error: "The game feed is temporarily unavailable. Please try again.",
    });
  }
}
async function handleApi(request, env = {}) {
  const signal = request.signal;
  if (signal?.aborted) throw new DOMException("Request cancelled", "AbortError");
  // Cancel the consumer, keeping bounded shared work alive for other consumers.
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(new DOMException("Request cancelled", "AbortError"));
    signal?.addEventListener("abort", abort, { once: true });
  });
  try {
    const response = await Promise.race([route(request, env), cancelled]);
    if (request.method !== "HEAD") return response;
    return new Response(null, { status: response.status, headers: response.headers });
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}
return { handleApi, cached };
});
