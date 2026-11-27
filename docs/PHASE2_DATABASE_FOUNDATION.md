# Project Genesis — Phase 2 database foundation

## Status
- Neon Free resource `neon-camel-diamond` is provisioned and connected to Vercel project `project-genesis-dashboard`.
- Vercel integration variables are prefixed `DATABASE_` and marked sensitive for Production and Preview.
- Neon region recorded by Vercel: `iad1` (US East).
- The current Neon integration metadata reports Neon Auth enabled. Genesis employee PIN authentication is a separate application requirement; do not wire the app to Neon Auth without a separate design decision.
- This branch is based on `backup/pre-backoffice-phase2-2026-11-27`.
- No SQL has been run. No application source files have been changed in this phase.

## Source inspection findings
The backed-up `genesis-full-demo.html` is a single-page JavaScript demo. The following state is held in browser memory:
- Employees: `people` object containing names and plaintext demo PINs.
- Services: `catalogue` object grouped by category, with name/price pairs.
- Orders, next ticket number, payments, cashier session, and audit entries: in-memory arrays/counters.
- Back Office currently renders a read-only service table and a static employee table that exposes demo PINs. The Back Office tab/open/back/exit handlers are layout navigation only.
- Refreshing the page resets these objects. Neon provisioning alone does not persist them.

## Data design in `db/schema.sql`
- `employees`: employee identity, role, active state, Argon2id/bcrypt hash field and keyed PIN fingerprint for uniqueness checks. Never store a plaintext PIN. Keep the HMAC fingerprint key outside the database in a server-only secret.
- `service_categories` and `services`: category links, integer UGX prices, prompt flags, and soft-disable state.
- `salon_settings`: singleton salon information record.
- `cashier_sessions`: cashier sign-in/out history and employee-name snapshot.
- `orders`, `order_items`, `payments`: transactional records with immutable name/price snapshots so later catalogue edits do not rewrite historical receipts.
- `audit_events`: append-only event records. Never include PINs, PIN hashes, fingerprints, passwords, or connection strings in audit details.

## Security and invariants required in application/server code
1. All database access must run server-side. Never expose `DATABASE_URL` or any database secret to browser JavaScript.
2. Use parameterized SQL and server-side validation.
3. Hash PINs using Argon2id (preferred) or bcrypt; verify them server-side. Because a four-digit PIN has a small search space, enforce strict rate limits, progressive lockouts, and audit failed attempts without recording the PIN.
4. Use a keyed HMAC fingerprint only to enforce PIN uniqueness; keep its key in a server-only environment variable. Never use a plain unsalted PIN hash for uniqueness.
5. Enforce at least one active administrator and prevent an administrator from disabling themself or removing their own admin role.
6. Preserve paid/voided order history. Do not physically delete employees, services, categories, orders, payments, or audit events.
7. Use transactions for order settlement, cashier session transitions, and admin mutations plus their audit event.
8. Existing ticket/order references and historical line-item name/price snapshots must remain unchanged.

## Migration and rollout plan
1. Review this schema and implement a server-only database access layer plus migrations in the application framework actually used by the repository. Do not assume Next.js; inspect project files and deployment configuration first.
2. Apply the schema to the isolated Neon Preview branch only after the migration is reviewed. Verify tables, indexes, constraints, and Preview environment variable availability.
3. Seed only the reviewed demo categories, services, and employee accounts. Generate fresh PINs/hashes securely; do not import the prototype's exposed demo PINs as production credentials.
4. Build and test employee/service Back Office operations against Preview.
5. Verify existing cashier, ticket, recall, settlement/change, receipt, reports, and audit behaviours before any Production migration.
6. Production schema/data changes require a separate explicit approval and a backup/rollback plan.

## Data-loss limitation
The current demo's orders, payments, sessions, and audit array are volatile browser memory. They cannot be recovered from Neon or GitHub after a refresh unless separately exported from a still-running browser session. Do not claim an automatic migration of historical demo transactions is possible.
