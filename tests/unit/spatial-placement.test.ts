import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../../src/core/assessment-engine/exerciseRegistry';
import { enforceMinSeparation2D, pickNonOverlappingPoint2D, Point2D } from '../../src/core/utils/spatialPlacement';

describe('spatialPlacement non-overlapping guarantees', () => {
  it('separates priority targets and decoys by at least 128px across 50 seeded trials', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const rng = createSeededRng(seed);
      const placed: Point2D[] = [];
      for (let i = 0; i < 3; i += 1) {
        const pt = pickNonOverlappingPoint2D({
          existing: placed,
          minDistancePx: 128,
          minX: 110,
          maxX: 750,
          minY: 115,
          maxY: 390,
          rng,
        });
        placed.push(pt);
      }

      for (let i = 0; i < placed.length; i += 1) {
        for (let j = i + 1; j < placed.length; j += 1) {
          const dist = Math.hypot(placed[i].x - placed[j].x, placed[i].y - placed[j].y);
          expect(dist).toBeGreaterThanOrEqual(127.9);
        }
      }
    }
  });

  it('packs 20 visual search items without any overlap or same-place collisions', () => {
    const rng = createSeededRng(4242);
    const items: Point2D[] = [];
    for (let i = 0; i < 20; i += 1) {
      items.push(
        pickNonOverlappingPoint2D({
          existing: items,
          minDistancePx: 58,
          minX: 60,
          maxX: 800,
          minY: 78,
          maxY: 420,
          rng,
        })
      );
    }

    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const dist = Math.hypot(items[i].x - items[j].x, items[i].y - items[j].y);
        expect(dist).toBeGreaterThanOrEqual(57.9);
      }
    }
  });

  it('pushes a moving decoy outside the minimum separation radius even on direct collision or corners', () => {
    const bounds = { minX: 55, maxX: 805, minY: 72, maxY: 384 };
    const minSep = 78;

    const exactHit = enforceMinSeparation2D({ x: 430, y: 240 }, { x: 430, y: 240 }, minSep, bounds);
    expect(Math.hypot(exactHit.x - 430, exactHit.y - 240)).toBeGreaterThanOrEqual(minSep - 0.5);

    const cornerHit = enforceMinSeparation2D({ x: 55, y: 72 }, { x: 60, y: 74 }, minSep, bounds);
    expect(Math.hypot(cornerHit.x - 55, cornerHit.y - 72)).toBeGreaterThanOrEqual(minSep - 0.5);
    expect(cornerHit.x).toBeGreaterThanOrEqual(bounds.minX);
    expect(cornerHit.x).toBeLessThanOrEqual(bounds.maxX);
    expect(cornerHit.y).toBeGreaterThanOrEqual(bounds.minY);
    expect(cornerHit.y).toBeLessThanOrEqual(bounds.maxY);
  });
});
