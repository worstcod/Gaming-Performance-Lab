# Assessment Methodology

## 1. Assessment Domains

Gaming Performance Lab evaluates 8 operational performance domains:

1. **Mouse Control & Aim** (`mouse`): Basic target acquisition, micro-precision endpoint control, multi-angle flicking, continuous pursuit tracking, and timed click control.
2. **Keyboard Execution** (`keyboard`): Single-key recognition, WASD counter-strafe directional transitions, multi-key chords, and sustained multi-block execution.
3. **Visual Perception** (`visual`): Target detection, feature discrimination, conjunction visual search, peripheral awareness dual-check, and coherent motion direction perception.
4. **Reaction Performance** (`reaction`): Simple visual RT, choice RT (2–4 alternatives), Go/No-Go inhibition, anticipatory coincidence timing, multiple-stimulus prioritization, and optional auditory tone RT.
5. **Cognitive Performance** (`cognitive`): Sustained vigilance, flanker selective attention, divided attention dual-stream, visuospatial working memory span, rule task switching, stop-cue inhibition, and pattern recognition.
6. **Mouse & Keyboard Coordination** (`coordination`): 3-phase Dual-Task protocol (single mouse -> single keyboard -> simultaneous dual-task) and integrated FPS combat scenarios.
7. **Decision-Making** (`decision_making`): Multi-target threat prioritization under changing rules and conflicting cue resolution.
8. **Consistency & Endurance** (`consistency`): Multi-block sustained acquisition/inhibition tracking block-1 to block-3 drift and post-error recovery.

## 2. Shared 12-Stage Assessment Lifecycle

Every task executes inside the unified `AssessmentRunner`:
1. Assessment introduction & purpose
2. Task rules & limitations disclosure
3. Unscored practice round
4. Readiness check & 3-2-1 countdown
5. Distraction-free stimulus presentation (`requestAnimationFrame`)
6. Monotonic `performance.now()` event recording
7. Batched IPC persistence (`AssessmentEventRecorder`)
8. Interruption monitoring (focus loss, visibility change, >100px resize, Escape)
9. Pure TypeScript metric calculation
10. Result validation & speed–accuracy evaluation
11. SQLite completion & snapshot persistence
12. Diagnostic & personalized training plan update

## 3. Event Semantics & Scientific Limitations

- Event timestamps use `performance.now()` inside the renderer window.
- Software timings include display refresh intervals (e.g. ~16.7 ms at 60 Hz, ~4.2 ms at 240 Hz), browser event-loop scheduling, OS pointer/keyboard polling, and (for optional auditory tasks) audio buffer latency.
- The platform does **not** fabricate physical muscle or sensor movement onset prior to the first observed `pointer_move` event.
- Gaming Performance Lab is not a clinical or medical diagnostic tool and makes no neurological, visual-disorder, or ADHD diagnoses.
