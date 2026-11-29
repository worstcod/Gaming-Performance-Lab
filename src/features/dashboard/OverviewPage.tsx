import React from 'react';
import { ArrowRight, Crosshair, Dumbbell, Flame, ShieldAlert } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { IS_WEB_DEMO } from '../../services/gplClient';
import {
  computeDomainSummaries,
  DOMAIN_LABELS,
  scoreSessionMetrics,
} from '../../core/analytics-engine/scoringEngine';
import { EXERCISE_MAP } from '../../core/assessment-engine/exerciseRegistry';
import { scaleConfigForDifficulty } from '../../core/training-engine/trainingEngine';
import {
  Badge,
  Button,
  Card,
  ConfidencePill,
  EmptyState,
  MetricTile,
  SectionHeader,
} from '../../components/ui';

export const OverviewPage: React.FC = () => {
  const {
    activePlayer,
    latestDevice,
    assessmentSessions,
    latestDiagnostic,
    activeTrainingPlan,
    trainingSessions,
    progressSnapshots,
    setActiveNav,
    startRunner,
  } = useApp();

  if (!activePlayer) {
    return (
      <EmptyState
        title="No Active Player Profile"
        description="Create a local player profile to begin scientific performance assessment and personalized training."
        action={<Button onClick={() => setActiveNav('profile')}>Create Player Profile</Button>}
      />
    );
  }

  const completedSessions = assessmentSessions.filter((s) => s.status === 'completed');
  const domainSummaries = computeDomainSummaries(assessmentSessions);
  const assessedDomains = domainSummaries.filter((d) => d.score !== null);
  const latestSnapshot =
    progressSnapshots.length > 0 ? progressSnapshots[progressSnapshots.length - 1] : null;

  const topFinding = latestDiagnostic?.findings[0] ?? null;
  const topTrainingExercise = activeTrainingPlan?.exercises[0] ?? null;

  const nextActionText =
    completedSessions.length === 0
      ? 'Complete your first baseline assessment (start with Mouse Target Acquisition or Dual-Task Coordination).'
      : !latestDevice?.calibration.cursorAlignmentVerified
        ? 'Verify cursor and key calibration in Player Profile so hardware context is stored with results.'
        : topFinding
          ? `Address top diagnostic finding: "${topFinding.title}" via ${topTrainingExercise?.exerciseName ?? 'targeted training'}.`
          : 'Continue across remaining assessment domains to increase diagnostic confidence.';

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`Performance Overview — ${activePlayer.name}`}
        subtitle={`${activePlayer.preferredGenre.toUpperCase()}${activePlayer.preferredGame ? ` • ${activePlayer.preferredGame}` : ''} • Local-First Baseline & Training Summary`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                const queue = IS_WEB_DEMO
                  ? ['mouse_tracking', 'mouse_flicking']
                  : ['mouse_tracking', 'keyboard_counter_strafe', 'mouse_flicking'];
                const firstId = queue[0];
                if (!EXERCISE_MAP[firstId]) return;
                startRunner({
                  mode: 'training',
                  exerciseId: firstId,
                  config: scaleConfigForDifficulty(firstId, 3),
                  gauntletQueue: queue,
                  gauntletIndex: 0,
                  isWarmup: true,
                });
              }}
            >
              <Flame className="h-4 w-4 text-[#E7AC50]" />
              {IS_WEB_DEMO ? 'Quick Aim Warmup (~1 min)' : 'Quick Daily Warmup (~2 min)'}
            </Button>
            <Button variant="secondary" onClick={() => setActiveNav('assessment')}>
              <Crosshair className="h-4 w-4" />
              New Assessment
            </Button>
            {topTrainingExercise && (
              <Button
                onClick={() =>
                  startRunner({
                    mode: 'training',
                    exerciseId: topTrainingExercise.exerciseId,
                    trainingPlanId: activeTrainingPlan?.id ?? null,
                    config: scaleConfigForDifficulty(
                      topTrainingExercise.exerciseId,
                      topTrainingExercise.targetDifficulty
                    ),
                  })
                }
              >
                <Dumbbell className="h-4 w-4" />
                Train Top Priority
              </Button>
            )}
          </div>
        }
      />

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <MetricTile
          label="Integrated Performance Score"
          value={latestSnapshot?.integratedScore ?? '—'}
          unit={latestSnapshot?.integratedScore !== null && latestSnapshot?.integratedScore !== undefined ? '/ 100' : ''}
          sublabel={
            latestSnapshot?.integratedScore != null
              ? latestSnapshot.integratedProvisional
                ? `Provisional (${assessedDomains.length}/8 domains)`
                : `${assessedDomains.length}/8 domains assessed`
              : 'Complete an assessment first'
          }
          tone={latestSnapshot?.integratedProvisional ? 'amber' : 'blue'}
        />
        <MetricTile
          label="Completed Assessments"
          value={completedSessions.length}
          sublabel={`${assessmentSessions.filter((s) => s.status === 'interrupted').length} interrupted excluded`}
        />
        <MetricTile
          label="Active Diagnostic Findings"
          value={latestDiagnostic?.findings.length ?? 0}
          sublabel={
            latestDiagnostic
              ? `Overall confidence: ${latestDiagnostic.overallConfidence}`
              : 'Awaiting assessment data'
          }
          tone={latestDiagnostic && latestDiagnostic.findings.length > 0 ? 'amber' : 'green'}
        />
        <MetricTile
          label="Training Sessions"
          value={trainingSessions.filter((t) => t.status === 'completed').length}
          sublabel={
            activeTrainingPlan
              ? `Plan: ${activeTrainingPlan.completedSessionsCount}/${activeTrainingPlan.reassessmentRecommendedAfterSessions} until reassess`
              : 'No active plan yet'
          }
          tone="purple"
        />
      </div>

      {/* Recommended Next Action */}
      <Card elevated className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#7AAEFF]">
            Recommended Next Action
          </div>
          <p className="mt-1 text-sm text-[#F1F3F7]">{nextActionText}</p>
        </div>
        <Button
          variant="secondary"
          onClick={() =>
            setActiveNav(
              completedSessions.length === 0
                ? 'assessment'
                : !latestDevice?.calibration.cursorAlignmentVerified
                  ? 'profile'
                  : topTrainingExercise
                    ? 'training'
                    : 'performance'
            )
          }
        >
          Proceed <ArrowRight className="h-4 w-4" />
        </Button>
      </Card>

      {/* Domain Profile Breakdown */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F1F3F7]">Domain Performance Profile</h2>
            <p className="text-xs text-[#9299A8]">
              Individual domain scores remain visible separately so an overall number never masks bottlenecks.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setActiveNav('performance')}>
            Deep Analytics →
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
          {domainSummaries.map((ds) => (
            <div
              key={ds.domain}
              className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#F1F3F7]">
                  {DOMAIN_LABELS[ds.domain]}
                </span>
                {ds.score !== null ? (
                  <Badge tone={ds.provisional ? 'amber' : 'blue'}>
                    {ds.provisional ? 'Provisional' : `${ds.observationCount} obs`}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Unassessed</Badge>
                )}
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold tabular-nums text-[#F1F3F7]">
                  {ds.score !== null ? ds.score : '—'}
                </span>
                {ds.deltaFromBaseline !== null && (
                  <span
                    className={`text-xs font-medium tabular-nums ${ds.deltaFromBaseline >= 0 ? 'text-[#35C98B]' : 'text-[#F16B72]'
                      }`}
                  >
                    {ds.deltaFromBaseline >= 0 ? '+' : ''}
                    {ds.deltaFromBaseline} vs base
                  </span>
                )}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1D2330]">
                <div
                  className="h-full rounded-full bg-[#4D8DFF]"
                  style={{ width: `${ds.score ?? 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Bottom 2-Col: Top Diagnostic & Recent Activity */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#F1F3F7]">Latest Diagnostic Summary</h3>
            {latestDiagnostic && <ConfidencePill level={latestDiagnostic.overallConfidence} />}
          </div>
          {!latestDiagnostic || latestDiagnostic.findings.length === 0 ? (
            <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs text-[#9299A8]">
              {completedSessions.length === 0
                ? 'Run assessments to generate evidence-based bottleneck findings.'
                : 'No significant performance bottlenecks flagged across currently completed assessments.'}
            </div>
          ) : (
            <div className="space-y-3">
              {latestDiagnostic.findings.slice(0, 3).map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#F1F3F7]">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-[#E7AC50]" />
                      <span>{f.title}</span>
                    </div>
                    <ConfidencePill level={f.confidence} />
                  </div>
                  <p className="mt-1.5 text-xs text-[#9299A8]">{f.observed}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">Recent Activity</h3>
          {assessmentSessions.length === 0 && trainingSessions.length === 0 ? (
            <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs text-[#9299A8]">
              No activity recorded yet for {activePlayer.name}.
            </div>
          ) : (
            <div className="space-y-2">
              {[
                ...assessmentSessions.map((s) => ({
                  id: s.id,
                  name: EXERCISE_MAP[s.assessmentType]?.name ?? s.assessmentType,
                  startedAt: s.startedAt,
                  sub: s.variant,
                  status: s.status,
                  score: scoreSessionMetrics(s),
                })),
                ...trainingSessions.map((t) => ({
                  id: t.id,
                  name: EXERCISE_MAP[t.exerciseId]?.name ?? t.exerciseId.replace('range3d_', '3D '),
                  startedAt: t.startedAt,
                  sub: `training (diff ${t.difficultyLevel})`,
                  status: t.status,
                  score: null as number | null,
                })),
              ]
                .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
                .slice(0, 5)
                .map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-[#292F3B] bg-[#11141B] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#F1F3F7]">{item.name}</div>
                      <div className="text-[#9299A8]">
                        {new Date(item.startedAt).toLocaleString()} • {item.sub}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {item.status === 'completed' ? (
                        <Badge tone="green">
                          {item.score !== null ? `${item.score}/100` : 'Completed'}
                        </Badge>
                      ) : (
                        <Badge tone="amber">{item.status}</Badge>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
