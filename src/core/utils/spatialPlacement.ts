export interface Point2D {
  x: number;
  y: number;
}

export interface NonOverlappingPointOptions {
  existing: readonly Point2D[];
  minDistancePx: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  rng: () => number;
  previousPoint?: Point2D | null;
  minPrevDistancePx?: number;
}

/**
 * Picks a 2D coordinate strictly separated from all existing points (and optionally the
 * immediately preceding point) using random sampling with a deterministic grid max-min fallback.
 */
export function pickNonOverlappingPoint2D(opts: NonOverlappingPointOptions): Point2D {
  const {
    existing,
    minDistancePx,
    minX,
    maxX,
    minY,
    maxY,
    rng,
    previousPoint,
    minPrevDistancePx = minDistancePx * 0.85,
  } = opts;

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  const isClear = (cand: Point2D) => {
    const clearExisting = existing.every(
      (pt) => Math.hypot(pt.x - cand.x, pt.y - cand.y) >= minDistancePx
    );
    if (!clearExisting) return false;
    if (previousPoint && Math.hypot(previousPoint.x - cand.x, previousPoint.y - cand.y) < minPrevDistancePx) {
      return false;
    }
    return true;
  };

  for (let tries = 0; tries < 60; tries += 1) {
    const cand = {
      x: minX + rng() * spanX,
      y: minY + rng() * spanY,
    };
    if (isClear(cand)) return cand;
  }

  // Deterministic grid scan: prefer strictly clear cells, else maximize clearance from all existing items.
  const cols = 9;
  const rows = 6;
  const clearCandidates: Point2D[] = [];
  let bestFallback: Point2D = { x: minX + spanX / 2, y: minY + spanY / 2 };
  let bestMinDist = -1;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cand = {
        x: minX + ((c + 0.5) / cols) * spanX,
        y: minY + ((r + 0.5) / rows) * spanY,
      };
      if (isClear(cand)) {
        clearCandidates.push(cand);
      } else {
        let minD = Number.POSITIVE_INFINITY;
        for (const pt of existing) {
          minD = Math.min(minD, Math.hypot(pt.x - cand.x, pt.y - cand.y));
        }
        if (previousPoint) {
          minD = Math.min(minD, Math.hypot(previousPoint.x - cand.x, previousPoint.y - cand.y));
        }
        if (minD > bestMinDist) {
          bestMinDist = minD;
          bestFallback = cand;
        }
      }
    }
  }

  if (clearCandidates.length > 0) {
    return clearCandidates[Math.floor(rng() * clearCandidates.length)];
  }
  return bestFallback;
}

/**
 * Ensures a moving decoy remains separated from a moving primary target by at least minSeparationPx,
 * clamping cleanly inside the visible arena bounds.
 */
export function enforceMinSeparation2D(
  primary: Point2D,
  decoy: Point2D,
  minSeparationPx: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): Point2D {
  const dx = decoy.x - primary.x;
  const dy = decoy.y - primary.y;
  const dist = Math.hypot(dx, dy);
  if (dist >= minSeparationPx) {
    return decoy;
  }

  // Try radial push away from primary; if clamped into overlap near a border, push toward opposite side of arena.
  const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
  const candidateAngles = [
    angle,
    angle + Math.PI,
    angle + Math.PI / 2,
    angle - Math.PI / 2,
  ];
  let best = decoy;
  let bestDist = dist;

  for (const a of candidateAngles) {
    const px = Math.min(bounds.maxX, Math.max(bounds.minX, primary.x + Math.cos(a) * minSeparationPx));
    const py = Math.min(bounds.maxY, Math.max(bounds.minY, primary.y + Math.sin(a) * minSeparationPx));
    const d = Math.hypot(px - primary.x, py - primary.y);
    if (d >= minSeparationPx - 0.5) {
      return { x: px, y: py };
    }
    if (d > bestDist) {
      bestDist = d;
      best = { x: px, y: py };
    }
  }
  return best;
}
