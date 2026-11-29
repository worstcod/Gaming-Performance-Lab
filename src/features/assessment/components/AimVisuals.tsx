import React, { useMemo, useState } from 'react';
import { AssessmentEvent, PlayerSettings } from '../../../types/models';
import {
  reconstructSpatialTrials,
  ReconstructedTrial,
} from '../../../core/analytics-engine/fittsAndPolarAnalysis';

export interface ShotOffsetPoint {
  dx: number;
  dy: number;
  hit: boolean;
}

export interface HitRipple {
  id: number;
  x: number;
  y: number;
  kind: 'bullseye' | 'hit' | 'miss';
}

export const TARGET_THEME_COLORS: Record<
  PlayerSettings['targetColorTheme'],
  { border: string; fill: string; glow: string }
> = {
  cyan: {
    border: '#4D8DFF',
    fill: 'rgba(77, 141, 255, 0.28)',
    glow: 'rgba(77, 141, 255, 0.45)',
  },
  amber: {
    border: '#E7AC50',
    fill: 'rgba(231, 172, 80, 0.28)',
    glow: 'rgba(231, 172, 80, 0.45)',
  },
  emerald: {
    border: '#35C98B',
    fill: 'rgba(53, 201, 139, 0.28)',
    glow: 'rgba(53, 201, 139, 0.45)',
  },
  coral: {
    border: '#F16B72',
    fill: 'rgba(241, 107, 114, 0.28)',
    glow: 'rgba(241, 107, 114, 0.45)',
  },
};

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playTactileSound(
  type: 'hit' | 'bullseye' | 'miss' | 'lock' | 'tick',
  enabled = true
): void {
  if (!enabled) return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;

    if (type === 'bullseye') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1040, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.065);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else if (type === 'hit') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    } else if (type === 'lock') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1240, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    } else if (type === 'tick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(125, now + 0.09);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);
  } catch {
    // Ignore audio errors cleanly
  }
}

export const CustomCrosshairOverlay = React.forwardRef<
  HTMLDivElement,
  {
    styleType: PlayerSettings['crosshairStyle'];
    color: string;
    size: number;
  }
>(({ styleType, color, size }, ref) => {
  const half = size / 2;
  const arm = Math.max(4, Math.round(size * 0.36));
  const gap = styleType === 'cross' ? 2 : 3;

  return (
    <div
      ref={ref}
      style={{
        width: size,
        height: size,
        marginLeft: -half,
        marginTop: -half,
      }}
      className="pointer-events-none absolute left-0 top-0 z-30"
    >
      {(styleType === 'cross' || styleType === 'cross_dot') && (
        <>
          <div
            style={{
              backgroundColor: color,
              width: 2,
              height: arm,
              left: half - 1,
              top: half - gap - arm,
            }}
            className="absolute rounded-full"
          />
          <div
            style={{
              backgroundColor: color,
              width: 2,
              height: arm,
              left: half - 1,
              top: half + gap,
            }}
            className="absolute rounded-full"
          />
          <div
            style={{
              backgroundColor: color,
              width: arm,
              height: 2,
              top: half - 1,
              left: half - gap - arm,
            }}
            className="absolute rounded-full"
          />
          <div
            style={{
              backgroundColor: color,
              width: arm,
              height: 2,
              top: half - 1,
              left: half + gap,
            }}
            className="absolute rounded-full"
          />
        </>
      )}

      {(styleType === 'dot' || styleType === 'cross_dot') && (
        <div
          style={{
            backgroundColor: color,
            width: 3,
            height: 3,
            left: half - 1.5,
            top: half - 1.5,
          }}
          className="absolute rounded-full"
        />
      )}

      {styleType === 'circle' && (
        <div
          style={{
            borderColor: color,
            width: size,
            height: size,
          }}
          className="absolute inset-0 rounded-full border-2"
        />
      )}
    </div>
  );
});
CustomCrosshairOverlay.displayName = 'CustomCrosshairOverlay';

export const ImpactDispersionPlot: React.FC<{
  shots: ShotOffsetPoint[];
  targetRadiusPx?: number;
}> = ({ shots, targetRadiusPx = 22 }) => {
  if (shots.length === 0) return null;
  const viewSize = 180;
  const center = viewSize / 2;
  const maxOffset = Math.max(targetRadiusPx * 1.8, ...shots.map((s) => Math.hypot(s.dx, s.dy)), 30);
  const scale = (center - 16) / maxOffset;
  const rScaled = targetRadiusPx * scale;

  return (
    <div className="flex h-full flex-col items-center justify-between gap-3 rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-center">
      <div className="w-full text-left">
        <div className="text-xs font-semibold text-[#F1F3F7]">Target Impact Dispersion</div>
        <div className="text-[11px] text-[#9299A8]">
          Click offset vs center ({shots.length} shots)
        </div>
      </div>
      <svg width={viewSize} height={viewSize} className="shrink-0 rounded-lg border border-[#292F3B]/70 bg-[#0B0D12]">
        <line x1={center} y1={8} x2={center} y2={viewSize - 8} stroke="#292F3B" strokeDasharray="3 3" />
        <line x1={8} y1={center} x2={viewSize - 8} y2={center} stroke="#292F3B" strokeDasharray="3 3" />
        <circle
          cx={center}
          cy={center}
          r={rScaled}
          fill="rgba(77, 141, 255, 0.12)"
          stroke="#4D8DFF"
          strokeWidth={1.5}
        />
        <circle cx={center} cy={center} r={rScaled * 0.35} fill="none" stroke="#35C98B" strokeOpacity={0.5} />
        {shots.map((s, idx) => (
          <circle
            key={idx}
            cx={center + s.dx * scale}
            cy={center + s.dy * scale}
            r={3.2}
            fill={s.hit ? '#35C98B' : '#F16B72'}
            fillOpacity={0.9}
          />
        ))}
      </svg>
      <div className="w-full space-y-1 text-left text-[11px]">
        <div className="text-[#7AAEFF] tabular-nums">
          Mean radial bias: X{' '}
          {Math.round(shots.reduce((a, b) => a + b.dx, 0) / shots.length)} px, Y{' '}
          {Math.round(shots.reduce((a, b) => a + b.dy, 0) / shots.length)} px
        </div>
        <p className="text-[#9299A8]">
          Green = inside target • Coral = outside target
        </p>
      </div>
    </div>
  );
};

function computePolylineLength(pts: { x: number; y: number }[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i += 1) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

function buildTrialLinePoints(t: ReconstructedTrial): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [t.start, ...t.path];
  if (t.click) pts.push(t.click);
  return pts;
}

export const CursorDisplacementMap: React.FC<{
  events: AssessmentEvent[];
}> = ({ events }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | 'all'>('all');

  const trials = useMemo(() => reconstructSpatialTrials(events), [events]);

  const trackingPoints = useMemo(() => {
    if (trials.length > 0) return [];
    return events
      .filter(
        (e) =>
          e.eventType === 'pointer_move' &&
          typeof e.payload?.x === 'number' &&
          typeof e.payload?.y === 'number'
      )
      .map((e) => ({
        x: Number(e.payload!.x),
        y: Number(e.payload!.y),
        tx: typeof e.payload?.tx === 'number' ? Number(e.payload!.tx) : null,
        ty: typeof e.payload?.ty === 'number' ? Number(e.payload!.ty) : null,
      }));
  }, [events, trials.length]);

  const displayedTrials =
    selectedIdx === 'all' ? trials : trials[selectedIdx] ? [trials[selectedIdx]] : trials;

  const summary = useMemo(() => {
    let totalStraight = 0;
    let totalMoved = 0;
    for (const t of displayedTrials) {
      const pts = buildTrialLinePoints(t);
      if (pts.length < 2) continue;
      const endPt = pts[pts.length - 1];
      totalStraight += Math.hypot(endPt.x - t.start.x, endPt.y - t.start.y);
      totalMoved += computePolylineLength(pts);
    }
    const eff =
      totalMoved > 1 ? Math.min(100, Math.round((totalStraight / totalMoved) * 100)) : 100;
    const extraTravel = Math.max(0, Math.round(totalMoved - totalStraight));
    return {
      straight: Math.round(totalStraight),
      moved: Math.round(totalMoved),
      extraTravel,
      efficiencyPct: eff,
    };
  }, [displayedTrials]);

  if (trials.length === 0 && trackingPoints.length < 3) {
    return null;
  }

  // Tracking / continuous pursuit path summary
  if (trials.length === 0) {
    const cursorLen = Math.round(computePolylineLength(trackingPoints));
    const targetPts = trackingPoints.filter((p) => p.tx !== null && p.ty !== null);
    return (
      <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 text-xs">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold text-[#F1F3F7]">
              Cursor Movement &amp; Target Displacement Path
            </span>
            <span className="ml-2 text-[#9299A8]">
              Total cursor travel: <strong className="text-[#35C98B]">{cursorLen} px</strong> ({trackingPoints.length} samples)
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#9299A8]">
            <span><span className="inline-block h-2 w-3 rounded bg-[#35C98B] align-middle" /> Cursor Path</span>
            {targetPts.length >= 2 && (
              <span><span className="inline-block h-2 w-3 rounded bg-[#4D8DFF] align-middle" /> Target Path</span>
            )}
          </div>
        </div>
        <svg viewBox="0 0 860 500" className="max-h-60 w-full rounded-lg border border-[#292F3B] bg-[#0B0D12]">
          {targetPts.length >= 2 && (
            <polyline
              fill="none"
              stroke="#4D8DFF"
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeDasharray="6 4"
              points={targetPts.map((p) => `${p.tx},${p.ty}`).join(' ')}
            />
          )}
          <polyline
            fill="none"
            stroke="#35C98B"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={trackingPoints.map((p) => `${p.x},${p.y}`).join(' ')}
          />
          <circle cx={trackingPoints[0].x} cy={trackingPoints[0].y} r={5} fill="#8B7CFF" />
          <circle
            cx={trackingPoints[trackingPoints.length - 1].x}
            cy={trackingPoints[trackingPoints.length - 1].y}
            r={5}
            fill="#F1F3F7"
          />
        </svg>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 text-xs">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold text-[#F1F3F7]">
            Cursor Movement &amp; Displacement Trajectory
          </div>
          <p className="text-[11px] text-[#9299A8]">
            Direct displacement: <strong className="text-[#F1F3F7]">{summary.straight} px</strong> •
            Cursor traveled: <strong className="text-[#35C98B]">{summary.moved} px</strong> •
            Extra curve/overshoot:{' '}
            <strong className="text-[#E7AC50]">+{summary.extraTravel} px</strong> • Directness:{' '}
            <strong className="text-[#7AAEFF]">{summary.efficiencyPct}%</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedIdx('all')}
            className={`rounded border px-2 py-1 text-[11px] ${
              selectedIdx === 'all'
                ? 'border-[#4D8DFF] bg-[#4D8DFF]/20 font-semibold text-[#F1F3F7]'
                : 'border-[#292F3B] bg-[#171B24] text-[#9299A8] hover:text-[#F1F3F7]'
            }`}
          >
            All ({trials.length})
          </button>
          <select
            value={selectedIdx === 'all' ? '' : String(selectedIdx)}
            onChange={(e) =>
              setSelectedIdx(e.target.value === '' ? 'all' : Number(e.target.value))
            }
            className="rounded border border-[#292F3B] bg-[#171B24] px-2 py-1 text-[11px] text-[#F1F3F7]"
          >
            <option value="">Inspect Single Trial...</option>
            {trials.map((t, idx) => (
              <option key={t.stimulusId} value={idx}>
                Trial #{idx + 1} ({t.hit ? 'HIT' : 'MISS'}
                {t.rtMs !== null ? ` • ${Math.round(t.rtMs)}ms` : ''})
              </option>
            ))}
          </select>
        </div>
      </div>

      <svg
        viewBox="0 0 860 500"
        className="max-h-64 w-full rounded-lg border border-[#292F3B] bg-[#0B0D12]"
      >
        <defs>
          <marker
            id="cursorArrowGreen"
            markerWidth="6"
            markerHeight="6"
            refX="5"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L6,3 L0,6 Z" fill="#35C98B" />
          </marker>
          <marker
            id="cursorArrowCoral"
            markerWidth="6"
            markerHeight="6"
            refX="5"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L6,3 L0,6 Z" fill="#F16B72" />
          </marker>
        </defs>

        {displayedTrials.map((t) => {
          const linePts = buildTrialLinePoints(t);
          const isSingle = selectedIdx !== 'all';
          const color = t.hit ? '#35C98B' : '#F16B72';
          const opacity = isSingle ? 0.95 : 0.65;
          return (
            <g key={t.stimulusId} opacity={opacity}>
              {/* Ideal straight-line displacement vector */}
              <line
                x1={t.start.x}
                y1={t.start.y}
                x2={t.target.x}
                y2={t.target.y}
                stroke="#4D8DFF"
                strokeOpacity={isSingle ? 0.55 : 0.22}
                strokeWidth={isSingle ? 1.5 : 1}
                strokeDasharray="5 4"
              />
              {/* Target */}
              <circle
                cx={t.target.x}
                cy={t.target.y}
                r={t.target.size / 2}
                fill={isSingle ? 'rgba(77,141,255,0.16)' : 'rgba(77,141,255,0.06)'}
                stroke="#4D8DFF"
                strokeOpacity={isSingle ? 0.9 : 0.45}
                strokeWidth={isSingle ? 2 : 1}
              />
              {/* Start marker */}
              <circle
                cx={t.start.x}
                cy={t.start.y}
                r={isSingle ? 4.5 : 2.5}
                fill="#8B7CFF"
              />
              {/* Actual cursor path */}
              {linePts.length >= 2 && (
                <polyline
                  fill="none"
                  stroke={color}
                  strokeWidth={isSingle ? 2.6 : 1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  markerEnd={
                    isSingle
                      ? t.hit
                        ? 'url(#cursorArrowGreen)'
                        : 'url(#cursorArrowCoral)'
                      : undefined
                  }
                  points={linePts.map((p) => `${p.x},${p.y}`).join(' ')}
                />
              )}
              {/* Click endpoint */}
              {t.click && (
                <circle
                  cx={t.click.x}
                  cy={t.click.y}
                  r={isSingle ? 4.5 : 2.5}
                  fill={color}
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-[#9299A8]">
        <span><span className="inline-block h-2 w-2 rounded-full bg-[#8B7CFF]" /> Start Cursor</span>
        <span><span className="inline-block h-0.5 w-3 border-t border-dashed border-[#4D8DFF] align-middle" /> Direct Displacement</span>
        <span><span className="inline-block h-0.5 w-3 bg-[#35C98B] align-middle" /> Hit Path</span>
        <span><span className="inline-block h-0.5 w-3 bg-[#F16B72] align-middle" /> Miss / Overshoot Path</span>
      </div>
    </div>
  );
};
