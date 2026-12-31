# Architecture decision — Salon De Styles desktop

**Date:** 2026-12-31  
**Project identity:** Project Genesis  
**Customer-facing application:** Salon De Styles  
**Status:** Embedded SQLite local-first desktop runtime selected and implemented. Firebird is retained only as a read-only ZeusPOS workflow reference; Neon/Vercel are not required for local desktop operations.

## 1. Why this decision is recorded

The current Electron desktop application is not a self-contained POS. It serves the UI locally and proxies every `/api/*` request to a Vercel-hosted Genesis backend. The current backend uses Neon Postgres.

The source inspection confirmed:
- `desktop/main.cjs` defaults to a hosted Vercel preview URL.
- `desktop/local-server.cjs` forwards API requests to that remote backend.
- `api/_lib/security.js` uses `@neondatabase/serverless` and expects `GENESIS_DATABASE_URL` plus server-side PIN fingerprint configuration.
- `api/auth.js` catches backend/database failures and returns HTTP 503 with `Authentication service unavailable`.
- `pos-live.js` calls `/api/health` and `/api/auth`; this is why an unavailable backend surfaces as both server-connection and authentication errors.
- The Vercel preview environment variables found during audit were scoped to a different Git branch, not `desktop/electron-shell`.
- The current preview database has an existing administrator employee row. The API's first-use PIN `1` bootstrap runs only when the employees table is empty, so it does not reset an existing administrator PIN.

This is sufficient to explain the observed failure path. It is not acceptable as the final architecture given the owner's requirement to use the same underlying system as the ZeusPOS reference.

## 2. Target architecture

The intended desktop release must not require Neon or Vercel for normal local salon operations.

Target shape, subject to inspection of the original ZeusPOS environment:
1. Salon De Styles Windows desktop client.
2. A local Windows service/API layer with explicit health checks and clear startup diagnostics.
3. Firebird database engine if confirmed by the ZeusPOS installation/database evidence; select Embedded versus Server based on the actual workstation/network topology and the reference system's version/configuration.
4. Local transaction processing for staff, cashier sessions, orders, payments, receipts, services, stylists, inventory and audit history.
5. Backup/restore procedures using the database engine's supported tools.
6. Optional remote owner reporting/synchronization only as a separately designed feature; it must not be a dependency for local sign-in or checkout.

No production database, Neon branch, or live salon data is to be modified during this migration.

## 3. ZeusPOS compatibility evidence required

Before choosing Firebird version, deployment mode, schema mapping, or third-party dependencies, inspect the actual reference installation:
- ZeusPOS application and version/build metadata.
- Database files, engine/service version and connection configuration.
- Required Firebird client/server runtime and any companion services.
- Printing, receipt, cash drawer, barcode, payment, licensing and backup components.
- Existing data schema and the permitted migration/export route.

Do not copy proprietary Zeus source code, binaries, keys, license files or protected assets into Project Genesis. Reimplement the required workflows independently and migrate data only where authorized.

## 4. Authentication acceptance requirements

- No remote Neon/Vercel dependency for local staff login.
- A first-run owner bootstrap PIN of `1` may be supported only for a fresh installation/database.
- PIN `1` is a temporary bootstrap credential for the initial owner, not a shared staff PIN.
- The owner must be able to change the bootstrap PIN; the app must clearly prompt for this before live operation.
- Each staff member has an individual PIN and role/permission record.
- PIN verification, session creation, session expiry/revocation and authorization occur in the local trusted service, not only in UI code.
- If the database service is stopped, the app must display a precise local service/database diagnostic rather than a generic authentication error.

A one-digit default PIN is inherently weak. It is suitable only as a short-lived first-run bootstrap and must not be treated as production-grade staff security.

## 5. Branding

Customer-facing Windows product name, window title, installer and visible POS brand: **Salon De Styles**.

Internal repository, engineering documentation, code namespace and project ownership identity remain **Project Genesis**.

## 6. Migration gates

1. Obtain and inspect the actual ZeusPOS reference files and environment.
2. Confirm Firebird version, mode, schema and licensing boundaries.
3. Create a new Firebird-backed implementation branch without changing production data.
4. Implement local service health and authentication, then prove first-run PIN bootstrap and admin PIN change.
5. Port staff, cashier session, orders, payments, catalogue and audit workflows.
6. Implement backup/restore, printing and offline/local resilience.
7. Run acceptance tests against a disposable local Firebird database.
8. Package and install the Salon De Styles build; only then retire the current preview shell.

## 7. Current release disposition

The existing Electron installer is a development/test build only. Keep it installed if useful for comparison, but do not use it for live transactions. It can be uninstalled after the replacement build has been installed and verified.

## 8. Implementation decision — embedded SQLite local-first runtime

**Supersedes the provisional Firebird target in Sections 2 and 6 for the first production desktop release.**

The inspected ZeusPOS files confirm a Firebird 2.5.9 environment, but do not establish a safe, redistributable embedded Firebird package for this independent application. The observed database is a reference for business concepts and workflows, not a requirement to reuse its engine or proprietary schema.

For the first Salon De Styles standalone Windows release, use an embedded SQLite database through the pure WebAssembly `sql.js` runtime:
- No separately installed database service or port is required.
- Database file lives under Electron's per-user `userData` directory.
- The Electron main process owns database initialization and all database access; the renderer only calls the loopback local API.
- Normal login and local transactions must not call Neon, Vercel or the internet.
- Use SQLite transactions for multi-record financial operations and persist changes to disk.
- Keep the schema independent of ZeusPOS; do not copy Zeus records, credentials or protected assets.

This is an intentional local-first implementation choice for a single-workstation salon POS. If multi-terminal shared database access becomes a required release feature, evaluate a properly supported Firebird server deployment as a separately tested architecture; do not point multiple PCs at one SQLite file over a network share.

SQLite is not a drop-in replacement for Firebird. Data migration from Zeus must be a separately authorized export/import project with explicit mapping, reconciliation and backup verification. The current implementation is a foundation and must not be used for live financial operations until the remaining feature and acceptance gates in `desktop/README.md` pass.
