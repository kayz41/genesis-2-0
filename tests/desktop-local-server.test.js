const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLocalServer, listenLocal } = require("../desktop/local-server.cjs");

async function start(server) {
  const address = await listenLocal(server);
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(resolve); })
  };
}

test("desktop local server serves the bundled Reception POS", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  fs.writeFileSync(path.join(root, "pos.html"), "<h1>Genesis POS</h1>");
  const server = createLocalServer({ appRoot: root, localStore: { handle: async () => ({ status: 200, body: { ok: true } }) } });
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

test("desktop local server handles API locally and returns session cookies", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  let received;
  const localStore = { handle: async request => {
    received = request;
    return { status: 200, body: { ok: true, action: request.body.action },
      headers: { "Set-Cookie": "genesis_session=next; HttpOnly; SameSite=Strict; Path=/" } };
  }};
  const server = createLocalServer({ appRoot: root, localStore });
  const running = await start(server);
  try {
    const response = await fetch(running.origin + "/api/auth?action=check", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: "genesis_session=opaque" },
      body: JSON.stringify({ action: "check" })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    assert.deepEqual(await response.json(), { ok: true, action: "check" });
    assert.equal(received.method, "POST");
    assert.equal(received.headers.cookie, "genesis_session=opaque");
  } finally {
    await running.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("desktop local server rejects unsupported files and path traversal", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "genesis-desktop-"));
  const server = createLocalServer({ appRoot: root, localStore: { handle: async () => ({ status: 200, body: { ok: true } }) } });
  const running = await start(server);
  try {
    assert.equal((await fetch(running.origin + "/../../etc/passwd")).status, 404);
    assert.equal((await fetch(running.origin + "/secret.txt")).status, 404);
    assert.equal((await fetch(running.origin + "/api/health", { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://evil.example" }, body: "{}" })).status, 403);
  } finally {
    await running.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
