import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTrialMetrics,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { Badge } from '../../../components/ui';
import { ArenaProps } from './MouseTaskArena';

const ARENA_W = 860;
const ARENA_H = 480;

interface PriorityTarget {
  id: string;
  x: number;
  y: number;
  tier: 'P1' | 'P2' | 'DECOY';
  color: string;
  shape: 'circle' | 'diamond';
}

export const CognitiveDecisionTaskArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 211 : 0)),
    [config.seed, isPractice]
  );
  const totalTrials = isPractice ? 4 : config.trialCount;
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const completedRef = useRef(false);
  const resolvedRef = useRef(-1);
  const stimStartRef = useRef(0);

  const [trialIndex, setTrialIndex] = useState(0);
  const [feedback, setFeedback] = useState('Active');

  // Vigilance / Flanker / Switching / Inhibition / Divided
  const [digit, setDigit] = useState(3);
  const [flankerText, setFlankerText] = useState('<< < <<');
  const [flankerTargetDir, setFlankerTargetDir] = useState<'left' | 'right'>('left');
  const [switchRule, setSwitchRule] = useState<'parity' | 'magnitude'>('parity');
  const [prevRule, setPrevRule] = useState<'parity' | 'magnitude' | null>(null);
  const [stopFlashed, setStopFlashed] = useState(false);

  // Divided attention dual stream
  const [divMarkerInZone, setDivMarkerInZone] = useState(true);
  const [divNumber, setDivNumber] = useState(4);
  const divLeftDoneRef = useRef(false);
  const divRightDoneRef = useRef(false);

  // Working memory grid
  const [wmPhase, setWmPhase] = useState<'show' | 'recall'>('show');
  const [wmSequence, setWmSequence] = useState<number[]>([]);
  const [wmLitCell, setWmLitCell] = useState<number | null>(null);
  const [wmInput, setWmInput] = useState<number[]>([]);

  // Pattern recognition
  const [patternPrompt, setPatternPrompt] = useState<{
    sequence: number[];
    options: number[];
    correctOption: number;
  }>({ sequence: [2, 4, 6], options: [7, 8, 9, 10], correctOption: 8 });

  // Decision priority targets
  const [priorityTargets, setPriorityTargets] = useState<PriorityTarget[]>([]);
  const [decisionRule, setDecisionRule] = useState<'P1_FIRST' | 'DIAMOND_COLOR_RULE'>('P1_FIRST');

  const finishIfDone = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete(buildTrialMetrics(trialsRef.current));
      }
      return true;
    }
    setTrialIndex(nextIdx);
    return false;
  };

  // Setup trial stimulus
  useEffect(() => {
    setStopFlashed(false);
    const now = performance.now();
    stimStartRef.current = now;

    if (exercise.subMode === 'sustained_attention') {
      const isCrit = rng() < 0.35;
      const d = isCrit ? 7 : [1, 2, 3, 4, 5, 6, 8, 9][Math.floor(rng() * 8)];
      setDigit(d);
      recorder.record('stimulus_presented', { nowMs: now, stimulusId: `cog-${trialIndex}`, expectedAction: isCrit ? 'Space' : 'withhold' });
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / totalTrials) * 3)),
          correct: !isCrit,
          missed: isCrit,
          isNoGo: !isCrit,
        });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'selective_attention') {
      const targetDir: 'left' | 'right' = rng() > 0.5 ? 'left' : 'right';
      const congruent = rng() > 0.5;
      const center = targetDir === 'left' ? '<' : '>';
      const flank = congruent ? center : targetDir === 'left' ? '>' : '<';
      setFlankerTargetDir(targetDir);
      setFlankerText(`${flank}${flank} ${center} ${flank}${flank}`);
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({ trialIndex, correct: false, missed: true });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'task_switching') {
      const nextRule: 'parity' | 'magnitude' = rng() > 0.45 ? 'parity' : 'magnitude';
      const d = [1, 2, 3, 4, 6, 7, 8, 9][Math.floor(rng() * 8)];
      setDigit(d);
      setPrevRule(switchRule);
      setSwitchRule(nextRule);
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({ trialIndex, correct: false, missed: true, isSwitchTrial: prevRule !== null && prevRule !== nextRule });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'inhibition') {
      const dir: 'left' | 'right' = rng() > 0.5 ? 'left' : 'right';
      const isStop = trialIndex % 4 === 2;
      setFlankerTargetDir(dir);
      setFlankerText(dir === 'left' ? '←' : '→');
      let stopTimer = 0;
      if (isStop) {
        stopTimer = window.setTimeout(() => setStopFlashed(true), 220);
      }
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({
          trialIndex,
          correct: isStop,
          missed: !isStop,
          isNoGo: isStop,
        });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => {
        window.clearTimeout(stopTimer);
        window.clearTimeout(t);
      };
    }

    if (exercise.subMode === 'divided_attention') {
      divLeftDoneRef.current = false;
      divRightDoneRef.current = false;
      const inZone = rng() > 0.4;
      const num = Math.floor(rng() * 9) + 1;
      setDivMarkerInZone(inZone);
      setDivNumber(num);
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        const ok = !inZone && num % 2 === 1;
        trialsRef.current.push({ trialIndex, correct: ok, missed: !ok });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'working_memory') {
      const span = Math.min(7, 3 + Math.floor(trialIndex / 2));
      const seq: number[] = [];
      for (let i = 0; i < span; i += 1) {
        seq.push(Math.floor(rng() * 9));
      }
      setWmSequence(seq);
      setWmInput([]);
      setWmPhase('show');
      const timers: number[] = [];
      seq.forEach((cell, idx) => {
        timers.push(window.setTimeout(() => setWmLitCell(cell), idx * 580 + 200));
        timers.push(window.setTimeout(() => setWmLitCell(null), idx * 580 + 500));
      });
      timers.push(
        window.setTimeout(() => {
          setWmPhase('recall');
          stimStartRef.current = performance.now();
        }, seq.length * 580 + 300)
      );
      return () => timers.forEach((id) => window.clearTimeout(id));
    }

    if (exercise.subMode === 'pattern_recognition') {
      const step = Math.floor(rng() * 4) + 2;
      const start = Math.floor(rng() * 5) + 1;
      const seq = [start, start + step, start + step * 2];
      const ans = start + step * 3;
      const opts = [ans - 2, ans, ans + 1, ans + step].sort(() => rng() - 0.5);
      setPatternPrompt({ sequence: seq, options: opts, correctOption: ans });
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({ trialIndex, correct: false, missed: true });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.engineKind === 'decision_priority') {
      const ruleFlip = exercise.subMode === 'priority' && trialIndex >= Math.floor(totalTrials / 2);
      setDecisionRule(ruleFlip ? 'DIAMOND_COLOR_RULE' : 'P1_FIRST');
      const items: PriorityTarget[] = [
        {
          id: 'p1',
          x: 110 + rng() * (ARENA_W - 220),
          y: 110 + rng() * (ARENA_H - 180),
          tier: 'P1',
          color: ruleFlip ? '#8B7CFF' : '#E7AC50',
          shape: ruleFlip ? 'diamond' : 'circle',
        },
        {
          id: 'p2',
          x: 110 + rng() * (ARENA_W - 220),
          y: 110 + rng() * (ARENA_H - 180),
          tier: 'P2',
          color: '#4D8DFF',
          shape: 'circle',
        },
        {
          id: 'decoy',
          x: 110 + rng() * (ARENA_W - 220),
          y: 110 + rng() * (ARENA_H - 180),
          tier: 'DECOY',
          color: '#F16B72',
          shape: 'circle',
        },
      ];
      setPriorityTargets(items);
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({ trialIndex, correct: false, missed: true });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.subMode, exercise.engineKind]);

  // Keyboard listener for cognitive trials
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat || completedRef.current || resolvedRef.current >= trialIndex) return;
      const now = performance.now();
      const rt = now - stimStartRef.current;

      if (exercise.subMode === 'sustained_attention' && e.code === 'Space') {
        resolvedRef.current = trialIndex;
        const ok = digit === 7;
        trialsRef.current.push({
          trialIndex,
          blockIndex: Math.min(2, Math.floor((trialIndex / totalTrials) * 3)),
          correct: ok,
          falseAlarm: !ok,
          isNoGo: digit !== 7,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(ok ? `Hit • ${Math.round(rt)} ms` : 'False alarm (not 7)');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.subMode === 'selective_attention' && (e.code === 'KeyA' || e.code === 'KeyD')) {
        resolvedRef.current = trialIndex;
        const ok = (e.code === 'KeyA' && flankerTargetDir === 'left') || (e.code === 'KeyD' && flankerTargetDir === 'right');
        trialsRef.current.push({ trialIndex, correct: ok, falseAlarm: !ok, responseTimeMs: ok ? rt : undefined });
        setFeedback(ok ? `OK • ${Math.round(rt)} ms` : 'Flanker interference error');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.subMode === 'task_switching' && (e.code === 'KeyA' || e.code === 'KeyD')) {
        resolvedRef.current = trialIndex;
        const isSwitch = prevRule !== null && prevRule !== switchRule;
        const ok =
          switchRule === 'parity'
            ? (e.code === 'KeyA' && digit % 2 === 1) || (e.code === 'KeyD' && digit % 2 === 0)
            : (e.code === 'KeyA' && digit < 5) || (e.code === 'KeyD' && digit > 5);
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: !ok,
          isSwitchTrial: isSwitch,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(ok ? `${isSwitch ? 'Switch' : 'Repeat'} • ${Math.round(rt)} ms` : 'Rule misapplication');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.subMode === 'inhibition' && (e.code === 'KeyA' || e.code === 'KeyD')) {
        resolvedRef.current = trialIndex;
        const isStop = trialIndex % 4 === 2;
        const ok =
          !isStop &&
          ((e.code === 'KeyA' && flankerTargetDir === 'left') ||
            (e.code === 'KeyD' && flankerTargetDir === 'right'));
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: isStop || !ok,
          isNoGo: isStop,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(isStop ? 'Failed stop inhibition!' : ok ? `${Math.round(rt)} ms` : 'Wrong side');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.subMode === 'divided_attention') {
        if (e.code === 'KeyA') divLeftDoneRef.current = true;
        if (e.code === 'KeyL') divRightDoneRef.current = true;
        const needLeft = divMarkerInZone;
        const needRight = divNumber % 2 === 0;
        const doneLeft = !needLeft || divLeftDoneRef.current;
        const doneRight = !needRight || divRightDoneRef.current;
        if ((e.code === 'KeyA' && !needLeft) || (e.code === 'KeyL' && !needRight)) {
          resolvedRef.current = trialIndex;
          trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true });
          setFeedback('False alarm in dual stream');
          finishIfDone(trialIndex + 1);
        } else if (doneLeft && doneRight) {
          resolvedRef.current = trialIndex;
          trialsRef.current.push({ trialIndex, correct: true, responseTimeMs: rt });
          setFeedback(`Dual stream OK • ${Math.round(rt)} ms`);
          finishIfDone(trialIndex + 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.subMode, digit, flankerTargetDir, switchRule, prevRule, divMarkerInZone, divNumber]);

  const handleWmCellClick = (cellIdx: number) => {
    if (wmPhase !== 'recall' || resolvedRef.current >= trialIndex) return;
    const next = [...wmInput, cellIdx];
    setWmInput(next);
    const stepPos = next.length - 1;
    if (next[stepPos] !== wmSequence[stepPos]) {
      resolvedRef.current = trialIndex;
      trialsRef.current.push({
        trialIndex,
        correct: false,
        spanAchieved: stepPos,
      });
      setFeedback(`Sequence mismatch at item ${stepPos + 1}`);
      finishIfDone(trialIndex + 1);
      return;
    }
    if (next.length === wmSequence.length) {
      resolvedRef.current = trialIndex;
      const rt = performance.now() - stimStartRef.current;
      trialsRef.current.push({
        trialIndex,
        correct: true,
        spanAchieved: wmSequence.length,
        responseTimeMs: rt,
      });
      setFeedback(`Recalled ${wmSequence.length} items!`);
      finishIfDone(trialIndex + 1);
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="mb-3 flex w-full max-w-[860px] items-center justify-between text-xs text-[#9299A8]">
        <span>{exercise.name}</span>
        <span className="tabular-nums">
          Trial {Math.min(trialIndex + 1, totalTrials)} / {totalTrials}
        </span>
        <span className="text-[#7AAEFF]">{feedback}</span>
      </div>

      <div
        style={{ width: ARENA_W, height: ARENA_H }}
        className={`relative flex flex-col items-center justify-center overflow-hidden rounded-xl border-4 bg-[#0B0D12] p-6 ${
          stopFlashed
            ? 'border-[#F16B72]'
            : exercise.subMode === 'task_switching'
            ? switchRule === 'parity'
              ? 'border-[#4D8DFF]'
              : 'border-[#8B7CFF]'
            : 'border-[#292F3B]'
        }`}
      >
        {(exercise.subMode === 'sustained_attention' || exercise.subMode === 'task_switching') && (
          <div className="text-center">
            {exercise.subMode === 'task_switching' && (
              <Badge tone={switchRule === 'parity' ? 'blue' : 'purple'} className="mb-4">
                {switchRule === 'parity'
                  ? 'BLUE RULE: A = ODD | D = EVEN'
                  : 'PURPLE RULE: A = < 5 | D = > 5'}
              </Badge>
            )}
            <div className="text-7xl font-bold tabular-nums text-[#F1F3F7]">{digit}</div>
            <p className="mt-4 text-xs text-[#9299A8]">
              {exercise.subMode === 'sustained_attention'
                ? 'Press SPACE only when "7" appears.'
                : 'Respond according to the active border rule.'}
            </p>
          </div>
        )}

        {(exercise.subMode === 'selective_attention' || exercise.subMode === 'inhibition') && (
          <div className="text-center">
            <div className="text-5xl font-bold tracking-widest text-[#F1F3F7]">{flankerText}</div>
            <p className="mt-5 text-xs text-[#9299A8]">
              Press <strong>A</strong> (Left) or <strong>D</strong> (Right) for the CENTER arrow.
              {exercise.subMode === 'inhibition' && ' STOP immediately if border turns RED!'}
            </p>
          </div>
        )}

        {exercise.subMode === 'divided_attention' && (
          <div className="grid w-full max-w-2xl grid-cols-2 gap-6">
            <div className="flex flex-col items-center rounded-xl border border-[#292F3B] bg-[#11141B] p-6">
              <div className="text-xs text-[#9299A8]">Spatial Stream (Press A if inside zone)</div>
              <div className="mt-4 flex h-24 w-48 items-center justify-center rounded-lg border border-[#4D8DFF]/40 bg-[#4D8DFF]/10">
                <div
                  className={`h-6 w-6 rounded-full bg-[#35C98B] ${
                    divMarkerInZone ? '' : 'translate-x-28'
                  }`}
                />
              </div>
            </div>
            <div className="flex flex-col items-center rounded-xl border border-[#292F3B] bg-[#11141B] p-6">
              <div className="text-xs text-[#9299A8]">Symbolic Stream (Press L if EVEN)</div>
              <div className="mt-4 text-5xl font-bold tabular-nums text-[#F1F3F7]">{divNumber}</div>
            </div>
          </div>
        )}

        {exercise.subMode === 'working_memory' && (
          <div className="text-center">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#7AAEFF]">
              {wmPhase === 'show'
                ? `Observe sequence (${wmSequence.length} items)...`
                : `RECALL: Click ${wmSequence.length} cells in exact order (${wmInput.length}/${wmSequence.length})`}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 9 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleWmCellClick(i)}
                  className={`h-20 w-20 rounded-xl border-2 transition-colors ${
                    wmLitCell === i
                      ? 'border-[#35C98B] bg-[#35C98B]/40'
                      : 'border-[#292F3B] bg-[#171B24] hover:border-[#4D8DFF]'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {exercise.subMode === 'pattern_recognition' && (
          <div className="text-center">
            <div className="text-xs text-[#9299A8]">Select the value completing the progression:</div>
            <div className="mt-4 flex items-center justify-center gap-4 text-3xl font-bold tabular-nums text-[#F1F3F7]">
              {patternPrompt.sequence.map((n, idx) => (
                <span key={idx} className="rounded-lg border border-[#292F3B] bg-[#171B24] px-5 py-3">
                  {n}
                </span>
              ))}
              <span className="rounded-lg border border-dashed border-[#4D8DFF] px-5 py-3 text-[#4D8DFF]">
                ?
              </span>
            </div>
            <div className="mt-6 flex justify-center gap-3">
              {patternPrompt.options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    if (resolvedRef.current >= trialIndex) return;
                    resolvedRef.current = trialIndex;
                    const rt = performance.now() - stimStartRef.current;
                    const ok = opt === patternPrompt.correctOption;
                    trialsRef.current.push({ trialIndex, correct: ok, falseAlarm: !ok, responseTimeMs: ok ? rt : undefined });
                    setFeedback(ok ? `Correct • ${Math.round(rt)} ms` : 'Incorrect pattern completion');
                    finishIfDone(trialIndex + 1);
                  }}
                  className="rounded-xl border border-[#292F3B] bg-[#1D2330] px-6 py-3 text-lg font-semibold tabular-nums text-[#F1F3F7] hover:border-[#4D8DFF]"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {exercise.engineKind === 'decision_priority' && (
          <>
            <div className="absolute left-4 top-3 flex items-center gap-2">
              <Badge tone={decisionRule === 'P1_FIRST' ? 'amber' : 'purple'}>
                {decisionRule === 'P1_FIRST'
                  ? 'RULE: Click P1 HIGHEST THREAT (Amber Circle) — Ignore Red Decoys'
                  : 'RULE SHIFT: Click PURPLE DIAMOND P1 Threat!'}
              </Badge>
            </div>
            {priorityTargets.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => {
                  if (resolvedRef.current >= trialIndex) return;
                  resolvedRef.current = trialIndex;
                  const rt = performance.now() - stimStartRef.current;
                  const ok = pt.tier === 'P1';
                  trialsRef.current.push({
                    trialIndex,
                    correct: ok,
                    falseAlarm: !ok,
                    responseTimeMs: ok ? rt : undefined,
                  });
                  setFeedback(ok ? `P1 neutralized • ${Math.round(rt)} ms` : `Wrong priority (${pt.tier})`);
                  finishIfDone(trialIndex + 1);
                }}
                style={{
                  left: pt.x - 24,
                  top: pt.y - 24,
                  width: 48,
                  height: 48,
                  backgroundColor: `${pt.color}33`,
                  borderColor: pt.color,
                  borderRadius: pt.shape === 'circle' ? '9999px' : '6px',
                  transform: pt.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                }}
                className="absolute flex items-center justify-center border-2 text-xs font-bold text-[#F1F3F7]"
              >
                <span className={pt.shape === 'diamond' ? '-rotate-45' : ''}>{pt.tier}</span>
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
