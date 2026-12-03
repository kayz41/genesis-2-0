const { getSql, requirePermission, jsonError } = require("./_lib/security");

const MODULES = new Set([
  "store", "station", "printing", "customer-display", "payments", "service-queue",
  "addons", "chairs", "discounts", "taxes", "currency", "surcharges", "stock",
  "labels", "notes"
]);

function validPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  let encoded;
  try { encoded = JSON.stringify(value); } catch { return false; }
  if (!encoded || Buffer.byteLength(encoded, "utf8") > 50000) return false;
  const forbidden = /(^|\\.)__(proto|defineGetter|defineSetter)__($|\\.)/i;
  const walk = (v, depth = 0) => {
    if (depth > 8) return false;
    if (Array.isArray(v)) return v.length <= 500 && v.every(x => walk(x, depth + 1));
    if (v && typeof v === "object") {
      return Object.entries(v).every(([k, x]) =>
        !forbidden.test(k) && k.length <= 100 &&
        (x === null || ["string", "number", "boolean"].includes(typeof x) || walk(x, depth + 1)) &&
        (typeof x !== "string" || x.length <= 4000) &&
        (typeof x !== "number" || Number.isFinite(x)));
    }
    return v === null || ["string", "number", "boolean"].includes(typeof v);
  };
  return walk(value);
}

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
    const access = await requirePermission(req, sql, "settings");
    if (!access.employee) return jsonError(res, 401, "Sign-in required");
    if (!access.allowed) return jsonError(res, 403, "Owner or Manager access required");
    if (req.method === "GET") {
      const module = String(req.query?.module || "");
      if (!MODULES.has(module)) return jsonError(res, 400, "Unknown Back Office module");
      const rows = await sql`SELECT module_key, payload, updated_at
        FROM backoffice_settings WHERE module_key = ${module} LIMIT 1`;
      return res.status(200).json({ ok: true, module, payload: rows[0]?.payload || {}, updatedAt: rows[0]?.updated_at || null });
    }
    const { module, payload } = req.body || {};
    if (!MODULES.has(module)) return jsonError(res, 400, "Unknown Back Office module");
    if (!validPayload(payload)) return jsonError(res, 400, "Invalid settings payload");
    const actorName = [access.employee.first_name, access.employee.last_name].filter(Boolean).join(" ");
    const result = await sql.transaction([
      sql`INSERT INTO backoffice_settings (module_key, payload, updated_by, updated_at)
        VALUES (${module}, ${JSON.stringify(payload)}::jsonb, ${access.employee.id}, now())
        ON CONFLICT (module_key) DO UPDATE SET payload = EXCLUDED.payload,
          updated_by = EXCLUDED.updated_by, updated_at = now()
        RETURNING module_key, payload, updated_at`,
      sql`INSERT INTO audit_events
        (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
        VALUES (${access.employee.id}, ${actorName}, 'BACKOFFICE_SETTINGS_SAVED',
          'backoffice_settings', ${module}, jsonb_build_object('module', ${module}))`
    ]);
    const row = result[0][0];
    return res.status(200).json({ ok: true, module: row.module_key, payload: row.payload, updatedAt: row.updated_at });
  } catch (error) {
    console.error("Genesis Back Office API error:", error?.message || "unknown error");
    return jsonError(res, 503, "Back Office settings service unavailable");
  }
};
