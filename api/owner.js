const { getSql, hashPin, validPin, requireEmployee, ACCESS_AREAS, jsonError } = require("./_lib/security");

const isAdmin = employee => !!employee && (employee.is_owner === true || employee.role === "admin");
const cleanName = value => typeof value === "string" ? value.trim().slice(0, 80) : "";

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const actor = await requireEmployee(req, sql);
    if (!actor) return jsonError(res, 401, "Sign-in required");
    if (!isAdmin(actor)) return jsonError(res, 403, "Administrator access required");
    const actorName = actor.first_name + " " + actor.last_name;

    if (req.method === "GET") {
      const employees = await sql`SELECT id, first_name, last_name, role, active, is_owner,
        (pin_hash IS NOT NULL) AS has_pin, permissions, created_at
        FROM employees ORDER BY is_owner DESC, created_at, first_name, last_name`;
      return res.status(200).json({ ok: true, employees, areas: ACCESS_AREAS });
    }

    const body = req.body || {};
    if (body.action === "set-my-pin") {
      if (!validPin(body.pin)) return jsonError(res, 400, "PIN must contain 1 to 4 digits");
      const hash = await hashPin(body.pin);
      await sql.transaction([
        sql`UPDATE employees SET pin_hash = ${hash}, updated_at = now()
          WHERE id = ${actor.id} AND active = true`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
          VALUES (${actor.id}, ${actorName}, 'ADMIN_PIN_CHANGED', 'employee', ${actor.id})`
      ]);
      return res.status(200).json({ ok: true });
    }

    if (body.action === "create-employee") {
      const firstName = cleanName(body.firstName), lastName = cleanName(body.lastName);
      const { role, pin } = body;
      const permissions = body.permissions === undefined ? {} : body.permissions;
      if (!firstName || !lastName || !["cashier", "admin"].includes(role) || !validPin(pin))
        return jsonError(res, 400, "Provide first name, last name, role and a PIN of 1 to 4 digits");
      if (!permissions || typeof permissions !== "object" || Array.isArray(permissions) ||
          Object.keys(permissions).some(key => !ACCESS_AREAS.includes(key)) ||
          Object.values(permissions).some(value => typeof value !== "boolean"))
        return jsonError(res, 400, "Select valid Back Office permissions");
      const hash = await hashPin(pin);
      const result = await sql.transaction([
        sql`INSERT INTO employees (first_name, last_name, role, pin_hash, active, permissions)
          VALUES (${firstName}, ${lastName}, ${role}, ${hash}, true, ${JSON.stringify(permissions)}::jsonb)
          RETURNING id, first_name, last_name, role, active, is_owner, permissions`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, details)
          VALUES (${actor.id}, ${actorName}, 'EMPLOYEE_CREATED_AND_PIN_ASSIGNED', 'employee',
            jsonb_build_object('firstName', ${firstName}::text, 'lastName', ${lastName}::text, 'role', ${role}::text))`
      ]);
      return res.status(201).json({ ok: true, employee: result[0][0] });
    }

    if (body.action === "set-pin" || body.action === "revoke-pin") {
      const { employeeId } = body;
      if (!employeeId || employeeId === actor.id) return jsonError(res, 400, "Use Change My PIN to manage your own PIN");
      const target = await sql`SELECT id, is_owner FROM employees WHERE id = ${employeeId} LIMIT 1`;
      if (!target.length) return jsonError(res, 404, "Employee not found");
      if (target[0].is_owner && !actor.is_owner) return jsonError(res, 403, "Only the primary owner can manage the owner account");
      if (body.action === "set-pin") {
        if (!validPin(body.pin)) return jsonError(res, 400, "PIN must contain 1 to 4 digits");
        const hash = await hashPin(body.pin);
        await sql.transaction([
          sql`UPDATE employees SET pin_hash = ${hash}, updated_at = now() WHERE id = ${employeeId}`,
          sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
            VALUES (${actor.id}, ${actorName}, 'STAFF_PIN_ASSIGNED_OR_RESET', 'employee', ${employeeId})`
        ]);
      } else {
        if (target[0].is_owner) return jsonError(res, 403, "The primary owner PIN cannot be revoked here");
        await sql.transaction([
          sql`UPDATE employees SET pin_hash = NULL, pin_fingerprint = NULL, updated_at = now() WHERE id = ${employeeId}`,
          sql`UPDATE auth_sessions SET revoked_at = now() WHERE employee_id = ${employeeId} AND revoked_at IS NULL`,
          sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
            VALUES (${actor.id}, ${actorName}, 'STAFF_PIN_REVOKED', 'employee', ${employeeId})`
        ]);
      }
      return res.status(200).json({ ok: true });
    }

    if (body.action === "update-employee") {
      const { employeeId, role, active, permissions } = body;
      if (!employeeId) return jsonError(res, 400, "Employee is required");
      if (employeeId === actor.id) return jsonError(res, 400, "Use Change My PIN for your own account; your own role and permissions cannot be changed here");
      if (role !== undefined && !["cashier", "admin"].includes(role)) return jsonError(res, 400, "Invalid role");
      if (active !== undefined && typeof active !== "boolean") return jsonError(res, 400, "Invalid active state");
      if (permissions !== undefined && (!permissions || typeof permissions !== "object" || Array.isArray(permissions) ||
          Object.keys(permissions).some(key => !ACCESS_AREAS.includes(key)) ||
          Object.values(permissions).some(value => typeof value !== "boolean")))
        return jsonError(res, 400, "Permissions must use supported Back Office areas");
      const target = await sql`SELECT id, is_owner FROM employees WHERE id = ${employeeId} LIMIT 1`;
      if (!target.length) return jsonError(res, 404, "Employee not found");
      if (target[0].is_owner && !actor.is_owner) return jsonError(res, 403, "Only the primary owner can edit the owner account");
      const result = await sql.transaction([
        sql`UPDATE employees SET role = COALESCE(${role ?? null}, role),
          active = COALESCE(${active ?? null}, active),
          permissions = COALESCE(${permissions === undefined ? null : JSON.stringify(permissions)}::jsonb, permissions),
          updated_at = now() WHERE id = ${employeeId}
          RETURNING id, first_name, last_name, role, active, is_owner, permissions`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          VALUES (${actor.id}, ${actorName}, 'EMPLOYEE_ACCESS_UPDATED', 'employee', ${employeeId},
            jsonb_build_object('role', ${role ?? null}::text, 'active', ${active ?? null}::boolean))`
      ]);
      if (active === false) await sql`UPDATE auth_sessions SET revoked_at = now() WHERE employee_id = ${employeeId} AND revoked_at IS NULL`;
      return res.status(200).json({ ok: true, employee: result[0][0] });
    }
    return jsonError(res, 400, "Unsupported staff administration action");
  } catch (error) {
    console.error("Genesis staff administration error:", {
      message: error?.message || "unknown error",
      code: error?.code || null,
      constraint: error?.constraint || null,
      detail: error?.detail || null,
      requestMethod: req.method
    });
    if (error?.code === "23505" && error?.constraint === "employees_full_name_ci_unique")
      return jsonError(res, 409, "An employee with this name already exists");
    if (error?.code === "23505")
      return jsonError(res, 409, "This employee conflicts with an existing record");
    return jsonError(res, 503, "Staff could not be saved. The server recorded the technical error; please retry after the issue is resolved.");
  }
};
