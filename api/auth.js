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
    await sql`ALTER TABLE employees ADD COLUMN IF NOT EXISTS pin_is_default boolean NOT NULL DEFAULT true`;
    await sql`UPDATE employees SET pin_is_default = false WHERE is_owner = false AND pin_is_default = true`;
    const action = req.method === "GET" ? "me" : req.body?.action;
    if (action === "login" && req.method === "POST") {
      const { pin } = req.body || {};
      if (typeof pin !== "string" || !/^[0-9]{1,4}$/.test(pin)) return jsonError(res, 400, "Enter your PIN");
      let rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash, pin_is_default FROM employees WHERE pin_fingerprint = ${pinFingerprint(pin)} LIMIT 1`;
      let employee = rows[0];

      // Recover an existing owner's PIN by its password hash if the fingerprint
      // secret changed between deployments. The hash remains the source of truth.
      if (!employee) {
        const owners = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash, pin_is_default
          FROM employees WHERE is_owner = true ORDER BY created_at LIMIT 1`;
        const owner = owners[0];
        if (owner && owner.pin_is_default && pin === "1") {
          const hash = owner.pin_hash && await verifyPin("1", owner.pin_hash) ? owner.pin_hash : await hashPin("1");
          await sql`UPDATE employees SET pin_hash = ${hash}, pin_fingerprint = ${pinFingerprint("1")}, active = true, updated_at = now()
            WHERE id = ${owner.id} AND pin_is_default = true`;
          rows = await sql`SELECT id, first_name, last_name, role, is_owner, active, pin_hash, pin_is_default FROM employees WHERE id = ${owner.id} LIMIT 1`;
          employee = rows[0];
        } else if (owner?.pin_hash && await verifyPin(pin, owner.pin_hash)) {
          await sql`UPDATE employees SET pin_fingerprint = ${pinFingerprint(pin)}, updated_at = now() WHERE id = ${owner.id}`;
          employee = owner;
        } else if (!owner && pin === "1") {
          // First-use bootstrap is independent of other staff rows: a salon may
          // have staff records but still need its initial owner account.
          const hash = await hashPin("1");
          const created = await sql`INSERT INTO employees
            (first_name,last_name,email,role,is_owner,pin_hash,pin_fingerprint,pin_is_default,active,permissions)
            VALUES ('Salon','Administrator',NULL,'admin',true,${hash},${pinFingerprint("1")},true,true,'{"*":true}'::jsonb)
            ON CONFLICT DO NOTHING
            RETURNING id,first_name,last_name,role,is_owner,active,pin_hash`;
          employee = created[0];
          if (!employee) {
            // A name collision may be an earlier unconfigured owner record.
            const existing = await sql`SELECT id,first_name,last_name,role,is_owner,active,pin_hash,pin_is_default
              FROM employees WHERE lower(trim(first_name))='salon' AND lower(trim(last_name))='administrator' LIMIT 1`;
            if (existing[0] && !existing[0].pin_hash) {
              await sql`UPDATE employees SET role='admin',is_owner=true,pin_hash=${hash},
                pin_fingerprint=${pinFingerprint("1")},pin_is_default=true,active=true,permissions='{"*":true}'::jsonb,updated_at=now()
                WHERE id=${existing[0].id} AND pin_hash IS NULL`;
              const refreshed = await sql`SELECT id,first_name,last_name,role,is_owner,active,pin_hash,pin_is_default
                FROM employees WHERE id=${existing[0].id} LIMIT 1`;
              employee = refreshed[0];
            }
          }
          if (employee) await sql`INSERT INTO audit_events(actor_name_snapshot,action,entity_type,details)
            VALUES ('Salon Administrator','DEFAULT_ADMIN_CREATED','employee','{"firstUse":true,"defaultPin":"1"}'::jsonb)`;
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
