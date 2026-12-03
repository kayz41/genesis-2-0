# Project Genesis — Phase 2 database foundation

## Status
- Neon Free resource `neon-camel-diamond` is provisioned and connected to Vercel project `project-genesis-dashboard`.
- Vercel integration variables are prefixed `DATABASE_`, marked sensitive, and target Production and Preview.
- Neon region recorded by Vercel: `iad1` (US East).
- Neon integration metadata reports Neon Auth enabled. Genesis employee PIN authentication is a separate app requirement; do not wire Genesis to Neon Auth without a separate design decision.
- This branch is based on `backup/pre-backoffice-phase2-2026-11-27`.
- `db/schema.sql` was revised on 2026-11-27 after inspecting `pos.html`; it remains an unapplied draft. No SQL has been run and no Reception POS source files have been changed.

## Repository and application entry points verified
- `index.html` is the root management-dashboard preview and Vercel's static root entry point.
- `pos.html` is the companion Reception POS prototype linked from the repository README. This is the relevant front-desk screen for the Back Office implementation.
- `genesis-full-demo.html` is another full-demo prototype with a separate, older implementation. It is not identified by the README as the companion Reception POS entry point. Do not assume it is the deployment target for the Back Office work.
- `order-entry-preview.html` is a separate order-entry preview.
- The repository root currently has no `package.json`, no `api/` server routes, and no existing database client/backend. The Vercel project framework metadata is unset. Confirm actual production routing/deployment before choosing the server implementation.

## Current `pos.html` findings
The Reception POS prototype currently stores state in browser JavaScript memory:
- `orders`, `closedSessions`, `auditEvents`, `lines`, and `barbers` are in-memory arrays.
- `employeePermissions` is a browser-side object with per-panel access flags for the two demo employees.
- Employee PINs and admin checks are hard-coded in browser JavaScript/UI. The login screen visibly labels credentials as demo-only.
- Back Office currently includes barber management, a basic service-add form/list, an employee permission matrix, and demo control policies. These are browser-only prototype controls, not durable or secure.
- Service choices in Order Entry are currently hard-coded as two service buttons. The Back Office service catalogue does not yet drive that screen.
- Refreshing the page resets browser-held records and configuration.
- The README explicitly states the dashboard and Reception POS are not connected to a shared database and are not approved for live financial operations.

The separate `genesis-full-demo.html` contains a catalogue object, an in-memory employee object, and a different Back Office layout prototype. Its demo data must not be treated as the live source of truth without a deliberate product decision.

## Data design in `db/schema.sql`
- `employees`: identity, role, active state, permission map, PIN hash and keyed PIN fingerprint for uniqueness checks. Never store a plaintext PIN. Keep the HMAC fingerprint key in a server-only secret.
- `stylists`: named salon stylists/barbers, separately managed from cashier employee accounts to match the current POS prototype's barber list.
- `service_categories` and `services`: category links, integer UGX prices, prompt flags, and soft-disable state.
- `salon_settings`: singleton salon information record.
- `cashier_sessions`: sign-in/out history and employee-name snapshot.
- `orders`, `order_items`, `payments`: transactional records aligned with the current POS statuses (`pending`, `settled`, `combined`, `void`), GN-style text references, gratuity, partial payments, tender/change, split/combine links, existing payment labels, and immutable name/price snapshots.
- `audit_events`: append-only event records. Never include PINs, PIN hashes, fingerprints, passwords, or connection strings in audit details.

## Security and invariants required in application/server code
1. All database access must run server-side. Never expose `DATABASE_URL` or any database secret to browser JavaScript.
2. The current static HTML repository has no server API or dependency manifest. Add a minimal server-side layer only after confirming the Vercel deployment configuration and a compatible runtime. Do not connect from browser code.
3. Use parameterized SQL and server-side validation.
4. Hash PINs using Argon2id (preferred) or bcrypt; verify them server-side. Four-digit PINs have a small search space, so enforce rate limits, progressive lockouts, and audit failed attempts without recording the PIN.
5. Use a keyed HMAC fingerprint only to enforce PIN uniqueness; keep its key in a server-only environment variable. Never use a plain unsalted PIN hash for uniqueness.
6. Enforce at least one active administrator and prevent an administrator from disabling themself or removing their own admin role.
7. Preserve paid/voided order history. Do not physically delete employees, services, categories, stylists, orders, payments, or audit events.
8. Use transactions for order settlement, cashier session transitions, and admin mutations plus their audit event.
9. Existing ticket/order references and historical line-item name/price snapshots must remain unchanged.

## Migration and rollout plan
1. Confirm which deployed URL/path users use for Reception POS and verify the Vercel root/output configuration. Keep `index.html` dashboard behaviour unchanged.
2. Choose and implement the server-only Vercel API/runtime and database client based on the verified static deployment configuration.
3. Apply the schema to the isolated Neon Preview branch only after the migration is reviewed. Verify tables, indexes, constraints, and Preview environment variable availability.
4. Seed only reviewed demo categories, services, employees, stylists and permissions. Generate fresh demo PINs/hashes securely; do not reuse exposed prototype PINs as production credentials.
5. Build and test the Back Office in `pos.html` unless the deployment inspection proves another entry point is the actual target. Preserve existing order, settlement, receipt, reports, cashier session, permission and audit behaviour.
6. Verify existing cashier, ticket, recall, settlement/change, receipt, reports, and audit behaviours before any Production migration.
7. Production schema/data changes require separate explicit approval and a backup/rollback plan.

## Data-loss limitation
The current prototype's orders, payments, sessions, and audit events are volatile browser memory. They cannot be recovered from Neon or GitHub after a refresh unless separately exported from a still-running browser session. Do not claim an automatic migration of historical demo transactions is possible.


## POS compatibility review — 2026-11-27
The schema draft was updated to match verified current Reception POS behaviour:
- Cashier sessions have one globally open session at a time, matching the current sign-in flow.
- Order statuses include pending, settled, combined, and void; the order/ticket references remain text so existing GN-style numbering is not forced into a numeric sequence.
- Orders preserve gratuity, partial paid/balance amounts, change, payment summary/reference, split lineage, and combined-order lineage.
- Payment methods preserve the existing labels: Cash, MTN Mobile Money, Airtel Money, Card, Cheque, and Gift Card.
- Order items preserve service name/category/price, quantity, stylist name, and void state as snapshots.
- Stylists remain separate from employee login accounts.
- This is still only a proposed schema. It has not been executed, seeded, or connected to the POS UI.

## Remaining migration gates
1. Confirm schema in Neon Preview SQL Editor and execute only after the owner reviews the exact SQL and confirms the Preview branch is selected.
2. Verify table/index/constraint creation using read-only catalog queries.
3. Implement and test server-side employee/service endpoints before adding browser calls.
4. Only then wire Back Office panels to those endpoints. Do not change order settlement, receipts, reports, or Production during this step.


## Status superseded by Phase 3 — 2026-11-30

The earlier "no API routes or dependency manifest" and authentication recommendations above describe the state before Phase 3 and are no longer current. The repository now contains a minimal Node serverless API, uses the existing `@neondatabase/serverless` dependency, and has the owner-controlled authentication implementation documented in `PHASE3_AUTH_BACKEND.md`.

The previous recommendation for login rate limiting and automatic lockout is explicitly overridden by the owner's decision: do not implement login-attempt rate limiting or automatic lockout. Do not add it in later phases unless the owner changes this requirement.

The authentication migration remains unapplied. Preview database isolation and the Preview-only environment secrets must be confirmed before applying it. The Production database and deployment remain untouched. The POS browser UI is still a demo and has not yet been connected to the new API.
