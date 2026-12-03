# Project Genesis — Phase 2 Preview runbook

## Scope and safety

This branch is the Phase 2 foundation for the Salon de Styles POS. The SQL in `db/schema.sql` is a preparation artifact; it has **not** been applied to Neon. Do not run schema or migration SQL against Production.

The application deliberately fails closed in Vercel Preview: when `VERCEL_ENV=preview`, server APIs use only `GENESIS_DATABASE_URL`. They never fall back to `DATABASE_URL`. Production uses `DATABASE_URL`.

## Required Vercel environment variables

| Variable | Preview | Production | Purpose |
|---|---:|---:|---|
| `GENESIS_DATABASE_URL` | Required | Not required | Dedicated Neon Preview branch connection string |
| `DATABASE_URL` | Do not use as Preview fallback | Required | Existing Production connection |
| `GENESIS_PIN_FINGERPRINT_KEY` | Required | Required | Long random HMAC key used for PIN lookup fingerprints |
| `GENESIS_OWNER_SETUP_KEY` | Required for first owner bootstrap | Required only if bootstrap is ever intentionally enabled | Long random one-time owner bootstrap authorization secret |

Set values through Vercel's encrypted Environment Variables UI. Never commit secrets, paste them into issues, or include them in screenshots. Generate independent high-entropy secrets using a trusted password manager. Keep the fingerprint key stable: changing it invalidates PIN lookup for existing staff until fingerprints are re-issued.

**Do not attach the Production Neon connection to Preview.** The Preview value must identify the dedicated Preview Neon branch. Keep Production's existing `DATABASE_URL` unchanged.

## Current API surface

- `GET /api/health` — checks connectivity using the environment-specific database URL.
- `GET /api/schema-status` — reports whether the 11 required foundation tables exist.
- `POST /api/auth` with `action: "bootstrap-owner"` — first-run owner creation; requires `x-genesis-setup-key`.
- `POST /api/auth` with `action: "login"` — verifies a staff PIN and issues a server-side session cookie.
- `GET /api/auth` — reads the current session.
- `POST /api/auth` with `action: "logout"` — revokes the current session.
- `GET /api/access` — returns the signed-in user's effective access areas.
- `GET/POST /api/owner` — employee listing and owner-only employee/PIN/role management. Admins may use the Back Office, but only the owner can create staff accounts, set/revoke PINs, or change roles and permissions.

PIN attempt rate limiting and automatic lockouts are intentionally not implemented, per the owner's requirement. PINs are stored as scrypt hashes; lookup fingerprints use HMAC. Session tokens are random, stored only as SHA-256 hashes, and delivered in Secure, HttpOnly, SameSite=Strict cookies.

## Apply order — Preview only

1. Create/confirm a dedicated Neon Preview branch from the intended baseline.
2. Configure Preview `GENESIS_DATABASE_URL` to that branch and retain Production `DATABASE_URL` unchanged.
3. Deploy this branch to Vercel Preview.
4. Check `GET /api/health` and `GET /api/schema-status` on the Preview deployment. If the database is missing, stop.
5. Review `db/schema.sql` and the owner-auth migration. Apply `db/schema.sql` only to the verified Preview branch, using the Neon SQL editor or an approved migration runner.
6. Re-check `GET /api/schema-status`; it must report all 11 tables present.
7. Configure the two server secrets, bootstrap the owner once, then test owner/admin/cashier permissions and PIN lifecycle.
8. Keep Production unchanged until a separate production-readiness review is completed.

## Current known limitation

The Reception POS page (`pos.html`) is still a browser-side prototype: orders, payments, service catalogue, cashier sessions, reporting and audit activity are held in page memory and are not yet fully persisted through server APIs. The auth/access/owner APIs do not make those POS workflows production-ready by themselves. Do not use the Preview UI as a live business ledger until those workflows are connected and tested.

## Rollback

The schema is additive and uses `IF NOT EXISTS` for foundation objects, but that does not make destructive rollback safe. For Preview, restore the Neon Preview branch from its pre-migration backup if validation fails. Do not drop tables or run rollback SQL against Production. Keep a backup before any subsequent schema change.
