import { CalculatedMetric } from '../../types/models';

export const ANTICIPATORY_RT_THRESHOLD_MS = 100;
export const METRIC_CALCULATION_VERSION = '1.0.0';

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance =
    values.reduce((acc, v) => acc + (v - avg) * (v - avg), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function interquartileRange(values: number[]): number {
  if (values.length < 4) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  return q3 - q1;
}

export function coefficientOfVariation(values: number[]): number {
  const avg = mean(values);
  if (avg <= 0 || values.length < 2) return 0;
  return (standardDeviation(values) / avg) * 100;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Filters raw reaction times using documented anticipatory cutoff (< 100 ms).
 */
export function filterReactionTimes(
  rawTimesMs: number[],
  cutoffMs: number = ANTICIPATORY_RT_THRESHOLD_MS
): {
  validTimes: number[];
  anticipatoryCount: number;
  invalidCount: number;
} {
  const validTimes: number[] = [];
  let anticipatoryCount = 0;
  let invalidCount = 0;

  for (const rt of rawTimesMs) {
    if (!Number.isFinite(rt) || rt < 0) {
      invalidCount += 1;
    } else if (rt < cutoffMs) {
      anticipatoryCount += 1;
    } else {
      validTimes.push(rt);
    }
  }
  return { validTimes, anticipatoryCount, invalidCount };
}

/**
 * Inverse standard normal CDF approximation (Acklam's rational approximation) for d'.
 */
export function inverseNormalCdf(p: number): number {
  const clamped = clamp(p, 0.0001, 0.9999);
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239e0,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0,
    -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996e0,
    3.754408661907416e0,
  ];
  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (clamped < pLow) {
    const q = Math.sqrt(-2 * Math.log(clamped));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (clamped <= pHigh) {
    const q = clamped - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - clamped));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Computes Signal Detection Theory sensitivity d' using Hautus log-linear correction.
 */
export function computeDPrime(
  hits: number,
  targets: number,
  falseAlarms: number,
  lures: number
): number | null {
  if (targets <= 0 || lures <= 0) return null;
  const hitRate = (hits + 0.5) / (targets + 1);
  const faRate = (falseAlarms + 0.5) / (lures + 1);
  return roundTo(inverseNormalCdf(hitRate) - inverseNormalCdf(faRate), 3);
}

/**
 * Dual-task accuracy cost: ((singleAccuracy - dualAccuracy) / singleAccuracy) * 100.
 * Positive values indicate accuracy deterioration under dual-task load.
 */
export function computeDualTaskAccuracyCostPct(
  singleAccuracyPct: number,
  dualAccuracyPct: number
): number | null {
  if (singleAccuracyPct <= 0) return null;
  return roundTo(((singleAccuracyPct - dualAccuracyPct) / singleAccuracyPct) * 100, 2);
}

/**
 * Dual-task response-time cost: ((dualRt - singleRt) / singleRt) * 100.
 * Positive values indicate slowing under dual-task load.
 */
export function computeDualTaskRtCostPct(
  singleRtMs: number,
  dualRtMs: number
): number | null {
  if (singleRtMs <= 0) return null;
  return roundTo(((dualRtMs - singleRtMs) / singleRtMs) * 100, 2);
}

export interface TrialSummaryInput {
  trialIndex: number;
  blockIndex?: number;
  correct: boolean;
  missed?: boolean;
  falseAlarm?: boolean;
  isNoGo?: boolean;
  responseTimeMs?: number;
  endpointErrorPx?: number;
  movementDurationMs?: number;
  pathLengthPx?: number;
  straightLinePx?: number;
  trajectoryDeviationPx?: number;
  correctiveMovements?: number;
  outcomeType?: 'on_target' | 'overshoot' | 'undershoot' | 'lateral_miss';
  isSwitchTrial?: boolean;
  timingErrorMs?: number; // signed: negative=early, positive=late
  spanAchieved?: number;
  holdDurationMs?: number;
  transitionMs?: number;
  overlapMs?: number;
}

export interface TrackingFrameSample {
  elapsedMs: number;
  distancePx: number;
  inZone: boolean;
}

export function makeMetric(
  name: string,
  label: string,
  value: number,
  unit: string,
  sampleSize: number,
  valid = true,
  note?: string
): CalculatedMetric {
  return {
    name,
    label,
    value: roundTo(value, 2),
    unit,
    calculationVersion: METRIC_CALCULATION_VERSION,
    valid,
    sampleSize,
    note,
  };
}

export function buildTrialMetrics(
  trials: TrialSummaryInput[],
  trackingFrames: TrackingFrameSample[] = []
): CalculatedMetric[] {
  const metrics: CalculatedMetric[] = [];
  const totalTrials = trials.length;

  if (totalTrials > 0) {
    const correctTrials = trials.filter((t) => t.correct).length;
    const missedTrials = trials.filter((t) => t.missed).length;
    const falseAlarmTrials = trials.filter((t) => t.falseAlarm).length;
    const noGoTrials = trials.filter((t) => t.isNoGo);
    const goTrials = trials.filter((t) => !t.isNoGo);

    const accuracyPct = (correctTrials / totalTrials) * 100;
    metrics.push(makeMetric('accuracy_pct', 'Accuracy', accuracyPct, '%', totalTrials));
    metrics.push(
      makeMetric('miss_rate_pct', 'Miss Rate', (missedTrials / totalTrials) * 100, '%', totalTrials)
    );

    if (noGoTrials.length > 0) {
      const faCount = noGoTrials.filter((t) => t.falseAlarm || !t.correct).length;
      const crCount = noGoTrials.length - faCount;
      const hits = goTrials.filter((t) => t.correct).length;
      metrics.push(
        makeMetric(
          'false_alarm_rate_pct',
          'False-Alarm Rate',
          (faCount / noGoTrials.length) * 100,
          '%',
          noGoTrials.length
        )
      );
      metrics.push(
        makeMetric(
          'correct_rejection_rate_pct',
          'Correct Rejection Rate',
          (crCount / noGoTrials.length) * 100,
          '%',
          noGoTrials.length
        )
      );
      if (goTrials.length > 0) {
        metrics.push(
          makeMetric('hit_rate_pct', 'Hit Rate', (hits / goTrials.length) * 100, '%', goTrials.length)
        );
        const dPrime = computeDPrime(hits, goTrials.length, faCount, noGoTrials.length);
        if (dPrime !== null) {
          metrics.push(
            makeMetric('d_prime', "Sensitivity (d')", dPrime, 'z', totalTrials)
          );
        }
      }
    } else {
      metrics.push(
        makeMetric(
          'false_alarm_rate_pct',
          'False-Alarm Rate',
          (falseAlarmTrials / totalTrials) * 100,
          '%',
          totalTrials
        )
      );
    }

    // Reaction & acquisition times (with documented <100ms anticipatory filtering)
    const allTimedRts = trials
      .filter((t) => typeof t.responseTimeMs === 'number')
      .map((t) => t.responseTimeMs as number);
    const correctRts = trials
      .filter((t) => t.correct && typeof t.responseTimeMs === 'number')
      .map((t) => t.responseTimeMs as number);
    if (allTimedRts.length > 0) {
      const { anticipatoryCount } = filterReactionTimes(allTimedRts);
      const { validTimes } = filterReactionTimes(correctRts);
      metrics.push(
        makeMetric(
          'anticipatory_count',
          'Anticipatory Responses (<100ms)',
          anticipatoryCount,
          'count',
          allTimedRts.length
        )
      );
      if (validTimes.length > 0) {
        metrics.push(
          makeMetric('median_rt_ms', 'Median Response Time', median(validTimes), 'ms', validTimes.length)
        );
        metrics.push(
          makeMetric('mean_rt_ms', 'Mean Response Time', mean(validTimes), 'ms', validTimes.length)
        );
        metrics.push(
          makeMetric(
            'rt_sd_ms',
            'Response-Time Variability (SD)',
            standardDeviation(validTimes),
            'ms',
            validTimes.length
          )
        );
        metrics.push(
          makeMetric(
            'rt_iqr_ms',
            'Response-Time IQR',
            interquartileRange(validTimes),
            'ms',
            validTimes.length
          )
        );
        metrics.push(
          makeMetric(
            'rt_cv_pct',
            'Response-Time CV',
            coefficientOfVariation(validTimes),
            '%',
            validTimes.length
          )
        );
      } else {
        metrics.push(
          makeMetric(
            'median_rt_ms',
            'Median Response Time',
            0,
            'ms',
            0,
            false,
            'No non-anticipatory valid responses (>=100ms) recorded.'
          )
        );
      }
    }

    // Spatial / Mouse endpoint metrics
    const endpointErrors = trials
      .filter((t) => typeof t.endpointErrorPx === 'number')
      .map((t) => t.endpointErrorPx as number);
    if (endpointErrors.length > 0) {
      metrics.push(
        makeMetric(
          'endpoint_error_px',
          'Mean Endpoint Error',
          mean(endpointErrors),
          'px',
          endpointErrors.length
        )
      );
    }

    const efficiencies = trials
      .filter(
        (t) =>
          typeof t.pathLengthPx === 'number' &&
          typeof t.straightLinePx === 'number' &&
          (t.pathLengthPx as number) > 1 &&
          (t.straightLinePx as number) > 1
      )
      .map((t) => Math.min(100, ((t.straightLinePx as number) / (t.pathLengthPx as number)) * 100));
    if (efficiencies.length > 0) {
      metrics.push(
        makeMetric(
          'movement_efficiency_pct',
          'Movement Efficiency',
          mean(efficiencies),
          '%',
          efficiencies.length
        )
      );
    }

    const deviations = trials
      .filter((t) => typeof t.trajectoryDeviationPx === 'number')
      .map((t) => t.trajectoryDeviationPx as number);
    if (deviations.length > 0) {
      metrics.push(
        makeMetric(
          'trajectory_deviation_px',
          'Mean Trajectory Deviation',
          mean(deviations),
          'px',
          deviations.length
        )
      );
    }

    const corrections = trials
      .filter((t) => typeof t.correctiveMovements === 'number')
      .map((t) => t.correctiveMovements as number);
    if (corrections.length > 0) {
      metrics.push(
        makeMetric(
          'corrective_movements_mean',
          'Corrective Movements / Trial',
          mean(corrections),
          'count',
          corrections.length
        )
      );
    }

    const classifiedOutcomes = trials.filter((t) => t.outcomeType !== undefined);
    if (classifiedOutcomes.length > 0) {
      const overshoots = classifiedOutcomes.filter((t) => t.outcomeType === 'overshoot').length;
      const undershoots = classifiedOutcomes.filter((t) => t.outcomeType === 'undershoot').length;
      metrics.push(
        makeMetric(
          'overshoot_rate_pct',
          'Overshoot Rate',
          (overshoots / classifiedOutcomes.length) * 100,
          '%',
          classifiedOutcomes.length
        )
      );
      metrics.push(
        makeMetric(
          'undershoot_rate_pct',
          'Undershoot Rate',
          (undershoots / classifiedOutcomes.length) * 100,
          '%',
          classifiedOutcomes.length
        )
      );
    }

    // Task switching cost
    const switchRts = trials
      .filter((t) => t.isSwitchTrial === true && t.correct && typeof t.responseTimeMs === 'number' && t.responseTimeMs >= ANTICIPATORY_RT_THRESHOLD_MS)
      .map((t) => t.responseTimeMs as number);
    const repeatRts = trials
      .filter((t) => t.isSwitchTrial === false && t.correct && typeof t.responseTimeMs === 'number' && t.responseTimeMs >= ANTICIPATORY_RT_THRESHOLD_MS)
      .map((t) => t.responseTimeMs as number);
    if (switchRts.length > 0 && repeatRts.length > 0) {
      metrics.push(
        makeMetric(
          'switch_cost_ms',
          'Task Switch Cost',
          median(switchRts) - median(repeatRts),
          'ms',
          switchRts.length + repeatRts.length
        )
      );
    }

    // Anticipatory timing error
    const timingErrors = trials
      .filter((t) => typeof t.timingErrorMs === 'number')
      .map((t) => t.timingErrorMs as number);
    if (timingErrors.length > 0) {
      metrics.push(
        makeMetric('timing_bias_ms', 'Signed Timing Bias', mean(timingErrors), 'ms', timingErrors.length)
      );
      metrics.push(
        makeMetric(
          'abs_timing_error_ms',
          'Absolute Timing Error',
          mean(timingErrors.map((e) => Math.abs(e))),
          'ms',
          timingErrors.length
        )
      );
    }

    // Working memory span
    const spans = trials
      .filter((t) => t.correct && typeof t.spanAchieved === 'number')
      .map((t) => t.spanAchieved as number);
    if (spans.length > 0) {
      metrics.push(
        makeMetric('working_memory_span', 'Task Working Memory Span', Math.max(...spans), 'items', spans.length)
      );
    }

    // Keyboard timing
    const holds = trials.filter((t) => typeof t.holdDurationMs === 'number').map((t) => t.holdDurationMs as number);
    if (holds.length > 0) {
      metrics.push(makeMetric('key_hold_duration_ms', 'Mean Key Hold Duration', mean(holds), 'ms', holds.length));
    }
    const transitions = trials.filter((t) => typeof t.transitionMs === 'number').map((t) => t.transitionMs as number);
    if (transitions.length > 0) {
      metrics.push(makeMetric('transition_time_ms', 'Median Transition Time', median(transitions), 'ms', transitions.length));
    }
    const overlaps = trials.filter((t) => typeof t.overlapMs === 'number').map((t) => t.overlapMs as number);
    if (overlaps.length > 0) {
      metrics.push(makeMetric('combination_overlap_ms', 'Mean Key Overlap', mean(overlaps), 'ms', overlaps.length));
    }

    // Block-level consistency analysis (when trials span multiple blocks or >= 12 trials)
    const hasExplicitBlocks = trials.some((t) => typeof t.blockIndex === 'number');
    if (hasExplicitBlocks || totalTrials >= 12) {
      const blocks: TrialSummaryInput[][] = [[], [], []];
      for (let i = 0; i < totalTrials; i += 1) {
        const bIdx =
          typeof trials[i].blockIndex === 'number'
            ? clamp(trials[i].blockIndex as number, 0, 2)
            : Math.min(2, Math.floor((i / totalTrials) * 3));
        blocks[bIdx].push(trials[i]);
      }
      if (blocks[0].length > 0 && blocks[2].length > 0) {
        const b1Acc = (blocks[0].filter((t) => t.correct).length / blocks[0].length) * 100;
        const b2Acc = blocks[1].length > 0 ? (blocks[1].filter((t) => t.correct).length / blocks[1].length) * 100 : b1Acc;
        const b3Acc = (blocks[2].filter((t) => t.correct).length / blocks[2].length) * 100;
        metrics.push(makeMetric('block_1_accuracy_pct', 'Block 1 Accuracy', b1Acc, '%', blocks[0].length));
        metrics.push(makeMetric('block_2_accuracy_pct', 'Block 2 Accuracy', b2Acc, '%', blocks[1].length));
        metrics.push(makeMetric('block_3_accuracy_pct', 'Block 3 Accuracy', b3Acc, '%', blocks[2].length));
        metrics.push(
          makeMetric(
            'endurance_accuracy_drift_pct',
            'Block 3 vs Block 1 Accuracy Change',
            b3Acc - b1Acc,
            '%',
            blocks[0].length + blocks[2].length
          )
        );

        const b1Rts = blocks[0]
          .filter((t) => t.correct && typeof t.responseTimeMs === 'number' && t.responseTimeMs >= ANTICIPATORY_RT_THRESHOLD_MS)
          .map((t) => t.responseTimeMs as number);
        const b3Rts = blocks[2]
          .filter((t) => t.correct && typeof t.responseTimeMs === 'number' && t.responseTimeMs >= ANTICIPATORY_RT_THRESHOLD_MS)
          .map((t) => t.responseTimeMs as number);
        if (b1Rts.length > 0 && b3Rts.length > 0) {
          const b1Med = median(b1Rts);
          const b3Med = median(b3Rts);
          metrics.push(makeMetric('block_1_rt_ms', 'Block 1 Median RT', b1Med, 'ms', b1Rts.length));
          metrics.push(makeMetric('block_3_rt_ms', 'Block 3 Median RT', b3Med, 'ms', b3Rts.length));
          metrics.push(
            makeMetric(
              'endurance_rt_drift_ms',
              'Block 3 vs Block 1 RT Drift',
              b3Med - b1Med,
              'ms',
              b1Rts.length + b3Rts.length
            )
          );
        }
      }
    }
  }

  // Continuous tracking frames analysis
  if (trackingFrames.length > 0) {
    const sqErrors = trackingFrames.map((f) => f.distancePx * f.distancePx);
    const rmse = Math.sqrt(mean(sqErrors));
    const inZoneCount = trackingFrames.filter((f) => f.inZone).length;
    const timeInZonePct = (inZoneCount / trackingFrames.length) * 100;

    let lossDurationMs = 0;
    const recoveryDurations: number[] = [];
    let outStartMs: number | null = null;

    for (let i = 0; i < trackingFrames.length; i += 1) {
      const f = trackingFrames[i];
      const dt = i > 0 ? Math.max(0, f.elapsedMs - trackingFrames[i - 1].elapsedMs) : 16.67;
      if (!f.inZone) {
        lossDurationMs += dt;
        if (outStartMs === null) {
          outStartMs = f.elapsedMs;
        }
      } else if (outStartMs !== null) {
        recoveryDurations.push(Math.max(0, f.elapsedMs - outStartMs));
        outStartMs = null;
      }
    }

    metrics.push(
      makeMetric('tracking_error_px', 'Tracking RMSE', rmse, 'px', trackingFrames.length)
    );
    metrics.push(
      makeMetric('time_in_zone_pct', 'Time on Target', timeInZonePct, '%', trackingFrames.length)
    );
    metrics.push(
      makeMetric(
        'loss_of_target_duration_ms',
        'Time Off Target',
        lossDurationMs,
        'ms',
        trackingFrames.length
      )
    );
    if (recoveryDurations.length > 0) {
      metrics.push(
        makeMetric(
          'recovery_time_mean_ms',
          'Mean Target Recovery Time',
          mean(recoveryDurations),
          'ms',
          recoveryDurations.length
        )
      );
    }
  }

  return metrics;
}
