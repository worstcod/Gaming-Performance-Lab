import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Play, RotateCcw, ShieldAlert, Target, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { Badge, Button, Card, EmptyState, MetricTile, SectionHeader, TestInfoTooltip } from '../../components/ui';
import { IS_WEB_DEMO } from '../../services/gplClient';
import { playTactileSound, TARGET_THEME_COLORS } from '../assessment/components/AimVisuals';
import { makeMetric, median, roundTo } from '../../core/analytics-engine/metricCalculator';
import { CalculatedMetric } from '../../types/models';

type GameSensPreset = 'valorant' | 'cs2' | 'apex' | 'overwatch';
type Mode3D =
  | 'range3d_gridshot'
  | 'range3d_tracking'
  | 'range3d_microflick'
  | 'range3d_corner_peek'
  | 'range3d_recoil'
  | 'range3d_sens_finder';

const SENS_BLOCKS = [0.85, 1.0, 1.15] as const;

interface SensBlockSummary {
  multiplier: number;
  shots: number;
  hits: number;
  accuracyPct: number;
  medianAcqMs: number | null;
  effectiveSens: number;
  cmPer360: number;
}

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
  range3d_corner_peek: {
    name: '3D Corner-Peek & Go/No-Go',
    desc: 'Enemies wide-swing or jiggle-peek from behind 3D corner cover while friendly green silhouettes test trigger discipline.',
    checks: 'Peek reaction latency (ms), target hit accuracy (%), and Friendly Fire false-positive count.',
    howToDo: [
      'Hold angle near the corner cover edge inside the 3D range.',
      'Shoot hostile colored peekers quickly before they duck back into cover.',
      'Do NOT shoot green friendly silhouettes — holding fire preserves discipline.',
    ],
    durationSec: 30,
  },
  range3d_recoil: {
    name: '3D Spray / Recoil Control',
    desc: 'Hold Left Mouse Button to fire automatic bursts with vertical + horizontal recoil kick while pulling down onto the target.',
    checks: 'Spray control hit rate (%), mean angular spread (°), and sustained burst hits/sec.',
    howToDo: [
      'Hold Left-Click on the 3D sphere to fire full-auto bursts.',
      'Pull downward and gently counter horizontal sway as recoil lifts your camera.',
      'Release briefly between bursts to reset recoil kick if needed.',
    ],
    durationSec: 25,
  },
  range3d_sens_finder: {
    name: '3D Sensitivity A/B Finder',
    desc: 'Tests 0.85×, 1.00×, and 1.15× of your configured sensitivity across three 12s micro-blocks to compare flick precision.',
    checks: 'Side-by-side accuracy (%) and acquisition speed (ms) across 0.85×, 1.00×, and 1.15× cm/360°.',
    howToDo: [
      'Flick cleanly onto each target through all three 12-second sensitivity blocks.',
      'Notice the active multiplier banner inside the HUD (0.85× -> 1.00× -> 1.15×).',
      'Compare your per-multiplier accuracy & speed at the end and apply the winner.',
    ],
    durationSec: 36,
  },
};

interface Target3D {
  id: number;
  yawDeg: number;
  pitchDeg: number;
  distM: number;
  radiusM: number;
  spawnedAtMs: number;
  kind?: 'enemy' | 'friendly';
  cornerSide?: -1 | 1;
  baseYawDeg?: number;
  expiresAtMs?: number;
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
  const [audioMuted, setAudioMuted] = useState<boolean>(!(activePlayer?.settings.audioEnabled ?? true));

  useEffect(() => {
    if (!activePlayer) return;
    try {
      const raw = localStorage.getItem(`gpl:range3d:${activePlayer.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          gamePreset: GameSensPreset;
          dpi: number;
          sens: number;
          fovDeg: number;
          aimControlMode: 'pointer_lock' | 'unlocked_aim';
        }>;
        if (parsed.gamePreset && GAME_YAW_DEG_PER_COUNT[parsed.gamePreset]) {
          setGamePreset(parsed.gamePreset);
        }
        if (typeof parsed.dpi === 'number' && parsed.dpi >= 100) setDpi(parsed.dpi);
        if (typeof parsed.sens === 'number' && parsed.sens >= 0.01) setSens(parsed.sens);
        if (typeof parsed.fovDeg === 'number' && parsed.fovDeg >= 70) setFovDeg(parsed.fovDeg);
        if (parsed.aimControlMode === 'pointer_lock' || parsed.aimControlMode === 'unlocked_aim') {
          setAimControlMode(parsed.aimControlMode);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [activePlayer?.id]);

  useEffect(() => {
    if (!activePlayer) return;
    try {
      localStorage.setItem(
        `gpl:range3d:${activePlayer.id}`,
        JSON.stringify({ gamePreset, dpi, sens, fovDeg, aimControlMode })
      );
    } catch {
      // Ignore storage errors
    }
  }, [activePlayer, gamePreset, dpi, sens, fovDeg, aimControlMode]);

  const [runState, setRunState] = useState<'setup' | 'active' | 'paused_unlocked' | 'completed'>('setup');
  const [timeLeftSec, setTimeLeftSec] = useState(30);
  const [hudStats, setHudStats] = useState({ hits: 0, shots: 0, lockPct: 100, streak: 0 });
  const [completedMetrics, setCompletedMetrics] = useState<CalculatedMetric[]>([]);
  const [sensComparison, setSensComparison] = useState<SensBlockSummary[]>([]);
  const [completedSweep, setCompletedSweep] = useState<{
    path: { yaw: number; pitch: number }[];
    shots: { yaw: number; pitch: number; hit: boolean }[];
    totalSweepDeg: number;
  } | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const pointerLockedRef = useRef(false);
  const mouseDownRef = useRef(false);
  const lastSprayFireRef = useRef(0);
  const sprayReleaseAtRef = useRef(0);
  const burstShotCountRef = useRef(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef({ yawDeg: 0, pitchDeg: 0 });
  const recoilOffsetRef = useRef({ yawDeg: 0, pitchDeg: 0 });
  const unlockedBaseRef = useRef({ yawDeg: 0, pitchDeg: 0 });
  const pausedAtRef = useRef<number | null>(null);
  const recoilTargetHitRef = useRef(false);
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
    friendlyErrors: 0,
    acqTimesMs: [] as number[],
    angularErrorsDeg: [] as number[],
    trackFramesTotal: 0,
    trackFramesLocked: 0,
    trackAngErrors: [] as number[],
    sensBlocks: SENS_BLOCKS.map((multiplier) => ({
      multiplier,
      shots: 0,
      hits: 0,
      acqTimesMs: [] as number[],
    })),
    cameraPath: [] as { yaw: number; pitch: number }[],
    shotMarks: [] as { yaw: number; pitch: number; hit: boolean }[],
    startedAtIso: '',
    startPerfMs: 0,
  });

  const yawConst = GAME_YAW_DEG_PER_COUNT[gamePreset].yaw;
  const cmPer360 = useMemo(() => {
    const countsPer360 = 360 / Math.max(0.0001, sens * yawConst);
    return roundTo((countsPer360 / Math.max(100, dpi)) * 2.54, 1);
  }, [dpi, sens, yawConst]);
  const eDpi = roundTo(dpi * sens, 1);

  const audioOn = !audioMuted;
  const theme = TARGET_THEME_COLORS[activePlayer?.settings.targetColorTheme ?? 'cyan'];

  const range3dHistory = useMemo(
    () => trainingSessions.filter((s) => s.exerciseId.startsWith('range3d_')),
    [trainingSessions]
  );

  const spawnTarget3D = (
    id: number,
    targetMode: Mode3D,
    existing: Target3D[] = [],
    previousTarget?: Target3D
  ): Target3D => {
    const now = performance.now();
    if (targetMode === 'range3d_corner_peek') {
      const prevSide = previousTarget?.cornerSide;
      const side: -1 | 1 = prevSide ? (prevSide === 1 ? -1 : 1) : Math.random() < 0.5 ? -1 : 1;
      const isFriendly = Math.random() < 0.24;
      return {
        id,
        yawDeg: side * 8,
        baseYawDeg: side * 8,
        pitchDeg: (Math.random() - 0.5) * 3.6,
        distM: 14 + Math.random() * 5,
        radiusM: 0.72,
        spawnedAtMs: now,
        expiresAtMs: now + 1750,
        kind: isFriendly ? 'friendly' : 'enemy',
        cornerSide: side,
      };
    }
    if (targetMode === 'range3d_recoil') {
      return {
        id,
        yawDeg: (Math.random() - 0.5) * 14,
        pitchDeg: (Math.random() - 0.5) * 4,
        distM: 16,
        radiusM: 0.85,
        spawnedAtMs: now,
        kind: 'enemy',
      };
    }
    const isMicro = targetMode === 'range3d_microflick' || targetMode === 'range3d_sens_finder';
    const yawRange = isMicro ? 22 : 34;
    const pitchRange = isMicro ? 5 : 14;
    const minSepDeg = isMicro ? 7 : 10;

    let yawDeg = (Math.random() - 0.5) * 2 * yawRange;
    let pitchDeg = (Math.random() - 0.5) * 2 * pitchRange;
    for (let tries = 0; tries < 40; tries += 1) {
      const cy = (Math.random() - 0.5) * 2 * yawRange;
      const cp = (Math.random() - 0.5) * 2 * pitchRange;
      const clearActive = existing.every((t) => Math.hypot(t.yawDeg - cy, t.pitchDeg - cp) >= minSepDeg);
      const clearPrev =
        !previousTarget || Math.hypot(previousTarget.yawDeg - cy, previousTarget.pitchDeg - cp) >= 6;
      if (clearActive && clearPrev) {
        yawDeg = cy;
        pitchDeg = cp;
        break;
      }
    }

    return {
      id,
      yawDeg,
      pitchDeg,
      distM: isMicro ? 16 + Math.random() * 6 : 12 + Math.random() * 12,
      radiusM: isMicro ? 0.58 : 0.8,
      spawnedAtMs: now,
      kind: 'enemy',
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

  const selectMode3D = (nextMode: Mode3D) => {
    if (document.pointerLockElement === canvasRef.current) {
      document.exitPointerLock?.();
    }
    mouseDownRef.current = false;
    finishingRef.current = false;
    pausedAtRef.current = null;
    pointerLockedRef.current = false;
    setLockNotice(null);
    setSensComparison([]);
    setCompletedSweep(null);
    setCompletedMetrics([]);
    setHudStats({ hits: 0, shots: 0, lockPct: 100, streak: 0 });
    setMode(nextMode);
    setTimeLeftSec(MODE_INFO[nextMode].durationSec);
    setRunState('setup');
  };

  const begin3DSession = () => {
    finishingRef.current = false;
    lastSecondShownRef.current = MODE_INFO[mode].durationSec;
    lastHudUpdateRef.current = 0;
    mouseDownRef.current = false;
    burstShotCountRef.current = 0;
    lastSprayFireRef.current = 0;
    sprayReleaseAtRef.current = 0;
    setLockNotice(null);
    setSensComparison([]);
    setCompletedSweep(null);
    cameraRef.current = { yawDeg: 0, pitchDeg: 0 };
    recoilOffsetRef.current = { yawDeg: 0, pitchDeg: 0 };
    unlockedBaseRef.current = { yawDeg: 0, pitchDeg: 0 };
    pausedAtRef.current = null;
    recoilTargetHitRef.current = false;
    const nowIso = new Date().toISOString();
    const nowPerf = performance.now();
    statsRef.current = {
      hits: 0,
      shots: 0,
      streak: 0,
      friendlyErrors: 0,
      acqTimesMs: [],
      angularErrorsDeg: [],
      trackFramesTotal: 0,
      trackFramesLocked: 0,
      trackAngErrors: [],
      sensBlocks: SENS_BLOCKS.map((multiplier) => ({
        multiplier,
        shots: 0,
        hits: 0,
        acqTimesMs: [],
      })),
      cameraPath: [{ yaw: 0, pitch: 0 }],
      shotMarks: [],
      startedAtIso: nowIso,
      startPerfMs: nowPerf,
    };

    if (mode === 'range3d_gridshot') {
      const first = spawnTarget3D(1, mode, []);
      const second = spawnTarget3D(2, mode, [first]);
      const third = spawnTarget3D(3, mode, [first, second]);
      targetsRef.current = [first, second, third];
    } else if (mode === 'range3d_tracking') {
      targetsRef.current = [
        { id: 1, yawDeg: 0, pitchDeg: 0, distM: 16, radiusM: 0.9, spawnedAtMs: nowPerf, kind: 'enemy' },
      ];
    } else {
      targetsRef.current = [spawnTarget3D(1, mode)];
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
    mouseDownRef.current = false;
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
      if (mode === 'range3d_corner_peek') {
        metrics.push(
          makeMetric('false_starts', 'Friendly Fire Errors', st.friendlyErrors, 'errors', st.shots)
        );
      }
      if (mode === 'range3d_sens_finder') {
        const summaries: SensBlockSummary[] = st.sensBlocks.map((b) => {
          const effSens = roundTo(sens * b.multiplier, 3);
          const counts360 = 360 / Math.max(0.0001, effSens * yawConst);
          return {
            multiplier: b.multiplier,
            shots: b.shots,
            hits: b.hits,
            accuracyPct: b.shots > 0 ? roundTo((b.hits / b.shots) * 100, 1) : 0,
            medianAcqMs: b.acqTimesMs.length > 0 ? roundTo(median(b.acqTimesMs), 0) : null,
            effectiveSens: effSens,
            cmPer360: roundTo((counts360 / Math.max(100, dpi)) * 2.54, 1),
          };
        });
        setSensComparison(summaries);
        summaries.forEach((s, idx) => {
          metrics.push(
            makeMetric(
              `block_${idx + 1}_accuracy_pct`,
              `Sens ${s.multiplier.toFixed(2)}× Accuracy`,
              s.accuracyPct,
              '%',
              s.shots
            )
          );
        });
      }
    }
    metrics.push(makeMetric('cm_per_360', 'Configured cm / 360°', cmPer360, 'cm', 1));

    let totalSweepDeg = 0;
    for (let i = 1; i < st.cameraPath.length; i += 1) {
      totalSweepDeg += Math.hypot(
        st.cameraPath[i].yaw - st.cameraPath[i - 1].yaw,
        st.cameraPath[i].pitch - st.cameraPath[i - 1].pitch
      );
    }
    setCompletedSweep({
      path: st.cameraPath,
      shots: st.shotMarks,
      totalSweepDeg: roundTo(totalSweepDeg, 1),
    });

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
          pausedAtRef.current = performance.now();
          setRunState('paused_unlocked');
        }
      }
    };

    const onPointerLockError = () => {
      pointerLockedRef.current = false;
      setLockNotice('Pointer Lock unavailable — using Unlocked 3D Aim mode automatically.');
    };

    const getSensBlockIndex = (elapsedMs: number) =>
      Math.min(2, Math.max(0, Math.floor(elapsedMs / 12000)));

    const onMouseMove = (e: MouseEvent) => {
      const elapsedNow = performance.now() - statsRef.current.startPerfMs;
      const mult =
        mode === 'range3d_sens_finder'
          ? SENS_BLOCKS[getSensBlockIndex(elapsedNow)]
          : 1.0;
      const activeSens = sens * mult;

      if (document.pointerLockElement === canvas) {
        cameraRef.current.yawDeg += e.movementX * activeSens * yawConst;
        cameraRef.current.pitchDeg = Math.max(
          -45,
          Math.min(45, cameraRef.current.pitchDeg - e.movementY * activeSens * yawConst)
        );
        return;
      }
      // Unlocked 3D Aim fallback preserves recoilOffset separately so recoil kick isn't overwritten
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = 0.5 - (e.clientY - rect.top) / rect.height;
        const sensScale = Math.max(0.35, Math.min(3.5, ((dpi * activeSens) * (yawConst / 0.07)) / 280));
        unlockedBaseRef.current.yawDeg = nx * fovDeg * 1.15 * sensScale;
        unlockedBaseRef.current.pitchDeg = Math.max(
          -40,
          Math.min(40, ny * fovDeg * (CANVAS_H / CANVAS_W) * 1.15 * sensScale)
        );
        cameraRef.current.yawDeg =
          unlockedBaseRef.current.yawDeg + recoilOffsetRef.current.yawDeg;
        cameraRef.current.pitchDeg = Math.max(
          -45,
          Math.min(45, unlockedBaseRef.current.pitchDeg + recoilOffsetRef.current.pitchDeg)
        );
      }
    };

    const fireSingleShot = (now: number, isSprayTick = false) => {
      const cam = cameraRef.current;
      const lastCamPt = statsRef.current.cameraPath[statsRef.current.cameraPath.length - 1];
      if (
        statsRef.current.cameraPath.length < 900 &&
        (!lastCamPt ||
          Math.hypot(cam.yawDeg - lastCamPt.yaw, cam.pitchDeg - lastCamPt.pitch) >= 0.35)
      ) {
        statsRef.current.cameraPath.push({
          yaw: roundTo(cam.yawDeg, 2),
          pitch: roundTo(cam.pitchDeg, 2),
        });
      }
      statsRef.current.shots += 1;

      const blockIdx = getSensBlockIndex(now - statsRef.current.startPerfMs);
      if (mode === 'range3d_sens_finder') {
        statsRef.current.sensBlocks[blockIdx].shots += 1;
      }

      let bestTargetIdx = -1;
      let bestAngErr = 999;

      targetsRef.current.forEach((t, idx) => {
        if (mode === 'range3d_corner_peek' && Math.abs(t.yawDeg) >= 9.5) return; // occluded behind wall
        const dYaw = t.yawDeg - cam.yawDeg;
        const dPitch = t.pitchDeg - cam.pitchDeg;
        const angErr = Math.hypot(dYaw, dPitch);
        const targetAngRadiusDeg = (Math.atan2(t.radiusM, t.distM) * 180) / Math.PI;
        const hitTorso =
          mode === 'range3d_corner_peek' &&
          Math.abs(dYaw) <= targetAngRadiusDeg * 1.15 &&
          dPitch >= -targetAngRadiusDeg &&
          dPitch <= targetAngRadiusDeg * 3.95;
        if ((angErr <= targetAngRadiusDeg || hitTorso) && angErr < bestAngErr) {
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
        if (hitTarget.kind === 'friendly') {
          statsRef.current.shotMarks.push({ yaw: cam.yawDeg, pitch: cam.pitchDeg, hit: false });
          statsRef.current.friendlyErrors += 1;
          statsRef.current.streak = 0;
          hitMarkerRef.current = { untilMs: now + 180, kind: 'miss' };
          playTactileSound('miss', audioOn);
          const others = targetsRef.current.filter((_, idx) => idx !== bestTargetIdx);
          targetsRef.current[bestTargetIdx] = spawnTarget3D(Date.now() + bestTargetIdx, mode, others, hitTarget);
        } else {
          statsRef.current.shotMarks.push({ yaw: cam.yawDeg, pitch: cam.pitchDeg, hit: true });
          const acqMs = now - hitTarget.spawnedAtMs;
          statsRef.current.hits += 1;
          statsRef.current.streak += 1;
          if (mode !== 'range3d_recoil' || !recoilTargetHitRef.current) {
            statsRef.current.acqTimesMs.push(acqMs);
            recoilTargetHitRef.current = true;
          }
          if (mode === 'range3d_sens_finder') {
            statsRef.current.sensBlocks[blockIdx].hits += 1;
            statsRef.current.sensBlocks[blockIdx].acqTimesMs.push(acqMs);
          }
          hitMarkerRef.current = { untilMs: now + 150, kind: 'hit' };
          if (!isSprayTick || statsRef.current.hits % 2 === 0) {
            playTactileSound(bestAngErr < 0.7 ? 'bullseye' : 'hit', audioOn);
          }
          if (mode !== 'range3d_recoil' || statsRef.current.hits % 8 === 0) {
            recoilTargetHitRef.current = false;
            const others = targetsRef.current.filter((_, idx) => idx !== bestTargetIdx);
            targetsRef.current[bestTargetIdx] = spawnTarget3D(Date.now() + bestTargetIdx, mode, others, hitTarget);
          }
        }
      } else {
        statsRef.current.shotMarks.push({ yaw: cam.yawDeg, pitch: cam.pitchDeg, hit: false });
        statsRef.current.streak = 0;
        hitMarkerRef.current = { untilMs: now + 130, kind: 'miss' };
        if (!isSprayTick) {
          playTactileSound('miss', audioOn);
        }
      }

      if (mode === 'range3d_recoil') {
        burstShotCountRef.current += 1;
        const dPitchKick = 0.92;
        const dYawKick = Math.sin(burstShotCountRef.current * 0.55) * 0.45;
        recoilOffsetRef.current.pitchDeg += dPitchKick;
        recoilOffsetRef.current.yawDeg += dYawKick;
        cameraRef.current.pitchDeg = Math.min(45, cameraRef.current.pitchDeg + dPitchKick);
        cameraRef.current.yawDeg += dYawKick;
      }

      setHudStats({
        hits: statsRef.current.hits,
        shots: statsRef.current.shots,
        lockPct: 100,
        streak: statsRef.current.streak,
      });
    };

    const onMouseDown = () => {
      if (aimControlMode === 'pointer_lock' && document.pointerLockElement !== canvas) {
        // Attempt pointer lock, but also allow firing immediately if fallback is active
        requestCanvasPointerLock();
      }
      if (mode === 'range3d_tracking') return;

      const now = performance.now();
      mouseDownRef.current = true;
      if (now - sprayReleaseAtRef.current > 240) {
        burstShotCountRef.current = 0;
      }
      lastSprayFireRef.current = now;
      fireSingleShot(now, false);
    };

    const onMouseUp = () => {
      if (mouseDownRef.current) {
        mouseDownRef.current = false;
        sprayReleaseAtRef.current = performance.now();
        recoilOffsetRef.current = { yawDeg: 0, pitchDeg: 0 };
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !finishingRef.current) {
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
        pausedAtRef.current = performance.now();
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
    window.addEventListener('mouseup', onMouseUp);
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
      const lastCamPt = statsRef.current.cameraPath[statsRef.current.cameraPath.length - 1];
      if (
        statsRef.current.cameraPath.length < 900 &&
        (!lastCamPt ||
          Math.hypot(cam.yawDeg - lastCamPt.yaw, cam.pitchDeg - lastCamPt.pitch) >= 0.35)
      ) {
        statsRef.current.cameraPath.push({
          yaw: roundTo(cam.yawDeg, 2),
          pitch: roundTo(cam.pitchDeg, 2),
        });
      }

      // Update 3D corner peek animations & expiration
      if (mode === 'range3d_corner_peek' && targetsRef.current[0]) {
        const tgt = targetsRef.current[0];
        if (tgt.expiresAtMs && now >= tgt.expiresAtMs) {
          targetsRef.current[0] = spawnTarget3D(Date.now(), mode, [], tgt);
        } else if (tgt.cornerSide) {
          const ageSec = Math.max(0, (now - tgt.spawnedAtMs) / 1000);
          const peekSwing = Math.min(1, ageSec / 0.32);
          // Emerges from behind left (-12 -> -4.5) or right (+12 -> +4.5) wall
          tgt.yawDeg = tgt.cornerSide * (12.5 - peekSwing * 8);
        }
      }

      // Full-auto spray fire when holding mouse in Recoil Control mode
      if (
        mode === 'range3d_recoil' &&
        mouseDownRef.current &&
        now - lastSprayFireRef.current >= 115
      ) {
        lastSprayFireRef.current = now;
        fireSingleShot(now, true);
      }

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
      const clampedHorizonY = Math.max(0, Math.min(CANVAS_H, horizonY));

      // Sky gradient & tactical shooting-bay floor
      const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(40, clampedHorizonY));
      skyGrad.addColorStop(0, '#090C14');
      skyGrad.addColorStop(1, '#121928');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, clampedHorizonY);

      const floorGrad = ctx.createLinearGradient(0, clampedHorizonY, 0, CANVAS_H);
      floorGrad.addColorStop(0, '#101520');
      floorGrad.addColorStop(1, '#080A0F');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, clampedHorizonY, CANVAS_W, CANVAS_H);

      // Horizontal range distance bay lines below horizon (10m, 15m, 22m cues)
      ctx.strokeStyle = 'rgba(77, 141, 255, 0.08)';
      ctx.lineWidth = 1;
      for (const frac of [0.06, 0.14, 0.28, 0.48, 0.74]) {
        const yFloor = clampedHorizonY + (CANVAS_H - clampedHorizonY) * frac;
        ctx.beginPath();
        ctx.moveTo(0, yFloor);
        ctx.lineTo(CANVAS_W, yFloor);
        ctx.stroke();
      }

      // Perspective yaw reference grid + floor receding bay lanes every 15 deg
      for (let yawLine = -90; yawLine <= 90; yawLine += 15) {
        const relYaw = ((yawLine - cam.yawDeg) * Math.PI) / 180;
        if (Math.abs(relYaw) > Math.PI / 2.1) continue;
        const sx = CANVAS_W / 2 + Math.tan(relYaw) * focalPx;
        ctx.strokeStyle = yawLine === 0 ? 'rgba(77, 141, 255, 0.22)' : 'rgba(41, 47, 59, 0.55)';
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, clampedHorizonY);
        ctx.stroke();

        // Receding perspective floor lane ray
        ctx.strokeStyle = 'rgba(77, 141, 255, 0.12)';
        ctx.beginPath();
        ctx.moveTo(sx, clampedHorizonY);
        ctx.lineTo(sx + (sx - CANVAS_W / 2) * 1.45, CANVAS_H);
        ctx.stroke();
      }
      // Horizon bay trim line
      ctx.strokeStyle = '#334057';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(CANVAS_W, horizonY);
      ctx.stroke();

      // Project & sort 3D targets BEFORE cover walls so Corner-Peek silhouettes emerge from behind cover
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
        const isFriendly = tgt.kind === 'friendly';
        const enemyColor = theme.border === '#35C98B' ? '#F16B72' : theme.border;
        const baseColor = isFriendly ? '#35C98B' : enemyColor;

        const grad = ctx.createRadialGradient(
          screenX - screenR * 0.3,
          screenY - screenR * 0.3,
          screenR * 0.12,
          screenX,
          screenY,
          screenR
        );
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.35, baseColor);
        grad.addColorStop(1, '#11141B');

        ctx.beginPath();
        ctx.arc(screenX, screenY, screenR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = baseColor;
        ctx.stroke();

        if (isFriendly) {
          ctx.fillStyle = '#35C98B';
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('FRIENDLY (HOLD FIRE)', screenX, screenY - screenR - 8);
        }

        if (mode === 'range3d_corner_peek') {
          const torsoW = screenR * 2.1;
          const torsoH = screenR * 3.1;
          ctx.fillStyle = isFriendly
            ? 'rgba(53, 201, 139, 0.22)'
            : 'rgba(241, 107, 114, 0.18)';
          ctx.strokeStyle = baseColor;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(
            screenX - torsoW / 2,
            screenY + screenR * 0.85,
            torsoW,
            torsoH,
            Math.max(4, screenR * 0.4)
          );
          ctx.fill();
          ctx.stroke();
        }
      }

      // Corner cover walls drawn AFTER targets so targets emerge cleanly from behind cover
      if (mode === 'range3d_corner_peek') {
        const drawCover = (edgeYawDeg: number, extendsLeft: boolean) => {
          const relYaw = ((edgeYawDeg - cam.yawDeg) * Math.PI) / 180;
          const edgeX = CANVAS_W / 2 + Math.tan(relYaw) * focalPx;
          if (extendsLeft && edgeX > 0) {
            const w = Math.min(CANVAS_W, edgeX);
            const coverGrad = ctx.createLinearGradient(0, horizonY - 145, w, horizonY + 125);
            coverGrad.addColorStop(0, '#141923');
            coverGrad.addColorStop(1, '#232B3B');
            ctx.fillStyle = coverGrad;
            ctx.fillRect(0, horizonY - 145, w, 270);
            ctx.strokeStyle = '#4B5770';
            ctx.lineWidth = 2;
            ctx.strokeRect(0, horizonY - 145, w, 270);
            ctx.fillStyle = '#E7AC50';
            ctx.fillRect(Math.max(0, w - 4), horizonY - 145, 4, 270);
          } else if (!extendsLeft && edgeX < CANVAS_W) {
            const sx = Math.max(0, edgeX);
            const w = CANVAS_W - sx;
            const coverGrad = ctx.createLinearGradient(sx, horizonY - 145, CANVAS_W, horizonY + 125);
            coverGrad.addColorStop(0, '#232B3B');
            coverGrad.addColorStop(1, '#141923');
            ctx.fillStyle = coverGrad;
            ctx.fillRect(sx, horizonY - 145, w, 270);
            ctx.strokeStyle = '#4B5770';
            ctx.lineWidth = 2;
            ctx.strokeRect(sx, horizonY - 145, w, 270);
            ctx.fillStyle = '#E7AC50';
            ctx.fillRect(sx, horizonY - 145, 4, 270);
          }
        };
        drawCover(-9.5, true);
        drawCover(9.5, false);
      }

      // Corner HUD brackets + brief weapon muzzle-flash spark on shot
      ctx.strokeStyle = 'rgba(77, 141, 255, 0.35)';
      ctx.lineWidth = 2;
      const bLen = 18;
      [
        [14, 14, 1, 1],
        [CANVAS_W - 14, 14, -1, 1],
        [14, CANVAS_H - 14, 1, -1],
        [CANVAS_W - 14, CANVAS_H - 14, -1, -1],
      ].forEach(([bx, by, sx, sy]) => {
        ctx.beginPath();
        ctx.moveTo(bx + sx * bLen, by);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx, by + sy * bLen);
        ctx.stroke();
      });

      if (now < hitMarkerRef.current.untilMs) {
        const flashGrad = ctx.createRadialGradient(
          CANVAS_W / 2,
          CANVAS_H - 10,
          2,
          CANVAS_W / 2,
          CANVAS_H - 10,
          44
        );
        flashGrad.addColorStop(0, 'rgba(255, 224, 130, 0.55)');
        flashGrad.addColorStop(0.5, 'rgba(231, 172, 80, 0.18)');
        flashGrad.addColorStop(1, 'rgba(231, 172, 80, 0)');
        ctx.fillStyle = flashGrad;
        ctx.beginPath();
        ctx.arc(CANVAS_W / 2, CANVAS_H - 10, 44, Math.PI, 0);
        ctx.fill();
      }

      if (mode === 'range3d_sens_finder') {
        const bIdx = getSensBlockIndex(elapsed);
        const mult = SENS_BLOCKS[bIdx];
        ctx.fillStyle = 'rgba(17, 20, 27, 0.85)';
        ctx.fillRect(16, 16, 230, 32);
        ctx.strokeStyle = '#4D8DFF';
        ctx.lineWidth = 1;
        ctx.strokeRect(16, 16, 230, 32);
        ctx.fillStyle = '#F1F3F7';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(
          `Block ${bIdx + 1}/3 • ${mult.toFixed(2)}× (${roundTo(sens * mult, 3)})`,
          26,
          36
        );
      }

      // Draw fixed center FPS crosshair matching Player Profile crosshairStyle
      const chColor = activePlayer?.settings.crosshairColor ?? '#35C98B';
      const chSize = activePlayer?.settings.crosshairSize ?? 14;
      const chStyle = activePlayer?.settings.crosshairStyle ?? 'cross_dot';
      const cx = CANVAS_W / 2;
      const cy = CANVAS_H / 2;
      const arm = Math.max(4, Math.round(chSize * 0.4));
      ctx.strokeStyle = chColor;
      ctx.fillStyle = chColor;
      ctx.lineWidth = 2;
      if (chStyle === 'cross' || chStyle === 'cross_dot') {
        const gap = chStyle === 'cross' ? 2 : 3;
        ctx.beginPath();
        ctx.moveTo(cx - arm - gap, cy);
        ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);
        ctx.lineTo(cx + arm + gap, cy);
        ctx.moveTo(cx, cy - arm - gap);
        ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);
        ctx.lineTo(cx, cy + arm + gap);
        ctx.stroke();
      }
      if (chStyle === 'dot' || chStyle === 'cross_dot') {
        ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
      }
      if (chStyle === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, chSize * 0.45), 0, Math.PI * 2);
        ctx.stroke();
      }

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
      window.removeEventListener('mouseup', onMouseUp);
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
              onClick={() => selectMode3D(m)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  selectMode3D(m);
                }
              }}
              className={`cursor-pointer rounded-xl border p-3.5 text-left transition-colors ${mode === m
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
            <Badge tone="purple">
              {aimControlMode === 'pointer_lock' ? '3D POINTER-LOCK CAMERA' : 'UNLOCKED 3D AIM'}
            </Badge>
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
              <Badge tone="neutral">Press ESC to Pause / Save</Badge>
            )}
            {runState !== 'setup' && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => selectMode3D(mode)}
              >
                Exit Mode
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setAudioMuted((m) => !m)}
              title={audioMuted ? 'Unmute audio FX' : 'Mute audio FX'}
            >
              {audioMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </Button>
            <TestInfoTooltip
              title={MODE_INFO[mode].name}
              about={MODE_INFO[mode].desc}
              checks={MODE_INFO[mode].checks}
              howToDo={MODE_INFO[mode].howToDo}
            />
          </div>
        </div>

        <div className="relative max-w-full">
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
            className={`max-w-full h-auto rounded-xl border border-[#292F3B] bg-[#090B10] focus:outline-none ${runState === 'active' ? 'cursor-none' : ''
              }`}
          />

          {runState === 'setup' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-[#0B0D12]/90 p-6 text-center">
              <Crosshair className="h-10 w-10 text-[#4D8DFF]" />
              <h3 className="mt-3 text-lg font-semibold text-[#F1F3F7]">
                {MODE_INFO[mode].name}
              </h3>
              <p className="mt-1 max-w-md text-xs text-[#9299A8]">
                {aimControlMode === 'pointer_lock' ? (
                  <>
                    Clicking Start engages Pointer Lock so raw mouse counts rotate the 3D camera at{' '}
                    <strong>{cmPer360} cm/360°</strong>. Press <strong>ESC</strong> anytime to pause or finish.
                  </>
                ) : (
                  <>
                    Unlocked 3D Aim rotates the camera smoothly with cursor movement across the viewport at{' '}
                    <strong>{cmPer360} cm/360°</strong> equivalent. Press <strong>ESC</strong> anytime to pause or finish.
                  </>
                )}
              </p>
              <Button className="mt-5" onClick={begin3DSession}>
                <Play className="h-4 w-4" />
                {aimControlMode === 'pointer_lock' ? 'Enter 3D Pointer-Lock Range' : 'Enter Unlocked 3D Range'}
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
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <Button
                  onClick={() => {
                    if (pausedAtRef.current !== null) {
                      const pauseDelta = performance.now() - pausedAtRef.current;
                      statsRef.current.startPerfMs += pauseDelta;
                      targetsRef.current.forEach((t) => {
                        t.spawnedAtMs += pauseDelta;
                        if (t.expiresAtMs) t.expiresAtMs += pauseDelta;
                      });
                      pausedAtRef.current = null;
                    }
                    setLockNotice(null);
                    setRunState('active');
                    if (aimControlMode === 'pointer_lock') {
                      requestCanvasPointerLock();
                    }
                  }}
                >
                  Resume 3D Run
                </Button>
                <Button variant="secondary" onClick={() => void finish3DSession()}>
                  Save &amp; Finish
                </Button>
                <Button variant="ghost" onClick={() => selectMode3D(mode)}>
                  Exit / Switch Mode
                </Button>
              </div>
            </div>
          )}

          {runState === 'completed' && (
            <div className="absolute inset-0 flex flex-col items-center justify-start overflow-y-auto rounded-xl bg-[#0B0D12]/95 p-5">
              <h3 className="text-lg font-semibold text-[#35C98B]">3D Range Run Saved</h3>
              <div className="mt-3 grid w-full max-w-2xl grid-cols-2 gap-3 md:grid-cols-4">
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
              {completedSweep && completedSweep.path.length >= 2 && (
                <div className="mt-3 w-full max-w-2xl rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#F1F3F7]">
                      3D Crosshair Sweep &amp; Angular Displacement (Yaw° × Pitch°)
                    </span>
                    <span className="text-[#9299A8] tabular-nums">
                      Total angular travel:{' '}
                      <strong className="text-[#35C98B]">{completedSweep.totalSweepDeg}°</strong> •{' '}
                      Shots: <strong className="text-[#F1F3F7]">{completedSweep.shots.length}</strong>
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 600 180"
                    className="h-36 w-full rounded border border-[#292F3B] bg-[#0B0D12]"
                  >
                    <line x1={300} y1={10} x2={300} y2={170} stroke="#1D2330" strokeDasharray="3 3" />
                    <line x1={15} y1={90} x2={585} y2={90} stroke="#1D2330" strokeDasharray="3 3" />
                    <polyline
                      fill="none"
                      stroke="#35C98B"
                      strokeOpacity={0.85}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={completedSweep.path
                        .map((pt) => {
                          const sx = Math.max(15, Math.min(585, 300 + pt.yaw * 6));
                          const sy = Math.max(10, Math.min(170, 90 - pt.pitch * 3));
                          return `${sx.toFixed(1)},${sy.toFixed(1)}`;
                        })
                        .join(' ')}
                    />
                    <circle cx={300} cy={90} r={4} fill="#8B7CFF" />
                    {completedSweep.shots.map((s, idx) => (
                      <circle
                        key={idx}
                        cx={Math.max(15, Math.min(585, 300 + s.yaw * 6))}
                        cy={Math.max(10, Math.min(170, 90 - s.pitch * 3))}
                        r={3}
                        fill={s.hit ? '#35C98B' : '#F16B72'}
                      />
                    ))}
                  </svg>
                </div>
              )}
              {sensComparison.length > 0 && (
                <div className="mt-4 grid w-full max-w-2xl grid-cols-1 gap-2 md:grid-cols-3">
                  {sensComparison.map((blk) => (
                    <div
                      key={blk.multiplier}
                      className="flex flex-col justify-between rounded-lg border border-[#292F3B] bg-[#11141B] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-[#F1F3F7]">
                          {blk.multiplier.toFixed(2)}× ({blk.effectiveSens})
                        </strong>
                        <Badge tone={blk.multiplier === 1 ? 'blue' : 'neutral'}>
                          {blk.cmPer360} cm
                        </Badge>
                      </div>
                      <div className="mt-1.5 text-[#9299A8] tabular-nums">
                        Acc: <strong className="text-[#F1F3F7]">{blk.accuracyPct}%</strong> ({blk.hits}/{blk.shots}) •{' '}
                        {blk.medianAcqMs !== null ? `${blk.medianAcqMs} ms` : 'N/A'}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="mt-2"
                        onClick={() => setSens(blk.effectiveSens)}
                      >
                        Apply {blk.effectiveSens}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Button variant="secondary" onClick={() => selectMode3D(mode)}>
                  Back to 3D Modes
                </Button>
                <Button onClick={begin3DSession}>
                  <RotateCcw className="h-4 w-4" />
                  Run Again
                </Button>
              </div>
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
