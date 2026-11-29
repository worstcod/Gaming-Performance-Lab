import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  Calculator,
  Compass,
  Cpu,
  Layers,
  Search,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { EXERCISE_REGISTRY } from '../../core/assessment-engine/exerciseRegistry';
import {
  ALL_DOMAINS,
  DOMAIN_LABELS,
  DOMAIN_WEIGHTS,
} from '../../core/analytics-engine/scoringEngine';
import { Badge, Card, SectionHeader, TestInfoTooltip } from '../../components/ui';

type HelpSectionId =
  | 'overview'
  | 'architecture'
  | 'sections'
  | 'tasks'
  | 'metrics'
  | 'diagnostics'
  | 'improve';

interface IndexEntry {
  id: HelpSectionId;
  num: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}

const INDEX_ENTRIES: IndexEntry[] = [
  {
    id: 'overview',
    num: '01',
    title: 'What It Is & Philosophy',
    subtitle: 'Platform mission & scientific rules',
    icon: BookOpen,
  },
  {
    id: 'architecture',
    num: '02',
    title: 'How It Is Built',
    subtitle: 'Electron, security, SQLite & timing',
    icon: Cpu,
  },
  {
    id: 'sections',
    num: '03',
    title: 'App Sections Guide',
    subtitle: 'Every sidebar module explained',
    icon: Compass,
  },
  {
    id: 'tasks',
    num: '04',
    title: 'All Assessment Tasks',
    subtitle: `${EXERCISE_REGISTRY.length} 2D tasks + 6 3D modes`,
    icon: Layers,
  },
  {
    id: 'metrics',
    num: '05',
    title: 'Metrics & Calculations',
    subtitle: 'Exact formulas & how we measure',
    icon: Calculator,
  },
  {
    id: 'diagnostics',
    num: '06',
    title: 'Diagnostics & Adaptation',
    subtitle: '12 rules, confidence & progression',
    icon: Wrench,
  },
  {
    id: 'improve',
    num: '07',
    title: 'How To Improve With It',
    subtitle: 'Playbook by bottleneck pattern',
    icon: TrendingUp,
  },
];

interface MetricFormulaEntry {
  id: string;
  name: string;
  unit: string;
  category: string;
  formula: string;
  howMeasured: string;
  meaning: string;
  limitations: string;
}

const COMPLETE_METRIC_DOCS: MetricFormulaEntry[] = [
  {
    id: 'accuracy_pct',
    name: 'Accuracy Percentage (accuracy_pct)',
    unit: '%',
    category: 'Accuracy & Detection',
    formula: '(correctTrials / totalTrials) × 100',
    howMeasured: 'Ratio of valid target hits / correct keystrokes / correct rejections over total presented trials.',
    meaning: 'Must always be interpreted alongside response time to detect speed–accuracy trade-offs.',
    limitations: 'Does not distinguish slow careful hits from fast confident hits without RT metrics.',
  },
  {
    id: 'miss_false_alarm',
    name: 'Miss Rate & False-Alarm Rate (miss_rate_pct, false_alarm_rate_pct)',
    unit: '%',
    category: 'Accuracy & Detection',
    formula: 'Miss = (missedTargets / totalTrials) × 100; FA = (falseResponses / lureOrNoGoTrials) × 100',
    howMeasured: 'Counts expired response windows without action (misses) and clicks/keys on decoys or No-Go stimuli (false alarms).',
    meaning: 'High misses suggest detection or slowness; high false alarms suggest premature triggering or rushing.',
    limitations: 'Tight response windows increase misses even when motor precision is good.',
  },
  {
    id: 'd_prime',
    name: "Signal Detection Sensitivity (d_prime / d')",
    unit: 'z',
    category: 'Accuracy & Detection',
    formula: 'Z((hits + 0.5) / (goTrials + 1)) - Z((falseAlarms + 0.5) / (noGoTrials + 1))',
    howMeasured: 'Applies Hautus log-linear correction and Acklam inverse-normal CDF across Go vs No-Go / target vs decoy trials.',
    meaning: 'Measures true perceptual/decision discrimination independent of whether a player tends to trigger aggressively or conservatively.',
    limitations: 'Higher variance when No-Go trial counts are small (< 6 trials).',
  },
  {
    id: 'rt_stats',
    name: 'Median & Mean Response Time (median_rt_ms, mean_rt_ms)',
    unit: 'ms',
    category: 'Reaction & Timing',
    formula: 'median(validRTs), mean(validRTs) for correct trials where RT >= 100 ms',
    howMeasured: 'Elapsed performance.now() delta from stimulus_presented to pointer_down or key_down. Responses <100 ms are excluded and counted in anticipatory_count.',
    meaning: 'Median resists rare distraction outliers; comparing Simple RT vs Choice RT isolates decision cost.',
    limitations: 'Software timestamps include display refresh cadence (~4–17 ms) and OS/USB polling latency.',
  },
  {
    id: 'rt_variability',
    name: 'RT Variability (rt_sd_ms, rt_iqr_ms, rt_cv_pct)',
    unit: 'ms / %',
    category: 'Reaction & Timing',
    formula: 'SD = sqrt(Σ(x - x̄)² / (n - 1)); IQR = Q3 - Q1; CV = (SD / Mean) × 100',
    howMeasured: 'Computed over non-anticipatory correct trials in a session.',
    meaning: 'Low median RT with high CV/SD reveals inconsistent attention or sporadic lapses.',
    limitations: 'Requires at least 4 valid trials for meaningful IQR.',
  },
  {
    id: 'anticipatory_count',
    name: 'Anticipatory Trigger Count (anticipatory_count)',
    unit: 'count',
    category: 'Reaction & Timing',
    formula: 'Count of responses occurring before stimulus onset OR with RT < 100 ms',
    howMeasured: 'Recorded when user clicks/presses during foreperiod or faster than physiological visual-motor floor (100 ms).',
    meaning: 'Flags guessing/prediction rather than genuine stimulus-driven reaction.',
    limitations: 'Excluded from valid RT mean/median so lucky guesses cannot artificially improve speed.',
  },
  {
    id: 'switch_cost_ms',
    name: 'Task Switch Cost (switch_cost_ms)',
    unit: 'ms',
    category: 'Cognitive & Decision',
    formula: 'median(switchTrialRT) - median(repeatTrialRT)',
    howMeasured: 'Compares RT on trials where the active rule changed (e.g., Parity ↔ Magnitude) against consecutive repeat trials.',
    meaning: 'Quantifies cognitive reconfiguration overhead when rules shift mid-engagement.',
    limitations: 'Includes both cue reading time and motor key remapping.',
  },
  {
    id: 'coincidence_timing',
    name: 'Anticipatory Coincidence Timing (timing_bias_ms, abs_timing_error_ms)',
    unit: 'ms',
    category: 'Reaction & Timing',
    formula: 'Bias = mean(t_actual - t_gate); AbsError = mean(|t_actual - t_gate|)',
    howMeasured: 'Measures signed early (-) vs late (+) timing error when intercepting a moving bar at the target gate.',
    meaning: 'Reveals systematic early/late trigger habits when timing predictable peaks or peeks.',
    limitations: 'Refresh rate quantizes visual bar position to frame intervals.',
  },
  {
    id: 'working_memory_span',
    name: 'Task Working Memory Span (working_memory_span)',
    unit: 'items',
    category: 'Cognitive & Decision',
    formula: 'max(sequenceLength) across accurately recalled visuospatial trials',
    howMeasured: 'Tracks longest grid flash sequence reproduced in exact order.',
    meaning: 'Measures task-specific short-term spatial recall under pacing pressure (not general IQ).',
    limitations: 'Specific to this visuospatial sequence task only.',
  },
  {
    id: 'endpoint_error_px',
    name: 'Mean Endpoint Error (endpoint_error_px)',
    unit: 'px',
    category: 'Mouse Kinematics',
    formula: 'mean(hypot(x_click - x_target, y_click - y_target))',
    howMeasured: 'Euclidean pixel distance from target center to pointer_down position.',
    meaning: 'Measures pure final placement precision; <35% of target radius counts as a bullseye.',
    limitations: 'Pixel magnitude scales with monitor resolution and mouse DPI.',
  },
  {
    id: 'movement_efficiency_pct',
    name: 'Movement Path Efficiency (movement_efficiency_pct)',
    unit: '%',
    category: 'Mouse Kinematics',
    formula: 'min(100, (straightLineDistance / integratedPathLength) × 100)',
    howMeasured: 'Integrates Euclidean segments across pointer_move trajectory samples vs direct start-to-target vector.',
    meaning: '100% is a perfectly straight ballistic path; lower values indicate curved arcs or wandering.',
    limitations: 'Returns null when straight-line distance <= 1 px (never divides by zero).',
  },
  {
    id: 'trajectory_deviation_px',
    name: 'Mean Trajectory Deviation (trajectory_deviation_px)',
    unit: 'px',
    category: 'Mouse Kinematics',
    formula: 'mean(|Δy·p_x - Δx·p_y + x₂·y₁ - y₂·x₁| / hypot(Δx, Δy))',
    howMeasured: 'Average perpendicular distance of sampled cursor coordinates from the ideal straight start-to-target line.',
    meaning: 'Quantifies lateral curvature/bowing during flicks.',
    limitations: 'Affected by OS pointer acceleration if enabled in Windows.',
  },
  {
    id: 'overshoot_undershoot',
    name: 'Overshoot, Undershoot & Corrective Movements',
    unit: '% / count',
    category: 'Mouse Kinematics',
    formula: 'Longitudinal projection onto start→target axis vs targetDist ± 0.5×radius; corrections = radial reversals > 3 px',
    howMeasured: 'Projects missed clicks onto the travel axis to classify overshoot vs undershoot, and counts outward/inward reversals in the pointer path.',
    meaning: 'Consistent overshoot suggests sensitivity too high or weak braking; undershoot suggests under-flicking.',
    limitations: 'Physical mouse onset before the first browser pointer_move event is not observable.',
  },
  {
    id: 'tracking_metrics',
    name: 'Tracking RMSE, Time on Target & Recovery Time',
    unit: 'px / % / ms',
    category: 'Mouse Tracking',
    formula: 'RMSE = sqrt(mean(dist²)); TimeInZone = (inRadiusFrames / totalFrames) × 100; Recovery = mean(t_reenter - t_exit)',
    howMeasured: 'Sampled every requestAnimationFrame against live target center.',
    meaning: 'Separates smooth velocity matching (RMSE) from reaction to sudden strafe direction changes (Recovery Time).',
    limitations: 'Sampling density depends on active display frame rate.',
  },
  {
    id: 'keyboard_timing',
    name: 'Keyboard Hold, Transition & Chord Overlap',
    unit: 'ms',
    category: 'Keyboard Execution',
    formula: 'Hold = keyup - keydown; Transition = next_keydown - prev_keyup; Overlap = max(chordKeyDowns) - min(chordKeyDowns)',
    howMeasured: 'Recorded from window keydown/keyup events ignoring OS auto-repeat.',
    meaning: 'Evaluates crisp counter-strafe key releases and simultaneous multi-key chord synchronization.',
    limitations: 'Keyboard hardware debounce and 2KRO/NKRO rollover limits affect 3+ key chords.',
  },
  {
    id: 'dual_task_costs',
    name: 'Dual-Task Accuracy Cost & RT Cost',
    unit: '%',
    category: 'Coordination',
    formula: 'AccCost = ((singleAcc - dualAcc) / singleAcc) × 100; RtCost = ((dualRt - singleRt) / singleRt) × 100',
    howMeasured: 'Compares isolated Phase 1 (mouse) & Phase 2 (keyboard) baselines against Phase 3 simultaneous execution.',
    meaning: 'Positive cost reveals how much your aim or movement degrades when combined.',
    limitations: 'Evaluated jointly so faster dual-task keys with collapsed tracking accuracy is flagged as a trade-off.',
  },
  {
    id: 'endurance_drift',
    name: 'Block-Level Endurance Drift & Post-Error Recovery',
    unit: '% / ms',
    category: 'Consistency & Endurance',
    formula: 'AccDrift = Block3Acc - Block1Acc; RtDrift = Block3MedRT - Block1MedRT',
    howMeasured: 'Partitions continuous trials into 3 equal chronological blocks plus post-error RT on the trial immediately following a miss.',
    meaning: 'Detects late-session deterioration or post-mistake tilt/hesitation.',
    limitations: 'Labeled neutrally as deterioration/variability rather than clinical fatigue.',
  },
  {
    id: 'perception_timeline',
    name: 'Perception-to-Action Stage Intervals',
    unit: 'ms',
    category: 'Perception-to-Action',
    formula: 'Stim→FirstMove, FirstMove→TargetEnter, TargetEnter→Click, Total Stim→Action',
    howMeasured: 'Extracts median intervals across linked stimulusId event groups in assessment_events.',
    meaning: 'Separates reaction initiation latency from travel duration and click confirmation delay.',
    limitations: 'Reflects software event timestamps; cannot observe physical muscle onset prior to first pointer_move.',
  },
  {
    id: 'domain_integrated_scores',
    name: 'Domain Scores & Integrated Score',
    unit: '0–100',
    category: 'Scoring & Benchmarking',
    formula: 'Domain = mean(latest 3 sessions); Integrated = Σ(score_d × weight_d) / Σ(weight_d)',
    howMeasured: 'Weighted composite across assessed domains (Mouse 0.18, Coord 0.14, Reaction 0.14, Keyboard 0.12, Visual 0.12, Cognitive 0.12, Decision 0.10, Consistency 0.08).',
    meaning: 'Guardrail caps RT contribution when accuracy <75%. Domains <2 obs and totals <6 domains are marked Provisional.',
    limitations: 'Internal scale only—never fabricated population percentiles.',
  },
  {
    id: 'range3d_metrics',
    name: '3D Range Sensitivity & Angular Error',
    unit: 'cm / °',
    category: '3D FPS Range',
    formula: 'cm/360° = (360 / (DPI × sens × yawConst)) × 2.54; AngErr = hypot(Δyaw, Δpitch)',
    howMeasured: 'Converts Pointer-Lock movementX/Y using game yaw constants (Valorant 0.07°, CS2/Apex 0.022°, OW2 0.0066°).',
    meaning: 'Measures true 3D camera flick precision and tracking lock inside the target angular cone.',
    limitations: 'Requires Windows Enhance Pointer Precision OFF for physical cm/360° consistency.',
  },
  {
    id: 'fitts_throughput',
    name: "Fitts's Law Index of Difficulty & Throughput",
    unit: 'bits/s',
    category: 'Mouse Kinematics',
    formula: 'ID = log2(D / W + 1); Throughput = mean(ID_i / MT_i_sec)',
    howMeasured: 'Computed from reconstructed start-to-target distance D, target diameter W, and movement time MT_i on each valid hit trial (dist >= 15px, RT >= 100ms).',
    meaning: 'Combines target size, flick distance, and speed into a single motor-information rate that exposes sensitivity-mismatch slopes.',
    limitations: 'Applies to ballistic 2D acquisition trials with non-zero travel distance and recorded cursor onset.',
  },
  {
    id: 'counter_strafe_vel',
    name: 'Counter-Strafe Stop Time & Moving-Shot Rate',
    unit: 'ms / %',
    category: 'Keyboard Execution',
    formula: 'StopTime = t(enter |v|<=14) - t(stopCue); MovingShot% = (trials_shot_while_moving / trials) × 100',
    howMeasured: 'Requires building strafe velocity (|v| >= 35), tracks true braking time until |v| <= 14, and penalizes idle/premature moving shots.',
    meaning: 'Directly measures tactical shooter counter-strafe braking and trigger discipline.',
    limitations: 'Uses a calibrated physics envelope (deadzone |v| <= 14); real engine deceleration curves vary per game title.',
  },
  {
    id: 'search_flanker_cost',
    name: 'Conjunction Search Slope & Flanker Cost',
    unit: 'ms/item / ms',
    category: 'Visual & Cognitive',
    formula: 'SearchSlope = slope(RT ~ SetSize across 8, 14, 20); FlankerCost = median(Incongruent RT) - median(Congruent RT)',
    howMeasured: 'Cycles conjunction set sizes (8/14/20) and congruent vs incongruent flanker arrow conditions across trials.',
    meaning: 'Quantifies serial visual scanning efficiency and distractor conflict resolution overhead independently of base motor speed.',
    limitations: 'Requires valid correct hits across multiple set sizes or both congruency conditions.',
  },
];

export const HelpPage: React.FC = () => {
  const [activeSection, setActiveSection] = useState<HelpSectionId>('overview');
  const [metricQuery, setMetricQuery] = useState('');

  const filteredMetrics = useMemo(() => {
    const q = metricQuery.trim().toLowerCase();
    if (!q) return COMPLETE_METRIC_DOCS;
    return COMPLETE_METRIC_DOCS.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.formula.toLowerCase().includes(q) ||
        m.howMeasured.toLowerCase().includes(q) ||
        m.meaning.toLowerCase().includes(q)
    );
  }, [metricQuery]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Help, Complete Manual & Scientific Reference"
        subtitle={`Indexed encyclopedia covering architecture, every app section, all ${EXERCISE_REGISTRY.length} 2D tasks + 6 3D Range modes (${EXERCISE_REGISTRY.length + 6} total), every metric formula, and improvement playbooks.`}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Section Index */}
        <aside className="lg:col-span-3">
          <Card className="sticky top-4 space-y-1.5 p-3">
            <div className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9299A8]">
              Documentation Index
            </div>
            {INDEX_ENTRIES.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#4D8DFF]/40 bg-[#4D8DFF]/15 text-[#F1F3F7]'
                      : 'border-transparent text-[#9299A8] hover:bg-[#11141B] hover:text-[#F1F3F7]'
                  }`}
                >
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-[#7AAEFF]' : ''}`} />
                  <div>
                    <div className="text-xs font-semibold">
                      <span className="mr-1.5 text-[#7AAEFF] tabular-nums">{item.num}.</span>
                      {item.title}
                    </div>
                    <div className="text-[11px] opacity-80">{item.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </Card>
        </aside>

        {/* Right Detailed Content */}
        <div className="space-y-5 lg:col-span-9">
          {activeSection === 'overview' && (
            <>
              <Card elevated>
                <Badge tone="blue">SECTION 01 • WHAT IT IS</Badge>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                  What Gaming Performance Lab Is
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9299A8]">
                  Gaming Performance Lab is a local-first, offline Windows desktop platform designed to
                  measure, diagnose, and train the underlying perception-to-action skills behind
                  competitive gaming—starting with FPS mechanics while keeping the core engine
                  game-agnostic. Rather than giving you a single opaque "aim score," it separates{' '}
                  <strong className="text-[#F1F3F7]">
                    visual detection, reaction speed, decision selection, mouse precision/tracking,
                    keyboard execution, dual-task coordination, and multi-block consistency
                  </strong>{' '}
                  so you know <em>why</em> performance breaks down and what to train next.
                </p>
                <div className="mt-4 rounded-lg border border-[#292F3B] bg-[#11141B] p-4 text-xs text-[#F1F3F7]">
                  <strong>Continuous Improvement Loop:</strong>{' '}
                  <span className="text-[#7AAEFF]">
                    Assess → Understand → Diagnose → Train → Adapt → Reassess → Improve
                  </span>
                </div>
              </Card>

              <Card>
                <h3 className="text-base font-semibold text-[#F1F3F7]">
                  Five Non-Negotiable Scientific Principles
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#4D8DFF]">1. Measurement Before Interpretation</div>
                    <p className="mt-1 text-[#9299A8]">
                      Raw timestamps, coordinates, and accuracy rates are saved first. Diagnostics only trigger when documented rules and sample counts are met.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#8B7CFF]">2. Observation vs. Explanation</div>
                    <p className="mt-1 text-[#9299A8]">
                      Every finding separates directly observed numbers from plausible interpretations, alternative explanations (e.g., DPI/60Hz), and what cannot yet be concluded.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#35C98B]">3. Speed & Accuracy Jointly</div>
                    <p className="mt-1 text-[#9299A8]">
                      Getting faster by sacrificing accuracy is flagged as rushing, not improvement—and triggers difficulty guardrails.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#E7AC50]">4. Practice Gains ≠ Transfer</div>
                    <p className="mt-1 text-[#9299A8]">
                      Alternate-form and unfamiliar integrated transfer tests verify whether gains carry over beyond a memorized drill.
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-[#E7AC50]">
                  <strong>Non-Clinical Scope:</strong> This software does not diagnose ADHD, visual disorders, or neurological conditions, and never fabricates population percentiles.
                </p>
              </Card>
            </>
          )}

          {activeSection === 'architecture' && (
            <>
              <Card elevated>
                <Badge tone="purple">SECTION 02 • HOW IT IS BUILT</Badge>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                  Technical Architecture, Security & Persistence
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#9299A8]">
                  Built with <strong>Electron + React 19 + TypeScript + Vite + Tailwind CSS v4 + Recharts + Zod + jsPDF + SQLite (sql.js WASM)</strong>. All calculations live in pure TypeScript modules under <code>src/core/</code> outside React UI components.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#4D8DFF]">Electron Main Process</div>
                    <p className="mt-1 text-[#9299A8]">
                      Owns window security, SQLite DB connection, migrations, atomic file flushes, native save dialogs, and backup/restore.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#8B7CFF]">Typed Preload & IPC</div>
                    <p className="mt-1 text-[#9299A8]">
                      Runs with <code>contextIsolation: true</code>, <code>nodeIntegration: false</code>, <code>sandbox: true</code>. Every IPC call checks sender origin and validates payloads with Zod.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#35C98B]">Non-Blocking Render Loop</div>
                    <p className="mt-1 text-[#9299A8]">
                      Arenas animate via <code>requestAnimationFrame</code> + <code>performance.now()</code>; events buffer in memory and flush in batches without touching disk during frames.
                    </p>
                  </div>
                </div>
              </Card>

              <Card>
                <h3 className="text-base font-semibold text-[#F1F3F7]">
                  Local SQLite Database & Offline Privacy
                </h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs text-[#9299A8]">
                  <li>
                    <strong>11 Normalized Tables:</strong> <code>app_settings</code>, <code>players</code>, <code>device_profiles</code>, <code>assessment_sessions</code>, <code>assessment_events</code>, <code>assessment_metrics</code>, <code>diagnostic_reports</code>, <code>training_plans</code>, <code>training_sessions</code>, <code>progress_snapshots</code>, <code>schema_migrations</code>.
                  </li>
                  <li>
                    <strong>Atomic Persistence:</strong> Foreign keys enforced (<code>ON DELETE CASCADE</code>); writes go to a temp file and atomically rename to <code>%APPDATA%\Gaming Performance Lab\gpl.sqlite</code>.
                  </li>
                  <li>
                    <strong>Zero Network Leakage:</strong> Production CSP locks <code>connect-src 'self'</code>; zero cloud APIs, zero telemetry, zero background global keylogging.
                  </li>
                  <li>
                    <strong>Portable Safety:</strong> Even portable <code>.exe</code> runs store data in <code>userData</code> (or <code>--data-dir=&lt;path&gt;</code>), never inside temporary extraction folders.
                  </li>
                </ul>
              </Card>
            </>
          )}

          {activeSection === 'sections' && (
            <Card elevated>
              <Badge tone="blue">SECTION 03 • APP SECTIONS GUIDE</Badge>
              <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                Every Sidebar Module Explained
              </h2>
              <div className="mt-4 space-y-3 text-xs">
                {[
                  ['1. Overview', 'Shows active player, Integrated Score (with provisional status), domain bars, top diagnostic bottleneck, Quick Aim Warmup launcher, combined Assessment + Training activity feed, and Recommended Next Action.'],
                  ['2. Assessment', `2D Assessment Lab across all 8 domains (${EXERCISE_REGISTRY.length} tasks) + 4-Stage FPS Combat Gauntlet with Unified Scorecard + Pre-Session Readiness Context Tag. Every test includes an (i) info tooltip, optional practice round, interruption guards, Target Impact Dispersion, and Cursor Movement & Displacement Trajectory.`],
                  ['3. 3D Range', 'Dedicated 3D camera-rotation range isolated from 2D cursor space: Gridshot, Strafing Tracking, Head-Level Micro-Flick, Corner-Peek Go/No-Go, Spray/Recoil Control, and Sensitivity A/B Finder (0.85×/1.00×/1.15×) with persisted cm/360° & FOV settings plus post-run 3D Crosshair Sweep Map.'],
                  ['4. Training', 'Personalized priority queue linked to diagnostic findings, all trainable exercises, training performance + difficulty progression chart & adjustment log, and Reassessment/Transfer center (Alternate Forms + Unfamiliar Transfer).'],
                  ['5. Performance', 'Deep analytics: Rule-based Diagnostic Findings, Domain Bar Breakdown, Historical Trends & Same-Task Comparator, Speed–Accuracy Scatter Plot, Error Distribution, Trial-by-Trial Mouse Path Replay, 8-Direction Polar Aim Radar, and Fitts\'s Law Throughput (bits/s).'],
                  ['6. Reports', 'Formatted printable PDF report export, full JSON player bundle export/import (Zod-validated), and local SQLite snapshot backup & restore (creates automatic pre-restore safety backup).'],
                  ['7. Player Profile', 'Create/switch/delete isolated local profiles, customize FPS Crosshair (style, color, size), target color theme, tactile audio FX, configure Display/Mouse/Keyboard via key-capture bindings, and run interactive cursor + frame-cadence calibration.'],
                  ['8. Help & Guide', 'This complete indexed manual, per-task measurement specification, and formula reference.'],
                  ['9. Settings', 'Inspect exact local DB/backup paths, adjust event flush batch size & default mode, and review scientific/privacy boundaries.'],
                  ['10. Install Desktop App (Web Demo)', 'Explains Web Demo limits (6 playable 2D tasks + 3D preview stored in localStorage) versus the offline Windows Desktop App (all 38 2D tasks + 6 3D modes + SQLite + PDF/JSON exports).'],
                ].map(([title, desc]) => (
                  <div key={title} className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#F1F3F7]">{title}</div>
                    <p className="mt-1 text-[#9299A8]">{desc}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {activeSection === 'tasks' && (
            <div className="space-y-4">
              <Card elevated>
                <Badge tone="purple">SECTION 04 • COMPLETE TASK CATALOG</Badge>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                  All {EXERCISE_REGISTRY.length} 2D Tasks + 6 Dedicated 3D Range Modes ({EXERCISE_REGISTRY.length + 6} Total)
                </h2>
                <p className="mt-1 text-xs text-[#9299A8]">
                  Generated directly from the active registry. Every test specifies what construct it measures, how it executes, default pacing parameters, and measurement limits. Hover any <strong>i</strong> icon for quick steps.
                </p>
              </Card>

              {ALL_DOMAINS.map((dom) => {
                const list = EXERCISE_REGISTRY.filter((e) => e.domain === dom);
                return (
                  <Card key={dom}>
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#F1F3F7]">
                        {DOMAIN_LABELS[dom]} ({list.length} tasks)
                      </h3>
                      <Badge tone="blue">Weight {Math.round(DOMAIN_WEIGHTS[dom] * 100)}%</Badge>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                      {list.map((ex) => (
                        <div
                          key={ex.id}
                          className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-[#F1F3F7]">{ex.name}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Badge
                                tone={
                                  ex.variant === 'alternate'
                                    ? 'purple'
                                    : ex.variant === 'transfer'
                                    ? 'amber'
                                    : 'neutral'
                                }
                              >
                                {ex.variant}
                              </Badge>
                              <TestInfoTooltip
                                title={ex.name}
                                about={ex.shortDescription}
                                checks={`${ex.purpose} (${ex.scientificConstruct})`}
                                howToDo={ex.instructions}
                              />
                            </div>
                          </div>
                          <p className="text-[#9299A8]">
                            <strong className="text-[#7AAEFF]">Measures: </strong>
                            {ex.scientificConstruct} — {ex.purpose}
                          </p>
                          <p className="text-[#9299A8]">
                            <strong className="text-[#35C98B]">How it runs: </strong>
                            {ex.instructions.join(' ')}
                          </p>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#292F3B]/60 pt-1.5 text-[11px] text-[#9299A8]">
                            <span>
                              Defaults: {ex.defaultConfig.trialCount} trials • {ex.defaultConfig.durationSec}s • {ex.defaultConfig.responseWindowMs}ms cap
                            </span>
                          </div>
                          <p className="text-[11px] text-[#E7AC50]">
                            <strong>Limit: </strong>
                            {ex.limitationsNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  </Card>
                );
              })}

              <Card>
                <h3 className="mb-2 text-sm font-semibold text-[#F1F3F7]">
                  6 Dedicated 3D FPS Range Modes (Isolated Camera-Rotation Space)
                </h3>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3 text-xs">
                  {[
                    {
                      name: '3D Target Switching (Gridshot)',
                      dur: '30s',
                      measures: '3D Accuracy (%), Median 3D Acquisition (ms), Mean Angular Offset (°), Hits/sec, Total Angular Sweep (°).',
                      how: '3 simultaneous 3D spheres distributed across yaw, pitch, and depth; chain hits without returning to center.',
                    },
                    {
                      name: '3D Strafing Sphere Tracking',
                      dur: '25s',
                      measures: '3D Lock-On Time (%), Mean 3D Angular Error (°), Configured cm/360°.',
                      how: 'Smoothly track a sphere moving laterally and in depth using camera rotation without clicking.',
                    },
                    {
                      name: '3D Head-Level Micro-Flick',
                      dur: '30s',
                      measures: 'Horizontal 3D Accuracy (%), Micro-Flick Acquisition (ms), Mean Angular Offset (°), Hits/sec.',
                      how: 'Single targets spawn near horizon head-height with subtle vertical elevation shifts.',
                    },
                    {
                      name: '3D Corner-Peek & Go/No-Go',
                      dur: '30s',
                      measures: 'Peek Reaction (ms), Accuracy (%), Friendly Fire Errors (false_starts), Head/Torso hit detection.',
                      how: 'Hostile silhouettes swing from behind 3D corner cover pillars; hold fire on green FRIENDLY silhouettes.',
                    },
                    {
                      name: '3D Spray / Recoil Control',
                      dur: '25s',
                      measures: 'Spray Control Accuracy (%), Mean Spray Angular Spread (°), Sustained Hits/sec.',
                      how: 'Hold Left-Click to fire auto bursts while pulling downward & countering horizontal sway kick.',
                    },
                    {
                      name: '3D Sensitivity A/B Finder',
                      dur: '36s',
                      measures: 'Per-block Accuracy (%) and Median Acquisition (ms) across 0.85×, 1.00×, and 1.15× sensitivity multipliers.',
                      how: 'Runs three consecutive 12s sensitivity blocks and compares speed + precision side by side with 1-click Apply.',
                    },
                  ].map((m3) => (
                    <div key={m3.name} className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#F1F3F7]">{m3.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge tone="purple">{m3.dur}</Badge>
                          <TestInfoTooltip
                            title={m3.name}
                            about={m3.how}
                            checks={m3.measures}
                            howToDo={[m3.how, 'Press ESC anytime to pause (pauses clock) or Save & Finish.']}
                          />
                        </div>
                      </div>
                      <p className="text-[#9299A8]">
                        <strong className="text-[#7AAEFF]">Measures: </strong>
                        {m3.measures}
                      </p>
                      <p className="text-[#9299A8]">
                        <strong className="text-[#35C98B]">How: </strong>
                        {m3.how}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}

          {activeSection === 'metrics' && (
            <div className="space-y-4">
              <Card elevated className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Badge tone="green">SECTION 05 • METRICS & FORMULAS</Badge>
                  <h2 className="mt-1 text-lg font-semibold text-[#F1F3F7]">
                    Every Metric Measured & How It Is Calculated
                  </h2>
                </div>
                <div className="relative w-full max-w-xs">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#9299A8]" />
                  <input
                    value={metricQuery}
                    onChange={(e) => setMetricQuery(e.target.value)}
                    placeholder="Filter metrics, formulas..."
                    className="w-full rounded-lg border border-[#292F3B] bg-[#11141B] py-1.5 pl-8 pr-3 text-xs text-[#F1F3F7] focus:border-[#4D8DFF] focus:outline-none"
                  />
                </div>
              </Card>

              {filteredMetrics.length === 0 ? (
                <Card>
                  <p className="py-4 text-center text-xs text-[#9299A8]">
                    No metrics matched &ldquo;{metricQuery}&rdquo;. Try searching Fitts, Counter-Strafe, d&apos;, or RMSE.
                  </p>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {filteredMetrics.map((m) => (
                    <Card key={m.id}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#F1F3F7]">{m.name}</h3>
                        <Badge tone="blue">{m.unit}</Badge>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#7AAEFF]">{m.category}</div>
                      <div className="mt-2 rounded border border-[#292F3B] bg-[#11141B] p-2 font-mono text-[11px] text-[#35C98B]">
                        {m.formula}
                      </div>
                      <p className="mt-2 text-xs text-[#9299A8]">
                        <strong className="text-[#F1F3F7]">How measured: </strong>
                        {m.howMeasured}
                      </p>
                      <p className="mt-1 text-xs text-[#9299A8]">
                        <strong className="text-[#F1F3F7]">Why it matters: </strong>
                        {m.meaning}
                      </p>
                      <p className="mt-1 text-[11px] text-[#E7AC50]">
                        <strong>Limit: </strong>
                        {m.limitations}
                      </p>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'diagnostics' && (
            <div className="space-y-4">
              <Card elevated>
                <Badge tone="amber">SECTION 06 • DIAGNOSTICS & ADAPTATION</Badge>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                  Diagnostic Rules, Confidence & Adaptive Training Engine
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                    <Badge tone="green">HIGH CONFIDENCE</Badge>
                    <p className="mt-1.5 text-[#9299A8]">
                      <code>&gt;= 3</code> independent completed observations without calibration gaps or interruptions.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                    <Badge tone="blue">MODERATE CONFIDENCE</Badge>
                    <p className="mt-1.5 text-[#9299A8]">
                      <code>2</code> completed observations, OR <code>1</code> corroborated by a related cross-domain metric.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                    <Badge tone="amber">LOW CONFIDENCE</Badge>
                    <p className="mt-1.5 text-[#9299A8]">
                      Single uncorroborated session or unverified device calibration.
                    </p>
                  </div>
                </div>
              </Card>

              <Card>
                <h3 className="text-base font-semibold text-[#F1F3F7]">
                  All 12 Rule-Based Diagnostic Triggers
                </h3>
                <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 text-xs text-[#9299A8]">
                  <div>• <strong>Tracking Instability:</strong> Time on target &lt; 68% (corroborated if stationary precision &gt;= 82%).</div>
                  <div>• <strong>Precision Error:</strong> Stationary accuracy &lt; 78% or mean endpoint error &gt; 16 px.</div>
                  <div>• <strong>Movement Inefficiency:</strong> Path efficiency &lt; 78% or overshoot rate &gt; 25%.</div>
                  <div>• <strong>Coordination Interference:</strong> Dual-task accuracy cost &gt; 12% or RT cost &gt; 18%.</div>
                  <div>• <strong>Response Initiation Delay:</strong> Simple visual median RT &gt; 290 ms.</div>
                  <div>• <strong>Decision / Choice Delay:</strong> Choice / multi-stimulus median RT &gt; 460 ms.</div>
                  <div>• <strong>Action Execution / Inhibition:</strong> False-alarm rate &gt; 18% or anticipatory count &gt;= 3.</div>
                  <div>• <strong>Visual Recognition / Detection:</strong> Visual accuracy &lt; 80% or median RT &gt; 1050 ms.</div>
                  <div>• <strong>Keyboard Execution:</strong> Directional / chord accuracy &lt; 82%.</div>
                  <div>• <strong>Timing Error:</strong> Anticipatory coincidence absolute error &gt; 75 ms.</div>
                  <div>• <strong>Consistency Problem:</strong> Block-3 vs Block-1 drift &lt;= -8% or RT CV &gt; 26%.</div>
                  <div>• <strong>Decision Priority / Conflict:</strong> Decision accuracy &lt; 82% or resolution RT &gt; 850 ms.</div>
                </div>
              </Card>

              <Card>
                <h3 className="text-base font-semibold text-[#F1F3F7]">
                  Adaptive Difficulty Rules (Training Engine)
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#9299A8]">
                  <li><strong className="text-[#35C98B]">Consecutive Mastery (+0.5):</strong> Requires 2 consecutive completed sessions at &gt;= 85% accuracy (or &gt;= 78% time-on-target).</li>
                  <li><strong className="text-[#E7AC50]">Rushing Guardrail (-0.5):</strong> Faster RT paired with low accuracy lowers difficulty instead of advancing.</li>
                  <li><strong className="text-[#F16B72]">Low-Accuracy Reset (-1.0):</strong> Accuracy &lt; 65% steps difficulty down to rebuild clean fundamentals.</li>
                </ul>
              </Card>
            </div>
          )}

          {activeSection === 'improve' && (
            <div className="space-y-4">
              <Card elevated>
                <Badge tone="green">SECTION 07 • IMPROVEMENT PLAYBOOK</Badge>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F3F7]">
                  How To Use Gaming Performance Lab To Actually Improve
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#9299A8]">
                  Improvement comes from <strong>isolating your true bottleneck</strong>, training it cleanly without rushing, and verifying that gains transfer to unfamiliar tasks. Follow this weekly cadence:
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#4D8DFF]">Day 1: Baseline & Calibrate</div>
                    <p className="mt-1 text-[#9299A8]">
                      Verify cursor/key calibration, enter your real DPI & refresh rate, and run the <strong>FPS Combat Gauntlet</strong> plus Choice Reaction & Dual-Task.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#8B7CFF]">Days 2–6: Targeted Training</div>
                    <p className="mt-1 text-[#9299A8]">
                      Run 10–15 min/day from your <strong>Training Plan</strong> + 5 min in <strong>3D Range</strong> at your real in-game <code>cm/360°</code>. Prioritize clean hits (&gt;=85%) over blind speed.
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3.5">
                    <div className="font-semibold text-[#35C98B]">Day 7+: Reassess Transfer</div>
                    <p className="mt-1 text-[#9299A8]">
                      After 6 training sessions, run <strong>Alternate Forms</strong> & <strong>Unfamiliar Integrated Transfer</strong> to confirm real transfer rather than drill memorization.
                    </p>
                  </div>
                </div>
              </Card>

              <Card>
                <div className="mb-3 flex items-center gap-2 font-semibold text-[#F1F3F7]">
                  <Activity className="h-4 w-4 text-[#7AAEFF]" />
                  <span>What To Do Based On Your Diagnostic Pattern</span>
                </div>
                <div className="space-y-2.5 text-xs">
                  {[
                    ['Strong Stationary Precision, Weak Tracking', 'Stop grinding static clicking dots. Focus on Dynamic Target Tracking + 3D Strafing Sphere Tracking, watching Recovery Time after direction flips.'],
                    ['Fast Reaction Time, High Misses / False Alarms', 'You are trading accuracy for speed. Run Go/No-Go and Micro-Precision focusing on d-prime and staying inside the target center before clicking.'],
                    ['Consistent Overshoot on Target Impact Map', 'Check if your DPI/sensitivity is slightly too high or Windows "Enhance pointer precision" is still enabled; practice Multi-Angle Flicking focusing on clean deceleration.'],
                    ['Strong Isolated Mouse & WASD, High Dual-Task Cost', 'Your brain/hands interfere when combined. Train Dual-Task Mouse+Keyboard and Integrated FPS Combat Scenario until accuracy cost drops under 10%.'],
                    ['Late-Block Accuracy Drift (Block 3 < Block 1)', 'Run shorter focused blocks with 60s breaks and track whether warmups or session length drive late-game dropoffs.'],
                  ].map(([pattern, action]) => (
                    <div key={pattern} className="rounded-lg border border-[#292F3B] bg-[#11141B] p-3">
                      <div className="font-semibold text-[#F1F3F7]">{pattern}</div>
                      <p className="mt-1 text-[#9299A8]">{action}</p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
