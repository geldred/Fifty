/* Shared, deterministic game logic. Kept independent of the DOM for verification. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Fifty = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function status(raw = {}) {
    const type = raw.type || raw;
    return {
      state: type.state || "unknown",
      detail: type.detail || "",
      shortDetail: type.shortDetail || "",
      description: type.description || "",
      completed: Boolean(type.completed),
      period: raw.period || 0,
      displayClock: raw.displayClock || "",
    };
  }
  function statusLabel(game) {
    const s = status(game?.status);
    if (s.state === "in")
      return /halftime/i.test(s.description)
        ? "Halftime"
        : `${s.period > 4 ? "OT" + (s.period > 5 ? s.period - 4 : "") : "Q" + s.period} · ${s.displayClock || "Live"}`;
    if (s.completed) return s.period > 4 ? "Final / OT" : "Final";
    return s.shortDetail || s.description || "Scheduled";
  }
  function sortGames(games, favorites = []) {
    const rank = { in: 0, pre: 1, post: 2, unknown: 3 };
    return [...games].sort((a, b) => {
      const stateDiff =
        (rank[status(a.status).state] ?? 3) -
        (rank[status(b.status).state] ?? 3);
      if (stateDiff) return stateDiff;
      const favoriteDiff =
        Number(favorites.includes(b.id)) - Number(favorites.includes(a.id));
      if (favoriteDiff) return favoriteDiff;
      return status(a.status).state === "post"
        ? new Date(b.date) - new Date(a.date)
        : new Date(a.date) - new Date(b.date);
    });
  }
  function finite(value) {
    return (
      value !== null &&
      value !== undefined &&
      value !== "" &&
      Number.isFinite(Number(value))
    );
  }
  function elapsed(point) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(point.clock || "");
    if (
      !match ||
      !point.period ||
      point.period > 4 ||
      +match[1] > 15 ||
      +match[2] > 59
    )
      return null;
    return (point.period - 1) * 900 + 900 - (+match[1] * 60 + +match[2]);
  }
  function chartData(timeline = []) {
    const valid = timeline.filter((p) => finite(p.homeWinPct));
    const times = valid.map(elapsed);
    const timed =
      valid.length > 1 &&
      times.every((t, i) => t !== null && (i === 0 || t >= times[i - 1]));
    return {
      timed,
      points: valid.map((p, i) => ({
        ...p,
        x: timed
          ? (times[i] / 3600) * 100
          : (i / Math.max(1, valid.length - 1)) * 100,
      })),
    };
  }
  function biggestSwing(timeline = []) {
    let best = null;
    for (let i = 1; i < timeline.length; i++) {
      if (
        !finite(timeline[i].homeWinPct) ||
        !finite(timeline[i - 1].homeWinPct)
      )
        continue;
      const delta = timeline[i].homeWinPct - timeline[i - 1].homeWinPct;
      if (!best || Math.abs(delta) > Math.abs(best.delta))
        best = { ...timeline[i], delta: Math.round(delta * 10) / 10 };
    }
    return best && Math.abs(best.delta) >= 1 ? best : null;
  }
  function brief(detail) {
    if (!detail?.game) return [];
    const { game, probability = {}, scoringPlays = [], stats = [] } = detail;
    const a = game.awayTeam,
      h = game.homeTeam,
      s = status(game.status),
      lines = [];
    const names = `${a.name} at ${h.name}`;
    if (s.state === "pre") {
      lines.push({
        label: "The matchup",
        text: `${names}. ${game.venue || "Venue to be confirmed"}${game.broadcasts?.length ? " · " + game.broadcasts.join(" / ") : ""}.`,
      });
      const p = probability.snapshot;
      if (
        p?.source === "predictor" &&
        finite(p.homeWinPct) &&
        finite(p.awayWinPct)
      ) {
        const leader = p.homeWinPct >= p.awayWinPct ? h : a;
        lines.push({
          label: "Before kickoff",
          text: `ESPN’s matchup predictor gives ${leader.name} a ${Math.max(p.homeWinPct, p.awayWinPct).toFixed(1)}% chance to win. This is a pregame estimate.`,
        });
      }
      lines.push({
        label: "What comes next",
        text: "Live win probability, drives, and game stats will appear as ESPN publishes them after kickoff.",
      });
      return lines;
    }
    if (finite(a.score) && finite(h.score)) {
      const diff = +h.score - +a.score,
        leader = diff >= 0 ? h : a;
      const score = `${Math.max(+a.score, +h.score)}–${Math.min(+a.score, +h.score)}`;
      lines.push({
        label: s.completed ? "The result" : "Right now",
        text:
          diff === 0
            ? `${names}: tied at ${h.score}. ${statusLabel(game)}.`
            : `${leader.name} ${s.completed ? "won" : "lead"} ${score}. ${statusLabel(game)}.`,
      });
    }
    const swing = biggestSwing(probability.timeline);
    if (swing) {
      const team = swing.delta > 0 ? h : a;
      lines.push({
        label: "Biggest swing",
        text: `${team.name} gained ${Math.abs(swing.delta).toFixed(1)} percentage points in the largest recorded win-probability change.${swing.text ? " " + swing.text : ""}`,
      });
    }
    const last = scoringPlays.at(-1);
    if (last)
      lines.push({
        label: "Latest score",
        text: `${last.period ? (last.period > 4 ? "OT" : "Q" + last.period) : ""}${last.clock ? " · " + last.clock : ""} — ${last.text}`,
      });
    const yards = stats.find((x) => x.name === "totalYards");
    if (yards && finite(yards.home) && finite(yards.away))
      lines.push({
        label: "By the numbers",
        text: `Total offense: ${a.name} ${yards.away} yards; ${h.name} ${yards.home} yards.`,
      });
    if (lines.length < 2)
      lines.push({
        label: "Still coming in",
        text: "There isn’t enough play data for a fuller recap yet. This brief updates with the game feed.",
      });
    return lines.slice(0, 4);
  }
  return {
    status,
    statusLabel,
    sortGames,
    finite,
    chartData,
    biggestSwing,
    brief,
  };
});
