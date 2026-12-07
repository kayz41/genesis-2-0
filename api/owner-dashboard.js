"use strict";
const { getSql, requireEmployee, effectivePermissions, jsonError, DASHBOARD_SESSION_COOKIE } = require("./_lib/security");

const DAY = 86400000;
function parseDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(value + "T00:00:00.000Z");
  return Number.isNaN(d.getTime()) ? null : d;
}
function localParts(date, timezone) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date).map(x => [x.type, x.value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}
function zonedMidnight(year, month, day, timezone) {
  const target = Date.UTC(year, month - 1, day);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date(target)).map(x => [x.type, x.value]));
  const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour), Number(parts.minute), Number(parts.second));
  return new Date(target - (localAsUtc - target));
}
function periodFor(query, timezone) {
  const now = new Date(), local = localParts(now, timezone);
  const today = zonedMidnight(local.year, local.month, local.day, timezone);
  const tomorrow = new Date(today.getTime() + DAY);
  const type = String(query.period || "week");
  if (type === "today") return { type, start: today, end: tomorrow, previousStart: new Date(today.getTime() - DAY), previousEnd: today };
  if (type === "month") {
    const start = zonedMidnight(local.year, local.month, 1, timezone);
    const previousStart = zonedMidnight(local.year, local.month - 1, 1, timezone);
    return { type, start, end: tomorrow, previousStart,
      previousEnd: new Date(previousStart.getTime() + tomorrow.getTime() - start.getTime()) };
  }
  if (type === "custom") {
    const startDate = parseDate(query.start), endDate = parseDate(query.end);
    if (!startDate || !endDate || endDate < startDate) throw new Error("Choose a valid custom date range");
    const startParts = { year: startDate.getUTCFullYear(), month: startDate.getUTCMonth() + 1, day: startDate.getUTCDate() };
    const endParts = { year: endDate.getUTCFullYear(), month: endDate.getUTCMonth() + 1, day: endDate.getUTCDate() };
    const start = zonedMidnight(startParts.year, startParts.month, startParts.day, timezone);
    const end = new Date(zonedMidnight(endParts.year, endParts.month, endParts.day, timezone).getTime() + DAY);
    const length = end.getTime() - start.getTime();
    return { type, start, end, previousStart: new Date(start.getTime() - length), previousEnd: start };
  }
  const start = new Date(today.getTime() - 6 * DAY);
  return { type: "week", start, end: tomorrow, previousStart: new Date(start.getTime() - 7 * DAY), previousEnd: start };
}
const iso = d => d.toISOString();
const num = v => Number(v || 0);
const csvCell = v => '"' + String(v ?? "").replace(/"/g, '""') + '"';

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Vary", "Cookie");
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return jsonError(res, 405, "Method not allowed"); }
  try {
    const sql = getSql();
    const employee = await requireEmployee(req, sql, DASHBOARD_SESSION_COOKIE);
    if (!employee) return jsonError(res, 401, "Sign-in required");
    const permissions = effectivePermissions(employee);
    if (!(employee.is_owner || employee.role === "admin" || (employee.role === "manager" && permissions.reports === true)))
      return jsonError(res, 403, "Owner dashboard access required");

    const [storeRows, settingsRows] = await Promise.all([
      sql`SELECT salon_name, timezone, currency FROM salon_settings WHERE singleton = true LIMIT 1`,
      sql`SELECT settings FROM system_settings WHERE singleton = true LIMIT 1`
    ]);
    const store = storeRows[0] || {};
    const system = settingsRows[0]?.settings || {};
    const currency = String(store.currency || "UGX");
    const timezone = String(store.timezone || "Africa/Kampala");
    const p = periodFor(req.query || {}, timezone);
    const from = iso(p.start), to = iso(p.end), prevFrom = iso(p.previousStart), prevTo = iso(p.previousEnd);

    const [summaryRows, previousRows, salesRows, services, staff, payments, sessionRows, lastOrderRows,
      voidRows, activity, alerts, recentOrders, allOrderRows, stylistRows, openOrderRows] = await Promise.all([
      sql`SELECT COALESCE(sum(o.total_ugx),0)::bigint AS gross_sales,
          count(*)::int AS order_count,
          CASE WHEN count(*)=0 THEN 0 ELSE round(sum(o.total_ugx)::numeric/count(*)) END::bigint AS average_order_value
        FROM orders o WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz`,
      sql`SELECT COALESCE(sum(o.total_ugx),0)::bigint AS gross_sales, count(*)::int AS order_count
        FROM orders o WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND o.occurred_at >= ${prevFrom}::timestamptz AND o.occurred_at < ${prevTo}::timestamptz`,
      sql`SELECT date_trunc(CASE WHEN ${p.type} = 'today' THEN 'hour' ELSE 'day' END, o.occurred_at AT TIME ZONE ${timezone})::text AS day,
          COALESCE(sum(o.total_ugx),0)::bigint AS revenue,
          count(*)::int AS orders
        FROM orders o WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz
        GROUP BY 1 ORDER BY 1`,
      sql`SELECT i.service_name_snapshot AS name, COALESCE(sum(i.line_total_ugx),0)::bigint AS sales,
          count(DISTINCT o.id)::int AS orders
        FROM order_items i JOIN orders o ON o.id=i.order_id
        WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz
          AND i.is_voided=false GROUP BY i.service_name_snapshot ORDER BY sales DESC`,
      sql`SELECT COALESCE(i.stylist_name_snapshot, 'Unassigned') AS name,
          COALESCE(sum(i.line_total_ugx),0)::bigint AS sales,
          count(DISTINCT o.id)::int AS orders, COALESCE(sum(i.quantity),0)::int AS services
        FROM order_items i JOIN orders o ON o.id=i.order_id
        WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz
          AND i.is_voided=false GROUP BY i.stylist_id, i.stylist_name_snapshot ORDER BY sales DESC`,
      sql`SELECT p.method, COALESCE(sum(p.amount_ugx),0)::bigint AS amount
        FROM payments p JOIN orders o ON o.id=p.order_id
        WHERE o.status='settled' AND o.amount_paid_ugx >= o.total_ugx
          AND p.created_at >= ${from}::timestamptz AND p.created_at < ${to}::timestamptz
        GROUP BY p.method ORDER BY amount DESC`,
      sql`SELECT id, employee_name_snapshot AS name, started_at, status
        FROM cashier_sessions WHERE status='open' ORDER BY started_at DESC LIMIT 1`,
      sql`SELECT occurred_at FROM orders ORDER BY occurred_at DESC LIMIT 1`,
      sql`SELECT count(*)::int AS total FROM orders
        WHERE status='void' AND occurred_at >= date_trunc('day', now() AT TIME ZONE ${timezone}) AT TIME ZONE ${timezone}`,
      sql`SELECT id, actor_name_snapshot AS actor, action, entity_type, entity_id, details, created_at
        FROM audit_events WHERE created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz
        ORDER BY created_at DESC LIMIT 100`,
      sql`SELECT id, actor_name_snapshot AS actor, action, entity_type, entity_id, details, created_at
        FROM audit_events WHERE created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz
          AND (action ILIKE '%VOID%' OR action ILIKE '%REFUND%' OR action ILIKE '%DISCOUNT%'
            OR action ILIKE '%CASH_DRAWER%' OR action ILIKE '%DRAWER%')
        ORDER BY created_at DESC LIMIT 30`,
      sql`SELECT o.order_number, o.occurred_at, o.cashier_name_snapshot, o.payment_summary,
          o.total_ugx, o.amount_paid_ugx, o.status,
          COALESCE(string_agg(DISTINCT i.service_name_snapshot, ', '), '') AS services,
          COALESCE(string_agg(DISTINCT i.stylist_name_snapshot, ', '), 'Unassigned') AS staff
        FROM orders o LEFT JOIN order_items i ON i.order_id=o.id
        WHERE o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz
        GROUP BY o.id ORDER BY o.occurred_at DESC LIMIT 100`,
      sql`SELECT count(*)::int AS total FROM orders WHERE occurred_at >= ${from}::timestamptz AND occurred_at < ${to}::timestamptz`,
      sql`SELECT display_name AS name FROM stylists WHERE active = true ORDER BY display_name`,
      sql`SELECT count(*)::int AS count, COALESCE(sum(total_ugx),0)::bigint AS value
        FROM orders WHERE status='pending'`
    ]);

    const summary = summaryRows[0] || { gross_sales: 0, order_count: 0, average_order_value: 0 };
    const previous = previousRows[0] || { gross_sales: 0, order_count: 0 };
    const currentTotal = num(summary.gross_sales), previousTotal = num(previous.gross_sales);
    const pct = previousTotal > 0 ? ((currentTotal - previousTotal) / previousTotal) * 100 : null;
    const lastOrder = lastOrderRows[0]?.occurred_at || null;
    const voidToday = num(voidRows[0]?.total);
    const ops = {
      database: "connected",
      lastOrderAt: lastOrder,
      cashierSession: sessionRows[0] || null,
      printer: system.printerMode === "browser" ? "Browser printing configured" : "Not configured",
      lastBackup: "Not recorded",
      failedOrVoidedToday: voidToday,
      openTickets: num(openOrderRows[0]?.count),
      openTicketValue: num(openOrderRows[0]?.value)
    };
    const result = {
      ok: true, generatedAt: new Date().toISOString(), period: { type: p.type, start: from, end: to },
      timezone, currency,
      summary: { grossSales: currentTotal, orderCount: num(summary.order_count), ordersRecorded: num(allOrderRows[0]?.total),
        averageOrderValue: num(summary.average_order_value), previousGrossSales: previousTotal,
        previousOrderCount: num(previous.order_count), changePercent: pct,
        cashierSession: sessionRows[0] || null },
      sales: salesRows, services, staff, stylists: stylistRows, payments, activity, alerts, recentOrders, operations: ops,
      exportOrders: null
    };
    if (req.query.export === "csv") {
      const rows = await sql`SELECT o.order_number, o.occurred_at, o.cashier_name_snapshot, o.payment_summary,
          o.total_ugx, o.amount_paid_ugx, o.status
        FROM orders o WHERE o.occurred_at >= ${from}::timestamptz AND o.occurred_at < ${to}::timestamptz
        ORDER BY o.occurred_at DESC`;
      const lines = [["Order number","Timestamp","Cashier","Payment","Total ("+currency+")","Paid ("+currency+")","Status"].map(csvCell).join(","),
        ...rows.map(r => [r.order_number,r.occurred_at,r.cashier_name_snapshot,r.payment_summary,r.total_ugx,r.amount_paid_ugx,r.status].map(csvCell).join(","))];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="genesis-owner-report.csv"');
      return res.status(200).send(lines.join("\r\n"));
    }
    return res.status(200).json(result);
  } catch (error) {
    if (error.message === "Choose a valid custom date range") return jsonError(res, 400, error.message);
    console.error("Genesis owner dashboard API error:", error?.message || "unknown error");
    return jsonError(res, 503, "Owner dashboard data unavailable");
  }
};
