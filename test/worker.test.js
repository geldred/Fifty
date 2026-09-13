const { test } = require("node:test");
const assert = require("node:assert/strict");
const worker = import("../worker.mjs").then((module) => module.default);

test("Worker routes health and JSON errors without invoking static assets", async () => {
  const app = await worker;
  const env = {
    RELEASE_SHA: "test-release",
    ASSETS: { fetch() { throw new Error("API fell through to assets"); } },
  };
  const response = await app.fetch(new Request("https://fifty.test/health"), env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).release, "test-release");
  assert.equal(response.headers.get("cache-control"), "no-store");
  for (const [path, status] of [["/api/game/bad", 400], ["/api/unknown", 404]]) {
    const result = await app.fetch(new Request("https://fifty.test" + path), env);
    assert.equal(result.status, status);
    assert.equal((await result.json()).ok, false);
  }
  const head = await app.fetch(new Request("https://fifty.test/health", { method: "HEAD" }), env);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  const post = await app.fetch(new Request("https://fifty.test/api/scoreboard", { method: "POST" }), env);
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
});

test("Worker forwards asset requests and game query strings intact", async () => {
  const app = await worker;
  const request = new Request("https://fifty.test/?game=401872928");
  const response = await app.fetch(request, {
    ASSETS: { async fetch(received) {
      assert.equal(received, request);
      return new Response("<html>Fifty</html>", { headers: { "Content-Type": "text/html" } });
    } },
  });
  assert.match(await response.text(), /Fifty/);
});

test("Worker scoreboard uses the shared ESPN normalization and fails honestly", async (t) => {
  const app = await worker;
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url.hostname, "site.api.espn.com");
    if (url.searchParams.get("dates") === "2024") return new Response("unavailable", { status: 503 });
    assert.equal(url.searchParams.get("dates"), "2023");
    assert.equal(url.searchParams.get("week"), "2");
    return Response.json({ leagues: [{ season: { year: 2023 } }], events: [] });
  });
  t.mock.method(console, "error", () => {});
  const result = await app.fetch(new Request("https://fifty.test/api/scoreboard?season=2023&week=2"), {});
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.season.year, 2023);
  assert.deepEqual(data.games, []);
  const failed = await app.fetch(new Request("https://fifty.test/api/scoreboard?season=2024"), {});
  assert.equal(failed.status, 502);
  assert.match((await failed.json()).error, /temporarily unavailable/);
});
