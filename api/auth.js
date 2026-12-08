const crypto = require("node:crypto");
const {
  getSql, requiredSecret, hashPin, verifyPin, cookieHeader,
  createSession, readCookie, tokenHash, jsonError, SESSION_COOKIE,
  requireEmployee, validPin
} = require("./_lib/security");

const cleanName = value => typeof value === "string" ? value.trim().slice(0, 80) : "";

function setupKeyMatches(req) {
  const expected = Buffer.from(requiredSecret("GENESIS_OWNER_SETUP_KEY"), "utf8");
  const supplied = Buffer.from(String(req.headers["x-genesis-setup-key"] || ""), "utf8");
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!["POST", "GET"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }

  try {
    const sql = getSql();
    const action = req.method === "GET" ? "me" : req.body?.action;

    if (action === "bootstrap-owner" && req.method === "POST") {
      if (!setupKeyMatches(req)) return jsonError(res, 403, "Owner setup authorization failed");

      const firstName = cleanName(req.body?.firstName);
      const lastName = cleanName(req.body?.lastName);
      const pin = req.body?.pin;
      if (!firstName || !lastName || !validPin(pin)) {
        return jsonError(res, 400, "Provide the owner's first name, last name and a PIN of 1 to 4 digits");
      }

      const hash = await hashPin(pin);
      const token = crypto.randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString();
      const hashedToken = tokenHash(token);

      // One atomic statement: no existing employee may be present, and the
      // owner, audit event and first session are committed together.
      const created = await sql`
        WITH owner_created AS (
          INSERT INTO employees
            (first_name, last_name, email, role, is_owner, pin_hash, active, permissions)
          SELECT ${firstName}, ${lastName}, NULL, 'admin', true, ${hash}, true, '{"*":true}'::jsonb
          WHERE NOT EXISTS (SELECT 1 FROM employees)
          ON CONFLICT DO NOTHING
          RETURNING id, first_name, last_name, role, is_owner, active
        ),
        audit_created AS (
          INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          SELECT id, first_name || ' ' || last_name, 'OWNER_BOOTSTRAPPED', 'employee', id::text,
            '{"firstUse":true}'::jsonb
          FROM owner_created
          RETURNING id
        ),
        session_created AS (
          INSERT INTO auth_sessions (token_hash, employee_id, expires_at)
          SELECT ${hashedToken}, id, ${expiresAt}::timestamptz
          FROM owner_created
          RETURNING employee_id
        )
        SELECT o.id, o.first_name, o.last_name, o.role, o.is_owner
        FROM owner_created o
        JOIN session_created s ON s.employee_id = o.id
      `;

      if (!created.length) return jsonError(res, 409, "Owner setup is closed because an employee account already exists");
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(201).json({
        ok: true,
        employee: {
          id: created[0].id,
          firstName: created[0].first_name,
          lastName: created[0].last_name,
          role: created[0].role,
          isOwner: created[0].is_owner
        }
      });
    }

    if (action === "login" && req.method === "POST") {
      const { pin } = req.body || {};
      if (!validPin(pin)) return jsonError(res, 400, "Enter your PIN");
      // Check active accounts against their stored scrypt hashes; no fingerprint is used.
      const rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash
        FROM employees WHERE active = true AND pin_hash IS NOT NULL
        ORDER BY is_owner DESC, role = 'admin' DESC`;
      const matches = [];
      for (const candidate of rows) {
        if (await verifyPin(pin, candidate.pin_hash)) matches.push(candidate);
      }
      if (matches.length > 1) return jsonError(res, 409, "This PIN is assigned to more than one active account. Ask the owner to give each account a unique PIN.");
      const employee = matches[0];
      if (!employee) return jsonError(res, 401, "PIN not recognized");
      const token = await createSession(sql, employee.id);
      await sql`INSERT INTO audit_events(actor_employee_id,actor_name_snapshot,action,entity_type,entity_id)
        VALUES (${employee.id}, ${employee.first_name + " " + employee.last_name}, 'STAFF_LOGIN', 'employee', ${employee.id})`;
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(200).json({
        ok: true,
        employee: {
          id: employee.id,
          firstName: employee.first_name,
          lastName: employee.last_name,
          role: employee.role,
          isOwner: employee.is_owner
        }
      });
    }

    if (action === "logout" && req.method === "POST") {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await sql`UPDATE auth_sessions SET revoked_at=now()
        WHERE token_hash=${tokenHash(token)} AND revoked_at IS NULL`;
      res.setHeader("Set-Cookie", cookieHeader("", 0));
      return res.status(200).json({ ok: true });
    }

    if (action === "me" && req.method === "GET") {
      const employee = await requireEmployee(req, sql);
      if (!employee) return jsonError(res, 401, "Sign-in required");
      return res.status(200).json({
        ok: true,
        employee: {
          id: employee.id,
          firstName: employee.first_name,
          lastName: employee.last_name,
          role: employee.role,
          isOwner: employee.is_owner
        }
      });
    }

    return jsonError(res, 400, "Unsupported authentication action");
  } catch (error) {
    console.error("Genesis authentication error:", error?.message || "unknown error");
    return jsonError(res, 503, "Authentication service unavailable");
  }
};
