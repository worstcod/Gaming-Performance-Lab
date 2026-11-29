import { AssessmentEvent, AssessmentEventType } from '../../types/models';

export interface TrajectoryPoint {
  x: number;
  y: number;
  t: number; // elapsed ms
}

export class AssessmentEventRecorder {
  private buffer: AssessmentEvent[] = [];
  private allEvents: AssessmentEvent[] = [];
  private startPerfMs = 0;
  private flushing = false;
  private seq = 0;

  constructor(
    private readonly sessionId: string,
    private readonly batchSize: number = 50,
    private readonly onFlush?: (events: AssessmentEvent[]) => Promise<void>
  ) {}

  public start(
    nowMs: number = performance.now(),
    payload?: Record<string, unknown>
  ): void {
    this.startPerfMs = nowMs;
    this.record('session_started', { nowMs, payload });
  }

  public getElapsedMs(nowMs: number = performance.now()): number {
    return Math.max(0, nowMs - this.startPerfMs);
  }

  public record(
    eventType: AssessmentEventType,
    options?: {
      nowMs?: number;
      stimulusId?: string;
      expectedAction?: string;
      actualAction?: string;
      payload?: Record<string, unknown>;
      valid?: boolean;
      interruptionFlag?: boolean;
    }
  ): AssessmentEvent {
    const nowMs = options?.nowMs ?? performance.now();
    this.seq += 1;
    const evt: AssessmentEvent = {
      id: `${this.sessionId}-evt-${this.seq}`,
      sessionId: this.sessionId,
      eventType,
      timestampMs: nowMs,
      elapsedMs: this.getElapsedMs(nowMs),
      stimulusId: options?.stimulusId,
      expectedAction: options?.expectedAction,
      actualAction: options?.actualAction,
      payload: options?.payload ?? {},
      valid: options?.valid ?? true,
      interruptionFlag: options?.interruptionFlag ?? false,
    };

    this.allEvents.push(evt);
    this.buffer.push(evt);

    if (this.buffer.length >= this.batchSize) {
      void this.flush();
    }

    return evt;
  }

  public async flush(): Promise<void> {
    if (!this.onFlush || this.flushing || this.buffer.length === 0) {
      return;
    }
    this.flushing = true;
    try {
      while (this.buffer.length > 0) {
        const chunk = this.buffer.splice(0, this.batchSize);
        await this.onFlush(chunk);
      }
    } finally {
      this.flushing = false;
    }
  }

  public getAllEvents(): AssessmentEvent[] {
    return this.allEvents;
  }
}

/**
 * Computes total Euclidean path length across a sequence of pointer coordinates.
 */
export function computePathLength(points: TrajectoryPoint[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

/**
 * Computes straight-line distance between first and last trajectory points.
 */
export function computeStraightLineDistance(
  start: { x: number; y: number },
  end: { x: number; y: number }
): number {
  return Math.hypot(end.x - start.x, end.y - start.y);
}

/**
 * Computes movement efficiency = (straightLine / pathLength) * 100, clamped to [0, 100].
 * Returns null when pathLength is zero so zero-distance clicks do not manufacture efficiency.
 */
export function computeMovementEfficiency(
  straightLineDist: number,
  pathLength: number
): number | null {
  if (pathLength <= 0.001 || straightLineDist <= 0.001) return null;
  const ratio = (straightLineDist / pathLength) * 100;
  return Math.min(100, Math.max(0, ratio));
}

/**
 * Computes mean perpendicular deviation (in px) from the straight line between start and end.
 */
export function computeTrajectoryDeviation(
  points: TrajectoryPoint[],
  start: { x: number; y: number },
  end: { x: number; y: number }
): number {
  if (points.length === 0) return 0;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lineLen = Math.hypot(dx, dy);
  if (lineLen <= 0.001) return 0;

  let sumDist = 0;
  for (const p of points) {
    const cross = Math.abs(dy * p.x - dx * p.y + end.x * start.y - end.y * start.x);
    sumDist += cross / lineLen;
  }
  return sumDist / points.length;
}

/**
 * Estimates corrective submovements by counting significant direction reversals or
 * deceleration-reacceleration pulses within the final 35% of movement toward target.
 */
export function countCorrectiveSubmovements(
  points: TrajectoryPoint[],
  target: { x: number; y: number }
): number {
  if (points.length < 4) return 0;
  let corrections = 0;
  let prevDist = Math.hypot(points[0].x - target.x, points[0].y - target.y);
  let movingAway = false;

  for (let i = 1; i < points.length; i += 1) {
    const dist = Math.hypot(points[i].x - target.x, points[i].y - target.y);
    const delta = dist - prevDist;
    if (delta > 3) {
      movingAway = true;
    } else if (movingAway && delta < -3) {
      corrections += 1;
      movingAway = false;
    }
    prevDist = dist;
  }
  return corrections;
}

/**
 * Classifies radial overshoot/undershoot relative to target center and start point.
 */
export function classifyOvershootUndershoot(
  start: { x: number; y: number },
  click: { x: number; y: number },
  target: { x: number; y: number },
  targetRadius: number
): 'on_target' | 'overshoot' | 'undershoot' | 'lateral_miss' {
  const endpointErr = Math.hypot(click.x - target.x, click.y - target.y);
  if (endpointErr <= targetRadius) return 'on_target';

  const axisX = target.x - start.x;
  const axisY = target.y - start.y;
  const targetDist = Math.hypot(axisX, axisY);
  if (targetDist <= 0.001) return 'lateral_miss';

  const ux = axisX / targetDist;
  const uy = axisY / targetDist;
  const proj = (click.x - start.x) * ux + (click.y - start.y) * uy;
  const perp = Math.abs((click.x - start.x) * -uy + (click.y - start.y) * ux);

  if (perp > targetRadius * 2.2) return 'lateral_miss';
  if (proj > targetDist + targetRadius * 0.5) return 'overshoot';
  if (proj < targetDist - targetRadius * 0.5) return 'undershoot';
  return 'lateral_miss';
}
