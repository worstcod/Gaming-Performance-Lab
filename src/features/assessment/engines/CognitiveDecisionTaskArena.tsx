import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTrialMetrics,
  makeMetric,
  median,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { pickNonOverlappingPoint2D } from '../../../core/utils/spatialPlacement';
import { Badge } from '../../../components/ui';
import { playTactileSound } from '../components/AimVisuals';
import { ArenaProps } from './MouseTaskArena';

const ARENA_W = 860;
const ARENA_H = 480;

interface PriorityTarget {
  id: string;
  x: number;
  y: number;
  tier: 'P1' | 'P2' | 'DECOY';
  color: string;
  shape: 'circle' | 'diamond' | 'triangle';
  hideLabel?: boolean;
}

export const CognitiveDecisionTaskArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  playerSettings,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 211 : 0)),
    [config.seed, isPractice]
  );
  const audioOn = playerSettings?.audioEnabled ?? true;
  const kb = useMemo(
    () =>
      config.keyBindings ?? {
        moveLeftKey: 'KeyA',
        moveRightKey: 'KeyD',
        jumpKey: 'Space',
      },
    [config.keyBindings]
  );
  const leftKeyLabel = kb.moveLeftKey.replace('Key', '');
  const rightKeyLabel = kb.moveRightKey.replace('Key', '');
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
  const flankerCongruentRef = useRef(true);
  const flankerRtsRef = useRef<{ congruent: number[]; incongruent: number[] }>({
    congruent: [],
    incongruent: [],
  });
  const ssdMsRef = useRef(220);
  const isStopTrialRef = useRef(false);
  const ssdSamplesRef = useRef<number[]>([]);
  const goRtsRef = useRef<number[]>([]);
  const [switchRule, setSwitchRule] = useState<'parity' | 'magnitude'>('parity');
  const switchRuleRef = useRef<'parity' | 'magnitude'>('parity');
  const [prevRule, setPrevRule] = useState<'parity' | 'magnitude' | null>(null);
  const prevRuleRef = useRef<'parity' | 'magnitude' | null>(null);
  const [stopFlashed, setStopFlashed] = useState(false);

  // Divided attention dual stream (Phase 1 single-stream vs Phase 2 simultaneous dual-stream)
  const [divMarkerInZone, setDivMarkerInZone] = useState(true);
  const [divNumber, setDivNumber] = useState(4);
  const [divLeftAck, setDivLeftAck] = useState(false);
  const [divRightAck, setDivRightAck] = useState(false);
  const divLeftDoneRef = useRef(false);
  const divRightDoneRef = useRef(false);
  const divPhaseStatsRef = useRef<{ singleTotal: number; singleOk: number; dualTotal: number; dualOk: number }>({
    singleTotal: 0,
    singleOk: 0,
    dualTotal: 0,
    dualOk: 0,
  });

  // Working memory grid
  const [wmPhase, setWmPhase] = useState<'show' | 'recall'>('show');
  const [wmSequence, setWmSequence] = useState<number[]>([]);
  const [wmLitCell, setWmLitCell] = useState<number | null>(null);
  const [wmInput, setWmInput] = useState<number[]>([]);

  // Visual 3x3 vector progression pattern matrix (prevents trivial unused-cell elimination)
  const [patternPrompt, setPatternPrompt] = useState<{
    sequence: number[];
    options: number[][];
    correctOption: number;
  }>({ sequence: [0, 1, 2], options: [[3], [4], [5], [6]], correctOption: 0 });

  // Decision priority / conflicting cues targets
  const [priorityTargets, setPriorityTargets] = useState<PriorityTarget[]>([]);
  const [decisionRule, setDecisionRule] = useState<
    'P1_FIRST' | 'PRIORITY_INVERT_CYAN' | 'CONFLICT_COLOR_GREEN' | 'CONFLICT_SHAPE_DIAMOND'
  >('P1_FIRST');

  const finishIfDone = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        const metrics = buildTrialMetrics(trialsRef.current);
        if (
          exercise.subMode === 'selective_attention' &&
          flankerRtsRef.current.congruent.length > 0 &&
          flankerRtsRef.current.incongruent.length > 0
        ) {
          const cost =
            median(flankerRtsRef.current.incongruent) -
            median(flankerRtsRef.current.congruent);
          metrics.push(
            makeMetric(
              'flanker_cost_ms',
              'Flanker Interference Cost',
              cost,
              'ms',
              flankerRtsRef.current.congruent.length + flankerRtsRef.current.incongruent.length
            )
          );
        }
        if (
          exercise.subMode === 'divided_attention' &&
          divPhaseStatsRef.current.singleTotal > 0 &&
          divPhaseStatsRef.current.dualTotal > 0
        ) {
          const singleAcc =
            (divPhaseStatsRef.current.singleOk / divPhaseStatsRef.current.singleTotal) * 100;
          const dualAcc =
            (divPhaseStatsRef.current.dualOk / divPhaseStatsRef.current.dualTotal) * 100;
          const divCost = singleAcc > 0 ? ((singleAcc - dualAcc) / singleAcc) * 100 : 0;
          metrics.push(
            makeMetric(
              'dual_task_accuracy_cost_pct',
              'Divided Stream Accuracy Cost',
              divCost,
              '%',
              totalTrials
            )
          );
        }
        if (
          exercise.subMode === 'inhibition' &&
          ssdSamplesRef.current.length > 0 &&
          goRtsRef.current.length > 0
        ) {
          const meanSsd =
            ssdSamplesRef.current.reduce((a, b) => a + b, 0) / ssdSamplesRef.current.length;
          const ssrt = Math.max(80, median(goRtsRef.current) - meanSsd);
          metrics.push(
            makeMetric('ssrt_ms', 'Stop-Signal Reaction Time (SSRT)', ssrt, 'ms', ssdSamplesRef.current.length)
          );
        }
        onComplete(metrics);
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
      flankerCongruentRef.current = congruent;
      const center = targetDir === 'left' ? '<' : '>';
      const flank = congruent ? center : targetDir === 'left' ? '>' : '<';
      setFlankerTargetDir(targetDir);
      setFlankerText(`${flank}${flank} ${center} ${flank}${flank}`);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: targetDir,
        payload: { congruent },
      });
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
      const previous = trialIndex === 0 ? null : switchRuleRef.current;
      prevRuleRef.current = previous;
      switchRuleRef.current = nextRule;
      setPrevRule(previous);
      setSwitchRule(nextRule);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: nextRule,
      });
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({
          trialIndex,
          correct: false,
          missed: true,
          isSwitchTrial: previous === null ? undefined : previous !== nextRule,
        });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'inhibition') {
      const dir: 'left' | 'right' = rng() > 0.5 ? 'left' : 'right';
      const isStop = trialIndex > 0 && rng() < 0.28;
      isStopTrialRef.current = isStop;
      setFlankerTargetDir(dir);
      setFlankerText(dir === 'left' ? '←' : '→');
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: isStop ? 'stop' : dir,
        payload: { ssdMs: ssdMsRef.current },
      });
      let stopTimer = 0;
      if (isStop) {
        ssdSamplesRef.current.push(ssdMsRef.current);
        stopTimer = window.setTimeout(() => setStopFlashed(true), ssdMsRef.current);
      }
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        if (isStop) {
          ssdMsRef.current = Math.min(420, ssdMsRef.current + 40);
        }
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
      const isSingleBaseline = trialIndex < Math.min(4, Math.floor(totalTrials / 3));
      divLeftDoneRef.current = false;
      divRightDoneRef.current = isSingleBaseline;
      setDivLeftAck(false);
      setDivRightAck(false);
      const inZone = rng() > 0.4;
      const num = isSingleBaseline ? 3 : Math.floor(rng() * 9) + 1; // odd when single-baseline
      setDivMarkerInZone(inZone);
      setDivNumber(num);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: isSingleBaseline ? 'single_stream' : 'dual_stream',
      });
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        const ok = isSingleBaseline ? !inZone : !inZone && num % 2 === 1;
        if (isSingleBaseline) {
          divPhaseStatsRef.current.singleTotal += 1;
          if (ok) divPhaseStatsRef.current.singleOk += 1;
        } else {
          divPhaseStatsRef.current.dualTotal += 1;
          if (ok) divPhaseStatsRef.current.dualOk += 1;
        }
        trialsRef.current.push({ trialIndex, correct: ok, missed: !ok });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.subMode === 'working_memory') {
      const span = Math.min(7, 3 + Math.floor((trialIndex * 5) / Math.max(1, totalTrials)));
      const seq: number[] = [];
      let prevCell = -1;
      for (let i = 0; i < span; i += 1) {
        const candidates = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c !== prevCell);
        const pick = candidates[Math.floor(rng() * candidates.length)];
        seq.push(pick);
        prevCell = pick;
      }
      setWmSequence(seq);
      setWmInput([]);
      setWmPhase('show');
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: `span_${span}`,
      });
      const timers: number[] = [];
      seq.forEach((cell, idx) => {
        timers.push(window.setTimeout(() => setWmLitCell(cell), idx * 580 + 200));
        timers.push(window.setTimeout(() => setWmLitCell(null), idx * 580 + 500));
      });
      const recallStartDelay = seq.length * 580 + 300;
      timers.push(
        window.setTimeout(() => {
          setWmPhase('recall');
          stimStartRef.current = performance.now();
        }, recallStartDelay)
      );
      timers.push(
        window.setTimeout(() => {
          if (resolvedRef.current >= trialIndex || completedRef.current) return;
          resolvedRef.current = trialIndex;
          trialsRef.current.push({
            trialIndex,
            correct: false,
            missed: true,
            spanAchieved: 0,
          });
          setFeedback('Recall window timed out');
          finishIfDone(trialIndex + 1);
        }, recallStartDelay + (config.responseWindowMs || 8000))
      );
      return () => timers.forEach((id) => window.clearTimeout(id));
    }

    if (exercise.subMode === 'pattern_recognition') {
      // 3x3 Tactical Matrix spatial vector step (row/col translation + modulo wrap) with 4 candidate answers
      const vectors: [number, number][] = [
        [0, 1],
        [1, 0],
        [1, 1],
        [1, -1],
        [-1, 1],
        [0, -1],
      ];
      const [dr, dc] = vectors[Math.floor(rng() * vectors.length)];
      const r0 = Math.floor(rng() * 3);
      const c0 = Math.floor(rng() * 3);
      const stepCell = (k: number) => (((r0 + dr * k) % 3) + 3) % 3 * 3 + (((c0 + dc * k) % 3) + 3) % 3;
      const seq = [stepCell(0), stepCell(1), stepCell(2)];
      const ans = stepCell(3);

      const candidateSet = new Set<number>([ans]);
      const fallbackPool = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((cell) => cell !== ans);
      while (candidateSet.size < 4 && fallbackPool.length > 0) {
        const pickIdx = Math.floor(rng() * fallbackPool.length);
        candidateSet.add(fallbackPool.splice(pickIdx, 1)[0]);
      }
      const shuffledCells = Array.from(candidateSet);
      for (let i = shuffledCells.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [shuffledCells[i], shuffledCells[j]] = [shuffledCells[j], shuffledCells[i]];
      }
      const correctIdx = shuffledCells.indexOf(ans);

      setPatternPrompt({
        sequence: seq,
        options: shuffledCells.map((c) => [c]),
        correctOption: correctIdx,
      });
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: `cell_${ans}`,
      });
      const t = window.setTimeout(() => {
        if (resolvedRef.current >= trialIndex || completedRef.current) return;
        resolvedRef.current = trialIndex;
        trialsRef.current.push({ trialIndex, correct: false, missed: true });
        finishIfDone(trialIndex + 1);
      }, config.responseWindowMs);
      return () => window.clearTimeout(t);
    }

    if (exercise.engineKind === 'decision_priority') {
      const placeNonOverlap = (existing: PriorityTarget[]) =>
        pickNonOverlappingPoint2D({
          existing,
          minDistancePx: 128,
          minX: 110,
          maxX: ARENA_W - 110,
          minY: 115,
          maxY: ARENA_H - 90,
          rng,
        });

      const items: PriorityTarget[] = [];
      if (exercise.subMode === 'conflicting') {
        const useColorRule = rng() < 0.5;
        setDecisionRule(useColorRule ? 'CONFLICT_COLOR_GREEN' : 'CONFLICT_SHAPE_DIAMOND');
        const defs: {
          id: string;
          tier: PriorityTarget['tier'];
          color: string;
          shape: PriorityTarget['shape'];
        }[] = useColorRule
          ? [
              { id: 'p1', tier: 'P1', color: '#35C98B', shape: 'triangle' }, // Correct Green even though triangle
              { id: 'p2', tier: 'DECOY', color: '#F16B72', shape: 'diamond' }, // Red diamond conflict
              { id: 'decoy', tier: 'DECOY', color: '#4D8DFF', shape: 'circle' },
            ]
          : [
              { id: 'p1', tier: 'P1', color: '#F16B72', shape: 'diamond' }, // Correct Diamond even though coral red!
              { id: 'p2', tier: 'DECOY', color: '#35C98B', shape: 'circle' }, // Green circle conflict
              { id: 'decoy', tier: 'DECOY', color: '#E7AC50', shape: 'triangle' },
            ];
        for (const d of defs) {
          const pos = placeNonOverlap(items);
          items.push({ ...d, x: pos.x, y: pos.y, hideLabel: true });
        }
      } else {
        const ruleFlip = trialIndex >= Math.floor(totalTrials / 2);
        setDecisionRule(ruleFlip ? 'PRIORITY_INVERT_CYAN' : 'P1_FIRST');
        const defs: {
          id: string;
          tier: PriorityTarget['tier'];
          color: string;
          shape: PriorityTarget['shape'];
        }[] = ruleFlip
          ? [
              { id: 'p2_top', tier: 'P1', color: '#4D8DFF', shape: 'circle' }, // Cyan P2 promoted to highest priority
              { id: 'p1_demoted', tier: 'DECOY', color: '#E7AC50', shape: 'circle' }, // Amber P1 demoted to decoy!
              { id: 'decoy', tier: 'DECOY', color: '#F16B72', shape: 'circle' },
              { id: 'decoy2', tier: 'DECOY', color: '#8B7CFF', shape: 'diamond' },
            ]
          : [
              { id: 'p1', tier: 'P1', color: '#E7AC50', shape: 'circle' },
              { id: 'p2', tier: 'P2', color: '#4D8DFF', shape: 'circle' },
              { id: 'decoy', tier: 'DECOY', color: '#F16B72', shape: 'circle' },
              { id: 'decoy2', tier: 'DECOY', color: '#F16B72', shape: 'diamond' },
            ];
        for (const d of defs) {
          const pos = placeNonOverlap(items);
          items.push({ ...d, x: pos.x, y: pos.y, hideLabel: ruleFlip && d.id === 'decoy2' });
        }
      }
      setPriorityTargets(items);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `cog-${trialIndex}`,
        expectedAction: 'click_priority',
      });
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

      if (exercise.subMode === 'sustained_attention' && e.code === kb.jumpKey) {
        resolvedRef.current = trialIndex;
        recorder.record('key_down', { nowMs: now, stimulusId: `cog-${trialIndex}`, actualAction: e.code });
        const ok = digit === 7;
        playTactileSound(ok ? 'hit' : 'miss', audioOn);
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

      if (exercise.subMode === 'selective_attention' && (e.code === kb.moveLeftKey || e.code === kb.moveRightKey)) {
        resolvedRef.current = trialIndex;
        recorder.record('key_down', { nowMs: now, stimulusId: `cog-${trialIndex}`, actualAction: e.code });
        const ok = (e.code === kb.moveLeftKey && flankerTargetDir === 'left') || (e.code === kb.moveRightKey && flankerTargetDir === 'right');
        playTactileSound(ok ? 'hit' : 'miss', audioOn);
        if (ok && rt >= 100) {
          if (flankerCongruentRef.current) {
            flankerRtsRef.current.congruent.push(rt);
          } else {
            flankerRtsRef.current.incongruent.push(rt);
          }
        }
        trialsRef.current.push({ trialIndex, correct: ok, falseAlarm: !ok, responseTimeMs: ok ? rt : undefined });
        setFeedback(ok ? `OK • ${Math.round(rt)} ms` : 'Flanker interference error');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.subMode === 'task_switching' && (e.code === kb.moveLeftKey || e.code === kb.moveRightKey)) {
        resolvedRef.current = trialIndex;
        recorder.record('key_down', { nowMs: now, stimulusId: `cog-${trialIndex}`, actualAction: e.code });
        const curRule = switchRuleRef.current;
        const pRule = prevRuleRef.current;
        const isSwitch = pRule === null ? undefined : pRule !== curRule;
        const ok =
          curRule === 'parity'
            ? (e.code === kb.moveLeftKey && digit % 2 === 1) || (e.code === kb.moveRightKey && digit % 2 === 0)
            : (e.code === kb.moveLeftKey && digit < 5) || (e.code === kb.moveRightKey && digit > 5);
        playTactileSound(ok ? 'hit' : 'miss', audioOn);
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

      if (exercise.subMode === 'inhibition' && (e.code === kb.moveLeftKey || e.code === kb.moveRightKey)) {
        resolvedRef.current = trialIndex;
        recorder.record('key_down', { nowMs: now, stimulusId: `cog-${trialIndex}`, actualAction: e.code });
        const isStop = isStopTrialRef.current;
        if (isStop) {
          ssdMsRef.current = Math.max(100, ssdMsRef.current - 40);
        }
        const ok =
          !isStop &&
          ((e.code === kb.moveLeftKey && flankerTargetDir === 'left') ||
            (e.code === kb.moveRightKey && flankerTargetDir === 'right'));
        playTactileSound(ok ? 'hit' : 'miss', audioOn);
        if (ok && rt >= 100) {
          goRtsRef.current.push(rt);
        }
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
        const isSingleBaseline = trialIndex < Math.min(4, Math.floor(totalTrials / 3));
        if (e.code === kb.moveLeftKey || e.code === 'KeyL') {
          recorder.record('key_down', { nowMs: now, stimulusId: `cog-${trialIndex}`, actualAction: e.code });
        }
        if (e.code === kb.moveLeftKey) {
          divLeftDoneRef.current = true;
          setDivLeftAck(true);
        }
        if (e.code === 'KeyL' && !isSingleBaseline) {
          divRightDoneRef.current = true;
          setDivRightAck(true);
        }
        const needLeft = divMarkerInZone;
        const needRight = !isSingleBaseline && divNumber % 2 === 0;
        const doneLeft = !needLeft || divLeftDoneRef.current;
        const doneRight = !needRight || divRightDoneRef.current;
        if ((e.code === kb.moveLeftKey && !needLeft) || (e.code === 'KeyL' && !needRight)) {
          resolvedRef.current = trialIndex;
          playTactileSound('miss', audioOn);
          if (isSingleBaseline) divPhaseStatsRef.current.singleTotal += 1;
          else divPhaseStatsRef.current.dualTotal += 1;
          trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true });
          setFeedback('False alarm in divided stream');
          finishIfDone(trialIndex + 1);
        } else if (doneLeft && doneRight) {
          resolvedRef.current = trialIndex;
          playTactileSound('hit', audioOn);
          if (isSingleBaseline) {
            divPhaseStatsRef.current.singleTotal += 1;
            divPhaseStatsRef.current.singleOk += 1;
          } else {
            divPhaseStatsRef.current.dualTotal += 1;
            divPhaseStatsRef.current.dualOk += 1;
          }
          trialsRef.current.push({ trialIndex, correct: true, responseTimeMs: rt });
          setFeedback(`${isSingleBaseline ? 'Single OK' : 'Dual stream OK'} • ${Math.round(rt)} ms`);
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
    const now = performance.now();
    const next = [...wmInput, cellIdx];
    setWmInput(next);
    const stepPos = next.length - 1;
    recorder.record('pointer_down', {
      nowMs: now,
      stimulusId: `cog-${trialIndex}`,
      actualAction: `cell_${cellIdx}`,
    });
    if (next[stepPos] !== wmSequence[stepPos]) {
      resolvedRef.current = trialIndex;
      playTactileSound('miss', audioOn);
      trialsRef.current.push({
        trialIndex,
        correct: false,
        falseAlarm: true,
        spanAchieved: stepPos,
      });
      setFeedback(`Sequence mismatch at item ${stepPos + 1}`);
      finishIfDone(trialIndex + 1);
      return;
    }
    playTactileSound('tick', audioOn);
    if (next.length === wmSequence.length) {
      resolvedRef.current = trialIndex;
      playTactileSound('bullseye', audioOn);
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
          <div key={trialIndex} className="text-center animate-[pulse_0.16s_ease-out_1]">
            {exercise.subMode === 'task_switching' && (
              <Badge tone={switchRule === 'parity' ? 'blue' : 'purple'} className="mb-4">
                {switchRule === 'parity'
                  ? `BLUE RULE: ${leftKeyLabel} = ODD | ${rightKeyLabel} = EVEN`
                  : `PURPLE RULE: ${leftKeyLabel} = < 5 | ${rightKeyLabel} = > 5`}
              </Badge>
            )}
            <div className="text-7xl font-bold tabular-nums text-[#F1F3F7]">{digit}</div>
            <p className="mt-4 text-xs text-[#9299A8]">
              {exercise.subMode === 'sustained_attention'
                ? `Press ${kb.jumpKey.replace('Key', '')} only when "7" appears.`
                : 'Respond according to the active border rule.'}
            </p>
          </div>
        )}

        {(exercise.subMode === 'selective_attention' || exercise.subMode === 'inhibition') && (
          <div key={trialIndex} className="text-center animate-[pulse_0.16s_ease-out_1]">
            <div className="text-5xl font-bold tracking-widest text-[#F1F3F7]">{flankerText}</div>
            <p className="mt-5 text-xs text-[#9299A8]">
              Press <strong>{leftKeyLabel}</strong> (Left) or <strong>{rightKeyLabel}</strong> (Right) for the CENTER arrow.
              {exercise.subMode === 'inhibition' && ' STOP immediately if border turns RED!'}
            </p>
          </div>
        )}

        {exercise.subMode === 'divided_attention' && (
          <div className="w-full max-w-2xl space-y-3">
            <div className="grid grid-cols-2 gap-6">
              <div className="flex flex-col items-center rounded-xl border border-[#292F3B] bg-[#11141B] p-6">
                <div className="flex items-center gap-2 text-xs text-[#9299A8]">
                  <span>Spatial Stream (Press {leftKeyLabel} if inside box)</span>
                  {divLeftAck && <span className="font-bold text-[#35C98B]">✓</span>}
                </div>
                <div className="relative mt-4 flex h-24 w-60 items-center justify-center rounded-lg border border-[#292F3B] bg-[#0B0D12]">
                  <div className="h-16 w-20 rounded-md border-2 border-[#4D8DFF] bg-[#4D8DFF]/15" />
                  <div
                    className={`absolute h-6 w-6 rounded-full transition-transform ${
                      divMarkerInZone
                        ? 'bg-[#35C98B] shadow-[0_0_10px_rgba(53,201,139,0.6)]'
                        : 'translate-x-20 bg-[#E7AC50]'
                    }`}
                  />
                </div>
              </div>
              <div className="flex flex-col items-center rounded-xl border border-[#292F3B] bg-[#11141B] p-6">
                <div className="flex items-center gap-2 text-xs text-[#9299A8]">
                  <span>Symbolic Stream (Press L if EVEN)</span>
                  {divRightAck && <span className="font-bold text-[#35C98B]">✓</span>}
                </div>
                <div className="mt-4 text-5xl font-bold tabular-nums text-[#F1F3F7]">{divNumber}</div>
              </div>
            </div>
            <p className="text-center text-xs text-[#9299A8]">
              Respond ONLY to valid stream(s) — hold fire if outside box and ODD.
            </p>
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
              {Array.from({ length: 9 }, (_, i) => {
                const recallStep = wmPhase === 'recall' ? wmInput.indexOf(i) + 1 : 0;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleWmCellClick(i)}
                    className={`flex h-20 w-20 items-center justify-center rounded-xl border-2 text-xs font-bold transition-colors ${
                      wmLitCell === i
                        ? 'border-[#35C98B] bg-[#35C98B]/40 text-[#F1F3F7]'
                        : recallStep > 0
                        ? 'border-[#4D8DFF] bg-[#4D8DFF]/25 text-[#7AAEFF]'
                        : 'border-[#292F3B] bg-[#171B24] text-transparent hover:border-[#4D8DFF]'
                    }`}
                  >
                    {recallStep > 0 ? `#${recallStep}` : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {exercise.subMode === 'pattern_recognition' && (
          <div className="text-center">
            <div className="text-xs text-[#9299A8]">
              Observe the 3-step 3×3 spatial vector progression and click the 4th matrix step:
            </div>
            <div className="mt-4 flex items-center justify-center gap-4">
              {patternPrompt.sequence.map((activeCell, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-3 gap-1 rounded-lg border border-[#292F3B] bg-[#171B24] p-2.5"
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((c) => (
                    <div
                      key={c}
                      className={`h-4 w-4 rounded ${
                        c === activeCell ? 'bg-[#4D8DFF] shadow-[0_0_8px_rgba(77,141,255,0.6)]' : 'bg-[#0B0D12]'
                      }`}
                    />
                  ))}
                </div>
              ))}
              <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-[#4D8DFF] text-2xl font-bold text-[#4D8DFF]">
                ?
              </div>
            </div>
            <div className="mt-6 flex justify-center gap-4">
              {patternPrompt.options.map((optCells, optIdx) => (
                <button
                  key={optIdx}
                  type="button"
                  onClick={() => {
                    if (resolvedRef.current >= trialIndex) return;
                    resolvedRef.current = trialIndex;
                    const now = performance.now();
                    const rt = now - stimStartRef.current;
                    const ok = optIdx === patternPrompt.correctOption;
                    playTactileSound(ok ? 'hit' : 'miss', audioOn);
                    recorder.record('pointer_down', {
                      nowMs: now,
                      stimulusId: `cog-${trialIndex}`,
                      actualAction: ok ? 'hit' : 'miss',
                    });
                    trialsRef.current.push({
                      trialIndex,
                      correct: ok,
                      falseAlarm: !ok,
                      responseTimeMs: ok ? rt : undefined,
                    });
                    setFeedback(ok ? `Correct • ${Math.round(rt)} ms` : 'Incorrect matrix step');
                    finishIfDone(trialIndex + 1);
                  }}
                  className="grid grid-cols-3 gap-1 rounded-xl border border-[#292F3B] bg-[#1D2330] p-2.5 hover:border-[#4D8DFF]"
                  aria-label={`Pattern option ${optIdx + 1}`}
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((c) => (
                    <div
                      key={c}
                      className={`h-4 w-4 rounded ${
                        optCells.includes(c) ? 'bg-[#35C98B]' : 'bg-[#0B0D12]'
                      }`}
                    />
                  ))}
                </button>
              ))}
            </div>
          </div>
        )}

        {exercise.engineKind === 'decision_priority' && (
          <>
            <div className="absolute left-4 top-3 flex items-center gap-2">
              <Badge
                tone={
                  decisionRule === 'CONFLICT_COLOR_GREEN'
                    ? 'green'
                    : decisionRule === 'CONFLICT_SHAPE_DIAMOND'
                    ? 'red'
                    : decisionRule === 'P1_FIRST'
                    ? 'amber'
                    : 'blue'
                }
              >
                {decisionRule === 'CONFLICT_COLOR_GREEN'
                  ? 'PRIMARY RULE (COLOR): Click GREEN Target (Ignore Shape!)'
                  : decisionRule === 'CONFLICT_SHAPE_DIAMOND'
                  ? 'PRIMARY RULE (SHAPE): Click DIAMOND Target (Ignore Color!)'
                  : decisionRule === 'P1_FIRST'
                  ? 'RULE: Click P1 HIGHEST THREAT (Amber Circle) — Ignore P2 & Red Decoys'
                  : 'RULE INVERTED: Click BLUE P1 (Promoted) — Amber is now DECOY!'}
              </Badge>
            </div>
            {priorityTargets.map((pt) => (
              <button
                key={pt.id}
                type="button"
                onClick={() => {
                  if (resolvedRef.current >= trialIndex) return;
                  resolvedRef.current = trialIndex;
                  const now = performance.now();
                  const rt = now - stimStartRef.current;
                  const ok = pt.tier === 'P1';
                  playTactileSound(ok ? 'hit' : 'miss', audioOn);
                  recorder.record('pointer_down', {
                    nowMs: now,
                    stimulusId: `cog-${trialIndex}`,
                    actualAction: pt.id,
                  });
                  trialsRef.current.push({
                    trialIndex,
                    correct: ok,
                    falseAlarm: !ok,
                    responseTimeMs: ok ? rt : undefined,
                  });
                  setFeedback(ok ? `Priority hit • ${Math.round(rt)} ms` : 'Cue/priority conflict error!');
                  finishIfDone(trialIndex + 1);
                }}
                style={{
                  left: pt.x - 24,
                  top: pt.y - 24,
                  width: 48,
                  height: 48,
                  backgroundColor: pt.shape === 'triangle' ? 'transparent' : `${pt.color}33`,
                  borderColor: pt.shape === 'triangle' ? 'transparent' : pt.color,
                  borderRadius: pt.shape === 'circle' ? '9999px' : '6px',
                  transform: pt.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                }}
                className="absolute flex items-center justify-center border-2 text-xs font-bold text-[#F1F3F7]"
              >
                {pt.shape === 'triangle' && (
                  <svg viewBox="0 0 48 48" className="pointer-events-none absolute inset-0 h-full w-full">
                    <polygon
                      points="24,4 44,44 4,44"
                      fill={`${pt.color}33`}
                      stroke={pt.color}
                      strokeWidth="2.4"
                    />
                  </svg>
                )}
                {!pt.hideLabel && (
                  <span className={`relative z-10 ${pt.shape === 'diamond' ? '-rotate-45' : ''}`}>
                    {pt.tier === 'P1' && decisionRule === 'PRIORITY_INVERT_CYAN' ? 'P1*' : pt.tier}
                  </span>
                )}
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
