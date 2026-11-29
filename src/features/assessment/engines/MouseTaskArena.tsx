import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AssessmentConfiguration,
  CalculatedMetric,
  PlayerSettings,
} from '../../../types/models';
import {
  AssessmentEventRecorder,
  classifyOvershootUndershoot,
  computePathLength,
  computeStraightLineDistance,
  computeTrajectoryDeviation,
  countCorrectiveSubmovements,
  TrajectoryPoint,
} from '../../../core/input-engine/eventRecorder';
import {
  buildTrialMetrics,
  makeMetric,
  TrackingFrameSample,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng, ExerciseDefinition } from '../../../core/assessment-engine/exerciseRegistry';
import {
  CustomCrosshairOverlay,
  HitRipple,
  playTactileSound,
  ShotOffsetPoint,
  TARGET_THEME_COLORS,
} from '../components/AimVisuals';

export interface ArenaProps {
  exercise: ExerciseDefinition;
  config: AssessmentConfiguration;
  isPractice: boolean;
  recorder: AssessmentEventRecorder;
  playerSettings?: PlayerSettings;
  onShotOffsets?: (shots: ShotOffsetPoint[]) => void;
  onComplete: (metrics: CalculatedMetric[]) => void;
}

const ARENA_W = 860;
const ARENA_H = 500;

export const MouseTaskArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  playerSettings,
  onShotOffsets,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 99 : 0)),
    [config.seed, isPractice]
  );
  const totalTrials = isPractice ? 4 : config.trialCount;
  const audioOn = playerSettings?.audioEnabled ?? true;
  const theme = TARGET_THEME_COLORS[playerSettings?.targetColorTheme ?? 'cyan'];

  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const trackingFramesRef = useRef<TrackingFrameSample[]>([]);
  const shotOffsetsRef = useRef<ShotOffsetPoint[]>([]);
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);

  const [trialIndex, setTrialIndex] = useState(0);
  const [phaseLabel, setPhaseLabel] = useState('');
  const [awaitingAnchor, setAwaitingAnchor] = useState(exercise.subMode === 'flicking');
  const [target, setTarget] = useState({
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    size: config.targetSizePx,
    isDecoy: false,
    vx: 0,
  });
  const [cadenceState, setCadenceState] = useState<'active' | 'locked' | 'wait'>('wait');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [ripples, setRipples] = useState<HitRipple[]>([]);
  const [windowPct, setWindowPct] = useState(100);

  const stimStartMsRef = useRef<number>(performance.now());
  const startPointRef = useRef<{ x: number; y: number }>({ x: ARENA_W / 2, y: ARENA_H / 2 });
  const trajRef = useRef<TrajectoryPoint[]>([]);
  const enteredTargetRef = useRef<boolean>(false);
  const clickTimestampsRef = useRef<number[]>([]);
  const lastErrorTrialRef = useRef<number | null>(null);
  const postErrorRtsRef = useRef<number[]>([]);

  // GPU-accelerated crosshair & tracking refs
  const crosshairElRef = useRef<HTMLDivElement | null>(null);
  const trackingTargetElRef = useRef<HTMLDivElement | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: ARENA_W / 2, y: ARENA_H / 2 });
  const [trackingStats, setTrackingStats] = useState({ progressPct: 0, liveLockPct: 0 });
  const targetLivePosRef = useRef({ x: ARENA_W / 2, y: ARENA_H / 2 });
  const movingTargetElRef = useRef<HTMLDivElement | null>(null);

  const addRipple = (x: number, y: number, kind: HitRipple['kind']) => {
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-4), { id, x, y, kind }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 320);
  };

  const spawnNextTarget = (idx: number) => {
    const pad = 75;
    const isFlick = exercise.subMode === 'flicking';
    const isBasic = exercise.subMode === 'basic';
    const isEndurance = exercise.subMode === 'endurance_blocks';
    const isAlt = exercise.subMode === 'precision_hex';

    let size = config.targetSizePx;
    if (isBasic) {
      const sizes = [30, 44, 58];
      size = sizes[idx % sizes.length];
    }

    let x = pad + rng() * (ARENA_W - pad * 2);
    let y = pad + rng() * (ARENA_H - pad * 2);

    if (isFlick) {
      const angle = rng() * Math.PI * 2;
      const dist = (config.targetDistancePx || 240) * (0.75 + rng() * 0.45);
      x = Math.min(ARENA_W - pad, Math.max(pad, ARENA_W / 2 + Math.cos(angle) * dist));
      y = Math.min(ARENA_H - pad, Math.max(pad, ARENA_H / 2 + Math.sin(angle) * dist));
    } else if (isAlt) {
      const hexAngle = ((idx * 60 + 30) * Math.PI) / 180;
      const dist = 120 + (idx % 3) * 55;
      x = Math.min(ARENA_W - pad, Math.max(pad, ARENA_W / 2 + Math.cos(hexAngle) * dist));
      y = Math.min(ARENA_H - pad, Math.max(pad, ARENA_H / 2 + Math.sin(hexAngle) * dist));
    }

    const isDecoy = isEndurance && idx % 6 === 4;
    // Higher difficulty (>=6) introduces subtle target micro-strafe on basic/endurance targets
    const enableMicroStrafe =
      !isDecoy &&
      config.difficultyLevel >= 6 &&
      (isBasic || isEndurance) &&
      idx % 2 === 1;
    const vx = enableMicroStrafe ? (rng() > 0.5 ? 1 : -1) * (55 + config.difficultyLevel * 10) : 0;

    targetLivePosRef.current = { x, y };
    setTarget({ x, y, size, isDecoy, vx });
    setWindowPct(100);
    setPhaseLabel(
      isEndurance
        ? `Block ${Math.min(3, Math.floor((idx / totalTrials) * 3) + 1)} / 3`
        : isFlick
        ? 'Flick Target'
        : enableMicroStrafe
        ? 'Strafing Target'
        : 'Target Acquisition'
    );

    const now = performance.now();
    stimStartMsRef.current = now;
    trajRef.current = [];
    enteredTargetRef.current = false;
    recorder.record('stimulus_presented', {
      nowMs: now,
      stimulusId: `t-${idx}`,
      expectedAction: isDecoy ? 'withhold' : 'click_target',
      payload: { x, y, size, isDecoy, vx },
    });
  };

  // Micro-strafe & shrinking response-window ring animation for acquisition
  useEffect(() => {
    if (exercise.engineKind !== 'target_acquisition' || awaitingAnchor) return;
    let rafId = 0;
    const startMs = stimStartMsRef.current;
    let lastTick = startMs;
    const baseX = target.x;

    const tick = (now: number) => {
      const dt = (now - lastTick) / 1000;
      lastTick = now;
      const elapsed = now - startMs;
      const pct = Math.max(0, 100 - (elapsed / config.responseWindowMs) * 100);
      setWindowPct(pct);

      if (target.vx !== 0) {
        let nx = targetLivePosRef.current.x + target.vx * dt;
        if (Math.abs(nx - baseX) > 65 || nx < 60 || nx > ARENA_W - 60) {
          nx = Math.min(ARENA_W - 60, Math.max(60, nx));
        }
        targetLivePosRef.current.x =
          baseX + Math.sin((elapsed / 1000) * (Math.abs(target.vx) / 35)) * 55;
        if (movingTargetElRef.current) {
          movingTargetElRef.current.style.left = `${targetLivePosRef.current.x - target.size / 2}px`;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [exercise.engineKind, awaitingAnchor, target, config.responseWindowMs]);

  // Initialize Target Acquisition or Clicking Cadence
  useEffect(() => {
    if (exercise.engineKind === 'tracking') return;

    if (exercise.engineKind === 'clicking_cadence') {
      let step = 0;
      let timer: number;
      const runStep = () => {
        if (step >= totalTrials) {
          if (!completedRef.current) {
            completedRef.current = true;
            const metrics = buildTrialMetrics(trialsRef.current);
            if (clickTimestampsRef.current.length >= 2) {
              const durationSec =
                (clickTimestampsRef.current[clickTimestampsRef.current.length - 1] -
                  clickTimestampsRef.current[0]) /
                1000;
              if (durationSec > 0.2) {
                metrics.push(
                  makeMetric(
                    'click_rate_hz',
                    'Observed Click Cadence',
                    clickTimestampsRef.current.length / durationSec,
                    'clicks/s',
                    clickTimestampsRef.current.length
                  )
                );
              }
            }
            onComplete(metrics);
          }
          return;
        }

        const isNoGo = step % 5 === 3;
        setCadenceState(isNoGo ? 'locked' : 'active');
        setTrialIndex(step);
        const now = performance.now();
        stimStartMsRef.current = now;
        recorder.record('stimulus_presented', {
          nowMs: now,
          stimulusId: `cad-${step}`,
          expectedAction: isNoGo ? 'withhold' : 'click',
        });

        timer = window.setTimeout(() => {
          if (trialsRef.current.length <= step) {
            trialsRef.current.push({
              trialIndex: step,
              correct: isNoGo,
              missed: !isNoGo,
              isNoGo,
            });
          }
          step += 1;
          setCadenceState('wait');
          timer = window.setTimeout(runStep, 200 + rng() * 220);
        }, config.responseWindowMs);
      };
      timer = window.setTimeout(runStep, 350);
      return () => window.clearTimeout(timer);
    }

    if (exercise.subMode === 'flicking') {
      setAwaitingAnchor(true);
    } else {
      spawnNextTarget(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.id, isPractice]);

  // Timeout watcher for decoy / missed trials in target_acquisition
  useEffect(() => {
    if (exercise.engineKind !== 'target_acquisition' || awaitingAnchor) return;
    const currentIdx = trialIndex;
    const isDecoy = target.isDecoy;
    const timer = window.setTimeout(() => {
      if (completedRef.current || trialsRef.current.length > currentIdx) return;
      trialsRef.current.push({
        trialIndex: currentIdx,
        blockIndex: Math.min(2, Math.floor((currentIdx / totalTrials) * 3)),
        correct: isDecoy,
        missed: !isDecoy,
        isNoGo: isDecoy,
      });
      if (!isDecoy) {
        setStreak(0);
        lastErrorTrialRef.current = currentIdx;
        playTactileSound('miss', audioOn);
      } else {
        setStreak((s) => s + 1);
      }
      advanceAcquisition(currentIdx + 1);
    }, config.responseWindowMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, awaitingAnchor, target]);

  const advanceAcquisition = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        onShotOffsets?.(shotOffsetsRef.current);
        const metrics = buildTrialMetrics(trialsRef.current);
        if (postErrorRtsRef.current.length > 0) {
          const avgPostErr =
            postErrorRtsRef.current.reduce((a, b) => a + b, 0) / postErrorRtsRef.current.length;
          metrics.push(
            makeMetric(
              'post_error_recovery_rt_ms',
              'Post-Error Recovery Latency',
              avgPostErr,
              'ms',
              postErrorRtsRef.current.length
            )
          );
        }
        onComplete(metrics);
      }
      return;
    }
    setTrialIndex(nextIdx);
    if (exercise.subMode === 'flicking') {
      setAwaitingAnchor(true);
    } else {
      spawnNextTarget(nextIdx);
    }
  };

  // Continuous Tracking RAF loop with realistic strafe acceleration + live lock HUD
  useEffect(() => {
    if (exercise.engineKind !== 'tracking') return;
    const totalDurationMs = (isPractice ? 8 : config.durationSec) * 1000;
    const radius = config.targetSizePx / 2;
    const speed = config.targetSpeedPxPerSec || 210;
    const startMs = performance.now();
    let rafId = 0;
    let lastUiUpdate = 0;
    let inZoneFrames = 0;

    const tick = (now: number) => {
      const elapsed = now - startMs;
      const progress = Math.min(1, elapsed / totalDurationMs);
      const tSec = elapsed / 1000;

      let tx = ARENA_W / 2;
      let ty = ARENA_H / 2;
      if (exercise.subMode === 'figure_eight') {
        setPhaseLabel('Alternate Figure-8 Pursuit');
        const freq = (speed / 210) * 1.15;
        tx = ARENA_W / 2 + Math.sin(tSec * freq) * 290;
        ty = ARENA_H / 2 + Math.sin(tSec * freq * 2) * 145;
      } else if (progress < 0.25) {
        setPhaseLabel('Phase 1/4: Horizontal Pursuit');
        tx = ARENA_W / 2 + Math.sin(tSec * (speed / 120)) * 300;
        ty = ARENA_H / 2;
      } else if (progress < 0.5) {
        setPhaseLabel('Phase 2/4: Circular Pursuit');
        const ang = tSec * (speed / 110);
        tx = ARENA_W / 2 + Math.cos(ang) * 200;
        ty = ARENA_H / 2 + Math.sin(ang) * 155;
      } else if (progress < 0.75) {
        setPhaseLabel('Phase 3/4: Diagonal Variable Speed');
        const wave = Math.sin(tSec * (speed / 105)) + 0.35 * Math.sin(tSec * 3.1);
        tx = ARENA_W / 2 + wave * 210;
        ty = ARENA_H / 2 + wave * 125;
      } else {
        setPhaseLabel('Phase 4/4: Counter-Strafe Burst Shifts');
        const dirStep = Math.floor(tSec * 1.6);
        const phaseFrac = tSec * 1.6 - dirStep;
        const signX = dirStep % 2 === 0 ? 1 : -1;
        const signY = dirStep % 3 === 0 ? 1 : -1;
        tx = ARENA_W / 2 + signX * (phaseFrac - 0.5) * 440;
        ty = ARENA_H / 2 + signY * (phaseFrac - 0.5) * 240;
      }

      tx = Math.min(ARENA_W - 45, Math.max(45, tx));
      ty = Math.min(ARENA_H - 45, Math.max(45, ty));

      if (trackingTargetElRef.current) {
        trackingTargetElRef.current.style.transform = `translate3d(${tx - radius}px, ${ty - radius}px, 0)`;
      }

      const dist = Math.hypot(pointerPosRef.current.x - tx, pointerPosRef.current.y - ty);
      const inZone = dist <= radius;
      if (inZone) inZoneFrames += 1;
      trackingFramesRef.current.push({ elapsedMs: elapsed, distancePx: dist, inZone });

      if (trackingTargetElRef.current) {
        trackingTargetElRef.current.style.borderColor = inZone ? '#35C98B' : theme.border;
        trackingTargetElRef.current.style.backgroundColor = inZone
          ? 'rgba(53, 201, 139, 0.28)'
          : theme.fill;
        trackingTargetElRef.current.style.boxShadow = inZone
          ? '0 0 18px rgba(53, 201, 139, 0.45)'
          : `0 0 10px ${theme.glow}`;
      }

      if (now - lastUiUpdate > 120) {
        lastUiUpdate = now;
        setTrackingStats({
          progressPct: Math.round(progress * 100),
          liveLockPct: Math.round((inZoneFrames / Math.max(1, trackingFramesRef.current.length)) * 100),
        });
      }

      if (elapsed < totalDurationMs) {
        rafId = requestAnimationFrame(tick);
      } else if (!completedRef.current) {
        completedRef.current = true;
        onComplete(buildTrialMetrics([], trackingFramesRef.current));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [exercise.engineKind, exercise.subMode, config, isPractice, onComplete, theme]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y };

    if (crosshairElRef.current) {
      crosshairElRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }

    if (exercise.engineKind === 'target_acquisition' && !awaitingAnchor) {
      const now = performance.now();
      const elapsed = recorder.getElapsedMs(now);
      trajRef.current.push({ x, y, t: elapsed });
      if (trajRef.current.length === 1) {
        recorder.record('pointer_move', {
          nowMs: now,
          stimulusId: `t-${trialIndex}`,
          payload: { x, y },
        });
      }
      const liveTarget = targetLivePosRef.current;
      const dist = Math.hypot(x - liveTarget.x, y - liveTarget.y);
      if (!enteredTargetRef.current && dist <= target.size / 2) {
        enteredTargetRef.current = true;
        recorder.record('target_entered', {
          nowMs: now,
          stimulusId: `t-${trialIndex}`,
          payload: { x, y },
        });
      }
    }
  };

  const handleArenaPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const now = performance.now();

    if (exercise.engineKind === 'tracking') return;

    if (exercise.engineKind === 'clicking_cadence') {
      if (trialsRef.current.length > trialIndex) return;
      clickTimestampsRef.current.push(now);
      const isNoGo = cadenceState === 'locked';
      const correct = cadenceState === 'active';
      const rt = now - stimStartMsRef.current;

      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `cad-${trialIndex}`,
        actualAction: 'click',
        payload: { cadenceState, rt },
      });

      trialsRef.current.push({
        trialIndex,
        correct,
        falseAlarm: isNoGo || cadenceState === 'wait',
        isNoGo,
        responseTimeMs: correct ? rt : undefined,
      });
      if (correct) {
        setStreak((s) => s + 1);
        playTactileSound('hit', audioOn);
        setFeedback(`${Math.round(rt)} ms`);
      } else {
        setStreak(0);
        playTactileSound('miss', audioOn);
        setFeedback('Locked / Off-window!');
      }
      return;
    }

    if (awaitingAnchor) {
      const distAnchor = Math.hypot(x - ARENA_W / 2, y - ARENA_H / 2);
      if (distAnchor <= 26) {
        playTactileSound('tick', audioOn);
        startPointRef.current = { x, y };
        setAwaitingAnchor(false);
        spawnNextTarget(trialIndex);
      }
      return;
    }

    if (trialsRef.current.length > trialIndex) return;

    const liveTarget = targetLivePosRef.current;
    const rt = now - stimStartMsRef.current;
    const radius = target.size / 2;
    const dx = x - liveTarget.x;
    const dy = y - liveTarget.y;
    const endpointError = Math.hypot(dx, dy);
    const hit = !target.isDecoy && endpointError <= radius;
    const bullseye = hit && endpointError <= radius * 0.35;

    if (!target.isDecoy) {
      shotOffsetsRef.current.push({ dx, dy, hit });
    }

    addRipple(x, y, bullseye ? 'bullseye' : hit ? 'hit' : 'miss');
    playTactileSound(bullseye ? 'bullseye' : hit ? 'hit' : 'miss', audioOn);

    const pts =
      trajRef.current.length > 0
        ? trajRef.current
        : [
            { x: startPointRef.current.x, y: startPointRef.current.y, t: 0 },
            { x, y, t: rt },
          ];
    const pathLen = computePathLength(pts);
    const straightLen = computeStraightLineDistance(startPointRef.current, liveTarget);
    const deviation = computeTrajectoryDeviation(pts, startPointRef.current, liveTarget);
    const corrections = countCorrectiveSubmovements(pts, liveTarget);
    const outcomeType = classifyOvershootUndershoot(
      startPointRef.current,
      { x, y },
      liveTarget,
      radius
    );

    recorder.record('pointer_down', {
      nowMs: now,
      stimulusId: `t-${trialIndex}`,
      expectedAction: target.isDecoy ? 'withhold' : 'click_target',
      actualAction: hit ? 'hit' : 'miss',
      payload: { x, y, dx, dy, endpointError, rt, outcomeType },
    });

    if (lastErrorTrialRef.current === trialIndex - 1 && hit) {
      postErrorRtsRef.current.push(rt);
    }
    if (!hit) {
      lastErrorTrialRef.current = trialIndex;
      setStreak(0);
    } else {
      setStreak((s) => s + 1);
    }

    trialsRef.current.push({
      trialIndex,
      blockIndex: Math.min(2, Math.floor((trialIndex / totalTrials) * 3)),
      correct: hit,
      falseAlarm: target.isDecoy,
      isNoGo: target.isDecoy,
      responseTimeMs: hit ? rt : undefined,
      endpointErrorPx: endpointError,
      pathLengthPx: pathLen,
      straightLinePx: straightLen,
      trajectoryDeviationPx: deviation,
      correctiveMovements: corrections,
      outcomeType,
    });

    startPointRef.current = { x, y };
    setFeedback(
      target.isDecoy
        ? 'Decoy clicked (false alarm)'
        : bullseye
        ? `BULLSEYE • ${Math.round(rt)} ms (${Math.round(endpointError)} px)`
        : hit
        ? `Hit • ${Math.round(rt)} ms (${Math.round(endpointError)} px)`
        : `Miss (${outcomeType.replace('_', ' ')})`
    );
    advanceAcquisition(trialIndex + 1);
  };

  const hitsSoFar = trialsRef.current.filter((t) => t.correct).length;
  const liveAccPct =
    trialsRef.current.length > 0 ? Math.round((hitsSoFar / trialsRef.current.length) * 100) : 100;

  return (
    <div className="flex flex-col items-center">
      <div className="mb-3 flex w-full max-w-[860px] items-center justify-between text-xs text-[#9299A8]">
        <span className="font-medium text-[#F1F3F7]">{phaseLabel || exercise.name}</span>
        <div className="flex items-center gap-4 tabular-nums">
          {exercise.engineKind === 'tracking' ? (
            <>
              <span>Progress: {trackingStats.progressPct}%</span>
              <span className="text-[#35C98B]">Lock: {trackingStats.liveLockPct}%</span>
            </>
          ) : (
            <>
              <span>
                Trial {Math.min(trialIndex + 1, totalTrials)} / {totalTrials}
              </span>
              <span>Acc: {liveAccPct}%</span>
              <span className="text-[#E7AC50]">Streak: {streak}</span>
            </>
          )}
        </div>
        <span className="text-[#7AAEFF]">{feedback ?? 'Ready'}</span>
      </div>

      <div
        ref={arenaRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handleArenaPointerDown}
        style={{ width: ARENA_W, height: ARENA_H }}
        className="relative cursor-none select-none overflow-hidden rounded-xl border border-[#292F3B] bg-[#0B0D12]"
      >
        {/* Subtle tactical range grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              'linear-gradient(to right, #292F3B 1px, transparent 1px), linear-gradient(to bottom, #292F3B 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        {/* Custom GPU-accelerated FPS Crosshair */}
        <CustomCrosshairOverlay
          ref={crosshairElRef}
          styleType={playerSettings?.crosshairStyle ?? 'cross_dot'}
          color={playerSettings?.crosshairColor ?? '#35C98B'}
          size={playerSettings?.crosshairSize ?? 14}
        />

        {/* Hit Ripples */}
        {ripples.map((r) => (
          <div
            key={r.id}
            style={{ left: r.x - 14, top: r.y - 14 }}
            className={`pointer-events-none absolute h-7 w-7 animate-ping rounded-full border-2 ${
              r.kind === 'bullseye'
                ? 'border-[#35C98B]'
                : r.kind === 'hit'
                ? 'border-[#4D8DFF]'
                : 'border-[#F16B72]'
            }`}
          />
        ))}

        {exercise.engineKind === 'tracking' && (
          <div
            ref={trackingTargetElRef}
            style={{ width: config.targetSizePx, height: config.targetSizePx }}
            className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 transition-colors duration-75"
          >
            <div className="h-2.5 w-2.5 rounded-full bg-white" />
          </div>
        )}

        {exercise.engineKind === 'target_acquisition' && awaitingAnchor && (
          <div
            style={{ left: ARENA_W / 2 - 20, top: ARENA_H / 2 - 20, width: 40, height: 40 }}
            className="pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-[#8B7CFF] bg-[#8B7CFF]/20 shadow-[0_0_16px_rgba(139,124,255,0.4)]"
          >
            <span className="text-[10px] font-semibold text-[#F1F3F7]">START</span>
          </div>
        )}

        {exercise.engineKind === 'target_acquisition' && !awaitingAnchor && (
          <div
            ref={movingTargetElRef}
            style={{
              left: target.x - target.size / 2,
              top: target.y - target.size / 2,
              width: target.size,
              height: target.size,
              transform: exercise.subMode === 'precision_hex' ? 'rotate(45deg)' : undefined,
              borderRadius: exercise.subMode === 'precision_hex' ? '6px' : '9999px',
              borderColor: target.isDecoy ? '#F16B72' : theme.border,
              backgroundColor: target.isDecoy ? 'rgba(241, 107, 114, 0.28)' : theme.fill,
              boxShadow: `0 0 ${Math.round(windowPct * 0.16)}px ${
                target.isDecoy ? 'rgba(241,107,114,0.5)' : theme.glow
              }`,
            }}
            className="pointer-events-none absolute flex items-center justify-center border-2"
          >
            <div className="h-1.5 w-1.5 rounded-full bg-white" />
          </div>
        )}

        {exercise.engineKind === 'clicking_cadence' && (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3">
            <div
              className={`flex h-28 w-28 items-center justify-center rounded-full border-4 text-sm font-bold transition-colors ${
                cadenceState === 'active'
                  ? 'border-[#35C98B] bg-[#35C98B]/25 text-[#35C98B] shadow-[0_0_24px_rgba(53,201,139,0.45)]'
                  : cadenceState === 'locked'
                  ? 'border-[#F16B72] bg-[#F16B72]/25 text-[#F16B72]'
                  : 'border-[#292F3B] bg-[#171B24] text-[#9299A8]'
              }`}
            >
              {cadenceState === 'active'
                ? 'CLICK'
                : cadenceState === 'locked'
                ? 'HOLD'
                : 'WAIT'}
            </div>
            <p className="text-xs text-[#9299A8]">
              Click ONLY when ring turns GREEN. Do not click on RED HOLD cues.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
