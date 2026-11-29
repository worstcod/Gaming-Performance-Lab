import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Play, RotateCcw, ShieldAlert, Target } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Badge, Button, Card, EmptyState, MetricTile, SectionHeader, TestInfoTooltip } from '../../components/ui';
import { IS_WEB_DEMO } from '../../services/gplClient';
import { playTactileSound, TARGET_THEME_COLORS } from '../assessment/components/AimVisuals';
import { makeMetric, median, roundTo } from '../../core/analytics-engine/metricCalculator';
import { CalculatedMetric } from '../../types/models';

type GameSensPreset = 'valorant' | 'cs2' | 'apex' | 'overwatch';
type Mode3D = 'range3d_gridshot' | 'range3d_tracking' | 'range3d_microflick';

const GAME_YAW_DEG_PER_COUNT: Record<GameSensPreset, { label: string; yaw: number }> = {
  valorant: { label: 'Valorant', yaw: 0.07 },
  cs2: { label: 'CS2 / Source', yaw: 0.022 },
  apex: { label: 'Apex Legends', yaw: 0.022 },
  overwatch: { label: 'Overwatch 2', yaw: 0.0066 },
};

const MODE_INFO: Record<
  Mode3D,
  { name: string; desc: string; checks: string; howToDo: string[]; durationSec: number }
> = {
  range3d_gridshot: {
    name: '3D Target Switching (Gridshot)',
    desc: '3 simultaneous 3D spheres distributed across yaw, pitch, and depth. Chain shots without returning to center.',
    checks: '3D camera accuracy %, median acquisition time (ms), angular offset (°), and hits/sec at your configured cm/360°.',
    howToDo: [
      'Move your mouse to rotate the 3D camera onto each glowing sphere.',
      'Left-click to shoot and immediately switch to the next sphere.',
      'Press ESC anytime to unlock your cursor and save or resume.',
    ],
    durationSec: 30,
  },
  range3d_tracking: {
    name: '3D Strafing Sphere Tracking',
    desc: 'Continuous 3D strafing target moving laterally and in depth. Measures 3D lock-on % and angular tracking error (°).',
    checks: '3D Lock-On Time (%) inside the sphere cone and Mean 3D Angular Error (°) under depth & lateral strafing.',
    howToDo: [
      'Follow the moving 3D sphere smoothly with your camera crosshair without clicking.',
      'Keep the sphere glowing green (locked) for as long as possible.',
      'Press ESC anytime to unlock your cursor and save or resume.',
    ],
    durationSec: 25,
  },
  range3d_microflick: {
    name: '3D Head-Level Micro-Flick',
    desc: 'Single targets spawning near horizon head-height with subtle elevation shifts to train horizontal crosshair placement.',
    checks: 'Horizontal flick accuracy %, micro-correction acquisition time (ms), and angular precision (°).',
    howToDo: [
      'Hold crosshair near horizon head-height and micro-flick cleanly onto each spawning sphere.',
      'Left-click to confirm each shot; avoid rushing misses.',
      'Press ESC anytime to unlock your cursor and save or resume.',
    ],
    durationSec: 30,
  },
};

interface Target3D {
  id: number;
  yawDeg: number;
  pitchDeg: number;
  distM: number;
  radiusM: number;
  spawnedAtMs: number;
}

const CANVAS_W = 900;
const CANVAS_H = 500;

export const Range3DPage: React.FC = () => {
  const { activePlayer, latestDevice, trainingSessions, finalizeTrainingSession } = useApp();

  const [gamePreset, setGamePreset] = useState<GameSensPreset>('valorant');
  const [dpi, setDpi] = useState<number>(latestDevice?.mouse.userEnteredDpi ?? 800);
  const [sens, setSens] = useState<number>(latestDevice?.mouse.inGameSensitivity ?? 0.35);
  const [fovDeg, setFovDeg] = useState<number>(103);
  const [mode, setMode] = useState<Mode3D>('range3d_gridshot');
  const [aimControlMode, setAimControlMode] = useState<'pointer_lock' | 'unlocked_aim'>(
    'pointer_lock'
  );

  const [runState, setRunState] = useState<'setup' | 'active' | 'paused_unlocked' | 'completed'>('setup');
  const [timeLeftSec, setTimeLeftSec] = useState(30);
  const [hudStats, setHudStats] = useState({ hits: 0, shots: 0, lockPct: 100, streak: 0 });
  const [completedMetrics, setCompletedMetrics] = useState<CalculatedMetric[]>([]);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const pointerLockedRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef({ yawDeg: 0, pitchDeg: 0 });
  const targetsRef = useRef<Target3D[]>([]);
  const finishingRef = useRef(false);
  const lastSecondShownRef = useRef(-1);
  const lastHudUpdateRef = useRef(0);
  const hitMarkerRef = useRef<{ untilMs: number; kind: 'hit' | 'miss' }>({
    untilMs: 0,
    kind: 'hit',
  });
  const statsRef = useRef({
    hits: 0,
    shots: 0,
    streak: 0,
    acqTimesMs: [] as number[],
    angularErrorsDeg: [] as number[],
    trackFramesTotal: 0,
    trackFramesLocked: 0,
    trackAngErrors: [] as number[],
    startedAtIso: '',
    startPerfMs: 0,
  });

  const yawConst = GAME_YAW_DEG_PER_COUNT[gamePreset].yaw;
  const cmPer360 = useMemo(() => {
    const countsPer360 = 360 / Math.max(0.0001, sens * yawConst);
    return roundTo((countsPer360 / Math.max(100, dpi)) * 2.54, 1);
  }, [dpi, sens, yawConst]);
  const eDpi = roundTo(dpi * sens, 1);

  const audioOn = activePlayer?.settings.audioEnabled ?? true;
  const theme = TARGET_THEME_COLORS[activePlayer?.settings.targetColorTheme ?? 'cyan'];

  const range3dHistory = useMemo(
    () => trainingSessions.filter((s) => s.exerciseId.startsWith('range3d_')),
    [trainingSessions]
  );

  const spawnTarget3D = (id: number, targetMode: Mode3D): Target3D => {
    const isMicro = targetMode === 'range3d_microflick';
    const yawRange = isMicro ? 22 : 34;
    const pitchRange = isMicro ? 5 : 14;
    return {
      id,
      yawDeg: (Math.random() - 0.5) * 2 * yawRange,
      pitchDeg: (Math.random() - 0.5) * 2 * pitchRange,
      distM: isMicro ? 16 + Math.random() * 6 : 12 + Math.random() * 12,
      radiusM: isMicro ? 0.55 : 0.8,
      spawnedAtMs: performance.now(),
    };
  };

  const requestCanvasPointerLock = () => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.requestPointerLock) return;
    try {
      const maybePromise = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          setLockNotice('Click inside the 3D Range canvas to lock your mouse cursor.');
        });
      }
    } catch {
      setLockNotice('Click inside the 3D Range canvas to lock your mouse cursor.');
    }
  };

  const begin3DSession = () => {
    finishingRef.current = false;
    lastSecondShownRef.current = MODE_INFO[mode].durationSec;
    lastHudUpdateRef.current = 0;
    setLockNotice(null);
    cameraRef.current = { yawDeg: 0, pitchDeg: 0 };
    const nowIso = new Date().toISOString();
    const nowPerf = performance.now();
    statsRef.current = {
      hits: 0,
      shots: 0,
      streak: 0,
      acqTimesMs: [],
      angularErrorsDeg: [],
      trackFramesTotal: 0,
      trackFramesLocked: 0,
      trackAngErrors: [],
      startedAtIso: nowIso,
      startPerfMs: nowPerf,
    };

    if (mode === 'range3d_gridshot') {
      targetsRef.current = [
        spawnTarget3D(1, mode),
        spawnTarget3D(2, mode),
        spawnTarget3D(3, mode),
      ];
    } else if (mode === 'range3d_microflick') {
      targetsRef.current = [spawnTarget3D(1, mode)];
    } else {
      targetsRef.current = [
        { id: 1, yawDeg: 0, pitchDeg: 0, distM: 16, radiusM: 0.9, spawnedAtMs: nowPerf },
      ];
    }

    setCompletedMetrics([]);
    setHudStats({ hits: 0, shots: 0, lockPct: 100, streak: 0 });
    setTimeLeftSec(MODE_INFO[mode].durationSec);
    pointerLockedRef.current = false;
    setRunState('active');
    if (aimControlMode === 'pointer_lock') {
      requestCanvasPointerLock();
    }
  };

  const finish3DSession = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    if (document.pointerLockElement === canvasRef.current) {
      document.exitPointerLock?.();
    }
    const st = statsRef.current;
    const durSec = MODE_INFO[mode].durationSec;
    const metrics: CalculatedMetric[] = [];

    if (mode === 'range3d_tracking') {
      const lockPct =
        st.trackFramesTotal > 0 ? (st.trackFramesLocked / st.trackFramesTotal) * 100 : 0;
      const meanAng =
        st.trackAngErrors.length > 0
          ? st.trackAngErrors.reduce((a, b) => a + b, 0) / st.trackAngErrors.length
          : 0;
      metrics.push(
        makeMetric('time_in_zone_pct', '3D Lock-On Time', lockPct, '%', st.trackFramesTotal),
        makeMetric('angular_error_deg', 'Mean 3D Angular Error', meanAng, '°', st.trackAngErrors.length)
      );
    } else {
      const acc = st.shots > 0 ? (st.hits / st.shots) * 100 : 0;
      const medAcq = st.acqTimesMs.length > 0 ? median(st.acqTimesMs) : 0;
      const meanAng =
        st.angularErrorsDeg.length > 0
          ? st.angularErrorsDeg.reduce((a, b) => a + b, 0) / st.angularErrorsDeg.length
          : 0;
      metrics.push(
        makeMetric('accuracy_pct', '3D Accuracy', acc, '%', st.shots),
        makeMetric('median_rt_ms', 'Median 3D Acquisition', medAcq, 'ms', st.acqTimesMs.length, st.acqTimesMs.length > 0),
        makeMetric('angular_error_deg', 'Mean Angular Offset', meanAng, '°', st.angularErrorsDeg.length),
        makeMetric('shots_per_sec', 'Hits / Second', st.hits / durSec, 'hits/s', st.hits)
      );
    }
    metrics.push(makeMetric('cm_per_360', 'Configured cm / 360°', cmPer360, 'cm', 1));

    setCompletedMetrics(metrics);
    setRunState('completed');

    if (activePlayer) {
      await finalizeTrainingSession({
        exerciseId: mode,
        domain: 'mouse',
        trainingPlanId: null,
        difficultyLevel: Math.min(10, Math.max(1, Math.round(eDpi / 80))),
        startedAt: st.startedAtIso,
        status: 'completed',
        metrics,
      });
    }
  };

  // Pointer lock + mouse-look + 3D rendering loop
  useEffect(() => {
    if (runState !== 'active') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalMs = MODE_INFO[mode].durationSec * 1000;
    let rafId = 0;

    const onPointerLockChange = () => {
      if (document.pointerLockElement === canvas) {
        pointerLockedRef.current = true;
        setLockNotice(null);
      } else {
        const wasLocked = pointerLockedRef.current;
        pointerLockedRef.current = false;
        if (wasLocked && !finishingRef.current && runState === 'active') {
          setRunState('paused_unlocked');
        }
      }
    };

    const onPointerLockError = () => {
      pointerLockedRef.current = false;
      setLockNotice('Pointer Lock unavailable — using Unlocked 3D Aim mode automatically.');
    };

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement === canvas) {
        cameraRef.current.yawDeg += e.movementX * sens * yawConst;
        cameraRef.current.pitchDeg = Math.max(
          -45,
          Math.min(45, cameraRef.current.pitchDeg - e.movementY * sens * yawConst)
        );
        return;
      }
      // Unlocked 3D Aim fallback (works cleanly even if OS/driver declines Pointer Lock)
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const nx = (e.clientX - rect.left) / rect.width - 0.5; // -0.5 .. +0.5
        const ny = 0.5 - (e.clientY - rect.top) / rect.height; // -0.5 .. +0.5
        const sensScale = Math.max(0.6, Math.min(2.2, (dpi * sens) / 280));
        cameraRef.current.yawDeg = nx * fovDeg * 1.15 * sensScale;
        cameraRef.current.pitchDeg = Math.max(
          -40,
          Math.min(40, ny * fovDeg * (CANVAS_H / CANVAS_W) * 1.15 * sensScale)
        );
      }
    };

    const onMouseDown = () => {
      if (aimControlMode === 'pointer_lock' && document.pointerLockElement !== canvas) {
        // Attempt pointer lock, but also allow firing immediately if fallback is active
        requestCanvasPointerLock();
      }
      if (mode === 'range3d_tracking') return;

      const cam = cameraRef.current;
      statsRef.current.shots += 1;

      let bestTargetIdx = -1;
      let bestAngErr = 999;

      targetsRef.current.forEach((t, idx) => {
        const dYaw = t.yawDeg - cam.yawDeg;
        const dPitch = t.pitchDeg - cam.pitchDeg;
        const angErr = Math.hypot(dYaw, dPitch);
        const targetAngRadiusDeg = (Math.atan2(t.radiusM, t.distM) * 180) / Math.PI;
        if (angErr <= targetAngRadiusDeg && angErr < bestAngErr) {
          bestAngErr = angErr;
          bestTargetIdx = idx;
        } else if (bestTargetIdx === -1 && angErr < bestAngErr) {
          bestAngErr = angErr;
        }
      });

      if (bestAngErr < 90) {
        statsRef.current.angularErrorsDeg.push(bestAngErr);
      }

      if (bestTargetIdx >= 0) {
        const hitTarget = targetsRef.current[bestTargetIdx];
        const acqMs = performance.now() - hitTarget.spawnedAtMs;
        statsRef.current.hits += 1;
        statsRef.current.streak += 1;
        statsRef.current.acqTimesMs.push(acqMs);
        hitMarkerRef.current = { untilMs: performance.now() + 160, kind: 'hit' };
        playTactileSound(bestAngErr < 0.7 ? 'bullseye' : 'hit', audioOn);
        targetsRef.current[bestTargetIdx] = spawnTarget3D(Date.now() + bestTargetIdx, mode);
      } else {
        statsRef.current.streak = 0;
        hitMarkerRef.current = { untilMs: performance.now() + 140, kind: 'miss' };
        playTactileSound('miss', audioOn);
      }

      setHudStats({
        hits: statsRef.current.hits,
        shots: statsRef.current.shots,
        lockPct: 100,
        streak: statsRef.current.streak,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !finishingRef.current) {
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
        setRunState('paused_unlocked');
      }
    };

    const lockCheckTimer = window.setTimeout(() => {
      if (
        aimControlMode === 'pointer_lock' &&
        document.pointerLockElement !== canvas &&
        !finishingRef.current
      ) {
        setLockNotice('Unlocked 3D Aim active (click canvas to lock cursor, ESC to pause/save)');
      }
    }, 280);

    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mousedown', onMouseDown);

    const focalPx = (CANVAS_W / 2) / Math.tan(((fovDeg / 2) * Math.PI) / 180);

    const renderFrame = (now: number) => {
      const elapsed = now - statsRef.current.startPerfMs;
      const rem = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      if (rem !== lastSecondShownRef.current) {
        lastSecondShownRef.current = rem;
        setTimeLeftSec(rem);
      }

      if (elapsed >= totalMs) {
        void finish3DSession();
        return;
      }

      const cam = cameraRef.current;

      // Update 3D strafing sphere in tracking mode
      if (mode === 'range3d_tracking' && targetsRef.current[0]) {
        const tSec = elapsed / 1000;
        const tgt = targetsRef.current[0];
        tgt.yawDeg = Math.sin(tSec * 1.45) * 20 + Math.cos(tSec * 2.6) * 5;
        tgt.pitchDeg = Math.sin(tSec * 1.1) * 5;
        tgt.distM = 15 + Math.cos(tSec * 0.9) * 3;

        const angErr = Math.hypot(tgt.yawDeg - cam.yawDeg, tgt.pitchDeg - cam.pitchDeg);
        const coneDeg = (Math.atan2(tgt.radiusM, tgt.distM) * 180) / Math.PI;
        statsRef.current.trackFramesTotal += 1;
        statsRef.current.trackAngErrors.push(angErr);
        if (angErr <= coneDeg) {
          statsRef.current.trackFramesLocked += 1;
        }
        if (now - lastHudUpdateRef.current > 120) {
          lastHudUpdateRef.current = now;
          setHudStats({
            hits: statsRef.current.trackFramesLocked,
            shots: statsRef.current.trackFramesTotal,
            lockPct: Math.round(
              (statsRef.current.trackFramesLocked / Math.max(1, statsRef.current.trackFramesTotal)) *
                100
            ),
            streak: 0,
          });
        }
      }

      // Draw 3D range environment
      ctx.fillStyle = '#090B10';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const horizonY = CANVAS_H / 2 + Math.tan((cam.pitchDeg * Math.PI) / 180) * focalPx;

      // Sky & floor split
      ctx.fillStyle = '#0D111A';
      ctx.fillRect(0, 0, CANVAS_W, Math.max(0, Math.min(CANVAS_H, horizonY)));
      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(0, Math.max(0, Math.min(CANVAS_H, horizonY)), CANVAS_W, CANVAS_H);

      // Perspective yaw reference grid lines every 15 deg
      ctx.strokeStyle = '#1D2330';
      ctx.lineWidth = 1;
      for (let yawLine = -90; yawLine <= 90; yawLine += 15) {
        const relYaw = ((yawLine - cam.yawDeg) * Math.PI) / 180;
        if (Math.abs(relYaw) > Math.PI / 2.1) continue;
        const sx = CANVAS_W / 2 + Math.tan(relYaw) * focalPx;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, CANVAS_H);
        ctx.stroke();
      }
      // Horizon line
      ctx.strokeStyle = '#292F3B';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(CANVAS_W, horizonY);
      ctx.stroke();

      // Project & sort 3D spheres back-to-front
      const sorted = [...targetsRef.current].sort((a, b) => b.distM - a.distM);
      for (const tgt of sorted) {
        const relYawRad = ((tgt.yawDeg - cam.yawDeg) * Math.PI) / 180;
        const relPitchRad = ((tgt.pitchDeg - cam.pitchDeg) * Math.PI) / 180;
        if (Math.abs(relYawRad) > Math.PI / 2.2) continue;

        const screenX = CANVAS_W / 2 + Math.tan(relYawRad) * focalPx;
        const screenY = CANVAS_H / 2 - Math.tan(relPitchRad - 0) * focalPx;
        const screenR = Math.max(6, (tgt.radiusM / tgt.distM) * focalPx);

        const angErr = Math.hypot(tgt.yawDeg - cam.yawDeg, tgt.pitchDeg - cam.pitchDeg);
        const coneDeg = (Math.atan2(tgt.radiusM, tgt.distM) * 180) / Math.PI;
        const locked = angErr <= coneDeg;

        const grad = ctx.createRadialGradient(
          screenX - screenR * 0.3,
          screenY - screenR * 0.3,
          screenR * 0.12,
          screenX,
          screenY,
          screenR
        );
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.35, locked ? '#35C98B' : theme.border);
        grad.addColorStop(1, '#11141B');

        ctx.beginPath();
        ctx.arc(screenX, screenY, screenR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = locked ? '#35C98B' : theme.border;
        ctx.stroke();
      }

      // Draw fixed center FPS crosshair
      const chColor = activePlayer?.settings.crosshairColor ?? '#35C98B';
      const chSize = activePlayer?.settings.crosshairSize ?? 14;
      const cx = CANVAS_W / 2;
      const cy = CANVAS_H / 2;
      const arm = Math.max(4, Math.round(chSize * 0.4));
      ctx.strokeStyle = chColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - arm - 3, cy);
      ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy);
      ctx.lineTo(cx + arm + 3, cy);
      ctx.moveTo(cx, cy - arm - 3);
      ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3);
      ctx.lineTo(cx, cy + arm + 3);
      ctx.stroke();
      ctx.fillStyle = chColor;
      ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);

      // Draw brief diagonal X hit-marker on shot
      if (now < hitMarkerRef.current.untilMs) {
        ctx.strokeStyle = hitMarkerRef.current.kind === 'hit' ? '#35C98B' : '#F16B72';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy - 10);
        ctx.lineTo(cx - 4, cy - 4);
        ctx.moveTo(cx + 10, cy - 10);
        ctx.lineTo(cx + 4, cy - 4);
        ctx.moveTo(cx - 10, cy + 10);
        ctx.lineTo(cx - 4, cy + 4);
        ctx.moveTo(cx + 10, cy + 10);
        ctx.lineTo(cx + 4, cy + 4);
        ctx.stroke();
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(lockCheckTimer);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('mousedown', onMouseDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runState, mode, sens, yawConst, fovDeg, dpi, aimControlMode, audioOn, theme]);

  if (!activePlayer) {
    return (
      <EmptyState
        title="No Active Player Profile"
        description="Create or select a local player profile to enter the 3D FPS Pointer-Lock Range."
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="3D FPS Range (Pointer-Lock & Real Sensitivity)"
        subtitle="Dedicated 3D camera-rotation range isolated from 2D cursor-space assessments. Uses raw mouse counts + game-accurate cm/360°."
      />

      {IS_WEB_DEMO && (
        <div className="rounded-xl border border-[#E7AC50]/40 bg-[#E7AC50]/10 px-4 py-3 text-xs text-[#F1F3F7]">
          <strong className="text-[#E7AC50]">Desktop App Recommended for True 3D Precision: </strong>
          Browser tabs show Pointer-Lock exit prompts, can be affected by browser extensions/compositing, and store demo runs only in browser <code>localStorage</code>. For clean low-overhead FPS mouse-look and permanent SQLite tracking, run this in the Windows Desktop App.
        </div>
      )}

      {/* Sensitivity & Mode Config */}
      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-6 items-end">
          <div>
            <label className="block text-xs text-[#9299A8]">Game Yaw Preset</label>
            <select
              value={gamePreset}
              onChange={(e) => setGamePreset(e.target.value as GameSensPreset)}
              className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm text-[#F1F3F7]"
            >
              {Object.entries(GAME_YAW_DEG_PER_COUNT).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label} ({v.yaw}°)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#9299A8]">Mouse DPI</label>
            <input
              type="number"
              min={100}
              max={30000}
              value={dpi}
              onChange={(e) => setDpi(Number(e.target.value) || 800)}
              className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm tabular-nums text-[#F1F3F7]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9299A8]">In-Game Sensitivity</label>
            <input
              type="number"
              step="0.01"
              min={0.01}
              max={50}
              value={sens}
              onChange={(e) => setSens(Number(e.target.value) || 0.35)}
              className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm tabular-nums text-[#F1F3F7]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9299A8]">Horizontal FOV (°)</label>
            <input
              type="number"
              min={70}
              max={120}
              value={fovDeg}
              onChange={(e) => setFovDeg(Number(e.target.value) || 103)}
              className="mt-1 w-full rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-sm tabular-nums text-[#F1F3F7]"
            />
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-xs">
            <div className="text-[#9299A8]">cm / 360°</div>
            <div className="font-semibold tabular-nums text-[#4D8DFF]">{cmPer360} cm</div>
          </div>
          <div className="rounded-lg border border-[#292F3B] bg-[#11141B] px-3 py-2 text-xs">
            <div className="text-[#9299A8]">Effective eDPI</div>
            <div className="font-semibold tabular-nums text-[#35C98B]">{eDpi}</div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#292F3B] pt-3 text-xs">
          <span className="text-[#9299A8]">
            Camera Input Mode:
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={aimControlMode === 'pointer_lock' ? 'primary' : 'secondary'}
              onClick={() => setAimControlMode('pointer_lock')}
            >
              Pointer Lock (True FPS Mouse-Look)
            </Button>
            <Button
              size="sm"
              variant={aimControlMode === 'unlocked_aim' ? 'primary' : 'secondary'}
              onClick={() => setAimControlMode('unlocked_aim')}
            >
              Unlocked 3D Aim (Free Cursor)
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {(Object.keys(MODE_INFO) as Mode3D[]).map((m) => (
            <div
              key={m}
              role="button"
              tabIndex={0}
              onClick={() => setMode(m)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setMode(m);
                }
              }}
              className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors ${
                mode === m
                  ? 'border-[#4D8DFF] bg-[#4D8DFF]/15'
                  : 'border-[#292F3B] bg-[#11141B] hover:border-[#4D8DFF]/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm text-[#F1F3F7]">
                  <Target className="h-4 w-4 shrink-0 text-[#4D8DFF]" />
                  <span>{MODE_INFO[m].name}</span>
                </div>
                <TestInfoTooltip
                  title={MODE_INFO[m].name}
                  about={MODE_INFO[m].desc}
                  checks={MODE_INFO[m].checks}
                  howToDo={MODE_INFO[m].howToDo}
                />
              </div>
              <p className="mt-1 text-xs text-[#9299A8]">{MODE_INFO[m].desc}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* 3D Canvas Arena */}
      <Card className="flex flex-col items-center">
        <div className="mb-3 flex w-full max-w-[900px] items-center justify-between text-xs text-[#9299A8]">
          <div className="flex items-center gap-2">
            <Badge tone="purple">3D POINTER-LOCK CAMERA</Badge>
            <span>{MODE_INFO[mode].name}</span>
          </div>
          <div className="flex items-center gap-4 tabular-nums">
            {mode === 'range3d_tracking' ? (
              <span className="text-[#35C98B]">3D Lock: {hudStats.lockPct}%</span>
            ) : (
              <>
                <span>Hits: {hudStats.hits}/{hudStats.shots}</span>
                <span className="text-[#E7AC50]">Streak: {hudStats.streak}</span>
              </>
            )}
            <span>Time: {timeLeftSec}s</span>
          </div>
          <div className="flex items-center gap-2">
            {runState === 'active' && (
              <Badge tone="neutral">Press ESC to Unlock / Save</Badge>
            )}
            <TestInfoTooltip
              title={MODE_INFO[mode].name}
              about={MODE_INFO[mode].desc}
              checks={MODE_INFO[mode].checks}
              howToDo={MODE_INFO[mode].howToDo}
            />
          </div>
        </div>

        <div className="relative">
          {lockNotice && runState === 'active' && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-lg border border-[#E7AC50]/50 bg-[#171B24]/95 px-4 py-1.5 text-xs text-[#E7AC50]">
              {lockNotice}
            </div>
          )}
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            tabIndex={0}
            className={`rounded-xl border border-[#292F3B] bg-[#090B10] focus:outline-none ${
              runState === 'active' ? 'cursor-none' : ''
            }`}
          />

          {runState === 'setup' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0D12]/90 p-6 text-center">
              <Crosshair className="h-10 w-10 text-[#4D8DFF]" />
              <h3 className="mt-3 text-lg font-semibold text-[#F1F3F7]">
                {MODE_INFO[mode].name}
              </h3>
              <p className="mt-1 max-w-md text-xs text-[#9299A8]">
                Clicking Start engages Pointer Lock so mouse movement rotates the 3D camera at{' '}
                <strong>{cmPer360} cm/360°</strong>. Press <strong>ESC</strong> anytime to unlock cursor.
              </p>
              <Button className="mt-5" onClick={begin3DSession}>
                <Play className="h-4 w-4" />
                Enter 3D Pointer-Lock Range
              </Button>
            </div>
          )}

          {runState === 'paused_unlocked' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0D12]/90 p-6 text-center">
              <ShieldAlert className="h-9 w-9 text-[#E7AC50]" />
              <h3 className="mt-2 text-base font-semibold text-[#F1F3F7]">
                Pointer Lock Released
              </h3>
              <p className="mt-1 text-xs text-[#9299A8]">
                Click Resume to re-lock mouse look, or Finish to save current telemetry.
              </p>
              <div className="mt-4 flex gap-3">
                <Button
                  onClick={() => {
                    setLockNotice(null);
                    setRunState('active');
                    requestCanvasPointerLock();
                  }}
                >
                  Resume 3D Lock
                </Button>
                <Button variant="secondary" onClick={() => void finish3DSession()}>
                  Save & Finish
                </Button>
              </div>
            </div>
          )}

          {runState === 'completed' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0D12]/95 p-6">
              <h3 className="text-lg font-semibold text-[#35C98B]">3D Range Run Saved</h3>
              <div className="mt-4 grid w-full max-w-2xl grid-cols-2 gap-3 md:grid-cols-4">
                {completedMetrics.map((m) => (
                  <MetricTile
                    key={m.name}
                    label={m.label}
                    value={m.valid ? m.value : 'N/A'}
                    unit={m.valid ? m.unit : ''}
                    tone="blue"
                  />
                ))}
              </div>
              <Button className="mt-5" onClick={begin3DSession}>
                <RotateCcw className="h-4 w-4" />
                Run Again
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Dedicated 3D Session History */}
      <Card>
        <h3 className="mb-3 text-base font-semibold text-[#F1F3F7]">
          3D Range Session History ({range3dHistory.length})
        </h3>
        {range3dHistory.length === 0 ? (
          <p className="text-xs text-[#9299A8]">No 3D Range sessions completed yet.</p>
        ) : (
          <div className="space-y-2">
            {range3dHistory.slice(0, 8).map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#292F3B] bg-[#11141B] px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#F1F3F7]">
                    {MODE_INFO[s.exerciseId as Mode3D]?.name ?? s.exerciseId}
                  </span>
                  <span className="ml-2 text-[#9299A8]">
                    {new Date(s.startedAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 tabular-nums">
                  {s.metrics.map((m) => (
                    <Badge key={m.name} tone="neutral">
                      {m.label}: {m.value}
                      {m.unit}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
