import { AssessmentEvent } from '../../types/models';
import { mean, median, roundTo } from './metricCalculator';

export interface FittsTrialPoint {
  trialIndex: number;
  distancePx: number;
  targetSizePx: number;
  indexOfDifficultyBits: number;
  acquisitionTimeMs: number;
  throughputBitsPerSec: number;
}

export interface FittsAnalysisSummary {
  points: FittsTrialPoint[];
  meanThroughputBitsPerSec: number | null;
  regressionSlopeMsPerBit: number | null;
  regressionInterceptMs: number | null;
}

export type CompassOctant = 'E' | 'NE' | 'N' | 'NW' | 'W' | 'SW' | 'S' | 'SE';

export interface PolarOctantStats {
  octant: CompassOctant;
  angleDeg: number;
  trials: number;
  accuracyPct: number;
  medianRtMs: number | null;
  overshootPct: number;
}

export interface ReconstructedTrial {
  trialIndex: number;
  stimulusId: string;
  start: { x: number; y: number };
  target: { x: number; y: number; size: number };
  click: { x: number; y: number } | null;
  hit: boolean;
  rtMs: number | null;
  endpointErrorPx: number | null;
  outcomeType: string;
  path: { x: number; y: number; elapsedMs: number }[];
}

const OCTANTS: { octant: CompassOctant; angleDeg: number }[] = [
  { octant: 'E', angleDeg: 0 },
  { octant: 'NE', angleDeg: 45 },
  { octant: 'N', angleDeg: 90 },
  { octant: 'NW', angleDeg: 135 },
  { octant: 'W', angleDeg: 180 },
  { octant: 'SW', angleDeg: 225 },
  { octant: 'S', angleDeg: 270 },
  { octant: 'SE', angleDeg: 315 },
];

function classifyOctant(dx: number, dy: number): CompassOctant {
  // Screen y grows downward, so negate dy for standard math/compass North-up angles
  const deg = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
  const idx = Math.round(deg / 45) % 8;
  return OCTANTS[idx].octant;
}

/**
 * Reconstructs spatial trials (start, target, pointer_move path, and click outcome)
 * from persisted AssessmentEvent rows for visual replay, Fitts's Law, and Polar analysis.
 */
export function reconstructSpatialTrials(events: AssessmentEvent[]): ReconstructedTrial[] {
  const trials: ReconstructedTrial[] = [];
  const byStimulus = new Map<string, AssessmentEvent[]>();

  for (const evt of events) {
    if (!evt.stimulusId) continue;
    const list = byStimulus.get(evt.stimulusId) ?? [];
    list.push(evt);
    byStimulus.set(evt.stimulusId, list);
  }

  let idx = 0;
  let prevAnchor = { x: 430, y: 250 };

  for (const [stimId, group] of byStimulus.entries()) {
    const stim = group.find((e) => e.eventType === 'stimulus_presented');
    if (!stim) continue;
    const p = stim.payload ?? {};
    if (typeof p.x !== 'number' || typeof p.y !== 'number') continue;
    if (p.isDecoy === true) continue;

    const targetSize = typeof p.size === 'number' ? p.size : 40;
    const clickEvt = group.find((e) => e.eventType === 'pointer_down');
    const cp = clickEvt?.payload ?? {};

    const start =
      typeof cp.startX === 'number' && typeof cp.startY === 'number'
        ? { x: cp.startX, y: cp.startY }
        : prevAnchor;

    const click =
      clickEvt && typeof cp.x === 'number' && typeof cp.y === 'number'
        ? { x: cp.x, y: cp.y }
        : null;

    const path = group
      .filter((e) => e.eventType === 'pointer_move')
      .map((e) => ({
        x: Number(e.payload?.x ?? 0),
        y: Number(e.payload?.y ?? 0),
        elapsedMs: e.elapsedMs,
      }))
      .filter((pt) => Number.isFinite(pt.x) && Number.isFinite(pt.y));

    const rtMs =
      typeof cp.rt === 'number'
        ? cp.rt
        : clickEvt
        ? Math.max(0, clickEvt.elapsedMs - stim.elapsedMs)
        : null;
    const endpointErrorPx =
      typeof cp.endpointError === 'number'
        ? cp.endpointError
        : click
        ? Math.hypot(click.x - p.x, click.y - p.y)
        : null;
    const hit = clickEvt?.actualAction === 'hit';
    const outcomeType = typeof cp.outcomeType === 'string' ? cp.outcomeType : hit ? 'on_target' : 'miss';

    trials.push({
      trialIndex: idx,
      stimulusId: stimId,
      start,
      target: { x: p.x, y: p.y, size: targetSize },
      click,
      hit,
      rtMs,
      endpointErrorPx,
      outcomeType,
      path,
    });

    if (click) {
      prevAnchor = click;
    }
    idx += 1;
  }

  return trials;
}

/**
 * Computes Shannon Index of Difficulty ID = log2(D / W + 1), Throughput (bits/s),
 * and linear regression MT = a + b * ID over valid hit trials.
 */
export function computeFittsAnalysis(trials: ReconstructedTrial[]): FittsAnalysisSummary {
  const points: FittsTrialPoint[] = [];

  for (const t of trials) {
    if (!t.hit || t.rtMs === null || t.rtMs < 100) continue;
    const dist = Math.hypot(t.target.x - t.start.x, t.target.y - t.start.y);
    if (dist < 15 || t.target.size <= 0) continue;
    const id = Math.log2(dist / t.target.size + 1);
    const tp = id / (t.rtMs / 1000);
    points.push({
      trialIndex: t.trialIndex,
      distancePx: roundTo(dist, 1),
      targetSizePx: t.target.size,
      indexOfDifficultyBits: roundTo(id, 2),
      acquisitionTimeMs: roundTo(t.rtMs, 1),
      throughputBitsPerSec: roundTo(tp, 2),
    });
  }

  if (points.length === 0) {
    return {
      points: [],
      meanThroughputBitsPerSec: null,
      regressionSlopeMsPerBit: null,
      regressionInterceptMs: null,
    };
  }

  const meanTp = roundTo(mean(points.map((p) => p.throughputBitsPerSec)), 2);
  let slope: number | null = null;
  let intercept: number | null = null;

  if (points.length >= 3) {
    const xs = points.map((p) => p.indexOfDifficultyBits);
    const ys = points.map((p) => p.acquisitionTimeMs);
    const xBar = mean(xs);
    const yBar = mean(ys);
    let num = 0;
    let den = 0;
    for (let i = 0; i < points.length; i += 1) {
      num += (xs[i] - xBar) * (ys[i] - yBar);
      den += (xs[i] - xBar) ** 2;
    }
    if (den > 0.001) {
      slope = roundTo(num / den, 1);
      intercept = roundTo(yBar - (num / den) * xBar, 1);
    }
  }

  return {
    points,
    meanThroughputBitsPerSec: meanTp,
    regressionSlopeMsPerBit: slope,
    regressionInterceptMs: intercept,
  };
}

/**
 * Aggregates accuracy, median RT, and overshoot % across 8 compass octants.
 */
export function computePolarAimBreakdown(trials: ReconstructedTrial[]): PolarOctantStats[] {
  const buckets = new Map<CompassOctant, ReconstructedTrial[]>();
  for (const o of OCTANTS) {
    buckets.set(o.octant, []);
  }

  for (const t of trials) {
    const dx = t.target.x - t.start.x;
    const dy = t.target.y - t.start.y;
    if (Math.hypot(dx, dy) < 10) continue;
    const oct = classifyOctant(dx, dy);
    buckets.get(oct)!.push(t);
  }

  return OCTANTS.map((o) => {
    const list = buckets.get(o.octant) ?? [];
    if (list.length === 0) {
      return {
        octant: o.octant,
        angleDeg: o.angleDeg,
        trials: 0,
        accuracyPct: 0,
        medianRtMs: null,
        overshootPct: 0,
      };
    }
    const hits = list.filter((t) => t.hit).length;
    const rts = list
      .filter((t) => t.hit && t.rtMs !== null && t.rtMs >= 100)
      .map((t) => t.rtMs as number);
    const overshoots = list.filter((t) => t.outcomeType === 'overshoot').length;
    return {
      octant: o.octant,
      angleDeg: o.angleDeg,
      trials: list.length,
      accuracyPct: roundTo((hits / list.length) * 100, 1),
      medianRtMs: rts.length > 0 ? roundTo(median(rts), 1) : null,
      overshootPct: roundTo((overshoots / list.length) * 100, 1),
    };
  });
}
