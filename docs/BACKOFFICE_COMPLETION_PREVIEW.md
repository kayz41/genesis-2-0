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
Apply `db/migrations/20261203_backoffice_settings.sql` to the isolated Neon Preview branch only, after verifying the branch identity and backup. Do not run this against Production.

## Verification still required
- Apply the migration to the correct Preview branch.
- Sign in as Owner/Manager and save/reload every Back Office tab.
- Verify a cashier without `settings` permission receives 403.
- Verify audit events are created for each save.
- Verify the POS catalogue sees service categories and services created in Back Office.

The connected Neon account currently exposes a project named `neon-camel-diamond`, not an identifiable Project Genesis database. Therefore this migration has not been applied and no Neon data has been changed by this commit.
