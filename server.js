const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const gzip = promisify(require("node:zlib").gzip);
const { handleApi } = require("./lib/api");

// Keep secrets server-side and preserve explicit environment overrides.
if (fs.existsSync(path.join(__dirname, ".env"))) {
  for (const line of fs
    .readFileSync(path.join(__dirname, ".env"), "utf8")
    .split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !(match[1] in process.env))
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
const STATIC_DIR = path.join(__dirname, "public");
function json(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
async function serve(req, res) {
  try {
    if (!["GET", "HEAD"].includes(req.method)) {
      res.setHeader("Allow", "GET, HEAD");
      return json(res, 405, { ok: false, error: "Method not allowed" });
    }
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/health" || url.pathname.startsWith("/api/")) {
      const response = await handleApi({ url: url.href, method: req.method }, process.env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(await response.text());
    }
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return json(res, 400, { ok: false, error: "Invalid path" });
    }
    const target = path.resolve(
      STATIC_DIR,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    if (!target.startsWith(STATIC_DIR + path.sep))
      return json(res, 403, { ok: false, error: "Forbidden" });
    let body;
    try {
      body = await fsp.readFile(target);
    } catch {
      return json(res, 404, { ok: false, error: "File not found" });
    }
    const ext = path.extname(target);
    const compressed =
      [".html", ".js", ".css", ".svg", ".webmanifest"].includes(ext) &&
      /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    if (compressed) body = await gzip(body);
    res.writeHead(200, {
      "Content-Type": mime[ext] || "application/octet-stream",
      "Cache-Control": [".html", ".js", ".css"].includes(ext)
        ? "no-cache"
        : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      Vary: "Accept-Encoding",
      ...(compressed ? { "Content-Encoding": "gzip" } : {}),
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch (error) {
    console.error("Fifty request failed:", error.message);
    json(res, 502, {
      ok: false,
      error: "The game feed is temporarily unavailable. Please try again.",
    });
  }
}
const server = http.createServer(serve);
if (require.main === module)
  server.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "0.0.0.0",
    () =>
      console.log(
        `Fifty listening on http://${process.env.HOST || "0.0.0.0"}:${process.env.PORT || 3000}`,
      ),
  );
// Export the handler for other Node hosts; local runs use the HTTP server above.
module.exports = serve;
module.exports.server = server;
