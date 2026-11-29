import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTrialMetrics,
  computeDualTaskAccuracyCostPct,
  computeDualTaskRtCostPct,
  makeMetric,
  mean,
  median,
  TrackingFrameSample,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { enforceMinSeparation2D } from '../../../core/utils/spatialPlacement';
import { Badge } from '../../../components/ui';
import {
  CustomCrosshairOverlay,
  HitRipple,
  playTactileSound,
  TARGET_THEME_COLORS,
} from '../components/AimVisuals';
import { ArenaProps } from './MouseTaskArena';

const ARENA_W = 860;
const ARENA_H = 480;

export const CoordinationTaskArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  playerSettings,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 307 : 0)),
    [config.seed, isPractice]
  );
  const audioOn = playerSettings?.audioEnabled ?? true;
  const theme = TARGET_THEME_COLORS[playerSettings?.targetColorTheme ?? 'cyan'];

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const pointerPosRef = useRef({ x: ARENA_W / 2, y: ARENA_H / 2 });
  const crosshairElRef = useRef<HTMLDivElement | null>(null);
  const targetElRef = useRef<HTMLDivElement | null>(null);
  const decoyElRef = useRef<HTMLDivElement | null>(null);
  const playerLaneElRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);

  // Dual-task 3-phase state
  const [phase, setPhase] = useState<'mouse_single' | 'keyboard_single' | 'dual'>('mouse_single');
  const [kbPrompt, setKbPrompt] = useState<{ code: string; label: string } | null>(null);
  const [phaseTimerText, setPhaseTimerText] = useState('');
  const [feedback, setFeedback] = useState('Active');
  const [streak, setStreak] = useState(0);
  const [ripples, setRipples] = useState<HitRipple[]>([]);

  const mouseSingleFramesRef = useRef<TrackingFrameSample[]>([]);
  const dualFramesRef = useRef<TrackingFrameSample[]>([]);
  const kbSingleTrialsRef = useRef<TrialSummaryInput[]>([]);
  const dualKbTrialsRef = useRef<TrialSummaryInput[]>([]);
  const currentPromptRef = useRef<{ code: string; presentedAt: number; resolved: boolean } | null>(
    null
  );

  // Integrated FPS / Transfer state
  const [fpsPhaseInfo, setFpsPhaseInfo] = useState({
    hazardLane: 1,
    hazardArmed: false,
    jumpActive: false,
    lockWindowOpen: false,
    liveLockPct: 100,
  });
  const playerLaneRef = useRef(1);
  const targetLivePosRef = useRef({ x: ARENA_W / 2, y: ARENA_H / 2 });
  const decoyLivePosRef = useRef({ x: ARENA_W / 2 - 140, y: 120 });
  const fpsScoreRef = useRef<TrialSummaryInput[]>([]);
  const fpsTrackingRef = useRef<TrackingFrameSample[]>([]);
  const lockWindowOpenRef = useRef(false);
  const lockClickedRef = useRef(false);
  const hazardLaneRef = useRef(1);
  const jumpActiveRef = useRef(false);
  const jumpClearedRef = useRef(false);

  const kb = config.keyBindings ?? {
    profileName: 'Default',
    layout: 'QWERTY',
    moveForwardKey: 'KeyW',
    moveBackwardKey: 'KeyS',
    moveLeftKey: 'KeyA',
    moveRightKey: 'KeyD',
    jumpKey: 'Space',
    crouchKey: 'ControlLeft',
    sprintOrWalkKey: 'ShiftLeft',
    primaryActionKey: 'KeyE',
    secondaryActionKey: 'KeyQ',
  };

  const addRipple = (x: number, y: number, kind: HitRipple['kind']) => {
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-4), { id, x, y, kind }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 300);
  };

  // ==================== DUAL-TASK 3-PHASE PROTOCOL ====================
  useEffect(() => {
    if (exercise.engineKind !== 'dual_task') return;
    const phaseMs = isPractice ? 4500 : Math.round((config.durationSec * 1000) / 3);
    const radius = config.targetSizePx / 2;
    const speed = config.targetSpeedPxPerSec || 175;

    let currentPhase: 'mouse_single' | 'keyboard_single' | 'dual' = 'mouse_single';
    let phaseStart = performance.now();
    let rafId = 0;
    let promptInterval = 0;

    const spawnKbPrompt = () => {
      const options = [
        { code: kb.moveLeftKey, label: `PRESS ${kb.moveLeftKey.replace('Key', '')} (Left)` },
        { code: kb.moveRightKey, label: `PRESS ${kb.moveRightKey.replace('Key', '')} (Right)` },
        { code: kb.moveForwardKey, label: `PRESS ${kb.moveForwardKey.replace('Key', '')} (Fwd)` },
        { code: kb.jumpKey, label: `PRESS ${kb.jumpKey} (Jump)` },
      ];
      const chosen = options[Math.floor(rng() * options.length)];
      const now = performance.now();
      currentPromptRef.current = { code: chosen.code, presentedAt: now, resolved: false };
      setKbPrompt(chosen);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `dt-${currentPhase}-${Math.round(now)}`,
        expectedAction: chosen.code,
      });

      const expectedPhase = currentPhase;
      window.setTimeout(() => {
        if (
          currentPhase === expectedPhase &&
          currentPromptRef.current &&
          currentPromptRef.current.presentedAt === now &&
          !currentPromptRef.current.resolved
        ) {
          currentPromptRef.current.resolved = true;
          const targetList =
            expectedPhase === 'keyboard_single' ? kbSingleTrialsRef.current : dualKbTrialsRef.current;
          targetList.push({
            trialIndex: targetList.length,
            correct: false,
            missed: true,
          });
          setStreak(0);
          playTactileSound('miss', audioOn);
          setKbPrompt(null);
        }
      }, Math.min(1800, config.responseWindowMs));
    };

    const startKeyboardLoop = () => {
      window.clearInterval(promptInterval);
      spawnKbPrompt();
      promptInterval = window.setInterval(spawnKbPrompt, 2000);
    };

    let lastRemSec = -1;
    const tick = (now: number) => {
      const elapsedPhase = now - phaseStart;
      const tSec = now / 1000;

      if (currentPhase === 'mouse_single' || currentPhase === 'dual') {
        const tx = ARENA_W / 2 + Math.sin(tSec * (speed / 118)) * 275;
        const ty = ARENA_H / 2 + Math.cos(tSec * (speed / 140)) * 140;
        if (targetElRef.current) {
          targetElRef.current.style.transform = `translate3d(${tx - radius}px, ${ty - radius}px, 0)`;
        }
        const dist = Math.hypot(pointerPosRef.current.x - tx, pointerPosRef.current.y - ty);
        const inZone = dist <= radius;
        if (targetElRef.current) {
          targetElRef.current.style.borderColor = inZone ? '#35C98B' : theme.border;
          targetElRef.current.style.boxShadow = inZone
            ? '0 0 16px rgba(53,201,139,0.45)'
            : `0 0 8px ${theme.glow}`;
        }
        const sample: TrackingFrameSample = { elapsedMs: elapsedPhase, distancePx: dist, inZone };
        if (currentPhase === 'mouse_single') {
          mouseSingleFramesRef.current.push(sample);
        } else {
          dualFramesRef.current.push(sample);
        }
      }

      const remSec = Math.max(0, Math.ceil((phaseMs - elapsedPhase) / 1000));
      if (remSec !== lastRemSec) {
        lastRemSec = remSec;
        setPhaseTimerText(`${remSec}s`);
      }

      if (elapsedPhase >= phaseMs) {
        if (currentPhase === 'mouse_single') {
          currentPhase = 'keyboard_single';
          setPhase('keyboard_single');
          phaseStart = now;
          startKeyboardLoop();
        } else if (currentPhase === 'keyboard_single') {
          currentPhase = 'dual';
          setPhase('dual');
          phaseStart = now;
          startKeyboardLoop();
        } else {
          window.clearInterval(promptInterval);
          if (!completedRef.current) {
            completedRef.current = true;
            const mouseSingleInZone =
              mouseSingleFramesRef.current.length > 0
                ? (mouseSingleFramesRef.current.filter((f) => f.inZone).length /
                  mouseSingleFramesRef.current.length) *
                100
                : 0;
            const dualMouseInZone =
              dualFramesRef.current.length > 0
                ? (dualFramesRef.current.filter((f) => f.inZone).length /
                  dualFramesRef.current.length) *
                100
                : 0;

            const kbSingleAcc =
              kbSingleTrialsRef.current.length > 0
                ? (kbSingleTrialsRef.current.filter((t) => t.correct).length /
                  kbSingleTrialsRef.current.length) *
                100
                : 0;
            const dualKbAcc =
              dualKbTrialsRef.current.length > 0
                ? (dualKbTrialsRef.current.filter((t) => t.correct).length /
                  dualKbTrialsRef.current.length) *
                100
                : 0;

            const singleCompositeAcc = mean([mouseSingleInZone, kbSingleAcc]);
            const dualCompositeAcc = mean([dualMouseInZone, dualKbAcc]);

            const singleRts = kbSingleTrialsRef.current
              .filter((t) => t.correct && typeof t.responseTimeMs === 'number')
              .map((t) => t.responseTimeMs as number);
            const dualRts = dualKbTrialsRef.current
              .filter((t) => t.correct && typeof t.responseTimeMs === 'number')
              .map((t) => t.responseTimeMs as number);

            const singleMedRt = singleRts.length > 0 ? median(singleRts) : 0;
            const dualMedRt = dualRts.length > 0 ? median(dualRts) : 0;

            const metrics = buildTrialMetrics(dualKbTrialsRef.current, dualFramesRef.current);
            metrics.push(
              makeMetric('single_task_mouse_zone_pct', 'Single-Task Mouse Time on Target', mouseSingleInZone, '%', mouseSingleFramesRef.current.length),
              makeMetric('single_task_kb_accuracy_pct', 'Single-Task Keyboard Accuracy', kbSingleAcc, '%', kbSingleTrialsRef.current.length),
              makeMetric('dual_task_kb_accuracy_pct', 'Dual-Task Keyboard Accuracy', dualKbAcc, '%', dualKbTrialsRef.current.length)
            );
            const accCost = computeDualTaskAccuracyCostPct(singleCompositeAcc, dualCompositeAcc);
            if (accCost !== null) {
              metrics.push(
                makeMetric('dual_task_accuracy_cost_pct', 'Dual-Task Accuracy Cost', accCost, '%', dualKbTrialsRef.current.length)
              );
            }
            const rtCost = computeDualTaskRtCostPct(singleMedRt, dualMedRt);
            if (rtCost !== null) {
              metrics.push(
                makeMetric('dual_task_rt_cost_pct', 'Dual-Task Response-Time Cost', rtCost, '%', dualRts.length)
              );
            }
            onComplete(metrics);
          }
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(promptInterval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.engineKind, isPractice]);

  // ==================== INTEGRATED FPS & TRANSFER SCENARIO ====================
  useEffect(() => {
    if (exercise.engineKind !== 'fps_integrated') return;
    const isTransfer = exercise.subMode === 'transfer_orbital';
    const totalMs = (isPractice ? 9 : config.durationSec) * 1000;
    const radius = config.targetSizePx / 2;
    const speed = config.targetSpeedPxPerSec || 185;
    const startMs = performance.now();
    let rafId = 0;
    let cycleTimer = 0;
    let armTimer = 0;
    let hazardEvalTimer = 0;
    let lastFpsRemSec = -1;
    let cycleCount = 0;

    const runCycle = () => {
      const elapsed = performance.now() - startMs;
      if (elapsed >= totalMs || completedRef.current) return;

      if (jumpActiveRef.current && !jumpClearedRef.current) {
        fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: false, missed: true });
        setStreak(0);
      }
      if (lockWindowOpenRef.current && !lockClickedRef.current) {
        fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: false, missed: true });
        setStreak(0);
      }

      cycleCount += 1;
      const nextHazard = Math.floor(rng() * 3);
      const nextJump = !isTransfer && rng() > 0.5;
      const nextLock = rng() > 0.25;
      hazardLaneRef.current = nextHazard;
      jumpActiveRef.current = nextJump;
      jumpClearedRef.current = false;
      lockWindowOpenRef.current = nextLock;
      lockClickedRef.current = false;
      const cycleNow = performance.now();
      if (nextLock) {
        lockWindowOpenedAtRef.current = cycleNow;
        playTactileSound('lock', audioOn);
      }
      recorder.record('stimulus_presented', {
        nowMs: cycleNow,
        stimulusId: `fps-${cycleCount}`,
        expectedAction: nextLock ? 'shoot_weakpoint' : 'dodge_hazard',
        payload: { hazardLane: nextHazard, jump: nextJump, lockOpen: nextLock, isTransfer },
      });

      const lockPct =
        fpsTrackingRef.current.length > 0
          ? Math.round(
            (fpsTrackingRef.current.filter((f) => f.inZone).length /
              fpsTrackingRef.current.length) *
            100
          )
          : 100;

      setFpsPhaseInfo({
        hazardLane: nextHazard,
        hazardArmed: false,
        jumpActive: nextJump,
        lockWindowOpen: nextLock,
        liveLockPct: lockPct,
      });

      window.clearTimeout(armTimer);
      window.clearTimeout(hazardEvalTimer);

      armTimer = window.setTimeout(() => {
        if (completedRef.current) return;
        setFpsPhaseInfo((prev) => ({ ...prev, hazardArmed: true }));
      }, isTransfer ? 680 + rng() * 280 : 850);

      const cycleGapMs = isTransfer ? 1700 + rng() * 1000 : 2200;
      hazardEvalTimer = window.setTimeout(() => {
        if (completedRef.current) return;
        const safe = playerLaneRef.current !== nextHazard;
        fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: safe });
        if (!safe) {
          setStreak(0);
          playTactileSound('miss', audioOn);
          setFeedback('Hit by lane hazard!');
        }
      }, Math.min(cycleGapMs - 220, 1900));

      cycleTimer = window.setTimeout(runCycle, cycleGapMs);
    };

    cycleTimer = window.setTimeout(runCycle, 350);

    const tick = (now: number) => {
      const elapsed = now - startMs;
      const tSec = elapsed / 1000;
      const tx = isTransfer
        ? ARENA_W / 2 + Math.cos(tSec * (speed / 92)) * 225 + Math.sin(tSec * 2.3) * 65
        : ARENA_W / 2 + Math.sin(tSec * (speed / 105)) * 285 + Math.cos(tSec * 2.8) * 35;
      const ty = isTransfer
        ? ARENA_H / 2 + Math.sin(tSec * (speed / 92)) * 135
        : ARENA_H / 2 - 48 + Math.sin(tSec * 2.1) * 78;

      const rawDx = ARENA_W / 2 - Math.sin(tSec * 1.4) * 240;
      const rawDy = 135 + Math.cos(tSec * 1.9) * 65;
      const { x: dx, y: dy } = enforceMinSeparation2D(
        { x: tx, y: ty },
        { x: rawDx, y: rawDy },
        radius + 18 + 38,
        { minX: 55, maxX: ARENA_W - 55, minY: 72, maxY: ARENA_H - 96 }
      );

      targetLivePosRef.current = { x: tx, y: ty };
      decoyLivePosRef.current = { x: dx, y: dy };

      if (targetElRef.current) {
        targetElRef.current.style.transform = `translate3d(${tx - radius}px, ${ty - radius}px, 0)`;
      }
      if (decoyElRef.current) {
        decoyElRef.current.style.transform = `translate3d(${dx - 18}px, ${dy - 18}px, 0)`;
      }

      const dist = Math.hypot(pointerPosRef.current.x - tx, pointerPosRef.current.y - ty);
      const inZone = dist <= radius;
      fpsTrackingRef.current.push({ elapsedMs: elapsed, distancePx: dist, inZone });

      const fpsRem = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      if (fpsRem !== lastFpsRemSec) {
        lastFpsRemSec = fpsRem;
        setPhaseTimerText(`${fpsRem}s`);
      }

      if (elapsed < totalMs) {
        rafId = requestAnimationFrame(tick);
      } else if (!completedRef.current) {
        completedRef.current = true;
        window.clearTimeout(cycleTimer);
        window.clearTimeout(armTimer);
        window.clearTimeout(hazardEvalTimer);
        onComplete(buildTrialMetrics(fpsScoreRef.current, fpsTrackingRef.current));
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(cycleTimer);
      window.clearTimeout(armTimer);
      window.clearTimeout(hazardEvalTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise.engineKind, exercise.subMode, isPractice]);

  // Keyboard listener for Dual-Task & FPS Integrated
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat || completedRef.current) return;
      const now = performance.now();

      if (exercise.engineKind === 'dual_task') {
        if (phase === 'mouse_single' || !currentPromptRef.current || currentPromptRef.current.resolved) {
          return;
        }
        const expected = currentPromptRef.current.code;
        currentPromptRef.current.resolved = true;
        const rt = now - currentPromptRef.current.presentedAt;
        recorder.record('key_down', {
          nowMs: now,
          stimulusId: `dt-${phase}-${Math.round(currentPromptRef.current.presentedAt)}`,
          expectedAction: expected,
          actualAction: e.code,
        });
        const ok = e.code === expected;
        const list = phase === 'keyboard_single' ? kbSingleTrialsRef.current : dualKbTrialsRef.current;
        list.push({
          trialIndex: list.length,
          correct: ok,
          falseAlarm: !ok,
          responseTimeMs: ok ? rt : undefined,
        });
        setKbPrompt(null);
        if (ok) {
          setStreak((s) => s + 1);
          playTactileSound('hit', audioOn);
          setFeedback(`Key OK • ${Math.round(rt)} ms`);
        } else {
          setStreak(0);
          playTactileSound('miss', audioOn);
          setFeedback('Wrong key');
        }
        return;
      }

      if (exercise.engineKind === 'fps_integrated') {
        const isTransfer = exercise.subMode === 'transfer_orbital';
        const leftOrUp = isTransfer ? kb.moveForwardKey : kb.moveLeftKey;
        const rightOrDown = isTransfer ? kb.moveBackwardKey : kb.moveRightKey;

        if (e.code === leftOrUp) {
          playerLaneRef.current = Math.max(0, playerLaneRef.current - 1);
          playTactileSound('tick', audioOn);
        } else if (e.code === rightOrDown) {
          playerLaneRef.current = Math.min(2, playerLaneRef.current + 1);
          playTactileSound('tick', audioOn);
        } else if (e.code === kb.jumpKey && jumpActiveRef.current && !jumpClearedRef.current) {
          jumpClearedRef.current = true;
          fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: true });
          setStreak((s) => s + 1);
          playTactileSound('hit', audioOn);
          setFeedback('Barrier vaulted!');
        }
        if (playerLaneElRef.current) {
          if (isTransfer) {
            playerLaneElRef.current.style.top = `${105 + playerLaneRef.current * 120}px`;
            playerLaneElRef.current.style.left = '34px';
          } else {
            playerLaneElRef.current.style.left = `${210 + playerLaneRef.current * 200}px`;
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exercise.engineKind, exercise.subMode, phase, kb, audioOn]);

  const lastMoveRecRef = useRef(0);
  const lockWindowOpenedAtRef = useRef(performance.now());
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointerPosRef.current = { x, y };
    if (crosshairElRef.current) {
      crosshairElRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    const now = performance.now();
    if (now - lastMoveRecRef.current >= 18) {
      lastMoveRecRef.current = now;
      recorder.record('pointer_move', { nowMs: now, payload: { x, y } });
    }
  };

  const handleFpsClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exercise.engineKind !== 'fps_integrated' || completedRef.current) return;
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const now = performance.now();

    // Check decoy drone hit
    const distDecoy = Math.hypot(x - decoyLivePosRef.current.x, y - decoyLivePosRef.current.y);
    if (distDecoy <= 22) {
      addRipple(x, y, 'miss');
      setStreak(0);
      playTactileSound('miss', audioOn);
      recorder.record('pointer_down', { nowMs: now, actualAction: 'decoy_hit', payload: { x, y } });
      fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: false, falseAlarm: true });
      setFeedback('Hit DECOY drone!');
      return;
    }

    const distTarget = Math.hypot(x - targetLivePosRef.current.x, y - targetLivePosRef.current.y);
    const onTarget = distTarget <= config.targetSizePx / 2 + 8;

    if (lockWindowOpenRef.current && !lockClickedRef.current && onTarget) {
      lockClickedRef.current = true;
      const rt = Math.max(40, now - lockWindowOpenedAtRef.current);
      addRipple(x, y, 'bullseye');
      setStreak((s) => s + 1);
      playTactileSound('bullseye', audioOn);
      recorder.record('pointer_down', { nowMs: now, actualAction: 'weakpoint_hit', payload: { x, y, rt } });
      fpsScoreRef.current.push({
        trialIndex: fpsScoreRef.current.length,
        correct: true,
        responseTimeMs: rt,
      });
      setFeedback(`Critical Weakpoint Shot! • ${Math.round(rt)} ms`);
    } else {
      addRipple(x, y, 'miss');
      setStreak(0);
      playTactileSound('miss', audioOn);
      recorder.record('pointer_down', { nowMs: now, actualAction: 'miss', payload: { x, y } });
      fpsScoreRef.current.push({ trialIndex: fpsScoreRef.current.length, correct: false, falseAlarm: true });
      setFeedback(!lockWindowOpenRef.current ? 'Fired on armored shield!' : 'Shot missed drone!');
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="mb-3 flex w-full max-w-[860px] items-center justify-between text-xs text-[#9299A8]">
        <div className="flex items-center gap-2">
          <span className="font-medium text-[#F1F3F7]">{exercise.name}</span>
          {exercise.engineKind === 'dual_task' && (
            <Badge tone={phase === 'dual' ? 'purple' : 'blue'}>
              {phase === 'mouse_single'
                ? 'Phase 1/3: Mouse Tracking Baseline'
                : phase === 'keyboard_single'
                  ? 'Phase 2/3: Keyboard Baseline'
                  : 'Phase 3/3: Simultaneous Dual-Task'}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          {exercise.engineKind === 'fps_integrated' && (
            <span className="text-[#35C98B]">Track Lock: {fpsPhaseInfo.liveLockPct}%</span>
          )}
          <span className="text-[#E7AC50]">Streak: {streak}</span>
          <span>Time Left: {phaseTimerText}</span>
        </div>
        <span className="text-[#7AAEFF]">{feedback}</span>
      </div>

      <div
        ref={arenaRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handleFpsClick}
        style={{ width: ARENA_W, height: ARENA_H }}
        className="relative cursor-none select-none overflow-hidden rounded-xl border border-[#292F3B] bg-[#0B0D12]"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              'linear-gradient(to right, #292F3B 1px, transparent 1px), linear-gradient(to bottom, #292F3B 1px, transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        {(phase !== 'keyboard_single' || exercise.engineKind === 'fps_integrated') && (
          <CustomCrosshairOverlay
            ref={crosshairElRef}
            styleType={playerSettings?.crosshairStyle ?? 'cross_dot'}
            color={playerSettings?.crosshairColor ?? '#35C98B'}
            size={playerSettings?.crosshairSize ?? 14}
          />
        )}

        {ripples.map((r) => (
          <div
            key={r.id}
            style={{ left: r.x - 14, top: r.y - 14 }}
            className={`pointer-events-none absolute h-7 w-7 animate-ping rounded-full border-2 ${r.kind === 'bullseye' ? 'border-[#35C98B]' : 'border-[#F16B72]'
              }`}
          />
        ))}

        {/* Primary Moving Target */}
        {(phase !== 'keyboard_single' || exercise.engineKind === 'fps_integrated') && (
          <div
            ref={targetElRef}
            style={{
              width: config.targetSizePx,
              height: config.targetSizePx,
              borderColor:
                exercise.engineKind === 'fps_integrated' && fpsPhaseInfo.lockWindowOpen
                  ? exercise.subMode === 'transfer_orbital'
                    ? '#38BDF8'
                    : '#35C98B'
                  : theme.border,
              backgroundColor:
                exercise.engineKind === 'fps_integrated' && fpsPhaseInfo.lockWindowOpen
                  ? exercise.subMode === 'transfer_orbital'
                    ? 'rgba(56, 189, 248, 0.32)'
                    : 'rgba(53, 201, 139, 0.32)'
                  : theme.fill,
              boxShadow:
                exercise.engineKind === 'fps_integrated' && fpsPhaseInfo.lockWindowOpen
                  ? exercise.subMode === 'transfer_orbital'
                    ? '0 0 20px rgba(56, 189, 248, 0.6)'
                    : '0 0 20px rgba(53, 201, 139, 0.6)'
                  : undefined,
            }}
            className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2"
          >
            <div className="h-2 w-2 rounded-full bg-white" />
          </div>
        )}

        {/* Decoy Drone in FPS Integrated */}
        {exercise.engineKind === 'fps_integrated' && (
          <div
            ref={decoyElRef}
            style={{ width: 36, height: 36 }}
            className={`pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 text-[9px] font-bold ${
              exercise.subMode === 'transfer_orbital'
                ? 'border-[#F16B72] bg-[#F16B72]/20 text-[#F16B72]'
                : 'border-[#E7AC50] bg-[#E7AC50]/20 text-[#E7AC50]'
            }`}
          >
            DECOY
          </div>
        )}

        {/* Dual-task keyboard cue banner */}
        {exercise.engineKind === 'dual_task' && kbPrompt && (
          <div className="pointer-events-none absolute left-1/2 top-5 -translate-x-1/2 rounded-xl border border-[#8B7CFF] bg-[#171B24]/95 px-6 py-2.5 text-lg font-bold text-[#F1F3F7] shadow-lg">
            {kbPrompt.label}
          </div>
        )}

        {/* FPS Integrated Lane & Jump HUD */}
        {exercise.engineKind === 'fps_integrated' && (
          <>
            <div className="pointer-events-none absolute left-4 top-3 flex gap-2">
              <Badge tone={fpsPhaseInfo.lockWindowOpen ? 'green' : 'neutral'}>
                {fpsPhaseInfo.lockWindowOpen ? 'WEAKPOINT OPEN — SHOOT DRONE' : 'ARMORED — TRACK ONLY'}
              </Badge>
              {fpsPhaseInfo.jumpActive && <Badge tone="amber">PRESS SPACE (VAULT BARRIER)</Badge>}
            </div>

            {exercise.subMode === 'transfer_orbital' ? (
              <>
                <div className="pointer-events-none absolute left-4 top-20 bottom-16 flex flex-col justify-between">
                  {[0, 1, 2].map((lane) => {
                    const isHaz = fpsPhaseInfo.hazardLane === lane;
                    return (
                      <div
                        key={lane}
                        className={`flex h-24 w-32 items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${isHaz && fpsPhaseInfo.hazardArmed
                          ? 'border-[#8B7CFF] bg-[#8B7CFF]/35 text-[#F1F3F7] shadow-[0_0_18px_rgba(139,124,255,0.45)]'
                          : isHaz
                            ? 'border-[#4D8DFF] bg-[#4D8DFF]/20 text-[#7AAEFF]'
                            : 'border-[#292F3B] bg-[#11141B]/80 text-[#9299A8]'
                          }`}
                      >
                        {isHaz && fpsPhaseInfo.hazardArmed
                          ? 'PULSE BAND'
                          : isHaz
                            ? 'ALT WARN'
                            : `Alt ${lane + 1}`}
                      </div>
                    );
                  })}
                </div>
                <div
                  ref={playerLaneElRef}
                  style={{ left: 34, top: 105 + 1 * 120 }}
                  className="pointer-events-none absolute h-9 w-9 rounded-full border-2 border-[#35C98B] bg-[#35C98B]/35 shadow-[0_0_12px_rgba(53,201,139,0.5)] transition-all duration-100"
                />
              </>
            ) : (
              <>
                <div className="pointer-events-none absolute bottom-5 left-0 right-0 flex justify-center gap-12">
                  {[0, 1, 2].map((lane) => {
                    const isHaz = fpsPhaseInfo.hazardLane === lane;
                    return (
                      <div
                        key={lane}
                        className={`flex h-14 w-36 items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${isHaz && fpsPhaseInfo.hazardArmed
                          ? 'border-[#F16B72] bg-[#F16B72]/35 text-[#F16B72] shadow-[0_0_18px_rgba(241,107,114,0.45)]'
                          : isHaz
                            ? 'border-[#E7AC50] bg-[#E7AC50]/20 text-[#E7AC50]'
                            : 'border-[#292F3B] bg-[#11141B]/80 text-[#9299A8]'
                          }`}
                      >
                        {isHaz && fpsPhaseInfo.hazardArmed
                          ? 'LETHAL SWEEP'
                          : isHaz
                            ? 'INCOMING WARN'
                            : `Lane ${lane + 1}`}
                      </div>
                    );
                  })}
                </div>

                <div
                  ref={playerLaneElRef}
                  style={{ left: 210 + 1 * 200 }}
                  className="pointer-events-none absolute bottom-7 h-9 w-9 rounded-full border-2 border-[#35C98B] bg-[#35C98B]/35 shadow-[0_0_12px_rgba(53,201,139,0.5)] transition-all duration-100"
                />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
