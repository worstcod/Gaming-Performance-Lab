import { describe, expect, it } from 'vitest';
import {
  computeDomainSummaries,
  evaluateSpeedAccuracyTradeoff,
  scoreSessionMetrics,
} from '../../src/core/analytics-engine/scoringEngine';
import { generateDiagnosticReport } from '../../src/core/diagnostic-engine/diagnosticEngine';
import {
  evaluateAdaptiveDifficulty,
  generatePersonalizedTrainingPlan,
} from '../../src/core/training-engine/trainingEngine';
import { evaluateRetentionAndTransfer } from '../../src/core/benchmarking/benchmarkEngine';
import { AssessmentSession, PlayerProfile, TrainingSession } from '../../src/types/models';
import { EXERCISE_MAP } from '../../src/core/assessment-engine/exerciseRegistry';

function makeSession(
  id: string,
  exerciseId: string,
  metrics: { name: string; label: string; value: number; unit: string }[],
  overrides: Partial<AssessmentSession> = {}
): AssessmentSession {
  const def = EXERCISE_MAP[exerciseId]!;
  return {
    id,
    playerId: 'p1',
    deviceProfileId: null,
    assessmentType: exerciseId,
    domain: def.domain,
    variant: def.variant,
    startedAt: '2026-11-20T10:00:00.000Z',
    completedAt: '2026-11-20T10:02:00.000Z',
    configuration: def.defaultConfig,
    status: 'completed',
    interruptionReason: null,
    metrics: metrics.map((m) => ({
      ...m,
      calculationVersion: '1.0.0',
      valid: true,
      sampleSize: 16,
    })),
    ...overrides,
  };
}

const samplePlayer: PlayerProfile = {
  id: 'p1',
  name: 'Tester',
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  preferredGenre: 'fps',
  preferredGame: 'Valorant',
  experienceLevel: 'competitive',
  playFrequency: '5_to_15h',
  settings: {
    preferredAssessmentMode: 'windowed',
    audioEnabled: true,
    showDetailedStats: true,
    targetColorTheme: 'cyan',
    reduceMotionEffects: false,
    crosshairStyle: 'cross_dot',
    crosshairColor: '#35C98B',
    crosshairSize: 14,
  },
};

describe('Scoring, Diagnostics, Training & Transfer Engines', () => {
  it('flags speed-accuracy trade-off when fast RT coincides with low accuracy', () => {
    const tradeoff = evaluateSpeedAccuracyTradeoff(62, 230);
    expect(tradeoff.quadrant).toBe('fast_inaccurate_rushed');
  });

  it('excludes interrupted sessions from domain summaries', () => {
    const sessions = [
      makeSession('s1', 'mouse_precision', [
        { name: 'accuracy_pct', label: 'Accuracy', value: 90, unit: '%' },
        { name: 'median_rt_ms', label: 'Median RT', value: 300, unit: 'ms' },
      ]),
      makeSession(
        's2',
        'mouse_precision',
        [{ name: 'accuracy_pct', label: 'Accuracy', value: 10, unit: '%' }],
        { status: 'interrupted', interruptionReason: 'Focus lost' }
      ),
    ];
    const summaries = computeDomainSummaries(sessions);
    const mouse = summaries.find((d) => d.domain === 'mouse')!;
    expect(mouse.observationCount).toBe(1);
    expect(mouse.provisional).toBe(true);
    expect(scoreSessionMetrics(sessions[1])).toBeNull();
  });

  it('identifies tracking & coordination bottlenecks despite strong stationary precision', () => {
    const sessions = [
      makeSession('s1', 'mouse_precision', [
        { name: 'accuracy_pct', label: 'Accuracy', value: 92, unit: '%' },
        { name: 'endpoint_error_px', label: 'Endpoint Error', value: 6, unit: 'px' },
      ]),
      makeSession('s2', 'mouse_tracking', [
        { name: 'time_in_zone_pct', label: 'Time on Target', value: 48, unit: '%' },
        { name: 'tracking_error_px', label: 'Tracking RMSE', value: 42, unit: 'px' },
      ]),
      makeSession('s3', 'coordination_dual_task', [
        { name: 'dual_task_accuracy_cost_pct', label: 'Dual-Task Accuracy Cost', value: 24, unit: '%' },
        { name: 'dual_task_rt_cost_pct', label: 'Dual-Task RT Cost', value: 21, unit: '%' },
      ]),
    ];

    const report = generateDiagnosticReport({
      reportId: 'r1',
      playerId: 'p1',
      sessions,
      latestDevice: null,
    });

    expect(report.findings.some((f) => f.category === 'tracking_instability')).toBe(true);
    expect(report.findings.some((f) => f.category === 'coordination_interference')).toBe(true);

    const plan = generatePersonalizedTrainingPlan({
      planId: 'plan1',
      player: samplePlayer,
      sessions,
      diagnosticReport: report,
    });
    expect(plan.exercises.length).toBeGreaterThan(0);
    expect(
      plan.exercises.some(
        (e) =>
          e.exerciseId === 'mouse_tracking' || e.exerciseId === 'coordination_dual_task'
      )
    ).toBe(true);
  });

  it('guards adaptive difficulty against rushing and steps up only after consecutive mastery', () => {
    const rushedSession: TrainingSession = {
      id: 't1',
      playerId: 'p1',
      trainingPlanId: 'plan1',
      exerciseId: 'mouse_precision',
      domain: 'mouse',
      startedAt: '2026-11-21T10:00:00.000Z',
      completedAt: '2026-11-21T10:03:00.000Z',
      difficultyLevel: 5,
      status: 'completed',
      metrics: [
        { name: 'accuracy_pct', label: 'Accuracy', value: 60, unit: '%', calculationVersion: '1.0.0', valid: true, sampleSize: 16 },
        { name: 'median_rt_ms', label: 'Median RT', value: 240, unit: 'ms', calculationVersion: '1.0.0', valid: true, sampleSize: 16 },
      ],
      adjustment: null,
    };

    const rushedAdj = evaluateAdaptiveDifficulty({
      exerciseId: 'mouse_precision',
      currentDifficulty: 5,
      recentSessionsForExercise: [rushedSession],
    });
    expect(rushedAdj.ruleApplied).toBe('GUARDRAIL_SPEED_ACCURACY_TRADEOFF');
    expect(rushedAdj.newDifficulty).toBe(4.5);

    const mastery1: TrainingSession = {
      ...rushedSession,
      id: 't2',
      startedAt: '2026-11-22T10:00:00.000Z',
      metrics: [
        { name: 'accuracy_pct', label: 'Accuracy', value: 90, unit: '%', calculationVersion: '1.0.0', valid: true, sampleSize: 16 },
        { name: 'median_rt_ms', label: 'Median RT', value: 330, unit: 'ms', calculationVersion: '1.0.0', valid: true, sampleSize: 16 },
      ],
    };
    const mastery2: TrainingSession = {
      ...mastery1,
      id: 't3',
      startedAt: '2026-11-23T10:00:00.000Z',
    };

    const stepUpAdj = evaluateAdaptiveDifficulty({
      exerciseId: 'mouse_precision',
      currentDifficulty: 5,
      recentSessionsForExercise: [mastery1, mastery2],
    });
    expect(stepUpAdj.ruleApplied).toBe('PROGRESS_CONSECUTIVE_MASTERY');
    expect(stepUpAdj.newDifficulty).toBe(5.5);
  });

  it('distinguishes alternate-form transfer and gap retention', () => {
    const assessments = [
      makeSession(
        'a1',
        'mouse_precision_alt',
        [
          { name: 'accuracy_pct', label: 'Accuracy', value: 72, unit: '%' },
          { name: 'median_rt_ms', label: 'Median RT', value: 420, unit: 'ms' },
        ],
        { startedAt: '2026-11-10T10:00:00.000Z' }
      ),
      makeSession(
        'a2',
        'mouse_precision_alt',
        [
          { name: 'accuracy_pct', label: 'Accuracy', value: 88, unit: '%' },
          { name: 'median_rt_ms', label: 'Median RT', value: 330, unit: 'ms' },
        ],
        { startedAt: '2026-11-18T10:00:00.000Z' }
      ),
    ];

    const report = evaluateRetentionAndTransfer(assessments, []);
    expect(report.alternateFormTransfer.status).toBe('verified_transfer');
    expect(report.alternateFormTransfer.delta).toBeGreaterThan(5);
  });

  it('blends mouse tracking into dual-task score, scores counter-strafe, and flags decision gaps', () => {
    const dualZeroTrack = makeSession('d1', 'coordination_dual_task', [
      { name: 'accuracy_pct', label: 'Accuracy', value: 100, unit: '%' },
      { name: 'dual_task_accuracy_cost_pct', label: 'Cost', value: 0, unit: '%' },
      { name: 'time_in_zone_pct', label: 'Time in Zone', value: 0, unit: '%' },
    ]);
    expect(scoreSessionMetrics(dualZeroTrack)).toBeLessThan(60);

    const counterStrafeSlow = makeSession('cs1', 'keyboard_counter_strafe', [
      { name: 'accuracy_pct', label: 'Accuracy', value: 85, unit: '%' },
      { name: 'time_to_stop_ms', label: 'Stop', value: 320, unit: 'ms' },
      { name: 'premature_moving_shots_pct', label: 'Moving', value: 40, unit: '%' },
    ]);
    const csScore = scoreSessionMetrics(counterStrafeSlow)!;
    expect(csScore).toBeGreaterThan(20);
    expect(csScore).toBeLessThan(75);

    const decSess = makeSession('dec1', 'decision_conflicting_cues', [
      { name: 'accuracy_pct', label: 'Accuracy', value: 62, unit: '%' },
      { name: 'median_rt_ms', label: 'Median RT', value: 940, unit: 'ms' },
    ]);
    const diag = generateDiagnosticReport({
      reportId: 'r-dec',
      playerId: 'p1',
      sessions: [decSess],
      latestDevice: null,
    });
    expect(diag.findings.some((f) => f.category === 'decision_error')).toBe(true);
  });
});
