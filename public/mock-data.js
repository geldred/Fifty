const MOCK_EVENT_ID = 'mock-superbowl';

const MOCK_SCOREBOARD = {
  ok: true,
  fetchedAt: new Date().toISOString(),
  requestedDate: null,
  season: null,
  week: { number: 23, text: 'Super Bowl' },
  count: 1,
  games: [
    {
      id: MOCK_EVENT_ID,
      uid: 's:20~l:28~e:mock-superbowl',
      name: 'Seattle Seahawks at New England Patriots',
      date: new Date().toISOString(),
      shortName: 'SEA VS NE',
      week: 'Super Bowl',
      seasonType: 3,
      status: {
        state: 'in',
        detail: '3rd Quarter',
        shortDetail: 'Q3 7:32',
        description: 'In Progress',
        period: 3,
        displayClock: '7:32',
        completed: false
      },
      venue: "Levi's Stadium",
      broadcasts: ['NBC', 'Peacock'],
      homeTeam: {
        id: '17',
        abbreviation: 'NE',
        name: 'Patriots',
        displayName: 'New England Patriots',
        shortDisplayName: 'Patriots',
        logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/ne.png',
        color: '#002a5c',
        alternateColor: '#c60c30',
        score: '21',
        winner: false
      },
      awayTeam: {
        id: '26',
        abbreviation: 'SEA',
        name: 'Seahawks',
        displayName: 'Seattle Seahawks',
        shortDisplayName: 'Seahawks',
        logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/scoreboard/sea.png',
        color: '#002a5c',
        alternateColor: '#69be28',
        score: '10',
        winner: false
      },
      situation: {
        possession: '26',
        lastPlay: 'Run up the middle to SEA 43',
        downDistanceText: '1st & 10 at SEA 43',
        shortDownDistanceText: '1st & 10 SEA 43'
      },
      odds: {
        details: 'NE -4.5',
        overUnder: 45.5
      },
      theme: {
        primary: '#002a5c',
        accent: '#002a5c'
      }
    }
  ],
  byState: {
    live: [{}],
    upcoming: [],
    final: []
  }
};

const MOCK_GAME_DETAIL = {
  ok: true,
  fetchedAt: new Date().toISOString(),
  game: {
    id: MOCK_EVENT_ID,
    date: new Date().toISOString(),
    status: {
      type: {
        state: 'in',
        shortDetail: 'Q3 7:32',
        detail: '3rd Quarter - 7:32',
        description: 'In Progress',
        completed: false
      },
      period: 3,
      displayClock: '7:32'
    },
    shortName: 'SEA VS NE',
    venue: "Levi's Stadium",
    homeTeam: MOCK_SCOREBOARD.games[0].homeTeam,
    awayTeam: MOCK_SCOREBOARD.games[0].awayTeam,
    situation: {
      possession: '26',
      downDistanceText: '1st & 10 at SEA 43'
    },
    odds: {
      details: 'NE -4.5',
      overUnder: 45.5
    },
    broadcasts: ['NBC', 'Peacock']
  },
  probability: {
    snapshot: {
      source: 'live',
      homeWinPct: 82.4,
      awayWinPct: 17.6,
      tiePct: 0
    },
    predictor: {
      source: 'Matchup Predictor',
      homeWinPct: 40.4,
      awayWinPct: 59.6,
      homeTeamId: '17',
      awayTeamId: '26'
    },
    timeline: [
      { index: 0, playId: '1', homeWinPct: 40.4, awayWinPct: 59.6, tiePct: 0, period: 1, clock: '15:00', text: 'Kickoff' },
      { index: 1, playId: '2', homeWinPct: 36.8, awayWinPct: 63.2, tiePct: 0, period: 1, clock: '10:41', text: 'SEA TD pass' },
      { index: 2, playId: '3', homeWinPct: 46.2, awayWinPct: 53.8, tiePct: 0, period: 2, clock: '12:05', text: 'NE TD run' },
      { index: 3, playId: '4', homeWinPct: 58.7, awayWinPct: 41.3, tiePct: 0, period: 2, clock: '4:52', text: 'NE FG' },
      { index: 4, playId: '5', homeWinPct: 67.9, awayWinPct: 32.1, tiePct: 0, period: 3, clock: '12:18', text: 'NE TD pass' },
      { index: 5, playId: '6', homeWinPct: 71.4, awayWinPct: 28.6, tiePct: 0, period: 3, clock: '9:01', text: 'SEA drive starts' },
      { index: 6, playId: '7', homeWinPct: 78.8, awayWinPct: 21.2, tiePct: 0, period: 3, clock: '7:32', text: 'SEA ball at own 43' },
      { index: 7, playId: '8', homeWinPct: 82.4, awayWinPct: 17.6, tiePct: 0, period: 3, clock: '7:32', text: 'Current state' }
    ]
  },
  drives: {
    current: {
      id: 'current-1',
      teamId: '26',
      result: 'Drive in progress',
      shortResult: 'In Progress',
      yards: 16,
      timeElapsed: '1:29',
      start: {
        period: 3,
        clock: '9:01',
        text: 'SEA 27',
        yardLine: 27,
        downDistanceText: '1st & 10 at SEA 27'
      },
      end: {
        period: 3,
        clock: '7:32',
        text: 'SEA 43',
        yardLine: 43,
        downDistanceText: '1st & 10 at SEA 43'
      }
    },
    recent: [
      {
        id: 'drive-1',
        teamId: '17',
        result: 'Touchdown',
        shortResult: 'TD',
        yards: 74,
        timeElapsed: '4:02',
        start: { period: 3, clock: '12:18', text: 'NE 26', yardLine: 26, downDistanceText: '1st & 10 at NE 26' },
        end: { period: 3, clock: '8:16', text: 'SEA 0', yardLine: 0, downDistanceText: 'Touchdown' }
      }
    ]
  },
  scoringPlays: [],
  news: []
};

const MOCK_SOCIAL = {
  ok: true,
  fetchedAt: new Date().toISOString(),
  source: 'x',
  posts: [
    {
      id: 'mock-1',
      source: 'x',
      text: 'Patriots up 21-10 in Q3 but Seahawks are moving. Huge next series.',
      createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
      author: { name: 'GameDesk', username: 'gamedesk', avatar: null, verified: true },
      metrics: { likes: 182, reposts: 26, replies: 14 },
      url: '#'
    },
    {
      id: 'mock-2',
      source: 'x',
      text: 'SEA ball at their own 43 with 7:32 left in the 3rd. Must-score drive.',
      createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      author: { name: 'Sunday Thread', username: 'sundaythread', avatar: null, verified: false },
      metrics: { likes: 96, reposts: 12, replies: 33 },
      url: '#'
    }
  ]
};
