import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, RotateCcw, ShieldAlert, Volume2, VolumeX, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import {
  AssessmentConfiguration,
  AssessmentEvent,
  AssessmentSession,
  CalculatedMetric,
} from '../../types/models';
import { EXERCISE_MAP } from '../../core/assessment-engine/exerciseRegistry';
import { AssessmentEventRecorder } from '../../core/input-engine/eventRecorder';
import {
  evaluateSpeedAccuracyTradeoff,
  getMetricValue,
  scoreSessionMetrics,
} from '../../core/analytics-engine/scoringEngine';
import {
  computePerceptionActionTimeline,
  PerceptionActionTimelineSummary,
} from '../../core/analytics-engine/perceptionTimeline';
import { Badge, Button, Card, MetricTile, TestInfoTooltip } from '../../components/ui';
import {
  CursorDisplacementMap,
  ImpactDispersionPlot,
  ShotOffsetPoint,
} from './components/AimVisuals';
import { MouseTaskArena } from './engines/MouseTaskArena';
import { KeyboardTaskArena } from './engines/KeyboardTaskArena';
import { VisualReactionTaskArena } from './engines/VisualReactionTaskArena';
import { CognitiveDecisionTaskArena } from './engines/CognitiveDecisionTaskArena';
import { CoordinationTaskArena } from './engines/CoordinationTaskArena';
import { MobaRtsArena } from './engines/MobaRtsArena';

const READINESS_TAGS = [
  'Standard',
  'Warmed Up',
  'Cold Hands',
  'Fatigued',
  'New Mouse / Skates',
] as const;
type ReadinessTag = (typeof READINESS_TAGS)[number];

type LifecycleStage =
  | 'intro'
  | 'practice'
  | 'countdown'
  | 'running'
  | 'interrupted'
  | 'completed';

export const AssessmentRunner: React.FC = () => {
  const {
    activeRunner,
    closeRunner,
    activePlayer,
    latestDevice,
    appSettings,
    beginAssessmentSession,
    flushAssessmentEvents,
    finalizeAssessmentSession,
    interruptAssessmentSession,
    finalizeTrainingSession,
    setActiveNav,
  } = useApp();

  const [stage, setStage] = useState<LifecycleStage>('intro');
  const [countdownVal, setCountdownVal] = useState(3);
  const [interruptionMsg, setInterruptionMsg] = useState('');
  const [resultMetrics, setResultMetrics] = useState<CalculatedMetric[]>([]);
  const [shotOffsets, setShotOffsets] = useState<ShotOffsetPoint[]>([]);
  const [completedEvents, setCompletedEvents] = useState<AssessmentEvent[]>([]);
  const [timelineSummary, setTimelineSummary] =
    useState<PerceptionActionTimelineSummary | null>(null);
  const [readinessTag, setReadinessTag] = useState<ReadinessTag>('Standard');
  const [audioMuted, setAudioMuted] = useState<boolean>(!(activePlayer?.settings.audioEnabled ?? true));
  const [saving, setSaving] = useState(false);

  const { startRunner } = useApp();

  const sessionIdRef = useRef<string | null>(null);
  const startedAtIsoRef = useRef<string>(new Date().toISOString());
  const recorderRef = useRef<AssessmentEventRecorder | null>(null);
  const practiceRecorderRef = useRef<AssessmentEventRecorder>(
    new AssessmentEventRecorder('practice', 999)
  );
  const interruptedGuardRef = useRef(false);
  const initialWindowSizeRef = useRef<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  // Start Countdown -> Active Run
  const startActiveRun = async () => {
    if (!activePlayer || !activeRunner) return;
    const exerciseDef = EXERCISE_MAP[activeRunner.exerciseId];
    if (!exerciseDef) return;
    const effCfg: AssessmentConfiguration = {
      ...activeRunner.config,
      keyBindings: latestDevice?.keyboard ?? activeRunner.config.keyBindings,
    };

    const sessionId = crypto.randomUUID();
    sessionIdRef.current = sessionId;
    interruptedGuardRef.current = false;
    startedAtIsoRef.current = new Date().toISOString();

    const recorder = new AssessmentEventRecorder(
      sessionId,
      appSettings?.eventFlushBatchSize ?? 50,
      activeRunner.mode === 'assessment'
        ? async (events: AssessmentEvent[]) => {
            await flushAssessmentEvents(sessionId, events);
          }
        : undefined
    );
    recorderRef.current = recorder;

    if (activeRunner.mode === 'assessment') {
      const session: AssessmentSession = {
        id: sessionId,
        playerId: activePlayer.id,
        deviceProfileId: latestDevice?.id ?? null,
        assessmentType: exerciseDef.id,
        domain: exerciseDef.domain,
        variant: activeRunner.config.variant,
        startedAt: startedAtIsoRef.current,
        completedAt: null,
        configuration: effCfg,
        status: 'in_progress',
        interruptionReason: null,
        metrics: [],
      };
      await beginAssessmentSession(session);
    }

    setCountdownVal(3);
    setStage('countdown');
    if (
      appSettings?.defaultAssessmentMode === 'fullscreen' &&
      !document.fullscreenElement
    ) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    if (!activeRunner || stage !== 'countdown') return;
    if (countdownVal <= 0) {
      initialWindowSizeRef.current = { w: window.innerWidth, h: window.innerHeight };
      recorderRef.current?.start(performance.now(), { readinessTag });
      setStage('running');
      return;
    }
    const t = window.setTimeout(() => setCountdownVal((c) => c - 1), 650);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, countdownVal, activeRunner]);

  // Interruption Detection during active run (focus loss, significant resize, ESC)
  const triggerInterruption = async (
    eventType: 'interruption_focus_lost' | 'interruption_resized' | 'interruption_user_cancelled',
    reason: string
  ) => {
    if (stage !== 'running' || interruptedGuardRef.current || !activeRunner) return;
    const exerciseDef = EXERCISE_MAP[activeRunner.exerciseId];
    if (!exerciseDef) return;
    interruptedGuardRef.current = true;
    recorderRef.current?.record(eventType, {
      interruptionFlag: true,
      valid: false,
      payload: { reason },
    });
    await recorderRef.current?.flush();

    if (activeRunner.mode === 'assessment' && sessionIdRef.current) {
      await interruptAssessmentSession(sessionIdRef.current, reason, []);
    } else if (activeRunner.mode === 'training') {
      await finalizeTrainingSession({
        exerciseId: exerciseDef.id,
        domain: exerciseDef.domain,
        trainingPlanId: activeRunner.trainingPlanId ?? null,
        difficultyLevel: activeRunner.config.difficultyLevel,
        startedAt: startedAtIsoRef.current,
        status: 'interrupted',
        metrics: [],
      });
    }
    setInterruptionMsg(reason);
    setStage('interrupted');
  };

  useEffect(() => {
    if (!activeRunner || stage !== 'running') return;
    initialWindowSizeRef.current = { w: window.innerWidth, h: window.innerHeight };

    const onBlur = () => {
      void triggerInterruption(
        'interruption_focus_lost',
        'Window focus was lost during active assessment. Marked interrupted to prevent unreliable timing.'
      );
    };
    const onVisibility = () => {
      if (document.hidden) {
        void triggerInterruption(
          'interruption_focus_lost',
          'Application window became hidden during active trials.'
        );
      }
    };
    const onResize = () => {
      const dw = Math.abs(window.innerWidth - initialWindowSizeRef.current.w);
      const dh = Math.abs(window.innerHeight - initialWindowSizeRef.current.h);
      if (dw > 140 || dh > 140) {
        void triggerInterruption(
          'interruption_resized',
          'Window was resized significantly mid-session, altering target spatial geometry.'
        );
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        void triggerInterruption('interruption_user_cancelled', 'Cancelled by user (Escape).');
      }
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, activeRunner]);

  if (!activeRunner) return null;
  const exercise = EXERCISE_MAP[activeRunner.exerciseId];
  if (!exercise) return null;

  const effectiveConfig: AssessmentConfiguration = {
    ...activeRunner.config,
    keyBindings: latestDevice?.keyboard ?? activeRunner.config.keyBindings,
  };

  const handleArenaComplete = async (metrics: CalculatedMetric[], wasPractice: boolean) => {
    if (wasPractice) {
      recorderRef.current?.record('practice_completed');
      await startActiveRun();
      return;
    }

    setSaving(true);
    try {
      recorderRef.current?.record('session_completed');
      await recorderRef.current?.flush();
      const events = recorderRef.current?.getAllEvents() ?? [];
      setCompletedEvents(events);
      setTimelineSummary(computePerceptionActionTimeline(events));
      setResultMetrics(metrics);

      if (activeRunner.mode === 'assessment' && sessionIdRef.current) {
        await finalizeAssessmentSession(sessionIdRef.current, metrics);
      } else {
        await finalizeTrainingSession({
          exerciseId: exercise.id,
          domain: exercise.domain,
          trainingPlanId: activeRunner.trainingPlanId ?? null,
          difficultyLevel: effectiveConfig.difficultyLevel,
          startedAt: startedAtIsoRef.current,
          status: 'completed',
          metrics,
        });
      }
      setStage('completed');
    } finally {
      setSaving(false);
    }
  };

  const renderArena = (isPractice: boolean) => {
    const rec = isPractice
      ? practiceRecorderRef.current
      : recorderRef.current ?? practiceRecorderRef.current;
    const props = {
      exercise,
      config: effectiveConfig,
      isPractice,
      recorder: rec,
      playerSettings: activePlayer?.settings
        ? { ...activePlayer.settings, audioEnabled: !audioMuted }
        : {
            preferredAssessmentMode: 'windowed' as const,
            showDetailedStats: true,
            reduceMotionEffects: false,
            crosshairStyle: 'cross_dot' as const,
            crosshairColor: '#35C98B',
            crosshairSize: 14,
            targetColorTheme: 'cyan' as const,
            audioEnabled: !audioMuted,
          },
      onShotOffsets: (shots: ShotOffsetPoint[]) => setShotOffsets(shots),
      onComplete: (m: CalculatedMetric[]) => void handleArenaComplete(m, isPractice),
    };

    if (
      exercise.subMode === 'moba_kiting' ||
      exercise.subMode === 'rts_macro'
    ) {
      return <MobaRtsArena {...props} />;
    }
    if (
      exercise.engineKind === 'target_acquisition' ||
      exercise.engineKind === 'tracking' ||
      exercise.engineKind === 'clicking_cadence'
    ) {
      return <MouseTaskArena {...props} />;
    }
    if (exercise.engineKind === 'keyboard_prompt') {
      return <KeyboardTaskArena {...props} />;
    }
    if (
      exercise.engineKind === 'visual_search' ||
      exercise.engineKind === 'visual_peripheral' ||
      exercise.engineKind === 'visual_motion' ||
      exercise.engineKind === 'reaction_paradigm'
    ) {
      return <VisualReactionTaskArena {...props} />;
    }
    if (
      exercise.engineKind === 'cognitive_task' ||
      exercise.engineKind === 'decision_priority'
    ) {
      return <CognitiveDecisionTaskArena {...props} />;
    }
    return <CoordinationTaskArena {...props} />;
  };

  const acc = getMetricValue(resultMetrics, 'accuracy_pct');
  const medRt = getMetricValue(resultMetrics, 'median_rt_ms');
  const tradeoff = evaluateSpeedAccuracyTradeoff(acc, medRt);

  const computeStageScore = (metricsList: CalculatedMetric[]): number | null =>
    scoreSessionMetrics({
      id: 'stage-preview',
      playerId: activePlayer?.id ?? '',
      deviceProfileId: null,
      assessmentType: exercise.id,
      domain: exercise.domain,
      variant: effectiveConfig.variant,
      startedAt: startedAtIsoRef.current,
      completedAt: new Date().toISOString(),
      configuration: effectiveConfig,
      status: 'completed',
      interruptionReason: null,
      metrics: metricsList,
    });

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0B0D12] text-[#F1F3F7]">
      {/* Distraction-free top bar */}
      <header className="flex items-center justify-between border-b border-[#292F3B] bg-[#11141B] px-6 py-3">
        <div className="flex items-center gap-3">
          <Badge tone={activeRunner.mode === 'training' ? 'purple' : 'blue'}>
            {activeRunner.mode === 'training'
              ? `TRAINING • DIFF ${effectiveConfig.difficultyLevel}/10`
              : effectiveConfig.variant.toUpperCase()}
          </Badge>
          {activeRunner.gauntletQueue && (
            <Badge tone="amber">
              {activeRunner.isWarmup ? 'WARMUP STAGE' : 'GAUNTLET STAGE'}{' '}
              {(activeRunner.gauntletIndex ?? 0) + 1} /{' '}
              {activeRunner.gauntletQueue.length}
            </Badge>
          )}
          <span className="text-sm font-semibold">{exercise.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setAudioMuted((m) => !m)}
            title={audioMuted ? 'Unmute audio FX' : 'Mute audio FX'}
          >
            {audioMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </Button>
          <TestInfoTooltip
            title={exercise.name}
            about={exercise.shortDescription}
            checks={`${exercise.purpose} (${exercise.scientificConstruct})`}
            howToDo={exercise.instructions}
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (stage === 'running') {
                void triggerInterruption('interruption_user_cancelled', 'Cancelled by user.');
              } else {
                if (
                  stage === 'countdown' &&
                  activeRunner.mode === 'assessment' &&
                  sessionIdRef.current
                ) {
                  void interruptAssessmentSession(
                    sessionIdRef.current,
                    'Cancelled during pre-run countdown.',
                    []
                  );
                }
                closeRunner();
              }
            }}
          >
            <X className="h-4 w-4" />
            Exit
          </Button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="flex min-h-full w-full items-center justify-center">
        {stage === 'intro' && (
          <Card elevated className="w-full max-w-2xl">
            <h2 className="text-xl font-semibold text-[#F1F3F7]">{exercise.name}</h2>
            <p className="mt-2 text-sm text-[#9299A8]">{exercise.purpose}</p>

            <div className="mt-4 rounded-lg border border-[#292F3B] bg-[#11141B] p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#7AAEFF]">
                Instructions
              </div>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-[#F1F3F7]">
                {exercise.instructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs text-[#9299A8]">
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                <span className="font-semibold text-[#F1F3F7]">Scientific Construct: </span>
                {exercise.scientificConstruct}
              </div>
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                <span className="font-semibold text-[#E7AC50]">Measurement Limitation: </span>
                {exercise.limitationsNote}
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9299A8]">
                Pre-Session Readiness Context Tag
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {READINESS_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setReadinessTag(tag)}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      readinessTag === tag
                        ? 'border-[#4D8DFF] bg-[#4D8DFF]/20 font-semibold text-[#F1F3F7]'
                        : 'border-[#292F3B] bg-[#171B24] text-[#9299A8] hover:text-[#F1F3F7]'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <Button variant="secondary" onClick={() => setStage('practice')}>
                Run Practice Round First (Recommended)
              </Button>
              <Button onClick={() => void startActiveRun()}>
                <Play className="h-4 w-4" />
                Begin Measured {activeRunner.mode === 'training' ? 'Training' : 'Assessment'}
              </Button>
            </div>
          </Card>
        )}

        {stage === 'practice' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-lg border border-[#8B7CFF]/40 bg-[#8B7CFF]/10 px-4 py-2 text-xs text-[#F1F3F7]">
              <span>PRACTICE ROUND (unscored) — transitions automatically into measured session</span>
              <Button size="sm" variant="secondary" onClick={() => void startActiveRun()}>
                Skip Practice & Start Now
              </Button>
            </div>
            <div className="max-w-full overflow-x-auto">{renderArena(true)}</div>
          </div>
        )}

        {stage === 'countdown' && (
          <div className="text-center">
            <div className="text-xs uppercase tracking-widest text-[#9299A8]">
              Get Ready — Keep Window Focused
            </div>
            <div className="mt-3 text-7xl font-bold tabular-nums text-[#4D8DFF]">
              {countdownVal}
            </div>
          </div>
        )}

        {stage === 'running' && (
          <div className="max-w-full overflow-x-auto">{renderArena(false)}</div>
        )}

        {stage === 'interrupted' && (
          <Card elevated className="w-full max-w-lg text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-[#E7AC50]" />
            <h2 className="mt-3 text-lg font-semibold text-[#F1F3F7]">
              Session Marked as Interrupted
            </h2>
            <p className="mt-2 text-sm text-[#9299A8]">{interruptionMsg}</p>
            <p className="mt-2 text-xs text-[#9299A8]">
              Interrupted sessions are preserved in history for auditability but excluded from domain scoring and baselines.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Button variant="secondary" onClick={closeRunner}>
                Return to Workspace
              </Button>
              <Button onClick={() => setStage('intro')}>Retry Clean Session</Button>
            </div>
          </Card>
        )}

        {stage === 'completed' && (
          <Card elevated className="w-full max-w-5xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-[#35C98B]" />
                <div>
                  <h2 className="text-lg font-semibold text-[#F1F3F7]">
                    {activeRunner.mode === 'training' ? 'Training Session Saved' : 'Assessment Completed & Analyzed'}
                  </h2>
                  <p className="text-xs text-[#9299A8]">
                    {exercise.name} • Results persisted locally to SQLite
                  </p>
                </div>
              </div>
              {saving && <Badge tone="blue">Saving...</Badge>}
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {resultMetrics.map((m) => (
                <MetricTile
                  key={m.name}
                  label={m.label}
                  value={m.valid ? m.value : 'N/A'}
                  unit={m.valid ? m.unit : ''}
                  sublabel={`n=${m.sampleSize}`}
                  tone={m.valid ? 'blue' : 'amber'}
                />
              ))}
            </div>

            {shotOffsets.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-4">
                  <ImpactDispersionPlot
                    shots={shotOffsets}
                    targetRadiusPx={effectiveConfig.targetSizePx / 2}
                  />
                </div>
                <div className="lg:col-span-8">
                  <CursorDisplacementMap events={completedEvents} />
                </div>
              </div>
            ) : (
              <CursorDisplacementMap events={completedEvents} />
            )}

            {tradeoff.quadrant !== 'insufficient_data' && (
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 text-xs">
                <span className="font-semibold text-[#F1F3F7]">Speed–Accuracy Evaluation: </span>
                <span className="text-[#9299A8]">{tradeoff.summary}</span>
              </div>
            )}

            {timelineSummary && timelineSummary.stimulusToActionMs !== null && (
              <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 text-xs">
                <div className="font-semibold text-[#7AAEFF]">
                  Perception-to-Action Observable Intervals (Median)
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4 tabular-nums">
                  <div>
                    <span className="text-[#9299A8]">Stimulus → First Move: </span>
                    <span>
                      {timelineSummary.stimulusToFirstMoveMs !== null
                        ? `${timelineSummary.stimulusToFirstMoveMs} ms`
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9299A8]">Observed Movement: </span>
                    <span>
                      {timelineSummary.observedMovementDurationMs !== null
                        ? `${timelineSummary.observedMovementDurationMs} ms`
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9299A8]">Arrival → Click: </span>
                    <span>
                      {timelineSummary.cursorArrivalToClickMs !== null
                        ? `${timelineSummary.cursorArrivalToClickMs} ms`
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#9299A8]">Total Stim → Action: </span>
                    <span>{timelineSummary.stimulusToActionMs} ms</span>
                  </div>
                </div>
                <div className="mt-1.5 text-[11px] text-[#9299A8]">
                  {timelineSummary.limitationsNote}
                </div>
              </div>
            )}

            {activeRunner.gauntletQueue &&
              (activeRunner.gauntletIndex ?? 0) + 1 === activeRunner.gauntletQueue.length && (() => {
                const finalStages = [
                  ...(activeRunner.gauntletStageResults ?? []),
                  {
                    exerciseId: exercise.id,
                    name: exercise.name,
                    score: computeStageScore(resultMetrics),
                    acc,
                    medRt,
                  },
                ];
                const validScores = finalStages
                  .map((s) => s.score)
                  .filter((v): v is number => v !== null);
                const composite =
                  validScores.length > 0
                    ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length)
                    : null;
                return (
                  <div className="rounded-lg border border-[#35C98B]/40 bg-[#35C98B]/10 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#35C98B]">
                        {activeRunner.isWarmup
                          ? 'Daily Warmup Routine Complete — Stage Scorecard'
                          : '4-Stage Combat Gauntlet Complete — Unified Scorecard'}
                      </span>
                      {composite !== null && (
                        <Badge tone="green">Composite Mean: {composite} / 100</Badge>
                      )}
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
                      {finalStages.map((st, idx) => (
                        <div
                          key={`${st.exerciseId}-${idx}`}
                          className="flex items-center justify-between rounded border border-[#292F3B] bg-[#11141B] px-3 py-2 tabular-nums"
                        >
                          <span className="font-medium text-[#F1F3F7]">
                            {idx + 1}. {st.name}
                          </span>
                          <span className="text-[#9299A8]">
                            Score: <strong className="text-[#F1F3F7]">{st.score ?? 'N/A'}</strong>
                            {st.acc !== null ? ` • ${Math.round(st.acc)}%` : ''}
                            {st.medRt !== null ? ` • ${Math.round(st.medRt)}ms` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

            <div className="flex flex-wrap justify-between gap-3 pt-2">
              <div className="flex items-center gap-1.5 text-xs text-[#9299A8]">
                <AlertTriangle className="h-3.5 w-3.5 text-[#E7AC50]" />
                <span>Diagnostics and training priorities have been automatically updated.</span>
              </div>
              <div className="flex gap-2">
                {activeRunner.gauntletQueue &&
                  (activeRunner.gauntletIndex ?? 0) + 1 < activeRunner.gauntletQueue.length && (
                    <Button
                      onClick={() => {
                        const nextIdx = (activeRunner.gauntletIndex ?? 0) + 1;
                        const nextId = activeRunner.gauntletQueue![nextIdx];
                        const nextDef = EXERCISE_MAP[nextId];
                        if (!nextDef) return;
                        const currentStageEntry = {
                          exerciseId: exercise.id,
                          name: exercise.name,
                          score: computeStageScore(resultMetrics),
                          acc,
                          medRt,
                        };
                        const prevStages = activeRunner.gauntletStageResults ?? [];
                        setStage('intro');
                        setShotOffsets([]);
                        setCompletedEvents([]);
                        setResultMetrics([]);
                        startRunner({
                          mode: activeRunner.mode,
                          exerciseId: nextId,
                          config: { ...nextDef.defaultConfig, seed: Date.now() % 1000000 },
                          gauntletQueue: activeRunner.gauntletQueue,
                          gauntletIndex: nextIdx,
                          gauntletStageResults: [...prevStages, currentStageEntry],
                          isWarmup: activeRunner.isWarmup,
                        });
                      }}
                    >
                      Next {activeRunner.isWarmup ? 'Warmup' : 'Gauntlet'} Stage (
                      {(activeRunner.gauntletIndex ?? 0) + 2}/{activeRunner.gauntletQueue.length}) →
                    </Button>
                  )}
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setStage('intro');
                    setShotOffsets([]);
                    setCompletedEvents([]);
                    setResultMetrics([]);
                    startRunner({
                      ...activeRunner,
                      config: { ...activeRunner.config, seed: Date.now() % 1000000 },
                    });
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Run Again
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (document.fullscreenElement) {
                      void document.exitFullscreen?.().catch(() => {});
                    }
                    closeRunner();
                    setActiveNav(activeRunner.mode === 'training' ? 'training' : 'performance');
                  }}
                >
                  View {activeRunner.mode === 'training' ? 'Training Progression' : 'Diagnostics & Analytics'}
                </Button>
                <Button
                  onClick={() => {
                    if (document.fullscreenElement) {
                      void document.exitFullscreen?.().catch(() => {});
                    }
                    closeRunner();
                  }}
                >
                  Done
                </Button>
              </div>
            </div>
          </Card>
        )}
        </div>
      </div>
    </div>
  );
};
