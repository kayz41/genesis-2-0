const { getSql, requireEmployee, effectivePermissions, ACCESS_AREAS, jsonError } = require("./_lib/security");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return jsonError(res, 405, "Method not allowed");
  }
  try {
    const sql = getSql();
    const employee = await requireEmployee(req, sql);
    if (!employee) return jsonError(res, 401, "Sign-in required");
    const permissions = effectivePermissions(employee);
    return res.status(200).json({
      ok: true,
      employee: {
        id: employee.id,
        firstName: employee.first_name,
        lastName: employee.last_name,
        role: employee.role,
        isOwner: employee.is_owner
      },
      permissions,
      areas: ACCESS_AREAS
    });
  } catch (error) {
    console.error("Genesis access API error:", error?.message || "unknown error");
    return jsonError(res, 503, "Access service unavailable");
  }
};
