# Project Genesis — Salon de Styles

**Project Genesis** is an independently developed point-of-sale (POS) and business-management system for Salon de Styles. Its purpose is to help reception staff record services and payments, support cashier sessions, print customer receipts, and give management a clear view of salon performance.

> **Current release:** Genesis Dashboard Preview (design and workflow prototype)  
> **Status:** Early development — demonstration data only. Not approved for live financial operations.

## Product vision

Build a reliable, easy-to-use salon operations platform in small, testable releases. The first priority is a dependable reception workflow; management reporting and integrations will grow around it.

## What this preview demonstrates

- A management dashboard with sales, order, average-ticket and cashier-session indicators
- Visual sales trends, service mix, payment mix and barber performance
- Recent activity and transaction views
- Date-range controls, navigation, transaction search and CSV export
- Responsive layout for desktop, tablet and phone

**All numbers and transactions shown in the dashboard are illustrative sample data.** They are not connected to Salon de Styles' real sales, staff, payment providers, printer, or database. The preview stores no real business records.

## Planned POS workflow

1. A staff member opens a cashier session and signs in with their own account.
2. Reception selects services, assigns the actual barber name, and enters quantity.
3. Reception chooses the payment method and presses **Save and New**.
4. The order is saved and the receipt is presented for printing before the service begins. Extra copies are marked **DUPLICATE**.
5. The staff member remains signed in until **Cashier Out**. Cashier Out confirms closure, prints the session and business-day summaries, and signs the staff member out.

## Version roadmap

### V1.0 — Proof of concept
- Confirmed initial login and order-entry flow in a local browser prototype.
- Demonstrated men's and children's haircut services and sample barber assignment.

### V1.1 — Reception and management preview
- Replace generic barber labels with editable barber names.
- Add administrator-authorized VOID with a mandatory reason and audit history.
- Make Save and New a single order-saving action followed by receipt printing.
- Add a branded Cashier Out summary.
- Develop the management dashboard interface.

### Later releases
- Secure accounts and role-based administrator controls
- Persistent database, automated backups and audit history
- Reliable cashier-session and day-close reporting
- Real thermal-printer integration after the printer model is confirmed
- Verified mobile-money reconciliation and provider integrations
- Offline-first reception and safe synchronization
- Remote management access with appropriate authentication and access controls

## Design principles

- Small releases, tested before expansion
- Clear and auditable financial records
- Individual staff accounts; no shared cashier identity
- Protect paid orders and require authorized, reasoned corrections
- Do not claim a payment is verified unless the provider confirms it
- Keep customer and business information private

## Technology direction

The current dashboard preview is a static web interface. It is not yet the production POS architecture. The production system will require a secure application backend, a transactional database, server-side authorization, validated reporting, backup/restore procedures, and tested printer/payment integrations.

## Security and data warning

Do not enter real customer details, staff credentials, payment references, or financial records into this preview. Browser-only demo controls are not security controls. Administrator PIN checks, where prototyped, must be replaced by server-side authentication and authorization before operational use.

## Development workflow

- Keep the repository private while the product is being developed.
- Commit each tested milestone with a clear message.
- Use version tags for stable releases.
- Record decisions and test outcomes in project documentation.
- Never copy proprietary ZeusPOS code, assets, or protected materials; Project Genesis is an independent implementation.

## Project status

This repository is the source of truth for Project Genesis. The live dashboard preview is a design/demo surface only; it must not be mistaken for the operational salon POS.


## Reception POS design prototype

Open **[Reception POS](./pos.html)** for the companion front-desk workflow design. It includes:
- Staff sign-in and cashier session start
- Main Menu with session totals
- Order Entry with service, barber, quantity and payment method
- One **Save and New** action that saves the order and opens receipt printing
- Original and duplicate receipt copy labels
- Administrator PIN + mandatory reason for VOID actions
- Editable barber names in Back Office
- Cashier Out with cashier-session and whole-day summary layouts

This is a clickable front-end design prototype only. Its demo PINs and browser-held records are not secure, durable, or suitable for real operations. The reception POS and management dashboard are not yet connected to a shared database. The next phase is to finish reviewing and approving the screens, then design the secure backend and connect both interfaces.


## Phase 3 — server-side authentication foundation

The Phase 2 branch now includes a server-side staff authentication API and an owner-only employee/PIN administration API. PINs are owner-selected, salted and hashed on the server; PIN values are not exposed by employee-list responses. The owner can create staff accounts, assign/reset/revoke staff PINs, update roles and permissions, and reset the owner's own PIN. Login-attempt rate limiting and automatic lockout are intentionally not implemented, per the owner's explicit decision.

See [Phase 3 authentication backend](./docs/PHASE3_AUTH_BACKEND.md) for the Preview-only environment requirements and migration procedure.

**Important:** the Reception POS screen is not yet connected to these APIs. The authentication schema migration is committed but unapplied. The current browser demo remains unsuitable for real staff credentials or live transactions. No Production database or deployment has been changed.

## Public demonstrations

The following browser demonstrations use fictional sample data and do not connect to salon records. They are intended for interface review only; operational actions such as cashier sign-in, order creation, settlement, and record changes are disabled.

- [Owner Dashboard — public read-only demo](https://genesis-preview-xi.vercel.app/genesis-dashboard-public-demo.html)
- [Reception POS — public read-only demo](https://genesis-preview-xi.vercel.app/genesis-pos-public-demo.html)

The live owner dashboard and operational POS authentication remain separate and protected. The public demonstration must never be used for real customer information, payments, or salon operations.
