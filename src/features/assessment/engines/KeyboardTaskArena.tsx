import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalculatedMetric } from '../../../types/models';
import { buildTrialMetrics, makeMetric, TrialSummaryInput } from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { ArenaProps } from './MouseTaskArena';
import { Badge } from '../../../components/ui';
import { playTactileSound } from '../components/AimVisuals';

interface KeyboardPromptSpec {
  label: string;
  requiredCodes: string[];
  isOppositeSwitch?: boolean;
}

function prettyCode(code: string): string {
  return code
    .replace('Key', '')
    .replace('ControlLeft', 'Ctrl')
    .replace('ShiftLeft', 'Shift')
    .replace('Space', 'Space');
}

export const KeyboardTaskArena: React.FC<ArenaProps> = (props) => {
  if (props.exercise.subMode === 'counter_strafe') {
    return <CounterStrafeArena {...props} />;
  }
  return <StandardKeyboardArena {...props} />;
};

const CounterStrafeArena: React.FC<ArenaProps> = ({
  config,
  isPractice,
  recorder,
  playerSettings,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 89 : 0)),
    [config.seed, isPractice]
  );
  const kb = useMemo(
    () =>
      config.keyBindings ?? {
        profileName: 'Default',
        layout: 'QWERTY' as const,
        moveForwardKey: 'KeyW',
        moveBackwardKey: 'KeyS',
        moveLeftKey: 'KeyA',
        moveRightKey: 'KeyD',
        jumpKey: 'Space',
        crouchKey: 'ControlLeft',
        sprintOrWalkKey: 'ShiftLeft',
        primaryActionKey: 'KeyE',
        secondaryActionKey: 'KeyQ',
      },
    [config.keyBindings]
  );
  const audioOn = playerSettings?.audioEnabled ?? true;
  const totalTrials = isPractice ? 4 : config.trialCount;

  const [trialIndex, setTrialIndex] = useState(0);
  const [phase, setPhase] = useState<'build_strafe' | 'brake_and_fire'>('build_strafe');
  const [strafeDir, setStrafeDir] = useState<'left' | 'right'>('right');
  const [velocity, setVelocity] = useState(0);
  const [feedback, setFeedback] = useState('Hold strafe key to build speed');

  const velRef = useRef(0);
  const heldRef = useRef<Set<string>>(new Set());
  const phaseRef = useRef<'build_strafe' | 'brake_and_fire'>('build_strafe');
  const brakeStartRef = useRef(0);
  const hasStrafedRef = useRef(false);
  const stoppedAtMsRef = useRef<number | null>(null);
  const prematureTrialFlagRef = useRef(false);
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const stopTimesRef = useRef<number[]>([]);
  const prematureShotsRef = useRef(0);
  const completedRef = useRef(false);
  const resolvedRef = useRef(-1);

  const finishIfDone = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        const metrics = buildTrialMetrics(trialsRef.current);
        if (stopTimesRef.current.length > 0) {
          const avgStop =
            stopTimesRef.current.reduce((a, b) => a + b, 0) / stopTimesRef.current.length;
          metrics.push(
            makeMetric('time_to_stop_ms', 'Mean Counter-Strafe Stop Time', avgStop, 'ms', stopTimesRef.current.length)
          );
        }
        metrics.push(
          makeMetric(
            'premature_moving_shots_pct',
            'Premature Moving Shots',
            Math.min(100, (prematureShotsRef.current / Math.max(1, totalTrials)) * 100),
            '%',
            totalTrials
          )
        );
        onComplete(metrics);
      }
      return;
    }
    setTrialIndex(nextIdx);
  };

  useEffect(() => {
    const dir: 'left' | 'right' = rng() > 0.5 ? 'right' : 'left';
    setStrafeDir(dir);
    setPhase('build_strafe');
    phaseRef.current = 'build_strafe';
    velRef.current = 0;
    hasStrafedRef.current = false;
    stoppedAtMsRef.current = null;
    prematureTrialFlagRef.current = false;
    setVelocity(0);

    const flashDelay = 750 + rng() * 500;
    const tFlash = window.setTimeout(() => {
      phaseRef.current = 'brake_and_fire';
      setPhase('brake_and_fire');
      const now = performance.now();
      brakeStartRef.current = now;
      if (Math.abs(velRef.current) <= 14 && hasStrafedRef.current) {
        stoppedAtMsRef.current = now;
      }
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cs-${trialIndex}`,
        expectedAction: 'counter_strafe_and_fire',
      });
    }, flashDelay);

    const tExpire = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({ trialIndex, correct: false, missed: true });
      playTactileSound('miss', audioOn);
      setFeedback('Timed out before clean deadzone shot');
      finishIfDone(trialIndex + 1);
    }, flashDelay + config.responseWindowMs);

    return () => {
      window.clearTimeout(tFlash);
      window.clearTimeout(tExpire);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex]);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastShownVel = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const leftHeld = heldRef.current.has(kb.moveLeftKey);
      const rightHeld = heldRef.current.has(kb.moveRightKey);
      let v = velRef.current;

      if (leftHeld && !rightHeld) {
        v -= 320 * dt;
      } else if (rightHeld && !leftHeld) {
        v += 320 * dt;
      } else {
        // Natural ground friction (slower than counter-strafe braking!)
        v *= Math.max(0, 1 - 3.5 * dt);
      }
      v = Math.max(-100, Math.min(100, v));
      velRef.current = v;
      if (Math.abs(v) >= 35) {
        hasStrafedRef.current = true;
      }
      if (
        phaseRef.current === 'brake_and_fire' &&
        hasStrafedRef.current &&
        Math.abs(v) <= 14 &&
        stoppedAtMsRef.current === null
      ) {
        stoppedAtMsRef.current = now;
      }
      const roundedV = Math.round(v);
      if (roundedV !== lastShownVel) {
        lastShownVel = roundedV;
        setVelocity(roundedV);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [kb.moveLeftKey, kb.moveRightKey]);

  const fireShot = () => {
    if (resolvedRef.current >= trialIndex || completedRef.current) return;
    const now = performance.now();
    if (phaseRef.current !== 'brake_and_fire') {
      if (!prematureTrialFlagRef.current) {
        prematureTrialFlagRef.current = true;
        prematureShotsRef.current += 1;
      }
      setFeedback('Wait for STOP & FIRE cue!');
      return;
    }
    resolvedRef.current = trialIndex;
    const inDeadzone = Math.abs(velRef.current) <= 14;
    const rt = now - brakeStartRef.current;
    const stopMs =
      stoppedAtMsRef.current !== null
        ? Math.max(0, stoppedAtMsRef.current - brakeStartRef.current)
        : rt;

    recorder.record('pointer_down', {
      nowMs: now,
      stimulusId: `cs-${trialIndex}`,
      actualAction: inDeadzone && hasStrafedRef.current ? 'clean_shot' : 'fault_shot',
      payload: { rt, stopMs, vel: Math.round(velRef.current), hasStrafed: hasStrafedRef.current },
    });

    if (!hasStrafedRef.current) {
      playTactileSound('miss', audioOn);
      trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true });
      setFeedback('Hold strafe key first before shooting!');
    } else if (inDeadzone) {
      stopTimesRef.current.push(stopMs);
      playTactileSound('bullseye', audioOn);
      trialsRef.current.push({ trialIndex, correct: true, responseTimeMs: rt });
      setFeedback(`Clean Deadzone Shot • Stop ${Math.round(stopMs)}ms / Shot ${Math.round(rt)}ms`);
    } else {
      if (!prematureTrialFlagRef.current) {
        prematureTrialFlagRef.current = true;
        prematureShotsRef.current += 1;
      }
      playTactileSound('miss', audioOn);
      trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true });
      setFeedback(`Moving Inaccuracy (v=${Math.round(velRef.current)}) — counter-strafe first!`);
    }
    finishIfDone(trialIndex + 1);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      heldRef.current.add(e.code);
      if (!e.repeat && e.code === kb.jumpKey) {
        fireShot();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      heldRef.current.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, kb.jumpKey]);

  const inDeadzone = Math.abs(velocity) <= 14;
  const strafeKeyLabel =
    strafeDir === 'right' ? prettyCode(kb.moveRightKey) : prettyCode(kb.moveLeftKey);
  const brakeKeyLabel =
    strafeDir === 'right' ? prettyCode(kb.moveLeftKey) : prettyCode(kb.moveRightKey);

  return (
    <div
      onPointerDown={fireShot}
      className="mx-auto flex max-w-3xl cursor-crosshair select-none flex-col items-center rounded-xl border border-[#292F3B] bg-[#0B0D12] p-10"
    >
      <div className="mb-6 flex w-full items-center justify-between text-xs text-[#9299A8]">
        <span>Counter-Strafe Inertia Simulator</span>
        <span className="tabular-nums">
          Trial {Math.min(trialIndex + 1, totalTrials)} / {totalTrials}
        </span>
      </div>

      <Badge tone={phase === 'brake_and_fire' ? 'green' : 'blue'}>
        {phase === 'build_strafe'
          ? `HOLD ${strafeKeyLabel} (${strafeDir.toUpperCase()})`
          : `STOP & FIRE: Tap ${brakeKeyLabel} -> Fire (${prettyCode(kb.jumpKey)} / Click) inside GREEN deadzone!`}
      </Badge>

      {/* Velocity Meter */}
      <div className="mt-8 w-full max-w-lg">
        <div className="mb-2 flex justify-between text-xs text-[#9299A8] tabular-nums">
          <span>-100 (Left)</span>
          <span className={inDeadzone ? 'font-bold text-[#35C98B]' : 'text-[#E7AC50]'}>
            Velocity: {velocity} {inDeadzone ? '• ACCURATE DEADZONE' : '• MOVING'}
          </span>
          <span>+100 (Right)</span>
        </div>
        <div className="relative h-8 w-full overflow-hidden rounded-lg border border-[#292F3B] bg-[#171B24]">
          {/* Green deadzone center */}
          <div className="absolute bottom-0 left-[43%] top-0 w-[14%] bg-[#35C98B]/25 border-x border-[#35C98B]" />
          {/* Velocity needle */}
          <div
            style={{ left: `${((velocity + 100) / 200) * 100}%` }}
            className="absolute bottom-0 top-0 w-1.5 -translate-x-1/2 bg-[#F1F3F7]"
          />
        </div>
      </div>

      <div className="mt-6 text-xs text-[#7AAEFF]">{feedback}</div>
    </div>
  );
};

const StandardKeyboardArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 71 : 0)),
    [config.seed, isPractice]
  );
  const kb = useMemo(
    () =>
      config.keyBindings ?? {
        profileName: 'Default',
        layout: 'QWERTY' as const,
        moveForwardKey: 'KeyW',
        moveBackwardKey: 'KeyS',
        moveLeftKey: 'KeyA',
        moveRightKey: 'KeyD',
        jumpKey: 'Space',
        crouchKey: 'ControlLeft',
        sprintOrWalkKey: 'ShiftLeft',
        primaryActionKey: 'KeyE',
        secondaryActionKey: 'KeyQ',
      },
    [config.keyBindings]
  );

  const prompts: KeyboardPromptSpec[] = useMemo(() => {
    const count = isPractice ? 4 : config.trialCount;
    const list: KeyboardPromptSpec[] = [];

    if (exercise.subMode === 'recognition') {
      const pool = [
        kb.moveForwardKey,
        kb.moveLeftKey,
        kb.moveBackwardKey,
        kb.moveRightKey,
        kb.jumpKey,
        kb.primaryActionKey,
        kb.secondaryActionKey,
      ];
      for (let i = 0; i < count; i += 1) {
        const c = pool[Math.floor(rng() * pool.length)];
        list.push({ label: prettyCode(c), requiredCodes: [c] });
      }
    } else if (exercise.subMode === 'directional') {
      const dirs = [
        { code: kb.moveLeftKey, label: `← Strafe Left (${prettyCode(kb.moveLeftKey)})` },
        { code: kb.moveRightKey, label: `→ Strafe Right (${prettyCode(kb.moveRightKey)})` },
        { code: kb.moveForwardKey, label: `↑ Forward (${prettyCode(kb.moveForwardKey)})` },
        { code: kb.moveBackwardKey, label: `↓ Backward (${prettyCode(kb.moveBackwardKey)})` },
      ];
      for (let i = 0; i < count; i += 1) {
        let idx: number;
        let isOpposite = false;
        if (i > 0 && i % 2 === 1) {
          const prevCode = list[i - 1].requiredCodes[0];
          if (prevCode === kb.moveLeftKey) {
            idx = 1;
            isOpposite = true;
          } else if (prevCode === kb.moveRightKey) {
            idx = 0;
            isOpposite = true;
          } else if (prevCode === kb.moveForwardKey) {
            idx = 3;
            isOpposite = true;
          } else {
            idx = 2;
            isOpposite = true;
          }
        } else {
          idx = Math.floor(rng() * dirs.length);
        }
        list.push({
          label: dirs[idx].label,
          requiredCodes: [dirs[idx].code],
          isOppositeSwitch: isOpposite,
        });
      }
    } else if (exercise.subMode === 'sustained') {
      // Sustained vigilance rhythm across 9 bound movement + action/ability keys (anti-fatigue block tracking)
      const sustainedPool = Array.from(
        new Set([
          kb.moveLeftKey,
          kb.moveRightKey,
          kb.moveForwardKey,
          kb.moveBackwardKey,
          kb.jumpKey,
          kb.primaryActionKey,
          kb.secondaryActionKey,
          kb.sprintOrWalkKey,
          'KeyR',
        ])
      );
      let prev = '';
      for (let i = 0; i < count; i += 1) {
        const choices = sustainedPool.filter((c) => c !== prev);
        const c = choices[Math.floor(rng() * choices.length)];
        prev = c;
        list.push({
          label: `Sustain Tap: ${prettyCode(c)}`,
          requiredCodes: [c],
        });
      }
    } else {
      // Multi-key combinations (avoid Ctrl+Shift+W which triggers OS/Browser window close!)
      const combos: string[][] = [
        [kb.moveForwardKey, kb.moveLeftKey],
        [kb.moveForwardKey, kb.moveRightKey],
        [kb.moveForwardKey, kb.jumpKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey, kb.moveLeftKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey, kb.moveRightKey],
        [kb.primaryActionKey, kb.moveLeftKey],
        [kb.secondaryActionKey, kb.moveRightKey],
      ];
      for (let i = 0; i < count; i += 1) {
        const combo = combos[Math.floor(rng() * combos.length)];
        list.push({
          label: combo.map(prettyCode).join(' + '),
          requiredCodes: combo,
        });
      }
    }
    return list;
  }, [exercise.subMode, config.trialCount, isPractice, kb, rng]);

  const [trialIndex, setTrialIndex] = useState(0);
  const [heldKeys, setHeldKeys] = useState<string[]>([]);
  const heldKeysRef = useRef<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<string>('Press prompted key');
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const stimStartRef = useRef<number>(performance.now());
  const keyDownTimesRef = useRef<Map<string, number>>(new Map());
  const keyTrialMapRef = useRef<Map<string, number>>(new Map());
  const residualHeldRef = useRef<Set<string>>(new Set());
  const prevReleaseTimeRef = useRef<number | null>(null);
  const resolvedTrialRef = useRef<number>(-1);
  const completedRef = useRef(false);

  const advance = (nextIdx: number) => {
    if (nextIdx >= prompts.length) {
      if (!completedRef.current) {
        completedRef.current = true;
        // Brief window so the final key's keyup captures holdDurationMs cleanly
        window.setTimeout(() => {
          onComplete(buildTrialMetrics(trialsRef.current));
        }, 140);
      }
      return;
    }
    setTrialIndex(nextIdx);
  };

  useEffect(() => {
    const now = performance.now();
    stimStartRef.current = now;
    recorder.record('stimulus_presented', {
      nowMs: now,
      stimulusId: `kb-${trialIndex}`,
      expectedAction: prompts[trialIndex]?.requiredCodes.join('+'),
    });

    const timer = window.setTimeout(() => {
      if (resolvedTrialRef.current >= trialIndex || completedRef.current) return;
      resolvedTrialRef.current = trialIndex;
      trialsRef.current.push({
        trialIndex,
        blockIndex: Math.min(2, Math.floor((trialIndex / prompts.length) * 3)),
        correct: false,
        missed: true,
      });
      setFeedback('Timed out (missed)');
      advance(trialIndex + 1);
    }, config.responseWindowMs);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || e.ctrlKey) {
        e.preventDefault();
      }
      if (e.repeat || completedRef.current) return;

      const now = performance.now();
      keyDownTimesRef.current.set(e.code, now);
      heldKeysRef.current.add(e.code);
      setHeldKeys(Array.from(heldKeysRef.current));

      const currentPrompt = prompts[trialIndex];
      if (!currentPrompt || resolvedTrialRef.current >= trialIndex) return;
      keyTrialMapRef.current.set(e.code, trialIndex);

      recorder.record('key_down', {
        nowMs: now,
        stimulusId: `kb-${trialIndex}`,
        expectedAction: currentPrompt.requiredCodes.join('+'),
        actualAction: e.code,
      });

      const activeSet = new Set(
        Array.from(heldKeysRef.current).filter((k) => !residualHeldRef.current.has(k))
      );
      const allRequiredHeld = currentPrompt.requiredCodes.every((req) => activeSet.has(req));
      const anyUnexpected = [...activeSet].some(
        (held) => !currentPrompt.requiredCodes.includes(held)
      );

      if (currentPrompt.requiredCodes.length === 1) {
        resolvedTrialRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        const transitionMs =
          exercise.subMode === 'directional' && prevReleaseTimeRef.current !== null
            ? Math.max(0, now - prevReleaseTimeRef.current)
            : undefined;
        const oppositeOverlapPenalty =
          exercise.subMode === 'directional' &&
          [...activeSet].some((k) => k !== currentPrompt.requiredCodes[0]);
        const correct =
          e.code === currentPrompt.requiredCodes[0] && !oppositeOverlapPenalty;

        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / prompts.length) * 3)),
          correct,
          falseAlarm: !correct,
          responseTimeMs: correct ? rt : undefined,
          transitionMs: correct ? transitionMs : undefined,
        });
        setFeedback(
          oppositeOverlapPenalty
            ? 'Overlap error: release previous movement key first!'
            : correct
            ? `${prettyCode(e.code)} • ${Math.round(rt)} ms`
            : `Wrong key (${prettyCode(e.code)})`
        );
        advance(trialIndex + 1);
      } else if (anyUnexpected && !currentPrompt.requiredCodes.includes(e.code)) {
        resolvedTrialRef.current = trialIndex;
        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / prompts.length) * 3)),
          correct: false,
          falseAlarm: true,
        });
        setFeedback(`Extra key: ${prettyCode(e.code)}`);
        advance(trialIndex + 1);
      } else if (allRequiredHeld) {
        resolvedTrialRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        const startTimes = currentPrompt.requiredCodes
          .map((c) => keyDownTimesRef.current.get(c) ?? now);
        const overlapSpan = Math.max(...startTimes) - Math.min(...startTimes);
        currentPrompt.requiredCodes.forEach((c) => residualHeldRef.current.add(c));
        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / prompts.length) * 3)),
          correct: true,
          responseTimeMs: rt,
          overlapMs: overlapSpan,
        });
        setFeedback(`Chord OK • ${Math.round(rt)} ms`);
        advance(trialIndex + 1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const now = performance.now();
      residualHeldRef.current.delete(e.code);
      heldKeysRef.current.delete(e.code);
      const downAt = keyDownTimesRef.current.get(e.code);
      const tIdx = keyTrialMapRef.current.get(e.code);
      if (downAt !== undefined && tIdx !== undefined && trialsRef.current[tIdx]) {
        if (trialsRef.current[tIdx].holdDurationMs === undefined) {
          trialsRef.current[tIdx].holdDurationMs = now - downAt;
        }
      }
      prevReleaseTimeRef.current = now;
      setHeldKeys(Array.from(heldKeysRef.current));
      recorder.record('key_up', {
        nowMs: now,
        stimulusId: tIdx !== undefined ? `kb-${tIdx}` : undefined,
        actualAction: e.code,
      });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, prompts]);

  const current = prompts[trialIndex];

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center rounded-xl border border-[#292F3B] bg-[#0B0D12] p-10">
      <div className="mb-6 flex w-full items-center justify-between text-xs text-[#9299A8]">
        <span>
          {exercise.subMode === 'sustained'
            ? `Block ${Math.min(3, Math.floor((trialIndex / prompts.length) * 3) + 1)} / 3`
            : exercise.name}
        </span>
        <span className="tabular-nums">
          Prompt {Math.min(trialIndex + 1, prompts.length)} / {prompts.length}
        </span>
      </div>

      {current?.isOppositeSwitch && (
        <Badge tone="purple" className="mb-3">
          OPPOSITE COUNTER-STRAFE TRANSITION
        </Badge>
      )}

      <div className="rounded-2xl border-2 border-[#4D8DFF]/40 bg-[#171B24] px-10 py-8 text-center">
        <div className="text-xs uppercase tracking-wider text-[#9299A8]">Execute Key Input</div>
        <div className="mt-2 text-3xl font-bold tracking-wide text-[#F1F3F7]">
          {current?.label ?? 'Complete'}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <span className="text-xs text-[#9299A8]">Currently held:</span>
        {heldKeys.length === 0 ? (
          <Badge tone="neutral">None</Badge>
        ) : (
          heldKeys.map((k) => (
            <Badge key={k} tone="blue">
              {prettyCode(k)}
            </Badge>
          ))
        )}
      </div>

      <div className="mt-5 text-xs text-[#7AAEFF]">{feedback}</div>
    </div>
  );
};
