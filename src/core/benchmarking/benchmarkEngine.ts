import { AssessmentSession, TrainingSession } from '../../types/models';
import { getMetricValue, scoreSessionMetrics } from '../analytics-engine/scoringEngine';
import { mean, roundTo } from '../analytics-engine/metricCalculator';

export interface RetentionTransferReport {
  practicedExerciseTrend: {
    sessionCount: number;
    firstScore: number | null;
    latestScore: number | null;
    delta: number | null;
  };
  alternateFormTransfer: {
    sessionCount: number;
    baselineScore: number | null;
    latestScore: number | null;
    delta: number | null;
    status: 'verified_transfer' | 'limited_transfer' | 'not_assessed';
    explanation: string;
  };
  unfamiliarIntegratedTransfer: {
    sessionCount: number;
    baselineScore: number | null;
    latestScore: number | null;
    delta: number | null;
    status: 'verified_transfer' | 'limited_transfer' | 'not_assessed';
    explanation: string;
  };
  retentionAfterGap: {
    maxGapDays: number;
    scoreDeltaAfterGap: number | null;
    status: 'retained' | 'partial_decay' | 'insufficient_history';
    explanation: string;
  };
}

export function evaluateRetentionAndTransfer(
  assessments: AssessmentSession[],
  trainingSessions: TrainingSession[]
): RetentionTransferReport {
  const completedAssessments = assessments
    .filter((s) => s.status === 'completed')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  // 1. Practiced exercise trend (from training sessions)
  const completedTraining = trainingSessions
    .filter((t) => t.status === 'completed')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const trainingAccs = completedTraining
    .map((t) => getMetricValue(t.metrics, 'accuracy_pct') ?? getMetricValue(t.metrics, 'time_in_zone_pct'))
    .filter((v): v is number => v !== null);

  const practicedFirst = trainingAccs.length > 0 ? trainingAccs[0] : null;
  const practicedLatest = trainingAccs.length > 0 ? trainingAccs[trainingAccs.length - 1] : null;

  // 2. Alternate-form assessments
  const altScored = completedAssessments
    .filter((s) => s.variant === 'alternate')
    .map((s) => ({ session: s, score: scoreSessionMetrics(s) }))
    .filter((x): x is { session: AssessmentSession; score: number } => x.score !== null);

  const altBase = altScored.length > 0 ? altScored[0].score : null;
  const altLatest = altScored.length > 0 ? altScored[altScored.length - 1].score : null;
  const altDelta = altBase !== null && altLatest !== null && altScored.length >= 2
    ? roundTo(altLatest - altBase, 1)
    : null;

  const altStatus: RetentionTransferReport['alternateFormTransfer']['status'] =
    altScored.length < 2
      ? 'not_assessed'
      : (altDelta ?? 0) >= 3
      ? 'verified_transfer'
      : 'limited_transfer';

  const altExplanation =
    altScored.length === 0
      ? 'No alternate-form reassessments completed yet.'
      : altScored.length === 1
      ? 'One alternate-form baseline recorded; complete a follow-up alternate reassessment after training to evaluate transfer.'
      : (altDelta ?? 0) >= 3
      ? `Alternate-form score changed by +${altDelta} pts across ${altScored.length} sessions, suggesting transfer beyond practiced layouts.`
      : `Alternate-form score changed by ${altDelta} pts; practiced gains have not yet strongly generalized to alternate layouts.`;

  // 3. Unfamiliar integrated transfer task
  const transferScored = completedAssessments
    .filter((s) => s.variant === 'transfer')
    .map((s) => ({ session: s, score: scoreSessionMetrics(s) }))
    .filter((x): x is { session: AssessmentSession; score: number } => x.score !== null);

  const trBase = transferScored.length > 0 ? transferScored[0].score : null;
  const trLatest = transferScored.length > 0 ? transferScored[transferScored.length - 1].score : null;
  const trDelta = trBase !== null && trLatest !== null && transferScored.length >= 2
    ? roundTo(trLatest - trBase, 1)
    : null;

  const trStatus: RetentionTransferReport['unfamiliarIntegratedTransfer']['status'] =
    transferScored.length < 2
      ? 'not_assessed'
      : (trDelta ?? 0) >= 3
      ? 'verified_transfer'
      : 'limited_transfer';

  const trExplanation =
    transferScored.length === 0
      ? 'Unfamiliar Integrated Transfer Task has not been run yet.'
      : transferScored.length === 1
      ? 'Transfer baseline captured. Re-run after training to test generalization to unfamiliar integrated demands.'
      : (trDelta ?? 0) >= 3
      ? `Score on unfamiliar integrated tasks improved by +${trDelta} pts, indicating genuine cross-task transfer.`
      : `Transfer delta is ${trDelta} pts; further integrated scenario practice may be needed.`;

  // 4. Retention after practice gap (>= 2 days between assessments)
  let maxGapDays = 0;
  let scoreDeltaAfterGap: number | null = null;
  const standardScored = completedAssessments
    .filter((s) => s.variant === 'standard')
    .map((s) => ({ session: s, score: scoreSessionMetrics(s) }))
    .filter((x): x is { session: AssessmentSession; score: number } => x.score !== null);

  for (let i = 1; i < standardScored.length; i += 1) {
    const prevMs = Date.parse(standardScored[i - 1].session.startedAt);
    const currMs = Date.parse(standardScored[i].session.startedAt);
    const gapDays = (currMs - prevMs) / (1000 * 60 * 60 * 24);
    if (gapDays > maxGapDays) {
      maxGapDays = roundTo(gapDays, 1);
      scoreDeltaAfterGap = roundTo(standardScored[i].score - standardScored[i - 1].score, 1);
    }
  }

  let retentionStatus: RetentionTransferReport['retentionAfterGap']['status'] = 'insufficient_history';
  let retentionExplanation =
    'Retention evaluation requires multiple assessments separated by at least 2 days.';
  if (maxGapDays >= 2 && scoreDeltaAfterGap !== null) {
    if (scoreDeltaAfterGap >= -3) {
      retentionStatus = 'retained';
      retentionExplanation = `Across a ${maxGapDays}-day interval, performance changed by ${scoreDeltaAfterGap >= 0 ? '+' : ''}${scoreDeltaAfterGap} pts, indicating stable retention.`;
    } else {
      retentionStatus = 'partial_decay';
      retentionExplanation = `Across a ${maxGapDays}-day interval, performance dropped by ${scoreDeltaAfterGap} pts, suggesting partial retention decay.`;
    }
  }

  return {
    practicedExerciseTrend: {
      sessionCount: completedTraining.length,
      firstScore: practicedFirst !== null ? roundTo(practicedFirst, 1) : null,
      latestScore: practicedLatest !== null ? roundTo(practicedLatest, 1) : null,
      delta:
        practicedFirst !== null && practicedLatest !== null && trainingAccs.length >= 2
          ? roundTo(practicedLatest - practicedFirst, 1)
          : null,
    },
    alternateFormTransfer: {
      sessionCount: altScored.length,
      baselineScore: altBase,
      latestScore: altLatest,
      delta: altDelta,
      status: altStatus,
      explanation: altExplanation,
    },
    unfamiliarIntegratedTransfer: {
      sessionCount: transferScored.length,
      baselineScore: trBase,
      latestScore: trLatest,
      delta: trDelta,
      status: trStatus,
      explanation: trExplanation,
    },
    retentionAfterGap: {
      maxGapDays,
      scoreDeltaAfterGap,
      status: retentionStatus,
      explanation: retentionExplanation,
    },
  };
}

export interface SessionComparison {
  sessionAId: string;
  sessionBId: string;
  exerciseId: string;
  deltas: {
    metricName: string;
    label: string;
    unit: string;
    valueA: number;
    valueB: number;
    delta: number;
  }[];
  meanChangeSummary: string;
}

export function compareTwoSessions(
  sessionA: AssessmentSession,
  sessionB: AssessmentSession
): SessionComparison {
  const deltas: SessionComparison['deltas'] = [];
  for (const mB of sessionB.metrics) {
    const mA = sessionA.metrics.find((m) => m.name === mB.name && m.valid);
    if (mA && mB.valid) {
      deltas.push({
        metricName: mB.name,
        label: mB.label,
        unit: mB.unit,
        valueA: mA.value,
        valueB: mB.value,
        delta: roundTo(mB.value - mA.value, 2),
      });
    }
  }

  const accDelta = deltas.find((d) => d.metricName === 'accuracy_pct')?.delta;
  const rtDelta = deltas.find((d) => d.metricName === 'median_rt_ms')?.delta;

  let summary = `Compared ${deltas.length} shared metrics.`;
  if (accDelta !== undefined && rtDelta !== undefined) {
    if (accDelta >= 0 && rtDelta <= 0) {
      summary = `Accuracy changed by +${accDelta}% while median RT improved by ${rtDelta} ms (joint improvement).`;
    } else if (accDelta < -3 && rtDelta < -15) {
      summary = `Median RT became faster (${rtDelta} ms) at the expense of accuracy (${accDelta}%) — speed-accuracy trade-off.`;
    } else {
      summary = `Accuracy delta: ${accDelta >= 0 ? '+' : ''}${accDelta}%; Median RT delta: ${rtDelta >= 0 ? '+' : ''}${rtDelta} ms.`;
    }
  } else if (deltas.length > 0) {
    summary = `Average metric shift magnitude across ${deltas.length} indicators: ${roundTo(mean(deltas.map((d) => Math.abs(d.delta))), 1)}.`;
  }

  return {
    sessionAId: sessionA.id,
    sessionBId: sessionB.id,
    exerciseId: sessionB.assessmentType,
    deltas,
    meanChangeSummary: summary,
  };
}
