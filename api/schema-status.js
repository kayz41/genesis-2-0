const { getSql } = require("./_lib/security");

const REQUIRED_TABLES = [
  "employees",
  "stylists",
  "service_categories",
  "services",
  "salon_settings",
  "system_settings",
  "cashier_sessions",
  "orders",
  "order_items",
  "payments",
  "audit_events",
  "auth_sessions",
  "owner_setup_challenges",
];

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let sql;
  try { sql = getSql(); } catch {
    return res.status(503).json({
      ok: false,
      database: "not_configured",
      schema: "unknown",
    });
  }

  try {
    const rows = await sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
    `;
    const present = new Set(rows.map((row) => row.table_name));
    const missing = REQUIRED_TABLES.filter((name) => !present.has(name));
    const ownerKeyColumn = await sql`SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'employees' AND column_name = 'owner_key_hash' LIMIT 1`;
    if (!ownerKeyColumn.length) missing.push("employees.owner_key_hash");

    return res.status(missing.length ? 503 : 200).json({
      ok: missing.length === 0,
      database: "connected",
      schema: missing.length === 0 ? "ready" : "not_applied_or_incomplete",
      requiredTables: REQUIRED_TABLES.length,
      presentTables: REQUIRED_TABLES.length - missing.length,
      missingTables: missing,
    });
  } catch {
    return res.status(503).json({
      ok: false,
      database: "unavailable",
      schema: "unknown",
    });
  }
}
