import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import {
  buildTrialMetrics,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { Badge, Button } from '../../../components/ui';
import { ArenaProps } from './MouseTaskArena';

interface SearchItem {
  id: string;
  x: number;
  y: number;
  shape: 'circle' | 'square' | 'diamond' | 'triangle';
  color: string;
  isTarget: boolean;
}

const ARENA_W = 860;
const ARENA_H = 480;

export function playToneHz(hz = 880, durationSec = 0.14): boolean {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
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
    setTimeout(() => void ctx.close(), 300);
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
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 131 : 0)),
    [config.seed, isPractice]
  );
  const totalTrials = isPractice ? 4 : config.trialCount;
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const completedRef = useRef(false);
  const resolvedRef = useRef(-1);
  const stimStartRef = useRef(0);

  const [trialIndex, setTrialIndex] = useState(0);
  const [feedback, setFeedback] = useState('Get ready');
  const [searchItems, setSearchItems] = useState<SearchItem[]>([]);
  const [targetAbsentTrial, setTargetAbsentTrial] = useState(false);

  // Reaction states
  const [beaconState, setBeaconState] = useState<'wait' | 'go' | 'nogo' | 'choice' | 'multi'>('wait');
  const [choiceKey, setChoiceKey] = useState<'KeyA' | 'KeyW' | 'KeyD' | 'KeyS'>('KeyW');
  const [multiHasHighPriority, setMultiHasHighPriority] = useState(false);

  // Peripheral states
  const [centralGreen, setCentralGreen] = useState(false);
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
        onComplete(buildTrialMetrics(trialsRef.current));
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
    const absent = isDetect && trialIndex % 4 === 3;
    setTargetAbsentTrial(absent);

    const distractorN = config.distractorCount || (isDetect ? 8 : isDiscrim ? 7 : 16);
    const items: SearchItem[] = [];
    const shapes: SearchItem['shape'][] = ['circle', 'square', 'diamond', 'triangle'];
    const colors = ['#4D8DFF', '#8B7CFF', '#E7AC50', '#35C98B'];

    const placeNonOverlapping = (): { x: number; y: number } => {
      for (let tries = 0; tries < 25; tries += 1) {
        const x = 60 + rng() * (ARENA_W - 120);
        const y = 60 + rng() * (ARENA_H - 120);
        if (items.every((it) => Math.hypot(it.x - x, it.y - y) > 48)) return { x, y };
      }
      return { x: 80 + rng() * (ARENA_W - 160), y: 80 + rng() * (ARENA_H - 160) };
    };

    if (!absent) {
      const pos = placeNonOverlapping();
      items.push({
        id: 'target',
        x: pos.x,
        y: pos.y,
        shape: isDetect ? 'circle' : isDiscrim ? 'diamond' : 'circle',
        color: isDetect ? '#5CA0FF' : isDiscrim ? '#4D8DFF' : '#35C98B',
        isTarget: true,
      });
    }

    for (let i = 0; i < distractorN; i += 1) {
      const pos = placeNonOverlapping();
      const shape = isDetect
        ? 'circle'
        : isDiscrim
        ? (i % 2 === 0 ? 'square' : 'triangle')
        : shapes[(i % 3) + 1];
      const color = isDetect
        ? '#394152'
        : isDiscrim
        ? '#4D8DFF'
        : colors[i % colors.length] === '#35C98B'
        ? '#8B7CFF'
        : colors[i % colors.length];
      items.push({
        id: `d-${i}`,
        x: pos.x,
        y: pos.y,
        shape,
        color,
        isTarget: false,
      });
    }

    setSearchItems(items);
    const now = performance.now();
    stimStartRef.current = now;
    recorder.record('stimulus_presented', {
      nowMs: now,
      stimulusId: `vis-${trialIndex}`,
      expectedAction: absent ? 'Space_absent' : 'click_target',
    });

    const timer = window.setTimeout(() => {
      if (resolvedRef.current >= trialIndex || completedRef.current) return;
      resolvedRef.current = trialIndex;
      trialsRef.current.push({
        trialIndex,
        correct: false,
        missed: !absent,
      });
      setFeedback('Timed out');
      finishIfDone(trialIndex + 1);
    }, config.responseWindowMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, exercise.engineKind, exercise.subMode]);

  // ==================== VISUAL PERIPHERAL ====================
  useEffect(() => {
    if (exercise.engineKind !== 'visual_peripheral') return;
    setCentralGreen(false);
    setPeripheralSide(null);

    const delay = 450 + rng() * 650;
    const isPeripheral = trialIndex % 2 === 1;
    const side: 'left' | 'right' = rng() > 0.5 ? 'left' : 'right';

    const t1 = window.setTimeout(() => {
      const now = performance.now();
      stimStartRef.current = now;
      if (isPeripheral) {
        setPeripheralSide(side);
      } else {
        setCentralGreen(true);
      }
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `periph-${trialIndex}`,
        expectedAction: isPeripheral ? 'KeyF' : 'KeyJ',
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
      const speed = (config.targetSpeedPxPerSec || 170) / 60;
      const vx = dir === 'right' ? speed : dir === 'left' ? -speed : 0;
      const vy = dir === 'down' ? speed : dir === 'up' ? -speed : 0;

      const draw = () => {
        if (!ctx) return;
        ctx.fillStyle = '#0B0D12';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#7AAEFF';
        for (const d of dots) {
          if (d.coherent) {
            d.x = (d.x + vx + canvas.width) % canvas.width;
            d.y = (d.y + vy + canvas.height) % canvas.height;
          } else {
            d.x = (d.x + Math.cos(d.angle) * speed * 0.7 + canvas.width) % canvas.width;
            d.y = (d.y + Math.sin(d.angle) * speed * 0.7 + canvas.height) % canvas.height;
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
      const speed = config.targetSpeedPxPerSec || 260;
      const gateX = 560;
      const startX = 80;
      gateCrossTimeRef.current = startMs + ((gateX - startX) / speed) * 1000;
      stimStartRef.current = startMs;
      let raf = 0;

      const tick = (now: number) => {
        const x = startX + ((now - startMs) / 1000) * speed;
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
    const isNoGo = exercise.subMode === 'go_nogo' && trialIndex % 4 === 2;
    const keys: ('KeyA' | 'KeyW' | 'KeyD' | 'KeyS')[] = ['KeyA', 'KeyW', 'KeyD', 'KeyS'];
    const chosen = keys[Math.floor(rng() * (config.targetCount === 2 ? 2 : 4))];
    const highPri = rng() > 0.45;

    const tShow = window.setTimeout(() => {
      const now = performance.now();
      stimStartRef.current = now;
      if (exercise.subMode === 'auditory') {
        playToneHz(880, 0.16);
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
    const rt = performance.now() - stimStartRef.current;
    trialsRef.current.push({
      trialIndex,
      correct: item.isTarget,
      falseAlarm: !item.isTarget,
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
      const ok = Boolean(clickedHighPriorityDiamond && multiHasHighPriority);
      trialsRef.current.push({
        trialIndex,
        correct: ok,
        falseAlarm: !ok,
        responseTimeMs: ok ? rt : undefined,
      });
      setFeedback(ok ? `Priority hit • ${Math.round(rt)} ms` : 'Incorrect target priority');
      finishIfDone(trialIndex + 1);
      return;
    }

    if (exercise.subMode === 'simple' || exercise.subMode === 'go_nogo') {
      resolvedRef.current = trialIndex;
      const rt = now - stimStartRef.current;
      const isNoGo = beaconState === 'nogo';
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
          <div className="border-b border-[#292F3B] bg-[#11141B] px-4 py-2 text-xs text-[#F1F3F7]">
            {exercise.subMode === 'detection'
              ? 'Click the bright blue signal circle, OR press SPACE if no signal is present.'
              : exercise.subMode === 'discrimination'
              ? 'Click the BLUE DIAMOND target (ignore squares and triangles).'
              : 'Click the GREEN CIRCLE target (ignore other shapes/colors).'}
          </div>
          {searchItems.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => handleSearchClick(it)}
              style={{
                left: it.x - 16,
                top: it.y - 16,
                width: 32,
                height: 32,
                backgroundColor: it.color,
                borderRadius: it.shape === 'circle' ? '9999px' : '4px',
                transform: it.shape === 'diamond' ? 'rotate(45deg)' : undefined,
                clipPath:
                  it.shape === 'triangle' ? 'polygon(50% 0%, 0% 100%, 100% 100%)' : undefined,
              }}
              className="absolute transition-transform hover:scale-110"
              aria-label={it.isTarget ? 'Target item' : 'Distractor item'}
            />
          ))}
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
              className={`mx-auto h-20 w-20 rounded-xl border-2 ${
                centralGreen
                  ? 'border-[#35C98B] bg-[#35C98B]/30'
                  : 'border-[#292F3B] bg-[#171B24]'
              }`}
            />
            <p className="mt-4 text-xs text-[#9299A8]">
              Press <strong>J</strong> for Center Green • Press <strong>F</strong> for Peripheral Flash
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
          onPointerDown={() => handleReactionClick(false)}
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
                    onClick={(e) => {
                      e.stopPropagation();
                      playToneHz(880, 0.16);
                    }}
                  >
                    Test Tone
                  </Button>
                </div>
              )}

              <div
                className={`flex h-36 w-36 items-center justify-center rounded-2xl border-4 text-xl font-bold ${
                  beaconState === 'go'
                    ? 'border-[#35C98B] bg-[#35C98B]/30 text-[#35C98B]'
                    : beaconState === 'nogo'
                    ? 'border-[#F16B72] bg-[#F16B72]/30 text-[#F16B72]'
                    : beaconState === 'choice'
                    ? 'border-[#4D8DFF] bg-[#4D8DFF]/25 text-[#F1F3F7]'
                    : 'border-[#292F3B] bg-[#171B24] text-[#9299A8]'
                }`}
              >
                {beaconState === 'wait'
                  ? 'WAIT...'
                  : beaconState === 'go'
                  ? exercise.optionalAudio
                    ? 'TONE!'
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
