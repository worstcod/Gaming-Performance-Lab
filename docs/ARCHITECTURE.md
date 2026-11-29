# Architecture Documentation

## 1. Process Model & Security Boundaries

Gaming Performance Lab follows the strict Electron security architecture:

- **Main Process (`electron/main/`)**: Owns application lifecycle, single-instance lock, window creation, SQLite connection, migrations, repositories, and backup/file dialogs.
- **Preload Bridge (`electron/preload/index.ts`)**: Exposes a narrow, strongly typed `window.gplApi` surface via `contextBridge.exposeInMainWorld`.
- **Renderer Process (`src/`)**: Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, and strict Content Security Policy. It has zero direct Node.js, filesystem, or SQLite access.
- **IPC Validation (`electron/ipc/handlers.ts`)**: Every IPC channel is explicitly allowlisted in `IPC_CHANNELS` and validated using Zod schemas (`src/types/ipc.ts`) before reaching repositories.

## 2. Layered Application Architecture

1. **Presentation Layer (`src/pages/`, `src/features/`, `src/components/`, `src/layouts/`)**: Dark scientific UI, Recharts visualizations, and interactive `requestAnimationFrame` assessment arenas.
2. **Application Orchestration (`src/app/AppContext.tsx`)**: Coordinates profile switching, assessment lifecycle, diagnostic regeneration, training plan updates, and exports.
3. **Input & Event Processing (`src/core/input-engine/eventRecorder.ts`)**: Records `performance.now()` monotonic timestamps, buffers events, flushes in configurable batches (`eventFlushBatchSize`), and computes spatial trajectory kinematics outside React state loops.
4. **Assessment Engine (`src/core/assessment-engine/exerciseRegistry.ts`, `src/features/assessment/AssessmentRunner.tsx`)**: Shared 12-stage lifecycle (`intro -> practice -> countdown -> running -> completed/interrupted`) with focus-loss, visibility, resize, and Escape interruption guards.
5. **Analytics & Scoring Engine (`src/core/analytics-engine/`)**: Pure TypeScript metric calculators, anticipatory filtering, SDT `d'`, dual-task costs, and transparent domain/integrated scoring.
6. **Diagnostic Engine (`src/core/diagnostic-engine/diagnosticEngine.ts`)**: Rule-based bottleneck classifier across 11 failure categories with documented confidence rules.
7. **Training & Benchmarking Engines (`src/core/training-engine/`, `src/core/benchmarking/`)**: Personalized plan generator, multi-session adaptive difficulty controller, session comparison, and retention/transfer evaluator.
8. **Persistence Layer (`electron/database/`, `electron/services/`)**: Versioned SQLite migrations, normalized tables, transactions, atomic disk writes, and backup/import/export services.

## 3. Technology Choice Note: SQLite via `sql.js`

SQLite is executed in the Electron Main process via `sql.js` (SQLite 3 compiled to WebAssembly) with `PRAGMA foreign_keys = ON`, transactional `SAVEPOINT` support, and atomic `temp-file + rename` disk persistence. This avoids native C++ ABI rebuild mismatches on Windows machines lacking MSVC build tools while preserving full relational SQLite semantics across Electron Main and Vitest integration tests.
