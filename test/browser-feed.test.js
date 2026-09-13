const { test } = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const ESPN = require("../public/espn");
function browserFeed(fetch) {
  const context = { window: {}, FiftyESPN: ESPN, fetch, Request, Response, URL, URLSearchParams, AbortController, DOMException, setTimeout, clearTimeout, console };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve("../public/feed"), "utf8"), context);
  return context.FiftyFeed;
}
test("browser feed uses the public ESPN CORS endpoint without custom server headers", async () => {
  const feed = browserFeed(async (url, options) => {
    assert.equal(url.hostname, "site.api.espn.com");
    assert.equal(options.headers["User-Agent"], undefined);
    assert.equal(options.headers.Authorization, undefined);
    return Response.json({ leagues: [{ season: { year: 2026 } }], events: [] });
  });
  const response = await feed.handleApi(new Request("https://fifty.test/api/scoreboard"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).season.year, 2026);
});
test("cancelled browser consumers do not cancel a coalesced active consumer", async () => {
  let finish, calls = 0;
  const feed = browserFeed(() => {
    calls++;
    return new Promise((resolve) => { finish = resolve; });
  });
  const controller = new AbortController();
  const first = feed.handleApi(new Request("https://fifty.test/api/scoreboard", { signal: controller.signal }));
  const second = feed.handleApi(new Request("https://fifty.test/api/scoreboard"));
  controller.abort();
  await assert.rejects(first, { name: "AbortError" });
  finish(Response.json({ events: [] }));
  assert.equal((await second).status, 200);
  assert.equal(calls, 1);
});
test("already-aborted requests never start a feed request", async () => {
  const feed = browserFeed(() => { throw new Error("unexpected fetch"); });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(feed.handleApi(new Request("https://fifty.test/api/scoreboard", { signal: controller.signal })), { name: "AbortError" });
});
