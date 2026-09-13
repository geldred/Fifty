(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./game-model"));
  else root.FiftyESPN = factory(root.Fifty);
})(typeof globalThis !== "undefined" ? globalThis : this, function (model) {
const { status, finite } = model;
const list = (value) => (Array.isArray(value) ? value : []);
const pct = (value) =>
  finite(value) ? Math.max(0, Math.min(100, Number(value) * 100)) : null;
const safeUrl = (value) => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol)
      ? url.href.replace(/^http:/, "https:")
      : null;
  } catch {
    return null;
  }
};
function team(c = {}) {
  const t = c.team || {};
  return {
    id: String(c.id || t.id || ""),
    name: t.name || t.shortDisplayName || "Team",
    location: t.location || "",
    displayName: t.displayName || t.name || "Team",
    abbreviation: t.abbreviation || "",
    logo: safeUrl(
      t.logos?.find(
        (l) => l.rel?.includes("dark") && l.rel?.includes("scoreboard"),
      )?.href ||
        t.logo ||
        t.logos?.[0]?.href,
    ),
    color: /^[a-f0-9]{6}$/i.test(t.color) ? "#" + t.color : "#4b5550",
    score: finite(c.score?.value ?? c.score)
      ? String(c.score?.value ?? c.score)
      : null,
    record:
      (c.records || c.record || []).find((r) => r.type === "total")?.summary ||
      "",
    linescores: list(c.linescores).map(
      (l) => l.displayValue ?? l.value ?? null,
    ),
    winner: Boolean(c.winner),
  };
}
function situation(raw, competitors = []) {
  if (!raw) return null;
  return {
    possession: String(
      raw.possession || competitors.find((c) => c.possession)?.id || "",
    ),
    downDistanceText: raw.downDistanceText || raw.shortDownDistanceText || "",
    lastPlay:
      raw.lastPlay?.text ||
      (typeof raw.lastPlay === "string" ? raw.lastPlay : ""),
    isRedZone: Boolean(raw.isRedZone),
  };
}
function event(e) {
  const c = e.competitions?.[0] || {},
    cs = c.competitors || [];
  return {
    id: String(e.id),
    date: e.date,
    name: e.name,
    shortName: e.shortName,
    status: status(c.status || e.status),
    homeTeam: team(cs.find((t) => t.homeAway === "home")),
    awayTeam: team(cs.find((t) => t.homeAway === "away")),
    venue: c.venue?.fullName || "",
    broadcasts: list(c.broadcasts)
      .flatMap((b) => b.names || [])
      .filter(Boolean),
    situation: situation(c.situation, cs),
  };
}
function plays(summary) {
  const all = [
    ...list(summary.drives?.previous),
    ...(summary.drives?.current ? [summary.drives.current] : []),
  ].flatMap((d) => list(d.plays));
  return [...new Map(all.map((p) => [String(p.id), p])).values()];
}
function drive(d) {
  if (!d) return null;
  return {
    id: String(d.id || ""),
    teamId: String(d.team?.id || ""),
    result: d.displayResult || d.result || "Drive",
    shortResult: d.shortDisplayResult || d.result || "",
    yards: d.yards ?? null,
    timeElapsed: d.timeElapsed?.displayValue || null,
    plays: d.offensivePlays ?? d.plays?.length ?? null,
    start: {
      period: d.start?.period?.number || null,
      clock: d.start?.clock?.displayValue || "",
      text: d.start?.text || "",
    },
    end: {
      period: d.end?.period?.number || null,
      clock: d.end?.clock?.displayValue || "",
      text: d.end?.text || "",
    },
  };
}
function relatedNews(articles, teams, gameId) {
  const ids = new Set(teams.map((t) => String(t.id)));
  return list(articles)
    .filter((a) => {
      const cats = list(a.categories);
      const text = `${a.headline || ""} ${a.description || ""}`.toLowerCase();
      const teamTags = cats.filter((c) => c.type === "team");
      const tagged = cats.some(
        (c) =>
          (c.type === "team" && ids.has(String(c.teamId || c.team?.id))) ||
          (c.type === "athlete" && ids.has(String(c.athlete?.team?.id))),
      );
      return (
        (gameId && String(a.links?.web?.href || "").includes(gameId)) ||
        (tagged && teamTags.length <= 4) ||
        teams.some(
          (t) =>
            t.name &&
            new RegExp(
              "\\b" +
                t.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
                "\\b",
            ).test(text),
        )
      );
    })
    .map((a) => ({
      id: String(a.id || a.links?.web?.href),
      headline: a.headline || "",
      published: a.published || null,
      source: a.source || "ESPN",
      url: safeUrl(a.links?.web?.href),
      image: safeUrl(a.images?.[0]?.url),
    }))
    .filter((a) => a.headline && a.url);
}
function summary(raw, eventId) {
  const c = raw.header?.competitions?.[0];
  if (!c) throw new Error("Game unavailable");
  const cs = c.competitors || [],
    homeTeam = team(cs.find((t) => t.homeAway === "home")),
    awayTeam = team(cs.find((t) => t.homeAway === "away"));
  const allPlays = plays(raw),
    byId = new Map(allPlays.map((p) => [String(p.id), p]));
  const timeline = list(raw.winprobability)
    .filter((p) => finite(p.homeWinPercentage))
    .map((p, i) => {
      const play = byId.get(String(p.playId)),
        home = pct(p.homeWinPercentage),
        tie = Math.min(pct(p.tiePercentage) || 0, 100 - home);
      return {
        index: i,
        playId: String(p.playId),
        homeWinPct: home,
        awayWinPct: Math.max(0, 100 - home - tie),
        tiePct: tie,
        period: play?.period?.number || null,
        clock: play?.clock?.displayValue || null,
        text: play?.text || null,
      };
    });
  const gameStatus = status(c.status),
    prediction = raw.predictor;
  let snapshot = {
    source: "unavailable",
    homeWinPct: null,
    awayWinPct: null,
    tiePct: null,
  };
  if (
    gameStatus.completed &&
    finite(homeTeam.score) &&
    finite(awayTeam.score)
  ) {
    const diff = +homeTeam.score - +awayTeam.score;
    snapshot = {
      source: "final",
      homeWinPct: diff > 0 ? 100 : 0,
      awayWinPct: diff < 0 ? 100 : 0,
      tiePct: diff === 0 ? 100 : 0,
    };
  } else if (timeline.length && gameStatus.state === "in")
    snapshot = { ...timeline.at(-1), source: "live" };
  else if (
    gameStatus.state === "pre" &&
    finite(prediction?.homeTeam?.gameProjection) &&
    finite(prediction?.awayTeam?.gameProjection)
  )
    snapshot = {
      source: "predictor",
      homeWinPct: Math.min(
        100,
        Math.max(0, +prediction.homeTeam.gameProjection),
      ),
      awayWinPct: Math.min(
        100,
        Math.max(0, +prediction.awayTeam.gameProjection),
      ),
      tiePct: Math.max(
        0,
        100 -
          prediction.homeTeam.gameProjection -
          prediction.awayTeam.gameProjection,
      ),
    };
  const statsByTeam = new Map(
    list(raw.boxscore?.teams).map((t) => [
      String(t.team.id),
      new Map(list(t.statistics).map((s) => [s.name, s.displayValue])),
    ]),
  );
  const statNames = {
    totalYards: "Total yards",
    netPassingYards: "Passing yards",
    rushingYards: "Rushing yards",
    yardsPerPlay: "Yards per play",
    firstDowns: "First downs",
    thirdDownEff: "Third downs",
    turnovers: "Turnovers",
    possessionTime: "Possession",
    totalPenaltiesYards: "Penalties / yards",
  };
  const stats = Object.entries(statNames)
    .map(([name, label]) => ({
      name,
      label,
      away: statsByTeam.get(awayTeam.id)?.get(name) ?? null,
      home: statsByTeam.get(homeTeam.id)?.get(name) ?? null,
    }))
    .filter((s) => s.away !== null || s.home !== null);
  const recent = list(raw.drives?.previous).map(drive),
    current = drive(raw.drives?.current);
  const latestPlay = allPlays.at(-1);
  const game = {
    id: String(eventId),
    date: c.date,
    name: `${awayTeam.displayName} at ${homeTeam.displayName}`,
    shortName: `${awayTeam.abbreviation} @ ${homeTeam.abbreviation}`,
    status: gameStatus,
    homeTeam,
    awayTeam,
    venue: raw.gameInfo?.venue?.fullName || c.venue?.fullName || "",
    broadcasts: [
      ...new Set(
        [
          ...list(c.broadcasts).flatMap((b) => b.names || [b.media?.shortName]),
          ...list(raw.broadcasts).flatMap((b) => [b.media?.shortName]),
        ].filter(Boolean),
      ),
    ],
    situation:
      situation(c.situation, cs) ||
      (gameStatus.state === "in" && latestPlay
        ? {
            possession: String(
              raw.drives?.current?.team?.id ||
                cs.find((t) => t.possession)?.id ||
                "",
            ),
            downDistanceText: latestPlay.end?.downDistanceText || "",
            lastPlay: latestPlay.text || "",
          }
        : null),
    weather: finite(raw.gameInfo?.weather?.temperature)
      ? `${raw.gameInfo.weather.temperature}°F · ${raw.gameInfo.weather.conditionId || ""}`
      : null,
    espnUrl: `https://www.espn.com/nfl/game/_/gameId/${eventId}`,
  };
  const scoringPlays = list(raw.scoringPlays).map((p) => ({
    id: String(p.id),
    text: p.text || "",
    awayScore: p.awayScore,
    homeScore: p.homeScore,
    period: p.period?.number || null,
    clock: p.clock?.displayValue || "",
    teamId: String(p.team?.id || ""),
    type: p.type?.text || "Score",
  }));
  const leaders = list(raw.leaders).flatMap((t) =>
    list(t.leaders)
      .filter((l) =>
        ["passingYards", "rushingYards", "receivingYards"].includes(l.name),
      )
      .flatMap((l) =>
        list(l.leaders)
          .slice(0, 1)
          .map((p) => ({
            teamId: String(t.team?.id || ""),
            category: l.displayName || l.name.replace("Yards", ""),
            name: p.athlete?.displayName || "",
            value: p.displayValue || "",
          })),
      ),
  );
  return {
    ok: true,
    fetchedAt: new Date().toISOString(),
    game,
    probability: { snapshot, timeline },
    drives: { current, recent },
    stats,
    leaders,
    scoringPlays,
    news: relatedNews(
      raw.news?.articles || raw.news,
      [homeTeam, awayTeam],
      eventId,
    ),
  };
}
return { event, summary, relatedNews, safeUrl };
});
