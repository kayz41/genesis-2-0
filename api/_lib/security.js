const crypto = require("node:crypto");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = "genesis_session";
const DASHBOARD_SESSION_COOKIE = "genesis_dashboard_session";

function requiredSecret(name, minimum = 32) {
  const value = process.env[name];
  if (!value || Buffer.byteLength(value, "utf8") < minimum) throw new Error("Missing server secret: " + name);
  return value;
}
function getDatabaseUrl() {
  // Preview must fail closed: never fall back to the Production DATABASE_URL.
  return process.env.VERCEL_ENV === "preview" ? process.env.GENESIS_DATABASE_URL : process.env.DATABASE_URL;
}
function getSql() {
  const url = getDatabaseUrl();
  if (!url) throw new Error("Database configuration unavailable");
  const { neon } = require("@neondatabase/serverless");
  return neon(url);
}
function pinFingerprint(pin) {
  return crypto.createHmac("sha256", requiredSecret("GENESIS_PIN_FINGERPRINT_KEY")).update(String(pin)).digest("hex");
}
async function hashPin(pin) {
  const salt = crypto.randomBytes(16), N = 16384, r = 8, p = 1;
  const key = await scrypt(String(pin), salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", N, r, p, salt.toString("base64url"), key.toString("base64url")].join("$");
}
async function verifyPin(pin, encoded) {
  try {
    const [kind, n, r, p, salt, hash] = String(encoded).split("$");
    if (kind !== "scrypt") return false;
    const expected = Buffer.from(hash, "base64url");
    const actual = await scrypt(String(pin), Buffer.from(salt, "base64url"), expected.length,
      { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch { return false; }
}
function readCookie(req, name) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i >= 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}
function cookieHeader(value, maxAge, name = SESSION_COOKIE) {
  return name + "=" + encodeURIComponent(value) + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge;
}
function tokenHash(token) { return crypto.createHash("sha256").update(token).digest("hex"); }
async function createSession(sql, employeeId, ttlMs = 12 * 60 * 60 * 1000) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ttlMs);
  await sql`INSERT INTO auth_sessions (token_hash, employee_id, expires_at) VALUES (${tokenHash(token)}, ${employeeId}, ${expiresAt.toISOString()})`;
  return token;
}
async function requireEmployee(req, sql, cookieName = SESSION_COOKIE) {
  const token = readCookie(req, cookieName);
  if (!token) return null;
  const rows = await sql`SELECT e.id, e.first_name, e.last_name, e.role, e.is_owner, e.active, e.permissions
    FROM auth_sessions s JOIN employees e ON e.id = s.employee_id
    WHERE s.token_hash = ${tokenHash(token)} AND s.revoked_at IS NULL
      AND s.expires_at > now() AND e.active = true LIMIT 1`;
  return rows[0] || null;
}

const ACCESS_AREAS = Object.freeze([
  "backoffice", "reports", "cashier", "orders", "services",
  "stylists", "employees", "settings", "audit", "void"
]);
function effectivePermissions(employee) {
  if (!employee) return {};
  if (employee.is_owner) return Object.fromEntries(ACCESS_AREAS.map((key) => [key, true]));
  if (employee.role === "admin") {
    return Object.fromEntries(ACCESS_AREAS.map((key) => [key, true]));
  }
  const raw = employee.permissions && typeof employee.permissions === "object" ? employee.permissions : {};
  return Object.fromEntries(ACCESS_AREAS.map((key) => [key, raw[key] === true]));
}
async function requirePermission(req, sql, area) {
  const employee = await requireEmployee(req, sql);
  if (!employee) return { employee: null, allowed: false };
  if (employee.is_owner) return { employee, allowed: true };
  if (employee.role === "admin") return { employee, allowed: true };
  const rows = await sql`SELECT permissions FROM employees WHERE id = ${employee.id} AND active = true LIMIT 1`;
  const permissions = effectivePermissions({ ...employee, permissions: rows[0]?.permissions });
  return { employee, allowed: permissions[area] === true };
}

function validPin(pin) { return typeof pin === "string" && /^[0-9]{1,4}$/.test(pin); }
function jsonError(res, status, error) { return res.status(status).json({ ok: false, error }); }
module.exports = { getDatabaseUrl, getSql, requiredSecret, pinFingerprint, hashPin, verifyPin, readCookie, cookieHeader, tokenHash, createSession, requireEmployee, requirePermission, effectivePermissions, ACCESS_AREAS, validPin, jsonError, SESSION_COOKIE, DASHBOARD_SESSION_COOKIE };
