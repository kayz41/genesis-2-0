const { getSql, hashPin, pinFingerprint, validPin, requireEmployee, jsonError } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!["GET", "POST"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const actor = await requireEmployee(req, sql);
    if (!actor) return jsonError(res, 401, "Sign-in required");
    if (!actor.is_owner && actor.role !== "admin") return jsonError(res, 403, "Administrator access required");
    const actorName = actor.first_name + " " + actor.last_name;

    if (req.method === "GET") {
      const employees = await sql`SELECT id, first_name, last_name, role, active, is_owner,
        (pin_hash IS NOT NULL) AS has_pin, permissions, created_at
        FROM employees ORDER BY created_at, first_name, last_name`;
      return res.status(200).json({ ok: true, employees });
    }

    if (!actor.is_owner) return jsonError(res, 403, "Only the owner can create staff accounts, assign or revoke PINs, or change roles and permissions");
    const body = req.body || {};
    if (body.action === "create-employee") {
      const { firstName, lastName, role, pin } = body;
      const permissions = body.permissions === undefined ? {} : body.permissions;
      if (!firstName?.trim() || !lastName?.trim() || !["cashier", "admin"].includes(role) || !validPin(pin) ||
          !permissions || typeof permissions !== "object" || Array.isArray(permissions)) {
        return jsonError(res, 400, "Provide employee name, role, owner-selected PIN and valid permissions");
      }
      const allowedPermissions = ["orders", "cashier", "reports", "void"];
      if (Object.keys(permissions).some(key => !allowedPermissions.includes(key)) ||
          Object.values(permissions).some(value => typeof value !== "boolean")) {
        return jsonError(res, 400, "Invalid staff permissions");
      }
      const hash = await hashPin(pin), fingerprint = pinFingerprint(pin), permissionJson = JSON.stringify(permissions);
      const result = await sql.transaction([
        sql`INSERT INTO employees (first_name, last_name, role, pin_hash, pin_fingerprint, active, permissions)
          VALUES (${firstName.trim()}, ${lastName.trim()}, ${role}, ${hash}, ${fingerprint}, true, ${permissionJson}::jsonb)
          RETURNING id, first_name, last_name, role, active, is_owner, permissions`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, details)
          VALUES (${actor.id}, ${actorName}, 'EMPLOYEE_CREATED_AND_PIN_ASSIGNED', 'employee',
            jsonb_build_object('firstName', ${firstName.trim()}, 'lastName', ${lastName.trim()}, 'role', ${role}))`
      ]);
      return res.status(201).json({ ok: true, employee: result[0][0] });
    }

    if (body.action === "set-owner-pin") {
      if (typeof body.pin !== "string" || !/^[0-9]{1,32}$/.test(body.pin)) return jsonError(res, 400, "Enter the new owner PIN selected by the owner (1–32 digits)");
      const hash = await hashPin(body.pin), fingerprint = pinFingerprint(body.pin);
      await sql.transaction([
        sql`UPDATE employees SET pin_hash = ${hash}, pin_fingerprint = ${fingerprint}, updated_at = now()
          WHERE id = ${actor.id} AND is_owner = true`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
          VALUES (${actor.id}, ${actorName}, 'OWNER_PIN_CHANGED', 'employee', ${actor.id})`
      ]);
      return res.status(200).json({ ok: true });
    }

    if (body.action === "set-pin" || body.action === "revoke-pin") {
      const { employeeId } = body;
      if (!employeeId || employeeId === actor.id) return jsonError(res, 400, "The owner's own PIN is managed separately");
      const target = await sql`SELECT id FROM employees WHERE id = ${employeeId} AND is_owner = false`;
      if (!target.length) return jsonError(res, 404, "Employee not found");
      if (body.action === "set-pin") {
        if (!validPin(body.pin)) return jsonError(res, 400, "Enter the PIN selected by the owner (4–12 digits)");
        const hash = await hashPin(body.pin), fingerprint = pinFingerprint(body.pin);
        await sql.transaction([
          sql`UPDATE employees SET pin_hash = ${hash}, pin_fingerprint = ${fingerprint}, updated_at = now()
            WHERE id = ${employeeId} AND is_owner = false`,
          sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
            VALUES (${actor.id}, ${actorName}, 'STAFF_PIN_ASSIGNED_OR_RESET', 'employee', ${employeeId})`
        ]);
        return res.status(200).json({ ok: true });
      }
      await sql.transaction([
        sql`UPDATE employees SET pin_hash = NULL, pin_fingerprint = NULL, updated_at = now()
          WHERE id = ${employeeId} AND is_owner = false`,
        sql`UPDATE auth_sessions SET revoked_at = now()
          WHERE employee_id = ${employeeId} AND revoked_at IS NULL`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
          VALUES (${actor.id}, ${actorName}, 'STAFF_PIN_REVOKED', 'employee', ${employeeId})`
      ]);
      return res.status(200).json({ ok: true });
    }

    if (body.action === "update-employee") {
      const { employeeId, role, active, permissions } = body;
      if (!employeeId || employeeId === actor.id) return jsonError(res, 400, "Owner account cannot be changed from this staff screen");
      if (role !== undefined && !["cashier", "admin"].includes(role)) return jsonError(res, 400, "Invalid role");
      if (active !== undefined && typeof active !== "boolean") return jsonError(res, 400, "Invalid active state");
      if (permissions !== undefined && (!permissions || typeof permissions !== "object" || Array.isArray(permissions) ||
          Object.keys(permissions).some(key => !["orders", "cashier", "reports", "void"].includes(key)) ||
          Object.values(permissions).some(value => typeof value !== "boolean"))) {
        return jsonError(res, 400, "Permissions must contain only supported boolean staff access flags");
      }
      const target = await sql`SELECT id FROM employees WHERE id = ${employeeId} AND is_owner = false`;
      if (!target.length) return jsonError(res, 404, "Employee not found");
      const nextRole = role === undefined ? null : role;
      const nextActive = active === undefined ? null : active;
      const nextPermissions = permissions === undefined ? null : JSON.stringify(permissions);
      const result = await sql.transaction([
        sql`UPDATE employees SET role = COALESCE(${nextRole}, role),
          active = COALESCE(${nextActive}, active),
          permissions = COALESCE(${nextPermissions}::jsonb, permissions),
          updated_at = now()
          WHERE id = ${employeeId} AND is_owner = false
          RETURNING id, first_name, last_name, role, active, is_owner, permissions`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          VALUES (${actor.id}, ${actorName}, 'EMPLOYEE_ACCESS_UPDATED', 'employee', ${employeeId},
            jsonb_build_object('role', ${role ?? null}::text, 'active', ${active ?? null}::boolean))`
      ]);
      if (!result[0].length) return jsonError(res, 404, "Employee not found");
      if (active === false) {
        await sql`UPDATE auth_sessions SET revoked_at = now() WHERE employee_id = ${employeeId} AND revoked_at IS NULL`;
      }
      return res.status(200).json({ ok: true, employee: result[0][0] });
    }
    return jsonError(res, 400, "Unsupported owner action");
  } catch (error) {
    if (error?.code === "23505") return jsonError(res, 409, "That PIN or employee name is already in use");
    console.error("Genesis owner API error:", error?.message || "unknown error");
    return jsonError(res, 503, "Owner service unavailable");
  }
};
