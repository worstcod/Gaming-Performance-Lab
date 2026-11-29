import {
  AssessmentDomain,
  AssessmentSession,
  CalculatedMetric,
  ConfidenceLevel,
  DomainScoreSummary,
  ProgressSnapshot,
} from '../../types/models';
import { clamp, mean, roundTo } from './metricCalculator';

export const ALL_DOMAINS: AssessmentDomain[] = [
  'mouse',
  'keyboard',
  'visual',
  'reaction',
  'cognitive',
  'coordination',
  'decision_making',
  'consistency',
];

export const DOMAIN_LABELS: Record<AssessmentDomain, string> = {
  mouse: 'Mouse Control & Aim',
  keyboard: 'Keyboard Execution',
  visual: 'Visual Perception',
  reaction: 'Reaction Speed',
  cognitive: 'Cognitive Processing',
  coordination: 'Mouse + Keyboard Coordination',
  decision_making: 'Decision-Making',
  consistency: 'Consistency & Endurance',
};

export const DOMAIN_SHORT_LABELS: Record<AssessmentDomain, string> = {
  mouse: 'Mouse Aim',
  keyboard: 'Keyboard',
  visual: 'Visual',
  reaction: 'Reaction',
  cognitive: 'Cognitive',
  coordination: 'Coord M+K',
  decision_making: 'Decision',
  consistency: 'Consistency',
};

/**
 * Transparent, documented domain weights for the integrated score.
 * Weights sum to 1.0 across all 8 domains and re-normalize over assessed domains
 * while marking the overall score provisional whenever < 6 domains are assessed.
 */
export const DOMAIN_WEIGHTS: Record<AssessmentDomain, number> = {
  mouse: 0.18,
  keyboard: 0.12,
  visual: 0.12,
  reaction: 0.14,
  cognitive: 0.12,
  coordination: 0.14,
  decision_making: 0.10,
  consistency: 0.08,
};

export interface SpeedAccuracyClassification {
  quadrant:
    | 'fast_and_accurate'
    | 'accurate_deliberate'
    | 'fast_inaccurate_rushed'
    | 'slow_and_inaccurate'
    | 'insufficient_data';
  summary: string;
}

export function getMetricValue(metrics: CalculatedMetric[], name: string): number | null {
  const found = metrics.find((m) => m.name === name && m.valid);
  return found ? found.value : null;
}

/**
 * Evaluates speed and accuracy jointly to prevent misinterpreting rushed clicks as improvement.
 */
export function evaluateSpeedAccuracyTradeoff(
  accuracyPct: number | null,
  medianRtMs: number | null,
  rtTargetMs = 360
): SpeedAccuracyClassification {
  if (accuracyPct === null || medianRtMs === null) {
    return {
      quadrant: 'insufficient_data',
      summary: 'Insufficient valid speed and accuracy measurements to evaluate trade-off.',
    };
  }
  const highAcc = accuracyPct >= 85;
  const fastRt = medianRtMs <= rtTargetMs;

  if (highAcc && fastRt) {
    return {
      quadrant: 'fast_and_accurate',
      summary: 'Strong speed-accuracy balance: high accuracy maintained at fast response latency.',
    };
  }
  if (highAcc && !fastRt) {
    return {
      quadrant: 'accurate_deliberate',
      summary: 'High accuracy achieved with slower, deliberate response timing.',
    };
  }
  if (!highAcc && fastRt) {
    return {
      quadrant: 'fast_inaccurate_rushed',
      summary: 'Fast response latency paired with reduced accuracy — indicates speed-accuracy trade-off (rushing).',
    };
  }
  return {
    quadrant: 'slow_and_inaccurate',
    summary: 'Both response latency and accuracy show room for improvement.',
  };
}

/**
 * Computes a transparent 0-100 session performance score from raw metrics.
 * Never fabricates population percentiles; reflects internal task scoring rules.
 */
export function scoreSessionMetrics(session: AssessmentSession): number | null {
  if (session.status !== 'completed' || session.metrics.length === 0) {
    return null;
  }
  const m = session.metrics;
  const acc = getMetricValue(m, 'accuracy_pct');
  const rt = getMetricValue(m, 'median_rt_ms');
  const timeInZone = getMetricValue(m, 'time_in_zone_pct');
  const trackingErr = getMetricValue(m, 'tracking_error_px');
  const efficiency = getMetricValue(m, 'movement_efficiency_pct');
  const rtCv = getMetricValue(m, 'rt_cv_pct');
  const dualAccCost = getMetricValue(m, 'dual_task_accuracy_cost_pct');
  const dualRtCost = getMetricValue(m, 'dual_task_rt_cost_pct');
  const absTimingErr = getMetricValue(m, 'abs_timing_error_ms');
  const enduranceAccDrift = getMetricValue(m, 'endurance_accuracy_drift_pct');
  const timeToStop = getMetricValue(m, 'time_to_stop_ms');
  const prematureShotPct = getMetricValue(m, 'premature_moving_shots_pct');
  const clickRateHz = getMetricValue(m, 'click_rate_hz');
  const wmSpan = getMetricValue(m, 'working_memory_span');

  // Tracking-focused sessions
  if (timeInZone !== null && acc === null) {
    const errScore = trackingErr !== null ? clamp(100 - trackingErr * 1.4, 0, 100) : timeInZone;
    return roundTo(0.65 * timeInZone + 0.35 * errScore, 1);
  }

  // Anticipatory coincidence timing
  if (absTimingErr !== null) {
    const timingScore = clamp(100 - absTimingErr * 0.45, 0, 100);
    return roundTo(acc !== null ? 0.4 * acc + 0.6 * timingScore : timingScore, 1);
  }

  // Dual-task session: combine keyboard cost/acc AND mouse tracking zone when present
  if (
    dualAccCost !== null &&
    (session.assessmentType === 'coordination_dual_task' || timeInZone !== null)
  ) {
    const accBase = acc ?? 75;
    const accCostPenalty = clamp(Math.max(0, dualAccCost) * 1.3, 0, 45);
    const rtCostPenalty = dualRtCost !== null ? clamp(Math.max(0, dualRtCost) * 0.6, 0, 25) : 0;
    let dualScore = clamp(accBase - accCostPenalty * 0.5 - rtCostPenalty * 0.35, 0, 100);
    if (timeInZone !== null) {
      dualScore = 0.55 * dualScore + 0.45 * clamp(timeInZone, 0, 100);
    }
    return roundTo(dualScore, 1);
  }

  // Counter-strafe inertia session
  if (timeToStop !== null || prematureShotPct !== null) {
    const accComp = acc ?? 70;
    const stopComp = timeToStop !== null ? clamp(120 - timeToStop * 0.14, 15, 100) : accComp;
    const movePenalty = prematureShotPct !== null ? clamp(prematureShotPct * 0.45, 0, 35) : 0;
    return roundTo(clamp(0.6 * accComp + 0.4 * stopComp - movePenalty, 0, 100), 1);
  }

  if (acc === null && rt === null) return null;

  const accComponent = acc !== null ? clamp(acc, 0, 100) : 70;

  // Deliberate cognitive working-memory span / pattern tasks avoid twitch RT penalty
  if (
    session.assessmentType === 'cognitive_working_memory' ||
    session.assessmentType === 'cognitive_pattern_recognition'
  ) {
    const spanBonus = wmSpan !== null ? clamp(((wmSpan - 2) / 4) * 100, 30, 100) : accComponent;
    return roundTo(
      clamp(wmSpan !== null ? 0.65 * accComponent + 0.35 * spanBonus : accComponent, 0, 100),
      1
    );
  }

  // Multi-step compound or rule-conflict tasks naturally take ~500-1400ms vs 200ms simple RT
  const isMultiStepTask =
    session.assessmentType === 'coordination_moba_kiting' ||
    session.assessmentType === 'coordination_rts_macro' ||
    session.assessmentType === 'decision_target_priority' ||
    session.assessmentType === 'decision_conflicting_cues' ||
    session.assessmentType === 'cognitive_task_switching' ||
    session.assessmentType === 'cognitive_divided_attention';

  // Smooth RT mapping tailored to task complexity
  const rtComponent =
    rt !== null
      ? isMultiStepTask
        ? clamp(122 - rt * 0.055, 25, 100)
        : clamp(118 - rt * 0.125, 10, 100)
      : accComponent;

  // Guardrail: prevent fast-but-inaccurate runs from scoring artificially high
  const effectiveRtComponent =
    acc !== null && acc < 75 ? Math.min(rtComponent, acc + 10) : rtComponent;

  let composite = 0.6 * accComponent + 0.4 * effectiveRtComponent;

  // Integrated FPS/orbital coordination blends combat accuracy + continuous pursuit tracking
  if (
    timeInZone !== null &&
    (session.assessmentType === 'coordination_fps_integrated' ||
      session.assessmentType === 'coordination_transfer_unfamiliar')
  ) {
    const errScore = trackingErr !== null ? clamp(100 - trackingErr * 1.4, 0, 100) : timeInZone;
    const trackScore = 0.65 * clamp(timeInZone, 0, 100) + 0.35 * errScore;
    composite = 0.5 * accComponent + 0.5 * trackScore;
  }

  if (clickRateHz !== null) {
    const rateComp = clamp(clickRateHz * 16, 15, 100);
    composite = 0.75 * composite + 0.25 * rateComp;
  }

  if (efficiency !== null) {
    composite = 0.85 * composite + 0.15 * clamp(efficiency, 0, 100);
  }

  if (
    (session.domain === 'consistency' ||
      session.assessmentType === 'keyboard_sustained' ||
      session.assessmentType === 'cognitive_sustained_attention') &&
    (rtCv !== null || enduranceAccDrift !== null)
  ) {
    const cvScore = rtCv !== null ? clamp(100 - rtCv * 1.5, 0, 100) : 75;
    const driftPenalty =
      enduranceAccDrift !== null && enduranceAccDrift < 0
        ? Math.abs(enduranceAccDrift) * 1.1
        : 0;
    composite = clamp(0.65 * composite + 0.35 * cvScore - driftPenalty * 0.4, 0, 100);
  }

  return roundTo(clamp(composite, 0, 100), 1);
}

export function determineReliability(observationCount: number, hasInterrupted: boolean): ConfidenceLevel {
  if (observationCount >= 3 && !hasInterrupted) return 'high';
  if (observationCount >= 2 || (observationCount === 1 && !hasInterrupted)) {
    return observationCount >= 2 ? 'moderate' : 'low';
  }
  return 'low';
}

export function computeDomainSummaries(sessions: AssessmentSession[]): DomainScoreSummary[] {
  const completed = sessions.filter((s) => s.status === 'completed');

  return ALL_DOMAINS.map((domain) => {
    const domainCompleted = completed
      .filter((s) => s.domain === domain)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const domainInterrupted = sessions.some(
      (s) => s.domain === domain && s.status === 'interrupted'
    );

    if (domainCompleted.length === 0) {
      return {
        domain,
        score: null,
        provisional: true,
        reliability: 'low',
        observationCount: 0,
        latestSessionId: null,
        baselineScore: null,
        deltaFromBaseline: null,
        explanation: `No completed ${DOMAIN_LABELS[domain]} assessments recorded yet.`,
      };
    }

    const scored = domainCompleted
      .map((s) => ({ session: s, score: scoreSessionMetrics(s) }))
      .filter((x): x is { session: AssessmentSession; score: number } => x.score !== null);

    if (scored.length === 0) {
      return {
        domain,
        score: null,
        provisional: true,
        reliability: 'low',
        observationCount: domainCompleted.length,
        latestSessionId: domainCompleted[domainCompleted.length - 1].id,
        baselineScore: null,
        deltaFromBaseline: null,
        explanation: 'Sessions exist, but valid composite metrics were unavailable.',
      };
    }

    // Recent weighted average (latest 3 sessions) for current domain score
    const recent = scored.slice(-3);
    const currentScore = roundTo(mean(recent.map((r) => r.score)), 1);
    const baselineScore = scored[0].score;
    const deltaFromBaseline =
      scored.length >= 2 ? roundTo(currentScore - baselineScore, 1) : null;
    const provisional = scored.length < 2;
    const reliability = determineReliability(scored.length, domainInterrupted);

    return {
      domain,
      score: currentScore,
      provisional,
      reliability,
      observationCount: scored.length,
      latestSessionId: scored[scored.length - 1].session.id,
      baselineScore,
      deltaFromBaseline,
      explanation: provisional
        ? `Provisional score from 1 completed session. Run at least 1 more ${DOMAIN_LABELS[domain]} session to stabilize.`
        : `Derived from ${scored.length} completed session(s); recent average ${currentScore} vs baseline ${baselineScore}.`,
    };
  });
}

export function buildProgressSnapshot(
  playerId: string,
  sessions: AssessmentSession[],
  snapshotId: string
): ProgressSnapshot {
  const domainScores = computeDomainSummaries(sessions);
  const assessed = domainScores.filter((d) => d.score !== null);

  let integratedScore: number | null = null;
  if (assessed.length > 0) {
    let weightedSum = 0;
    let weightTotal = 0;
    for (const d of assessed) {
      const w = DOMAIN_WEIGHTS[d.domain];
      weightedSum += (d.score as number) * w;
      weightTotal += w;
    }
    integratedScore = weightTotal > 0 ? roundTo(weightedSum / weightTotal, 1) : null;
  }

  return {
    id: snapshotId,
    playerId,
    capturedAt: new Date().toISOString(),
    domainScores,
    integratedScore,
    integratedProvisional: assessed.length < 6,
    methodologyVersion: '1.0.0',
  };
}
