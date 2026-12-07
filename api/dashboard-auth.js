const { getSql, pinFingerprint, verifyPin, cookieHeader, createSession, readCookie, tokenHash, jsonError, requireEmployee, effectivePermissions, DASHBOARD_SESSION_COOKIE } = require("./_lib/security");
const TTL = 20 * 60 * 1000;
function allowed(e) { const p = effectivePermissions(e); return !!(e.is_owner || e.role === "admin" || (e.role === "manager" && p.reports === true)); }
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) { res.setHeader("Allow", "GET, POST"); return jsonError(res,405,"Method not allowed"); }
  try {
    const sql = getSql(), action = req.method === "GET" ? "me" : req.body?.action;
    if (action === "login" && req.method === "POST") {
      const pin = req.body?.pin;
      if (typeof pin !== "string" || !/^[0-9]{1,4}$/.test(pin)) return jsonError(res,400,"Enter your PIN");
      const rows = await sql`SELECT id,first_name,last_name,role,is_owner,active,pin_hash FROM employees WHERE pin_fingerprint=${pinFingerprint(pin)} LIMIT 1`;
      let employee = rows[0];
      if (!employee) {
        const owners = await sql`SELECT id,first_name,last_name,role,is_owner,active,pin_hash FROM employees WHERE is_owner=true ORDER BY created_at LIMIT 1`;
        const owner = owners[0];
        if (owner?.pin_hash && await verifyPin(pin,owner.pin_hash)) { employee = owner; await sql`UPDATE employees SET pin_fingerprint=${pinFingerprint(pin)},updated_at=now() WHERE id=${owner.id}`; }
      }
      if (!employee || !employee.active || !employee.pin_hash || !(await verifyPin(pin,employee.pin_hash))) return jsonError(res,401,"PIN not recognized");
      if (!allowed(employee)) return jsonError(res,403,"This account does not have Owner Dashboard access");
      const token = await createSession(sql,employee.id,TTL);
      res.setHeader("Set-Cookie",cookieHeader(token,1200,DASHBOARD_SESSION_COOKIE));
      const actionName = "OWNER_DASHBOARD_LOGIN";
      await sql`INSERT INTO audit_events(actor_employee_id,actor_name_snapshot,action,entity_type,entity_id) VALUES (${employee.id},${employee.first_name+" "+employee.last_name},${actionName},'employee',${employee.id})`;
      return res.status(200).json({ok:true,employee:{id:employee.id,firstName:employee.first_name,lastName:employee.last_name,role:employee.role,isOwner:employee.is_owner}});
    }
    const token = readCookie(req,DASHBOARD_SESSION_COOKIE);
    if (action === "logout" && req.method === "POST") {
      if (token) await sql`UPDATE auth_sessions SET revoked_at=now() WHERE token_hash=${tokenHash(token)} AND revoked_at IS NULL`;
      res.setHeader("Set-Cookie",cookieHeader("",0,DASHBOARD_SESSION_COOKIE)); return res.status(200).json({ok:true});
    }
    const employee = await requireEmployee(req,sql,DASHBOARD_SESSION_COOKIE);
    if (!employee || !allowed(employee)) { res.setHeader("Set-Cookie",cookieHeader("",0,DASHBOARD_SESSION_COOKIE)); return jsonError(res,401,"Dashboard session expired. Enter your PIN again."); }
    if (action === "activity" && req.method === "POST") await sql`UPDATE auth_sessions SET expires_at=${new Date(Date.now()+TTL).toISOString()} WHERE token_hash=${tokenHash(token)} AND revoked_at IS NULL`;
    return res.status(200).json({ok:true,employee:{id:employee.id,firstName:employee.first_name,lastName:employee.last_name,role:employee.role,isOwner:employee.is_owner}});
  } catch (error) { console.error("Genesis dashboard authentication error:",error?.message||"unknown error"); return jsonError(res,503,"Dashboard authentication service unavailable"); }
}