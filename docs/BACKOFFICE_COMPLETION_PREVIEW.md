# Genesis Back Office completion — Preview-only

## Scope
This milestone replaces the former two-card Back Office placeholder with the requested tabbed Back Office layout:
General settings, Store settings, Station settings, Printing, Customer display, Payment setup, and Service queue.

The General settings area exposes:
- Service category/group management, service/product management, add-on setup
- Staff/stylist management and employee accounts/permissions
- Chair/room, discount, tax, currency, surcharge, product stock, label and notes settings
- Store information

## Persistence
Existing authenticated endpoints remain the source for categories, services, stylists, employees, salon profile, and workstation settings:
- `/api/pos`
- `/api/owner`

The new `/api/backoffice` endpoint persists the additional module settings to `backoffice_settings`, checks the signed-in employee's `settings` permission on every request, and writes an audit event on every save.

## Database migration
`db/migrations/20261203_backoffice_settings.sql` has been applied successfully to Neon branch `preview/genesis/backoffice-completion-2026-12-03` (`br-green-mouse-bc25in8v`) only. The new table was verified in that branch and starts with zero rows. Production was not changed.

## Deployment
The Back Office changes are deployed to a dedicated Preview branch. The latest build and authenticated Owner sign-in still need an end-to-end browser test.

## Verification still required
- Apply the migration to the correct Preview branch.
- Sign in as Owner/Manager and save/reload every Back Office tab.
- Verify a cashier without `settings` permission receives 403.
- Verify audit events are created for each save.
- Verify the POS catalogue sees service categories and services created in Back Office.

Vercel Preview now has a branch-specific `GENESIS_DATABASE_URL` pointing to the isolated Neon Preview branch. The existing Preview-only PIN fingerprint key is shared across Preview branches so existing PIN fingerprints remain verifiable; the Production HMAC key is separate. No secret values are stored in source control or exposed to the browser.
