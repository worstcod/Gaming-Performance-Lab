import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AssessmentConfiguration, CalculatedMetric } from '../../../types/models';
import { AssessmentEventRecorder } from '../../../core/input-engine/eventRecorder';
import { buildTrialMetrics, TrialSummaryInput } from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng, ExerciseDefinition } from '../../../core/assessment-engine/exerciseRegistry';
import { ArenaProps } from './MouseTaskArena';
import { Badge } from '../../../components/ui';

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

export const KeyboardTaskArena: React.FC<ArenaProps> = ({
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
    } else if (exercise.subMode === 'directional' || exercise.subMode === 'sustained') {
      const dirs = [
        { code: kb.moveLeftKey, label: `← Strafe Left (${prettyCode(kb.moveLeftKey)})` },
        { code: kb.moveRightKey, label: `→ Strafe Right (${prettyCode(kb.moveRightKey)})` },
        { code: kb.moveForwardKey, label: `↑ Forward (${prettyCode(kb.moveForwardKey)})` },
        { code: kb.moveBackwardKey, label: `↓ Backward (${prettyCode(kb.moveBackwardKey)})` },
      ];
      for (let i = 0; i < count; i += 1) {
        // Force frequent counter-strafe opposite transitions A<->D or W<->S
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
    } else {
      // Multi-key combinations
      const combos: string[][] = [
        [kb.moveForwardKey, kb.moveLeftKey],
        [kb.moveForwardKey, kb.moveRightKey],
        [kb.moveForwardKey, kb.jumpKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey, kb.moveLeftKey],
        [kb.sprintOrWalkKey, kb.moveForwardKey, kb.moveRightKey],
        [kb.crouchKey, kb.sprintOrWalkKey, kb.moveForwardKey],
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
  const [feedback, setFeedback] = useState<string>('Press prompted key');
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const stimStartRef = useRef<number>(performance.now());
  const keyDownTimesRef = useRef<Map<string, number>>(new Map());
  const prevReleaseTimeRef = useRef<number | null>(null);
  const resolvedTrialRef = useRef<number>(-1);
  const completedRef = useRef(false);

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

  const advance = (nextIdx: number) => {
    if (nextIdx >= prompts.length) {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete(buildTrialMetrics(trialsRef.current));
      }
      return;
    }
    setTrialIndex(nextIdx);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat || completedRef.current) return;

      const now = performance.now();
      keyDownTimesRef.current.set(e.code, now);
      setHeldKeys((prev) => (prev.includes(e.code) ? prev : [...prev, e.code]));

      const currentPrompt = prompts[trialIndex];
      if (!currentPrompt || resolvedTrialRef.current >= trialIndex) return;

      recorder.record('key_down', {
        nowMs: now,
        stimulusId: `kb-${trialIndex}`,
        expectedAction: currentPrompt.requiredCodes.join('+'),
        actualAction: e.code,
      });

      const activeSet = new Set([...heldKeys, e.code]);
      const allRequiredHeld = currentPrompt.requiredCodes.every((req) => activeSet.has(req));
      const anyUnexpected = [...activeSet].some(
        (held) => !currentPrompt.requiredCodes.includes(held)
      );

      if (currentPrompt.requiredCodes.length === 1) {
        resolvedTrialRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        const transitionMs =
          prevReleaseTimeRef.current !== null ? Math.max(0, now - prevReleaseTimeRef.current) : undefined;
        const correct = e.code === currentPrompt.requiredCodes[0];
        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / prompts.length) * 3)),
          correct,
          falseAlarm: !correct,
          responseTimeMs: correct ? rt : undefined,
          transitionMs: correct ? transitionMs : undefined,
        });
        setFeedback(correct ? `${prettyCode(e.code)} • ${Math.round(rt)} ms` : `Wrong key (${prettyCode(e.code)})`);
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
      const downAt = keyDownTimesRef.current.get(e.code);
      if (downAt !== undefined && trialsRef.current.length > 0) {
        const holdMs = now - downAt;
        const last = trialsRef.current[trialsRef.current.length - 1];
        if (last.holdDurationMs === undefined) {
          last.holdDurationMs = holdMs;
        }
      }
      prevReleaseTimeRef.current = now;
      setHeldKeys((prev) => prev.filter((k) => k !== e.code));
      recorder.record('key_up', {
        nowMs: now,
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
  }, [trialIndex, heldKeys, prompts]);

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
