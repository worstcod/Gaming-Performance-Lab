import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import {
  buildTrialMetrics,
  makeMetric,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { pickNonOverlappingPoint2D } from '../../../core/utils/spatialPlacement';
import { Badge, Button } from '../../../components/ui';
import { ArenaProps } from './MouseTaskArena';

interface SearchItem {
  id: string;
  x: number;
  y: number;
  shape: 'circle' | 'square' | 'diamond' | 'triangle';
  color: string;
  notchDeg?: number;
  isTarget: boolean;
}

const ARENA_W = 860;
const ARENA_H = 480;

let sharedReactionAudioCtx: AudioContext | null = null;

export function playToneHz(hz = 880, durationSec = 0.14): boolean {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    if (!sharedReactionAudioCtx || sharedReactionAudioCtx.state === 'closed') {
      sharedReactionAudioCtx = new AudioCtx();
    }
    if (sharedReactionAudioCtx.state === 'suspended') {
      void sharedReactionAudioCtx.resume();
    }
    const ctx = sharedReactionAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
    return true;
  } catch {
    return false;
  }
}

export const VisualReactionTaskArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  playerSettings,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 131 : 0)),
    [config.seed, isPractice]
  );
  const audioOn = playerSettings?.audioEnabled ?? true;
  const totalTrials = isPractice ? 4 : config.trialCount;
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const completedRef = useRef(false);
  const resolvedRef = useRef(-1);
  const stimStartRef = useRef(0);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);

  const [trialIndex, setTrialIndex] = useState(0);
  const [feedback, setFeedback] = useState('Get ready');
  const [searchItems, setSearchItems] = useState<SearchItem[]>([]);
  const [targetAbsentTrial, setTargetAbsentTrial] = useState(false);
  const [refNotchDeg, setRefNotchDeg] = useState<number>(0);
  const searchSetSizesRef = useRef<{ setSize: number; rt: number; correct: boolean }[]>([]);
  const currentSetSizeRef = useRef<number>(16);

  // Reaction states
  const [beaconState, setBeaconState] = useState<'wait' | 'go' | 'nogo' | 'choice' | 'multi'>('wait');
  const [choiceKey, setChoiceKey] = useState<'KeyA' | 'KeyW' | 'KeyD' | 'KeyS'>('KeyW');
  const [multiHasHighPriority, setMultiHasHighPriority] = useState(false);

  // Peripheral states
  const [centralGreen, setCentralGreen] = useState(false);
  const [centralDecoy, setCentralDecoy] = useState(false);
  const [peripheralSide, setPeripheralSide] = useState<'left' | 'right' | null>(null);

  // Motion states
  const [motionDir, setMotionDir] = useState<'left' | 'right' | 'up' | 'down'>('right');
  const motionCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Anticipatory coincidence bar
  const barPosRef = useRef(0);
  const barElRef = useRef<HTMLDivElement | null>(null);
  const gateCrossTimeRef = useRef(0);

  const finishIfDone = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        const metrics = buildTrialMetrics(trialsRef.current);
        if (exercise.subMode === 'search') {
          const valid = searchSetSizesRef.current.filter((s) => s.correct && s.rt >= 100);
          if (valid.length >= 4) {
            const mx = valid.reduce((a, b) => a + b.setSize, 0) / valid.length;
            const my = valid.reduce((a, b) => a + b.rt, 0) / valid.length;
            let num = 0;
            let den = 0;
            for (const s of valid) {
              num += (s.setSize - mx) * (s.rt - my);
              den += (s.setSize - mx) ** 2;
            }
            if (den > 0.1) {
              metrics.push(
                makeMetric('search_slope_ms_per_item', 'Visual Search Slope', Math.max(0, num / den), 'ms/item', valid.length)
              );
            }
          }
        }
        onComplete(metrics);
      }
      return true;
    }
    setTrialIndex(nextIdx);
    return false;
  };

  // ==================== VISUAL SEARCH / DETECTION / DISCRIMINATION ====================
  useEffect(() => {
    if (exercise.engineKind !== 'visual_search') return;
    const isDetect = exercise.subMode === 'detection';
    const isDiscrim = exercise.subMode === 'discrimination';
    const absent = isDetect && trialIndex > 0 && rng() < 0.28;
    setTargetAbsentTrial(absent);

    // Conjunction search cycles set sizes [8, 14, 20] to compute search slope
    const setSizes = [8, 14, 20];
    const distractorN = isDetect
      ? config.distractorCount || 8
      : isDiscrim
      ? config.distractorCount || 8
      : setSizes[trialIndex % setSizes.length] - 1;
    currentSetSizeRef.current = distractorN + 1;

    const notchAngles = [0, 90, 180, 270];
    const targetNotch = notchAngles[Math.floor(rng() * notchAngles.length)];
    setRefNotchDeg(targetNotch);

    const items: SearchItem[] = [];

    const placeNonOverlapping = (): { x: number; y: number } =>
      pickNonOverlappingPoint2D({
        existing: items,
        minDistancePx: 58,
        minX: 60,
        maxX: ARENA_W - 60,
        minY: 78,
        maxY: ARENA_H - 60,
        rng,
      });

    if (!absent) {
      const pos = placeNonOverlapping();
      items.push({
        id: 'target',
        x: pos.x,
        y: pos.y,
        shape: isDetect ? 'circle' : isDiscrim ? 'circle' : 'circle',
        color: isDetect ? '#5CA0FF' : isDiscrim ? '#4D8DFF' : '#35C98B',
        notchDeg: isDiscrim ? targetNotch : undefined,
        isTarget: true,
      });
    }

    const otherNotches = notchAngles.filter((a) => a !== targetNotch);
    for (let i = 0; i < distractorN; i += 1) {
      const pos = placeNonOverlapping();
      if (isDetect) {
        items.push({
          id: `d-${i}`,
          x: pos.x,
          y: pos.y,
          shape: 'circle',
          color: '#394152',
          isTarget: false,
        });
      } else if (isDiscrim) {
        // Orientation notch discrimination among identical blue circles
        items.push({
          id: `d-${i}`,
          x: pos.x,
          y: pos.y,
          shape: 'circle',
          color: '#4D8DFF',
          notchDeg: otherNotches[i % otherNotches.length],
          isTarget: false,
        });
      } else {
        // Conjunction Search: half Green Squares (same color), half Blue Circles (same shape)
        const sameColor = i % 2 === 0;
        items.push({
          id: `d-${i}`,
          x: pos.x,
          y: pos.y,
          shape: sameColor ? 'square' : 'circle',
          color: sameColor ? '#35C98B' : '#4D8DFF',
          isTarget: false,
        });
      }
    }

    setSearchItems(items);
    const now = performance.now();
    stimStartRef.current = now;
    recorder.record('stimulus_presented', {
      nowMs: now,
      stimulusId: `vis-${trialIndex}`,
      expectedAction: absent ? 'withhold_or_Space' : 'click_target',
      payload: { subMode: exercise.subMode, setSize: currentSetSizeRef.current },
    });

    const timer = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({
        trialIndex,
        correct: absent,
        missed: !absent,
        isNoGo: absent,
      });
      setFeedback(absent ? 'Correct signal-absent hold' : 'Timed out');
      finishIfDone(trialIndex + 1);
    }, config.responseWindowMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind, exercise.subMode]);

  // ==================== VISUAL PERIPHERAL ====================
  useEffect(() => {
    if (exercise.engineKind !== 'visual_peripheral') return;
    setCentralGreen(false);
    setCentralDecoy(false);
    setPeripheralSide(null);

    const delay = 450 + rng() * 650;
    const roll = rng();
    const isPeripheral = roll < 0.68;
    const hasCentralInterference = isPeripheral && roll < 0.34;
    const side: 'left' | 'right' = rng() > 0.5 ? 'left' : 'right';

    const t1 = window.setTimeout(() => {
      const now = performance.now();
      stimStartRef.current = now;
      if (isPeripheral) {
        setPeripheralSide(side);
        if (hasCentralInterference) setCentralDecoy(true);
      } else {
        setCentralGreen(true);
      }
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `periph-${trialIndex}`,
        expectedAction: isPeripheral ? 'KeyF' : 'KeyJ',
        payload: { isPeripheral, hasCentralInterference },
      });
    }, delay);

    const t2 = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({ trialIndex, correct: false, missed: true });
      setFeedback('Missed cue');
      finishIfDone(trialIndex + 1);
    }, delay + config.responseWindowMs);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind]);

  // ==================== VISUAL MOTION ====================
  useEffect(() => {
    if (exercise.engineKind !== 'visual_motion') return;
    const dirs: ('left' | 'right' | 'up' | 'down')[] = ['left', 'right', 'up', 'down'];
    const dir = dirs[Math.floor(rng() * dirs.length)];
    setMotionDir(dir);
    const now = performance.now();
    stimStartRef.current = now;
    recorder.record('stimulus_presented', {
      nowMs: now,
      stimulusId: `mot-${trialIndex}`,
      expectedAction: dir,
    });

    const canvas = motionCanvasRef.current;
    let rafId = 0;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const dots = Array.from({ length: 48 }, () => ({
        x: rng() * canvas.width,
        y: rng() * canvas.height,
        coherent: rng() < 0.65,
        angle: rng() * Math.PI * 2,
      }));
      const baseSpeed = config.targetSpeedPxPerSec || 170;
      const ux = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
      const uy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
      let lastFrame = performance.now();

      const draw = (frameNow: number) => {
        if (!ctx) return;
        const dt = Math.min(0.05, Math.max(0.004, (frameNow - lastFrame) / 1000));
        lastFrame = frameNow;
        const elapsed = frameNow - now;
        const burstMult = elapsed > config.responseWindowMs * 0.42 ? 1.85 : 1.0;
        const speedPx = baseSpeed * burstMult;

        ctx.fillStyle = '#0B0D12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = burstMult > 1 ? '#35C98B' : '#7AAEFF';
        for (const d of dots) {
          if (d.coherent) {
            d.x = (d.x + ux * speedPx * dt + canvas.width) % canvas.width;
            d.y = (d.y + uy * speedPx * dt + canvas.height) % canvas.height;
          } else {
            d.x = (d.x + Math.cos(d.angle) * speedPx * 0.65 * dt + canvas.width) % canvas.width;
            d.y = (d.y + Math.sin(d.angle) * speedPx * 0.65 * dt + canvas.height) % canvas.height;
          }
          ctx.beginPath();
          ctx.arc(d.x, d.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);
    }

    const timer = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({ trialIndex, correct: false, missed: true });
      setFeedback('Timed out');
      finishIfDone(trialIndex + 1);
    }, config.responseWindowMs);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind]);

  // ==================== REACTION PARADIGMS ====================
  useEffect(() => {
    if (exercise.engineKind !== 'reaction_paradigm') return;

    if (exercise.subMode === 'anticipatory') {
      const startMs = performance.now();
      const baseSpeed = config.targetSpeedPxPerSec || 260;
      const trialSpeed = baseSpeed * (0.72 + rng() * 0.58);
      const gateX = 560;
      const startX = 80;
      gateCrossTimeRef.current = startMs + ((gateX - startX) / trialSpeed) * 1000;
      stimStartRef.current = startMs;
      recorder.record('stimulus_presented', {
        nowMs: startMs,
        stimulusId: `ant-${trialIndex}`,
        expectedAction: 'coincidence_gate',
        payload: { speed: trialSpeed, gateX },
      });
      let raf = 0;

      const tick = (now: number) => {
        const x = startX + ((now - startMs) / 1000) * trialSpeed;
        barPosRef.current = x;
        if (barElRef.current) {
          barElRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
        }
        if (x < 780 && resolvedRef.current < trialIndex) {
          raf = requestAnimationFrame(tick);
        } else if (resolvedRef.current < trialIndex && !completedRef.current) {
          resolvedRef.current = trialIndex;
          trialsRef.current.push({ trialIndex, correct: false, missed: true });
          setFeedback('Missed gate');
          finishIfDone(trialIndex + 1);
        }
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }

    setBeaconState('wait');
    const foreperiod = 650 + rng() * 1350;
    const isNoGo = exercise.subMode === 'go_nogo' && trialIndex > 0 && rng() < 0.28;
    const keys: ('KeyA' | 'KeyW' | 'KeyD' | 'KeyS')[] = ['KeyA', 'KeyW', 'KeyD', 'KeyS'];
    const chosen = keys[Math.floor(rng() * (config.targetCount === 2 ? 2 : 4))];
    const highPri = rng() > 0.45;

    const tShow = window.setTimeout(() => {
      const now = performance.now();
      stimStartRef.current = now;
      if (exercise.subMode === 'auditory') {
        if (!audioOn) {
          setAudioNotice('Audio FX is muted — unmute top bar or click Test Tone to enable sound.');
        } else {
          const played = playToneHz(880, 0.16);
          setAudioNotice(played ? null : 'Browser blocked audio tone — click Test Tone to unlock audio.');
        }
        setBeaconState('go');
      } else if (exercise.subMode === 'go_nogo') {
        setBeaconState(isNoGo ? 'nogo' : 'go');
      } else if (exercise.subMode === 'choice') {
        setChoiceKey(chosen);
        setBeaconState('choice');
      } else if (exercise.subMode === 'multi_stimulus') {
        setMultiHasHighPriority(highPri);
        setBeaconState('multi');
      } else {
        setBeaconState('go');
      }
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `rxn-${trialIndex}`,
        expectedAction: isNoGo ? 'withhold' : exercise.subMode === 'choice' ? chosen : 'respond',
      });
    }, foreperiod);

    const tEnd = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({
        trialIndex,
        correct: isNoGo,
        missed: !isNoGo,
        isNoGo,
      });
      setFeedback(isNoGo ? 'Correct rejection' : 'Missed window');
      finishIfDone(trialIndex + 1);
    }, foreperiod + config.responseWindowMs);

    return () => {
      window.clearTimeout(tShow);
      window.clearTimeout(tEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind, exercise.subMode]);

  // Global keyboard handler for Reaction / Peripheral / Motion / Search absent
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.repeat || completedRef.current || resolvedRef.current >= trialIndex) return;
      const now = performance.now();
      if (exercise.engineKind === 'visual_search' && e.code === 'Space') {
        resolvedRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        const ok = targetAbsentTrial;
        recorder.record('key_down', {
          nowMs: now,
          stimulusId: `vis-${trialIndex}`,
          actualAction: 'Space',
        });
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: !ok,
          isNoGo: targetAbsentTrial,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(ok ? `Confirmed absent • ${Math.round(rt)} ms` : 'False absent report');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.engineKind === 'visual_peripheral' && (e.code === 'KeyF' || e.code === 'KeyJ')) {
        if (!centralGreen && !peripheralSide) return;
        resolvedRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        recorder.record('key_down', {
          nowMs: now,
          stimulusId: `periph-${trialIndex}`,
          actualAction: e.code,
        });
        const ok =
          (peripheralSide !== null && e.code === 'KeyF') ||
          (centralGreen && e.code === 'KeyJ');
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: !ok,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(ok ? `Detected • ${Math.round(rt)} ms` : 'Wrong response channel');
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.engineKind === 'visual_motion') {
        const map: Record<string, string> = {
          KeyA: 'left',
          ArrowLeft: 'left',
          KeyD: 'right',
          ArrowRight: 'right',
          KeyW: 'up',
          ArrowUp: 'up',
          KeyS: 'down',
          ArrowDown: 'down',
        };
        const chosenDir = map[e.code];
        if (!chosenDir) return;
        resolvedRef.current = trialIndex;
        const rt = now - stimStartRef.current;
        recorder.record('key_down', {
          nowMs: now,
          stimulusId: `mot-${trialIndex}`,
          actualAction: chosenDir,
        });
        const ok = chosenDir === motionDir;
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: !ok,
          responseTimeMs: ok ? rt : undefined,
        });
        setFeedback(ok ? `${chosenDir.toUpperCase()} • ${Math.round(rt)} ms` : `Wrong (${chosenDir})`);
        finishIfDone(trialIndex + 1);
        return;
      }

      if (exercise.engineKind === 'reaction_paradigm') {
        recorder.record('key_down', {
          nowMs: now,
          stimulusId: `rxn-${trialIndex}`,
          actualAction: e.code,
        });
        if (exercise.subMode === 'anticipatory' && e.code === 'Space') {
          resolvedRef.current = trialIndex;
          const errMs = now - gateCrossTimeRef.current;
          const ok = Math.abs(errMs) <= 130;
          trialsRef.current.push({
            trialIndex,
            correct: ok,
            timingErrorMs: errMs,
          });
          setFeedback(`${errMs >= 0 ? '+' : ''}${Math.round(errMs)} ms (${errMs < 0 ? 'Early' : 'Late'})`);
          finishIfDone(trialIndex + 1);
          return;
        }

        if (beaconState === 'wait') {
          if (!['Space', 'Enter', 'KeyA', 'KeyW', 'KeyD', 'KeyS'].includes(e.code)) return;
          // Anticipatory response before stimulus
          resolvedRef.current = trialIndex;
          trialsRef.current.push({
            trialIndex,
            correct: false,
            falseAlarm: true,
            responseTimeMs: 40, // triggers anticipatory <100ms count
          });
          setFeedback('Anticipatory press before stimulus!');
          finishIfDone(trialIndex + 1);
          return;
        }

        if (exercise.subMode === 'choice') {
          if (!['KeyA', 'KeyW', 'KeyD', 'KeyS'].includes(e.code)) return;
          resolvedRef.current = trialIndex;
          const rt = now - stimStartRef.current;
          const ok = e.code === choiceKey;
          trialsRef.current.push({
            trialIndex,
            correct: ok,
            falseAlarm: !ok,
            responseTimeMs: ok ? rt : undefined,
          });
          setFeedback(ok ? `${Math.round(rt)} ms` : 'Wrong key');
          finishIfDone(trialIndex + 1);
          return;
        }

        if (e.code === 'Space') {
          resolvedRef.current = trialIndex;
          const rt = now - stimStartRef.current;
          const isNoGo = beaconState === 'nogo';
          const ok =
            exercise.subMode === 'multi_stimulus' ? !multiHasHighPriority : !isNoGo;
          trialsRef.current.push({
            trialIndex,
            correct: ok,
            falseAlarm: !ok,
            isNoGo,
            responseTimeMs: ok ? rt : undefined,
          });
          setFeedback(ok ? `${Math.round(rt)} ms` : 'Inhibition / priority error!');
          finishIfDone(trialIndex + 1);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind, exercise.subMode, targetAbsentTrial, centralGreen, peripheralSide, motionDir, beaconState, choiceKey, multiHasHighPriority]);

  const handleSearchClick = (item: SearchItem) => {
    if (resolvedRef.current >= trialIndex || completedRef.current) return;
    resolvedRef.current = trialIndex;
    const now = performance.now();
    const rt = now - stimStartRef.current;
    recorder.record('pointer_down', {
      nowMs: now,
      stimulusId: `vis-${trialIndex}`,
      actualAction: item.isTarget ? 'hit' : 'miss',
      payload: { x: item.x, y: item.y, rt },
    });
    if (exercise.subMode === 'search') {
      searchSetSizesRef.current.push({
        setSize: currentSetSizeRef.current,
        rt,
        correct: item.isTarget,
      });
    }
    trialsRef.current.push({
      trialIndex,
      correct: item.isTarget,
      falseAlarm: !item.isTarget,
      isNoGo: targetAbsentTrial,
      responseTimeMs: item.isTarget ? rt : undefined,
    });
    setFeedback(item.isTarget ? `Found • ${Math.round(rt)} ms` : 'Wrong distractor clicked');
    finishIfDone(trialIndex + 1);
  };

  const handleReactionClick = (clickedHighPriorityDiamond?: boolean) => {
    if (exercise.engineKind !== 'reaction_paradigm') return;
    if (resolvedRef.current >= trialIndex || completedRef.current) return;
    const now = performance.now();

    if (exercise.subMode === 'anticipatory') {
      resolvedRef.current = trialIndex;
      const errMs = now - gateCrossTimeRef.current;
      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `ant-${trialIndex}`,
        actualAction: 'click_gate',
        payload: { errMs },
      });
      trialsRef.current.push({
        trialIndex,
        correct: Math.abs(errMs) <= 130,
        timingErrorMs: errMs,
      });
      setFeedback(`${errMs >= 0 ? '+' : ''}${Math.round(errMs)} ms`);
      finishIfDone(trialIndex + 1);
      return;
    }

    if (beaconState === 'wait') {
      resolvedRef.current = trialIndex;
      trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true, responseTimeMs: 40 });
      setFeedback('Anticipatory click before stimulus!');
      finishIfDone(trialIndex + 1);
      return;
    }

    if (exercise.subMode === 'multi_stimulus') {
      resolvedRef.current = trialIndex;
      const rt = now - stimStartRef.current;
      // If P1 Diamond is shown, must click Diamond; if only Circle is shown, clicking Circle (or Space) is valid
      const clickedCircleOnly = clickedHighPriorityDiamond === false && !multiHasHighPriority;
      const ok = Boolean(clickedHighPriorityDiamond && multiHasHighPriority) || clickedCircleOnly;
      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `rxn-${trialIndex}`,
        actualAction: clickedHighPriorityDiamond ? 'click_p1' : 'click_circle',
        payload: { ok, rt },
      });
      trialsRef.current.push({
        trialIndex,
        correct: ok,
        falseAlarm: !ok,
        responseTimeMs: ok ? rt : undefined,
      });
      setFeedback(
        ok
          ? `${multiHasHighPriority ? 'Priority hit' : 'Circle hit'} • ${Math.round(rt)} ms`
          : 'Incorrect target priority'
      );
      finishIfDone(trialIndex + 1);
      return;
    }

    if (
      exercise.subMode === 'simple' ||
      exercise.subMode === 'go_nogo' ||
      exercise.subMode === 'auditory'
    ) {
      resolvedRef.current = trialIndex;
      const rt = now - stimStartRef.current;
      const isNoGo = beaconState === 'nogo';
      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `rxn-${trialIndex}`,
        actualAction: isNoGo ? 'false_alarm' : 'respond',
        payload: { rt },
      });
      trialsRef.current.push({
        trialIndex,
        correct: !isNoGo,
        falseAlarm: isNoGo,
        isNoGo,
        responseTimeMs: !isNoGo ? rt : undefined,
      });
      setFeedback(!isNoGo ? `${Math.round(rt)} ms` : 'False alarm on No-Go!');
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

      {exercise.engineKind === 'visual_search' && (
        <div
          style={{ width: ARENA_W, height: ARENA_H }}
          className="relative overflow-hidden rounded-xl border border-[#292F3B] bg-[#0B0D12]"
        >
          <div className="flex items-center justify-between border-b border-[#292F3B] bg-[#11141B] px-4 py-2 text-xs text-[#F1F3F7]">
            <span>
              {exercise.subMode === 'detection'
                ? 'Click the bright blue signal circle, OR press SPACE / wait if no signal is present.'
                : exercise.subMode === 'discrimination'
                ? `Find the circle with the exact ${refNotchDeg}° notch shown at top right.`
                : `Conjunction Search (Set ${searchItems.length}): Click ONLY the GREEN CIRCLE (ignore green squares & blue circles).`}
            </span>
            {exercise.subMode === 'discrimination' && (
              <div className="flex items-center gap-2 text-[11px] text-[#7AAEFF]">
                <span>Ref Target:</span>
                <div className="relative h-6 w-6 rounded-full bg-[#4D8DFF]">
                  <div
                    style={{
                      transform: `rotate(${refNotchDeg}deg)`,
                    }}
                    className="absolute inset-0 flex justify-center"
                  >
                    <div className="h-2.5 w-1.5 bg-[#0B0D12]" />
                  </div>
                </div>
              </div>
            )}
          </div>
          {searchItems.map((it) => {
            const sz = exercise.subMode === 'detection' ? Math.max(18, config.targetSizePx || 32) : 32;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => handleSearchClick(it)}
                style={{
                  left: it.x - sz / 2,
                  top: it.y - sz / 2,
                  width: sz,
                  height: sz,
                  backgroundColor: it.color,
                  borderRadius: it.shape === 'circle' ? '9999px' : '4px',
                  transform: it.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                  clipPath:
                    it.shape === 'triangle' ? 'polygon(50% 0%, 0% 100%, 100% 100%)' : undefined,
                }}
                className="absolute transition-transform hover:scale-110"
                aria-label={it.isTarget ? 'Target item' : 'Distractor item'}
              >
                {it.notchDeg !== undefined && (
                  <div
                    style={{ transform: `rotate(${it.notchDeg}deg)` }}
                    className="pointer-events-none absolute inset-0 flex justify-center"
                  >
                    <div className="h-3.5 w-2 bg-[#0B0D12]" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {exercise.engineKind === 'visual_peripheral' && (
        <div
          style={{ width: ARENA_W, height: ARENA_H }}
          className="relative flex items-center justify-center rounded-xl border border-[#292F3B] bg-[#0B0D12]"
        >
          {peripheralSide === 'left' && (
            <div className="absolute left-8 h-16 w-16 rounded-full bg-[#E7AC50] shadow-lg" />
          )}
          {peripheralSide === 'right' && (
            <div className="absolute right-8 h-16 w-16 rounded-full bg-[#E7AC50] shadow-lg" />
          )}
          <div className="text-center">
            <div
              className={`mx-auto h-20 w-20 rounded-xl border-2 transition-colors ${
                centralGreen
                  ? 'border-[#35C98B] bg-[#35C98B]/30 shadow-[0_0_18px_rgba(53,201,139,0.45)]'
                  : centralDecoy
                  ? 'border-[#E7AC50] bg-[#E7AC50]/20'
                  : 'border-[#292F3B] bg-[#171B24]'
              }`}
            />
            <p className="mt-4 text-xs text-[#9299A8]">
              Press <strong>J</strong> for Center GREEN • Press <strong>F</strong> for Peripheral Flash (ignore amber center distraction)
            </p>
          </div>
        </div>
      )}

      {exercise.engineKind === 'visual_motion' && (
        <div className="flex flex-col items-center gap-3">
          <canvas
            ref={motionCanvasRef}
            width={ARENA_W}
            height={420}
            className="rounded-xl border border-[#292F3B]"
          />
          <div className="text-xs text-[#9299A8]">
            Press <strong>W / A / S / D</strong> or <strong>Arrow Keys</strong> matching coherent dot drift direction.
          </div>
        </div>
      )}

      {exercise.engineKind === 'reaction_paradigm' && (
        <div
          onPointerDown={() => handleReactionClick()}
          style={{ width: ARENA_W, height: ARENA_H }}
          className="relative flex cursor-pointer flex-col items-center justify-center rounded-xl border border-[#292F3B] bg-[#0B0D12] p-6"
        >
          {exercise.subMode === 'anticipatory' ? (
            <div className="w-full max-w-3xl">
              <div className="relative h-24 w-full overflow-hidden rounded-lg border border-[#292F3B] bg-[#11141B]">
                <div
                  style={{ left: 560 }}
                  className="absolute top-0 h-full w-2 bg-[#35C98B]"
                />
                <div
                  ref={barElRef}
                  className="absolute left-0 top-3 h-18 w-4 rounded bg-[#4D8DFF]"
                />
              </div>
              <p className="mt-4 text-center text-xs text-[#9299A8]">
                Press <strong>SPACE</strong> or <strong>Click</strong> when the blue bar crosses the green gate.
              </p>
            </div>
          ) : exercise.subMode === 'multi_stimulus' && beaconState === 'multi' ? (
            <div className="flex items-center gap-16">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  handleReactionClick(false);
                }}
                className="h-20 w-20 rounded-full border-2 border-[#4D8DFF] bg-[#4D8DFF]/25 text-xs font-semibold text-[#F1F3F7]"
              >
                Circle (Space)
              </button>
              {multiHasHighPriority && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    handleReactionClick(true);
                  }}
                  className="h-20 w-20 rotate-45 rounded-md border-2 border-[#E7AC50] bg-[#E7AC50]/30 text-xs font-bold text-[#F1F3F7]"
                >
                  <span className="-rotate-45 block">P1</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4">
              {exercise.optionalAudio && (
                <div className="flex items-center gap-2">
                  <Badge tone="purple">
                    <Volume2 className="mr-1 h-3 w-3" /> Audio Cue Mode
                  </Badge>
                  <Button
                    size="sm"
                    variant="secondary"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const ok = playToneHz(880, 0.16);
                      setAudioNotice(ok ? null : 'Browser blocked audio tone playback.');
                    }}
                  >
                    Test Tone
                  </Button>
                </div>
              )}
              {audioNotice && (
                <div className="rounded-md border border-[#E7AC50]/50 bg-[#E7AC50]/10 px-3 py-1 text-xs text-[#E7AC50]">
                  {audioNotice}
                </div>
              )}

              <div
                className={`flex h-36 w-36 items-center justify-center rounded-2xl border-4 text-xl font-bold ${
                  beaconState === 'go' && !exercise.optionalAudio
                    ? 'border-[#35C98B] bg-[#35C98B]/30 text-[#35C98B]'
                    : beaconState === 'nogo'
                    ? 'border-[#F16B72] bg-[#F16B72]/30 text-[#F16B72]'
                    : beaconState === 'choice'
                    ? choiceKey === 'KeyA'
                      ? 'border-[#4D8DFF] bg-[#4D8DFF]/25 text-[#7AAEFF]'
                      : choiceKey === 'KeyW'
                      ? 'border-[#35C98B] bg-[#35C98B]/25 text-[#35C98B]'
                      : choiceKey === 'KeyD'
                      ? 'border-[#E7AC50] bg-[#E7AC50]/25 text-[#E7AC50]'
                      : 'border-[#8B7CFF] bg-[#8B7CFF]/25 text-[#B4AAFF]'
                    : 'border-[#292F3B] bg-[#171B24] text-[#9299A8]'
                }`}
              >
                {beaconState === 'wait'
                  ? exercise.optionalAudio
                    ? 'LISTEN...'
                    : 'WAIT...'
                  : beaconState === 'go'
                  ? exercise.optionalAudio
                    ? 'LISTEN...'
                    : 'GO!'
                  : beaconState === 'nogo'
                  ? 'NO-GO'
                  : choiceKey.replace('Key', '')}
              </div>
              <p className="text-xs text-[#9299A8]">
                {exercise.subMode === 'choice'
                  ? 'Press the displayed key (W / A / S / D) immediately.'
                  : exercise.subMode === 'go_nogo'
                  ? 'Click or press SPACE on GREEN only. Withhold on RED.'
                  : 'Click or press SPACE immediately when triggered.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
