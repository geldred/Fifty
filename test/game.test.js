const { test } = require("node:test");
const assert = require("node:assert/strict");
const { summary, relatedNews, safeUrl } = require("../lib/espn");
const {
  brief,
  chartData,
  biggestSwing,
  sortGames,
  statusLabel,
} = require("../public/game-model");
function fixture(state = "in") {
  return {
    header: {
      competitions: [
        {
          status: {
            type: { state, completed: state === "post" },
            period: 4,
            displayClock: "1:00",
          },
          competitors: [
            {
              id: "1",
              homeAway: "home",
              score: "24",
              team: { id: "1", name: "Home", abbreviation: "HOM" },
            },
            {
              id: "2",
              homeAway: "away",
              score: "21",
              team: { id: "2", name: "Away", abbreviation: "AWY" },
            },
          ],
        },
      ],
    },
  };
}
test("missing live probability stays unavailable even when a pregame predictor exists", () => {
  const raw = fixture();
  raw.predictor = {
    homeTeam: { gameProjection: "60" },
    awayTeam: { gameProjection: "40" },
  };
  const result = summary(raw, "123456");
  assert.equal(result.probability.snapshot.source, "unavailable");
  assert.equal(result.probability.snapshot.homeWinPct, null);
});
test("pregame predictor accepts real zero and rejects empty/null values", () => {
  const raw = fixture("pre");
  raw.predictor = {
    homeTeam: { gameProjection: "0" },
    awayTeam: { gameProjection: "100" },
  };
  assert.equal(summary(raw, "123456").probability.snapshot.homeWinPct, 0);
  raw.predictor.homeTeam.gameProjection = "";
  assert.equal(
    summary(raw, "123456").probability.snapshot.source,
    "unavailable",
  );
});
test("completed game uses result, not a stale last probability", () => {
  const raw = fixture("post");
  raw.winprobability = [{ homeWinPercentage: 0.34 }];
  const result = summary(raw, "123456");
  assert.equal(result.probability.snapshot.source, "final");
  assert.equal(result.probability.snapshot.homeWinPct, 100);
});
test("final tie is an outcome, not fabricated 50/50 win odds", () => {
  const raw = fixture("post");
  raw.header.competitions[0].competitors[1].score = "24";
  assert.deepEqual(summary(raw, "123456").probability.snapshot, {
    source: "final",
    homeWinPct: 0,
    awayWinPct: 0,
    tiePct: 100,
  });
});
test("live home/away/tie probabilities sum to 100 and missing points are excluded", () => {
  const raw = fixture();
  raw.winprobability = [
    { homeWinPercentage: null },
    { homeWinPercentage: 0.6, tiePercentage: 0.02 },
  ];
  const p = summary(raw, "123456").probability;
  assert.equal(p.timeline.length, 1);
  assert.equal(
    p.snapshot.homeWinPct + p.snapshot.awayWinPct + p.snapshot.tiePct,
    100,
  );
});
test("duplicate current/previous drive plays retain one lookup entry", () => {
  const raw = fixture();
  const play = {
    id: "a",
    period: { number: 2 },
    clock: { displayValue: "8:00" },
    text: "A recorded play",
  };
  raw.drives = { previous: [{ plays: [play] }], current: { plays: [play] } };
  raw.winprobability = [{ playId: "a", homeWinPercentage: 0.7 }];
  assert.equal(summary(raw, "123456").probability.timeline[0].clock, "8:00");
});
test("stats map by home/away ID rather than upstream order and preserve zero", () => {
  const raw = fixture();
  raw.boxscore = {
    teams: [
      {
        team: { id: "2" },
        statistics: [{ name: "turnovers", displayValue: "0" }],
      },
      {
        team: { id: "1" },
        statistics: [{ name: "turnovers", displayValue: "2" }],
      },
    ],
  };
  assert.deepEqual(summary(raw, "123456").stats, [
    { name: "turnovers", label: "Turnovers", home: "2", away: "0" },
  ]);
});
test("clock-based chart places halftime at halfway and refuses mislabeled overtime/missing clocks", () => {
  const points = [
    { period: 1, clock: "15:00", homeWinPct: 30 },
    { period: 2, clock: "0:00", homeWinPct: 70 },
    { period: 4, clock: "0:00", homeWinPct: 90 },
  ];
  const chart = chartData(points);
  assert.equal(chart.timed, true);
  assert.deepEqual(
    chart.points.map((p) => p.x),
    [0, 50, 100],
  );
  assert.equal(
    chartData([...points, { period: 5, clock: "5:00", homeWinPct: 80 }]).timed,
    false,
  );
  points[0].clock = null;
  assert.equal(chartData(points).timed, false);
});
test("non-monotonic play clocks fall back to a labeled play-index chart", () => {
  assert.equal(
    chartData([
      { period: 2, clock: "1:00", homeWinPct: 60 },
      { period: 1, clock: "2:00", homeWinPct: 70 },
    ]).timed,
    false,
  );
});
test("biggest swing preserves direction and reports percentage points", () => {
  assert.equal(
    biggestSwing([{ homeWinPct: 70 }, { homeWinPct: 45 }, { homeWinPct: 50 }])
      .delta,
    -25,
  );
  assert.equal(biggestSwing([{ homeWinPct: 70 }]), null);
});
test("default selection prioritizes live, then upcoming, then finals with saved games within states", () => {
  const games = [
    { id: "final", status: { state: "post" } },
    { id: "pre", status: { state: "pre" } },
    { id: "live", status: { state: "in" } },
  ];
  assert.deepEqual(
    sortGames(games, ["pre"]).map((g) => g.id),
    ["live", "pre", "final"],
  );
});
test("OT labels and halftime do not fabricate a clock", () => {
  assert.equal(
    statusLabel({ status: { state: "in", period: 5, displayClock: "6:00" } }),
    "OT · 6:00",
  );
  assert.equal(
    statusLabel({ status: { state: "in", description: "Halftime" } }),
    "Halftime",
  );
});
test("catch-up separates pregame context and live/final facts", () => {
  const pre = summary(fixture("pre"), "123456");
  assert.equal(brief(pre)[0].label, "The matchup");
  assert(!brief(pre).some((x) => /won|lead/.test(x.text)));
  const final = summary(fixture("post"), "123456");
  assert.match(brief(final)[0].text, /Home won 24–21/);
});
test("news filters unrelated teams and unsafe URLs", () => {
  const articles = [
    {
      headline: "Home signs a receiver",
      links: { web: { href: "https://espn.com/1" } },
    },
    {
      headline: "Other team wins",
      links: { web: { href: "https://espn.com/2" } },
    },
    { headline: "Home story", links: { web: { href: "javascript:alert(1)" } } },
  ];
  assert.deepEqual(
    relatedNews(articles, [{ id: "1", name: "Home" }], "123456").map(
      (a) => a.headline,
    ),
    ["Home signs a receiver"],
  );
  assert.equal(safeUrl("javascript:alert(1)"), null);
  assert.equal(safeUrl("https://espn.com/a"), "https://espn.com/a");
});
test("broad league category tags alone do not masquerade as team news", () => {
  const article = {
    headline: "Quarterback market roundup",
    categories: Array.from({ length: 12 }, (_, i) => ({
      type: "team",
      teamId: String(i + 1),
    })),
    links: { web: { href: "https://espn.com/story" } },
  };
  assert.equal(
    relatedNews([article], [{ id: "1", name: "Home" }], "123456").length,
    0,
  );
});
