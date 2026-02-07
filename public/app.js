const state = {
  scoreboard: null,
  selectedGameId: null,
  selectedGame: null,
  gameDetail: null,
  social: null,
  loading: {
    scoreboard: false,
    detail: false,
    social: false
  }
};

const MOCK_MODE = new URLSearchParams(window.location.search).get('mock') === '1';

const els = {
  clockText: document.getElementById('clockText'),
  venueText: document.getElementById('venueText'),
  awayName: document.getElementById('awayName'),
  awayScore: document.getElementById('awayScore'),
  awayProb: document.getElementById('awayProb'),
  awayPossession: document.getElementById('awayPossession'),
  awaySituation: document.getElementById('awaySituation'),
  awayRow: document.getElementById('awayRow'),
  homeName: document.getElementById('homeName'),
  homeScore: document.getElementById('homeScore'),
  homeProb: document.getElementById('homeProb'),
  homePossession: document.getElementById('homePossession'),
  homeSituation: document.getElementById('homeSituation'),
  homeRow: document.getElementById('homeRow'),
  chartLeaderLabel: document.getElementById('chartLeaderLabel'),
  chartLeaderPct: document.getElementById('chartLeaderPct'),
  chartTrailerLabel: document.getElementById('chartTrailerLabel'),
  chartTrailerPct: document.getElementById('chartTrailerPct'),
  chartMeta: document.getElementById('chartMeta'),
  chartLine: document.getElementById('chartLine'),
  chartAreaFill: document.getElementById('chartAreaFill'),
  socialFeed: document.getElementById('socialFeed'),
  socialSource: document.getElementById('socialSource'),
  drivesFeed: document.getElementById('drivesFeed')
};

function formatDateTime(iso) {
  if (!iso) return '--';
  const date = new Date(iso);
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function relativeTime(iso) {
  if (!iso) return '';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const deltaSec = Math.round((Date.now() - ts) / 1000);
  if (Math.abs(deltaSec) < 60) return 'just now';
  const minutes = Math.round(deltaSec / 60);
  if (Math.abs(minutes) < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  return `${days}d`;
}

async function api(path) {
  if (MOCK_MODE) {
    if (path.startsWith('/api/scoreboard')) {
      return {
        ...MOCK_SCOREBOARD,
        fetchedAt: new Date().toISOString()
      };
    }
    if (path.startsWith(`/api/game/${MOCK_EVENT_ID}`) || path.startsWith('/api/game/')) {
      return {
        ...MOCK_GAME_DETAIL,
        fetchedAt: new Date().toISOString()
      };
    }
    if (path.startsWith('/api/social')) {
      return {
        ...MOCK_SOCIAL,
        fetchedAt: new Date().toISOString()
      };
    }
  }

  const response = await fetch(path);
  const payload = await response.json();
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

function sanitizeColor(input, fallback) {
  if (typeof input !== 'string') return fallback;
  if (/^#[0-9a-f]{6}$/i.test(input)) return input;
  return fallback;
}

function setTheme(homeColor, awayColor) {
  const root = document.documentElement;
  root.style.setProperty('--accent-home', sanitizeColor(homeColor, '#0d4d86'));
  root.style.setProperty('--accent-away', sanitizeColor(awayColor, '#7f1d2d'));
}

function gameStatusLabel(game) {
  if (!game?.status) return '';
  const { state, shortDetail, description, period, displayClock } = game.status;
  if (state === 'in') {
    return `${displayClock || ''} Q${period || ''}`.trim();
  }
  return shortDetail || description || '--';
}

function toYyyyMmDd(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function addDays(baseDate, offsetDays) {
  const next = new Date(baseDate);
  next.setDate(next.getDate() + offsetDays);
  return next;
}

async function resolveFeaturedScoreboard(initialPayload) {
  if ((initialPayload?.games || []).length > 0) {
    return initialPayload;
  }

  const today = new Date();
  const offsets = [1, 2, 3, 4, 5, 6, 7, -1, -2, -3];
  for (const offset of offsets) {
    const date = toYyyyMmDd(addDays(today, offset));
    const payload = await api(`/api/scoreboard?date=${date}`);
    if ((payload?.games || []).length > 0) {
      return payload;
    }
  }

  return initialPayload;
}

function renderHero() {
  const game = state.selectedGame;
  if (!game) {
    els.clockText.textContent = '--';
    els.venueText.textContent = 'Waiting for live data...';
    return;
  }

  const away = game.awayTeam;
  const home = game.homeTeam;

  // Clock pill
  els.clockText.textContent = gameStatusLabel(game) || '--';
  els.venueText.textContent = game.venue || '--';

  // Team names & scores
  els.awayName.textContent = away.shortDisplayName || away.name || 'Away';
  els.homeName.textContent = home.shortDisplayName || home.name || 'Home';
  els.awayScore.textContent = away.score ?? '0';
  els.homeScore.textContent = home.score ?? '0';

  // Possession indicators & situation text
  const possessionId = game?.situation?.possession || null;
  const situationText = game?.situation?.shortDownDistanceText || game?.situation?.downDistanceText || null;

  const awayHasBall = possessionId === away.id;
  const homeHasBall = possessionId === home.id;

  // Away possession badge
  els.awayPossession.textContent = '🏈 BALL';
  els.awayPossession.classList.toggle('active', awayHasBall);
  els.awaySituation.textContent = situationText || '';
  els.awaySituation.classList.toggle('active', awayHasBall && !!situationText);

  // Home possession badge
  els.homePossession.textContent = '🏈 BALL';
  els.homePossession.classList.toggle('active', homeHasBall);
  els.homeSituation.textContent = situationText || '';
  els.homeSituation.classList.toggle('active', homeHasBall && !!situationText);

  // Swap row backgrounds based on possession
  els.awayRow.className = awayHasBall ? 'team-row team-row-possession' : 'team-row team-row-alt';
  els.homeRow.className = homeHasBall ? 'team-row team-row-possession' : 'team-row team-row-alt';

  // Win probabilities
  const snap = state.gameDetail?.probability?.snapshot;
  if (snap) {
    els.homeProb.textContent = `${Math.round(snap.homeWinPct)}%`;
    els.awayProb.textContent = `${Math.round(snap.awayWinPct)}%`;
  } else {
    els.homeProb.textContent = '50%';
    els.awayProb.textContent = '50%';
  }

  setTheme(home.color, away.color);
  updateChartCallouts();
}

function updateChartCallouts() {
  const game = state.selectedGame;
  if (!game) {
    els.chartLeaderLabel.textContent = 'Win';
    els.chartLeaderPct.textContent = '50%';
    els.chartTrailerLabel.textContent = 'Win';
    els.chartTrailerPct.textContent = '50%';
    return;
  }

  const snap = state.gameDetail?.probability?.snapshot;
  const homePct = Math.round(snap?.homeWinPct ?? 50);
  const awayPct = Math.round(snap?.awayWinPct ?? 50);
  const home = game.homeTeam?.shortDisplayName || game.homeTeam?.name || 'Home';
  const away = game.awayTeam?.shortDisplayName || game.awayTeam?.name || 'Away';

  // Leader goes in the header, trailer goes in the bottom overlay
  if (homePct >= awayPct) {
    els.chartLeaderLabel.textContent = `${home} Win`;
    els.chartLeaderPct.textContent = `${homePct}%`;
    els.chartTrailerLabel.textContent = `${away} Win`;
    els.chartTrailerPct.textContent = `${awayPct}%`;
  } else {
    els.chartLeaderLabel.textContent = `${away} Win`;
    els.chartLeaderPct.textContent = `${awayPct}%`;
    els.chartTrailerLabel.textContent = `${home} Win`;
    els.chartTrailerPct.textContent = `${homePct}%`;
  }
}

function drawChart() {
  const timeline = state.gameDetail?.probability?.timeline || [];

  // Build data points as [x, homeWinPct] where x is 0-100
  let dataPoints;
  if (timeline.length > 0) {
    dataPoints = timeline.map((point, index) => {
      const x = (index / Math.max(1, timeline.length - 1)) * 100;
      return [x, point.homeWinPct];
    });
  } else {
    const snap = state.gameDetail?.probability?.snapshot;
    const pct = snap?.homeWinPct ?? 50;
    dataPoints = [[0, pct], [100, pct]];
  }

  // Convert to SVG coordinate string (Y: 0=top=100%, 100=bottom=0%)
  const maxX = dataPoints[dataPoints.length - 1][0];
  const pointsString = dataPoints.map(([x, y]) => `${x},${100 - y}`).join(' ');

  // Update polyline
  els.chartLine.setAttribute('points', pointsString);

  // Update area fill polygon
  const areaPoints = `0,100 ${pointsString} ${maxX},100`;
  els.chartAreaFill.setAttribute('points', areaPoints);

  // Update viewBox to match data range
  const svgEl = document.getElementById('probChartSvg');
  svgEl.setAttribute('viewBox', `0 0 ${Math.max(maxX, 1)} 100`);

  // Update meta text
  const snap = state.gameDetail?.probability?.snapshot;
  const source = snap?.source || 'neutral';
  const timelineCount = timeline.length;
  els.chartMeta.textContent = timelineCount
    ? `${timelineCount} Win-Probability Points • Live`
    : `No live timeline yet • ${source}`;
}

function renderSocial() {
  const social = state.social;
  const container = els.socialFeed;
  container.innerHTML = '';

  if (!social) {
    container.innerHTML = '<div class="empty">Loading game chatter...</div>';
    els.socialSource.textContent = '...';
    return;
  }

  els.socialSource.textContent = social.source === 'x' ? 'X API' : 'Reddit fallback';

  const posts = social.posts || [];
  if (!posts.length) {
    container.innerHTML = '<div class="empty">No relevant posts found for this matchup yet.</div>';
    return;
  }

  for (const post of posts.slice(0, 12)) {
    const item = document.createElement('article');
    item.className = 'feed-item';
    const authorLabel = post.author?.username
      ? `@${post.author.username}`
      : post.author?.name || 'unknown';

    item.innerHTML = `
      <div class="feed-item-header">
        <span class="feed-item-author">${authorLabel}</span>
        <span class="feed-item-time">${relativeTime(post.createdAt)}</span>
      </div>
      <p class="feed-item-text"><a href="${post.url}" target="_blank" rel="noreferrer">${post.text}</a></p>
    `;
    container.appendChild(item);
  }
}

function renderDrives() {
  const container = els.drivesFeed;
  container.innerHTML = '';

  const detail = state.gameDetail;
  if (!detail) {
    container.innerHTML = '<div class="empty">Loading drives...</div>';
    return;
  }

  const drives = [];
  if (detail.drives?.current) {
    drives.push({ ...detail.drives.current, isCurrent: true });
  }
  drives.push(...(detail.drives?.recent || []).slice().reverse());

  if (!drives.length) {
    container.innerHTML = '<div class="empty">Drive data becomes available once the game starts.</div>';
    return;
  }

  for (const drive of drives.slice(0, 8)) {
    const card = document.createElement('article');
    card.className = 'drive-item';

    const title = drive.isCurrent ? 'Current drive' : drive.result || 'Drive';
    const isTouchdown = !drive.isCurrent && title.toLowerCase().includes('touchdown');
    const titleClass = drive.isCurrent ? 'drive-item-title current' : isTouchdown ? 'drive-item-title touchdown' : 'drive-item-title';

    card.innerHTML = `
      <div class="drive-item-header">
        <span class="${titleClass}">${title}</span>
        <div class="drive-item-stats">
          <span class="drive-item-stat">${drive.timeElapsed || '--'}</span>
          <span class="drive-item-stat">${drive.yards ?? '--'} yds</span>
        </div>
      </div>
      <div class="drive-item-range">
        <span>${drive.start?.downDistanceText || ''}</span>
        <div class="drive-item-range-line"></div>
        <span>${drive.end?.downDistanceText || title}</span>
      </div>
    `;
    container.appendChild(card);
  }
}

async function loadScoreboard() {
  state.loading.scoreboard = true;
  try {
    const payload = await api('/api/scoreboard');
    const featured = await resolveFeaturedScoreboard(payload);
    state.scoreboard = featured;
    const games = featured.games || [];
    const stillExists = games.some((g) => g.id === state.selectedGameId);
    if (!stillExists) {
      state.selectedGameId = games[0]?.id || null;
    }

    state.selectedGame = games.find((g) => g.id === state.selectedGameId) || games[0] || null;

    if (state.selectedGame && state.selectedGame.id !== state.selectedGameId) {
      state.selectedGameId = state.selectedGame.id;
    }

    renderHero();
  } catch (error) {
    els.venueText.textContent = `Scoreboard error: ${error.message}`;
  } finally {
    state.loading.scoreboard = false;
  }
}

async function loadGameDetail() {
  if (!state.selectedGameId) return;

  state.loading.detail = true;
  try {
    const payload = await api(`/api/game/${state.selectedGameId}`);
    state.gameDetail = payload;

    const maybeMatch = state.scoreboard?.games?.find((game) => game.id === state.selectedGameId);
    if (maybeMatch) {
      state.selectedGame = maybeMatch;
      state.selectedGame.homeTeam.score = payload.game.homeTeam.score;
      state.selectedGame.awayTeam.score = payload.game.awayTeam.score;
    }

    setTheme(payload.game.homeTeam.color, payload.game.awayTeam.color);
    updateChartCallouts();
    renderHero();
    drawChart();
    renderDrives();

    await loadSocial();
  } catch (error) {
    els.chartMeta.textContent = `Game detail error: ${error.message}`;
  } finally {
    state.loading.detail = false;
  }
}

async function loadSocial() {
  const game = state.gameDetail?.game || state.selectedGame;
  if (!game) return;

  state.loading.social = true;
  try {
    const home = game.homeTeam.displayName || game.homeTeam.name;
    const away = game.awayTeam.displayName || game.awayTeam.name;
    state.social = await api(`/api/social?home=${encodeURIComponent(home)}&away=${encodeURIComponent(away)}`);
    renderSocial();
  } catch (error) {
    state.social = {
      source: 'error',
      posts: [],
      error: error.message
    };
    renderSocial();
  } finally {
    state.loading.social = false;
  }
}

const pollingTimers = [];

function stopPolling() {
  for (const id of pollingTimers) {
    clearInterval(id);
  }
  pollingTimers.length = 0;
}

function startPolling() {
  stopPolling();

  pollingTimers.push(
    window.setInterval(() => {
      loadScoreboard().then(() => {
        if (state.selectedGameId) {
          loadGameDetail();
        }
      });
    }, 30000)
  );

  pollingTimers.push(
    window.setInterval(() => {
      if (state.selectedGameId) {
        loadGameDetail();
      }
    }, 20000)
  );

  pollingTimers.push(
    window.setInterval(() => {
      if (state.selectedGameId) {
        loadSocial();
      }
    }, 60000)
  );
}

function debounce(fn, delayMs) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delayMs);
  };
}

function bindEvents() {
  window.addEventListener('resize', debounce(() => {
    drawChart();
  }, 150));
}

// Populate grid lines dynamically
function initGridlines() {
  const container = document.querySelector('.chart-gridlines');
  if (!container) return;
  // Add 4 inner gridlines (plus the 2 from ::before/::after = 6 total)
  for (let i = 0; i < 4; i++) {
    const line = document.createElement('div');
    line.className = 'chart-gridline';
    container.appendChild(line);
  }
}

async function boot() {
  initGridlines();
  bindEvents();
  await loadScoreboard();
  await loadGameDetail();
  renderSocial();
  renderDrives();
  drawChart();
  startPolling();
}

boot();
