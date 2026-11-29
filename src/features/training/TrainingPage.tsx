import React, { useState } from 'react';
import { ArrowUpRight, Download, Dumbbell, RefreshCw, Repeat } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../app/AppContext';
import { IS_WEB_DEMO } from '../../services/gplClient';
import { EXERCISE_MAP, EXERCISE_REGISTRY } from '../../core/assessment-engine/exerciseRegistry';
import { getMetricValue } from '../../core/analytics-engine/scoringEngine';
import { evaluateRetentionAndTransfer } from '../../core/benchmarking/benchmarkEngine';
import { scaleConfigForDifficulty } from '../../core/training-engine/trainingEngine';
import { Badge, Button, Card, EmptyState, SectionHeader, TestInfoTooltip } from '../../components/ui';

type TrainingTab = 'plan' | 'exercises' | 'history' | 'reassessment';

export const TrainingPage: React.FC = () => {
  const {
    activePlayer,
    activeTrainingPlan,
    trainingSessions,
    assessmentSessions,
    startRunner,
    regenerateDiagnosticAndPlan,
    setActiveNav,
  } = useApp();

  const [tab, setTab] = useState<TrainingTab>('plan');

  if (IS_WEB_DEMO) {
    return (
      <EmptyState
        title="Personalized Adaptive Training — Windows Desktop App"
        description="Automated diagnostic-driven training plans, multi-session adaptive difficulty rules, and alternate-form / unfamiliar transfer reassessments require the local SQLite Desktop App."
        action={
          <Button onClick={() => setActiveNav('download')}>
            <Download className="h-4 w-4" />
            Install Full Windows Desktop App
          </Button>
        }
      />
    );
  }

  if (!activePlayer) {
    return (
      <EmptyState
        title="No Active Player Profile"
        description="Select or create a player profile to access personalized training plans."
      />
    );
  }

  const retentionReport = evaluateRetentionAndTransfer(assessmentSessions, trainingSessions);
  const twoDTrainingSessions = trainingSessions.filter(
    (t) => !t.exerciseId.startsWith('range3d_')
  );
  const completedTraining = twoDTrainingSessions
    .filter((t) => t.status === 'completed')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const progressionChartData = completedTraining.map((ts, idx) => ({
    session: `#${idx + 1}`,
    exercise: EXERCISE_MAP[ts.exerciseId]?.name ?? ts.exerciseId,
    difficulty: ts.difficultyLevel,
    performance:
      getMetricValue(ts.metrics, 'accuracy_pct') ??
      getMetricValue(ts.metrics, 'time_in_zone_pct') ??
      0,
  }));

  const launchTraining = (exerciseId: string, difficulty: number) => {
    startRunner({
      mode: 'training',
      exerciseId,
      trainingPlanId: activeTrainingPlan?.id ?? null,
      config: scaleConfigForDifficulty(exerciseId, difficulty),
    });
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Personalized Training & Adaptive Progression"
        subtitle="Evidence-linked exercises, transparent difficulty rules, and reassessment transfer verification."
        action={
          <Button variant="secondary" onClick={() => void regenerateDiagnosticAndPlan()}>
            <RefreshCw className="h-4 w-4" />
            Refresh Plan from Diagnostics
          </Button>
        }
      />

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['plan', 'Current Training Plan'],
            ['exercises', 'All Training Exercises'],
            ['history', `Training History & Progression (${twoDTrainingSessions.length})`],
            ['reassessment', 'Reassessment, Retention & Transfer'],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            size="sm"
            variant={tab === id ? 'primary' : 'secondary'}
            onClick={() => setTab(id)}
          >
            {label}
          </Button>
        ))}
      </div>

      {tab === 'plan' && (
        <div className="space-y-4">
          {!activeTrainingPlan ? (
            <EmptyState
              title="No Active Training Plan Generated Yet"
              description="Click 'Refresh Plan from Diagnostics' or complete an assessment to generate a personalized plan."
              action={
                <Button onClick={() => void regenerateDiagnosticAndPlan()}>
                  Generate Training Plan
                </Button>
              }
            />
          ) : (
            <>
              <Card elevated className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#7AAEFF]">
                    Active Personalized Plan
                  </div>
                  <div className="mt-1 text-sm text-[#F1F3F7]">
                    Completed Sessions:{' '}
                    <strong className="tabular-nums">
                      {activeTrainingPlan.completedSessionsCount} /{' '}
                      {activeTrainingPlan.reassessmentRecommendedAfterSessions}
                    </strong>{' '}
                    before scheduled reassessment
                  </div>
                </div>
                {activeTrainingPlan.completedSessionsCount >=
                  activeTrainingPlan.reassessmentRecommendedAfterSessions && (
                  <Button onClick={() => setTab('reassessment')}>
                    Reassessment Due — Open Transfer Check
                    <ArrowUpRight className="h-4 w-4" />
                  </Button>
                )}
              </Card>

              <div className="space-y-3">
                {activeTrainingPlan.exercises.map((item) => {
                  const def = EXERCISE_MAP[item.exerciseId];
                  return (
                    <Card key={item.exerciseId} className="relative flex flex-wrap items-center justify-between gap-4">
                      <div className="max-w-2xl pr-8">
                        <div className="flex items-center gap-2">
                          <Badge tone="blue">Priority #{item.order}</Badge>
                          <Badge tone="purple">Diff {item.targetDifficulty}/10</Badge>
                          <Badge tone="neutral">
                            {item.durationMinutes} min • {item.weeklyFrequency}x/wk
                          </Badge>
                        </div>
                        <h3 className="mt-2 text-base font-semibold text-[#F1F3F7]">
                          {item.exerciseName}
                        </h3>
                        <p className="mt-1 text-xs text-[#9299A8]">{item.selectionRationale}</p>
                        <p className="mt-1 text-[11px] text-[#35C98B]">
                          Progression Rule: {item.progressionCriteria}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 self-start">
                        <Button onClick={() => launchTraining(item.exerciseId, item.targetDifficulty)}>
                          <Dumbbell className="h-4 w-4" />
                          Start Training
                        </Button>
                        {def && (
                          <TestInfoTooltip
                            title={def.name}
                            about={def.shortDescription}
                            checks={def.purpose}
                            howToDo={def.instructions}
                          />
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'exercises' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {EXERCISE_REGISTRY.filter((e) => e.supportsTraining).map((ex) => (
            <Card key={ex.id} className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="purple">{ex.domain.replace('_', ' ').toUpperCase()}</Badge>
                  <TestInfoTooltip
                    title={ex.name}
                    about={ex.shortDescription}
                    checks={ex.purpose}
                    howToDo={ex.instructions}
                  />
                </div>
                <h3 className="mt-2 text-base font-semibold text-[#F1F3F7]">{ex.name}</h3>
                <p className="mt-1 text-xs text-[#9299A8]">{ex.shortDescription}</p>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-[#292F3B] pt-3">
                <span className="text-xs text-[#9299A8]">
                  Default Diff {ex.defaultConfig.difficultyLevel}/10
                </span>
                <Button
                  size="sm"
                  onClick={() => launchTraining(ex.id, ex.defaultConfig.difficultyLevel)}
                >
                  Train
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-5">
          {progressionChartData.length > 0 && (
            <Card>
              <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                Difficulty & Training Performance Progression
              </h3>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progressionChartData}>
                    <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                    <XAxis dataKey="session" stroke="#9299A8" fontSize={12} />
                    <YAxis yAxisId="perf" stroke="#9299A8" fontSize={12} domain={[0, 100]} />
                    <YAxis
                      yAxisId="diff"
                      orientation="right"
                      stroke="#8B7CFF"
                      fontSize={12}
                      domain={[1, 10]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#171B24',
                        borderColor: '#292F3B',
                        color: '#F1F3F7',
                      }}
                    />
                    <Line
                      yAxisId="perf"
                      type="monotone"
                      dataKey="performance"
                      name="Accuracy / Zone %"
                      stroke="#35C98B"
                      strokeWidth={2}
                    />
                    <Line
                      yAxisId="diff"
                      type="monotone"
                      dataKey="difficulty"
                      name="Difficulty (1-10)"
                      stroke="#8B7CFF"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          <Card>
            <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
              Training Sessions & Adaptive Difficulty Log
            </h3>
            {twoDTrainingSessions.length === 0 ? (
              <p className="text-xs text-[#9299A8]">No training sessions completed yet.</p>
            ) : (
              <div className="space-y-2.5">
                {twoDTrainingSessions.map((ts) => (
                  <div
                    key={ts.id}
                    className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-[#F1F3F7]">
                        {EXERCISE_MAP[ts.exerciseId]?.name ?? ts.exerciseId}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="purple">Diff {ts.difficultyLevel}</Badge>
                        <Badge tone={ts.status === 'completed' ? 'green' : 'amber'}>
                          {ts.status}
                        </Badge>
                      </div>
                    </div>
                    {ts.adjustment && (
                      <div className="mt-2 text-[#9299A8]">
                        <span className="font-medium text-[#7AAEFF]">
                          [{ts.adjustment.ruleApplied}]{' '}
                        </span>
                        {ts.adjustment.reason}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === 'reassessment' && (
        <div className="space-y-5">
          <Card elevated>
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Practiced vs. Transfer & Retention Evaluation
            </h3>
            <p className="mt-1 text-xs text-[#9299A8]">
              Distinguishes gains on practiced exercises from genuine transfer onto alternate layouts and unfamiliar integrated scenarios.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
                <div className="font-semibold text-[#F1F3F7]">1. Practiced Training Trend</div>
                <div className="mt-1 text-[#9299A8]">
                  Sessions: {retentionReport.practicedExerciseTrend.sessionCount} | Delta:{' '}
                  {retentionReport.practicedExerciseTrend.delta !== null
                    ? `${retentionReport.practicedExerciseTrend.delta >= 0 ? '+' : ''}${retentionReport.practicedExerciseTrend.delta}%`
                    : 'Insufficient sessions'}
                </div>
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
                <div className="font-semibold text-[#F1F3F7]">2. Alternate-Form Transfer</div>
                <p className="mt-1 text-[#9299A8]">{retentionReport.alternateFormTransfer.explanation}</p>
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
                <div className="font-semibold text-[#F1F3F7]">3. Unfamiliar Integrated Transfer</div>
                <p className="mt-1 text-[#9299A8]">
                  {retentionReport.unfamiliarIntegratedTransfer.explanation}
                </p>
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
                <div className="font-semibold text-[#F1F3F7]">4. Retention After Gap</div>
                <p className="mt-1 text-[#9299A8]">{retentionReport.retentionAfterGap.explanation}</p>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
              Launch Alternate & Transfer Reassessment Tasks
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {['mouse_precision_alt', 'mouse_tracking_alt', 'coordination_transfer_unfamiliar'].map(
                (id) => {
                  const ex = EXERCISE_MAP[id];
                  if (!ex) return null;
                  return (
                    <div
                      key={id}
                      className="flex flex-col justify-between rounded-lg border border-[#292F3B] bg-[#11141B] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Badge tone={ex.variant === 'transfer' ? 'amber' : 'purple'}>
                            {ex.variant.toUpperCase()}
                          </Badge>
                          <TestInfoTooltip
                            title={ex.name}
                            about={ex.shortDescription}
                            checks={ex.purpose}
                            howToDo={ex.instructions}
                          />
                        </div>
                        <div className="mt-2 font-semibold text-[#F1F3F7]">{ex.name}</div>
                        <p className="mt-1 text-xs text-[#9299A8]">{ex.shortDescription}</p>
                      </div>
                      <Button
                        size="sm"
                        className="mt-4"
                        onClick={() =>
                          startRunner({
                            mode: 'assessment',
                            exerciseId: ex.id,
                            config: { ...ex.defaultConfig, seed: Date.now() % 1000000 },
                            isReassessment: true,
                          })
                        }
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        Run Reassessment
                      </Button>
                    </div>
                  );
                }
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
};
