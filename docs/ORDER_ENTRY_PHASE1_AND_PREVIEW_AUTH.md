# Genesis Live Dashboard Preview Authentication + Salon Order Entry Phase 1

**Date:** 2026-12-03  
**Branch:** `genesis/locked-baseline-2026-12-03`  
**Latest Preview commit:** `71830ca6f9e4f24ff1079c8b785631c3f0e843a9`  
**Preview URL:** https://project-genesis-dashboard-o8kotdw3o-kayz6.vercel.app

## Owner Dashboard authentication diagnosis

The Preview runtime error was confirmed by Vercel runtime error aggregation:

`Genesis authentication error: Missing server secret: GENESIS_PIN_FINGERPRINT_KEY`

The secret existed but was scoped to the older `phase2/database-foundation` Preview branch, so the active locked-baseline deployment could not read it.

Action taken:
- Reassigned the existing Preview-only `GENESIS_PIN_FINGERPRINT_KEY` environment variable to `genesis/locked-baseline-2026-12-03`.
- Preserved the existing secret value and existing PIN fingerprints.
- Kept the Production HMAC key separate and unchanged.
- The Preview database URL remains the existing Preview-only Neon connection; no database or employee rows were changed.
- A new Preview deployment completed as READY after the environment and code changes.

Verification:
- The latest deployment is READY.
- Vercel runtime error aggregation showed no new runtime errors in the five minutes following deployment.
- The earlier missing-secret errors were attached to the previous deployment.
- A real browser login using the owner's PIN still needs user-side confirmation; no PIN was requested or exposed during this repair.

## Order Entry Phase 1

Updated:
- `pos.html`: replaced the old sample-service order page with the two-zone salon layout, fixed-size group/service tiles, add-on strip placeholder, ticket panel, totals and working back navigation. Existing gold/black styling is preserved.
- `pos-live.js`: removed hard-coded sample service tiles and renders service groups/categories and active services from the authenticated POS bootstrap API. Service taps add the selected database service to the ticket. Quantity, stylist selection and line removal continue to work.

Data source:
- `GET /api/pos?action=bootstrap` reads `service_categories`, `services`, `stylists`, cashier session and settings from the server.
- No demo rows or seed data were added.
- If no groups/services exist, the page shows the requested empty state and an Owner/Manager route to Back Office.
- Existing database schema does not currently expose group/service images or add-on catalogue rows in this bootstrap response. The tile uses a first-letter/service glyph until those Back Office data fields and API support are added in a later phase.

## Current scope / remaining phases

1. Layout and live groups/services — implemented in Preview.
2. Ticket panel and totals — existing live ticket operations retained and fitted to the new panel; further customer/type details remain.
3. Add-ons and salon stylist rules — not yet implemented.
4. Action controls, save/recall/cancel/exit — existing save and recall routes retained; full flow validation remains.
5. Settlement/payment workflow and audit/permissions — existing server endpoints retained; needs end-to-end validation and remaining UI wiring.

Production has not been promoted or modified.
