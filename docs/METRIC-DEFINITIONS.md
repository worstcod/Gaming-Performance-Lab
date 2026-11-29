# Metric Definitions (Calculation Version 1.0.0)

Every metric stores its name, label, value, unit, `calculationVersion`, `valid` flag, and `sampleSize`.

## Reaction & Timing Metrics
- **Median / Mean Response Time (`median_rt_ms`, `mean_rt_ms`, ms):** Computed across correct trials where `responseTimeMs >= 100 ms`. Responses under `100 ms` are excluded as anticipatory and counted in `anticipatory_count`.
- **Response-Time Variability (`rt_sd_ms`, `rt_iqr_ms`, `rt_cv_pct`):** Sample SD (`n - 1`), interquartile range (`Q3 - Q1`), and coefficient of variation (`(SD / Mean) * 100`).
- **Task Switch Cost (`switch_cost_ms`, ms):** `median(switch trial RT) - median(repeat trial RT)`.
- **Signed Timing Bias (`timing_bias_ms`, ms) & Absolute Timing Error (`abs_timing_error_ms`, ms):** Mean signed (`actual - gateTime`) and absolute error on coincidence timing.

## Accuracy & Signal Detection Metrics
- **Accuracy (`accuracy_pct`, %):** `(correctTrials / totalTrials) * 100`.
- **Miss Rate (`miss_rate_pct`, %) & False-Alarm Rate (`false_alarm_rate_pct`, %):** Proportion of omitted targets and false responses on No-Go/distractor items.
- **Sensitivity (`d_prime`, z):** Hautus log-linear Signal Detection Theory index: `Z((hits + 0.5)/(targets + 1)) - Z((falseAlarms + 0.5)/(lures + 1))`.

## Mouse & Trajectory Metrics
- **Endpoint Error (`endpoint_error_px`, px):** Euclidean distance from click coordinate to target center.
- **Movement Efficiency (`movement_efficiency_pct`, %):** `min(100, (straightLineDistance / pathLength) * 100)`. Undefined (`null`) when path length is near zero.
- **Trajectory Deviation (`trajectory_deviation_px`, px):** Mean perpendicular distance of pointer samples from the straight-line start-to-target vector.
- **Overshoot / Undershoot Rate (`overshoot_rate_pct`, `undershoot_rate_pct`, %):** Radial projection classification along the start-to-target vector.
- **Corrective Movements (`corrective_movements_mean`, count):** Direction reversals relative to target center during deceleration.
- **Tracking RMSE (`tracking_error_px`, px):** `sqrt(mean(distancePx^2))` over `requestAnimationFrame` samples.
- **Time on Target (`time_in_zone_pct`, %) & Recovery Time (`recovery_time_mean_ms`, ms):** Percentage of frames inside target radius and average duration to re-enter after exiting.

## Coordination & Endurance Metrics
- **Dual-Task Accuracy Cost (`dual_task_accuracy_cost_pct`, %):** `((singleAcc - dualAcc) / singleAcc) * 100`.
- **Dual-Task RT Cost (`dual_task_rt_cost_pct`, %):** `((dualRt - singleRt) / singleRt) * 100`.
- **Endurance Block Drift (`endurance_accuracy_drift_pct`, `endurance_rt_drift_ms`):** Block 3 minus Block 1 change across multi-block sessions.
