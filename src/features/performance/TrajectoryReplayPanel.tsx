import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { AssessmentEvent, AssessmentSession } from '../../types/models';
import { EXERCISE_MAP } from '../../core/assessment-engine/exerciseRegistry';
import { getGplApi } from '../../services/gplClient';
import {
  computeFittsAnalysis,
  computePolarAimBreakdown,
  reconstructSpatialTrials,
} from '../../core/analytics-engine/fittsAndPolarAnalysis';
import { Badge, Button, Card, MetricTile } from '../../components/ui';

export const TrajectoryReplayPanel: React.FC<{
  completedSessions: AssessmentSession[];
}> = ({ completedSessions }) => {
  const spatialSessions = useMemo(
    () =>
      completedSessions.filter((s) =>
        [
          'mouse_basic_acquisition',
          'mouse_precision',
          'mouse_precision_alt',
          'mouse_flicking',
          'endurance_sustained_block',
        ].includes(s.assessmentType)
      ),
    [completedSessions]
  );

  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    spatialSessions[spatialSessions.length - 1]?.id ?? ''
  );
  const [events, setEvents] = useState<AssessmentEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [trialIdx, setTrialIdx] = useState(0);
  const [stepProgress, setStepProgress] = useState(1); // 0..1 fraction of path
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!selectedSessionId && spatialSessions.length > 0) {
      setSelectedSessionId(spatialSessions[spatialSessions.length - 1].id);
    }
  }, [spatialSessions, selectedSessionId]);

  useEffect(() => {
    if (!selectedSessionId) return;
    let active = true;
    setLoadingEvents(true);
    void getGplApi()
      .getAssessmentEvents(selectedSessionId)
      .then((evts) => {
        if (!active) return;
        setEvents(evts);
        setTrialIdx(0);
        setStepProgress(1);
        setPlaying(false);
      })
      .finally(() => {
        if (active) setLoadingEvents(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSessionId]);

  const trials = useMemo(() => reconstructSpatialTrials(events), [events]);
  const fitts = useMemo(() => computeFittsAnalysis(trials), [trials]);
  const polar = useMemo(() => computePolarAimBreakdown(trials), [trials]);
  const currentTrial = trials[trialIdx] ?? null;

  const fullPathPoints = useMemo(() => {
    if (!currentTrial) return [];
    const pts = [currentTrial.start, ...currentTrial.path];
    if (currentTrial.click) pts.push(currentTrial.click);
    return pts;
  }, [currentTrial]);

  const visiblePath = currentTrial
    ? fullPathPoints.slice(
        0,
        Math.max(1, Math.round(fullPathPoints.length * stepProgress))
      )
    : [];

  useEffect(() => {
    if (!playing || !currentTrial) return;
    const timer = window.setInterval(() => {
      setStepProgress((p) => {
        if (p >= 1) {
          setPlaying(false);
          return 1;
        }
        return Math.min(1, p + 0.06);
      });
    }, 35);
    return () => window.clearInterval(timer);
  }, [playing, currentTrial]);

  if (spatialSessions.length === 0) {
    return (
      <Card>
        <p className="text-xs text-[#9299A8]">
          Complete any Mouse Acquisition, Micro-Precision, Multi-Angle Flicking, or Endurance assessment to unlock Trial-by-Trial Mouse Path Replay, 8-Direction Polar Aim Breakdown, and Fitts&apos;s Law Throughput analysis.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Trial-by-Trial Mouse Path Replay
            </h3>
            <p className="text-xs text-[#9299A8]">
              Inspect exact cursor paths, start-to-target lines, overshoot hooks, and endpoint error for any saved session.
            </p>
          </div>
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            className="rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-1.5 text-xs text-[#F1F3F7]"
          >
            {[...spatialSessions].reverse().map((s) => (
              <option key={s.id} value={s.id}>
                {EXERCISE_MAP[s.assessmentType]?.name ?? s.assessmentType} •{' '}
                {new Date(s.startedAt).toLocaleString()}
              </option>
            ))}
          </select>
        </div>

        {loadingEvents ? (
          <div className="py-10 text-center text-xs text-[#9299A8]">
            Loading recorded trajectory events...
          </div>
        ) : !currentTrial ? (
          <div className="py-10 text-center text-xs text-[#9299A8]">
            No spatial pointer trajectories found in this session.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <svg
                viewBox="0 0 860 500"
                className="w-full rounded-xl border border-[#292F3B] bg-[#0B0D12]"
              >
                {/* Ideal straight-line vector */}
                <line
                  x1={currentTrial.start.x}
                  y1={currentTrial.start.y}
                  x2={currentTrial.target.x}
                  y2={currentTrial.target.y}
                  stroke="#292F3B"
                  strokeWidth={1.5}
                  strokeDasharray="5 5"
                />

                {/* Target circle */}
                <circle
                  cx={currentTrial.target.x}
                  cy={currentTrial.target.y}
                  r={currentTrial.target.size / 2}
                  fill="rgba(77, 141, 255, 0.16)"
                  stroke="#4D8DFF"
                  strokeWidth={2}
                />
                <circle cx={currentTrial.target.x} cy={currentTrial.target.y} r={2.5} fill="#FFFFFF" />

                {/* Start anchor */}
                <circle cx={currentTrial.start.x} cy={currentTrial.start.y} r={5} fill="#8B7CFF" />

                {/* Recorded pointer_move path */}
                {visiblePath.length >= 2 && (
                  <polyline
                    fill="none"
                    stroke="#35C98B"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={visiblePath.map((p) => `${p.x},${p.y}`).join(' ')}
                  />
                )}

                {/* Click landing marker */}
                {stepProgress >= 0.98 && currentTrial.click && (
                  <circle
                    cx={currentTrial.click.x}
                    cy={currentTrial.click.y}
                    r={5}
                    fill={currentTrial.hit ? '#35C98B' : '#F16B72'}
                    stroke="#0B0D12"
                    strokeWidth={1.5}
                  />
                )}
              </svg>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={trialIdx <= 0}
                    onClick={() => {
                      setTrialIdx((i) => Math.max(0, i - 1));
                      setStepProgress(1);
                      setPlaying(false);
                    }}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Prev
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      if (stepProgress >= 1) setStepProgress(0.05);
                      setPlaying((p) => !p);
                    }}
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? 'Pause' : 'Replay Path'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={trialIdx >= trials.length - 1}
                    onClick={() => {
                      setTrialIdx((i) => Math.min(trials.length - 1, i + 1));
                      setStepProgress(1);
                      setPlaying(false);
                    }}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>

                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.02}
                  value={stepProgress}
                  onChange={(e) => {
                    setPlaying(false);
                    setStepProgress(Number(e.target.value));
                  }}
                  className="w-44 accent-[#4D8DFF]"
                />
              </div>
            </div>

            <div className="space-y-3 lg:col-span-4 text-xs">
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#F1F3F7]">
                    Trial {trialIdx + 1} / {trials.length}
                  </span>
                  <Badge tone={currentTrial.hit ? 'green' : 'red'}>
                    {currentTrial.hit ? 'HIT' : currentTrial.outcomeType.toUpperCase()}
                  </Badge>
                </div>
                <div className="flex justify-between text-[#9299A8]">
                  <span>Acquisition RT:</span>
                  <span className="tabular-nums text-[#F1F3F7]">
                    {currentTrial.rtMs !== null ? `${Math.round(currentTrial.rtMs)} ms` : 'Timed out'}
                  </span>
                </div>
                <div className="flex justify-between text-[#9299A8]">
                  <span>Endpoint Error:</span>
                  <span className="tabular-nums text-[#F1F3F7]">
                    {currentTrial.endpointErrorPx !== null
                      ? `${Math.round(currentTrial.endpointErrorPx)} px`
                      : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between text-[#9299A8]">
                  <span>Recorded Samples:</span>
                  <span className="tabular-nums text-[#F1F3F7]">{currentTrial.path.length} pts</span>
                </div>
              </div>

              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-[11px] text-[#9299A8]">
                <div><span className="text-[#8B7CFF]">● Purple:</span> Movement start anchor</div>
                <div><span className="text-[#4D8DFF]">○ Blue ring:</span> Target zone</div>
                <div><span className="text-[#35C98B]">— Green line:</span> Observed cursor trajectory</div>
                <div><span className="text-[#F16B72]">● Coral dot:</span> Missed click landing</div>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Fitts's Law & 8-Direction Polar Aim */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#F1F3F7]">
                8-Direction Polar Aim Breakdown
              </h3>
              <p className="text-xs text-[#9299A8]">
                Accuracy % by flick/travel direction to spot directional wrist/arm asymmetries.
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={polar}>
                <PolarGrid stroke="#292F3B" />
                <PolarAngleAxis dataKey="octant" stroke="#9299A8" fontSize={12} />
                <PolarRadiusAxis domain={[0, 100]} stroke="#292F3B" fontSize={10} />
                <Radar
                  name="Accuracy %"
                  dataKey="accuracyPct"
                  stroke="#4D8DFF"
                  fill="#4D8DFF"
                  fillOpacity={0.35}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#171B24',
                    borderColor: '#292F3B',
                    color: '#F1F3F7',
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <div className="mb-3">
            <h3 className="text-base font-semibold text-[#F1F3F7]">
              Fitts&apos;s Law Throughput &amp; Difficulty Scaling
            </h3>
            <p className="text-xs text-[#9299A8]">
              Shannon Index of Difficulty <code>ID = log2(D/W + 1)</code> vs. acquisition time.
            </p>
          </div>
          <div className="mb-3 grid grid-cols-3 gap-2">
            <MetricTile
              label="Throughput"
              value={fitts.meanThroughputBitsPerSec ?? '—'}
              unit="bits/s"
              tone="green"
            />
            <MetricTile
              label="Slope (b)"
              value={fitts.regressionSlopeMsPerBit ?? '—'}
              unit="ms/bit"
              tone="blue"
            />
            <MetricTile
              label="Intercept (a)"
              value={fitts.regressionInterceptMs ?? '—'}
              unit="ms"
            />
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart>
                <CartesianGrid stroke="#292F3B" strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="indexOfDifficultyBits"
                  name="ID (bits)"
                  stroke="#9299A8"
                  fontSize={11}
                />
                <YAxis
                  type="number"
                  dataKey="acquisitionTimeMs"
                  name="Time (ms)"
                  stroke="#9299A8"
                  fontSize={11}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#171B24',
                    borderColor: '#292F3B',
                    color: '#F1F3F7',
                  }}
                />
                <Scatter data={fitts.points} fill="#8B7CFF" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  );
};
