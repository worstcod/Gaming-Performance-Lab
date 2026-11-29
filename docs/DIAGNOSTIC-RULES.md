# Diagnostic Rules & Confidence Methodology

Diagnostics are evaluated locally by `src/core/diagnostic-engine/diagnosticEngine.ts` using transparent, rule-based thresholds without external APIs.

## 1. Confidence Rules

- **High:** `>= 3` completed independent observations supporting the pattern with zero calibration/interruption issues.
- **Moderate:** `2` completed observations, OR `1` observation corroborated by related cross-domain metrics.
- **Low:** `1` isolated observation, or sessions lacking verified calibration / affected by nearby interrupted attempts.

## 2. Failure Taxonomy & Rules

1. **`RULE_TRACKING_INSTABILITY` (`tracking_instability`)**: Triggered when dynamic tracking `time_in_zone_pct < 68%`. Corroborated when stationary mouse precision `>= 82%` to highlight stationary-vs-moving divergence.
2. **`RULE_PRECISION_ERROR` (`precision_error`)**: Stationary accuracy `< 78%` or mean `endpoint_error_px > 16 px`.
3. **`RULE_MOVEMENT_INEFFICIENCY` (`movement_inefficiency`)**: `movement_efficiency_pct < 78%` or `overshoot_rate_pct > 25%`.
4. **`RULE_COORDINATION_INTERFERENCE` (`coordination_interference`)**: Dual-task accuracy cost `> 12%` or dual-task RT cost `> 18%`. Corroborated if isolated keyboard accuracy `>= 85%`.
5. **`RULE_RESPONSE_INITIATION_DELAY` (`response_initiation_delay`)**: Simple visual `median_rt_ms > 290 ms`.
6. **`RULE_DECISION_ERROR_LATENCY` (`decision_error`)**: Choice/multi-stimulus `median_rt_ms > 460 ms`.
7. **`RULE_ACTION_EXECUTION_INHIBITION` (`action_execution_error`)**: Go/No-Go or inhibition `false_alarm_rate_pct > 18%` or mean anticipatory responses `>= 3`.
8. **`RULE_VISUAL_RECOGNITION` (`recognition_error` / `detection_error`)**: Visual domain accuracy `< 80%` or `median_rt_ms > 1050 ms`.
9. **`RULE_KEYBOARD_EXECUTION` (`action_execution_error`)**: Directional/combination keyboard accuracy `< 82%`.
10. **`RULE_TIMING_ERROR` (`timing_error`)**: Anticipatory coincidence `abs_timing_error_ms > 75 ms`.
11. **`RULE_CONSISTENCY_DRIFT` (`consistency_problem`)**: Block-3 vs Block-1 accuracy drift `<= -8%` or `rt_cv_pct > 26%`.

Every finding explicitly outputs **Supporting Measurements**, **Alternative Explanations**, **What Cannot Yet Be Concluded**, and **Recommended Follow-Up Assessment**.
