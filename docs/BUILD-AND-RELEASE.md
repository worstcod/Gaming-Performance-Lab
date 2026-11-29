# Build and Release Guide

## Prerequisites

- Node.js 22+ (tested on Node 24.15.0)
- npm 10+
- Windows 10/11 x64 for Windows packaging (or GitHub Actions `windows-latest`)

## Development & Test Commands

```bash
npm install
npm run build        # Typecheck (tsc --noEmit) + Vite renderer/main/preload build
npm test             # Vitest unit & SQLite integration tests
npx playwright test  # Electron end-to-end launch & persistence tests
```

> **Note:** When running Electron or Playwright from an IDE terminal that sets `ELECTRON_RUN_AS_NODE=1`, clear that environment variable (`Remove-Item Env:ELECTRON_RUN_AS_NODE` in PowerShell) before launching Electron directly.

## Windows Packaging

```bash
npm run package:win
```

Generated artifacts in `release/`:
- **NSIS Installer:** `release/Gaming Performance Lab-1.0.0-x64-nsis.exe`
  - Interactive directory selection, Desktop & Start Menu shortcuts, uninstaller preserving `userData` (`deleteAppDataOnUninstall: false`).
- **Portable Executable:** `release/Gaming Performance Lab-1.0.0-portable-x64.exe`
  - Single-file launch without installation; stores database in `%APPDATA%\Gaming Performance Lab\` (never inside temporary extraction paths) or `--data-dir=<path>`.

## GitHub Release Automation

Pushing a tag matching `v*` (e.g., `git tag v1.0.0 && git push origin v1.0.0`) triggers `.github/workflows/windows-release.yml` on `windows-latest`, running typecheck, unit/integration/E2E tests, `npm run package:win`, and publishing the `.exe` artifacts to the GitHub Release.
