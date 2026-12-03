const { getSql, requireEmployee, jsonError } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const actor = await requireEmployee(req, sql);
    if (!actor) return jsonError(res, 401, "Sign-in required");
    if (!actor.is_owner && actor.role !== "admin") return jsonError(res, 403, "Administrator access required");
    const has = (key) => Boolean(process.env[key] && process.env[key].trim());
    const mtnRequired = ["MTN_MOMO_SUBSCRIPTION_KEY", "MTN_MOMO_USER_ID", "MTN_MOMO_CREDENTIAL_TOKEN"];
    const airtelRequired = ["AIRTEL_MONEY_CLIENT_ID", "AIRTEL_MONEY_CLIENT_SECRET"];
    const mtnMissing = mtnRequired.filter((key) => !has(key));
    const airtelMissing = airtelRequired.filter((key) => !has(key));
    return res.status(200).json({
      ok: true,
      payments: {
        cash: { status: "available", mode: "manual" },
        mtn: { status: mtnMissing.length ? "not_configured" : "credentials_present_not_tested", missing: mtnMissing },
        airtel: { status: airtelMissing.length ? "not_configured" : "credentials_present_not_tested", missing: airtelMissing },
        card: { status: "not_configured" }
      },
      note: "Credentials present does not mean a provider payment has been verified. Provider sandbox and callback tests are required before enabling live collections."
    });
  } catch (error) {
    console.error("Genesis payment status error:", error?.message || "unknown error");
    return jsonError(res, 503, "Payment status unavailable");
  }
};
