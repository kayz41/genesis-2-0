const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { createLocalServer, listenLocal } = require("../desktop/local-server.cjs");

async function start(server) {
  const address = await listenLocal(server);
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise(resolve => server.close(resolve))
  };
}

test("desktop local server serves the bundled Reception POS", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  fs.writeFileSync(path.join(root, "pos.html"), "<h1>Genesis POS</h1>");
  const server = createLocalServer({ appRoot: root, backendOrigin: "https://backend.example" });
  const running = await start(server);
  try {
    const response = await fetch(running.origin + "/");
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Genesis POS/);
    assert.match(response.headers.get("content-type"), /text\/html/);
  } finally {
    await running.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("desktop local server proxies API methods and session cookies", async () => {
  const upstream = http.createServer((req, res) => {
    assert.equal(req.url, "/api/auth?action=check");
    assert.equal(req.headers.cookie, "genesis_session=opaque");
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      res.setHeader("Set-Cookie", "genesis_session=next; HttpOnly; Secure; SameSite=Strict; Path=/");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ method: req.method, body }));
    });
  });
  const upstreamRunning = await start(upstream);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  const server = createLocalServer({ appRoot: root, backendOrigin: upstreamRunning.origin });
  const running = await start(server);
  try {
    const response = await fetch(running.origin + "/api/auth?action=check", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "genesis_session=opaque" },
      body: JSON.stringify({ action: "check" })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    assert.deepEqual(await response.json(), { method: "POST", body: JSON.stringify({ action: "check" }) });
  } finally {
    await running.close();
    await upstreamRunning.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("desktop local server rejects unsupported files and path traversal", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  const server = createLocalServer({ appRoot: root, backendOrigin: "https://backend.example" });
  const running = await start(server);
  try {
    assert.equal((await fetch(running.origin + "/../../etc/passwd")).status, 404);
    assert.equal((await fetch(running.origin + "/secret.txt")).status, 404);
  } finally {
    await running.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
