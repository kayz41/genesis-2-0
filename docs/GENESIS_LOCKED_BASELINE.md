# Genesis — Locked Project Baseline
**Recorded:** 2026-12-03  
**Repository:** `kayz41/project-genesis.`  
**Baseline branch:** `main`  
**Baseline commit:** `759bdb683639d7afede24d1de5fb6ddbd55168cd`  
**Vercel project:** `project-genesis-dashboard`  
**Production domain:** https://project-genesis-dashboard.vercel.app/

## 1. Change-control rule
Treat the current implementation at the baseline commit as the approved visual and functional reference. Do not redesign, restyle, rename, remove, or rearrange existing screens unless the owner explicitly asks. A bug fix may change only the smallest necessary code area and must preserve the existing appearance and behavior elsewhere. No broad refactors or speculative changes.

## 2. Locked surfaces
- Genesis Main Menu: layout, tile placement, icons, labels, colors, sizing and interactions.
- Genesis gold-and-black visual system: preserve the existing palette, borders, typography, tile style and spacing.
- Order Entry: preserve its approved overall design; only implement the explicitly requested salon-specific arrangement and behavior when authorized.
- Genesis Live / Owner Dashboard: preserve its layout, sidebar, cards, charts and navigation; only fix explicitly reported behavior and connect real data when authorized.
- Separation of products: Genesis POS and Genesis Live Dashboard remain independently accessible; linking data does not mean redirecting one product into the other.
- Existing routes, authentication flows and navigation are not to be replaced as part of unrelated work.

## 3. Explicitly approved next work (in priority order)
1. Preserve independent POS and Live Dashboard access and resolve the dashboard navigation/frozen-click issue without changing its design.
2. Implement the salon Order Entry layout and workflow from the owner's approved brief: service-group tiles, service/product tiles, add-on strip, stylist assignment, ticket panel, save/recall/cancel/settle, payments, permissions and audit events.
3. Complete Back Office modules from the owner's supplied specification, only after the owner-requested preceding work is complete. Back Office must retain the gold/black style and must not change the Main Menu.
4. Connect approved POS, Back Office and dashboard functions through authenticated server-side APIs and Neon Postgres. Never expose database credentials to the browser. Do not seed fake business records.

## 4. Back Office requirements source
Use the owner's supplied file **Pasted text.txt** as the detailed Back Office requirements. It specifies seven tabs:
- General settings
- Store settings
- Station settings
- Printing
- Customer display
- Payment setup
- Service queue

It also specifies the setup modules, keyboard, store/station/printing/payment settings, Neon persistence, Owner/Manager authorization and audit logging. Preserve its wording and requirements; do not silently omit modules or mark unfinished controls as complete.

## 5. Source-of-truth map observed at baseline
- `index.html`: Vercel root / management dashboard.
- `pos.html`: companion Genesis Reception POS and Main Menu.
- `db/schema.sql`: current SQL schema draft; verify target Neon branch and migration status before applying.
- `api/`: serverless API source; inspect the actual files before editing or deploying.
- `docs/PHASE3_AUTH_BACKEND.md`: authentication backend notes.
- `docs/PHASE2_PREVIEW_RUNBOOK.md`: known limitations and operational notes.

## 6. Data and safety rules
- No fabricated sales, staff, services, customers, payments, or operational status.
- Empty salon starts empty; use truthful zero/empty states.
- Never run a database migration against Production as a convenience. Confirm the intended Neon branch and inspect the exact migration first.
- Never delete or overwrite existing records unless the owner specifically requests that exact destructive operation.
- Passwords/PINs must be hashed server-side; authorization must be enforced on the server.
- Keep secrets out of HTML, browser JavaScript, Git commits and user-visible logs.
- Test on a Preview deployment and non-production database before promoting.

## 7. Backup and deployment discipline
- `backup/genesis-locked-baseline-2026-12-03` is a separate backup branch pointing to baseline commit `759bdb683639d7afede24d1de5fb6ddbd55168cd`.
- Work on a separate feature branch. Do not push unreviewed work to `main`.
- Before any approved production release, record the commit, Preview test result, migration state and rollback point.
- A complete source backup should be downloaded from GitHub as a ZIP archive (one file containing the repository). This Markdown file is the change-control record, not a substitute for the source archive or database backup.

## 8. Baseline deployment facts
At the time this record was created, Vercel reported the production deployment as READY and connected to GitHub `main`. The project has custom-domain SSO protection configured for non-custom deployment domains. These are observations, not a guarantee of application correctness.

## 9. Completion reporting standard
For each completed milestone, record:
- What is complete and what remains.
- Exact files changed.
- How it was tested and the actual result.
- Database migration status and target branch.
- Preview deployment URL and status, if deployed.
- Next authorized milestone.

**No milestone is complete merely because UI markup exists.** A function is complete only when its interaction, server authorization, persistence and error/empty states have been tested end-to-end.
