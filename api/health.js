const { getSql } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let sql;
  try { sql = getSql(); } catch {
    return res.status(503).json({ ok: false, error: "Database configuration unavailable" });
  }

  try {
    const rows = await sql`SELECT
      1 AS database_ok,
      current_database() AS database_name,
      current_setting('neon.branch_id', true) AS database_branch_id,
      current_setting('neon.project_id', true) AS database_project_id
    `;

    if (!rows || rows[0]?.database_ok !== 1) {
      return res.status(503).json({ ok: false, error: "Database check failed" });
    }

    return res.status(200).json({
      ok: true,
      database: "connected",
      environment: process.env.VERCEL_ENV || "unknown",
      gitBranch: process.env.VERCEL_GIT_COMMIT_REF || "unknown",
      databaseName: rows[0].database_name,
      databaseBranchId: rows[0].database_branch_id || "unavailable",
      databaseProjectId: rows[0].database_project_id || "unavailable"
    });
  } catch (error) {
    // Log diagnostic detail only on the server. Never return connection data to callers.
    console.error("Genesis database health check failed:", {
      message: error?.message || "unknown error",
      code: error?.code || null
    });
    return res.status(503).json({ ok: false, error: "Database connection unavailable" });
  }
};
