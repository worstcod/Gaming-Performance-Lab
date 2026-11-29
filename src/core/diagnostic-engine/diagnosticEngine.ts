import {
  AssessmentSession,
  ConfidenceLevel,
  DeviceProfile,
  DiagnosticFinding,
  DiagnosticReport,
  FailureCategory,
} from '../../types/models';
import { getMetricValue } from '../analytics-engine/scoringEngine';
import { mean, roundTo } from '../analytics-engine/metricCalculator';

interface EvidenceMetricRef {
  metricName: string;
  label: string;
  value: number;
  unit: string;
  sessionId: string;
}

export interface DiagnosticRuleContext {
  completedSessions: AssessmentSession[];
  interruptedSessions: AssessmentSession[];
  latestDevice: DeviceProfile | null;
}

/**
 * Documented confidence classification rules:
 * - High: >= 3 completed observations supporting the pattern with zero invalid/interrupted contamination in those exercises.
 * - Moderate: 2 completed observations, OR 1 observation corroborated by a related domain finding.
 * - Low: Single observation only, or underlying sessions had device/calibration gaps or interruptions.
 */
function resolveConfidence(
  observationCount: number,
  corroborated = false,
  hasDataQualityIssue = false
): { level: ConfidenceLevel; rationale: string } {
  if (hasDataQualityIssue) {
    return {
      level: 'low',
      rationale: `Confidence downgraded to low due to interrupted sessions or unverified calibration in the current profile (${observationCount} observation(s)).`,
    };
  }
  if (observationCount >= 3) {
    return {
      level: 'high',
      rationale: `Supported by ${observationCount} independent completed observations without interruption flags.`,
    };
  }
  if (observationCount === 2 || (observationCount === 1 && corroborated)) {
    return {
      level: 'moderate',
      rationale:
        observationCount === 2
          ? 'Supported by 2 completed observations; run a third session to reach high confidence.'
          : '1 direct observation corroborated by related cross-domain measurements.',
    };
  }
  return {
    level: 'low',
    rationale:
      'Based on a single session observation. Repeat the assessment or run the recommended follow-up test before drawing firm conclusions.',
  };
}

function collectMetricRefs(
  sessions: AssessmentSession[],
  metricName: string
): EvidenceMetricRef[] {
  const refs: EvidenceMetricRef[] = [];
  for (const s of sessions) {
    const found = s.metrics.find((m) => m.name === metricName && m.valid);
    if (found) {
      refs.push({
        metricName: found.name,
        label: found.label,
        value: found.value,
        unit: found.unit,
        sessionId: s.id,
      });
    }
  }
  return refs;
}

function createFinding(params: {
  id: string;
  ruleId: string;
  category: FailureCategory;
  title: string;
  observed: string;
  supportingMeasurements: EvidenceMetricRef[];
  sessionIds: string[];
  observationCount: number;
  whyItMatters: string;
  corroborated?: boolean;
  hasDataQualityIssue?: boolean;
  alternativeExplanations: string[];
  whatCannotBeConcluded: string;
  recommendedFollowUp: string;
  suggestedTrainingFocus: string[];
  severityScore: number;
}): DiagnosticFinding {
  const conf = resolveConfidence(
    params.observationCount,
    params.corroborated,
    params.hasDataQualityIssue
  );
  return {
    id: params.id,
    ruleId: params.ruleId,
    category: params.category,
    title: params.title,
    observed: params.observed,
    supportingMeasurements: params.supportingMeasurements,
    sessionIds: params.sessionIds,
    observationCount: params.observationCount,
    whyItMatters: params.whyItMatters,
    confidence: conf.level,
    confidenceRationale: conf.rationale,
    alternativeExplanations: params.alternativeExplanations,
    whatCannotBeConcluded: params.whatCannotBeConcluded,
    recommendedFollowUp: params.recommendedFollowUp,
    suggestedTrainingFocus: params.suggestedTrainingFocus,
    severityScore: Math.min(100, Math.max(0, roundTo(params.severityScore, 0))),
  };
}

export function generateDiagnosticReport(params: {
  reportId: string;
  playerId: string;
  sessions: AssessmentSession[];
  latestDevice: DeviceProfile | null;
  triggerSessionId?: string | null;
}): DiagnosticReport {
  const completed = params.sessions.filter((s) => s.status === 'completed');
  const interrupted = params.sessions.filter((s) => s.status === 'interrupted');
  const findings: DiagnosticFinding[] = [];
  const dataQualityNotes: string[] = [];

  if (interrupted.length > 0) {
    dataQualityNotes.push(
      `${interrupted.length} interrupted session(s) were excluded from metric aggregation.`
    );
  }
  if (!params.latestDevice || !params.latestDevice.calibration.cursorAlignmentVerified) {
    dataQualityNotes.push(
      'Cursor/display calibration has not been recently verified; spatial pixel metrics assume uncalibrated scaling.'
    );
  }
  if (completed.length < 3) {
    dataQualityNotes.push(
      `Only ${completed.length} completed assessment session(s) available; cross-domain diagnostic certainty improves after completing additional domains.`
    );
  }

  const hasCalibrationWarning =
    !params.latestDevice ||
    !params.latestDevice.calibration.cursorAlignmentVerified ||
    !params.latestDevice.calibration.keyRecognitionVerified ||
    params.sessions.some((s) => s.status === 'interrupted');

  // 1. Stationary Precision vs Moving-Target Tracking Divergence (Section 9.3 canonical scenario)
  const stationaryMouse = completed.filter(
    (s) =>
      s.assessmentType === 'mouse_basic_acquisition' ||
      s.assessmentType === 'mouse_precision'
  );
  const trackingMouse = completed.filter(
    (s) =>
      s.assessmentType === 'mouse_tracking' ||
      s.assessmentType === 'mouse_tracking_alt'
  );
  const stationaryAccs = stationaryMouse
    .map((s) => getMetricValue(s.metrics, 'accuracy_pct'))
    .filter((v): v is number => v !== null);
  const trackingZones = trackingMouse
    .map((s) => getMetricValue(s.metrics, 'time_in_zone_pct'))
    .filter((v): v is number => v !== null);
  const trackingRmses = trackingMouse
    .map((s) => getMetricValue(s.metrics, 'tracking_error_px'))
    .filter((v): v is number => v !== null);

  if (trackingZones.length > 0 && mean(trackingZones) < 68) {
    const avgZone = roundTo(mean(trackingZones), 1);
    const avgRmse = trackingRmses.length > 0 ? roundTo(mean(trackingRmses), 1) : null;
    const stationaryStrong = stationaryAccs.length > 0 && mean(stationaryAccs) >= 82;
    const sessionIds = trackingMouse.map((s) => s.id);
    const refs = [
      ...collectMetricRefs(trackingMouse, 'time_in_zone_pct'),
      ...collectMetricRefs(trackingMouse, 'tracking_error_px'),
      ...(stationaryStrong ? collectMetricRefs(stationaryMouse, 'accuracy_pct') : []),
    ];

    findings.push(
      createFinding({
        id: `${params.reportId}-f-tracking`,
        ruleId: 'RULE_TRACKING_INSTABILITY',
        category: 'tracking_instability',
        title: stationaryStrong
          ? 'Dynamic Target Tracking Trails Stationary Precision'
          : 'Elevated Moving-Target Tracking Error',
        observed: stationaryStrong
          ? `Stationary aiming accuracy averaged ${roundTo(mean(stationaryAccs), 1)}%, whereas dynamic target time-on-target averaged ${avgZone}%${avgRmse !== null ? ` (RMSE ${avgRmse} px)` : ''}.`
          : `Time-on-target during dynamic tracking averaged ${avgZone}%${avgRmse !== null ? ` with ${avgRmse} px RMSE` : ''}.`,
        supportingMeasurements: refs,
        sessionIds,
        observationCount: trackingMouse.length,
        corroborated: stationaryStrong,
        hasDataQualityIssue: hasCalibrationWarning,
        whyItMatters:
          'In FPS engagements, opponents rarely remain stationary; weak pursuit tracking reduces sustained damage output even when flick/click precision is solid.',
        alternativeExplanations: [
          'Sensitivity or DPI configuration may feel too fast or too slow for smooth continuous pursuit.',
          'Display refresh rate or mouse pad surface friction may limit fine velocity matching.',
        ],
        whatCannotBeConcluded:
          'This does not prove poor visual perception or slow reaction speed; it isolates continuous motor velocity matching.',
        recommendedFollowUp:
          'Run Motion Direction Perception and Dynamic Target Tracking across speed tiers to separate motion perception from hand tracking.',
        suggestedTrainingFocus: ['mouse_tracking', 'coordination_fps_integrated'],
        severityScore: clampSeverity(85 - avgZone),
      })
    );
  }

  // 2. Stationary Precision / Endpoint Error
  const endpointErrs = stationaryMouse
    .map((s) => getMetricValue(s.metrics, 'endpoint_error_px'))
    .filter((v): v is number => v !== null);
  if (
    stationaryMouse.length > 0 &&
    ((stationaryAccs.length > 0 && mean(stationaryAccs) < 78) ||
      (endpointErrs.length > 0 && mean(endpointErrs) > 16))
  ) {
    const avgAcc = stationaryAccs.length > 0 ? roundTo(mean(stationaryAccs), 1) : 0;
    const avgErr = endpointErrs.length > 0 ? roundTo(mean(endpointErrs), 1) : 0;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-precision`,
        ruleId: 'RULE_PRECISION_ERROR',
        category: 'precision_error',
        title: 'Stationary Target Endpoint Precision Gap',
        observed: `Stationary target accuracy averaged ${avgAcc}% with mean endpoint error of ${avgErr} px.`,
        supportingMeasurements: [
          ...collectMetricRefs(stationaryMouse, 'accuracy_pct'),
          ...collectMetricRefs(stationaryMouse, 'endpoint_error_px'),
        ],
        sessionIds: stationaryMouse.map((s) => s.id),
        observationCount: stationaryMouse.length,
        hasDataQualityIssue: hasCalibrationWarning,
        whyItMatters:
          'Inconsistent final target placement forces extra micro-corrections before firing, increasing time-to-kill.',
        alternativeExplanations: [
          'Rushing clicks before deceleration completes (speed-accuracy trade-off).',
          'Excessively high mouse DPI/sensitivity reducing fine pixel control.',
        ],
        whatCannotBeConcluded:
          'Cannot determine whether the root cause is motor deceleration error or hardware sensitivity without checking overshoot/undershoot and DPI.',
        recommendedFollowUp:
          'Run Micro-Precision Aiming and Multi-Angle Flicking to inspect overshoot vs undershoot ratios.',
        suggestedTrainingFocus: ['mouse_precision', 'mouse_basic_acquisition'],
        severityScore: clampSeverity((85 - avgAcc) * 1.4),
      })
    );
  }

  // 3. Movement Inefficiency / Overshoot
  const flickSessions = completed.filter(
    (s) => s.assessmentType === 'mouse_flicking' || s.assessmentType === 'mouse_basic_acquisition'
  );
  const effVals = flickSessions
    .map((s) => getMetricValue(s.metrics, 'movement_efficiency_pct'))
    .filter((v): v is number => v !== null);
  const overshootVals = flickSessions
    .map((s) => getMetricValue(s.metrics, 'overshoot_rate_pct'))
    .filter((v): v is number => v !== null);

  if (
    (effVals.length > 0 && mean(effVals) < 78) ||
    (overshootVals.length > 0 && mean(overshootVals) > 25)
  ) {
    const avgEff = effVals.length > 0 ? roundTo(mean(effVals), 1) : null;
    const avgOver = overshootVals.length > 0 ? roundTo(mean(overshootVals), 1) : null;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-movement`,
        ruleId: 'RULE_MOVEMENT_INEFFICIENCY',
        category: 'movement_inefficiency',
        title: 'Curved Cursor Paths or Ballistic Overshoot',
        observed: `${avgEff !== null ? `Movement path efficiency averaged ${avgEff}%` : 'Elevated trajectory curvature'}${avgOver !== null ? ` with ${avgOver}% overshoot rate` : ''}.`,
        supportingMeasurements: [
          ...collectMetricRefs(flickSessions, 'movement_efficiency_pct'),
          ...collectMetricRefs(flickSessions, 'overshoot_rate_pct'),
          ...collectMetricRefs(flickSessions, 'corrective_movements_mean'),
        ],
        sessionIds: flickSessions.map((s) => s.id),
        observationCount: flickSessions.length,
        hasDataQualityIssue: hasCalibrationWarning,
        whyItMatters:
          'Overshooting or curved trajectories add corrective submovements and delay target acquisition.',
        alternativeExplanations: [
          'Windows "Enhance pointer precision" acceleration can alter ballistic distance scaling.',
          'Mouse grip or wrist/arm pivot limits at wide angles.',
        ],
        whatCannotBeConcluded:
          'Does not automatically indicate poor visual localization; check angular breakdown and OS pointer settings.',
        recommendedFollowUp:
          'Verify mouse calibration settings and run Multi-Angle Flicking at controlled tempo.',
        suggestedTrainingFocus: ['mouse_flicking', 'mouse_precision'],
        severityScore: clampSeverity(
          Math.max(avgEff !== null ? 88 - avgEff : 0, avgOver !== null ? avgOver * 1.3 : 0)
        ),
      })
    );
  }

  // 4. Coordination Interference (Dual-Task Cost / Integrated FPS drop)
  const dualSessions = completed.filter((s) => s.assessmentType === 'coordination_dual_task');
  const dualAccCosts = dualSessions
    .map((s) => getMetricValue(s.metrics, 'dual_task_accuracy_cost_pct'))
    .filter((v): v is number => v !== null);
  const dualRtCosts = dualSessions
    .map((s) => getMetricValue(s.metrics, 'dual_task_rt_cost_pct'))
    .filter((v): v is number => v !== null);

  const isolatedKb = completed.filter((s) => s.domain === 'keyboard');
  const kbAccs = isolatedKb
    .map((s) => getMetricValue(s.metrics, 'accuracy_pct'))
    .filter((v): v is number => v !== null);

  if (
    (dualAccCosts.length > 0 && mean(dualAccCosts) > 12) ||
    (dualRtCosts.length > 0 && mean(dualRtCosts) > 18)
  ) {
    const avgAccCost = dualAccCosts.length > 0 ? roundTo(mean(dualAccCosts), 1) : 0;
    const avgRtCost = dualRtCosts.length > 0 ? roundTo(mean(dualRtCosts), 1) : 0;
    const isolatedStrong = kbAccs.length > 0 && mean(kbAccs) >= 85;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-coordination`,
        ruleId: 'RULE_COORDINATION_INTERFERENCE',
        category: 'coordination_interference',
        title: isolatedStrong
          ? 'Mouse-Keyboard Dual-Task Interference Despite Strong Isolated Control'
          : 'Significant Dual-Task Mouse-Keyboard Coordination Cost',
        observed: `Combining mouse tracking with keyboard inputs produced ${avgAccCost}% accuracy cost and ${avgRtCost}% response-time cost relative to single-task baselines.`,
        supportingMeasurements: [
          ...collectMetricRefs(dualSessions, 'dual_task_accuracy_cost_pct'),
          ...collectMetricRefs(dualSessions, 'dual_task_rt_cost_pct'),
          ...(isolatedStrong ? collectMetricRefs(isolatedKb, 'accuracy_pct') : []),
        ],
        sessionIds: dualSessions.map((s) => s.id),
        observationCount: dualSessions.length,
        corroborated: isolatedStrong,
        whyItMatters:
          'FPS gameplay requires simultaneous movement and aiming. High dual-task cost means isolated aim or WASD drills alone will not solve in-game breakdowns.',
        alternativeExplanations: [
          'Divided visual attention between tracking zone and key prompt banner.',
          'Motor synchronization interference when switching strafe directions.',
        ],
        whatCannotBeConcluded:
          'Cannot attribute all cost to motor interference vs divided attention without comparing Divided Attention cognitive results.',
        recommendedFollowUp:
          'Run Integrated FPS Combat Scenario and Divided Attention Dual-Stream.',
        suggestedTrainingFocus: ['coordination_dual_task', 'coordination_fps_integrated'],
        severityScore: clampSeverity(Math.max(avgAccCost * 1.8, avgRtCost * 1.4)),
      })
    );
  }

  // 5. Response Initiation Delay vs Decision/Choice Delay
  const simpleReaction = completed.filter((s) => s.assessmentType === 'reaction_simple');
  const choiceReaction = completed.filter(
    (s) => s.assessmentType === 'reaction_choice' || s.assessmentType === 'reaction_multi_stimulus'
  );
  const simpleRts = simpleReaction
    .map((s) => getMetricValue(s.metrics, 'median_rt_ms'))
    .filter((v): v is number => v !== null);
  const choiceRts = choiceReaction
    .map((s) => getMetricValue(s.metrics, 'median_rt_ms'))
    .filter((v): v is number => v !== null);

  if (simpleRts.length > 0 && mean(simpleRts) > 290) {
    const avgSimple = roundTo(mean(simpleRts), 1);
    findings.push(
      createFinding({
        id: `${params.reportId}-f-initiation`,
        ruleId: 'RULE_RESPONSE_INITIATION_DELAY',
        category: 'response_initiation_delay',
        title: 'Elevated Simple Visual Response Initiation Latency',
        observed: `Median simple visual reaction latency averaged ${avgSimple} ms across ${simpleReaction.length} session(s).`,
        supportingMeasurements: collectMetricRefs(simpleReaction, 'median_rt_ms'),
        sessionIds: simpleReaction.map((s) => s.id),
        observationCount: simpleReaction.length,
        whyItMatters:
          'Baseline stimulus-to-response initiation sets a floor for peek reactions and sudden visual events.',
        alternativeExplanations: [
          '60 Hz display refresh or wireless input latency can add 15–30 ms.',
          'Conservative response strategy avoiding anticipatory triggers.',
        ],
        whatCannotBeConcluded:
          'Does not imply general cognitive slowness or neurological impairment.',
        recommendedFollowUp:
          'Check Display & Mouse settings in Calibration and compare against Choice Reaction.',
        suggestedTrainingFocus: ['reaction_simple', 'reaction_go_nogo'],
        severityScore: clampSeverity((avgSimple - 230) * 0.45),
      })
    );
  }

  if (choiceRts.length > 0 && mean(choiceRts) > 460) {
    const avgChoice = roundTo(mean(choiceRts), 1);
    const simpleFast = simpleRts.length > 0 && mean(simpleRts) <= 275;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-decision-delay`,
        ruleId: 'RULE_DECISION_ERROR_LATENCY',
        category: 'decision_error',
        title: simpleFast
          ? 'Choice Selection Bottleneck Despite Fast Simple Reaction'
          : 'Elevated Choice & Multi-Target Decision Latency',
        observed: `Choice reaction median RT averaged ${avgChoice} ms${simpleFast ? ` (compared with ${roundTo(mean(simpleRts), 1)} ms simple RT)` : ''}.`,
        supportingMeasurements: [
          ...collectMetricRefs(choiceReaction, 'median_rt_ms'),
          ...collectMetricRefs(choiceReaction, 'accuracy_pct'),
        ],
        sessionIds: choiceReaction.map((s) => s.id),
        observationCount: choiceReaction.length,
        corroborated: simpleFast,
        whyItMatters:
          'Selecting among competing responses or threat priorities slows down target engagement in multi-opponent scenarios.',
        alternativeExplanations: [
          'Unfamiliar stimulus-to-key mapping during early trials.',
          'Intentional accuracy preservation under multi-alternative uncertainty.',
        ],
        whatCannotBeConcluded:
          'Cannot isolate stimulus discrimination time from response-selection mapping without Visual Discrimination.',
        recommendedFollowUp:
          'Run Multi-Target Threat Prioritization and Visual Feature Discrimination.',
        suggestedTrainingFocus: ['reaction_choice', 'decision_target_priority'],
        severityScore: clampSeverity((avgChoice - 380) * 0.35),
      })
    );
  }

  // 6. Action Execution / Response Inhibition False Alarms
  const goNoGoSessions = completed.filter(
    (s) =>
      s.assessmentType === 'reaction_go_nogo' ||
      s.assessmentType === 'cognitive_inhibition' ||
      s.assessmentType === 'cognitive_sustained_attention'
  );
  const faRates = goNoGoSessions
    .map((s) => getMetricValue(s.metrics, 'false_alarm_rate_pct'))
    .filter((v): v is number => v !== null);
  const anticipatoryCounts = completed
    .map((s) => getMetricValue(s.metrics, 'anticipatory_count'))
    .filter((v): v is number => v !== null);

  if (
    (faRates.length > 0 && mean(faRates) > 18) ||
    (anticipatoryCounts.length > 0 && mean(anticipatoryCounts) >= 3)
  ) {
    const avgFa = faRates.length > 0 ? roundTo(mean(faRates), 1) : 0;
    const antSessions = completed.filter(
      (s) => (getMetricValue(s.metrics, 'anticipatory_count') ?? 0) >= 3
    );
    const affectedSessions = goNoGoSessions.length > 0 ? goNoGoSessions : antSessions;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-inhibition`,
        ruleId: 'RULE_ACTION_EXECUTION_INHIBITION',
        category: 'action_execution_error',
        title: 'Premature Triggering / Elevated False-Alarm Rate',
        observed: `False-alarm rate averaged ${avgFa}% on inhibition/No-Go trials with ${roundTo(mean(anticipatoryCounts.length ? anticipatoryCounts : [0]), 1)} anticipatory triggers.`,
        supportingMeasurements: [
          ...collectMetricRefs(goNoGoSessions, 'false_alarm_rate_pct'),
          ...collectMetricRefs(goNoGoSessions, 'd_prime'),
          ...collectMetricRefs(antSessions, 'anticipatory_count'),
        ],
        sessionIds: affectedSessions.map((s) => s.id),
        observationCount: affectedSessions.length || 1,
        whyItMatters:
          'Firing on decoys or friendly cues sacrifices ammo, reveals position, and signals an impulsive speed-accuracy trade-off.',
        alternativeExplanations: [
          'Expectation bias from high Go-trial frequency.',
          'Attempting to force artificially low reaction times.',
        ],
        whatCannotBeConcluded:
          'This is task-specific motor inhibition; it does not diagnose clinical impulsivity or ADHD.',
        recommendedFollowUp:
          'Run Go/No-Go Reaction and Conflicting Cue Decision Task emphasizing d-prime balance.',
        suggestedTrainingFocus: ['reaction_go_nogo', 'cognitive_inhibition'],
        severityScore: clampSeverity(avgFa * 2.2),
      })
    );
  }

  // 7. Visual Detection / Recognition Error
  const visualSessions = completed.filter((s) => s.domain === 'visual');
  const visualAccs = visualSessions
    .map((s) => getMetricValue(s.metrics, 'accuracy_pct'))
    .filter((v): v is number => v !== null);
  const visualRts = visualSessions
    .map((s) => getMetricValue(s.metrics, 'median_rt_ms'))
    .filter((v): v is number => v !== null);
  if (
    visualSessions.length > 0 &&
    ((visualAccs.length > 0 && mean(visualAccs) < 80) ||
      (visualRts.length > 0 && mean(visualRts) > 1050))
  ) {
    const avgVAcc = visualAccs.length > 0 ? roundTo(mean(visualAccs), 1) : 0;
    const avgVRt = visualRts.length > 0 ? roundTo(mean(visualRts), 1) : 0;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-visual`,
        ruleId: 'RULE_VISUAL_RECOGNITION',
        category: avgVAcc < 80 ? 'recognition_error' : 'detection_error',
        title: 'Visual Search & Discrimination Efficiency Gap',
        observed: `Visual perception tasks averaged ${avgVAcc}% accuracy and ${avgVRt} ms search/discrimination latency.`,
        supportingMeasurements: [
          ...collectMetricRefs(visualSessions, 'accuracy_pct'),
          ...collectMetricRefs(visualSessions, 'median_rt_ms'),
        ],
        sessionIds: visualSessions.map((s) => s.id),
        observationCount: visualSessions.length,
        whyItMatters:
          'Delayed visual discrimination or missed peripheral cues leave less time for motor execution.',
        alternativeExplanations: [
          'Search latency includes mouse movement time to click discovered targets.',
          'Display contrast or target color theme preference.',
        ],
        whatCannotBeConcluded:
          'Software visual tasks are not optometric or clinical visual-field assessments.',
        recommendedFollowUp:
          'Compare Visual Target Detection against Conjunction Visual Search.',
        suggestedTrainingFocus: ['visual_search', 'visual_discrimination'],
        severityScore: clampSeverity(Math.max(85 - avgVAcc, (avgVRt - 700) * 0.08)),
      })
    );
  }

  // 8. Keyboard Execution Error
  const kbCombos = completed.filter(
    (s) => s.assessmentType === 'keyboard_combinations' || s.assessmentType === 'keyboard_directional'
  );
  const kbComboAccs = kbCombos
    .map((s) => getMetricValue(s.metrics, 'accuracy_pct'))
    .filter((v): v is number => v !== null);
  if (kbCombos.length > 0 && kbComboAccs.length > 0 && mean(kbComboAccs) < 82) {
    const avgKb = roundTo(mean(kbComboAccs), 1);
    findings.push(
      createFinding({
        id: `${params.reportId}-f-keyboard`,
        ruleId: 'RULE_KEYBOARD_EXECUTION',
        category: 'action_execution_error',
        title: 'Keyboard Directional / Chord Execution Inaccuracy',
        observed: `Directional and multi-key keyboard tasks averaged ${avgKb}% execution accuracy.`,
        supportingMeasurements: [
          ...collectMetricRefs(kbCombos, 'accuracy_pct'),
          ...collectMetricRefs(kbCombos, 'transition_time_ms'),
        ],
        sessionIds: kbCombos.map((s) => s.id),
        observationCount: kbCombos.length,
        whyItMatters:
          'Sloppy key transitions or dropped modifiers disrupt counter-strafing and movement predictability.',
        alternativeExplanations: [
          'Keyboard rollover (2KRO) hardware limitations on 3-key combinations.',
          'Unfamiliar default key bindings relative to personal game config.',
        ],
        whatCannotBeConcluded:
          'Check Device Profile key bindings before attributing low scores to finger coordination.',
        recommendedFollowUp:
          'Verify custom movement/action bindings in Calibration and re-run Directional Switching.',
        suggestedTrainingFocus: ['keyboard_directional', 'keyboard_combinations'],
        severityScore: clampSeverity((88 - avgKb) * 1.4),
      })
    );
  }

  // 9. Timing Error (Anticipatory Coincidence)
  const timingSessions = completed.filter((s) => s.assessmentType === 'reaction_anticipatory');
  const absTimingErrs = timingSessions
    .map((s) => getMetricValue(s.metrics, 'abs_timing_error_ms'))
    .filter((v): v is number => v !== null);
  if (absTimingErrs.length > 0 && mean(absTimingErrs) > 75) {
    const avgTiming = roundTo(mean(absTimingErrs), 1);
    findings.push(
      createFinding({
        id: `${params.reportId}-f-timing`,
        ruleId: 'RULE_TIMING_ERROR',
        category: 'timing_error',
        title: 'Spatiotemporal Coincidence Timing Error',
        observed: `Mean absolute coincidence timing error was ${avgTiming} ms.`,
        supportingMeasurements: [
          ...collectMetricRefs(timingSessions, 'abs_timing_error_ms'),
          ...collectMetricRefs(timingSessions, 'timing_bias_ms'),
        ],
        sessionIds: timingSessions.map((s) => s.id),
        observationCount: timingSessions.length,
        whyItMatters:
          'Predicting when a moving target crosses a crosshair angle relies on accurate temporal estimation.',
        alternativeExplanations: [
          'Frame-rate jitter or unfamiliar target velocity.',
        ],
        whatCannotBeConcluded:
          'Single-axis bar timing may differ from 3D depth-cued target intercepts.',
        recommendedFollowUp: 'Re-test Anticipatory Coincidence Timing alongside Motion Perception.',
        suggestedTrainingFocus: ['reaction_anticipatory', 'visual_motion'],
        severityScore: clampSeverity((avgTiming - 45) * 0.65),
      })
    );
  }

  // 10. Consistency & Block-Level Performance Deterioration
  const enduranceSessions = completed.filter(
    (s) =>
      s.domain === 'consistency' ||
      getMetricValue(s.metrics, 'endurance_accuracy_drift_pct') !== null
  );
  const accDrifts = enduranceSessions
    .map((s) => getMetricValue(s.metrics, 'endurance_accuracy_drift_pct'))
    .filter((v): v is number => v !== null);
  const rtCvs = completed
    .map((s) => getMetricValue(s.metrics, 'rt_cv_pct'))
    .filter((v): v is number => v !== null);

  if (
    (accDrifts.length > 0 && mean(accDrifts) <= -8) ||
    (rtCvs.length > 0 && mean(rtCvs) > 26)
  ) {
    const avgDrift = accDrifts.length > 0 ? roundTo(mean(accDrifts), 1) : 0;
    const avgCv = rtCvs.length > 0 ? roundTo(mean(rtCvs), 1) : 0;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-consistency`,
        ruleId: 'RULE_CONSISTENCY_DRIFT',
        category: 'consistency_problem',
        title: 'Within-Session Performance Deterioration or High Variability',
        observed: `Later-block accuracy drifted by ${avgDrift}% with response-time coefficient of variation at ${avgCv}%.`,
        supportingMeasurements: [
          ...collectMetricRefs(enduranceSessions, 'endurance_accuracy_drift_pct'),
          ...collectMetricRefs(completed, 'rt_cv_pct'),
        ],
        sessionIds: enduranceSessions.map((s) => s.id),
        observationCount: Math.max(enduranceSessions.length, rtCvs.length),
        whyItMatters:
          'Performance drops or erratic timing late in a match undermine clutch reliability.',
        alternativeExplanations: [
          'Boredom, brief visual distraction, or pacing shifts rather than physiological fatigue.',
        ],
        whatCannotBeConcluded:
          'Observed deterioration across blocks cannot be labeled clinical fatigue without physiological or repeated-session confirmation.',
        recommendedFollowUp:
          'Run Multi-Block Consistency & Endurance under rested vs post-session conditions.',
        suggestedTrainingFocus: ['endurance_sustained_block', 'cognitive_sustained_attention'],
        severityScore: clampSeverity(Math.max(Math.abs(avgDrift) * 3, (avgCv - 18) * 2.2)),
      })
    );
  }

  // 11. Decision-Making Priority / Conflicting Cue Breakdown
  const decisionSessions = completed.filter((s) => s.domain === 'decision_making');
  const decisionAccs = decisionSessions
    .map((s) => getMetricValue(s.metrics, 'accuracy_pct'))
    .filter((v): v is number => v !== null);
  const decisionRts = decisionSessions
    .map((s) => getMetricValue(s.metrics, 'median_rt_ms'))
    .filter((v): v is number => v !== null);
  if (
    decisionSessions.length > 0 &&
    ((decisionAccs.length > 0 && mean(decisionAccs) < 82) ||
      (decisionRts.length > 0 && mean(decisionRts) > 850))
  ) {
    const avgDAcc = decisionAccs.length > 0 ? roundTo(mean(decisionAccs), 1) : 0;
    const avgDRt = decisionRts.length > 0 ? roundTo(mean(decisionRts), 1) : 0;
    findings.push(
      createFinding({
        id: `${params.reportId}-f-decision`,
        ruleId: 'RULE_DECISION_PRIORITY_CONFLICT',
        category: 'decision_error',
        title: 'Target Prioritization or Conflicting-Cue Resolution Gap',
        observed: `Decision-making assessments averaged ${avgDAcc}% accuracy at ${avgDRt} ms resolution latency.`,
        supportingMeasurements: [
          ...collectMetricRefs(decisionSessions, 'accuracy_pct'),
          ...collectMetricRefs(decisionSessions, 'median_rt_ms'),
        ],
        sessionIds: decisionSessions.map((s) => s.id),
        observationCount: decisionSessions.length,
        hasDataQualityIssue: hasCalibrationWarning,
        whyItMatters:
          'Selecting lower-priority targets or failing to suppress conflicting cues costs decisive engagements even when raw aim is accurate.',
        alternativeExplanations: [
          'Mid-session rule shifts require deliberate rule checking before ballistic flick execution.',
        ],
        whatCannotBeConcluded:
          'This measures task-specific visual rule prioritization rather than tactical game sense.',
        recommendedFollowUp:
          'Alternate Multi-Target Threat Prioritization and Conflicting Cue Decision Task focusing on rule compliance.',
        suggestedTrainingFocus: ['decision_target_priority', 'decision_conflicting_cues'],
        severityScore: clampSeverity(Math.max(85 - avgDAcc, (avgDRt - 650) * 0.08)),
      })
    );
  }

  if (hasCalibrationWarning) {
    for (const f of findings) {
      const downgraded = resolveConfidence(f.observationCount, false, true);
      if (f.confidence === 'high' || (f.confidence === 'moderate' && downgraded.level === 'low')) {
        f.confidence = downgraded.level;
        f.confidenceRationale = downgraded.rationale;
      }
    }
  }

  // Sort findings by severity descending
  findings.sort((a, b) => b.severityScore - a.severityScore);

  const overallConfidence: ConfidenceLevel =
    completed.length >= 6 && findings.some((f) => f.confidence === 'high')
      ? 'high'
      : completed.length >= 2
      ? 'moderate'
      : 'low';

  return {
    id: params.reportId,
    playerId: params.playerId,
    assessmentSessionId: params.triggerSessionId ?? null,
    generatedAt: new Date().toISOString(),
    findings,
    overallConfidence,
    dataQualityNotes,
  };
}

function clampSeverity(val: number): number {
  return Math.min(95, Math.max(15, roundTo(val, 0)));
}
