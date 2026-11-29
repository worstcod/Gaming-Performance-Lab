# Training, Adaptive Progression, Retention & Transfer Methodology

## 1. Personalized Plan Generation

`generatePersonalizedTrainingPlan` ranks exercises by:
- Diagnostic finding severity (`0–100`),
- Diagnostic confidence weight (`high = 1.0`, `moderate = 0.82`, `low = 0.65`),
- Gaming genre relevance (e.g., FPS weights mouse and mouse+keyboard coordination highest),
- Weakest assessed domain gaps when fewer findings are active.

If isolated mouse/keyboard skills are strong while dual-task cost is elevated, integrated coordination exercises (`coordination_dual_task`, `coordination_fps_integrated`) are prioritized ahead of generic clicking.

## 2. Adaptive Difficulty Rules

Evaluated in `evaluateAdaptiveDifficulty` after each completed training session:
- **Rule `GUARDRAIL_SPEED_ACCURACY_TRADEOFF`:** If responses got faster while accuracy dropped (`fast_inaccurate_rushed`), difficulty steps **down** by `0.5` rather than progressing.
- **Rule `REDUCE_LOW_ACCURACY`:** If accuracy or time-on-target falls below `65%`, difficulty steps **down** by `1.0`.
- **Rule `PROGRESS_CONSECUTIVE_MASTERY`:** Requires **2 consecutive** completed sessions at `>= 85%` accuracy (or `>= 78%` time-on-target) before stepping difficulty **up** by `+0.5`.
- **Rule `HOLD_CONSOLIDATING`:** Otherwise holds current difficulty and records the rationale.

## 3. Reassessment, Retention & Transfer

After 6 completed training sessions, the platform prompts reassessment using:
- **Alternate Forms:** `mouse_precision_alt` (staggered diamond offsets), `mouse_tracking_alt` (figure-eight trajectories).
- **Unfamiliar Integrated Transfer Task:** `coordination_transfer_unfamiliar` (vertical W/S lane dodge + orbital tracking).
- **Retention Check:** Compares assessments separated by `>= 2` days (`retained` vs `partial_decay`).
