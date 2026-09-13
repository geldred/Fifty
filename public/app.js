"use strict";
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const DEMO = params.get("demo") === "1" || params.get("mock") === "1";
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const state = {
  board: null,
  detail: null,
  context: null,
  id: params.get("game"),
  tab: "pulse",
  plays: "scoring",
  savedOnly: false,
  favorites: [],
  filter: {
    season: params.get("season"),
    week: params.get("week"),
    type: params.get("type"),
  },
  boardVersion: 0,
  selection: 0,
  lastSuccess: null,
  timer: null,
  boardController: null,
  detailController: null,
  contextController: null,
  refreshing: false,
  boardError: false,
  contextAt: 0,
  lastScores: null,
};
try {
  const saved = JSON.parse(localStorage.getItem("fifty:saved") || "[]");
  state.favorites = Array.isArray(saved)
    ? saved.filter((x) => typeof x === "string").slice(0, 200)
    : [];
} catch {}
const safeUrl = (value) => {
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
}
function link(text, url, cls) {
  const node = el("a", text, cls);
  const safe = safeUrl(url);
  if (safe) {
    node.href = safe;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
  }
  return node;
}
function image(url, cls, alt = "") {
  const img = el("img", null, cls);
  img.alt = alt;
  img.loading = "lazy";
  img.decoding = "async";
  const safe = safeUrl(url);
  if (safe) img.src = safe;
  else img.hidden = true;
  img.addEventListener(
    "error",
    () => {
      img.hidden = true;
    },
    { once: true },
  );
  return img;
}
function empty(target, title, body) {
  const div = el("div", null, "empty-state");
  div.append(el("strong", title), el("p", body));
  target.replaceChildren(div);
}
function animate(node) {
  if (motion.matches || document.body.dataset.keyboard === "true") return;
  node.classList.remove("panel-enter");
  requestAnimationFrame(() => node.classList.add("panel-enter"));
}
function notice(text = "") {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
let toastTimer;
function toast(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").classList.add("visible");
  toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2800);
}
function currentGame() {
  return (
    state.detail?.game || state.board?.games.find((g) => g.id === state.id)
  );
}
function dateText(date, full = false) {
  if (!date || Number.isNaN(new Date(date).getTime()))
    return "Time to be confirmed";
  return new Date(date).toLocaleString(
    [],
    full
      ? {
          weekday: "long",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      : { weekday: "short", hour: "numeric", minute: "2-digit" },
  );
}
function age(date) {
  if (!date || Number.isNaN(new Date(date).getTime())) return "";
  const mins = Math.max(0, (Date.now() - new Date(date)) / 60000);
  return mins < 60
    ? `${Math.max(1, Math.round(mins))}m ago`
    : mins < 1440
      ? `${Math.floor(mins / 60)}h ago`
      : new Date(date).toLocaleDateString([], {
          month: "short",
          day: "numeric",
        });
}
function connection(ok = true) {
  const node = $("connection");
  node.className = "connection" + (ok ? " good" : " offline");
  node.textContent = DEMO
    ? "Demo mode"
    : !navigator.onLine
      ? "Offline"
      : ok
        ? "Updated " +
          new Date().toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })
        : "Retrying feed";
}
async function api(path, signal) {
  if (DEMO) return window.FiftyDemo.get(path);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 14000);
  try {
    const response = await window.FiftyFeed.handleApi(
      new Request(new URL(path, location.href), { signal: controller.signal }),
    );
    const data = await response.json();
    if (!response.ok || data.ok === false)
      throw new Error(data.error || "Unable to reach the game feed.");
    return data;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
function updateUrl(push = false) {
  const url = new URL(location.href);
  for (const key of ["season", "week", "type"])
    state.filter[key]
      ? url.searchParams.set(key, state.filter[key])
      : url.searchParams.delete(key);
  if (state.id) url.searchParams.set("game", state.id);
  else url.searchParams.delete("game");
  if (url.href !== location.href)
    history[push ? "pushState" : "replaceState"]({}, "", url);
}
function renderCalendar() {
  const board = state.board;
  if (!board) return;
  const season = String(
    state.filter.season || board.season?.year || new Date().getFullYear(),
  );
  const latest = Math.max(+season, new Date().getFullYear());
  $("seasonSelect").replaceChildren(
    ...Array.from({ length: 4 }, (_, i) => {
      const option = el("option", `${latest - i} NFL`);
      option.value = String(latest - i);
      return option;
    }),
  );
  $("seasonSelect").value = season;
  const weeks = board.calendar || [];
  $("weekSelect").replaceChildren(
    ...weeks.map((w) => {
      const option = el("option", w.label);
      option.value = w.type + ":" + w.week;
      return option;
    }),
  );
  const selected = `${state.filter.type || board.season?.type?.type || 2}:${state.filter.week || board.week?.number || 1}`;
  $("weekSelect").value = selected;
  if (!weeks.length) {
    const option = el("option", "This week");
    option.value = "";
    $("weekSelect").append(option);
  }
}
function renderRail() {
  const rail = $("gameRail"),
    scroll = rail.scrollLeft,
    focused = document.activeElement?.dataset.game;
  const games = Fifty.sortGames(
    state.board?.games || [],
    state.favorites,
  ).filter((g) => !state.savedOnly || state.favorites.includes(g.id));
  rail.replaceChildren();
  if (!games.length) {
    rail.append(
      el(
        "p",
        state.savedOnly
          ? "Save a game with ☆ to keep it here."
          : "No games scheduled in this week. Choose another week.",
        "rail-placeholder",
      ),
    );
    return;
  }
  for (const game of games) {
    const s = Fifty.status(game.status),
      button = el(
        "button",
        null,
        "game-tile" + (game.id === state.id ? " selected" : ""),
      );
    button.dataset.game = game.id;
    button.setAttribute("aria-pressed", String(game.id === state.id));
    button.setAttribute(
      "aria-label",
      `${game.awayTeam.name} at ${game.homeTeam.name}, ${s.state === "pre" ? dateText(game.date) : Fifty.statusLabel(game)}`,
    );
    const label = el(
      "div",
      null,
      "tile-status" + (s.state === "in" ? " live" : ""),
    );
    label.append(
      el(
        "span",
        s.state === "pre"
          ? dateText(game.date)
          : (s.state === "in" ? "● " : "") + Fifty.statusLabel(game),
      ),
      el("span", state.favorites.includes(game.id) ? "★" : ""),
    );
    button.append(label);
    for (const team of [game.awayTeam, game.homeTeam]) {
      const row = el("div", null, "tile-team");
      row.append(
        image(team.logo),
        el("span", team.abbreviation),
        el("strong", s.state === "pre" ? "—" : (team.score ?? "—")),
      );
      button.append(row);
    }
    button.addEventListener("click", () => selectGame(game.id, true));
    rail.append(button);
  }
  rail.scrollLeft = scroll;
  if (focused)
    [...rail.children]
      .find((n) => n.dataset.game === focused)
      ?.focus({ preventScroll: true });
}
function renderHero() {
  const game = currentGame();
  for (const id of ["saveGame", "shareGame", "catchup"])
    $(id).disabled = !game || (id === "catchup" && !state.detail);
  if (!game) {
    $("gameStatus").className = "game-status";
    $("gameStatus").textContent = "NFL GAME COMPANION";
    for (const side of ["away", "home"]) {
      $(side + "Name").textContent = "—";
      $(side + "Location").textContent = side.toUpperCase();
      $(side + "Record").textContent = "";
      $(side + "Score").textContent = "—";
      $(side + "Logo").hidden = true;
    }
    $("gameTime").textContent = "CHOOSE YOUR GAME";
    $("venue").textContent = "Select a game above to get started.";
    $("situation").textContent = "No game selected";
    $("possession").classList.remove("has-ball");
    return;
  }
  const s = Fifty.status(game.status),
    saved = state.favorites.includes(game.id);
  $("saveGame").setAttribute("aria-pressed", String(saved));
  $("saveGame").setAttribute("aria-label", saved ? "Unsave game" : "Save game");
  $("saveGame").textContent = saved ? "★" : "☆";
  $("gameStatus").className = "game-status" + (s.state === "in" ? " live" : "");
  $("gameStatus").textContent =
    s.state === "in"
      ? "LIVE GAME"
      : s.completed
        ? "FINAL WHISTLE"
        : s.state === "pre"
          ? "COMING UP"
          : s.description.toUpperCase();
  const before = state.lastScores?.id === game.id ? state.lastScores : null;
  for (const side of ["away", "home"]) {
    const team = game[side + "Team"];
    $(side + "Name").textContent = team.name;
    $(side + "Location").textContent =
      team.location || (team.displayName || "").replace(team.name, "").trim();
    $(side + "Record").textContent = team.record ? team.record + " season" : "";
    const logo = $(side + "Logo"),
      src = safeUrl(team.logo);
    if (src && logo.getAttribute("src") !== src) logo.src = src;
    logo.hidden = !src;
    const score = s.state === "pre" ? "—" : (team.score ?? "—"),
      node = $(side + "Score");
    if (node.textContent !== String(score)) {
      node.textContent = score;
      if (
        before &&
        before[side] !== score &&
        !motion.matches &&
        s.state !== "pre"
      ) {
        node.classList.remove("score-updated");
        requestAnimationFrame(() => node.classList.add("score-updated"));
        $("announcer").textContent =
          `${game.awayTeam.name} ${game.awayTeam.score}, ${game.homeTeam.name} ${game.homeTeam.score}`;
      }
    }
  }
  state.lastScores = {
    id: game.id,
    away: game.awayTeam.score,
    home: game.homeTeam.score,
  };
  $("gameTime").textContent =
    s.state === "pre" ? dateText(game.date) : Fifty.statusLabel(game);
  $("venue").textContent =
    [game.venue, ...(game.broadcasts || [])].filter(Boolean).join(" · ") ||
    dateText(game.date, true);
  const poss = game.situation,
    team = [game.awayTeam, game.homeTeam].find(
      (t) => t.id === poss?.possession,
    );
  $("possession").classList.toggle("has-ball", s.state === "in" && !!team);
  $("situation").textContent =
    s.state === "pre"
      ? "Kickoff " + dateText(game.date)
      : s.completed
        ? "Every moment, all in one place."
        : team
          ? `${team.abbreviation} ball${poss.downDistanceText ? " · " + poss.downDistanceText : ""}`
          : s.description || "Game in progress";
}
let chartPoints = [];
function renderProbability(reset = false) {
  const detail = state.detail,
    game = currentGame(),
    snapshot = detail?.probability.snapshot;
  const s = Fifty.status(game?.status),
    timeline = detail?.probability.timeline || [];
  const usable =
    snapshot && ["live", "predictor", "final"].includes(snapshot.source);
  for (const side of ["away", "home"]) {
    $(side + "ProbabilityLabel").textContent =
      game?.[side + "Team"]?.abbreviation || side.toUpperCase();
    $(side + "Probability").textContent =
      usable && Fifty.finite(snapshot[side + "WinPct"])
        ? Math.round(snapshot[side + "WinPct"]) + "%"
        : "—";
  }
  const source = usable ? snapshot.source : "unavailable";
  $("probabilitySource").textContent =
    source === "predictor"
      ? "PREGAME ESTIMATE"
      : source === "final"
        ? "FINAL RESULT"
        : source === "live"
          ? "WIN PROBABILITY"
          : "AWAITING DATA";
  $("probabilityCaption").textContent =
    source === "final"
      ? snapshot.tiePct === 100
        ? "Final · tied game"
        : "Final result · chart shows the journey"
      : source === "predictor"
        ? "ESPN matchup predictor"
        : source === "live"
          ? "ESPN · home team chart"
          : "No probability estimate yet";
  const away =
    usable && Fifty.finite(snapshot.awayWinPct) ? snapshot.awayWinPct : 50;
  $("probabilityBar").style.transform = `scaleX(${away / 100})`;
  $("probabilityBar").parentElement.style.opacity = usable ? "1" : ".25";
  const chart = Fifty.chartData(timeline);
  chartPoints = chart.points;
  const path = chartPoints
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${(p.x * 6).toFixed(2)},${(160 - p.homeWinPct * 1.4).toFixed(2)}`,
    )
    .join(" ");
  $("chartLine").setAttribute("d", path);
  $("chartArea").setAttribute(
    "d",
    chartPoints.length
      ? `${path} L${(chartPoints.at(-1).x * 6).toFixed(2)},170 L${(chartPoints[0].x * 6).toFixed(2)},170 Z`
      : "",
  );
  $("probChart").setAttribute(
    "aria-label",
    `${game?.homeTeam?.name || "Home team"} win probability by ${chart.timed ? "game time" : "recorded play"}. Use the slider below to explore.`,
  );
  $("chartEmpty").hidden = timeline.length > 1;
  $("chartEmpty").textContent =
    s.state === "pre"
      ? "The story starts at kickoff. Live probability will appear here."
      : "ESPN hasn’t published a probability timeline for this game yet.";
  const labels = chart.timed
    ? ["Kickoff", "Halftime", "End of Q4"]
    : ["First recorded play", "", "Latest recorded play"];
  $("chartAxis").replaceChildren(...labels.map((label) => el("span", label)));
  const range = $("chartScrubber");
  range.disabled = chartPoints.length < 2;
  range.max = Math.max(0, chartPoints.length - 1);
  if (reset || !range.matches(":focus")) range.value = range.max;
  if (chartPoints.length) readChart();
  else {
    $("chartCursor").setAttribute("visibility", "hidden");
    $("chartDot").setAttribute("visibility", "hidden");
    $("chartReadout").textContent =
      s.state === "pre"
        ? "Pregame estimate · the live chart starts after kickoff."
        : "Live probability will appear when ESPN publishes it.";
  }
  const swing = Fifty.biggestSwing(timeline);
  $("swingSection").hidden = !swing;
  if (swing) {
    const team = swing.delta > 0 ? game.homeTeam : game.awayTeam;
    $("swingTitle").textContent =
      `${team.name} +${Math.abs(swing.delta).toFixed(1)} pts`;
    $("swingText").textContent =
      swing.text ||
      "Largest change between two recorded win-probability points.";
  }
}
function readChart() {
  const point = chartPoints[+$("chartScrubber").value];
  if (!point) return;
  const x = point.x * 6,
    y = 160 - point.homeWinPct * 1.4;
  $("chartCursor").setAttribute("x1", x);
  $("chartCursor").setAttribute("x2", x);
  $("chartCursor").setAttribute("visibility", "visible");
  $("chartDot").setAttribute("cx", x);
  $("chartDot").setAttribute("cy", y);
  $("chartDot").setAttribute("visibility", "visible");
  const text = `${point.period ? (point.period > 4 ? "OT" : "Q" + point.period) + (point.clock ? " · " + point.clock : "") : "Play " + (+$("chartScrubber").value + 1)} · ${currentGame()?.homeTeam.abbreviation} ${point.homeWinPct.toFixed(1)}%${point.text ? " — " + point.text : ""}`;
  $("chartReadout").textContent = text;
  $("chartScrubber").setAttribute("aria-valuetext", text);
}
function playRow(play, isDrive = false) {
  const row = el("article", null, "play-row"),
    time = el("div", null, "play-time"),
    game = currentGame();
  const period = isDrive ? play.start?.period : play.period;
  time.append(
    el("strong", period ? (period > 4 ? "OT" : "Q" + period) : "—"),
    el("span", isDrive ? play.start?.clock : play.clock),
  );
  const body = el("div"),
    team = [game?.awayTeam, game?.homeTeam].find((t) => t?.id === play.teamId);
  body.append(
    el(
      "h3",
      (team ? team.abbreviation + " · " : "") +
        (isDrive ? play.result : play.type || "Scoring play"),
    ),
    el(
      "p",
      isDrive
        ? [
            play.plays != null ? play.plays + " plays" : "",
            play.yards != null ? play.yards + " yards" : "",
            play.timeElapsed,
            play.start?.text && play.end?.text
              ? `${play.start.text} → ${play.end.text}`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : play.text,
    ),
  );
  row.append(
    time,
    body,
    el(
      "span",
      !isDrive && play.awayScore != null && play.homeScore != null
        ? `${play.awayScore}–${play.homeScore}`
        : "",
      "play-score",
    ),
  );
  return row;
}
function renderPlays() {
  const detail = state.detail,
    s = Fifty.status(currentGame()?.status),
    list = $("playsList");
  const plays =
    state.plays === "scoring"
      ? [...(detail?.scoringPlays || [])].reverse()
      : [
          ...(detail?.drives?.current && s.state === "in"
            ? [{ ...detail.drives.current, result: "Current drive" }]
            : []),
          ...(detail?.drives?.recent || []).slice().reverse(),
        ];
  list.replaceChildren(
    ...plays.map((p) => playRow(p, state.plays === "drives")),
  );
  if (!plays.length)
    empty(
      list,
      s.state === "pre"
        ? "First, the kickoff."
        : "No recorded " +
            (state.plays === "drives" ? "drives" : "scoring plays") +
            " yet.",
      s.state === "pre"
        ? "Scoring plays and drives appear here as the game unfolds."
        : "We’ll add them as they arrive from the game feed.",
    );
  const latest = detail?.scoringPlays?.at(-1);
  if (s.state === "pre") {
    $("recentTitle").textContent = "Before the first snap";
    empty(
      $("recentPlay"),
      dateText(currentGame()?.date, true),
      "Pick your game, save your spot, and come back for kickoff.",
    );
  } else {
    $("recentTitle").textContent = "Latest scoring play";
    if (latest) $("recentPlay").replaceChildren(playRow(latest));
    else
      empty(
        $("recentPlay"),
        "The next moment is coming.",
        "Scoring plays will appear as the feed updates.",
      );
  }
}
function renderNotes() {
  const game = currentGame(),
    notes = $("quickNotes");
  notes.replaceChildren();
  if (!game) return;
  const brief = Fifty.brief(state.detail);
  const items = [
    {
      label: "The setting",
      text:
        [game.venue, game.weather].filter(Boolean).join(" · ") ||
        dateText(game.date, true),
    },
    ...(brief.length ? [brief[0]] : []),
    {
      label: "On your screen",
      text: game.broadcasts?.length
        ? game.broadcasts.join(" / ") + " · Check local listings."
        : "Broadcast details haven’t been provided for this game.",
    },
  ];
  for (const item of items) {
    const note = el("div", null, "quick-note");
    note.append(el("h3", item.label), el("p", item.text));
    notes.append(note);
  }
}
function renderStats() {
  const game = currentGame(),
    stats = state.detail?.stats || [],
    list = $("statsList"),
    lines = $("lineScore");
  lines.replaceChildren();
  list.replaceChildren();
  $("leadersList").replaceChildren();
  if (!game) return;
  const teams = [game.awayTeam, game.homeTeam],
    length = Math.max(...teams.map((t) => t.linescores?.length || 0));
  if (length) {
    const table = el("table", null, "line-score"),
      caption = el("caption", "Score by quarter", "sr-only"),
      head = el("thead"),
      hr = el("tr");
    for (const label of [
      "Team",
      ...Array.from({ length }, (_, i) =>
        i < 4 ? "Q" + (i + 1) : "OT" + (i > 4 ? i - 3 : ""),
      ),
      "Total",
    ]) {
      const cell = el("th", label);
      cell.scope = "col";
      hr.append(cell);
    }
    head.append(hr);
    const body = el("tbody");
    teams.forEach((t) => {
      const row = el("tr"),
        label = el("th", t.abbreviation);
      label.scope = "row";
      row.append(
        label,
        ...Array.from({ length }, (_, i) => el("td", t.linescores?.[i] ?? "—")),
        el("td", t.score ?? "—"),
      );
      body.append(row);
    });
    table.append(caption, head, body);
    lines.append(table);
  }
  if (stats.length) {
    const head = el("div", null, "stat-head");
    head.append(
      el("span", game.awayTeam.abbreviation),
      el("span", "THIS GAME"),
      el("span", game.homeTeam.abbreviation),
    );
    list.append(head);
  }
  for (const stat of stats) {
    const row = el("div", null, "stat-row");
    row.append(
      el("strong", stat.away ?? "—"),
      el("span", stat.label),
      el("strong", stat.home ?? "—"),
    );
    list.append(row);
  }
  if (!stats.length)
    empty(
      list,
      "Stats start with the first snap.",
      "Team totals will appear when ESPN publishes game statistics.",
    );
  const leaders = state.detail?.leaders || [];
  $("leadersList").replaceChildren();
  leaders.forEach((player) => {
    const team = teams.find((t) => t.id === player.teamId),
      node = el("article", null, "leader");
    node.append(
      el("span", `${team?.abbreviation || ""} · ${player.category}`, "eyebrow"),
      el("h3", player.name),
      el("p", player.value),
    );
    $("leadersList").append(node);
  });
  if (!leaders.length)
    empty(
      $("leadersList"),
      "Players to follow",
      "Game leaders will show up as stats arrive.",
    );
}
function renderContext() {
  const data = state.context,
    news = data?.news || state.detail?.news || [];
  $("newsPreview").replaceChildren();
  $("newsList").replaceChildren();
  if (!state.id) {
    for (const target of [$("newsPreview"), $("newsList"), $("socialFeed")])
      empty(
        target,
        "Choose your game.",
        "Coverage and conversation will appear here.",
      );
    $("socialLinks").replaceChildren();
    return;
  }
  for (const [i, article] of news.entries()) {
    const meta = [article.source || "ESPN", age(article.published)]
      .filter(Boolean)
      .join(" · ");
    if (i < 2) {
      const small = link(null, article.url, "news-mini");
      small.append(el("span", meta, "eyebrow"), el("h3", article.headline));
      $("newsPreview").append(small);
    }
    const a = link(
        null,
        article.url,
        "news-item" + (article.image ? "" : " no-image"),
      ),
      body = el("div");
    body.append(
      el("span", meta, "eyebrow"),
      el("h3", article.headline + " ↗"),
    );
    a.append(body);
    if (article.image) a.append(image(article.image));
    $("newsList").append(a);
  }
  if (!news.length)
    for (const target of [$("newsPreview"), $("newsList")])
      empty(
        target,
        data
          ? data.newsUnavailable
            ? "News is taking a timeout."
            : "No recent team coverage yet."
          : "Checking the headlines…",
        data
          ? "Open the game on ESPN for more coverage."
          : "Finding stories about these two teams.",
      );
  const game = currentGame();
  if (!news.length && game?.espnUrl)
    $("newsList").append(
      link("Open game on ESPN ↗", game.espnUrl, "text-button"),
    );
  const social = data?.social;
  $("socialFeed").replaceChildren();
  $("socialLinks").replaceChildren();
  if (social?.posts?.length)
    social.posts.forEach((post) => {
      const article = el("article", null, "social-post"),
        a = link(null, post.url);
      a.append(
        el("span", `@${post.author} · ${age(post.createdAt)}`, "eyebrow"),
        el("p", post.text),
      );
      article.append(a);
      $("socialFeed").append(article);
    });
  else
    empty(
      $("socialFeed"),
      "Take it to the timeline.",
      social?.available
        ? "No recent matching posts. Explore the conversation directly."
        : "The in-app X feed isn’t available. Follow the conversation on X or r/nfl.",
    );
  const query = game ? `${game.awayTeam.name} ${game.homeTeam.name}` : "NFL";
  $("socialLinks").append(
    link(
      "Search X ↗",
      social?.links?.x ||
        "https://x.com/search?q=" + encodeURIComponent(query) + "&f=live",
    ),
    link(
      "Find the game thread ↗",
      social?.links?.reddit ||
        "https://www.reddit.com/r/nfl/search/?q=" +
          encodeURIComponent(query) +
          "&restrict_sr=1&sort=new",
    ),
  );
}
function renderDetail(reset = false) {
  renderHero();
  renderProbability(reset);
  renderPlays();
  renderNotes();
  renderStats();
}
function setTab(name) {
  state.tab = name;
  document.querySelectorAll(".tab").forEach((button) => {
    const active = button.dataset.tab === name;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  for (const tab of ["pulse", "plays", "stats", "around"])
    $(tab + "Panel").hidden = tab !== name;
  animate($(name + "Panel"));
}
async function loadContext(id, selection) {
  state.contextController?.abort();
  const controller = new AbortController();
  state.contextController = controller;
  try {
    const data = await api("/api/context/" + id, controller.signal);
    if (selection !== state.selection) return;
    state.context = data;
    state.contextAt = Date.now();
    renderContext();
  } catch {
    if (controller.signal.aborted || selection !== state.selection) return;
    state.context = { news: state.detail?.news || [], newsUnavailable: true };
    renderContext();
  }
}
async function loadDetail(id, selection, reset = false) {
  state.detailController?.abort();
  const controller = new AbortController();
  state.detailController = controller;
  try {
    const data = await api(
      "/api/game/" + encodeURIComponent(id),
      controller.signal,
    );
    if (selection !== state.selection) return;
    state.detail = data;
    state.lastSuccess = Date.now();
    renderDetail(reset);
    connection(true);
    notice(
      state.boardError
        ? "The game is up to date, but the schedule could not be refreshed. Retrying automatically."
        : "",
    );
    const index = state.board?.games.findIndex((g) => g.id === id);
    if (index >= 0) {
      state.board.games[index] = data.game;
      renderRail();
    }
    if (!state.context || Date.now() - state.contextAt > 300000)
      void loadContext(id, selection);
  } catch (error) {
    if (controller.signal.aborted || selection !== state.selection) return;
    connection(false);
    notice(
      state.detail
        ? "The feed is taking a timeout. Showing the last update; retrying automatically."
        : "This game could not be loaded. Choose another game or tap refresh.",
    );
    if (!state.detail) {
      renderDetail();
      state.context = { news: [], newsUnavailable: true };
      renderContext();
    }
  }
}
async function selectGame(id, push = false) {
  if (id === state.id && state.detail) return;
  state.detailController?.abort();
  state.contextController?.abort();
  state.id = id;
  state.selection++;
  state.detail = null;
  state.context = null;
  state.lastScores = null;
  state.contextAt = 0;
  updateUrl(push);
  renderRail();
  renderDetail(true);
  renderContext();
  if (push) animate($("scoreStage"));
  if (id) await loadDetail(id, state.selection, true);
  schedulePoll();
}
async function loadBoard(reset = false) {
  const version = ++state.boardVersion;
  state.boardController?.abort();
  const controller = new AbortController();
  state.boardController = controller;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(state.filter))
    if (value) query.set(key, value);
  try {
    const board = await api("/api/scoreboard?" + query, controller.signal);
    if (version !== state.boardVersion) return;
    state.boardError = false;
    state.board = board;
    renderCalendar();
    connection(true);
    const sorted = Fifty.sortGames(board.games, state.favorites);
    if (reset || !state.id) {
      state.id = null;
      await selectGame(sorted[0]?.id || null);
      if (!sorted.length)
        notice("No games scheduled for this week. Pick another week above.");
    } else {
      renderRail();
      if (!state.detail || state.detail.game.id !== state.id)
        await loadDetail(state.id, state.selection, true);
    }
    state.lastSuccess = Date.now();
  } catch (error) {
    if (controller.signal.aborted || version !== state.boardVersion) return;
    state.boardError = true;
    connection(false);
    notice(
      "Unable to refresh the schedule. Check your connection or tap refresh to retry.",
    );
    if (!state.board) {
      $("gameRail").replaceChildren(
        el(
          "p",
          "Schedule unavailable. Tap ↻ to try again.",
          "rail-placeholder",
        ),
      );
      if (state.id) await loadDetail(state.id, state.selection, true);
    }
  }
}
function schedulePoll() {
  clearTimeout(state.timer);
  if (document.hidden || !navigator.onLine || DEMO) return;
  const live = Fifty.status(currentGame()?.status).state === "in";
  state.timer = setTimeout(refresh, live ? 20000 : 60000);
}
async function refresh() {
  if (state.refreshing) return;
  state.refreshing = true;
  clearTimeout(state.timer);
  $("refresh").disabled = true;
  try {
    await loadBoard();
    if (state.id && state.detail) await loadDetail(state.id, state.selection);
  } finally {
    state.refreshing = false;
    $("refresh").disabled = false;
    schedulePoll();
  }
}
async function changeWeek() {
  clearTimeout(state.timer);
  state.detailController?.abort();
  state.contextController?.abort();
  state.selection++;
  state.id = null;
  state.detail = null;
  state.context = null;
  state.lastScores = null;
  state.filter.season = $("seasonSelect").value;
  const [type, week] = $("weekSelect").value.split(":");
  state.filter.type = type || "2";
  state.filter.week = week || "1";
  updateUrl(true);
  renderDetail(true);
  renderContext();
  await loadBoard(true);
  schedulePoll();
}
$("weekSelect").addEventListener("change", changeWeek);
$("seasonSelect").addEventListener("change", changeWeek);
$("refresh").addEventListener("click", refresh);
$("savedFilter").addEventListener("click", () => {
  state.savedOnly = !state.savedOnly;
  $("savedFilter").setAttribute("aria-pressed", String(state.savedOnly));
  renderRail();
});
$("saveGame").addEventListener("click", () => {
  if (!state.id) return;
  const saved = state.favorites.includes(state.id);
  state.favorites = saved
    ? state.favorites.filter((id) => id !== state.id)
    : [state.id, ...state.favorites].slice(0, 200);
  let persisted = true;
  try {
    localStorage.setItem("fifty:saved", JSON.stringify(state.favorites));
  } catch {
    persisted = false;
  }
  renderHero();
  renderRail();
  toast(
    saved
      ? "Game removed from saved"
      : persisted
        ? "Saved. Your game, one tap away."
        : "Saved for this visit. Device storage is unavailable.",
  );
});
$("shareGame").addEventListener("click", async () => {
  const game = currentGame();
  if (!game) return;
  const data = {
    title: `${game.awayTeam.name} at ${game.homeTeam.name} · Fifty`,
    url: location.href,
  };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(data.url);
      toast("Game link copied");
    }
  } catch (error) {
    if (error.name !== "AbortError")
      toast("Copy the address in your browser to share this game.");
  }
});
for (const button of document.querySelectorAll(".tab"))
  button.addEventListener("click", () => setTab(button.dataset.tab));
for (const button of document.querySelectorAll("[data-goto]"))
  button.addEventListener("click", () => {
    setTab(button.dataset.goto);
    document.querySelector(".tabs").scrollIntoView({
      behavior: motion.matches ? "instant" : "smooth",
      block: "start",
    });
    document
      .querySelector(`.tab[data-tab="${button.dataset.goto}"]`)
      .focus({ preventScroll: true });
  });
for (const button of document.querySelectorAll("[data-plays]"))
  button.addEventListener("click", () => {
    state.plays = button.dataset.plays;
    document.querySelectorAll("[data-plays]").forEach((b) => {
      b.classList.toggle("active", b === button);
      b.setAttribute("aria-pressed", String(b === button));
    });
    renderPlays();
  });
$("chartScrubber").addEventListener("input", readChart);
$("catchup").addEventListener("click", () => {
  const detail = state.detail;
  if (!detail) return;
  $("briefMatchup").textContent =
    `${detail.game.awayTeam.displayName} at ${detail.game.homeTeam.displayName}`;
  $("briefContent").replaceChildren(
    ...Fifty.brief(detail).map((item) => {
      const node = el("section", null, "brief-item");
      node.append(el("h3", item.label), el("p", item.text));
      return node;
    }),
  );
  $("briefTime").textContent = DEMO
    ? "simulated demo"
    : new Date(detail.fetchedAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      });
  $("catchupDialog").showModal();
});
for (const id of ["closeCatchup", "backToGame"])
  $(id).addEventListener("click", () => $("catchupDialog").close());
$("catchupDialog").addEventListener("click", (event) => {
  if (event.target !== $("catchupDialog")) return;
  const rect = event.target.getBoundingClientRect();
  if (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    event.target.close();
});
for (const side of ["away", "home"])
  $(side + "Logo").addEventListener("error", () => {
    $(side + "Logo").hidden = true;
  });
document.addEventListener("keydown", () => {
  document.body.dataset.keyboard = "true";
});
document.addEventListener(
  "pointerdown",
  () => {
    document.body.dataset.keyboard = "false";
  },
  { passive: true },
);
document.addEventListener("visibilitychange", () => {
  clearTimeout(state.timer);
  if (!document.hidden) void refresh();
  else {
    state.boardController?.abort();
    state.detailController?.abort();
    state.contextController?.abort();
  }
});
window.addEventListener("online", refresh);
window.addEventListener("offline", () => {
  clearTimeout(state.timer);
  connection(false);
  notice("You’re offline. Showing the last received game data.");
});
window.addEventListener("popstate", async () => {
  const p = new URLSearchParams(location.search);
  const newFilter = {
    season: p.get("season"),
    week: p.get("week"),
    type: p.get("type"),
  };
  const filterChanged =
    JSON.stringify(newFilter) !== JSON.stringify(state.filter);
  state.filter = newFilter;
  const id = p.get("game");
  await selectGame(id);
  if (filterChanged || !id) await loadBoard(!id);
  schedulePoll();
});
if (DEMO) {
  $("demoBanner").hidden = false;
  $("demoAdvance").addEventListener("click", async () => {
    window.FiftyDemo.advance();
    await refresh();
    toast("Demo: a new scoring moment");
  });
}
loadBoard().finally(schedulePoll);
