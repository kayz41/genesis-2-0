# Project Genesis Desktop (Windows)

The desktop client currently packages the existing Genesis Reception POS in a secure Electron window. The UI and authenticated API remain hosted by the Genesis Vercel application; Neon remains the shared database.

## Requirements

- Windows 10/11 x64
- Node.js 20 or newer
- npm

## Run locally

```powershell
npm install
$env:GENESIS_APP_URL = "https://genesis-2-0-lac.vercel.app/pos.html"
npm run desktop
```

## Build the Windows installer

```powershell
npm install
npm run desktop:dist:win
```

The NSIS installer is written to `release/`. It installs Project Genesis and creates Start Menu and optional desktop shortcuts.

## Configuration

Set `GENESIS_APP_URL` before launching to point the desktop shell at a verified Genesis deployment. The shell only permits navigation within that HTTPS origin. Links to other websites open in the system browser.

## Current boundary

This is the first desktop packaging milestone, not offline mode. It requires an internet connection and the hosted Genesis API. Local encrypted storage, offline order capture, sync conflict handling, auto-update, and native printer integration remain separate milestones and must be implemented and tested before offline/production claims.
