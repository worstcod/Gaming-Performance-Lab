import { describe, expect, it } from 'vitest';
import {
  buildTrialMetrics,
  coefficientOfVariation,
  computeDPrime,
  computeDualTaskAccuracyCostPct,
  computeDualTaskRtCostPct,
  filterReactionTimes,
  interquartileRange,
  mean,
  median,
  standardDeviation,
} from '../../src/core/analytics-engine/metricCalculator';
import {
  classifyOvershootUndershoot,
  computeMovementEfficiency,
  computePathLength,
  computeTrajectoryDeviation,
} from '../../src/core/input-engine/eventRecorder';

describe('Metric Calculator & Trajectory Math', () => {
  it('computes mean, median, SD, IQR, and CV accurately', () => {
    const vals = [200, 240, 260, 280, 320];
    expect(mean(vals)).toBe(260);
    expect(median(vals)).toBe(260);
    expect(median([200, 240, 280, 320])).toBe(260);
    expect(standardDeviation(vals)).toBeCloseTo(44.721, 2);
    expect(interquartileRange([100, 200, 300, 400])).toBe(200);
    expect(coefficientOfVariation(vals)).toBeCloseTo(17.2, 1);
  });

  it('filters anticipatory (<100ms) and invalid reaction times without losing count', () => {
    const res = filterReactionTimes([45, 99, -10, NaN, 180, 220, 260]);
    expect(res.anticipatoryCount).toBe(2);
    expect(res.invalidCount).toBe(2);
    expect(res.validTimes).toEqual([180, 220, 260]);
  });

  it('handles edge case of all anticipatory responses gracefully', () => {
    const metrics = buildTrialMetrics([
      { trialIndex: 0, correct: true, responseTimeMs: 40 },
      { trialIndex: 1, correct: true, responseTimeMs: 75 },
    ]);
    const med = metrics.find((m) => m.name === 'median_rt_ms');
    const ant = metrics.find((m) => m.name === 'anticipatory_count');
    expect(ant?.value).toBe(2);
    expect(med?.valid).toBe(false);
    expect(med?.sampleSize).toBe(0);
  });

  it('guards zero-distance movement efficiency instead of returning NaN', () => {
    expect(computeMovementEfficiency(0, 0)).toBeNull();
    expect(computeMovementEfficiency(100, 100)).toBe(100);
    expect(computeMovementEfficiency(100, 200)).toBe(50);
  });

  it('computes path length, trajectory deviation, and overshoot/undershoot classification', () => {
    const pts = [
      { x: 0, y: 0, t: 0 },
      { x: 50, y: 10, t: 10 },
      { x: 100, y: 0, t: 20 },
    ];
    expect(computePathLength(pts)).toBeCloseTo(101.98, 1);
    expect(computeTrajectoryDeviation(pts, { x: 0, y: 0 }, { x: 100, y: 0 })).toBeCloseTo(3.33, 1);

    expect(
      classifyOvershootUndershoot({ x: 0, y: 0 }, { x: 130, y: 0 }, { x: 100, y: 0 }, 15)
    ).toBe('overshoot');
    expect(
      classifyOvershootUndershoot({ x: 0, y: 0 }, { x: 70, y: 0 }, { x: 100, y: 0 }, 15)
    ).toBe('undershoot');
    expect(
      classifyOvershootUndershoot({ x: 0, y: 0 }, { x: 102, y: 2 }, { x: 100, y: 0 }, 15)
    ).toBe('on_target');
  });

  it('computes exact dual-task accuracy cost and response-time cost formulas', () => {
    expect(computeDualTaskAccuracyCostPct(95.5, 71)).toBeCloseTo(25.65, 2);
    expect(computeDualTaskRtCostPct(300, 390)).toBe(30);
    expect(computeDualTaskAccuracyCostPct(0, 50)).toBeNull();
  });

  it('computes tracking RMSE, time-in-zone, loss duration, and recovery time', () => {
    const metrics = buildTrialMetrics([], [
      { elapsedMs: 0, distancePx: 5, inZone: true },
      { elapsedMs: 100, distancePx: 30, inZone: false },
      { elapsedMs: 250, distancePx: 40, inZone: false },
      { elapsedMs: 400, distancePx: 8, inZone: true },
    ]);
    const inZone = metrics.find((m) => m.name === 'time_in_zone_pct');
    const lossDur = metrics.find((m) => m.name === 'loss_of_target_duration_ms');
    const recTime = metrics.find((m) => m.name === 'recovery_time_mean_ms');
    expect(inZone?.value).toBe(50);
    expect(lossDur?.value).toBe(250);
    expect(recTime?.value).toBe(300);
  });

  it('computes Signal Detection d-prime cleanly without infinity', () => {
    const dp = computeDPrime(10, 10, 0, 10);
    expect(dp).not.toBeNull();
    expect(Number.isFinite(dp!)).toBe(true);
    expect(dp!).toBeGreaterThan(2);
  });

  it('computes task switch cost and block endurance drift', () => {
    const trials = Array.from({ length: 12 }, (_, i) => ({
      trialIndex: i,
      blockIndex: Math.floor(i / 4),
      correct: i < 8 ? true : i % 2 === 0,
      isSwitchTrial: i % 2 === 1,
      responseTimeMs: i < 4 ? 260 : i % 2 === 1 ? 420 : 300,
    }));
    const metrics = buildTrialMetrics(trials);
    const switchCost = metrics.find((m) => m.name === 'switch_cost_ms');
    const drift = metrics.find((m) => m.name === 'endurance_accuracy_drift_pct');
    expect(switchCost?.value).toBeGreaterThan(0);
    expect(drift?.value).toBe(-50);
  });

  it('counts anticipatory <100ms responses even when marked falseAlarm/incorrect', () => {
    const metrics = buildTrialMetrics([
      { trialIndex: 0, correct: false, falseAlarm: true, responseTimeMs: 40 },
      { trialIndex: 1, correct: true, responseTimeMs: 220 },
      { trialIndex: 2, correct: true, responseTimeMs: 260 },
    ]);
    const ant = metrics.find((m) => m.name === 'anticipatory_count');
    const med = metrics.find((m) => m.name === 'median_rt_ms');
    expect(ant?.value).toBe(1);
    expect(med?.value).toBe(240);
  });
});
