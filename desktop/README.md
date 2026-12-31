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

## Implemented local foundation

- Local SQLite database initialization and persistence.
- Local owner authentication, salted PIN hashes, session cookies and role-based access checks.
- Employee creation and access updates through the local owner API.
- Service categories, services, retail product catalogue and stylist catalogue management.
- Cashier session open/close.
- Order creation, line snapshots, split tender payments, recorded refunds with refundable-balance limits, and unpaid-order void protection.
- Local reports and audit events.
- Customer records linked to sales for visit history, appointment booking with stylist-conflict checks, employee time clock, consumable inventory and retail stock adjustments.
- Cashier opening float, cash-in/cash-out movements, expected-versus-counted closing reconciliation, payout ledger and closeout gate.
- Stylist commission rules, earned commission ledger, proportional refund reversals and capped commission payouts.
- Native Windows save/open dialogs for database backup and integrity-checked restore.
- Automated tests for fresh owner login and core offline POS transaction flow.

## Not yet production-complete

This milestone is the local foundation, not a declaration that every salon workflow is complete. The following still require implementation and acceptance testing before live use:

- Refund and payout screens, reconciliation with opening/closing cash amounts.
- Inventory management screens and stock movement controls.
- Customer profiles and appointments/scheduling screens.
- Commission calculations and commission ledger.
- Native printer discovery, drawer kick and real payment-provider integrations.
- Verified backup/restore workflow and disaster-recovery test.
- PIN attempt throttling/lockout policy, richer session-expiry UX and role-specific acceptance testing.
- Windows installer build, clean-machine installation and offline acceptance tests.

The ZeusPOS database remains a read-only workflow reference. No Zeus credentials, password values, or production records are copied into this local database.

## Build and test on Windows

Run from the repository root in PowerShell:

```powershell
npm install
npm test
npm run desktop:dist:win
```

The Windows installer is written to `release\`. Keep the previous installer until the replacement is installed and verified.
