const { neon } = require("@neondatabase/serverless");
const { getDatabaseUrl } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    return res.status(503).json({ ok: false, error: "Database configuration unavailable" });
  }

  try {
    const sql = neon(connectionString);
    const rows = await sql`SELECT 1 AS database_ok`;

    if (!rows || rows[0]?.database_ok !== 1) {
      return res.status(503).json({ ok: false, error: "Database check failed" });
    }

    return res.status(200).json({ ok: true, database: "connected" });
  } catch (error) {
    // Log diagnostic detail only on the server. Never return connection data to callers.
    console.error("Genesis database health check failed:", error?.message || "unknown error");
    return res.status(503).json({ ok: false, error: "Database connection unavailable" });
  }
};
