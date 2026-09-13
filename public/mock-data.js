/* Explicitly simulated, deterministic fixtures for previewing live interaction. Never used by default. */
window.FiftyDemo = (() => {
  let moment = 0;
  const team = (id, abbreviation, name, location, score) => ({
    id,
    abbreviation,
    name,
    location,
    displayName: location + " " + name,
    score: String(score),
    record: "0-0",
    logo: `https://a.espncdn.com/i/teamlogos/nfl/500/${abbreviation.toLowerCase()}.png`,
    linescores: score ? [7, 3, 7, score - 17] : [],
  });
  function detail(id) {
    const pre = id === "demo-2",
      final = id === "demo-3";
    const touchdown = !final && moment % 2;
    const away = pre
      ? team("6", "DAL", "Cowboys", "Dallas", 0)
      : team("2", "BUF", "Bills", "Buffalo", touchdown ? 27 : 20);
    const home = pre
      ? team("19", "NYG", "Giants", "New York", 0)
      : team("34", "HOU", "Texans", "Houston", 24);
    const pct = final ? 100 : touchdown ? 32 : 68;
    const timeline = pre
      ? []
      : [48, 50, 58, 65, 51, 36, 39, 46, 55, 62, 72, 64, 70, 81, 73, pct].map(
          (value, i) => ({
            index: i,
            playId: String(i),
            homeWinPct: value,
            awayWinPct: 100 - value,
            period: Math.min(4, Math.floor(i / 4) + 1),
            clock: ["14:35", "11:12", "7:46", "2:18"][i % 4],
            text:
              i === 15
                ? touchdown
                  ? "Buffalo scores on a 21-yard touchdown pass. Extra point is good."
                  : "Houston converts on third down to keep the drive alive."
                : "Recorded demo play",
          }),
        );
    const game = {
      id,
      date: new Date(Date.now() + 3600000).toISOString(),
      homeTeam: home,
      awayTeam: away,
      name: `${away.name} at ${home.name}`,
      status: {
        state: pre ? "pre" : final ? "post" : "in",
        completed: final,
        period: pre ? 0 : 4,
        displayClock: "2:18",
        description: pre ? "Scheduled" : final ? "Final" : "In Progress",
      },
      venue: pre ? "MetLife Stadium" : "NRG Stadium",
      broadcasts: ["CBS"],
      weather: "78°F · Clear",
      situation:
        pre || final
          ? null
          : { possession: "2", downDistanceText: "1st & 10 at BUF 32" },
      espnUrl: "https://www.espn.com/nfl/",
    };
    return {
      ok: true,
      fetchedAt: new Date().toISOString(),
      game,
      probability: {
        snapshot: {
          source: pre ? "predictor" : final ? "final" : "live",
          homeWinPct: pre ? 44 : final ? 100 : pct,
          awayWinPct: pre ? 56 : final ? 0 : 100 - pct,
          tiePct: 0,
        },
        timeline,
      },
      stats: pre
        ? []
        : [
            {
              name: "totalYards",
              label: "Total yards",
              away: "312",
              home: "348",
            },
            {
              name: "netPassingYards",
              label: "Passing yards",
              away: "224",
              home: "251",
            },
            {
              name: "rushingYards",
              label: "Rushing yards",
              away: "88",
              home: "97",
            },
            { name: "turnovers", label: "Turnovers", away: "1", home: "0" },
            {
              name: "thirdDownEff",
              label: "Third downs",
              away: "4-10",
              home: "6-11",
            },
            {
              name: "possessionTime",
              label: "Possession",
              away: "26:18",
              home: "31:24",
            },
          ],
      leaders: pre
        ? []
        : [
            {
              teamId: "2",
              name: "Buffalo quarterback",
              category: "Passing",
              value: "224 YDS · Simulated stats",
            },
            {
              teamId: "34",
              name: "Houston quarterback",
              category: "Passing",
              value: "251 YDS · Simulated stats",
            },
          ],
      scoringPlays: pre
        ? []
        : [
            {
              id: "score-1",
              teamId: "34",
              text: "Houston takes the lead on a 14-yard touchdown pass. Extra point is good.",
              type: "Touchdown",
              period: 4,
              clock: "8:42",
              awayScore: 20,
              homeScore: 24,
            },
            ...(touchdown
              ? [
                  {
                    id: "score-2",
                    teamId: "2",
                    text: "Buffalo answers with a 21-yard touchdown pass. Extra point is good.",
                    type: "Touchdown",
                    period: 4,
                    clock: "2:18",
                    awayScore: 27,
                    homeScore: 24,
                  },
                ]
              : []),
          ],
      drives: {
        current: null,
        recent: pre
          ? []
          : [
              {
                id: "drive-1",
                teamId: "34",
                result: "Touchdown",
                yards: 74,
                plays: 8,
                timeElapsed: "4:08",
                start: { period: 4, clock: "12:50", text: "HOU 26" },
                end: { period: 4, clock: "8:42", text: "BUF 0" },
              },
            ],
      },
      news: [],
    };
  }
  return {
    advance() {
      moment++;
    },
    get(path) {
      if (path.startsWith("/api/scoreboard"))
        return {
          ok: true,
          season: { year: 2026, type: { type: 2 } },
          week: { number: 1 },
          calendar: [{ type: "2", week: "1", label: "Week 1 · demo" }],
          games: ["demo-1", "demo-2", "demo-3"].map((id) => detail(id).game),
        };
      if (path.startsWith("/api/context"))
        return { ok: true, news: [], social: { available: false, posts: [] } };
      return detail(decodeURIComponent(path.split("/").pop()));
    },
  };
})();
