const { getSql, pinFingerprint, hashPin, verifyPin, cookieHeader, createSession, readCookie, tokenHash, jsonError, SESSION_COOKIE, requireEmployee } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["POST", "GET"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const action = req.method === "GET" ? "me" : req.body?.action;
    if (action === "login" && req.method === "POST") {
      const { pin } = req.body || {};
      if (typeof pin !== "string" || !/^[0-9]{4}$/.test(pin)) return jsonError(res, 400, "Enter your PIN");
      let rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash FROM employees WHERE pin_fingerprint = ${pinFingerprint(pin)} LIMIT 1`;
      let employee = rows[0];
      // First use: create the administrator account with the temporary four-digit PIN 0001.
      if (!employee) {
        const count = await sql`SELECT count(*)::int AS total FROM employees`;
        if (count[0].total === 0 && pin === "0001") {
          const hash = await hashPin("0001");
          const created = await sql`INSERT INTO employees
            (first_name,last_name,email,role,is_owner,pin_hash,pin_fingerprint,active,permissions)
            VALUES ('Salon','Administrator',NULL,'admin',true,${hash},${pinFingerprint("0001")},true,'{"*":true}'::jsonb)
            ON CONFLICT DO NOTHING
            RETURNING id,first_name,last_name,role,is_owner,active,pin_hash`;
          employee = created[0];
          if (!employee) {
            rows = await sql`SELECT id,first_name,last_name,role,is_owner,active,pin_hash FROM employees WHERE pin_fingerprint = ${pinFingerprint(pin)} LIMIT 1`;
            employee = rows[0];
          }
          if (employee) await sql`INSERT INTO audit_events(actor_name_snapshot,action,entity_type,details)
            VALUES ('Salon Administrator','DEFAULT_ADMIN_CREATED','employee','{"firstUse":true}'::jsonb)`;
        }
      }
      if (!employee || !employee.active || !employee.pin_hash || !(await verifyPin(pin, employee.pin_hash)))
        return jsonError(res, 401, "PIN not recognized");
      const token = await createSession(sql, employee.id);
      await sql`INSERT INTO audit_events(actor_employee_id,actor_name_snapshot,action,entity_type,entity_id)
        VALUES (${employee.id},${employee.first_name + " " + employee.last_name},'STAFF_LOGIN','employee',${employee.id})`;
      res.setHeader("Set-Cookie", cookieHeader(token, 43200));
      return res.status(200).json({ok:true,employee:{id:employee.id,firstName:employee.first_name,lastName:employee.last_name,role:employee.role,isOwner:employee.is_owner}});
    }
    if (action === "logout" && req.method === "POST") {
      const token = readCookie(req, SESSION_COOKIE);
      if (token) await sql`UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=${tokenHash(token)} AND revoked_at IS NULL`;
      res.setHeader("Set-Cookie", cookieHeader("", 0));
      return res.status(200).json({ok:true});
    }
    if (action === "me" && req.method === "GET") {
      const employee = await requireEmployee(req, sql);
      if (!employee) return jsonError(res,401,"Sign-in required");
      return res.status(200).json({ok:true,employee:{id:employee.id,firstName:employee.first_name,lastName:employee.last_name,role:employee.role,isOwner:employee.is_owner}});
    }
    return jsonError(res,400,"Unsupported authentication action");
  } catch (error) {
    console.error("Genesis authentication error:",error?.message||"unknown error");
    return jsonError(res,503,"Authentication service unavailable");
  }
};
