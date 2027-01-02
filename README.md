# Salon De Styles — Windows desktop POS

Salon De Styles is an independently developed salon point-of-sale and business-management application. The Windows desktop edition runs its interface and business API locally and stores operational records in an application-owned SQLite database. Normal implemented local workflows do not require Vercel, Neon, or an internet connection.

## Current desktop implementation

**Version 0.4.5** uses the approved Genesis POS Midnight Blue background `#0F1F4D` across the desktop application, including internal screens and the Electron window. The existing black-and-gold panels, buttons, borders, logo, text treatment, animations and reference home-screen tile positions are retained. The 0.4.5 Windows installer is attached to the stable release linked below. This visual release does not by itself certify the application for live salon operations.

The desktop branch is `desktop/salon-de-styles-firebird-migration`. The Windows x64 installer is built by GitHub Actions and published to the stable [Salon De Styles latest Windows installer release](https://github.com/kayz41/genesis-2-0/releases/tag/salon-de-styles-latest).

Implemented local workflows include:

- Owner and staff PIN authentication, salted scrypt hashes, sessions, lockout, mandatory first-owner PIN change, role and permission checks.
- Back Office catalogue management for service categories, services, stylists, employees, products, salon settings and system settings.
- Reception orders, customer assignment, discounts, split/combine orders, split-tender payments, refunds, void protection and audit events.
- Cashier sessions, opening float, cash-in/cash-out, closing counts and over/short reconciliation.
- Customer records and visit/spend history, appointments with stylist conflict checks, employee time clock.
- Retail stock and consumable inventory ledgers.
- Stylist commission rules, accruals, refund reversals and commission payouts.
- Owner reporting, dashboard analytics and CSV export.
- Local database backup and integrity-checked restore.

See [desktop operations and release gates](./desktop/README.md) for the full implementation description and acceptance checklist.

## Not yet certified for live salon operations

A successful automated test and installer build do not equal operational certification. The following remain open release gates:

- Physical installation, first-run PIN change, offline sign-in and end-to-end acceptance on the salon's Windows workstation.
- Actual receipt-printer configuration, paper width and cutter verification. Physical cash-drawer kick hardware is not implemented.
- MTN Mobile Money, Airtel Money and card-provider integrations. These payment methods are currently recorded manually and are not provider-verified.
- Owner-controlled gift-card issuance, hashed code storage, masked balance history and cashier redemption are implemented locally; gift-card value is stored as salon liability and redemption is recorded against sales. The code is displayed once at issuance and must be kept securely.
- Multi-terminal shared records and synchronization are not implemented. Do not put the SQLite database on a network share.
- A verified migration from ZeusPOS, including record counts and financial reconciliation, has not been performed.

The current desktop database is SQLite. The inspected ZeusPOS Firebird database is a workflow/schema reference only; no Zeus credentials or live business records are copied into the desktop database.

## Release and validation

GitHub Actions performs automated tests, dependency audit checks, desktop JavaScript syntax checks and Windows NSIS packaging. The permanent release asset is updated after a successful Windows release workflow. The full development/build dependency tree may still report advisories; the latest recorded production-only dependency audit is clean.

Keep regular backups of the local database at:

`%APPDATA%\\Salon De Styles\\salon-de-styles.sqlite`

Do not delete the user-data folder when updating or reinstalling. Keep the previous installer until the replacement has been installed and verified.

## Development

From the repository root on Windows:

```powershell
npm install
npm test
npm run desktop:dist:win
```

The installer is written to `release\\`.


## 0.4.5 visual direction

The approved system background is Midnight Blue `#0F1F4D`. The existing desktop home-screen grid, panel placement, dimensions, button styling, gold borders, logo, typography, animations, and panel contents are intentionally unchanged. No database schema or production data changes are included in this visual update.


## Midnight Blue visual change record — 2 January 2027 (East Africa Time)

- 15:49–15:52 — Colour options compared and recorded; owner selected Midnight Blue.
- 16:05 — Source commit applied the Midnight Blue `#0F1F4D` background, restored the reference home-screen tile positions, and retained the black-and-gold panel styling.
- 16:05 — Electron BrowserWindow background set to `#0F1F4D` so the desktop shell matches the application.
- 16:19 — GitHub Actions Windows validation completed successfully: dependency install/security inspection, automated tests, JavaScript syntax check, Windows NSIS installer build and artifact upload.
- 16:19 — Pull request #12 merged into the desktop branch. It also includes the separately audited administrator elevation work requested earlier; no production database or production data changes were made.

The exact colour and UI source can be reviewed in `pos.html` and `desktop/main.cjs`. The automated CI result is linked from the repository Actions tab. A CI pass confirms the tested build and automated checks; it is not a substitute for an on-device visual inspection or real-salon operational certification.
