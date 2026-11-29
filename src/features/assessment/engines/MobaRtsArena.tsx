import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTrialMetrics,
  makeMetric,
  TrialSummaryInput,
} from '../../../core/analytics-engine/metricCalculator';
import { createSeededRng } from '../../../core/assessment-engine/exerciseRegistry';
import { Badge } from '../../../components/ui';
import {
  CustomCrosshairOverlay,
  HitRipple,
  playTactileSound,
} from '../components/AimVisuals';
import { ArenaProps } from './MouseTaskArena';

const ARENA_W = 860;
const ARENA_H = 480;

export const MobaRtsArena: React.FC<ArenaProps> = ({
  exercise,
  config,
  isPractice,
  recorder,
  playerSettings,
  onComplete,
}) => {
  const rng = useMemo(
    () => createSeededRng(config.seed + (isPractice ? 401 : 0)),
    [config.seed, isPractice]
  );
  const audioOn = playerSettings?.audioEnabled ?? true;
  const isMoba = exercise.subMode === 'moba_kiting';
  const totalTrials = isPractice ? 4 : config.trialCount;

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const crosshairElRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const trialsRef = useRef<TrialSummaryInput[]>([]);
  const [trialIndex, setTrialIndex] = useState(0);
  const [feedback, setFeedback] = useState('Active');
  const [ripples, setRipples] = useState<HitRipple[]>([]);

  // MOBA Orb-walk state
  const [mobaStep, setMobaStep] = useState<'attack' | 'move'>('attack');
  const [enemyPos, setEnemyPos] = useState({ x: 560, y: 220 });
  const [moveZonePos, setMoveZonePos] = useState({ x: 260, y: 260 });
  const [skillshotLaneY, setSkillshotLaneY] = useState<number | null>(null);
  const [playerY, setPlayerY] = useState(240);
  const stepStartRef = useRef(performance.now());

  // RTS Box-select + hotkey + minimap alert ping state
  const [rtsUnits, setRtsUnits] = useState<{ id: number; x: number; y: number }[]>([]);
  const [rtsHotkey, setRtsHotkey] = useState<'Digit1' | 'Digit2' | 'Digit3'>('Digit1');
  const [rtsStage, setRtsStage] = useState<'box' | 'hotkey' | 'ping'>('box');
  const [dragBox, setDragBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const draggingRef = useRef(false);

  const addRipple = (x: number, y: number, kind: HitRipple['kind']) => {
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-4), { id, x, y, kind }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 280);
  };

  const finishIfDone = (nextIdx: number) => {
    if (nextIdx >= totalTrials) {
      if (!completedRef.current) {
        completedRef.current = true;
        const metrics = buildTrialMetrics(trialsRef.current);
        const completedCycles = trialsRef.current.filter((t) => t.correct).length;
        metrics.push(
          makeMetric(
            isMoba ? 'moba_kiting_cycles' : 'rts_macro_cycles',
            isMoba ? 'Kiting Cycles Completed' : 'Macro Cycles Completed',
            completedCycles,
            'count',
            trialsRef.current.length
          )
        );
        onComplete(metrics);
      }
      return true;
    }
    setTrialIndex(nextIdx);
    return false;
  };

  // Spawn MOBA / RTS round
  useEffect(() => {
    const now = performance.now();
    stepStartRef.current = now;
    if (isMoba) {
      setMobaStep('attack');
      setEnemyPos({
        x: 420 + rng() * 320,
        y: 90 + rng() * 300,
      });
      setMoveZonePos({
        x: 110 + rng() * 240,
        y: 110 + rng() * 260,
      });
      setSkillshotLaneY(trialIndex % 2 === 1 ? 100 + Math.floor(rng() * 3) * 130 : null);
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `moba-${trialIndex}`,
        expectedAction: 'atk_then_move',
      });
    } else {
      const nextStage: 'box' | 'ping' = trialIndex % 3 === 2 ? 'ping' : 'box';
      setRtsStage(nextStage);
      const cx = 180 + rng() * 480;
      const cy = 120 + rng() * 240;
      setRtsUnits([
        { id: 1, x: cx - 32, y: cy - 22 },
        { id: 2, x: cx + 24, y: cy - 12 },
        { id: 3, x: cx - 8, y: cy + 28 },
      ]);
      const keys: ('Digit1' | 'Digit2' | 'Digit3')[] = ['Digit1', 'Digit2', 'Digit3'];
      setRtsHotkey(keys[Math.floor(rng() * 3)]);
      setFeedback(
        nextStage === 'ping'
          ? 'MINIMAP ALERT PING — Press SPACE or Click Minimap!'
          : 'Drag box around all 3 BLUE units'
      );
      recorder.record('stimulus_presented', {
        nowMs: now,
        stimulusId: `rts-${trialIndex}`,
        expectedAction: nextStage,
      });
    }

    const timer = window.setTimeout(() => {
      if (completedRef.current || trialsRef.current.length > trialIndex) return;
      trialsRef.current.push({ trialIndex, correct: false, missed: true });
      playTactileSound('miss', audioOn);
      setFeedback('Window expired');
      finishIfDone(trialIndex + 1);
    }, config.responseWindowMs + 900);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, isMoba]);

  // Keyboard listener for MOBA dodge & RTS control-group hotkey
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (completedRef.current || trialsRef.current.length > trialIndex) return;
      if (isMoba) {
        if (e.code === 'KeyW' || e.code === 'ArrowUp') {
          e.preventDefault();
          setPlayerY((y) => Math.max(70, y - 80));
        } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
          e.preventDefault();
          setPlayerY((y) => Math.min(ARENA_H - 70, y + 80));
        }
        return;
      }

      if (rtsStage === 'ping' && e.code === 'Space') {
        e.preventDefault();
        const now = performance.now();
        const rt = now - stepStartRef.current;
        recorder.record('key_down', { nowMs: now, stimulusId: `rts-${trialIndex}`, actualAction: 'Space' });
        trialsRef.current.push({ trialIndex, correct: true, responseTimeMs: rt });
        playTactileSound('bullseye', audioOn);
        setFeedback(`Minimap Alert Ack • ${Math.round(rt)} ms`);
        finishIfDone(trialIndex + 1);
        return;
      }

      if (rtsStage === 'hotkey' && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        const now = performance.now();
        const rt = now - stepStartRef.current;
        recorder.record('key_down', { nowMs: now, stimulusId: `rts-${trialIndex}`, actualAction: e.code });
        const ok = e.code === rtsHotkey;
        trialsRef.current.push({
          trialIndex,
          correct: ok,
          falseAlarm: !ok,
          responseTimeMs: ok ? rt : undefined,
        });
        playTactileSound(ok ? 'hit' : 'miss', audioOn);
        setFeedback(ok ? `Group ${rtsHotkey.replace('Digit', '')} • ${Math.round(rt)} ms` : 'Wrong group key');
        finishIfDone(trialIndex + 1);
      }
    };
    const onGlobalPointerUp = () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        setDragBox(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerup', onGlobalPointerUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerup', onGlobalPointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trialIndex, isMoba, rtsStage, rtsHotkey, audioOn]);

  const lastMoveRecRef = useRef(0);
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(ARENA_W, Math.max(0, e.clientX - rect.left));
    const y = Math.min(ARENA_H, Math.max(0, e.clientY - rect.top));
    if (crosshairElRef.current) {
      crosshairElRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    if (!isMoba && draggingRef.current && dragBox) {
      setDragBox({ ...dragBox, x1: x, y1: y });
    }
    const now = performance.now();
    if (now - lastMoveRecRef.current >= 18) {
      lastMoveRecRef.current = now;
      recorder.record('pointer_move', { nowMs: now, payload: { x, y } });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect || completedRef.current || trialsRef.current.length > trialIndex) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (!isMoba) {
      if (rtsStage === 'ping') {
        // Check click inside bottom-left minimap panel (x: 16..144, y: ARENA_H-116..ARENA_H-16)
        if (x >= 16 && x <= 144 && y >= ARENA_H - 116 && y <= ARENA_H - 16) {
          const now = performance.now();
          const rt = now - stepStartRef.current;
          recorder.record('pointer_down', { nowMs: now, stimulusId: `rts-${trialIndex}`, actualAction: 'minimap_ping' });
          trialsRef.current.push({ trialIndex, correct: true, responseTimeMs: rt });
          addRipple(x, y, 'bullseye');
          playTactileSound('bullseye', audioOn);
          setFeedback(`Minimap Alert Clicked • ${Math.round(rt)} ms`);
          finishIfDone(trialIndex + 1);
        }
        return;
      }
      if (rtsStage === 'box') {
        draggingRef.current = true;
        setDragBox({ x0: x, y0: y, x1: x, y1: y });
      }
      return;
    }

    if (mobaStep === 'attack') {
      const hitEnemy = Math.hypot(x - enemyPos.x, y - enemyPos.y) <= config.targetSizePx / 2 + 6;
      const now = performance.now();
      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `moba-${trialIndex}`,
        actualAction: hitEnemy ? 'atk_hit' : 'atk_miss',
        payload: { x, y },
      });
      if (hitEnemy) {
        addRipple(x, y, 'bullseye');
        playTactileSound('hit', audioOn);
        setMobaStep('move');
        setFeedback('Attack landed -> Click BLUE Move Zone!');
      } else {
        addRipple(x, y, 'miss');
        playTactileSound('miss', audioOn);
        trialsRef.current.push({ trialIndex, correct: false, falseAlarm: true });
        setFeedback('Missed attack click');
        finishIfDone(trialIndex + 1);
      }
    } else {
      const now = performance.now();
      const inMove = Math.hypot(x - moveZonePos.x, y - moveZonePos.y) <= 44;
      const skillshotHit =
        skillshotLaneY !== null && Math.abs(playerY - skillshotLaneY) < 42;
      const rt = now - stepStartRef.current;
      const ok = inMove && !skillshotHit;
      recorder.record('pointer_down', {
        nowMs: now,
        stimulusId: `moba-${trialIndex}`,
        actualAction: ok ? 'kite_ok' : 'kite_fail',
        payload: { x, y, rt },
      });
      addRipple(x, y, ok ? 'hit' : 'miss');
      playTactileSound(ok ? 'bullseye' : 'miss', audioOn);
      trialsRef.current.push({
        trialIndex,
        correct: ok,
        falseAlarm: !ok,
        responseTimeMs: ok ? rt : undefined,
      });
      setFeedback(
        skillshotHit
          ? 'Hit by skillshot! Use W/S to dodge'
          : ok
          ? `Kite cycle • ${Math.round(rt)} ms`
          : 'Clicked outside move zone'
      );
      finishIfDone(trialIndex + 1);
    }
  };

  const handlePointerUp = () => {
    if (isMoba || !draggingRef.current || !dragBox) return;
    draggingRef.current = false;
    const minX = Math.min(dragBox.x0, dragBox.x1);
    const maxX = Math.max(dragBox.x0, dragBox.x1);
    const minY = Math.min(dragBox.y0, dragBox.y1);
    const maxY = Math.max(dragBox.y0, dragBox.y1);
    setDragBox(null);

    const allCaptured = rtsUnits.every(
      (u) => u.x >= minX && u.x <= maxX && u.y >= minY && u.y <= maxY
    );
    if (allCaptured) {
      playTactileSound('hit', audioOn);
      setRtsStage('hotkey');
      setFeedback(`Units selected -> Press Key ${rtsHotkey.replace('Digit', '')}!`);
    } else {
      playTactileSound('miss', audioOn);
      setFeedback('Box missed units — drag around all 3 blue units');
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="mb-3 flex w-full max-w-[860px] items-center justify-between text-xs text-[#9299A8]">
        <div className="flex items-center gap-2">
          <Badge tone="purple">{isMoba ? 'MOBA ORB-WALK' : 'RTS MACRO'}</Badge>
          <span className="font-medium text-[#F1F3F7]">{exercise.name}</span>
        </div>
        <span className="tabular-nums">
          Cycle {Math.min(trialIndex + 1, totalTrials)} / {totalTrials}
        </span>
        <span className="text-[#7AAEFF]">{feedback}</span>
      </div>

      <div
        ref={arenaRef}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        style={{ width: ARENA_W, height: ARENA_H }}
        className="relative cursor-none select-none overflow-hidden rounded-xl border border-[#292F3B] bg-[#0B0D12]"
      >
        <CustomCrosshairOverlay
          ref={crosshairElRef}
          styleType={playerSettings?.crosshairStyle ?? 'cross_dot'}
          color={playerSettings?.crosshairColor ?? '#35C98B'}
          size={playerSettings?.crosshairSize ?? 14}
        />

        {ripples.map((r) => (
          <div
            key={r.id}
            style={{ left: r.x - 14, top: r.y - 14 }}
            className={`pointer-events-none absolute h-7 w-7 animate-ping rounded-full border-2 ${
              r.kind === 'miss' ? 'border-[#F16B72]' : 'border-[#35C98B]'
            }`}
          />
        ))}

        {isMoba && (
          <>
            {skillshotLaneY !== null && (
              <div
                style={{ top: skillshotLaneY - 28, height: 56 }}
                className="pointer-events-none absolute left-0 right-0 flex items-center justify-center border-y border-[#E7AC50] bg-[#E7AC50]/20 text-xs font-bold text-[#E7AC50]"
              >
                INCOMING SKILLSHOT — DODGE WITH W / S!
              </div>
            )}

            {/* Player marker */}
            <div
              style={{ left: 72, top: playerY - 18 }}
              className="pointer-events-none absolute flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#35C98B] bg-[#35C98B]/25 text-[10px] font-bold text-[#35C98B]"
            >
              YOU
            </div>

            {/* Enemy Target */}
            <div
              style={{
                left: enemyPos.x - config.targetSizePx / 2,
                top: enemyPos.y - config.targetSizePx / 2,
                width: config.targetSizePx,
                height: config.targetSizePx,
              }}
              className={`pointer-events-none absolute flex items-center justify-center rounded-full border-2 text-[10px] font-bold ${
                mobaStep === 'attack'
                  ? 'border-[#F16B72] bg-[#F16B72]/35 text-[#F1F3F7] shadow-[0_0_16px_rgba(241,107,114,0.5)]'
                  : 'border-[#292F3B] bg-[#171B24] text-[#9299A8]'
              }`}
            >
              ATK
            </div>

            {/* Ground Move Zone */}
            <div
              style={{ left: moveZonePos.x - 36, top: moveZonePos.y - 36, width: 72, height: 72 }}
              className={`pointer-events-none absolute flex items-center justify-center rounded-full border-2 border-dashed text-[10px] font-bold ${
                mobaStep === 'move'
                  ? 'border-[#4D8DFF] bg-[#4D8DFF]/25 text-[#7AAEFF]'
                  : 'border-[#292F3B] text-[#9299A8]'
              }`}
            >
              MOVE
            </div>
          </>
        )}

        {!isMoba && (
          <>
            <div className="pointer-events-none absolute left-4 top-3">
              <Badge
                tone={
                  rtsStage === 'ping' ? 'amber' : rtsStage === 'box' ? 'blue' : 'purple'
                }
              >
                {rtsStage === 'ping'
                  ? 'MINIMAP ALERT PING: Press SPACE or Click Radar!'
                  : rtsStage === 'box'
                  ? 'STEP 1: Drag box around all 3 BLUE units'
                  : `STEP 2: Press Control Group Key [${rtsHotkey.replace('Digit', '')}]`}
              </Badge>
            </div>
            {rtsStage !== 'ping' &&
              rtsUnits.map((u) => (
                <div
                  key={u.id}
                  style={{ left: u.x - 12, top: u.y - 12, width: 24, height: 24 }}
                  className="pointer-events-none absolute rounded-md border-2 border-[#4D8DFF] bg-[#4D8DFF]/30"
                />
              ))}
            <div
              style={{ left: 16, bottom: 16, width: 128, height: 100 }}
              className={`pointer-events-none absolute flex items-center justify-center rounded-lg border-2 text-[10px] font-bold ${
                rtsStage === 'ping'
                  ? 'animate-pulse border-[#E7AC50] bg-[#E7AC50]/25 text-[#E7AC50]'
                  : 'border-[#292F3B] bg-[#11141B]/90 text-[#9299A8]'
              }`}
            >
              {rtsStage === 'ping' ? 'ALERT PING (SPACE)' : 'MINIMAP RADAR'}
            </div>
            {dragBox && (
              <div
                style={{
                  left: Math.min(dragBox.x0, dragBox.x1),
                  top: Math.min(dragBox.y0, dragBox.y1),
                  width: Math.abs(dragBox.x1 - dragBox.x0),
                  height: Math.abs(dragBox.y1 - dragBox.y0),
                }}
                className="pointer-events-none absolute border border-[#35C98B] bg-[#35C98B]/15"
              />
            )}
          </>
        )}
      </div>
    </div>
  );
};
