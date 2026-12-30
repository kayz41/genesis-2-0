# Project Genesis Windows desktop

The Electron application now serves the Reception POS files from the installed application on a loopback-only local HTTP server. This means the POS interface itself is packaged with the Windows application instead of being loaded from a remote website.

## Backend connectivity

At this milestone, authenticated API requests under `/api/*` are securely proxied from the local app to the configured Genesis HTTPS backend. The backend remains responsible for authorization, sessions, and Neon database access. An internet connection is therefore still required for live data and transactions.

The default backend is the Genesis Preview project. It is for development and validation only:

`https://genesis-preview-xi.vercel.app`

Set `GENESIS_APP_URL` to another trusted Genesis backend origin when testing a separate environment. Do not put database credentials in the desktop application.

## Current limitations

- Offline transaction storage and synchronization are not implemented yet.
- Receipt printing currently uses the existing POS/browser print flow; native printer discovery is a later milestone.
- Payment provider integrations must be validated against real provider credentials before production use.
- The production Neon branch must be provisioned with the Genesis schema and configured safely before the desktop app is used for live salon operations.

## Build

```powershell
npm install
npm test
npm run desktop
npm run desktop:dist:win
```
