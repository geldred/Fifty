const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { server } = require("../server");
const { cached } = require("../lib/api");
let base;
before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise((resolve) => server.close(resolve)));
test("health and static app are served with the expected types", async () => {
  const r = await fetch(base + "/health");
  assert.equal(r.status, 200);
  assert.equal((await r.json()).service, "fifty-web");
  const page = await fetch(base + "/");
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(await page.text(), /Catch me up/);
  const script = await fetch(base + "/app.js", {
    headers: { "Accept-Encoding": "gzip" },
  });
  assert.equal(script.headers.get("content-encoding"), "gzip");
  assert.match(await script.text(), /loadBoard/);
});
test("bad routes and malformed IDs fail without hitting upstream", async () => {
  for (const path of [
    "/api/game/nope",
    "/api/scoreboard?week=99",
    "/api/scoreboard?type=8",
    "/api/scoreboard?date=bad",
  ])
    assert.equal((await fetch(base + path)).status, 400);
  assert.equal((await fetch(base + "/not-a-file.js")).status, 404);
  assert.equal((await fetch(base + "/api/unknown")).status, 404);
  assert.equal((await fetch(base + "/health", { method: "POST" })).status, 405);
});
test("dotfiles and encoded paths cannot expose files outside public", async () => {
  assert.equal((await fetch(base + "/.env")).status, 404);
  assert.equal((await fetch(base + "/..%2fpackage.json")).status, 403);
});
test("concurrent cache misses coalesce and failed work can be retried", async () => {
  let calls = 0;
  const work = async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return 42;
  };
  assert.deepEqual(
    await Promise.all([cached("test", 1000, work), cached("test", 1000, work)]),
    [42, 42],
  );
  assert.equal(calls, 1);
  await assert.rejects(
    cached("retry", 1000, () => Promise.reject(new Error("test failure"))),
  );
  assert.equal(
    await cached("retry", 1000, () => Promise.resolve("recovered")),
    "recovered",
  );
});
test("unconfigured social returns an honest unavailable state and useful links", async () => {
  if (process.env.X_BEARER_TOKEN) return;
  const r = await fetch(base + "/api/social?home=Saints&away=Lions");
  const data = await r.json();
  assert.equal(r.status, 200);
  assert.equal(data.available, false);
  assert.equal(data.reason, "not_configured");
  assert.match(data.links.reddit, /reddit.com/);
});
