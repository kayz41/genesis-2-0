const crypto = require("node:crypto");
const {
  getSql, requiredSecret, pinFingerprint, hashPin, verifyPin,
  cookieHeader, tokenHash, createSession, readCookie, validPin,
  jsonError, SESSION_COOKIE, requireEmployee
} = require("./_lib/security");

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
      const supplied = req.headers["x-genesis-setup-key"];
      const expected = requiredSecret("GENESIS_OWNER_SETUP_KEY");
      if (typeof supplied !== "string" || Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
          !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
        return jsonError(res, 403, "Owner setup authorization failed");
      }
      const { firstName, lastName, pin } = req.body || {};
      if (!firstName?.trim() || !lastName?.trim() || !validPin(pin)) {
        return jsonError(res, 400, "Enter the owner's name and the PIN chosen by the owner (4–12 digits)");
      }
      const count = await sql\`SELECT count(*)::int AS total FROM employees\`;
      if (count[0].total !== 0) return jsonError(res, 409, "Owner setup is already closed");
      const pinHash = await hashPin(pin), fingerprint = pinFingerprint(pin);
      const result = await sql.transaction([
        sql\`INSERT INTO employees
          (first_name, last_name, role, is_owner, pin_hash, pin_fingerprint, active, permissions)
          VALUES (\${firstName.trim()}, \${lastName.trim()}, 'admin', true, \${pinHash}, \${fingerprint}, true, '{"*":true}'::jsonb)
          RETURNING id, first_name, last_name, role, is_owner\`,
        sql\`INSERT INTO audit_events (actor_name_snapshot, action, entity_type, details)
          VALUES (\${firstName.trim() + " " + lastName.trim()}, 'OWNER_BOOTSTRAPPED', 'employee', '{"source":"first-run setup"}'::jsonb)\`
      ]);
      const owner = result[0][0];
      const token = await createSession(sql, owner.id);
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(201).json({ ok: true, employee: owner });
    }

    if (action === "login" && req.method === "POST") {
      const { pin } = req.body || {};
      if (!validPin(pin)) return jsonError(res, 400, "Enter your staff PIN");
      // Deliberately no attempt rate limiting or automatic lockout, as directed by the owner.
      const fingerprint = pinFingerprint(pin);
      const rows = await sql\`SELECT id, first_name, last_name, role, is_owner, active, pin_hash
        FROM employees WHERE pin_fingerprint = \${fingerprint} LIMIT 1\`;
      const employee = rows[0];
      if (!employee || !employee.active || !employee.pin_hash || !(await verifyPin(pin, employee.pin_hash))) {
        return jsonError(res, 401, "PIN not recognized");
      }
      const token = await createSession(sql, employee.id);
      await sql\`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
        VALUES (\${employee.id}, \${employee.first_name + " " + employee.last_name}, 'STAFF_LOGIN', 'employee', \${employee.id})\`;
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(200).json({ ok: true, employee: {
        id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
        role: employee.role, isOwner: employee.is_owner
      }});
    }

    if (action === "logout" && req.method === "POST") {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await sql\`UPDATE auth_sessions SET revoked_at = now()
        WHERE token_hash = \${tokenHash(token)} AND revoked_at IS NULL\`;
      res.setHeader("Set-Cookie", cookieHeader("", 0));
      return res.status(200).json({ ok: true });
    }

    if (action === "me" && req.method === "GET") {
      const employee = await requireEmployee(req, sql);
      if (!employee) return jsonError(res, 401, "Sign-in required");
      return res.status(200).json({ ok: true, employee: {
        id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
        role: employee.role, isOwner: employee.is_owner
      }});
    }
    return jsonError(res, 400, "Unsupported authentication action");
  } catch (error) {
    console.error("Genesis authentication error:", error?.message || "unknown error");
    return jsonError(res, 503, "Authentication service unavailable");
  }
};
