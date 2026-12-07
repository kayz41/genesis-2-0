const crypto = require("node:crypto");
const {
  getSql, requirePermission, requireEmployee, effectivePermissions, jsonError
} = require("./_lib/security");

const PAYMENT_METHODS = ["Cash", "MTN Mobile Money", "Airtel Money", "Card", "Cheque", "Gift Card"];
const money = (n) => Number.isSafeInteger(n) && n >= 0;
const actorName = (e) => [e.first_name, e.last_name].filter(Boolean).join(" ");

async function audit(sql, actor, action, entityType, entityId, details = {}) {
  await sql`INSERT INTO audit_events
    (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
    VALUES (${actor.id}, ${actorName(actor)}, ${action}, ${entityType}, ${entityId || null}, ${JSON.stringify(details)}::jsonb)`;
}
async function gate(req, res, sql, area) {
  const result = await requirePermission(req, sql, area);
  if (!result.employee) { jsonError(res, 401, "Sign-in required"); return null; }
  if (!result.allowed) { jsonError(res, 403, "You do not have access to this area"); return null; }
  return result.employee;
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
    if (req.method === "GET") {
      const action = String(req.query?.action || "bootstrap");
      const area = action === "reports" ? "reports" : action === "audit" ? "audit" :
        action === "cashier-summary" || action === "timecard" ? "cashier" :
        action === "services" ? "services" : action === "stylists" ? "stylists" : "orders";
      let actor;
      if (action === "bootstrap") {
        actor = await requireEmployee(req, sql);
        if (!actor) return jsonError(res, 401, "Sign-in required");
        const permissions = effectivePermissions(actor);
        if (!permissions.orders && !permissions.backoffice)
          return jsonError(res, 403, "You do not have access to this area");
      } else {
        actor = await gate(req, res, sql, area);
        if (!actor) return;
      }
      if (action === "bootstrap" || action === "services") {
        const [services, stylists, settings, session, categories, systemSettings] = await Promise.all([
          sql`SELECT s.id, s.name, s.description, s.price_ugx, s.prompt_for_price, s.prompt_for_quantity,
              s.category_id, c.name AS category_name
            FROM services s LEFT JOIN service_categories c ON c.id = s.category_id
            WHERE s.active = true ORDER BY c.sort_order, c.name, s.name`,
          sql`SELECT id, display_name FROM stylists WHERE active = true ORDER BY display_name`,
          sql`SELECT salon_name, address, city, region, phone_number FROM salon_settings WHERE singleton = true LIMIT 1`,
          sql`SELECT id, employee_id, employee_name_snapshot, started_at
            FROM cashier_sessions WHERE status = 'open' LIMIT 1`,
          sql`SELECT c.id, c.name, c.sort_order,
              (SELECT count(*)::int FROM services s WHERE s.category_id = c.id) AS service_count
            FROM service_categories c WHERE c.active = true ORDER BY c.sort_order, c.name`,
          sql`SELECT settings FROM system_settings WHERE singleton = true LIMIT 1`
        ]);
        return res.status(200).json({ ok: true, services, stylists, settings: settings[0] || null,
          cashierSession: session[0] || null, categories, systemSettings: systemSettings[0]?.settings || null });
      }
      if (action === "timecard") {
        const [mine, team] = await Promise.all([
          sql`SELECT id, employee_id, clock_in_at, clock_out_at FROM time_cards
            WHERE employee_id = ${actor.id} AND clock_out_at IS NULL ORDER BY clock_in_at DESC LIMIT 1`,
          (actor.is_owner || actor.role === "admin")
            ? sql`SELECT e.id, e.first_name, e.last_name, e.role, t.clock_in_at, t.clock_out_at
              FROM employees e LEFT JOIN LATERAL (
                SELECT clock_in_at, clock_out_at FROM time_cards WHERE employee_id = e.id
                ORDER BY clock_in_at DESC LIMIT 1
              ) t ON true WHERE e.active = true ORDER BY e.first_name, e.last_name`
            : Promise.resolve([])
        ]);
        return res.status(200).json({ ok: true, current: mine[0] || null, team });
      }
      if (action === "orders") {
        const limit = Math.min(200, Math.max(1, Number(req.query?.limit) || 50));
        const rows = await sql`SELECT o.id, o.order_number, o.ticket_number, o.status, o.total_ugx,
            o.subtotal_ugx, o.discount_ugx, o.surcharge_ugx, o.no_tax, o.notes, o.chair_room, o.customer_name_snapshot,
            o.amount_paid_ugx, o.balance_ugx, o.payment_summary, o.payment_reference, o.cashier_session_id, o.occurred_at, o.cashier_name_snapshot,
            COALESCE(json_agg(json_build_object('id', i.id, 'service', i.service_name_snapshot,
              'quantity', i.quantity, 'lineTotal', i.line_total_ugx, 'stylist', i.stylist_name_snapshot))
              FILTER (WHERE i.id IS NOT NULL), '[]'::json) AS items
          FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
          WHERE (${actor.is_owner || actor.role === "admin"} OR o.cashier_employee_id = ${actor.id})
          GROUP BY o.id ORDER BY o.occurred_at DESC LIMIT ${limit}`;
        return res.status(200).json({ ok: true, orders: rows });
      }
      if (action === "cashier-summary") {
        const sessionId = req.query?.sessionId;
        if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
          return jsonError(res, 400, "A valid cashier session is required");
        }
        const session = await sql`SELECT id, employee_id, employee_name_snapshot, started_at, ended_at, status
          FROM cashier_sessions WHERE id = ${sessionId}
            AND (${actor.is_owner || actor.role === "admin"} OR employee_id = ${actor.id}) LIMIT 1`;
        if (!session.length) return jsonError(res, 404, "Cashier session not found or not accessible");
        const [sessionTotals, sessionMethods, dayTotals, closedSessions] = await Promise.all([
          sql`SELECT count(*) FILTER (WHERE status NOT IN ('void','combined'))::int AS order_count,
              count(*) FILTER (WHERE status = 'settled')::int AS paid_order_count,
              count(*) FILTER (WHERE status = 'pending')::int AS pending_order_count,
              COALESCE(sum(total_ugx) FILTER (WHERE status = 'settled'),0)::bigint AS sales_ugx
            FROM orders WHERE cashier_session_id = ${sessionId}`,
          sql`SELECT p.method, COALESCE(sum(p.amount_ugx),0)::bigint AS amount_ugx
            FROM payments p JOIN orders o ON o.id = p.order_id
            WHERE o.cashier_session_id = ${sessionId} AND o.status NOT IN ('void','combined')
            GROUP BY p.method ORDER BY p.method`,
          sql`SELECT count(*) FILTER (WHERE status NOT IN ('void','combined'))::int AS order_count,
              count(*) FILTER (WHERE status = 'settled')::int AS paid_order_count,
              count(*) FILTER (WHERE status = 'pending')::int AS pending_order_count,
              COALESCE(sum(total_ugx) FILTER (WHERE status = 'settled'),0)::bigint AS sales_ugx
            FROM orders WHERE occurred_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Kampala') AT TIME ZONE 'Africa/Kampala')
              AND (${actor.is_owner || actor.role === "admin"} OR cashier_employee_id = ${actor.id})`,
          sql`SELECT count(*)::int AS count FROM cashier_sessions
            WHERE status = 'closed' AND ended_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Kampala') AT TIME ZONE 'Africa/Kampala')
              AND (${actor.is_owner || actor.role === "admin"} OR employee_id = ${actor.id})`
        ]);
        return res.status(200).json({ ok: true, session: session[0], totals: sessionTotals[0],
          paymentMethods: sessionMethods, businessDay: dayTotals[0], closedSessions: closedSessions[0].count });
      }
      if (action === "reports") {
        const rows = await sql`SELECT
            count(*) FILTER (WHERE status NOT IN ('void', 'combined'))::int AS order_count,
            count(*) FILTER (WHERE status = 'settled')::int AS paid_order_count,
            count(*) FILTER (WHERE status = 'pending')::int AS pending_order_count,
            COALESCE(sum(total_ugx) FILTER (WHERE status NOT IN ('void', 'combined')), 0)::bigint AS sales_ugx,
            COALESCE(sum(amount_paid_ugx) FILTER (WHERE status NOT IN ('void', 'combined')), 0)::bigint AS collected_ugx,
            COALESCE(sum(balance_ugx) FILTER (WHERE status NOT IN ('void', 'combined')), 0)::bigint AS outstanding_ugx
          FROM orders WHERE occurred_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Kampala') AT TIME ZONE 'Africa/Kampala')
            AND (${actor.is_owner || actor.role === "admin"} OR cashier_employee_id = ${actor.id})`;
        const methods = await sql`SELECT p.method, COALESCE(sum(p.amount_ugx),0)::bigint AS amount_ugx
          FROM payments p JOIN orders o ON o.id = p.order_id
          WHERE p.created_at >= (date_trunc('day', now() AT TIME ZONE 'Africa/Kampala') AT TIME ZONE 'Africa/Kampala') AND o.status NOT IN ('void', 'combined')
            AND (${actor.is_owner || actor.role === "admin"} OR o.cashier_employee_id = ${actor.id})
          GROUP BY p.method ORDER BY p.method`;
        return res.status(200).json({ ok: true, today: rows[0], paymentMethods: methods });
      }
      if (action === "audit") {
        const rows = await sql`SELECT id, actor_name_snapshot, action, entity_type, entity_id, details, created_at
          FROM audit_events ORDER BY created_at DESC LIMIT 200`;
        return res.status(200).json({ ok: true, events: rows });
      }
      return jsonError(res, 400, "Unsupported read action");
    }

    const body = req.body || {};
    const action = body.action;
    const area = action === "manage-service" || action === "manage-category" ? "services" :
      action === "manage-stylist" ? "stylists" :
      action === "update-settings" || action === "update-system-settings" ? "settings" :
      action === "void-order" ? "void" :
      action === "open-cashier" || action === "close-cashier" || action === "timecard-clock-in" || action === "timecard-clock-out" ? "cashier" : "orders";
    const actor = await gate(req, res, sql, area);
    if (!actor) return;

    if (action === "timecard-clock-in") {
      const rows = await sql`INSERT INTO time_cards (employee_id) VALUES (${actor.id})
        ON CONFLICT (employee_id) WHERE clock_out_at IS NULL DO NOTHING
        RETURNING id, employee_id, clock_in_at, clock_out_at`;
      if (!rows.length) return jsonError(res, 409, "You are already clocked in");
      await audit(sql, actor, "TIME_CARD_CLOCKED_IN", "time_card", rows[0].id);
      return res.status(201).json({ ok: true, timeCard: rows[0] });
    }
    if (action === "timecard-clock-out") {
      const rows = await sql`UPDATE time_cards SET clock_out_at = now(), updated_at = now()
        WHERE employee_id = ${actor.id} AND clock_out_at IS NULL
        RETURNING id, employee_id, clock_in_at, clock_out_at`;
      if (!rows.length) return jsonError(res, 409, "You are not currently clocked in");
      await audit(sql, actor, "TIME_CARD_CLOCKED_OUT", "time_card", rows[0].id);
      return res.status(200).json({ ok: true, timeCard: rows[0] });
    }
    if (action === "open-cashier") {
      const existing = await sql`SELECT id, employee_id, employee_name_snapshot, started_at
        FROM cashier_sessions WHERE status = 'open' LIMIT 1`;
      if (existing.length) return jsonError(res, 409, "A cashier session is already open");
      const result = await sql.transaction([
        sql`INSERT INTO cashier_sessions (employee_id, employee_name_snapshot)
          VALUES (${actor.id}, ${actorName(actor)}) RETURNING id, employee_id, employee_name_snapshot, started_at`,
        sql`INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type)
          VALUES (${actor.id}, ${actorName(actor)}, 'CASHIER_SESSION_OPENED', 'cashier_session')`
      ]);
      return res.status(201).json({ ok: true, session: result[0][0] });
    }
    if (action === "close-cashier") {
      const rows = await sql`WITH closed AS (
          UPDATE cashier_sessions SET status = 'closed', ended_at = now()
          WHERE status = 'open' AND (${actor.is_owner || actor.role === "admin"} OR employee_id = ${actor.id})
          RETURNING id, ended_at
        ), logged AS (
          INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id)
          SELECT ${actor.id}, ${actorName(actor)}, 'CASHIER_SESSION_CLOSED', 'cashier_session', id
          FROM closed RETURNING entity_id
        )
        SELECT closed.id, closed.ended_at FROM closed JOIN logged ON logged.entity_id = closed.id::text`;
      if (!rows.length) return jsonError(res, 409, "There is no cashier session you are authorized to close");
      return res.status(200).json({ ok: true, session: rows[0] });
    }
    if (action === "create-order") {
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 40) {
        return jsonError(res, 400, "Add between 1 and 40 order items");
      }
      const session = await sql`SELECT id FROM cashier_sessions
        WHERE status = 'open' AND employee_id = ${actor.id} LIMIT 1`;
      if (!session.length) return jsonError(res, 409, "Open a cashier session before creating an order");
      const prepared = [];
      let subtotal = 0;
      for (const item of body.items) {
        if (!item || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) {
          return jsonError(res, 400, "Invalid order item");
        }
        let service = null;
        let price = 0;
        if (typeof item.serviceId === "string" && item.serviceId) {
          const serviceRows = await sql`SELECT s.id, s.name, s.price_ugx, s.prompt_for_price, c.name AS category_name
            FROM services s LEFT JOIN service_categories c ON c.id = s.category_id
            WHERE s.id = ${item.serviceId} AND s.active = true LIMIT 1`;
          service = serviceRows[0];
          if (!service) return jsonError(res, 400, "One selected service is unavailable");
          price = service.prompt_for_price ? item.unitPrice : Number(service.price_ugx);
        } else {
          const manualName = typeof item.manualName === "string" ? item.manualName.trim().slice(0, 100) : "";
          if (!manualName || !money(item.unitPrice) || item.unitPrice < 1)
            return jsonError(res, 400, "Manual items need a name and valid whole-number UGX price");
          service = { id: null, name: manualName, category_name: "Manual item" };
          price = item.unitPrice;
        }
        if (!money(price) || price < 1) return jsonError(res, 400, "Enter a valid service price");
        let stylist = null;
        if (item.stylistId) {
          const stylistRows = await sql`SELECT id, display_name FROM stylists WHERE id = ${item.stylistId} AND active = true LIMIT 1`;
          stylist = stylistRows[0];
          if (!stylist) return jsonError(res, 400, "One selected stylist is unavailable");
        }
        const lineTotal = price * item.quantity;
        if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(subtotal + lineTotal)) {
          return jsonError(res, 400, "Order total is outside the supported range");
        }
        subtotal += lineTotal;
        prepared.push({ service, stylist, price, quantity: item.quantity, lineTotal });
      }
      const gratuity = body.gratuity === undefined ? 0 : body.gratuity;
      const discount = body.discount === undefined ? 0 : body.discount;
      const surcharge = body.surcharge === undefined ? 0 : body.surcharge;
      const noTax = body.noTax === true;
      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 1000) : null;
      const chairRoom = typeof body.chairRoom === "string" ? body.chairRoom.trim().slice(0, 80) : null;
      const customerName = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 100) : null;
      if (!money(gratuity) || !money(discount) || !money(surcharge) || discount > subtotal ||
          !Number.isSafeInteger(subtotal - discount + surcharge + gratuity)) {
        return jsonError(res, 400, "Invalid discount, surcharge or gratuity");
      }
      const total = subtotal - discount + surcharge + gratuity;
      const paymentReference = body.paymentReference === undefined ? null : body.paymentReference;
      if (paymentReference !== null && (typeof paymentReference !== "string" || paymentReference.trim().length > 160)) {
        return jsonError(res, 400, "Invalid payment reference");
      }
      const id = crypto.randomUUID();
      const ref = "GN-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      const queries = [sql`INSERT INTO orders
        (id, order_number, ticket_number, status, cashier_employee_id, cashier_name_snapshot, cashier_session_id,
         subtotal_ugx, discount_ugx, surcharge_ugx, no_tax, notes, chair_room, customer_name_snapshot,
         gratuity_ugx, total_ugx, balance_ugx, payment_reference)
        VALUES (${id}, ${ref}, ${ref}, 'pending', ${actor.id}, ${actorName(actor)}, ${session[0].id},
         ${subtotal}, ${discount}, ${surcharge}, ${noTax}, ${notes || null}, ${chairRoom || null}, ${customerName || "Walk-in"},
         ${gratuity}, ${total}, ${total}, ${paymentReference?.trim() || null})`];
      for (const item of prepared) queries.push(sql`INSERT INTO order_items
        (order_id, service_id, service_name_snapshot, category_name_snapshot, unit_price_ugx,
         quantity, line_total_ugx, stylist_id, stylist_name_snapshot)
        VALUES (${id}, ${item.service.id}, ${item.service.name}, ${item.service.category_name},
          ${item.price}, ${item.quantity}, ${item.lineTotal}, ${item.stylist?.id || null},
          ${item.stylist?.display_name || null})`);
      queries.push(sql`INSERT INTO audit_events
        (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
        VALUES (${actor.id}, ${actorName(actor)}, 'ORDER_CREATED', 'order', ${id},
          jsonb_build_object('orderNumber', ${ref}, 'totalUgx', ${total}, 'discountUgx', ${discount},
            'surchargeUgx', ${surcharge}, 'noTax', ${noTax}))`);
      await sql.transaction(queries);
      return res.status(201).json({ ok: true, order: { id, orderNumber: ref, ticketNumber: ref,
        status: "pending", subtotalUgx: subtotal, discountUgx: discount, surchargeUgx: surcharge,
        noTax, totalUgx: total, balanceUgx: total } });
    }
    if (action === "split-order") {
      const { orderId, itemIds } = body;
      if (typeof orderId !== "string" || !Array.isArray(itemIds) || itemIds.length < 1 || itemIds.length > 39 ||
          itemIds.some(id => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) ||
          new Set(itemIds).size !== itemIds.length) return jsonError(res, 400, "Select valid order lines to split");
      const newId = crypto.randomUUID();
      const ref = "GN-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      const rows = await sql`WITH source AS MATERIALIZED (
          SELECT * FROM orders WHERE id = ${orderId} AND status = 'pending'
            AND amount_paid_ugx = 0 AND gratuity_ugx = 0
            AND (${actor.is_owner || actor.role === "admin"} OR cashier_employee_id = ${actor.id})
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id)
          FOR UPDATE
        ), counts AS (
          SELECT count(*)::int AS total_count,
            count(*) FILTER (WHERE id = ANY(${itemIds}::uuid[]))::int AS moved_count,
            COALESCE(sum(line_total_ugx) FILTER (WHERE id = ANY(${itemIds}::uuid[])), 0)::bigint AS moved_total,
            COALESCE(sum(line_total_ugx) FILTER (WHERE NOT (id = ANY(${itemIds}::uuid[]))), 0)::bigint AS remaining_total
          FROM order_items WHERE order_id = ${orderId}
        ), created AS (
          INSERT INTO orders (id, order_number, ticket_number, status, cashier_employee_id,
            cashier_name_snapshot, cashier_session_id, subtotal_ugx, total_ugx, balance_ugx, split_from_order_id)
          SELECT ${newId}, ${ref}, ${ref}, 'pending', s.cashier_employee_id, s.cashier_name_snapshot,
            s.cashier_session_id, c.moved_total, c.moved_total, c.moved_total, s.id
          FROM source s CROSS JOIN counts c
          WHERE c.moved_count = cardinality(${itemIds}::uuid[]) AND c.moved_count > 0
            AND c.moved_count < c.total_count
          RETURNING id, order_number, total_ugx
        ), moved AS (
          UPDATE order_items i SET order_id = ${newId}
          WHERE i.order_id = ${orderId} AND i.id = ANY(${itemIds}::uuid[])
            AND EXISTS (SELECT 1 FROM created) RETURNING i.id
        ), original AS (
          UPDATE orders o SET subtotal_ugx = c.remaining_total, total_ugx = c.remaining_total,
            balance_ugx = c.remaining_total, updated_at = now()
          FROM counts c WHERE o.id = ${orderId} AND EXISTS (SELECT 1 FROM created)
          RETURNING o.id
        ), logged AS (
          INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          SELECT ${actor.id}, ${actorName(actor)}, 'ORDER_SPLIT', 'order', id,
            jsonb_build_object('createdOrder', order_number, 'movedItemCount', ${itemIds.length})
          FROM created RETURNING id
        )
        SELECT created.id, created.order_number, created.total_ugx FROM created
        JOIN original ON true JOIN logged ON true
        WHERE (SELECT count(*) FROM moved) = ${itemIds.length}`;
      if (!rows.length) return jsonError(res, 409, "Order cannot be split: it may be paid, changed, or all lines were selected");
      return res.status(201).json({ ok: true, order: rows[0] });
    }
    if (action === "combine-orders") {
      const { orderIds } = body;
      if (!Array.isArray(orderIds) || orderIds.length < 2 || orderIds.length > 10 ||
          orderIds.some(id => typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) ||
          new Set(orderIds).size !== orderIds.length) return jsonError(res, 400, "Select 2–10 different pending orders");
      const newId = crypto.randomUUID();
      const ref = "GN-" + Date.now().toString(36).toUpperCase() + "-" + crypto.randomBytes(2).toString("hex").toUpperCase();
      const rows = await sql`WITH source AS MATERIALIZED (
          SELECT * FROM orders WHERE id = ANY(${orderIds}::uuid[]) AND status = 'pending'
            AND amount_paid_ugx = 0 AND gratuity_ugx = 0
            AND (${actor.is_owner || actor.role === "admin"} OR cashier_employee_id = ${actor.id})
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id)
          FOR UPDATE
        ), summary AS (
          SELECT count(*)::int AS order_count, count(DISTINCT cashier_employee_id)::int AS cashier_count,
            count(DISTINCT cashier_session_id)::int AS session_count,
            COALESCE(sum(total_ugx),0)::bigint AS total_ugx
          FROM source
        ), created AS (
          INSERT INTO orders (id, order_number, ticket_number, status, cashier_employee_id,
            cashier_name_snapshot, cashier_session_id, subtotal_ugx, total_ugx, balance_ugx)
          SELECT ${newId}, ${ref}, ${ref}, 'pending', s.cashier_employee_id, s.cashier_name_snapshot,
            s.cashier_session_id, x.total_ugx, x.total_ugx, x.total_ugx
          FROM (SELECT * FROM source ORDER BY occurred_at LIMIT 1) s CROSS JOIN summary x
          WHERE x.order_count = cardinality(${orderIds}::uuid[]) AND x.cashier_count = 1 AND x.session_count = 1
          RETURNING id, order_number, total_ugx
        ), moved AS (
          UPDATE order_items SET order_id = ${newId}
          WHERE order_id = ANY(${orderIds}::uuid[]) AND EXISTS (SELECT 1 FROM created)
          RETURNING id
        ), originals AS (
          UPDATE orders SET status = 'combined', combined_into_order_id = ${newId}, updated_at = now()
          WHERE id = ANY(${orderIds}::uuid[]) AND EXISTS (SELECT 1 FROM created)
          RETURNING id
        ), logged AS (
          INSERT INTO audit_events (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          SELECT ${actor.id}, ${actorName(actor)}, 'ORDERS_COMBINED', 'order', id,
            jsonb_build_object('sourceOrderIds', ${JSON.stringify(orderIds)}::jsonb)
          FROM created RETURNING id
        )
        SELECT created.id, created.order_number, created.total_ugx FROM created
        JOIN logged ON true WHERE (SELECT count(*) FROM moved) > 0
          AND (SELECT count(*) FROM originals) = ${orderIds.length}`;
      if (!rows.length) return jsonError(res, 409, "Orders cannot be combined: select unpaid orders from the same cashier session");
      return res.status(201).json({ ok: true, order: rows[0] });
    }
    if (action === "add-payment") {
      const { orderId, amount, tendered, method } = body;
      const reference = body.reference === undefined ? null : body.reference;
      if (typeof orderId !== "string" || !money(amount) || amount < 1 ||
          !money(tendered) || tendered < amount || !PAYMENT_METHODS.includes(method) ||
          (reference !== null && (typeof reference !== "string" || reference.trim().length > 160))) {
        return jsonError(res, 400, "Enter a valid payment amount, tender, method and reference");
      }
      const change = method === "Cash" ? tendered - amount : 0;
      const paymentId = crypto.randomUUID();
      // One PostgreSQL statement makes balance deduction, payment insertion and audit atomic.
      const result = await sql`WITH updated AS (
          UPDATE orders SET amount_paid_ugx = amount_paid_ugx + ${amount},
            balance_ugx = balance_ugx - ${amount}, change_ugx = change_ugx + ${change},
            status = CASE WHEN balance_ugx - ${amount} = 0 THEN 'settled' ELSE 'pending' END,
            payment_summary = ${method},
            payment_reference = COALESCE(NULLIF(${reference?.trim() || ""}, ''), payment_reference),
            updated_at = now()
          WHERE id = ${orderId} AND status <> 'void' AND balance_ugx >= ${amount}
          RETURNING id, amount_paid_ugx, balance_ugx, change_ugx, status
        ), inserted AS (
          INSERT INTO payments
            (id, order_id, amount_ugx, tendered_ugx, change_ugx, method, reference, received_by_employee_id, received_by_name_snapshot)
          SELECT ${paymentId}, id, ${amount}, ${tendered}, ${change}, ${method}, ${reference?.trim() || null}, ${actor.id}, ${actorName(actor)}
          FROM updated RETURNING id
        ), logged AS (
          INSERT INTO audit_events
            (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          SELECT ${actor.id}, ${actorName(actor)}, 'PAYMENT_RECEIVED', 'order', id,
            jsonb_build_object('amountUgx', ${amount}, 'method', ${method}, 'reference', ${reference?.trim() || null})
          FROM updated RETURNING id
        )
        SELECT updated.* FROM updated JOIN inserted ON true JOIN logged ON true`;
      if (!result.length) return jsonError(res, 409, "Order not found, void, or balance changed; refresh and try again");
      return res.status(201).json({ ok: true, paymentId, order: result[0] });
    }
    if (action === "void-order") {
      const { orderId, reason } = body;
      if (typeof orderId !== "string" || typeof reason !== "string" || reason.trim().length < 3) {
        return jsonError(res, 400, "A reason is required to void an order");
      }
      // Never void a paid order: refunds need their own recorded workflow.
      // The order update and audit event commit together to preserve the financial trail.
      const rows = await sql`WITH eligible AS (
          UPDATE orders SET status = 'void', void_reason = ${reason.trim()},
            voided_by_name_snapshot = ${actorName(actor)}, voided_at = now(), updated_at = now()
          WHERE id = ${orderId} AND status <> 'void' AND amount_paid_ugx = 0
            AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = orders.id)
          RETURNING id
        ), logged AS (
          INSERT INTO audit_events
            (actor_employee_id, actor_name_snapshot, action, entity_type, entity_id, details)
          SELECT ${actor.id}, ${actorName(actor)}, 'ORDER_VOIDED', 'order', id,
            jsonb_build_object('reason', ${reason.trim()})
          FROM eligible RETURNING id
        )
        SELECT eligible.id FROM eligible JOIN logged ON logged.id = eligible.id`;
      if (!rows.length) return jsonError(res, 409, "Order not found, already void, or has payments; a refund workflow is required");
      return res.status(200).json({ ok: true });
    }
    if (action === "manage-category") {
      const { id, name, active = true, sortOrder = 0 } = body;
      if (typeof name !== "string" || !name.trim() || name.trim().length > 80 ||
          typeof active !== "boolean" || !Number.isInteger(sortOrder) || sortOrder < 0) {
        return jsonError(res, 400, "Enter a valid service category");
      }
      let destination = null;
      if (id && !active) {
        const assigned = await sql`SELECT count(*)::int AS count FROM services WHERE category_id = ${id}`;
        if (assigned[0]?.count > 0 && !Object.prototype.hasOwnProperty.call(body, "reassignToCategoryId")) {
          return jsonError(res, 409, "This category still has services. Choose another category or General before deactivating it.");
        }
        destination = body.reassignToCategoryId || null;
        if (destination === id) return jsonError(res, 400, "Choose a different destination category");
        if (destination) {
          const target = await sql`SELECT id FROM service_categories WHERE id = ${destination} AND active = true LIMIT 1`;
          if (!target.length) return jsonError(res, 400, "The destination category is unavailable");
        }
      }
      let rows;
      if (id) {
        const statements = [];
        if (!active) statements.push(sql`UPDATE services SET category_id = ${destination}, updated_at = now() WHERE category_id = ${id}`);
        statements.push(sql`UPDATE service_categories SET name = ${name.trim()}, active = ${active},
          sort_order = ${sortOrder}, updated_at = now() WHERE id = ${id} RETURNING id, name, sort_order, active`);
        const result = await sql.transaction(statements);
        rows = result[result.length - 1] || [];
      } else {
        rows = await sql`INSERT INTO service_categories (name, active, sort_order)
          VALUES (${name.trim()}, ${active}, ${sortOrder}) RETURNING id, name, sort_order, active`;
      }
      if (!rows.length) return jsonError(res, 404, "Category not found");
      await audit(sql, actor, id ? (active ? "SERVICE_CATEGORY_UPDATED" : "SERVICE_CATEGORY_DEACTIVATED") : "SERVICE_CATEGORY_CREATED",
        "service_category", rows[0].id, { reassignedTo: body.reassignToCategoryId ?? null });
      return res.status(id ? 200 : 201).json({ ok: true, category: rows[0] });
    }
    if (action === "manage-service") {
      const { id, name, categoryId, price, description = "", promptForPrice = false,
        promptForQuantity = false, active = true } = body;
      if (typeof name !== "string" || !name.trim() || name.trim().length > 120 || !money(price) ||
          typeof description !== "string" || description.length > 1000 ||
          typeof promptForPrice !== "boolean" || typeof promptForQuantity !== "boolean" ||
          typeof active !== "boolean" || (!price && !promptForPrice)) {
        return jsonError(res, 400, "Enter valid service details");
      }
      if (categoryId) {
        const category = await sql`SELECT id FROM service_categories WHERE id = ${categoryId} AND active = true LIMIT 1`;
        if (!category.length) return jsonError(res, 400, "Choose an active service category");
      }
      const rows = id
        ? await sql`UPDATE services SET name = ${name.trim()}, category_id = ${categoryId || null},
            description = ${description.trim() || null}, price_ugx = ${price},
            prompt_for_price = ${promptForPrice}, prompt_for_quantity = ${promptForQuantity},
            active = ${active}, updated_at = now()
            WHERE id = ${id} RETURNING id, name, description, price_ugx, active`
        : await sql`INSERT INTO services
            (name, category_id, description, price_ugx, prompt_for_price, prompt_for_quantity, active)
            VALUES (${name.trim()}, ${categoryId || null}, ${description.trim() || null}, ${price},
              ${promptForPrice}, ${promptForQuantity}, ${active})
            RETURNING id, name, description, price_ugx, active`;
      if (!rows.length) return jsonError(res, 404, "Service not found");
      await audit(sql, actor, id ? "SERVICE_UPDATED" : "SERVICE_CREATED", "service", rows[0].id,
        { categoryId: categoryId || null, hasDescription: !!description.trim() });
      return res.status(id ? 200 : 201).json({ ok: true, service: rows[0] });
    }
    if (action === "manage-stylist") {
      const { id, name, active = true } = body;
      if (typeof name !== "string" || !name.trim() || typeof active !== "boolean") {
        return jsonError(res, 400, "Enter a stylist name");
      }
      const rows = id
        ? await sql`UPDATE stylists SET display_name = ${name.trim()}, active = ${active}, updated_at = now()
            WHERE id = ${id} RETURNING id, display_name, active`
        : await sql`INSERT INTO stylists (display_name, active) VALUES (${name.trim()}, ${active})
            RETURNING id, display_name, active`;
      if (!rows.length) return jsonError(res, 404, "Stylist not found");
      await audit(sql, actor, id ? "STYLIST_UPDATED" : "STYLIST_CREATED", "stylist", rows[0].id);
      return res.status(id ? 200 : 201).json({ ok: true, stylist: rows[0] });
    }
    if (action === "update-system-settings") {
      const { stationName, printerMode, paperWidthMm, receiptCopies, cashEnabled, mtnEnabled, airtelEnabled, cardEnabled } = body;
      if (typeof stationName !== "string" || !stationName.trim() || stationName.trim().length > 60 ||
          printerMode !== "browser" || ![58,80].includes(paperWidthMm) || ![1,2,3].includes(receiptCopies) ||
          [cashEnabled,mtnEnabled,airtelEnabled,cardEnabled].some(v => typeof v !== "boolean")) {
        return jsonError(res, 400, "Invalid workstation or receipt settings");
      }
      const settings = { stationName: stationName.trim(), printerMode, paperWidthMm, receiptCopies,
        cashEnabled, mtnEnabled, airtelEnabled, cardEnabled,
        mobileMoneyStatus: "manual_recording_only" };
      const rows = await sql`INSERT INTO system_settings (singleton, settings, updated_at)
        VALUES (true, ${JSON.stringify(settings)}::jsonb, now())
        ON CONFLICT (singleton) DO UPDATE SET settings = EXCLUDED.settings, updated_at = now()
        RETURNING settings`;
      await audit(sql, actor, "SYSTEM_SETTINGS_UPDATED", "system_settings", "singleton",
        { stationName: settings.stationName, printerMode, paperWidthMm, receiptCopies });
      return res.status(200).json({ ok: true, settings: rows[0].settings });
    }
    if (action === "update-settings") {
      const { salonName, address, city, region, phoneNumber } = body;
      if (typeof salonName !== "string" || !salonName.trim()) return jsonError(res, 400, "Salon name is required");
      const rows = await sql`INSERT INTO salon_settings
        (singleton, salon_name, address, city, region, phone_number, updated_at)
        VALUES (true, ${salonName.trim()}, ${address || null}, ${city || null}, ${region || null},
          ${phoneNumber || null}, now())
        ON CONFLICT (singleton) DO UPDATE SET salon_name = EXCLUDED.salon_name,
          address = EXCLUDED.address, city = EXCLUDED.city, region = EXCLUDED.region,
          phone_number = EXCLUDED.phone_number, updated_at = now()
        RETURNING salon_name, address, city, region, phone_number`;
      await audit(sql, actor, "SALON_SETTINGS_UPDATED", "salon_settings", "singleton");
      return res.status(200).json({ ok: true, settings: rows[0] });
    }
    return jsonError(res, 400, "Unsupported POS action");
  } catch (error) {
    if (error?.code === "23505") return jsonError(res, 409, "That record already exists or a cashier session is already open");
    console.error("Genesis POS API error:", error?.message || "unknown error");
    return jsonError(res, 503, "POS service unavailable");
  }
};
