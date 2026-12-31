const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createLocalServer, listenLocal } = require("../desktop/local-server.cjs");
const { createLocalStore } = require("../desktop/local-store.cjs");

test("Electron local API completes owner login and an offline sale without a hosted backend", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "salon-offline-e2e-"));
  fs.writeFileSync(path.join(root, "pos.html"), "<h1>Salon De Styles</h1>");
  const store = createLocalStore({ userDataPath: path.join(root, "user-data") });
  await store.init();
  const server = createLocalServer({ appRoot: root, localStore: store });
  const address = await listenLocal(server);
  const origin = `http://127.0.0.1:${address.port}`;
  const request = async (method, route, body, cookie) => {
    const headers = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(origin + route, {
      method, headers, ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
  };
  try {
    const health = await request("GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.mode, "local");

    const login = await request("POST", "/api/auth", { action: "login", pin: "1" });
    assert.equal(login.status, 200);
    assert.equal(login.body.employee.isOwner, true);
    const cookie = login.cookie.split(";")[0];

    const access = await request("GET", "/api/access", undefined, cookie);
    assert.equal(access.status, 200);
    assert.equal(access.body.permissions.orders, true);

    const opened = await request("POST", "/api/pos", { action: "open-cashier" }, cookie);
    assert.equal(opened.status, 201);
    const category = await request("POST", "/api/pos", { action: "manage-category", name: "Hair" }, cookie);
    assert.equal(category.status, 200);
    const service = await request("POST", "/api/pos", {
      action: "manage-service", name: "Wash and Set", categoryId: category.body.category.id, price: 25000
    }, cookie);
    assert.equal(service.status, 200);

    const order = await request("POST", "/api/pos", {
      action: "create-order", items: [{ serviceId: service.body.service.id, quantity: 1 }]
    }, cookie);
    assert.equal(order.status, 201);
    const payment = await request("POST", "/api/pos", {
      action: "add-payment", orderId: order.body.order.id, amount: 25000, tendered: 25000, method: "Cash"
    }, cookie);
    assert.equal(payment.status, 201);
    assert.equal(payment.body.order.status, "settled");

    const orders = await request("GET", "/api/pos?action=orders", undefined, cookie);
    assert.equal(orders.status, 200);
    assert.equal(orders.body.orders.length, 1);
    assert.equal(orders.body.orders[0].status, "settled");

    const dashboard = await request("GET", "/api/owner-dashboard?period=today", undefined, cookie);
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.body.summary.orderCount, 1);
    assert.equal(dashboard.body.summary.grossSales, 25000);
    assert.equal(dashboard.body.payments[0].method, "Cash");

    const csvResponse = await fetch(origin + "/api/owner-dashboard?period=today&export=csv", {
      headers: { Cookie: cookie, Accept: "text/csv" }
    });
    assert.equal(csvResponse.status, 200);
    assert.ok(csvResponse.headers.get("content-type").includes("text/csv"));
    assert.match(await csvResponse.text(), /Order number/);
  } finally {
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
