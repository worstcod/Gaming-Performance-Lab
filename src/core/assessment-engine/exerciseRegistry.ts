import { AssessmentConfiguration, AssessmentDomain } from '../../types/models';

export type TaskEngineKind =
  | 'target_acquisition'
  | 'tracking'
  | 'clicking_cadence'
  | 'keyboard_prompt'
  | 'visual_search'
  | 'visual_peripheral'
  | 'visual_motion'
  | 'reaction_paradigm'
  | 'cognitive_task'
  | 'dual_task'
  | 'fps_integrated'
  | 'decision_priority';

export interface ExerciseDefinition {
  id: string;
  name: string;
  domain: AssessmentDomain;
  engineKind: TaskEngineKind;
  subMode: string;
  variant: 'standard' | 'alternate' | 'transfer';
  supportsTraining: boolean;
  optionalAudio?: boolean;
  shortDescription: string;
  purpose: string;
  instructions: string[];
  scientificConstruct: string;
  limitationsNote: string;
  defaultConfig: AssessmentConfiguration;
}

/**
 * Mulberry32 seeded PRNG for deterministic, reproducible trial sequences.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cfg(
  exerciseId: string,
  domain: AssessmentDomain,
  overrides: Partial<AssessmentConfiguration> = {}
): AssessmentConfiguration {
  return {
    exerciseId,
    domain,
    variant: 'standard',
    durationSec: 30,
    trialCount: 16,
    targetSizePx: 44,
    targetSpeedPxPerSec: 0,
    targetCount: 1,
    targetDistancePx: 220,
    distractorCount: 0,
    responseWindowMs: 2500,
    difficultyLevel: 4,
    seed: Date.now() % 1000000,
    testVersion: '1.0.0',
    audioEnabled: false,
    ...overrides,
  };
}

export const EXERCISE_REGISTRY: ExerciseDefinition[] = [
  // ==================== MODULE 3: MOUSE PERFORMANCE ====================
  {
    id: 'mouse_basic_acquisition',
    name: 'Basic Target Acquisition',
    domain: 'mouse',
    engineKind: 'target_acquisition',
    subMode: 'basic',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Acquire targets of varying sizes and distances with single clicks.',
    purpose: 'Measures baseline cursor acquisition speed, accuracy, and Fitts-style size/distance scaling.',
    instructions: [
      'Click the illuminated circular target as accurately and quickly as possible.',
      'Target sizes and distances vary across trials.',
      'Avoid clicking outside the target—missed clicks are recorded separately.',
    ],
    scientificConstruct: "Fitts's Law target acquisition & speed-accuracy tradeoff.",
    limitationsNote: 'Software pointer timestamps reflect browser/OS event delivery rather than physical mouse sensor onset.',
    defaultConfig: cfg('mouse_basic_acquisition', 'mouse', {
      trialCount: 18,
      targetSizePx: 48,
      targetDistancePx: 240,
      responseWindowMs: 3000,
    }),
  },
  {
    id: 'mouse_precision',
    name: 'Micro-Precision Aiming',
    domain: 'mouse',
    engineKind: 'target_acquisition',
    subMode: 'precision',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Small-target acquisition measuring endpoint error and corrective submovements.',
    purpose: 'Evaluates fine motor control, endpoint error (px), and corrective adjustments on small targets.',
    instructions: [
      'Click the center of each small target.',
      'Prioritize clean endpoint placement over rushed clicks.',
    ],
    scientificConstruct: 'Fine motor endpoint precision and corrective submovement control.',
    limitationsNote: 'Cursor DPI and Windows pointer scaling influence pixel-to-physical distance ratios.',
    defaultConfig: cfg('mouse_precision', 'mouse', {
      trialCount: 18,
      targetSizePx: 24,
      targetDistancePx: 180,
      responseWindowMs: 3200,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'mouse_precision_alt',
    name: 'Micro-Precision Aiming (Alternate Form)',
    domain: 'mouse',
    engineKind: 'target_acquisition',
    subMode: 'precision_hex',
    variant: 'alternate',
    supportsTraining: false,
    shortDescription: 'Alternate reassessment form using staggered diamond/ring spatial offsets.',
    purpose: 'Tests whether precision improvements transfer to an unpracticed spatial layout.',
    instructions: [
      'Click the center of each diamond precision marker.',
      'Used for reassessment to separate skill transfer from layout memorization.',
    ],
    scientificConstruct: 'Transfer assessment of fine motor endpoint precision.',
    limitationsNote: 'Alternate stimulus geometry; compare cautiously with baseline standard form.',
    defaultConfig: cfg('mouse_precision_alt', 'mouse', {
      variant: 'alternate',
      trialCount: 18,
      targetSizePx: 24,
      targetDistancePx: 200,
      responseWindowMs: 3200,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'mouse_flicking',
    name: 'Multi-Angle Flicking',
    domain: 'mouse',
    engineKind: 'target_acquisition',
    subMode: 'flicking',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Return-to-center high-amplitude flicks across angles and distances.',
    purpose: 'Measures radial overshoot, undershoot, path efficiency, and angle consistency.',
    instructions: [
      'Click the center anchor dot, then immediately flick to the peripheral target.',
      'Both overshoot and undershoot relative to the center-to-target axis are measured.',
    ],
    scientificConstruct: 'Ballistic aiming impulse and deceleration accuracy.',
    limitationsNote: 'Pointer sampling rate depends on mouse polling rate and display frame cadence.',
    defaultConfig: cfg('mouse_flicking', 'mouse', {
      trialCount: 16,
      targetSizePx: 36,
      targetDistancePx: 280,
      responseWindowMs: 2600,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'mouse_tracking',
    name: 'Dynamic Target Tracking',
    domain: 'mouse',
    engineKind: 'tracking',
    subMode: 'mixed',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Keep cursor centered on moving targets across linear, circular, and unpredictable paths.',
    purpose: 'Measures continuous tracking RMSE (px), time-on-target %, loss duration, and recovery time.',
    instructions: [
      'Keep your cursor inside the moving target circle without clicking.',
      'Movement pattern shifts through horizontal, circular, diagonal, and sudden direction-change phases.',
    ],
    scientificConstruct: 'Visuomotor pursuit tracking and error recovery.',
    limitationsNote: 'Frame-by-frame tracking distance is sampled at display refresh intervals via requestAnimationFrame.',
    defaultConfig: cfg('mouse_tracking', 'mouse', {
      durationSec: 28,
      trialCount: 4,
      targetSizePx: 46,
      targetSpeedPxPerSec: 220,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'mouse_tracking_alt',
    name: 'Dynamic Target Tracking (Alternate Form)',
    domain: 'mouse',
    engineKind: 'tracking',
    subMode: 'figure_eight',
    variant: 'alternate',
    supportsTraining: false,
    shortDescription: 'Alternate reassessment form using figure-eight and variable-velocity paths.',
    purpose: 'Evaluates retention and transfer of pursuit tracking on unpracticed trajectories.',
    instructions: [
      'Keep your cursor inside the moving target as it follows variable-speed curved trajectories.',
    ],
    scientificConstruct: 'Transfer assessment of continuous visuomotor pursuit.',
    limitationsNote: 'Trajectory curvature differs from standard form; compare time-on-target and RMSE trends.',
    defaultConfig: cfg('mouse_tracking_alt', 'mouse', {
      variant: 'alternate',
      durationSec: 28,
      trialCount: 4,
      targetSizePx: 44,
      targetSpeedPxPerSec: 235,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'mouse_clicking',
    name: 'Timed Click Control',
    domain: 'mouse',
    engineKind: 'clicking_cadence',
    subMode: 'cadence',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Evaluates click timing, accuracy under time pressure, and inhibition on locked windows.',
    purpose: 'Measures click intervals, timing consistency, and erroneous clicks independent of aiming travel.',
    instructions: [
      'Click when the stationary target ring turns ACTIVE (blue/green).',
      'During rapid-burst cues, click accurately at the prompted cadence; stop immediately on RED.',
    ],
    scientificConstruct: 'Motor execution timing and action-trigger consistency.',
    limitationsNote: 'High raw click speed alone is not scored as superior; off-window clicks penalize accuracy.',
    defaultConfig: cfg('mouse_clicking', 'mouse', {
      trialCount: 20,
      targetSizePx: 72,
      responseWindowMs: 1400,
      difficultyLevel: 4,
    }),
  },

  // ==================== MODULE 4: KEYBOARD PERFORMANCE ====================
  {
    id: 'keyboard_recognition',
    name: 'Key Recognition & Timing',
    domain: 'keyboard',
    engineKind: 'keyboard_prompt',
    subMode: 'recognition',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Press prompted action and movement keys cleanly with measured hold duration.',
    purpose: 'Measures key response latency, correct key execution, missed inputs, and keydown-to-keyup duration.',
    instructions: [
      'Press the highlighted key from your configured keyboard layout as soon as it appears.',
      'Avoid pressing unprompted keys.',
    ],
    scientificConstruct: 'Keyboard stimulus-to-keystroke mapping accuracy and execution timing.',
    limitationsNote: 'OS key-repeat and USB keyboard debounce affect repeated-press timing.',
    defaultConfig: cfg('keyboard_recognition', 'keyboard', {
      trialCount: 18,
      responseWindowMs: 2000,
      difficultyLevel: 3,
    }),
  },
  {
    id: 'keyboard_directional',
    name: 'Directional & Counter-Strafe Switching',
    domain: 'keyboard',
    engineKind: 'keyboard_prompt',
    subMode: 'directional',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Execute WASD directional transitions and rapid opposite-direction switches.',
    purpose: 'Measures directional transition time, opposite-key overlap/gap, and accuracy under time pressure.',
    instructions: [
      'Follow the directional indicator using your movement keys (default W/A/S/D).',
      'Focus on clean A↔D and W↔S switches without pressing both opposite keys simultaneously.',
    ],
    scientificConstruct: 'Bimanual/finger-transition motor coordination for FPS strafing.',
    limitationsNote: 'Measures logical key events received by the application window, not switch actuation travel.',
    defaultConfig: cfg('keyboard_directional', 'keyboard', {
      trialCount: 20,
      responseWindowMs: 1800,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'keyboard_combinations',
    name: 'Multi-Key Combinations',
    domain: 'keyboard',
    engineKind: 'keyboard_prompt',
    subMode: 'combinations',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Execute simultaneous FPS movement chords (W+A, W+Space, Shift+W+D, Ctrl+Shift+W).',
    purpose: 'Measures chord execution accuracy, missing keys, extra keys, and key overlap duration.',
    instructions: [
      'Hold all keys in the prompted combination together until the chord registers.',
      'Configurable bindings from your Device Profile are respected.',
    ],
    scientificConstruct: 'Multi-finger chorded motor execution and input overlap.',
    limitationsNote: 'Hardware key-rollover (NKRO/2KRO) limits on membrane keyboards can affect 3-key chords.',
    defaultConfig: cfg('keyboard_combinations', 'keyboard', {
      trialCount: 14,
      responseWindowMs: 2600,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'keyboard_sustained',
    name: 'Sustained Keyboard Execution',
    domain: 'keyboard',
    engineKind: 'keyboard_prompt',
    subMode: 'sustained',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Longer multi-block directional sequence tracking timing drift and consistency.',
    purpose: 'Evaluates input consistency and timing variability across early, middle, and late task blocks.',
    instructions: [
      'Maintain steady, accurate directional and action key presses across all 30 prompts.',
    ],
    scientificConstruct: 'Sustained motor execution stability across task blocks.',
    limitationsNote: 'Declines over time reflect performance deterioration or drift, not necessarily physical fatigue.',
    defaultConfig: cfg('keyboard_sustained', 'keyboard', {
      trialCount: 30,
      responseWindowMs: 1700,
      difficultyLevel: 5,
    }),
  },

  // ==================== MODULE 5: VISUAL PERCEPTION ====================
  {
    id: 'visual_detection',
    name: 'Visual Target Detection',
    domain: 'visual',
    engineKind: 'visual_search',
    subMode: 'detection',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Detect subtle visual stimuli appearing among neutral background elements.',
    purpose: 'Measures detection accuracy, detection latency, misses, and false alarms.',
    instructions: [
      'Click directly on the target stimulus as soon as you detect it, or press Space if no target is present.',
    ],
    scientificConstruct: 'Signal Detection Theory visual signal detection.',
    limitationsNote: 'Display brightness, contrast, and ambient room lighting affect visual threshold.',
    defaultConfig: cfg('visual_detection', 'visual', {
      trialCount: 16,
      distractorCount: 8,
      responseWindowMs: 2400,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'visual_discrimination',
    name: 'Visual Feature Discrimination',
    domain: 'visual',
    engineKind: 'visual_search',
    subMode: 'discrimination',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Distinguish visually similar target shapes/orientations under increasing similarity.',
    purpose: 'Measures recognition accuracy and response time as target-distractor similarity increases.',
    instructions: [
      'Identify and click the target matching the exact reference orientation/notch shown at the top.',
    ],
    scientificConstruct: 'Perceptual feature discrimination under similarity load.',
    limitationsNote: 'Software rendering contrast and scaling influence fine shape legibility.',
    defaultConfig: cfg('visual_discrimination', 'visual', {
      trialCount: 16,
      distractorCount: 6,
      responseWindowMs: 2800,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'visual_search',
    name: 'Conjunction Visual Search',
    domain: 'visual',
    engineKind: 'visual_search',
    subMode: 'search',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Locate a specified target among varying set sizes and distractor complexity.',
    purpose: 'Measures visual search slope, accuracy, missed targets, and false selections.',
    instructions: [
      'Scan the field and click the unique target matching the target specification (shape + color).',
    ],
    scientificConstruct: 'Feature & conjunction visual search efficiency.',
    limitationsNote: 'Search times include both visual scanning and mouse movement to click the target.',
    defaultConfig: cfg('visual_search', 'visual', {
      trialCount: 15,
      distractorCount: 16,
      responseWindowMs: 3500,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'visual_peripheral',
    name: 'Peripheral Awareness Dual-Check',
    domain: 'visual',
    engineKind: 'visual_peripheral',
    subMode: 'peripheral',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Track a central fixation task while detecting peripheral flashes.',
    purpose: 'Measures peripheral stimulus detection, timing, and interference on the central task.',
    instructions: [
      'Keep watching the center symbol and press J whenever it flashes GREEN.',
      'Whenever a peripheral flash appears on the left or right edge, press F immediately.',
    ],
    scientificConstruct: 'Useful field of view / peripheral visual attention (non-clinical).',
    limitationsNote: 'Performance exercise only; not a clinical perimetry or visual-field test.',
    defaultConfig: cfg('visual_peripheral', 'visual', {
      trialCount: 18,
      responseWindowMs: 2000,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'visual_motion',
    name: 'Motion Direction & Speed Perception',
    domain: 'visual',
    engineKind: 'visual_motion',
    subMode: 'motion',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Identify coherent motion direction or sudden velocity shifts in moving objects.',
    purpose: 'Measures motion direction identification accuracy and speed-change detection latency.',
    instructions: [
      'Observe the moving particle cluster and press the arrow/WASD direction matching its coherent drift.',
    ],
    scientificConstruct: 'Visual motion coherence and velocity change perception.',
    limitationsNote: 'Frame-rate stability affects perceived smoothness of sub-frame motion.',
    defaultConfig: cfg('visual_motion', 'visual', {
      trialCount: 16,
      targetSpeedPxPerSec: 180,
      responseWindowMs: 2600,
      difficultyLevel: 4,
    }),
  },

  // ==================== MODULE 6: REACTION PERFORMANCE ====================
  {
    id: 'reaction_simple',
    name: 'Simple Visual Reaction',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'simple',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Respond immediately to a single high-contrast stimulus with random foreperiods.',
    purpose: 'Measures median RT, mean RT, SD, IQR, and anticipatory responses (<100ms).',
    instructions: [
      'Wait for the central beacon to turn bright GREEN, then click or press Space immediately.',
      'Responses before the stimulus or under 100 ms are flagged as anticipatory.',
    ],
    scientificConstruct: 'Simple visual reaction time (SRT) distribution.',
    limitationsNote: 'Includes display frame latency (~8–16ms at 60–120Hz) and OS input polling latency.',
    defaultConfig: cfg('reaction_simple', 'reaction', {
      trialCount: 16,
      responseWindowMs: 1800,
      difficultyLevel: 3,
    }),
  },
  {
    id: 'reaction_choice',
    name: 'Choice Reaction (2–4 Alternatives)',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'choice',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Select the matching key response across 2 to 4 stimulus alternatives.',
    purpose: 'Measures choice RT latency, selection accuracy, and scaling with alternative count.',
    instructions: [
      'Respond with the key matching the presented stimulus color/direction (A, W, D, or S).',
    ],
    scientificConstruct: 'Hick-Hyman choice reaction time and response selection.',
    limitationsNote: 'Choice RT blends stimulus recognition with response selection and keystroke execution.',
    defaultConfig: cfg('reaction_choice', 'reaction', {
      trialCount: 20,
      targetCount: 4,
      responseWindowMs: 2000,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'reaction_go_nogo',
    name: 'Go / No-Go Reaction',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'go_nogo',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Respond rapidly to Go signals while withholding action on No-Go signals.',
    purpose: 'Measures hit rate, miss rate, false-alarm rate, correct rejections, d-prime, and Go RT.',
    instructions: [
      'Press Space or Click ONLY when the stimulus is GREEN (GO).',
      'Do NOT press anything when the stimulus is CORAL/RED (NO-GO).',
    ],
    scientificConstruct: 'Signal detection and prepotent motor response inhibition.',
    limitationsNote: 'Speed-accuracy tradeoff heavily shapes false-alarm vs omission balance.',
    defaultConfig: cfg('reaction_go_nogo', 'reaction', {
      trialCount: 24,
      responseWindowMs: 1500,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'reaction_anticipatory',
    name: 'Anticipatory Coincidence Timing',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'anticipatory',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Trigger action at the exact moment a moving marker crosses the target gate.',
    purpose: 'Measures signed timing bias (early vs late), absolute timing error (ms), and consistency.',
    instructions: [
      'Watch the moving bar approach the center gate.',
      'Press Space or Click at the exact instant it aligns with the gate.',
    ],
    scientificConstruct: 'Predictive spatiotemporal coincidence timing.',
    limitationsNote: 'Visual occlusion or refresh rate affects sub-16ms timing resolution.',
    defaultConfig: cfg('reaction_anticipatory', 'reaction', {
      trialCount: 14,
      targetSpeedPxPerSec: 260,
      responseWindowMs: 3500,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'reaction_multi_stimulus',
    name: 'Multiple-Stimulus Priority Reaction',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'multi_stimulus',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Handle competing simultaneous stimuli requiring prioritized action selection.',
    purpose: 'Measures detection, prioritization accuracy, latency, and omitted secondary cues.',
    instructions: [
      'When two cues appear, respond to the HIGH-PRIORITY diamond cue first (Click), or press Space for circle-only cues.',
    ],
    scientificConstruct: 'Competing-stimulus prioritization under time pressure.',
    limitationsNote: 'Cannot isolate perceptual vs decision bottlenecks without single-stimulus baseline comparison.',
    defaultConfig: cfg('reaction_multi_stimulus', 'reaction', {
      trialCount: 16,
      targetCount: 2,
      responseWindowMs: 2200,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'reaction_auditory',
    name: 'Auditory Reaction (Optional)',
    domain: 'reaction',
    engineKind: 'reaction_paradigm',
    subMode: 'auditory',
    variant: 'standard',
    supportsTraining: false,
    optionalAudio: true,
    shortDescription: 'Optional audio-tone reaction assessment via Web Audio API.',
    purpose: 'Measures auditory response latency when audio hardware is active and verified.',
    instructions: [
      'Ensure your speakers or headphones are connected and click "Test Tone" before starting.',
      'Press Space as soon as you hear the 880 Hz tone.',
    ],
    scientificConstruct: 'Simple auditory reaction time.',
    limitationsNote: 'Optional task: Windows audio driver buffering adds variable latency (typically 15–50 ms).',
    defaultConfig: cfg('reaction_auditory', 'reaction', {
      trialCount: 12,
      responseWindowMs: 2000,
      difficultyLevel: 3,
      audioEnabled: true,
    }),
  },

  // ==================== MODULE 7: COGNITIVE PERFORMANCE ====================
  {
    id: 'cognitive_sustained_attention',
    name: 'Sustained Attention (Vigilance)',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'sustained_attention',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Monitor a continuous stream for infrequent critical targets over extended trials.',
    purpose: 'Measures vigilance accuracy, lapses/misses, false alarms, and RT drift across blocks.',
    instructions: [
      'Watch the sequence of numbers/symbols.',
      'Press Space ONLY when the critical target "7" appears; ignore all other digits.',
    ],
    scientificConstruct: 'Psychomotor vigilance and sustained attention.',
    limitationsNote: 'Short desktop blocks approximate vigilance trends; longer endurance tests reveal drift better.',
    defaultConfig: cfg('cognitive_sustained_attention', 'cognitive', {
      trialCount: 28,
      responseWindowMs: 1400,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'cognitive_selective_attention',
    name: 'Selective Attention (Flanker Interference)',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'selective_attention',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Identify central target direction while ignoring congruent or conflicting flankers.',
    purpose: 'Measures distractor interference cost, accuracy, and latency under flanker conflict.',
    instructions: [
      'Focus ONLY on the CENTER arrow and press A (left) or D (right).',
      'Ignore the surrounding arrows even when they point the opposite way.',
    ],
    scientificConstruct: 'Eriksen Flanker selective attention and distractor suppression.',
    limitationsNote: 'Measures task-specific interference, not broad clinical attention capacity.',
    defaultConfig: cfg('cognitive_selective_attention', 'cognitive', {
      trialCount: 20,
      responseWindowMs: 1800,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'cognitive_divided_attention',
    name: 'Divided Attention Dual-Stream',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'divided_attention',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Monitor a visual spatial stream and a symbolic parity stream simultaneously.',
    purpose: 'Measures concurrent dual-stream accuracy and response latency compared to single streams.',
    instructions: [
      'Left panel: Press A if the marker lands inside the highlighted zone.',
      'Right panel: Press L if the displayed number is EVEN.',
    ],
    scientificConstruct: 'Multiple Resource Theory divided visual-symbolic attention.',
    limitationsNote: 'Simultaneous cue overlap increases motor competition in addition to cognitive load.',
    defaultConfig: cfg('cognitive_divided_attention', 'cognitive', {
      trialCount: 18,
      responseWindowMs: 2200,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'cognitive_working_memory',
    name: 'Spatial-Directional Working Memory',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'working_memory',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Recall and reproduce short visual/spatial sequences of increasing span.',
    purpose: 'Measures task-specific sequence accuracy, span (3–7 items), and recall latency.',
    instructions: [
      'Watch the highlighted grid cells flash in order.',
      'Click the cells in the exact same order once the "RECALL" prompt appears.',
    ],
    scientificConstruct: 'Visuospatial working memory span under task demands (not general IQ).',
    limitationsNote: 'Reflects task-specific visuospatial recall only; not a measure of general intelligence.',
    defaultConfig: cfg('cognitive_working_memory', 'cognitive', {
      trialCount: 8,
      responseWindowMs: 8000,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'cognitive_task_switching',
    name: 'Rule Task Switching',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'task_switching',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Alternate between two classification rules (Parity vs Magnitude) based on color cue.',
    purpose: 'Measures switch cost (ms), switch accuracy, rule errors, and post-switch recovery.',
    instructions: [
      'BLUE border rule: Press A for ODD, D for EVEN.',
      'PURPLE border rule: Press A for LESS than 5, D for GREATER than 5.',
    ],
    scientificConstruct: 'Cognitive flexibility and task-set reconfiguration cost.',
    limitationsNote: 'Switch cost includes rule cue decoding plus motor remapping.',
    defaultConfig: cfg('cognitive_task_switching', 'cognitive', {
      trialCount: 22,
      responseWindowMs: 2400,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'cognitive_inhibition',
    name: 'Response Inhibition (Stop-Cue)',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'inhibition',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Cancel an initiated directional response when a delayed stop signal flashes.',
    purpose: 'Measures inhibition success rate, false responses, and Go-trial response distribution.',
    instructions: [
      'Press A or D matching the arrow direction as quickly as possible.',
      'If the border turns RED shortly after onset, STOP and withhold your keypress.',
    ],
    scientificConstruct: 'Action cancellation and motor response inhibition.',
    limitationsNote: 'Stop-signal delay adapts coarsely across blocks.',
    defaultConfig: cfg('cognitive_inhibition', 'cognitive', {
      trialCount: 22,
      responseWindowMs: 1700,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'cognitive_pattern_recognition',
    name: 'Tactical Pattern Recognition',
    domain: 'cognitive',
    engineKind: 'cognitive_task',
    subMode: 'pattern_recognition',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Identify the rule-breaking or next sequence element across visual tactical matrices.',
    purpose: 'Measures pattern recognition accuracy and decision latency under rising complexity.',
    instructions: [
      'Inspect the 3-step visual grid sequence and click the tile that correctly completes or breaks the pattern as instructed.',
    ],
    scientificConstruct: 'Visual pattern extraction and rapid rule inference.',
    limitationsNote: 'Novel visual layouts minimize prior gaming experience bias but reflect short-window speed.',
    defaultConfig: cfg('cognitive_pattern_recognition', 'cognitive', {
      trialCount: 12,
      responseWindowMs: 4500,
      difficultyLevel: 4,
    }),
  },

  // ==================== MODULE 8: MOUSE & KEYBOARD COORDINATION ====================
  {
    id: 'coordination_dual_task',
    name: 'Dual-Task Mouse + Keyboard Cost',
    domain: 'coordination',
    engineKind: 'dual_task',
    subMode: 'dual_task_protocol',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Measures single-task tracking and keyboard baselines before combining both simultaneously.',
    purpose: 'Calculates exact dual-task accuracy cost (%) and dual-task response-time cost (%).',
    instructions: [
      'Phase 1: Mouse-only tracking of the moving target.',
      'Phase 2: Keyboard-only responses to directional prompts (W/A/S/D).',
      'Phase 3: Perform BOTH simultaneously to quantify coordination interference.',
    ],
    scientificConstruct: 'Dual-task interference and bimanual visuomotor resource sharing.',
    limitationsNote: 'Requires completion of all 3 phases; trade-offs between speed and accuracy are reported separately.',
    defaultConfig: cfg('coordination_dual_task', 'coordination', {
      durationSec: 42,
      trialCount: 12,
      targetSizePx: 48,
      targetSpeedPxPerSec: 175,
      responseWindowMs: 2200,
      difficultyLevel: 4,
    }),
  },
  {
    id: 'coordination_fps_integrated',
    name: 'Integrated FPS Combat Scenario',
    domain: 'coordination',
    engineKind: 'fps_integrated',
    subMode: 'fps_combat',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Simulate strafing/obstacle avoidance (WASD+Space) while tracking and firing on priority targets.',
    purpose: 'Evaluates simultaneous movement, obstacle dodge, target tracking, click timing, and distractor rejection.',
    instructions: [
      'Use A/D to keep your player lane marker clear of incoming RED hazard lanes and press Space on JUMP barriers.',
      'Simultaneously track the BLUE priority target with your mouse and click when its lock-on ring turns GREEN.',
      'Ignore AMBER decoy targets.',
    ],
    scientificConstruct: 'Integrated FPS perception-action coordination under simultaneous demands.',
    limitationsNote: '2D abstraction of FPS demands; isolates concurrent input coordination without 3D camera sensitivity confounding.',
    defaultConfig: cfg('coordination_fps_integrated', 'coordination', {
      durationSec: 36,
      trialCount: 14,
      targetSizePx: 44,
      targetSpeedPxPerSec: 185,
      distractorCount: 2,
      responseWindowMs: 2200,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'coordination_transfer_unfamiliar',
    name: 'Unfamiliar Integrated Transfer Task',
    domain: 'coordination',
    engineKind: 'fps_integrated',
    subMode: 'transfer_orbital',
    variant: 'transfer',
    supportsTraining: false,
    shortDescription: 'Unfamiliar integrated scenario used to test whether training transfers beyond practiced layouts.',
    purpose: 'Evaluates skill transfer onto novel radial constraints, inverted color cues, and irregular timing.',
    instructions: [
      'Use W/S to adjust vertical lane altitude away from hazard bands while tracking an orbital target and clicking on lock cues.',
      'Designed as an unfamiliar task to verify real transfer rather than exercise memorization.',
    ],
    scientificConstruct: 'Far/near transfer evaluation across unfamiliar integrated task rules.',
    limitationsNote: 'First-exposure novelty affects initial trials; compare across reassessment cycles.',
    defaultConfig: cfg('coordination_transfer_unfamiliar', 'coordination', {
      variant: 'transfer',
      durationSec: 36,
      trialCount: 14,
      targetSizePx: 42,
      targetSpeedPxPerSec: 195,
      distractorCount: 2,
      responseWindowMs: 2200,
      difficultyLevel: 5,
    }),
  },

  // ==================== MODULE 9: DECISION-MAKING ====================
  {
    id: 'decision_target_priority',
    name: 'Multi-Target Threat Prioritization',
    domain: 'decision_making',
    engineKind: 'decision_priority',
    subMode: 'priority',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Choose the highest-priority threat among simultaneous targets and decoys under changing rules.',
    purpose: 'Distinguishes slow correct decisions from fast incorrect decisions and measures prioritization accuracy.',
    instructions: [
      'Multiple targets appear simultaneously with priority badges (P1 High > P2 Med > Decoy).',
      'Always click the highest-priority valid target first before the response window expires.',
      'Mid-session rule banners may invert priority criteria—read the active rule banner!',
    ],
    scientificConstruct: 'Time-pressured tactical prioritization and speed-accuracy balance.',
    limitationsNote: 'Prioritization errors can stem from either visual scanning delay or rule misapplication.',
    defaultConfig: cfg('decision_target_priority', 'decision_making', {
      trialCount: 16,
      targetCount: 3,
      distractorCount: 2,
      responseWindowMs: 2600,
      difficultyLevel: 5,
    }),
  },
  {
    id: 'decision_conflicting_cues',
    name: 'Conflicting Cue Decision Task',
    domain: 'decision_making',
    engineKind: 'decision_priority',
    subMode: 'conflicting',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Resolve conflicting spatial and symbolic cues under tight decision deadlines.',
    purpose: 'Measures decision consistency, false prioritization, missed opportunities, and speed-accuracy tradeoffs.',
    instructions: [
      'Follow the primary RULE indicator (COLOR vs SHAPE) even when the secondary cue conflicts.',
    ],
    scientificConstruct: 'Conflict resolution and decision consistency under time pressure.',
    limitationsNote: 'Short deadlines intentionally stress speed-accuracy trade-offs.',
    defaultConfig: cfg('decision_conflicting_cues', 'decision_making', {
      trialCount: 18,
      targetCount: 2,
      distractorCount: 2,
      responseWindowMs: 2200,
      difficultyLevel: 5,
    }),
  },

  // ==================== MODULE 10: CONSISTENCY & ENDURANCE ====================
  {
    id: 'endurance_sustained_block',
    name: 'Multi-Block Consistency & Endurance',
    domain: 'consistency',
    engineKind: 'target_acquisition',
    subMode: 'endurance_blocks',
    variant: 'standard',
    supportsTraining: true,
    shortDescription: 'Extended 3-block target acquisition & discrimination run measuring drift and error recovery.',
    purpose: 'Compares Block 1, Block 2, and Block 3 accuracy, RT drift, variability, and post-error recovery.',
    instructions: [
      'Complete all 36 trials across 3 continuous blocks.',
      'Click BLUE targets accurately and withhold clicks on RED decoy flashes.',
      'Consistency across blocks is analyzed alongside post-error recovery.',
    ],
    scientificConstruct: 'Block-level performance stability, variability, and post-error recovery.',
    limitationsNote: 'Declines in later blocks are reported neutrally as performance deterioration or increased variability unless further evidence supports fatigue.',
    defaultConfig: cfg('endurance_sustained_block', 'consistency', {
      durationSec: 75,
      trialCount: 36,
      targetSizePx: 38,
      targetDistancePx: 230,
      distractorCount: 1,
      responseWindowMs: 2000,
      difficultyLevel: 5,
    }),
  },
];

export const EXERCISE_MAP: Record<string, ExerciseDefinition> = Object.fromEntries(
  EXERCISE_REGISTRY.map((ex) => [ex.id, ex])
);

export function getExercisesByDomain(domain: AssessmentDomain): ExerciseDefinition[] {
  return EXERCISE_REGISTRY.filter((ex) => ex.domain === domain);
}
