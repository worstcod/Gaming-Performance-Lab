import { z } from 'zod';

export const GamingGenreSchema = z.enum(['fps', 'moba', 'rts', 'fighting', 'general']);
export type GamingGenre = z.infer<typeof GamingGenreSchema>;

export const ExperienceLevelSchema = z.enum([
  'beginner',
  'casual',
  'competitive',
  'semi_pro',
  'pro',
]);
export type ExperienceLevel = z.infer<typeof ExperienceLevelSchema>;

export const PlayFrequencySchema = z.enum([
  'under_5h',
  '5_to_15h',
  '15_to_30h',
  'over_30h',
]);
export type PlayFrequency = z.infer<typeof PlayFrequencySchema>;

export const AssessmentDomainSchema = z.enum([
  'mouse',
  'keyboard',
  'visual',
  'reaction',
  'cognitive',
  'coordination',
  'decision_making',
  'consistency',
]);
export type AssessmentDomain = z.infer<typeof AssessmentDomainSchema>;

export const SessionStatusSchema = z.enum([
  'in_progress',
  'completed',
  'interrupted',
  'abandoned',
]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const ConfidenceLevelSchema = z.enum(['low', 'moderate', 'high']);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const PlayerSettingsSchema = z.object({
  preferredAssessmentMode: z.enum(['windowed', 'fullscreen']).default('windowed'),
  audioEnabled: z.boolean().default(true),
  showDetailedStats: z.boolean().default(true),
  targetColorTheme: z.enum(['cyan', 'amber', 'emerald', 'coral']).default('cyan'),
  reduceMotionEffects: z.boolean().default(false),
  crosshairStyle: z.enum(['cross', 'dot', 'cross_dot', 'circle']).default('cross_dot'),
  crosshairColor: z.string().default('#35C98B'),
  crosshairSize: z.number().int().min(6).max(28).default(14),
});
export type PlayerSettings = z.infer<typeof PlayerSettingsSchema>;

export const PlayerProfileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  createdAt: z.string(),
  updatedAt: z.string(),
  preferredGenre: GamingGenreSchema.default('fps'),
  preferredGame: z.string().max(80).optional().default(''),
  experienceLevel: ExperienceLevelSchema.default('competitive'),
  playFrequency: PlayFrequencySchema.optional().default('5_to_15h'),
  settings: PlayerSettingsSchema.default({
    preferredAssessmentMode: 'windowed',
    audioEnabled: true,
    showDetailedStats: true,
    targetColorTheme: 'cyan',
    reduceMotionEffects: false,
    crosshairStyle: 'cross_dot',
    crosshairColor: '#35C98B',
    crosshairSize: 14,
  }),
});
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

export const CreatePlayerInputSchema = z.object({
  name: z.string().trim().min(1, 'Display name is required').max(60),
  preferredGenre: GamingGenreSchema.default('fps'),
  preferredGame: z.string().trim().max(80).optional().default(''),
  experienceLevel: ExperienceLevelSchema.default('competitive'),
  playFrequency: PlayFrequencySchema.optional().default('5_to_15h'),
  settings: PlayerSettingsSchema.optional(),
});
export type CreatePlayerInput = z.input<typeof CreatePlayerInputSchema>;

export const UpdatePlayerInputSchema = CreatePlayerInputSchema.partial().extend({
  id: z.string().min(1),
});
export type UpdatePlayerInput = z.infer<typeof UpdatePlayerInputSchema>;

export const DisplayConfigurationSchema = z.object({
  detectedWidth: z.number().int().positive(),
  detectedHeight: z.number().int().positive(),
  devicePixelRatio: z.number().positive(),
  windowWidth: z.number().int().positive(),
  windowHeight: z.number().int().positive(),
  userEnteredRefreshRateHz: z.number().int().min(30).max(600).default(144),
  displayMode: z.enum(['windowed', 'fullscreen']).default('windowed'),
});
export type DisplayConfiguration = z.infer<typeof DisplayConfigurationSchema>;

export const MouseConfigurationSchema = z.object({
  profileName: z.string().max(60).default('Primary Mouse'),
  model: z.string().max(80).optional().default(''),
  userEnteredDpi: z.number().int().min(100).max(30000).default(800),
  inGameSensitivity: z.number().positive().max(100).optional(),
  osPointerSpeedNote: z.string().max(80).optional().default('Default 6/11 (Enhance pointer precision off recommended)'),
  userEnteredPollingRateHz: z.number().int().min(125).max(8000).optional().default(1000),
});
export type MouseConfiguration = z.infer<typeof MouseConfigurationSchema>;

export const KeyboardConfigurationSchema = z.object({
  profileName: z.string().max(60).default('Primary Keyboard'),
  layout: z.string().max(40).default('QWERTY (US)'),
  moveForwardKey: z.string().default('KeyW'),
  moveBackwardKey: z.string().default('KeyS'),
  moveLeftKey: z.string().default('KeyA'),
  moveRightKey: z.string().default('KeyD'),
  jumpKey: z.string().default('Space'),
  crouchKey: z.string().default('ControlLeft'),
  sprintOrWalkKey: z.string().default('ShiftLeft'),
  primaryActionKey: z.string().default('KeyE'),
  secondaryActionKey: z.string().default('KeyQ'),
});
export type KeyboardConfiguration = z.infer<typeof KeyboardConfigurationSchema>;

export const CalibrationCheckResultSchema = z.object({
  cursorAlignmentVerified: z.boolean().default(false),
  usableAreaWidth: z.number().nonnegative().default(0),
  usableAreaHeight: z.number().nonnegative().default(0),
  estimatedFrameIntervalMs: z.number().nonnegative().default(0),
  estimatedEffectiveHz: z.number().nonnegative().default(0),
  keyRecognitionVerified: z.boolean().default(false),
  verifiedKeys: z.array(z.string()).default([]),
  windowFocusVerified: z.boolean().default(false),
  calibratedAt: z.string().optional(),
});
export type CalibrationCheckResult = z.infer<typeof CalibrationCheckResultSchema>;

export const DeviceProfileSchema = z.object({
  id: z.string().min(1),
  playerId: z.string().min(1),
  display: DisplayConfigurationSchema,
  mouse: MouseConfigurationSchema,
  keyboard: KeyboardConfigurationSchema,
  calibration: CalibrationCheckResultSchema,
  createdAt: z.string(),
});
export type DeviceProfile = z.infer<typeof DeviceProfileSchema>;

export const AssessmentConfigurationSchema = z.object({
  exerciseId: z.string(),
  domain: AssessmentDomainSchema,
  variant: z.enum(['standard', 'alternate', 'transfer', 'training']).default('standard'),
  durationSec: z.number().positive(),
  trialCount: z.number().int().nonnegative(),
  targetSizePx: z.number().positive(),
  targetSpeedPxPerSec: z.number().nonnegative(),
  targetCount: z.number().int().positive(),
  targetDistancePx: z.number().nonnegative(),
  distractorCount: z.number().int().nonnegative(),
  responseWindowMs: z.number().positive(),
  difficultyLevel: z.number().min(1).max(10),
  seed: z.number().int(),
  testVersion: z.string().default('1.0.0'),
  keyBindings: KeyboardConfigurationSchema.optional(),
  audioEnabled: z.boolean().default(false),
});
export type AssessmentConfiguration = z.infer<typeof AssessmentConfigurationSchema>;

export const AssessmentEventTypeSchema = z.enum([
  'session_started',
  'practice_started',
  'practice_completed',
  'trial_started',
  'stimulus_presented',
  'pointer_move',
  'pointer_down',
  'pointer_up',
  'key_down',
  'key_up',
  'target_entered',
  'target_exited',
  'trial_completed',
  'block_completed',
  'interruption_focus_lost',
  'interruption_resized',
  'interruption_user_cancelled',
  'session_completed',
]);
export type AssessmentEventType = z.infer<typeof AssessmentEventTypeSchema>;

export const AssessmentEventSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  eventType: AssessmentEventTypeSchema,
  timestampMs: z.number(),
  elapsedMs: z.number(),
  stimulusId: z.string().optional(),
  expectedAction: z.string().optional(),
  actualAction: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).default({}),
  valid: z.boolean().default(true),
  interruptionFlag: z.boolean().default(false),
});
export type AssessmentEvent = z.infer<typeof AssessmentEventSchema>;

export const CalculatedMetricSchema = z.object({
  name: z.string(),
  label: z.string(),
  value: z.number(),
  unit: z.string(),
  calculationVersion: z.string().default('1.0.0'),
  valid: z.boolean().default(true),
  sampleSize: z.number().int().nonnegative().default(0),
  note: z.string().optional(),
});
export type CalculatedMetric = z.infer<typeof CalculatedMetricSchema>;

export const AssessmentSessionSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  deviceProfileId: z.string().nullable().optional(),
  assessmentType: z.string(),
  domain: AssessmentDomainSchema,
  variant: z.enum(['standard', 'alternate', 'transfer', 'training']).default('standard'),
  startedAt: z.string(),
  completedAt: z.string().nullable().optional(),
  configuration: AssessmentConfigurationSchema,
  status: SessionStatusSchema,
  interruptionReason: z.string().nullable().optional(),
  metrics: z.array(CalculatedMetricSchema).default([]),
});
export type AssessmentSession = z.infer<typeof AssessmentSessionSchema>;

export const FailureCategorySchema = z.enum([
  'detection_error',
  'recognition_error',
  'decision_error',
  'response_initiation_delay',
  'movement_inefficiency',
  'precision_error',
  'tracking_instability',
  'action_execution_error',
  'coordination_interference',
  'timing_error',
  'consistency_problem',
]);
export type FailureCategory = z.infer<typeof FailureCategorySchema>;

export const DiagnosticFindingSchema = z.object({
  id: z.string(),
  ruleId: z.string(),
  category: FailureCategorySchema,
  title: z.string(),
  observed: z.string(),
  supportingMeasurements: z.array(
    z.object({
      metricName: z.string(),
      label: z.string(),
      value: z.number(),
      unit: z.string(),
      sessionId: z.string(),
    })
  ),
  sessionIds: z.array(z.string()),
  observationCount: z.number().int().nonnegative(),
  whyItMatters: z.string(),
  confidence: ConfidenceLevelSchema,
  confidenceRationale: z.string(),
  alternativeExplanations: z.array(z.string()),
  whatCannotBeConcluded: z.string(),
  recommendedFollowUp: z.string(),
  suggestedTrainingFocus: z.array(z.string()),
  severityScore: z.number().min(0).max(100),
});
export type DiagnosticFinding = z.infer<typeof DiagnosticFindingSchema>;

export const DiagnosticReportSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  assessmentSessionId: z.string().nullable().optional(),
  generatedAt: z.string(),
  findings: z.array(DiagnosticFindingSchema),
  overallConfidence: ConfidenceLevelSchema,
  dataQualityNotes: z.array(z.string()),
});
export type DiagnosticReport = z.infer<typeof DiagnosticReportSchema>;

export const TrainingExercisePlanItemSchema = z.object({
  exerciseId: z.string(),
  exerciseName: z.string(),
  domain: AssessmentDomainSchema,
  order: z.number().int().positive(),
  priorityScore: z.number().min(0).max(100),
  selectionRationale: z.string(),
  targetDifficulty: z.number().min(1).max(10),
  durationMinutes: z.number().positive(),
  weeklyFrequency: z.number().int().positive(),
  progressionCriteria: z.string(),
  linkedFindingIds: z.array(z.string()),
});
export type TrainingExercisePlanItem = z.infer<typeof TrainingExercisePlanItemSchema>;

export const TrainingPlanSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  sourceDiagnosticId: z.string().nullable().optional(),
  sourceSessionIds: z.array(z.string()),
  createdAt: z.string(),
  status: z.enum(['active', 'completed', 'superseded']).default('active'),
  reassessmentRecommendedAfterSessions: z.number().int().positive().default(6),
  completedSessionsCount: z.number().int().nonnegative().default(0),
  exercises: z.array(TrainingExercisePlanItemSchema),
});
export type TrainingPlan = z.infer<typeof TrainingPlanSchema>;

export const DifficultyAdjustmentRecordSchema = z.object({
  previousDifficulty: z.number(),
  newDifficulty: z.number(),
  reason: z.string(),
  ruleApplied: z.string(),
  timestamp: z.string(),
});
export type DifficultyAdjustmentRecord = z.infer<typeof DifficultyAdjustmentRecordSchema>;

export const TrainingSessionSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  trainingPlanId: z.string().nullable().optional(),
  exerciseId: z.string(),
  domain: AssessmentDomainSchema,
  startedAt: z.string(),
  completedAt: z.string().nullable().optional(),
  difficultyLevel: z.number().min(1).max(10),
  status: SessionStatusSchema,
  metrics: z.array(CalculatedMetricSchema),
  adjustment: DifficultyAdjustmentRecordSchema.nullable().optional(),
});
export type TrainingSession = z.infer<typeof TrainingSessionSchema>;

export const DomainScoreSummarySchema = z.object({
  domain: AssessmentDomainSchema,
  score: z.number().min(0).max(100).nullable(),
  provisional: z.boolean(),
  reliability: ConfidenceLevelSchema,
  observationCount: z.number().int().nonnegative(),
  latestSessionId: z.string().nullable(),
  baselineScore: z.number().min(0).max(100).nullable(),
  deltaFromBaseline: z.number().nullable(),
  explanation: z.string(),
});
export type DomainScoreSummary = z.infer<typeof DomainScoreSummarySchema>;

export const ProgressSnapshotSchema = z.object({
  id: z.string(),
  playerId: z.string(),
  capturedAt: z.string(),
  domainScores: z.array(DomainScoreSummarySchema),
  integratedScore: z.number().min(0).max(100).nullable(),
  integratedProvisional: z.boolean(),
  methodologyVersion: z.string().default('1.0.0'),
});
export type ProgressSnapshot = z.infer<typeof ProgressSnapshotSchema>;

export const AppSettingsSchema = z.object({
  activePlayerId: z.string().nullable().default(null),
  autoBackupBeforeRestore: z.boolean().default(true),
  eventFlushBatchSize: z.number().int().min(10).max(500).default(50),
  defaultAssessmentMode: z.enum(['windowed', 'fullscreen']).default('windowed'),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const PlayerExportBundleSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  exportedAt: z.string(),
  appVersion: z.string(),
  player: PlayerProfileSchema,
  deviceProfiles: z.array(DeviceProfileSchema),
  assessmentSessions: z.array(AssessmentSessionSchema),
  assessmentEvents: z.array(AssessmentEventSchema),
  diagnosticReports: z.array(DiagnosticReportSchema),
  trainingPlans: z.array(TrainingPlanSchema),
  trainingSessions: z.array(TrainingSessionSchema),
  progressSnapshots: z.array(ProgressSnapshotSchema),
});
export type PlayerExportBundle = z.infer<typeof PlayerExportBundleSchema>;
