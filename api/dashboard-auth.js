const { getSql, pinFingerprint, verifyPin, createSession, readCookie, tokenHash, cookieHeader, jsonError, DASHBOARD_SESSION_COOKIE, requireEmployee, effectivePermissions } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    if (req.method === "GET") {
      const employee = await requireEmployee(req, sql, DASHBOARD_SESSION_COOKIE);
      if (!employee) return jsonError(res, 401, "Dashboard sign-in required");
      const permissions = effectivePermissions(employee);
      if (!(employee.is_owner || employee.role === "admin" || (employee.role === "manager" && permissions.reports)))
        return jsonError(res, 403, "Owner Dashboard access required");
      return res.status(200).json({ ok: true, employee: {
        id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
        role: employee.role, isOwner: employee.is_owner
      }});
    }
    const action = req.body?.action;
    if (action === "logout") {
      const token = readCookie(req, DASHBOARD_SESSION_COOKIE);
      if (token) await sql`UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=${tokenHash(token)} AND revoked_at IS NULL`;
      res.setHeader("Set-Cookie", cookieHeader("", 0).replace("genesis_session=", DASHBOARD_SESSION_COOKIE + "="));
      return res.status(200).json({ ok: true });
    }
    if (action !== "login") return jsonError(res, 400, "Unsupported dashboard authentication action");
    const pin = req.body?.pin;
    if (typeof pin !== "string" || !/^[0-9]{1,4}$/.test(pin)) return jsonError(res, 400, "Enter your PIN");
    let rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash, permissions
      FROM employees WHERE pin_fingerprint = ${pinFingerprint(pin)} AND active = true LIMIT 1`;
    let employee = rows[0];
    if (!employee) {
      const candidates = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash, permissions
        FROM employees WHERE active = true AND (is_owner = true OR role = 'admin' OR role = 'manager') ORDER BY is_owner DESC, created_at LIMIT 20`;
      for (const candidate of candidates) {
        if (candidate.pin_hash && await verifyPin(pin, candidate.pin_hash)) {
          await sql`UPDATE employees SET pin_fingerprint = ${pinFingerprint(pin)}, updated_at = now() WHERE id = ${candidate.id}`;
          employee = candidate;
          break;
        }
      }
    }
    if (!employee || !employee.active || !employee.pin_hash || !(await verifyPin(pin, employee.pin_hash)))
      return jsonError(res, 401, "Dashboard PIN not recognized");
    const permissions = effectivePermissions(employee);
    if (!(employee.is_owner || employee.role === "admin" || (employee.role === "manager" && permissions.reports)))
      return jsonError(res, 403, "This account does not have Owner Dashboard access");
    const token = await createSession(sql, employee.id);
    const header = cookieHeader(token, 43200).replace("genesis_session=", DASHBOARD_SESSION_COOKIE + "=");
    res.setHeader("Set-Cookie", header);
    await sql`INSERT INTO audit_events(actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
      VALUES (${employee.id}, ${employee.first_name + " " + employee.last_name}, 'DASHBOARD_LOGIN', 'employee', ${employee.id})`;
    return res.status(200).json({ ok: true, employee: {
      id: employee.id, firstName: employee.first_name, lastName: employee.last_name,
      role: employee.role, isOwner: employee.is_owner
    }});
  } catch (error) {
    console.error("Genesis dashboard authentication error:", error?.message || "unknown error");
    return jsonError(res, 503, "Dashboard authentication service unavailable");
  }
};
