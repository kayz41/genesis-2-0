# ZeusPOS 5.0 reference map for Genesis

## Source inspected

The supplied `ZeusPOS5.0 (2).zip` contains a Windows WPF/.NET desktop application (`ZeusPOS.exe`), its business/data assemblies, UI resources, a Firebird database file (`Database/ZEUSPOS5.FDB`), and Firebird server binaries. The application configuration targets .NET Framework 4.6.2.

The bundled database reports on-disk structure 11.2. The available inspection utility in this build environment is Firebird 4.0, which cannot open ODS 11.2. Therefore this map is based on application resource names, embedded UI resource identifiers, assembly strings, and the supplied configuration—not on a successful query of the database's table data. Do not treat the archive's sample database as Genesis production data.

## Zeus operational workspace evidenced by the application

- Dine-in/table workflow and table layout.
- Order entry, open orders, recall, paid orders, and order search.
- Split order and combine orders.
- Void/cancel order workflows with reason/logging.
- Refund workflow.
- Cashier in/out and cashier management/closing reports.
- Payouts and open cash-drawer log.
- Gift-card issue, lookup, balance, redemption, and payment.
- Employee time cards, clock-in and clock-out.
- Customer management.
- Driver/delivery management and delivery status.
- Operational reports.

Relevant embedded view resources include `views/operation/dinein.baml`, `orderentry.baml`, `recall.baml`, `managecashier.baml`, `manageordersplit.baml`, `managecombineorder.baml`, `manageordervoid.baml`, `managerefund.baml`, `managepayout.baml`, `managegiftcard.baml`, `timecard.baml`, `customers.baml`, `managedrivers.baml`, and `managereports.baml`.

## Zeus Back Office / configuration evidenced by the application

- Employee setup and access permissions.
- Item/service catalogue setup.
- Category and group setup.
- Menu options/modifiers.
- Tax, discount, surcharge, and currency setup.
- Table groups and station configuration.
- Credit-card processing configuration.
- Backup and restore.
- Import/export.
- Item quantity adjustment and restock workflows.
- Alerts, notes, rules/actions, tag printing, and quick item search.

Relevant embedded resources include `views/backoffice.baml` and the `views/systemsetup/` resources for backup/restore, credit-card setup, import/export, item quantity adjustment, alerts, category, currency, discount, employee, group, item, menu options, notes, surcharge, table groups, tax, station control, tag printing, and database wipe controls.

## Peripheral and receipt workflows evidenced

The package includes customer-display resources, auxiliary-printer receipt setup, receipt layout resources, kitchen coordination strings, cash-drawer assets, printer assets, and DYMO label libraries. These are evidence of supported desktop capabilities in Zeus, not proof that Genesis currently has the same hardware integrations.

## Payment methods and external integrations evidenced

The Zeus application contains payment labels and workflows for cash, check, credit card, debit card, and gift card. Its configuration references MerchantWare payment/gift-card/reporting services and PCEFTPOS libraries. Genesis currently has its own payment model and local/manual recording paths; do not represent Zeus gateway integrations as already connected to Genesis.

## Genesis implementation mapping

Genesis is a salon system, so preserve the business domain while borrowing Zeus's operational patterns:

| Zeus concept | Genesis equivalent / implementation direction |
| --- | --- |
| Item, category, group, menu options | Services, service categories, add-ons/modifiers |
| Employee and permissions | Reception/admin accounts, role permissions |
| Dine-in table / station | Reception station, salon chair/workstation, room |
| Order entry / recall / paid orders | Reception ticket creation, recall, settlement |
| Split / combine order | Split and combine salon tickets |
| Void / refund / payout | Audited voids, refunds, cash payouts |
| Cashier in/out and closing | Cashier sessions, closeout and reconciliation |
| Gift card | Gift-card issue, balance, redemption |
| Time card | Staff clock-in/out and time records |
| Customers | Salon client profiles and visit history |
| Reports | Sales, service mix, staff performance, payments, closeout |
| Item quantity / restock | Only if Genesis has a real stock model; do not invent stock data |
| Printer / receipt / customer display | Configurable salon receipt and supported browser/thermal print path |

## Build guardrails

1. Keep the existing Genesis charcoal/gold visual identity and current database/business model.
2. Use Zeus as a workflow reference, not as a reason to turn a salon into a restaurant POS.
3. Preserve existing Genesis features and route/module names unless a verified defect requires a focused change.
4. Keep the work dashboard-first, then reception POS, then the remaining Back Office and operational modules.
5. Do not claim hardware, mobile-money, card-gateway, or printer integrations are live unless a real integration has been configured and tested.
6. Do not copy credentials or connection strings from the supplied Zeus configuration into Genesis, source control, or documentation.
7. Do not import the Zeus Firebird database into Genesis. The schemas and business domains differ, and the supplied database could not be inspected with the available Firebird 4.0 utility.
