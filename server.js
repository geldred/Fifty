const http = require('http');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { URL } = require('url');

function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) {
    return;
  }

  const raw = fs.readFileSync(envPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const STATIC_DIR = path.join(__dirname, 'public');
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

const CACHE_MAX_ENTRIES = 200;
const cache = new Map();

function evictExpiredCache() {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) {
      cache.delete(key);
    }
  }
}

function withCors(headers = {}) {
  return {
    ...headers,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, withCors(JSON_HEADERS));
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message, details = null) {
  sendJson(res, statusCode, {
    ok: false,
    error: message,
    details
  });
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function toPct(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  const n = Number(value);
  if (n > 1) {
    return clamp(Number(n.toFixed(1)), 0, 100);
  }
  return clamp(Number((n * 100).toFixed(1)), 0, 100);
}

function colorHex(raw, fallback = '#0d3b66') {
  if (!raw) {
    return fallback;
  }
  const normalized = String(raw).replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `#${normalized.toLowerCase()}`;
  }
  return fallback;
}

function nowIso() {
  return new Date().toISOString();
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

async function fetchJson(url, options = {}) {
  const timeoutMs = options.timeoutMs || 12000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'fifty-web/1.0',
        Accept: 'application/json',
        ...(options.headers || {})
      },
      signal: controller.signal
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Upstream ${response.status}: ${text.slice(0, 180)}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function withCache(key, ttlMs, work) {
  const existing = cache.get(key);
  if (existing && existing.expiresAt > Date.now()) {
    return existing.data;
  }

  const data = await work();

  if (cache.size >= CACHE_MAX_ENTRIES) {
    evictExpiredCache();
  }
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }

  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs
  });
  return data;
}

function normalizeTeam(competitor) {
  const team = competitor?.team || {};
  return {
    id: competitor?.id || null,
    abbreviation: team.abbreviation || null,
    name: team.name || team.shortDisplayName || null,
    displayName: team.displayName || null,
    shortDisplayName: team.shortDisplayName || team.name || null,
    logo: team.logo || team.logos?.[0]?.href || null,
    color: colorHex(team.color, '#164e63'),
    alternateColor: colorHex(team.alternateColor, '#0f172a'),
    score: competitor?.score ?? null,
    winner: Boolean(competitor?.winner)
  };
}

function normalizeEvent(event) {
  const competition = event?.competitions?.[0] || {};
  const competitors = competition?.competitors || [];
  const home = normalizeTeam(competitors.find((c) => c.homeAway === 'home'));
  const away = normalizeTeam(competitors.find((c) => c.homeAway === 'away'));
  const status = competition?.status || event?.status || {};
  const statusType = status.type || {};
  const situation = competition?.situation || null;
  const odds = competition?.odds?.[0] || null;

  return {
    id: event?.id,
    uid: event?.uid,
    name: event?.name,
    date: event?.date,
    shortName: event?.shortName,
    week: event?.week?.text || null,
    seasonType: event?.season?.type || null,
    status: {
      state: statusType?.state || null,
      detail: statusType?.detail || null,
      shortDetail: statusType?.shortDetail || null,
      description: statusType?.description || null,
      period: status?.period ?? null,
      displayClock: status?.displayClock || null,
      completed: Boolean(statusType?.completed)
    },
    venue: competition?.venue?.fullName || null,
    broadcasts: ensureArray(competition?.broadcasts).map((b) => b?.names || []).flat().filter(Boolean),
    homeTeam: home,
    awayTeam: away,
    situation: situation
      ? {
          possession: situation?.possession,
          lastPlay: situation?.lastPlay?.text || null,
          downDistanceText: situation?.downDistanceText || null,
          shortDownDistanceText: situation?.shortDownDistanceText || null
        }
      : null,
    odds: odds
      ? {
          details: odds.details || null,
          overUnder: odds.overUnder ?? null
        }
      : null,
    theme: {
      primary: home.color,
      accent: away.color
    }
  };
}

function flattenPlays(summary) {
  const plays = [];

  for (const drive of ensureArray(summary?.drives?.previous)) {
    if (Array.isArray(drive?.plays)) {
      plays.push(...drive.plays);
    }
  }

  if (Array.isArray(summary?.drives?.current?.plays)) {
    plays.push(...summary.drives.current.plays);
  }

  return plays;
}

function parseWinProbability(summary) {
  const plays = flattenPlays(summary);
  const playById = new Map(plays.map((play) => [String(play.id), play]));
  const winprob = Array.isArray(summary?.winprobability) ? summary.winprobability : [];

  return winprob.map((point, index) => {
    const play = playById.get(String(point.playId));
    const homeWinPct = toPct(point.homeWinPercentage) ?? 50;

    return {
      index,
      playId: point.playId,
      homeWinPct,
      awayWinPct: Number((100 - homeWinPct).toFixed(1)),
      tiePct: toPct(point.tiePercentage) || 0,
      period: play?.period?.number ?? null,
      clock: play?.clock?.displayValue || null,
      text: play?.text || null,
      scoringPlay: Boolean(play?.scoringPlay),
      homeScore: play?.homeScore ?? null,
      awayScore: play?.awayScore ?? null,
      downDistanceText: play?.end?.downDistanceText || null,
      possessionText: play?.end?.possessionText || null,
      wallclock: play?.wallclock || null
    };
  });
}

function summarizeDrive(drive) {
  if (!drive) {
    return null;
  }

  return {
    id: drive.id || null,
    teamId: drive?.team?.id || null,
    result: drive.result || drive.displayResult || null,
    shortResult: drive.shortDisplayResult || null,
    yards: drive.yards ?? null,
    timeElapsed: drive.timeElapsed?.displayValue || null,
    start: drive.start
      ? {
          period: drive.start.period?.number ?? null,
          clock: drive.start.clock?.displayValue || null,
          text: drive.start.text || null,
          yardLine: drive.start.yardLine ?? null,
          downDistanceText: drive.start.downDistanceText || null
        }
      : null,
    end: drive.end
      ? {
          period: drive.end.period?.number ?? null,
          clock: drive.end.clock?.displayValue || null,
          text: drive.end.text || null,
          yardLine: drive.end.yardLine ?? null,
          downDistanceText: drive.end.downDistanceText || null
        }
      : null
  };
}

function parsePredictor(summary, homeTeamId) {
  const predictor = summary?.predictor;
  if (!predictor?.homeTeam || !predictor?.awayTeam) {
    return null;
  }

  const homeProjection = Number(predictor.homeTeam.gameProjection);
  const awayProjection = Number(predictor.awayTeam.gameProjection);

  if (Number.isNaN(homeProjection) || Number.isNaN(awayProjection)) {
    return null;
  }

  return {
    source: predictor.header || 'Matchup Predictor',
    homeWinPct: Number(homeProjection.toFixed(1)),
    awayWinPct: Number(awayProjection.toFixed(1)),
    homeTeamId: predictor.homeTeam.id || homeTeamId,
    awayTeamId: predictor.awayTeam.id || null
  };
}

function sanitizeText(input) {
  return String(input || '').replace(/\s+/g, ' ').trim();
}

function buildSocialQuery(home, away) {
  const h = sanitizeText(home).split(' ').slice(-1)[0] || home;
  const a = sanitizeText(away).split(' ').slice(-1)[0] || away;
  const q = `(${h} OR ${home}) (${a} OR ${away}) (NFL OR football) -is:retweet lang:en`;
  return q.slice(0, 450);
}

async function fetchSocialFromX(homeName, awayName) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) {
    return null;
  }

  const query = buildSocialQuery(homeName, awayName);
  const endpoint = new URL('https://api.x.com/2/tweets/search/recent');
  endpoint.searchParams.set('max_results', '20');
  endpoint.searchParams.set('tweet.fields', 'created_at,public_metrics,author_id,lang');
  endpoint.searchParams.set('expansions', 'author_id');
  endpoint.searchParams.set('user.fields', 'name,username,profile_image_url,verified');
  endpoint.searchParams.set('query', query);

  let payload;
  try {
    payload = await fetchJson(endpoint.toString(), {
      timeoutMs: 9000,
      headers: {
        Authorization: `Bearer ${token}`
      }
    });
  } catch (error) {
    return {
      source: 'x',
      error: error.message,
      posts: []
    };
  }

  const users = new Map((payload.includes?.users || []).map((u) => [u.id, u]));
  const posts = (payload.data || []).map((tweet) => {
    const author = users.get(tweet.author_id) || {};
    return {
      id: tweet.id,
      source: 'x',
      text: tweet.text,
      createdAt: tweet.created_at,
      author: {
        name: author.name || 'Unknown',
        username: author.username || null,
        avatar: author.profile_image_url || null,
        verified: Boolean(author.verified)
      },
      metrics: {
        likes: tweet.public_metrics?.like_count || 0,
        reposts: tweet.public_metrics?.retweet_count || 0,
        replies: tweet.public_metrics?.reply_count || 0
      },
      url: `https://x.com/${author.username || 'i'}/status/${tweet.id}`
    };
  });

  return {
    source: 'x',
    query,
    posts
  };
}

async function fetchSocialFromReddit(homeName, awayName) {
  const query = `${homeName} ${awayName} nfl`;
  const endpoint = new URL('https://www.reddit.com/search.json');
  endpoint.searchParams.set('q', query);
  endpoint.searchParams.set('sort', 'new');
  endpoint.searchParams.set('limit', '20');
  endpoint.searchParams.set('t', 'week');

  const payload = await fetchJson(endpoint.toString(), {
    timeoutMs: 9000,
    headers: {
      'User-Agent': 'fifty-web/1.0 (contact: local-dev)'
    }
  });

  const posts = (payload?.data?.children || [])
    .map((entry) => entry.data)
    .filter((post) => {
      const title = (post?.title || '').toLowerCase();
      return title.includes(homeName.toLowerCase().split(' ').slice(-1)[0]) || title.includes(awayName.toLowerCase().split(' ').slice(-1)[0]);
    })
    .slice(0, 12)
    .map((post) => ({
      id: post.id,
      source: 'reddit',
      text: post.title,
      createdAt: new Date((post.created_utc || 0) * 1000).toISOString(),
      author: {
        name: post.author || 'reddit-user',
        username: post.author || null,
        avatar: null,
        verified: false
      },
      metrics: {
        likes: post.score || 0,
        reposts: 0,
        replies: post.num_comments || 0
      },
      url: `https://www.reddit.com${post.permalink || ''}`
    }));

  return {
    source: 'reddit',
    query,
    posts
  };
}

async function getScoreboard(date) {
  const endpoint = new URL(`${ESPN_BASE}/scoreboard`);
  endpoint.searchParams.set('limit', '300');
  if (date) {
    endpoint.searchParams.set('dates', date);
  }

  return withCache(`scoreboard:${date || 'default'}`, 15000, async () => {
    const raw = await fetchJson(endpoint.toString());
    const games = (raw.events || []).map(normalizeEvent);

    const byState = {
      live: games.filter((g) => g.status.state === 'in'),
      upcoming: games.filter((g) => g.status.state === 'pre'),
      final: games.filter((g) => g.status.state === 'post')
    };

    return {
      ok: true,
      fetchedAt: nowIso(),
      requestedDate: date || null,
      season: raw.leagues?.[0]?.season || null,
      week: raw.week || null,
      count: games.length,
      games,
      byState
    };
  });
}

async function getGameSummary(eventId) {
  return withCache(`summary:${eventId}`, 12000, async () => {
    const endpoint = `${ESPN_BASE}/summary?event=${encodeURIComponent(eventId)}`;
    const summary = await fetchJson(endpoint);

    const competition = summary?.header?.competitions?.[0] || null;
    if (!competition) {
      throw new Error('Game not found in summary payload.');
    }

    const homeRaw = competition.competitors?.find((c) => c.homeAway === 'home');
    const awayRaw = competition.competitors?.find((c) => c.homeAway === 'away');
    const homeTeam = normalizeTeam(homeRaw);
    const awayTeam = normalizeTeam(awayRaw);

    const winProbTimeline = parseWinProbability(summary);
    const latest = winProbTimeline[winProbTimeline.length - 1] || null;
    const predictor = parsePredictor(summary, homeTeam.id);

    let snapshot;
    if (latest) {
      snapshot = {
        source: 'live',
        homeWinPct: latest.homeWinPct,
        awayWinPct: latest.awayWinPct,
        tiePct: latest.tiePct
      };
    } else if (predictor) {
      snapshot = {
        source: 'predictor',
        homeWinPct: predictor.homeWinPct,
        awayWinPct: predictor.awayWinPct,
        tiePct: 0
      };
    } else {
      snapshot = {
        source: 'neutral',
        homeWinPct: 50,
        awayWinPct: 50,
        tiePct: 0
      };
    }

    const recentDrives = ensureArray(summary?.drives?.previous).slice(-5).map(summarizeDrive);
    const newsArticles = ensureArray(summary?.news?.articles || summary?.news);

    return {
      ok: true,
      fetchedAt: nowIso(),
      game: {
        id: eventId,
        date: summary?.header?.competitions?.[0]?.date || null,
        status: competition.status || null,
        shortName: summary?.header?.shortName || null,
        venue: competition?.venue?.fullName || null,
        homeTeam,
        awayTeam,
        situation: competition?.situation || null,
        odds: competition?.odds?.[0] || null,
        broadcasts: ensureArray(competition?.broadcasts)
          .map((b) => b?.names || b?.media?.shortName || null)
          .flat()
          .filter(Boolean)
      },
      probability: {
        snapshot,
        predictor,
        timeline: winProbTimeline
      },
      drives: {
        current: summarizeDrive(summary?.drives?.current),
        recent: recentDrives
      },
      scoringPlays: ensureArray(summary?.scoringPlays).slice(-8).map((play) => ({
        id: play.id,
        text: play.text,
        awayScore: play.awayScore,
        homeScore: play.homeScore,
        period: play.period?.number || null,
        clock: play.clock?.displayValue || null,
        team: play.team?.abbreviation || null
      })),
      news: newsArticles.slice(0, 6).map((item) => ({
        headline: item.headline,
        description: item.description || null,
        published: item.published || null,
        byline: item.byline || null,
        url: item.links?.web?.href || null,
        image: item.images?.[0]?.url || null
      }))
    };
  });
}

async function getSocialFeed(homeName, awayName) {
  return withCache(`social:${homeName}:${awayName}:${Boolean(process.env.X_BEARER_TOKEN)}`, 45000, async () => {
    const fromX = await fetchSocialFromX(homeName, awayName);
    if (fromX && fromX.posts.length > 0) {
      return {
        ok: true,
        fetchedAt: nowIso(),
        ...fromX
      };
    }

    const fallback = await fetchSocialFromReddit(homeName, awayName);
    return {
      ok: true,
      fetchedAt: nowIso(),
      ...fallback,
      fallbackReason: fromX?.error || (!process.env.X_BEARER_TOKEN ? 'X_BEARER_TOKEN not configured' : null)
    };
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

async function serveStatic(req, res, pathname) {
  let safePath = pathname;
  if (safePath === '/' || safePath === '') {
    safePath = '/index.html';
  }

  const normalized = path.normalize(safePath).replace(/^\/+/, '');
  const resolved = path.join(STATIC_DIR, normalized);

  if (!resolved.startsWith(STATIC_DIR)) {
    sendError(res, 403, 'Forbidden path.');
    return;
  }

  let target = resolved;
  try {
    const stats = await fsp.stat(target);
    if (stats.isDirectory()) {
      target = path.join(target, 'index.html');
    }
  } catch {
    target = path.join(STATIC_DIR, 'index.html');
  }

  try {
    const data = await fsp.readFile(target);
    const ext = path.extname(target).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(data);
  } catch {
    sendError(res, 404, 'Not found.');
  }
}

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    sendError(res, 400, 'Missing request URL.');
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, withCors());
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname === '/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'fifty-web',
        timestamp: nowIso()
      });
      return;
    }

    if (pathname === '/api/scoreboard') {
      const date = parsedUrl.searchParams.get('date');
      const scoreboard = await getScoreboard(date);
      sendJson(res, 200, scoreboard);
      return;
    }

    if (pathname.startsWith('/api/game/')) {
      const id = pathname.split('/').pop();
      if (!id) {
        sendError(res, 400, 'Missing game id.');
        return;
      }

      const summary = await getGameSummary(id);
      sendJson(res, 200, summary);
      return;
    }

    if (pathname === '/api/social') {
      const home = sanitizeText(parsedUrl.searchParams.get('home'));
      const away = sanitizeText(parsedUrl.searchParams.get('away'));
      if (!home || !away) {
        sendError(res, 400, 'Both home and away query params are required.');
        return;
      }

      const MAX_TEAM_NAME_LEN = 80;
      if (home.length > MAX_TEAM_NAME_LEN || away.length > MAX_TEAM_NAME_LEN) {
        sendError(res, 400, `Team names must be ${MAX_TEAM_NAME_LEN} characters or fewer.`);
        return;
      }

      if (!/^[a-zA-Z0-9\s.\-']+$/.test(home) || !/^[a-zA-Z0-9\s.\-']+$/.test(away)) {
        sendError(res, 400, 'Team names contain invalid characters.');
        return;
      }

      const social = await getSocialFeed(home, away);
      sendJson(res, 200, social);
      return;
    }

    await serveStatic(req, res, pathname);
  } catch (error) {
    const detail = error.message || 'Unknown error';
    process.stderr.write(`[${nowIso()}] ${req.method} ${pathname} -> 500: ${detail}\n`);
    sendError(res, 500, 'Internal server error.', process.env.NODE_ENV === 'production' ? null : detail);
  }
});

if (!fs.existsSync(STATIC_DIR)) {
  fs.mkdirSync(STATIC_DIR, { recursive: true });
}

server.listen(PORT, HOST, () => {
  process.stdout.write(`Fifty web app listening on http://${HOST}:${PORT}\n`);
});
