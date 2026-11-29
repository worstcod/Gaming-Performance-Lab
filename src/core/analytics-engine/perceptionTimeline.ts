import { AssessmentEvent } from '../../types/models';
import { median, roundTo } from '../analytics-engine/metricCalculator';

export interface PerceptionActionTimelineSummary {
  totalObservedTrials: number;
  stimulusToFirstMoveMs: number | null;
  observedMovementDurationMs: number | null;
  cursorArrivalToClickMs: number | null;
  stimulusToActionMs: number | null;
  limitationsNote: string;
}

/**
 * Extracts observable Perception-to-Action intervals from raw AssessmentEvents.
 * Only reports intervals whose exact start/end events were reliably recorded;
 * never fabricates physical mouse onset timestamps.
 */
export function computePerceptionActionTimeline(
  events: AssessmentEvent[]
): PerceptionActionTimelineSummary {
  const byStimulus = new Map<string, AssessmentEvent[]>();
  for (const evt of events) {
    if (!evt.valid || !evt.stimulusId) continue;
    const list = byStimulus.get(evt.stimulusId) ?? [];
    list.push(evt);
    byStimulus.set(evt.stimulusId, list);
  }

  const stimToMove: number[] = [];
  const moveDur: number[] = [];
  const arrivalToClick: number[] = [];
  const stimToAction: number[] = [];

  for (const group of byStimulus.values()) {
    const stim = group.find((e) => e.eventType === 'stimulus_presented');
    const firstMove = group.find((e) => e.eventType === 'pointer_move');
    const entered = group.find((e) => e.eventType === 'target_entered');
    const action = group.find(
      (e) => e.eventType === 'pointer_down' || e.eventType === 'key_down'
    );

    if (!stim || !action) continue;
    const total = action.elapsedMs - stim.elapsedMs;
    if (total >= 100 && total <= 10000) {
      stimToAction.push(total);
    }

    if (firstMove && firstMove.elapsedMs >= stim.elapsedMs) {
      const init = firstMove.elapsedMs - stim.elapsedMs;
      if (init >= 60 && init <= 5000) {
        stimToMove.push(init);
      }
      if (entered && entered.elapsedMs >= firstMove.elapsedMs) {
        moveDur.push(entered.elapsedMs - firstMove.elapsedMs);
        if (action.elapsedMs >= entered.elapsedMs) {
          arrivalToClick.push(action.elapsedMs - entered.elapsedMs);
        }
      }
    }
  }

  return {
    totalObservedTrials: byStimulus.size,
    stimulusToFirstMoveMs: stimToMove.length > 0 ? roundTo(median(stimToMove), 1) : null,
    observedMovementDurationMs: moveDur.length > 0 ? roundTo(median(moveDur), 1) : null,
    cursorArrivalToClickMs: arrivalToClick.length > 0 ? roundTo(median(arrivalToClick), 1) : null,
    stimulusToActionMs: stimToAction.length > 0 ? roundTo(median(stimToAction), 1) : null,
    limitationsNote:
      'Intervals reflect software-observed browser/OS event delivery timestamps. Physical muscle or sensor onset prior to the first pointer_move event is not directly observable.',
  };
}
