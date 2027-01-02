# Salon De Styles Windows desktop

The desktop application runs its interface and business API locally. Normal login, catalogue, cashier sessions, orders and payments are stored in an application-owned SQLite database under Electron's per-user `userData` directory. The desktop path does not proxy requests to Vercel and does not require Neon or an internet connection for these implemented local workflows.

## First launch

A fresh local database creates a temporary owner account:

- User: Salon Administrator
- Initial PIN: `1`

Change this PIN immediately after first sign-in using the owner PIN management workflow. Staff PINs are stored as salted scrypt hashes. The database is private to the current Windows user profile; it is not the ZeusPOS database.

## Local data

The local database file is:

`%APPDATA%\Salon De Styles\salon-de-styles.sqlite`

The exact parent folder is controlled by Electron's `app.getPath("userData")`. Keep regular backups of this file. Do not delete it when reinstalling or updating the application.

## Implemented local workflows

- Local SQLite database initialization, schema migrations and on-disk persistence.
- Local owner/staff authentication, salted scrypt PIN hashes, HttpOnly session cookies, PIN-change enforcement, failed-attempt lockout and role/permission checks.
- Employee creation, role changes, activation/deactivation, PIN assignment/revocation and function permissions.
- Service categories, services, stylists and retail product catalogue management.
- Cashier session open/close, opening float, cash-in/cash-out, expected cash, closing count, over/short calculation and closeout gate.
- Order creation, customer assignment, line snapshots, split and combined unpaid orders, split tender payments, recorded refunds with refundable-balance limits, and unpaid-order void protection.
- Customer records and settled-sale visit/spend history.
- Appointment booking, stylist conflict checks and appointment status updates.
- Employee time clock.
- Retail stock deduction/restoration and separate consumable inventory movement ledger.
- Stylist commission rules, commission accrual after full payment, proportional refund reversals and capped commission payouts.
- Local Owner Dashboard analytics and CSV export, reports, payment-method summaries, cashier summaries and audit events.
- Native Windows save/open dialogs for database backup and integrity-checked restore.
- Automated tests covering local server routing, authentication, owner protection, lockout, sales, payments, cashier reconciliation, refunds, inventory, appointments, customer history, commissions and backup/restore.

## Remaining release gates

The local foundation is not yet a claim of production readiness. Before live salon use, verify these remaining items:

- Complete the current Windows CI run: automated tests, JavaScript syntax checks and NSIS installer packaging must all pass.
- Install the resulting installer on the target Windows machine and verify first-run owner login with temporary PIN `1`, mandatory PIN change, logout and offline relogin.
- Perform an end-to-end salon acceptance run: create staff, services and stylists; open a cashier shift; create and split-tender a sale; print a receipt; record cash movements; reconcile and close the shift; verify reports and audit history.
- Test backup, restore and reopening the restored database on the target machine.
- Validate the actual receipt printer, paper width, cutter and any cash-drawer kick hardware. Current receipt printing uses the Windows/browser print flow; physical drawer kick is not implemented.
- Mobile-money and card payments are currently recorded manually. Do not treat them as provider-integrated or automatically verified.
- Owner-only gift-card issuance and unused-card disabling, one-way hashed code storage, masked balance listing and cashier redemption are implemented locally. Gift-card codes are displayed only once at issuance. Test redemption and insufficient-balance rejection before live acceptance.
- A single workstation owns its local SQLite file. Multi-terminal shared database access/synchronization is not implemented; do not share the SQLite file over a network drive.
- If the salon needs a data migration from ZeusPOS, perform a separate authorized export/import with record counts, financial reconciliation and a verified backup. The schema inventory alone is not a migration.

## Dependency security status

The validated release uses Electron 45.8.3 and electron-builder 26.18.1. The latest audit reports **zero production dependency advisories**. The full development/build tool tree still reports one high and seven moderate advisories, including a `tar` advisory in electron-builder's build-time dependency tree. These packages are not shipped as application runtime dependencies. Do not force an incompatible `tar` major override or downgrade electron-builder merely to silence the audit; keep the toolchain updated and retest when upstream releases a compatible fix. CI now fails if the production-only audit reports any advisory.

## Data protection

The local database is private to the current Windows user profile. Keep regular backups and do not delete the user-data folder during updates or reinstallations. The ZeusPOS database remains a read-only workflow reference; no Zeus credentials, password values or production records are copied into this local database.

## Build and test on Windows

Run from the repository root in PowerShell:

```powershell
npm install
npm test
npm run desktop:dist:win
```

The Windows installer is written to `release\`. Keep the previous installer until the replacement is installed and verified.


## Approved interface and Windows installer icon

The desktop reception interface uses the approved soft salon-plum palette while retaining the existing ZeusPOS-inspired menu geometry and workflow placement. The Windows icon asset includes a 256px image so electron-builder can package it. The current icon is a plum Salon De Styles monogram; replace it with the salon's supplied final logo artwork if a different master logo is required.


## Continuous Windows release validation

Every push to `desktop/salon-de-styles-firebird-migration` is configured to run the Windows desktop validation workflow automatically. The workflow installs dependencies, runs the automated test suite and syntax checks, builds the x64 NSIS installer, and uploads the installer as a GitHub Actions artifact. A release is not considered accepted until that Windows workflow succeeds and the resulting installer has been tested on a Windows workstation.


## 0.4.4 release candidate

The approved warm-ivory page background (`#F7F6F2`) is applied without changing the existing menu tile arrangement, panel surfaces, gold borders, button styling or panel contents. Cashier-state and administrator-elevation changes remain separate acceptance items and must not be represented as complete until their tests pass.
