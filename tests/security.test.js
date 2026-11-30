const test = require("node:test");
const assert = require("node:assert/strict");
const { validPin, effectivePermissions, ACCESS_AREAS, getDatabaseUrl, cookieHeader } = require("../api/_lib/security");

test("PIN validation accepts 4–12 numeric digits only", () => {
  for (const pin of ["1234", "0000", "123456789012"]) assert.equal(validPin(pin), true);
  for (const pin of ["123", "1234567890123", "12a4", "", 1234, null]) assert.equal(validPin(pin), false);
});

test("owner and admin receive Back Office access", () => {
  for (const employee of [{is_owner:true,role:"admin"},{is_owner:false,role:"admin"}]) {
    const permissions = effectivePermissions(employee);
    for (const area of ACCESS_AREAS) assert.equal(permissions[area], true, area);
  }
});

test("cashier permissions are explicitly opt-in", () => {
  const permissions = effectivePermissions({is_owner:false,role:"cashier",permissions:{cashier:true,reports:false,void:true,unknown:true}});
  assert.equal(permissions.cashier, true);
  assert.equal(permissions.reports, false);
  assert.equal(permissions.void, true);
  assert.equal(Object.hasOwn(permissions,"unknown"), false);
});

test("missing employee receives no permissions", () => {
  assert.deepEqual(effectivePermissions(null), {});
});

test("Preview database selection never falls back to Production DATABASE_URL", () => {
  const oldEnv = { ...process.env };
  try {
    process.env.VERCEL_ENV = "preview";
    process.env.DATABASE_URL = "postgres://production";
    delete process.env.GENESIS_DATABASE_URL;
    assert.equal(getDatabaseUrl(), undefined);
    process.env.GENESIS_DATABASE_URL = "postgres://preview";
    assert.equal(getDatabaseUrl(), "postgres://preview");
    process.env.VERCEL_ENV = "production";
    assert.equal(getDatabaseUrl(), "postgres://production");
  } finally {
    for (const key of ["VERCEL_ENV", "DATABASE_URL", "GENESIS_DATABASE_URL"]) delete process.env[key];
    for (const key of ["VERCEL_ENV", "DATABASE_URL", "GENESIS_DATABASE_URL"]) if (oldEnv[key] !== undefined) process.env[key] = oldEnv[key];
  }
});

test("session cookie is HttpOnly, Secure and SameSite Strict", () => {
  const header = cookieHeader("opaque-token", 60);
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  assert.match(header, /SameSite=Strict/);
  assert.match(header, /Max-Age=60/);
});
