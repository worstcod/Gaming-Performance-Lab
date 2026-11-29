import React from 'react';
import { PlayerSettings } from '../../../types/models';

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
    <div className="flex items-center gap-4 rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
      <svg width={viewSize} height={viewSize} className="shrink-0 rounded-lg bg-[#0B0D12]">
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
      <div className="space-y-1.5 text-xs">
        <div className="font-semibold text-[#F1F3F7]">Target Impact Dispersion Map</div>
        <p className="text-[#9299A8]">
          Shows exact click offsets relative to target center ({shots.length} shots). Green dots
          landed inside the target radius; coral dots missed outside.
        </p>
        <div className="text-[11px] text-[#7AAEFF]">
          Mean radial bias: X{' '}
          {Math.round(shots.reduce((a, b) => a + b.dx, 0) / shots.length)} px, Y{' '}
          {Math.round(shots.reduce((a, b) => a + b.dy, 0) / shots.length)} px
        </div>
      </div>
    </div>
  );
};
