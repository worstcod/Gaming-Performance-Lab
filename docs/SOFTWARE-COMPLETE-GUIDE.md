# Gaming Performance Lab — Complete Software Guide, Architecture & Measurement Reference

**Version:** 1.0.0  
**Platform:** Windows x64 Desktop (Local-First, Offline-Capable)  
**Target Audience:** FPS Gamers (with a game-agnostic, modular performance engine)

---

## Table of Contents

1. [Product Purpose & Scientific Philosophy](#1-product-purpose--scientific-philosophy)
2. [System Architecture & Security Model](#2-system-architecture--security-model)
3. [Database Schema, Persistence & Backups](#3-database-schema-persistence--backups)
4. [Complete User Guide (Walkthrough)](#4-complete-user-guide-walkthrough)
5. [Assessment Modules & What Each Task Tests](#5-assessment-modules--what-each-task-tests)
6. [Dedicated 3D FPS Range (Pointer-Lock & cm/360°)](#6-dedicated-3d-fps-range-pointer-lock--cm360)
7. [Complete Metric Reference (What We Measure & Exact Formulas)](#7-complete-metric-reference-what-we-measure--exact-formulas)
8. [Scoring, Provisional Rules & Speed–Accuracy Trade-Offs](#8-scoring-provisional-rules--speedaccuracy-trade-offs)
9. [Perception-to-Action Diagnostic Engine & Confidence Rules](#9-perception-to-action-diagnostic-engine--confidence-rules)
10. [Personalized Training, Adaptive Difficulty, Retention & Transfer](#10-personalized-training-adaptive-difficulty-retention--transfer)
11. [Known Measurement Limitations & Non-Clinical Scope](#11-known-measurement-limitations--non-clinical-scope)
12. [Build, Testing & Windows Release Process](#12-build-testing--windows-release-process)

---

## 1. Product Purpose & Scientific Philosophy

Gaming Performance Lab investigates **how a player converts visual and tactical information into accurate physical action** across mouse, keyboard, visual perception, reaction, cognition, coordination, decision-making, and endurance.

Core engineering and scientific principles:
- **Measurement Before Interpretation:** Raw trial and frame data are persisted before any diagnostic label is generated.
- **Observation vs. Explanation:** Reports separate what was directly measured (`median_rt_ms`, `time_in_zone_pct`, `dual_task_accuracy_cost_pct`) from plausible interpretations, alternative explanations, and what cannot yet be concluded.
- **Speed & Accuracy Joint Evaluation:** Faster responses paired with degraded accuracy are flagged as a *speed–accuracy trade-off (rushing)* rather than rewarded as improvement.
- **Individual Baselines Over Fabricated Norms:** Comparisons prioritize the player's own historical baseline. The platform never invents population percentiles or fake benchmarks.
- **Practiced Gains vs. Transfer:** Alternate-form and unfamiliar integrated transfer tasks test whether improvement generalizes beyond a practiced layout.
- **Non-Clinical Honesty:** This is a gaming performance platform, not a medical or clinical diagnostic tool.

---

## 2. System Architecture & Security Model

Gaming Performance Lab uses a strict three-tier Electron process architecture:

| Layer | Location | Responsibility |
| --- | --- | --- |
| **Electron Main** | `electron/main/`, `electron/ipc/`, `electron/database/`, `electron/services/` | Window lifecycle, single-instance lock, Zod-validated IPC handlers, SQLite connection, migrations, atomic disk flushes, native file dialogs, backups |
| **Preload Bridge** | `electron/preload/index.ts` | Exposes typed `window.gplApi` via `contextBridge.exposeInMainWorld` |
| **Renderer UI** | `src/app/`, `src/features/`, `src/components/`, `src/layouts/` | React 19 UI, Recharts analytics, 2D interactive arenas, isolated 3D Pointer-Lock FPS Range, In-App Help |
| **Core Engines** | `src/core/` | Pure TypeScript input recorder, exercise registry, metric calculator, scoring, benchmarking, diagnostics, and training adaptation |

### Security Configuration
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`
- Strict Content Security Policy (`default-src 'self'`) blocking external network origins and popups.
- No direct Node.js, filesystem, or SQLite access from the renderer; all privileged operations pass through explicitly allowlisted channels (`IPC_CHANNELS`) validated by Zod schemas.

---

## 3. Database Schema, Persistence & Backups

Data is stored locally in **SQLite 3** (`sql.js` WASM engine in the Main process) with `PRAGMA foreign_keys = ON`, savepoint-aware transactions, and atomic `temp-file + rename` disk persistence.

### Storage Paths
- **Database:** `%APPDATA%\Gaming Performance Lab\gpl.sqlite` (or `<custom>\gpl.sqlite` if launched with `--data-dir=<path>`).
- **Backups:** `%APPDATA%\Gaming Performance Lab\backups\gpl-backup-*.sqlite`.
- **Portable Mode Safety:** Even when running the portable `.exe`, user data is written to `userData` (never inside temporary extraction folders) so closing the portable executable never loses data.

### Tables
1. `schema_migrations`: Tracks applied schema versions.
2. `app_settings`: Singleton global settings (active player ID, event flush batch size, default mode).
3. `players`: Local player profiles (genre, game, experience, play frequency, crosshair/target preferences).
4. `device_profiles`: Display, mouse, keyboard, and calibration check results (`ON DELETE CASCADE`).
5. `assessment_sessions`: Session metadata, configuration snapshot, status (`in_progress`, `completed`, `interrupted`, `abandoned`).
6. `assessment_events`: High-resolution `performance.now()` raw event stream written in batches.
7. `assessment_metrics`: Normalized calculated metrics per session with `calculation_version` and `sample_size`.
8. `diagnostic_reports`: Saved findings, confidence levels, and data quality notes.
9. `training_plans`: Personalized exercise lists, rationale, target difficulties, and reassessment counters.
10. `training_sessions`: Completed/interrupted training & 3D Range runs plus adaptive difficulty adjustment records.
11. `progress_snapshots`: Time-series domain and integrated scores.

---

## 4. Complete User Guide (Walkthrough)

1. **First Launch (Onboarding):** Create a local player profile (no account needed), optionally complete device configuration & calibration, and enter the Overview dashboard.
2. **Player Profile & Crosshair Customization:** Switch profiles, edit game preferences, customize your FPS Crosshair (`Cross + Dot`, `Cross`, `Dot`, `Circle`, color, size), target color theme, tactile audio FX, and run **Interactive Calibration** (5-point cursor alignment, frame-cadence Hz check, and key recognition).
3. **2D Assessment Lab:** Filter across 8 domains or launch the **4-Stage FPS Combat Gauntlet**. Every task runs through: *Intro → Optional Practice → 3-2-1 Countdown → Distraction-Free Arena → Post-Session Analysis & Dispersion Map*. Losing window focus, resizing >100px, or pressing `Escape` immediately marks the session `interrupted` so contaminated timings never pollute your baseline.
4. **3D FPS Range (Separate Section):** Enter a true 3D Pointer-Lock shooting range with real game sensitivity conversion (`Valorant`, `CS2`, `Apex Legends`, `Overwatch 2` + `cm/360°` & `eDPI`), completely separate from 2D cursor-space tests.
5. **Training & Reassessment:** Follow your prioritized plan. Difficulty automatically adapts across sessions. After 6 training sessions, run Alternate-Form and Unfamiliar Transfer reassessments to verify genuine skill transfer.
6. **Performance & Diagnostics:** Inspect domain breakdowns, historical trends, session-to-session comparisons, speed–accuracy scatter plots, error distributions, and rule-based Perception-to-Action diagnostic findings.
7. **Reports & Backups:** Export formatted **PDF reports**, export/import validated **JSON player bundles**, and create/restore local **SQLite snapshot backups**.

---

## 5. Assessment Modules & What Each Task Tests (38 2D Tasks + 6 3D Modes = 44 Total)

| Domain | Tasks Included | Primary Constructs Tested |
| --- | --- | --- |
| **Mouse Control** | `mouse_basic_acquisition`, `mouse_precision`, `mouse_precision_alt` (alt), `mouse_flicking`, `mouse_tracking`, `mouse_tracking_alt` (alt), `mouse_clicking` | Fitts's Law acquisition, endpoint error, ballistic overshoot/undershoot, continuous pursuit RMSE, cadence timing |
| **Keyboard** | `keyboard_recognition`, `keyboard_directional`, `keyboard_combinations`, `keyboard_sustained`, `keyboard_counter_strafe` | Keystroke latency, hold duration, opposite-key counter-strafe braking (`time_to_stop_ms`, `premature_moving_shots_pct`), multi-key chords, block stability |
| **Visual Perception** | `visual_detection`, `visual_discrimination`, `visual_search`, `visual_peripheral`, `visual_motion` | Signal detection, feature discrimination, conjunction search, peripheral cue awareness, coherent motion direction |
| **Reaction** | `reaction_simple`, `reaction_choice`, `reaction_go_nogo`, `reaction_anticipatory`, `reaction_multi_stimulus`, `reaction_auditory` (optional) | Simple RT distribution, Hick-Hyman choice RT, motor inhibition, coincidence timing, multi-cue priority, audio RT |
| **Cognitive** | `cognitive_sustained_attention`, `cognitive_selective_attention`, `cognitive_divided_attention`, `cognitive_working_memory`, `cognitive_task_switching`, `cognitive_inhibition`, `cognitive_pattern_recognition` | Vigilance, Eriksen flanker interference, dual-stream attention, visuospatial span, switch cost, stop-signal inhibition, pattern inference |
| **Coordination** | `coordination_dual_task`, `coordination_fps_integrated`, `coordination_moba_kiting`, `coordination_rts_macro`, `coordination_transfer_unfamiliar` (transfer) | Dual-task interference cost, simultaneous strafe/dodge/track/lock combat, MOBA orb-walk kiting & skillshot dodge, RTS box-select + group hotkeys, unfamiliar transfer |
| **Decision-Making** | `decision_target_priority`, `decision_conflicting_cues` | Multi-threat prioritization under changing rules, conflicting cue resolution |
| **Consistency** | `endurance_sustained_block` | 3-block accuracy/RT drift, timing variability, post-error recovery latency |

---

## 6. Dedicated 3D FPS Range (Pointer-Lock & cm/360°)

The **3D Range** section operates in true 3D camera rotation space via the browser/Electron Pointer Lock API (`requestPointerLock()`), isolated from 2D cursor exercises:

- **Yaw/Pitch Camera Conversion:** Raw `movementX` and `movementY` counts are converted to degrees using your chosen game's yaw constant:
  - `Valorant`: `0.07° / count`
  - `CS2 / Source / Apex Legends`: `0.022° / count`
  - `Overwatch 2`: `0.0066° / count`
  - Formula: `Δyaw = movementX × sensitivity × yawConstant`, `Δpitch = movementY × sensitivity × yawConstant`
  - Physical turn distance: `cm/360° = (360 / (DPI × sensitivity × yawConstant)) × 2.54`
- **3D Modes:**
  1. **3D Gridshot (Target Switching):** 3 simultaneous 3D spheres distributed across yaw/pitch/depth; hit one and another spawns immediately to train chaining speed and 3D transition precision.
  2. **3D Strafing Sphere:** Continuous 3D target moving laterally and in depth; measures 3D lock-on % and angular tracking error (`°`).
  3. **3D Head-Level Micro-Flick:** Rapid targets appearing along horizon head-height offsets to train horizontal crosshair placement and micro-corrections.
  4. **3D Corner-Peek & Go/No-Go:** Hostile silhouettes swing from behind 3D corner cover walls while occasional friendly green silhouettes test trigger restraint.
  5. **3D Spray / Recoil Control:** Full-auto hold-to-spray bursts applying deterministic vertical and horizontal recoil kick while pulling down onto the target.
  6. **3D Sensitivity A/B Finder:** Runs 0.85×, 1.00×, and 1.15× sensitivity in three 12s blocks and compares per-multiplier accuracy & acquisition time with one-click Apply.

---

## 7. Complete Metric Reference (What We Measure & Exact Formulas)

### Reaction & Timing Metrics
- **Anticipatory Filtering (`anticipatory_count`):** Any response with `RT < 100 ms` is excluded from valid RT statistics and counted separately.
- **Median & Mean RT (`median_rt_ms`, `mean_rt_ms`):** Central tendency over valid correct trials (`RT >= 100 ms`).
- **Variability (`rt_sd_ms`, `rt_iqr_ms`, `rt_cv_pct`):** Sample SD (`sqrt(Σ(x - x̄)² / (n - 1))`), `Q3 - Q1`, and `(SD / Mean) × 100`.
- **Task Switch Cost (`switch_cost_ms`):** `median(switch trials RT) - median(repeat trials RT)`.
- **Coincidence Timing (`timing_bias_ms`, `abs_timing_error_ms`):** Mean signed `(t_response - t_gate)` and mean `|t_response - t_gate|`.

### Accuracy & Signal Detection
- **Accuracy (`accuracy_pct`):** `(correctTrials / totalTrials) × 100`.
- **Miss Rate (`miss_rate_pct`) & False-Alarm Rate (`false_alarm_rate_pct`):** Proportion of omitted targets and erroneous triggers on decoys/No-Go trials.
- **Sensitivity (`d_prime`):** Hautus log-linear Signal Detection Theory index:
  $$d' = Z\left(\frac{\text{hits} + 0.5}{\text{goTrials} + 1}\right) - Z\left(\frac{\text{falseAlarms} + 0.5}{\text{noGoTrials} + 1}\right)$$

### Mouse Kinematics & Tracking
- **Endpoint Error (`endpoint_error_px`):** Euclidean distance `hypot(x_click - x_target, y_click - y_target)`.
- **Path Length (`pathLength`):** Sum of Euclidean step distances across recorded `pointer_move` samples.
- **Movement Efficiency (`movement_efficiency_pct`):** `min(100, (straightLineDistance / pathLength) × 100)` (omitted/null if `pathLength ≈ 0`).
- **Trajectory Deviation (`trajectory_deviation_px`):** Mean perpendicular distance of cursor points from the start-to-target line vector.
- **Corrective Submovements (`corrective_movements_mean`):** Count of outward-then-inward radial reversals (`> 3 px`) approaching the target.
- **Overshoot / Undershoot (`overshoot_rate_pct`, `undershoot_rate_pct`):** Longitudinal projection of the click onto the normalized start-to-target axis compared against `targetDistance ± 0.5 × radius`.
- **Fitts's Law Index of Difficulty & Throughput (`ID`, `throughputBitsPerSec`):** Shannon Index of Difficulty `log2(D / W + 1)` and mean per-trial throughput `mean(ID_i / MT_i_sec)` (`bits/s`) over valid hits (`dist >= 15px, RT >= 100ms`), paired with an **8-Direction Polar Aim Radar** (`E` through `SE` accuracy, median RT, overshoot %) and interactive **Trial-by-Trial Mouse Path Replay** + **Post-Session Cursor Displacement Map**.
- **Tracking RMSE (`tracking_error_px`):** `sqrt(mean(distancePx²))` sampled every `requestAnimationFrame`.
- **Time on Target (`time_in_zone_pct`), Time Off Target (`loss_of_target_duration_ms`), Recovery Time (`recovery_time_mean_ms`):** Percentage of frames inside target radius, total ms spent outside radius, and mean duration from exiting to re-entering the zone.

### Keyboard, Dual-Task & Endurance
- **Hold / Transition / Overlap (`key_hold_duration_ms`, `transition_time_ms`, `combination_overlap_ms`):** `keyup - keydown` duration, release-to-next-press interval, and multi-key chord spread.
- **Dual-Task Accuracy Cost (`dual_task_accuracy_cost_pct`):** `((singleAcc - dualAcc) / singleAcc) × 100`.
- **Dual-Task RT Cost (`dual_task_rt_cost_pct`):** `((dualRt - singleRt) / singleRt) × 100`.
- **Endurance Block Drift (`endurance_accuracy_drift_pct`, `endurance_rt_drift_ms`):** Block 3 minus Block 1 delta.
- **Perception-to-Action Stage Intervals (`perceptionTimeline.ts`):** `stimulus_presented → first pointer_move`, `first pointer_move → target_entered`, `target_entered → pointer_down`, and total `stimulus → action`.

### 3D Range Metrics
- **3D Accuracy %:** `(hits / totalShots) × 100`.
- **Mean Angular Error (`°`):** Average angular distance between the camera crosshair ray and target center ray at shot instant.
- **3D Tracking Lock %:** Percentage of frames where crosshair ray intersects target angular cone (`atan(radius / distance)`).

---

## 8. Scoring, Provisional Rules & Speed–Accuracy Trade-Offs

- **Domain Scores (`0–100`):** Computed over the latest 3 completed sessions per domain (excluding `interrupted` sessions). Domains with `< 2` completed sessions are flagged **Provisional**.
- **Integrated Score (`0–100`):** Weighted average across assessed domains (`mouse 0.18`, `coordination 0.14`, `reaction 0.14`, `keyboard 0.12`, `visual 0.12`, `cognitive 0.12`, `decision_making 0.10`, `consistency 0.08`), marked **Provisional** whenever `< 6` domains have been assessed.
- **Speed–Accuracy Guardrail:** If `accuracy < 75%`, the RT component of a session score is capped at `accuracy + 10` so blind rushing cannot inflate scores.
- **Personal Mastery Tiers:** Displayed per exercise (`Bronze <55`, `Silver 55–67`, `Gold 68–79`, `Platinum 80–89`, `Apex 90+`) based strictly on your personal best internal score.

---

## 9. Perception-to-Action Diagnostic Engine & Confidence Rules

All 11 failure categories (`detection_error`, `recognition_error`, `decision_error`, `response_initiation_delay`, `movement_inefficiency`, `precision_error`, `tracking_instability`, `action_execution_error`, `coordination_interference`, `timing_error`, `consistency_problem`) are evaluated by transparent rules in `src/core/diagnostic-engine/diagnosticEngine.ts`.

### Confidence Assignment Rules
- **High:** `>= 3` independent completed observations supporting the finding without calibration gaps or interruptions.
- **Moderate:** `2` completed observations, OR `1` observation corroborated by related cross-domain metrics (e.g., strong stationary precision paired with weak dynamic tracking).
- **Low:** `1` uncorroborated observation, or unverified hardware calibration.

---

## 10. Personalized Training, Adaptive Difficulty, Retention & Transfer

- **Plan Generation:** Ranks training exercises by `(findingSeverity × confidenceWeight × genreRelevance)`.
- **Adaptive Progression Rules:**
  - `GUARDRAIL_SPEED_ACCURACY_TRADEOFF`: Reduces difficulty (`-0.5`) if RT dropped while accuracy fell below threshold.
  - `REDUCE_LOW_ACCURACY`: Reduces difficulty (`-1.0`) if accuracy/time-on-target drops below `65%`.
  - `PROGRESS_CONSECUTIVE_MASTERY`: Steps up (`+0.5`) only after **2 consecutive sessions** at `>= 85%` accuracy (or `>= 78%` tracking lock).
  - `HOLD_CONSOLIDATING`: Maintains current difficulty otherwise.
- **Retention & Transfer:** Compares practiced training trends against **Alternate Forms** (`mouse_precision_alt`, `mouse_tracking_alt`), the **Unfamiliar Integrated Transfer Task** (`coordination_transfer_unfamiliar`), and **>= 2-day retention gaps**.

---

## 11. Known Measurement Limitations & Non-Clinical Scope

- Renderer `performance.now()` timestamps include display refresh cadence (~4.2–16.7 ms), OS input delivery, and USB mouse/keyboard polling delays.
- Physical muscle or sensor movement onset prior to the first browser `pointer_move` event cannot be directly observed and is never fabricated.
- Web Audio API cues carry OS audio buffer latency (~15–50 ms).
- **No medical claims:** Tasks do not diagnose ADHD, neurological disorders, or clinical visual-field deficits.

---

## 12. Build, Testing & Windows Release Process

```bash
npm install          # Install dependencies
npm run build        # Typecheck (tsc --noEmit) + Vite renderer/main/preload build
npm test             # Vitest unit + SQLite integration tests
npx playwright test  # Electron E2E launch & persistence verification
npm run package:win  # Build Windows NSIS installer + Portable .exe into release/
```

GitHub Actions automation (`.github/workflows/windows-release.yml`) runs typechecking, unit/integration tests, Playwright E2E tests, and Windows packaging on `windows-latest`, publishing release binaries on `v*` tags.
