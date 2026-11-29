import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { IS_WEB_DEMO } from '../../services/gplClient';
import {
  computeDomainSummaries,
  DOMAIN_LABELS,
  DOMAIN_SHORT_LABELS,
  getMetricValue,
  scoreSessionMetrics,
} from '../../core/analytics-engine/scoringEngine';
import { EXERCISE_MAP } from '../../core/assessment-engine/exerciseRegistry';
import { compareTwoSessions, evaluateRetentionAndTransfer } from '../../core/benchmarking/benchmarkEngine';
import {
  Badge,
  Button,
  Card,
  ConfidencePill,
  EmptyState,
  MetricTile,
  SectionHeader,
} from '../../components/ui';
import { TrajectoryReplayPanel } from './TrajectoryReplayPanel';

type PerformanceTab = 'overview' | 'domains' | 'trends' | 'errors' | 'replay' | 'integrated';

export const PerformancePage: React.FC = () => {
  const {
    activePlayer,
    assessmentSessions,
    trainingSessions,
    latestDiagnostic,
    progressSnapshots,
    regenerateDiagnosticAndPlan,
  } = useApp();

  const [tab, setTab] = useState<PerformanceTab>('overview');
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');

  if (!activePlayer) {
    return (
      <EmptyState
        title="No Active Player Profile"
        description="Select or create a player profile to inspect analytics and diagnostics."
      />
    );
  }

  const completed = assessmentSessions
    .filter((s) => s.status === 'completed')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const domainSummaries = computeDomainSummaries(assessmentSessions);

  const domainBarData = domainSummaries.map((d) => ({
    domain: DOMAIN_SHORT_LABELS[d.domain],
    score: d.score ?? 0,
    assessed: d.score !== null,
  }));

  const trendData = progressSnapshots.map((snap, idx) => ({
    label: `#${idx + 1}`,
    date: new Date(snap.capturedAt).toLocaleDateString(),
    integrated: snap.integratedScore ?? 0,
  }));

  const speedAccuracyData = completed
    .map((s) => {
      const rt = getMetricValue(s.metrics, 'median_rt_ms');
      const acc = getMetricValue(s.metrics, 'accuracy_pct');
      if (rt === null || acc === null) return null;
      return {
        name: EXERCISE_MAP[s.assessmentType]?.name ?? s.assessmentType,
        rt,
        acc,
      };
    })
    .filter((x): x is { name: string; rt: number; acc: number } => x !== null);

  const errorDistData = completed
    .map((s, idx) => ({
      session: `#${idx + 1}`,
      missRate: getMetricValue(s.metrics, 'miss_rate_pct') ?? 0,
      falseAlarmRate: getMetricValue(s.metrics, 'false_alarm_rate_pct') ?? 0,
      overshootRate: getMetricValue(s.metrics, 'overshoot_rate_pct') ?? 0,
    }))
    .slice(-10);

  const dualSessions = completed.filter((s) => s.assessmentType === 'coordination_dual_task');
  const retention = evaluateRetentionAndTransfer(assessmentSessions, trainingSessions);

  const sessA = completed.find((s) => s.id === compareA);
  const sessB = completed.find((s) => s.id === compareB);
  const comparison = sessA && sessB ? compareTwoSessions(sessA, sessB) : null;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Performance Analytics & Diagnostics"
        subtitle="Real stored measurements, historical comparisons, speed-accuracy balance, and rule-based bottleneck diagnostics."
        action={
          <Button variant="secondary" onClick={() => void regenerateDiagnosticAndPlan()}>
            <RefreshCw className="h-4 w-4" />
            Re-run Diagnostics
          </Button>
        }
      />

      {IS_WEB_DEMO && (
        <div className="rounded-xl border border-[#4D8DFF]/40 bg-[#4D8DFF]/10 px-4 py-3 text-xs text-[#F1F3F7]">
          <strong className="text-[#7AAEFF]">Web Demo Analytics Scope: </strong>
          Cross-domain diagnostics, multi-week SQLite baselines, and full 12-rule bottleneck corroboration require all 8 domains and are best evaluated in the installed Windows Desktop App.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Diagnostics & Overview'],
            ['domains', 'Domain Analysis'],
            ['trends', 'Historical Trends & Comparison'],
            ['errors', 'Error & Speed-Accuracy Analysis'],
            ['replay', 'Aim Replay, Polar & Fitts'],
            ['integrated', 'Integrated & Dual-Task'],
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

      {completed.length === 0 ? (
        <EmptyState
          title="No Completed Assessments Yet"
          description="Charts and diagnostics strictly display verified local measurements—no placeholder or demo numbers are shown."
        />
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-5">
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#F1F3F7]">
                      Perception-to-Action Diagnostic Findings
                    </h2>
                    <p className="text-xs text-[#9299A8]">
                      Transparent rule-based findings separating directly observed metrics from alternative explanations.
                    </p>
                  </div>
                  {latestDiagnostic && (
                    <ConfidencePill level={latestDiagnostic.overallConfidence} />
                  )}
                </div>

                {latestDiagnostic?.dataQualityNotes.length ? (
                  <div className="mb-4 rounded-lg border border-[#E7AC50]/30 bg-[#E7AC50]/10 p-3 text-xs text-[#E7AC50]">
                    {latestDiagnostic.dataQualityNotes.join(' ')}
                  </div>
                ) : null}

                {!latestDiagnostic || latestDiagnostic.findings.length === 0 ? (
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs text-[#9299A8]">
                    No performance bottlenecks triggered current rule thresholds. Continue assessing additional domains for fuller coverage.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {latestDiagnostic.findings.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-xl border border-[#292F3B] bg-[#11141B] p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ShieldAlert className="h-4 w-4 text-[#E7AC50]" />
                            <h3 className="text-sm font-semibold text-[#F1F3F7]">{f.title}</h3>
                            <Badge tone="neutral">{f.category.replace('_', ' ')}</Badge>
                          </div>
                          <ConfidencePill level={f.confidence} />
                        </div>
                        <p className="text-xs text-[#F1F3F7]">
                          <strong>Observed:</strong> {f.observed}
                        </p>
                        <p className="text-xs text-[#9299A8]">
                          <strong>Why it matters:</strong> {f.whyItMatters}
                        </p>
                        <p className="text-xs text-[#9299A8]">
                          <strong>Confidence basis:</strong> {f.confidenceRationale}
                        </p>
                        <p className="text-xs text-[#9299A8]">
                          <strong>Alternative explanations:</strong> {f.alternativeExplanations.join(' ')}
                        </p>
                        <p className="text-xs text-[#E7AC50]">
                          <strong>What cannot yet be concluded:</strong> {f.whatCannotBeConcluded}
                        </p>
                        <p className="text-xs text-[#7AAEFF]">
                          <strong>Recommended follow-up:</strong> {f.recommendedFollowUp}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === 'domains' && (
            <div className="space-y-5">
              <Card>
                <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                  Domain Breakdown (0–100 Internal Scale)
                </h3>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={domainBarData}>
                      <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                      <XAxis dataKey="domain" stroke="#9299A8" fontSize={12} />
                      <YAxis stroke="#9299A8" fontSize={12} domain={[0, 100]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171B24',
                          borderColor: '#292F3B',
                          color: '#F1F3F7',
                        }}
                      />
                      <Bar dataKey="score" name="Domain Score" fill="#4D8DFF" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {domainSummaries.map((d) => (
                  <Card key={d.domain}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#F1F3F7]">
                        {DOMAIN_LABELS[d.domain]}
                      </span>
                      <ConfidencePill level={d.reliability} provisional={d.provisional} />
                    </div>
                    <div className="mt-2 text-2xl font-bold tabular-nums text-[#F1F3F7]">
                      {d.score !== null ? `${d.score} / 100` : 'Unassessed'}
                    </div>
                    <p className="mt-1 text-xs text-[#9299A8]">{d.explanation}</p>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {tab === 'trends' && (
            <div className="space-y-5">
              <Card>
                <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                  Integrated Score Snapshot History
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData}>
                      <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                      <XAxis dataKey="label" stroke="#9299A8" fontSize={12} />
                      <YAxis stroke="#9299A8" fontSize={12} domain={[0, 100]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171B24',
                          borderColor: '#292F3B',
                          color: '#F1F3F7',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="integrated"
                        name="Integrated Score"
                        stroke="#8B7CFF"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                  Compare Two Completed Sessions
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <select
                    value={compareA}
                    onChange={(e) => setCompareA(e.target.value)}
                    className="rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-xs text-[#F1F3F7]"
                  >
                    <option value="">Select Session A (Baseline)</option>
                    {[...completed].reverse().map((s) => (
                      <option key={s.id} value={s.id}>
                        {EXERCISE_MAP[s.assessmentType]?.name ?? s.assessmentType} •{' '}
                        {new Date(s.startedAt).toLocaleString()} ({scoreSessionMetrics(s) ?? 'N/A'})
                      </option>
                    ))}
                  </select>
                  <select
                    value={compareB}
                    onChange={(e) => setCompareB(e.target.value)}
                    className="rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-xs text-[#F1F3F7]"
                  >
                    <option value="">Select Session B (Follow-Up)</option>
                    {[...completed].reverse().map((s) => (
                      <option key={s.id} value={s.id} disabled={s.id === compareA}>
                        {EXERCISE_MAP[s.assessmentType]?.name ?? s.assessmentType} •{' '}
                        {new Date(s.startedAt).toLocaleString()} ({scoreSessionMetrics(s) ?? 'N/A'})
                      </option>
                    ))}
                  </select>
                </div>

                {sessA && sessB && sessA.assessmentType !== sessB.assessmentType && (
                  <div className="mt-3 rounded border border-[#E7AC50]/40 bg-[#E7AC50]/10 px-3 py-2 text-xs text-[#E7AC50]">
                    Note: Selecting two runs of the same assessment task gives the cleanest apples-to-apples comparison.
                  </div>
                )}

                {comparison && (
                  <div className="mt-4 space-y-2 rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs">
                    <div className="font-semibold text-[#7AAEFF]">
                      {comparison.meanChangeSummary}
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3 tabular-nums">
                      {comparison.deltas.map((d) => (
                        <div key={d.metricName} className="rounded border border-[#292F3B] p-2">
                          <div className="text-[#9299A8]">{d.label}</div>
                          <div className="mt-1 text-[#F1F3F7]">
                            {d.valueA} → {d.valueB} {d.unit} (
                            <span className={d.delta >= 0 ? 'text-[#35C98B]' : 'text-[#F16B72]'}>
                              {d.delta >= 0 ? '+' : ''}
                              {d.delta}
                            </span>
                            )
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {tab === 'errors' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Card>
                <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                  Speed–Accuracy Trade-off Distribution
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                      <XAxis type="number" dataKey="rt" name="Median RT (ms)" stroke="#9299A8" fontSize={12} />
                      <YAxis type="number" dataKey="acc" name="Accuracy (%)" stroke="#9299A8" fontSize={12} domain={[0, 100]} />
                      <ZAxis range={[70, 120]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171B24',
                          borderColor: '#292F3B',
                          color: '#F1F3F7',
                        }}
                      />
                      <Scatter data={speedAccuracyData} fill="#4D8DFF" />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card>
                <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
                  Error Distribution (Miss / False Alarm / Overshoot %)
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={errorDistData}>
                      <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                      <XAxis dataKey="session" stroke="#9299A8" fontSize={12} />
                      <YAxis stroke="#9299A8" fontSize={12} domain={[0, 100]} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#171B24',
                          borderColor: '#292F3B',
                          color: '#F1F3F7',
                        }}
                      />
                      <Bar dataKey="missRate" name="Miss %" fill="#E7AC50" />
                      <Bar dataKey="falseAlarmRate" name="False Alarm %" fill="#F16B72" />
                      <Bar dataKey="overshootRate" name="Overshoot %" fill="#8B7CFF" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>
          )}

          {tab === 'replay' && <TrajectoryReplayPanel completedSessions={completed} />}

          {tab === 'integrated' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <MetricTile
                  label="Dual-Task Assessments"
                  value={dualSessions.length}
                  sublabel="Combined mouse + keyboard tests"
                />
                <MetricTile
                  label="Latest Dual-Task Accuracy Cost"
                  value={
                    dualSessions.length > 0
                      ? getMetricValue(dualSessions[dualSessions.length - 1].metrics, 'dual_task_accuracy_cost_pct') ?? 'N/A'
                      : 'N/A'
                  }
                  unit="%"
                  tone="amber"
                />
                <MetricTile
                  label="Transfer Status"
                  value={retention.unfamiliarIntegratedTransfer.status.replace('_', ' ')}
                  sublabel={`${retention.unfamiliarIntegratedTransfer.sessionCount} transfer run(s)`}
                  tone="purple"
                />
              </div>

              <Card>
                <h3 className="text-base font-semibold text-[#F1F3F7]">
                  Dual-Task & Transfer Interpretation
                </h3>
                <p className="mt-2 text-xs text-[#9299A8]">
                  {retention.unfamiliarIntegratedTransfer.explanation}
                </p>
                <p className="mt-2 text-xs text-[#9299A8]">
                  {retention.alternateFormTransfer.explanation}
                </p>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};
