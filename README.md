# Gaming Performance Lab

**Gaming Performance Lab** is a local-first, offline-capable Windows desktop application for scientific gaming performance assessment, perception-to-action diagnostics, personalized adaptive training, and retention/transfer evaluation. Initially tailored for FPS (First-Person Shooter) gamers, its assessment and scoring engines are decoupled from game-specific content so additional genres can be configured cleanly.

## Key Capabilities

- **Player Management & Isolation:** Multiple local player profiles with isolated history, baselines, device calibration, and training plans. No online account required.
- **Device & Display Calibration:** Records auto-detected screen resolution/DPR alongside user-entered monitor refresh rate, mouse DPI/polling rate/sensitivity, configurable key bindings, and interactive cursor/frame-cadence/key-recognition checks.
- **8 Assessment Domains (29+ Interactive Tasks):**
  - Mouse Performance (Target Acquisition, Micro-Precision, Multi-Angle Flicking, Dynamic Tracking, Timed Clicking)
  - Keyboard Performance (Recognition, Counter-Strafe Directional Switching, Multi-Key Combinations, Sustained Execution)
  - Visual Perception (Detection, Discrimination, Conjunction Search, Peripheral Awareness, Motion Direction)
  - Reaction Performance (Simple, Choice, Go/No-Go, Anticipatory Coincidence, Multi-Stimulus Priority, Optional Auditory Tone)
  - Cognitive Performance (Sustained Vigilance, Flanker Selective Attention, Divided Attention, Working Memory Span, Task Switching, Stop-Cue Inhibition, Pattern Recognition)
  - Mouse & Keyboard Coordination (3-Phase Dual-Task Cost Protocol + Integrated FPS Combat Scenario)
  - Decision-Making (Multi-Target Prioritization, Conflicting Cues)
  - Consistency & Endurance (Multi-Block Analysis & Post-Error Recovery)
- **Perception-to-Action Diagnostics:** Rule-based offline bottleneck analysis with explicit confidence levels (`low`, `moderate`, `high`), supporting measurements, alternative explanations, and boundaries on what cannot yet be concluded.
- **Personalized Adaptive Training:** Prioritized plans generated from diagnostics, multi-session adaptive difficulty with speed–accuracy trade-off guardrails, and alternate/transfer reassessment forms.
- **Reports & Local Backups:** PDF report generation, validated JSON profile export/import, and local SQLite snapshot backup/restore.

## Technology Stack

- **Desktop:** Electron (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`)
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons
- **Validation:** Zod (at IPC boundaries and JSON import/export)
- **Persistence:** SQLite (`sql.js` WASM engine with atomic file writes & versioned migrations)
- **Testing:** Vitest, Testing Library, Playwright Electron E2E
- **Packaging:** Electron Builder (Windows NSIS Installer & Portable `.exe`)

## Running in Development

```bash
npm install
npm run build
npx electron .
```

Or run the Vite + Electron dev server:

```bash
npm run dev
```

## Testing

```bash
npm test
npx playwright test
```

## Building for Windows

```bash
npm run package:win
```

Outputs are written to `release/`:
- **Windows NSIS Installer:** `release/Gaming Performance Lab-1.0.0-x64-nsis.exe`
- **Windows Portable Executable:** `release/Gaming Performance Lab-1.0.0-portable-x64.exe`

## Data Storage & Privacy

- All data is stored locally in Electron's `userData` directory (`%APPDATA%\Gaming Performance Lab\gpl.sqlite` on Windows) and backups in `%APPDATA%\Gaming Performance Lab\backups\`.
- Portable builds also use `userData` by default so temporary extraction folders never mix with or wipe player data. Pass `--data-dir=<path>` if you want to store data alongside a USB drive.
- Zero cloud accounts, telemetry, external APIs, or global system-wide keylogging.
