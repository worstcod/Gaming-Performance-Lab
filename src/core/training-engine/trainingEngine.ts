import {
  AssessmentConfiguration,
  AssessmentDomain,
  AssessmentSession,
  DiagnosticReport,
  DifficultyAdjustmentRecord,
  PlayerProfile,
  TrainingExercisePlanItem,
  TrainingPlan,
  TrainingSession,
} from '../../types/models';
import { EXERCISE_MAP, EXERCISE_REGISTRY } from '../assessment-engine/exerciseRegistry';
import {
  computeDomainSummaries,
  evaluateSpeedAccuracyTradeoff,
  getMetricValue,
} from '../analytics-engine/scoringEngine';
import { clamp, roundTo } from '../analytics-engine/metricCalculator';

const FPS_DOMAIN_RELEVANCE: Record<AssessmentDomain, number> = {
  mouse: 1.0,
  coordination: 1.0,
  reaction: 0.92,
  decision_making: 0.88,
  visual: 0.85,
  keyboard: 0.85,
  consistency: 0.8,
  cognitive: 0.78,
};

export function generatePersonalizedTrainingPlan(params: {
  planId: string;
  player: PlayerProfile;
  sessions: AssessmentSession[];
  diagnosticReport: DiagnosticReport | null;
  existingTrainingSessions?: TrainingSession[];
}): TrainingPlan {
  const completedSessions = params.sessions.filter((s) => s.status === 'completed');
  const domainSummaries = computeDomainSummaries(completedSessions);
  const findings = params.diagnosticReport?.findings ?? [];

  const candidateMap = new Map<
    string,
    {
      exerciseId: string;
      priorityScore: number;
      rationales: string[];
      linkedFindingIds: string[];
      difficulty: number;
    }
  >();

  // 1. Prioritize exercises directly linked to active diagnostic findings
  for (const finding of findings) {
    const confWeight =
      finding.confidence === 'high' ? 1.0 : finding.confidence === 'moderate' ? 0.82 : 0.65;
    for (const exId of finding.suggestedTrainingFocus) {
      const def = EXERCISE_MAP[exId];
      if (!def || !def.supportsTraining) continue;

      const relevance =
        params.player.preferredGenre === 'fps' ? FPS_DOMAIN_RELEVANCE[def.domain] : 0.85;
      const score = roundTo(finding.severityScore * confWeight * relevance, 1);

      const existing = candidateMap.get(exId);
      if (existing) {
        existing.priorityScore = Math.max(existing.priorityScore, score) + 5;
        existing.linkedFindingIds.push(finding.id);
        existing.rationales.push(`Addresses "${finding.title}" (${finding.confidence} confidence).`);
      } else {
        candidateMap.set(exId, {
          exerciseId: exId,
          priorityScore: score,
          linkedFindingIds: [finding.id],
          rationales: [`Selected for diagnostic finding: "${finding.title}" (${finding.confidence} confidence).`],
          difficulty: def.defaultConfig.difficultyLevel,
        });
      }
    }
  }

  // 2. Add exercises for lowest-scoring assessed domains if plan has < 4 exercises
  const weakDomains = domainSummaries
    .filter((d) => d.score !== null)
    .sort((a, b) => (a.score ?? 100) - (b.score ?? 100));

  for (const ds of weakDomains) {
    if (candidateMap.size >= 5) break;
    const domainExercises = EXERCISE_REGISTRY.filter(
      (e) => e.domain === ds.domain && e.supportsTraining && !candidateMap.has(e.id)
    );
    if (domainExercises.length > 0) {
      const chosen = domainExercises[0];
      const gap = Math.max(20, 100 - (ds.score ?? 70));
      candidateMap.set(chosen.id, {
        exerciseId: chosen.id,
        priorityScore: roundTo(gap * 0.8, 1),
        linkedFindingIds: [],
        rationales: [
          `Targets ${ds.domain.replace('_', ' ')} domain (current score ${ds.score}/100${ds.provisional ? ', provisional' : ''}).`,
        ],
        difficulty: chosen.defaultConfig.difficultyLevel,
      });
    }
  }

  // 3. Fallback starter curriculum for brand-new players who have not completed assessments yet
  if (candidateMap.size === 0) {
    const starterIds = [
      'mouse_basic_acquisition',
      'mouse_tracking',
      'keyboard_directional',
      'reaction_choice',
      'coordination_dual_task',
    ];
    starterIds.forEach((id, idx) => {
      const def = EXERCISE_MAP[id];
      if (!def) return;
      candidateMap.set(id, {
        exerciseId: id,
        priorityScore: 70 - idx * 5,
        linkedFindingIds: [],
        rationales: [
          'Starter foundational exercise selected because no completed diagnostic assessments exist yet. Run Assessment to personalize priorities.',
        ],
        difficulty: def.defaultConfig.difficultyLevel,
      });
    });
  }

  // Sort by priorityScore and adjust starting difficulty from prior training history
  const priorTraining = params.existingTrainingSessions ?? [];
  const ordered = [...candidateMap.values()]
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 5);

  const exercises: TrainingExercisePlanItem[] = ordered.map((item, idx) => {
    const def = EXERCISE_MAP[item.exerciseId]!;
    const matchingPrior = priorTraining
      .filter((t) => t.exerciseId === item.exerciseId && t.status === 'completed')
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const latestDifficulty =
      matchingPrior.length > 0
        ? matchingPrior[matchingPrior.length - 1].difficultyLevel
        : item.difficulty;

    return {
      exerciseId: item.exerciseId,
      exerciseName: def.name,
      domain: def.domain,
      order: idx + 1,
      priorityScore: clamp(item.priorityScore, 10, 100),
      selectionRationale: item.rationales.join(' '),
      targetDifficulty: latestDifficulty,
      durationMinutes: def.domain === 'consistency' ? 4 : 3,
      weeklyFrequency: idx < 2 ? 4 : 3,
      progressionCriteria:
        'Maintain >=85% accuracy (or >=78% time-on-target) across 2 consecutive blocks without speed-accuracy rushing.',
      linkedFindingIds: item.linkedFindingIds,
    };
  });

  return {
    id: params.planId,
    playerId: params.player.id,
    sourceDiagnosticId: params.diagnosticReport?.id ?? null,
    sourceSessionIds: completedSessions.map((s) => s.id),
    createdAt: new Date().toISOString(),
    status: 'active',
    reassessmentRecommendedAfterSessions: 6,
    completedSessionsCount: 0,
    exercises,
  };
}

/**
 * Transparent multi-session adaptive difficulty engine.
 * Never increases difficulty after a single trial; checks consecutive session stability
 * and guards against speed-accuracy rushing.
 */
export function evaluateAdaptiveDifficulty(params: {
  exerciseId: string;
  currentDifficulty: number;
  recentSessionsForExercise: TrainingSession[];
}): DifficultyAdjustmentRecord {
  const now = new Date().toISOString();
  const completed = params.recentSessionsForExercise
    .filter((s) => s.exerciseId === params.exerciseId && s.status === 'completed')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  if (completed.length === 0) {
    return {
      previousDifficulty: params.currentDifficulty,
      newDifficulty: params.currentDifficulty,
      reason: 'No completed training sessions recorded yet for this exercise.',
      ruleApplied: 'HOLD_NO_HISTORY',
      timestamp: now,
    };
  }

  const latest = completed[completed.length - 1];
  const latestAcc =
    getMetricValue(latest.metrics, 'accuracy_pct') ??
    getMetricValue(latest.metrics, 'time_in_zone_pct');
  const latestRt = getMetricValue(latest.metrics, 'median_rt_ms');
  const tradeoff = evaluateSpeedAccuracyTradeoff(latestAcc, latestRt);

  // Guardrail 1: Speed-accuracy trade-off (rushing) must never increase difficulty
  if (tradeoff.quadrant === 'fast_inaccurate_rushed') {
    const nextDiff = clamp(roundTo(params.currentDifficulty - 0.5, 1), 1, 10);
    return {
      previousDifficulty: params.currentDifficulty,
      newDifficulty: nextDiff,
      reason:
        'Faster responses were accompanied by reduced accuracy (speed-accuracy rushing). Difficulty lowered/held to restore precision before progressing.',
      ruleApplied: 'GUARDRAIL_SPEED_ACCURACY_TRADEOFF',
      timestamp: now,
    };
  }

  // Guardrail 2: Substantial accuracy deterioration -> reduce difficulty
  if (latestAcc !== null && latestAcc < 65) {
    const nextDiff = clamp(roundTo(params.currentDifficulty - 1, 1), 1, 10);
    return {
      previousDifficulty: params.currentDifficulty,
      newDifficulty: nextDiff,
      reason: `Performance dropped to ${latestAcc}% (<65% threshold). Difficulty reduced from ${params.currentDifficulty} to ${nextDiff} to stabilize fundamentals.`,
      ruleApplied: 'REDUCE_LOW_ACCURACY',
      timestamp: now,
    };
  }

  // Progression Rule: Require >= 2 consecutive completed sessions at >= 85% accuracy (or >= 78% time-in-zone)
  if (completed.length >= 2) {
    const prev = completed[completed.length - 2];
    const prevAcc =
      getMetricValue(prev.metrics, 'accuracy_pct') ??
      getMetricValue(prev.metrics, 'time_in_zone_pct');

    const threshold =
      getMetricValue(latest.metrics, 'time_in_zone_pct') !== null ? 78 : 85;

    if (
      latestAcc !== null &&
      prevAcc !== null &&
      latestAcc >= threshold &&
      prevAcc >= threshold
    ) {
      const nextDiff = clamp(roundTo(params.currentDifficulty + 0.5, 1), 1, 10);
      return {
        previousDifficulty: params.currentDifficulty,
        newDifficulty: nextDiff,
        reason: `Consistent performance across 2 consecutive sessions (${prevAcc}% and ${latestAcc}% >= ${threshold}%). Difficulty stepped up to ${nextDiff}.`,
        ruleApplied: 'PROGRESS_CONSECUTIVE_MASTERY',
        timestamp: now,
      };
    }
  }

  return {
    previousDifficulty: params.currentDifficulty,
    newDifficulty: params.currentDifficulty,
    reason: `Maintaining difficulty ${params.currentDifficulty} (${latestAcc !== null ? `${latestAcc}%` : 'recorded'} — awaiting 2 consecutive mastery sessions before stepping up).`,
    ruleApplied: 'HOLD_CONSOLIDATING',
    timestamp: now,
  };
}

/**
 * Applies a numeric difficulty level (1-10) onto an exercise configuration cleanly.
 */
export function scaleConfigForDifficulty(
  exerciseId: string,
  difficultyLevel: number
): AssessmentConfiguration {
  const def = EXERCISE_MAP[exerciseId];
  const base = def.defaultConfig;
  const delta = difficultyLevel - base.difficultyLevel;

  return {
    ...base,
    variant: 'training',
    difficultyLevel,
    targetSizePx: clamp(Math.round(base.targetSizePx - delta * 2.5), 16, 80),
    targetSpeedPxPerSec:
      base.targetSpeedPxPerSec > 0
        ? clamp(Math.round(base.targetSpeedPxPerSec + delta * 24), 80, 460)
        : 0,
    responseWindowMs: clamp(Math.round(base.responseWindowMs - delta * 120), 750, 8000),
    distractorCount:
      base.distractorCount > 0
        ? clamp(Math.round(base.distractorCount + delta * 1.5), 1, 28)
        : 0,
    seed: Date.now() % 1000000,
  };
}
