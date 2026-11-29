import { describe, expect, it } from 'vitest';
import { AssessmentEvent } from '../../src/types/models';
import {
  computeFittsAnalysis,
  computePolarAimBreakdown,
  reconstructSpatialTrials,
} from '../../src/core/analytics-engine/fittsAndPolarAnalysis';

function makeTrialEvents(params: {
  stimId: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  size: number;
  rt: number;
  hit: boolean;
  outcomeType?: string;
  isDecoy?: boolean;
}): AssessmentEvent[] {
  const events: AssessmentEvent[] = [
    {
      id: `${params.stimId}-stim`,
      sessionId: 'sess-1',
      eventType: 'stimulus_presented',
      timestampMs: 1000,
      elapsedMs: 1000,
      stimulusId: params.stimId,
      payload: {
        x: params.targetX,
        y: params.targetY,
        size: params.size,
        isDecoy: params.isDecoy ?? false,
      },
      valid: true,
      interruptionFlag: false,
    },
  ];

  if (!params.isDecoy) {
    events.push(
      {
        id: `${params.stimId}-move1`,
        sessionId: 'sess-1',
        eventType: 'pointer_move',
        timestampMs: 1120,
        elapsedMs: 1120,
        stimulusId: params.stimId,
        payload: {
          x: (params.startX + params.targetX) / 2,
          y: (params.startY + params.targetY) / 2,
        },
        valid: true,
        interruptionFlag: false,
      },
      {
        id: `${params.stimId}-click`,
        sessionId: 'sess-1',
        eventType: 'pointer_down',
        timestampMs: 1000 + params.rt,
        elapsedMs: 1000 + params.rt,
        stimulusId: params.stimId,
        actualAction: params.hit ? 'hit' : 'miss',
        payload: {
          startX: params.startX,
          startY: params.startY,
          x: params.hit ? params.targetX : params.targetX + 45,
          y: params.targetY,
          rt: params.rt,
          endpointError: params.hit ? 0 : 45,
          outcomeType: params.outcomeType ?? (params.hit ? 'on_target' : 'overshoot'),
        },
        valid: true,
        interruptionFlag: false,
      }
    );
  }

  return events;
}

describe("Fitts's Law Throughput & 8-Direction Polar Aim Analysis", () => {
  it('reconstructs spatial trials with paths and filters decoys', () => {
    const events: AssessmentEvent[] = [
      ...makeTrialEvents({
        stimId: 't1',
        startX: 100,
        startY: 200,
        targetX: 300,
        targetY: 200,
        size: 40,
        rt: 400,
        hit: true,
      }),
      ...makeTrialEvents({
        stimId: 'decoy',
        startX: 300,
        startY: 200,
        targetX: 400,
        targetY: 200,
        size: 40,
        rt: 300,
        hit: false,
        isDecoy: true,
      }),
    ];

    const trials = reconstructSpatialTrials(events);
    expect(trials).toHaveLength(1);
    expect(trials[0].stimulusId).toBe('t1');
    expect(trials[0].path).toHaveLength(1);
    expect(trials[0].hit).toBe(true);
    expect(trials[0].rtMs).toBe(400);
  });

  it("computes Shannon ID, throughput (bits/s), and Fitts's regression", () => {
    const events: AssessmentEvent[] = [
      // ID = log2(120/40 + 1) = 2 bits -> at 400ms (0.4s) => 5.0 bits/s
      ...makeTrialEvents({
        stimId: 't1',
        startX: 100,
        startY: 200,
        targetX: 220,
        targetY: 200,
        size: 40,
        rt: 400,
        hit: true,
      }),
      // ID = log2(280/40 + 1) = 3 bits -> at 500ms (0.5s) => 6.0 bits/s
      ...makeTrialEvents({
        stimId: 't2',
        startX: 100,
        startY: 200,
        targetX: 380,
        targetY: 200,
        size: 40,
        rt: 500,
        hit: true,
      }),
      // ID = log2(600/40 + 1) = 4 bits -> at 600ms (0.6s) => 6.67 bits/s
      ...makeTrialEvents({
        stimId: 't3',
        startX: 100,
        startY: 200,
        targetX: 700,
        targetY: 200,
        size: 40,
        rt: 600,
        hit: true,
      }),
    ];

    const trials = reconstructSpatialTrials(events);
    const fitts = computeFittsAnalysis(trials);

    expect(fitts.points).toHaveLength(3);
    expect(fitts.points[0].indexOfDifficultyBits).toBeCloseTo(2, 2);
    expect(fitts.points[0].throughputBitsPerSec).toBeCloseTo(5, 2);
    expect(fitts.regressionSlopeMsPerBit).toBeCloseTo(100, 1);
    expect(fitts.regressionInterceptMs).toBeCloseTo(200, 1);
    expect(fitts.meanThroughputBitsPerSec).toBeGreaterThan(5);
  });

  it('returns null Fitts summary when distance is < 15px or no valid hits', () => {
    const events = makeTrialEvents({
      stimId: 'short',
      startX: 200,
      startY: 200,
      targetX: 205,
      targetY: 204,
      size: 40,
      rt: 350,
      hit: true,
    });
    const fitts = computeFittsAnalysis(reconstructSpatialTrials(events));
    expect(fitts.points).toHaveLength(0);
    expect(fitts.meanThroughputBitsPerSec).toBeNull();
    expect(fitts.regressionSlopeMsPerBit).toBeNull();
  });

  it('classifies compass octants with North-up screen orientation and overshoot rate', () => {
    const events: AssessmentEvent[] = [
      // East hit
      ...makeTrialEvents({
        stimId: 'e1',
        startX: 400,
        startY: 250,
        targetX: 550,
        targetY: 250,
        size: 40,
        rt: 320,
        hit: true,
      }),
      // North hit (negative screen dy)
      ...makeTrialEvents({
        stimId: 'n1',
        startX: 400,
        startY: 250,
        targetX: 400,
        targetY: 100,
        size: 40,
        rt: 350,
        hit: true,
      }),
      // North overshoot miss
      ...makeTrialEvents({
        stimId: 'n2',
        startX: 400,
        startY: 250,
        targetX: 400,
        targetY: 110,
        size: 40,
        rt: 290,
        hit: false,
        outcomeType: 'overshoot',
      }),
      // South-West hit (negative dx, positive dy)
      ...makeTrialEvents({
        stimId: 'sw1',
        startX: 400,
        startY: 250,
        targetX: 300,
        targetY: 350,
        size: 40,
        rt: 420,
        hit: true,
      }),
    ];

    const polar = computePolarAimBreakdown(reconstructSpatialTrials(events));
    const east = polar.find((o) => o.octant === 'E')!;
    const north = polar.find((o) => o.octant === 'N')!;
    const sw = polar.find((o) => o.octant === 'SW')!;

    expect(east.trials).toBe(1);
    expect(east.accuracyPct).toBe(100);
    expect(east.medianRtMs).toBe(320);

    expect(north.trials).toBe(2);
    expect(north.accuracyPct).toBe(50);
    expect(north.overshootPct).toBe(50);
    expect(north.medianRtMs).toBe(350);

    expect(sw.trials).toBe(1);
    expect(sw.accuracyPct).toBe(100);
  });
});
