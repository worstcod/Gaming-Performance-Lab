import { z } from 'zod';
import {
  AppSettings,
  AppSettingsSchema,
  AssessmentEvent,
  AssessmentEventSchema,
  AssessmentSession,
  AssessmentSessionSchema,
  CalculatedMetric,
  CalculatedMetricSchema,
  CreatePlayerInput,
  CreatePlayerInputSchema,
  DeviceProfile,
  DeviceProfileSchema,
  DiagnosticReport,
  DiagnosticReportSchema,
  PlayerExportBundle,
  PlayerExportBundleSchema,
  PlayerProfile,
  ProgressSnapshot,
  ProgressSnapshotSchema,
  TrainingPlan,
  TrainingPlanSchema,
  TrainingSession,
  TrainingSessionSchema,
  UpdatePlayerInput,
  UpdatePlayerInputSchema,
} from './models';

export const IPC_CHANNELS = {
  APP_GET_INFO: 'app:getInfo',
  APP_GET_SETTINGS: 'app:getSettings',
  APP_UPDATE_SETTINGS: 'app:updateSettings',

  PLAYER_LIST: 'player:list',
  PLAYER_GET: 'player:get',
  PLAYER_CREATE: 'player:create',
  PLAYER_UPDATE: 'player:update',
  PLAYER_DELETE: 'player:delete',

  DEVICE_LIST_BY_PLAYER: 'device:listByPlayer',
  DEVICE_SAVE: 'device:save',

  ASSESSMENT_CREATE_SESSION: 'assessment:createSession',
  ASSESSMENT_APPEND_EVENTS: 'assessment:appendEvents',
  ASSESSMENT_COMPLETE_SESSION: 'assessment:completeSession',
  ASSESSMENT_INTERRUPT_SESSION: 'assessment:interruptSession',
  ASSESSMENT_LIST_SESSIONS: 'assessment:listSessions',
  ASSESSMENT_GET_EVENTS: 'assessment:getEvents',

  DIAGNOSTIC_SAVE_REPORT: 'diagnostic:saveReport',
  DIAGNOSTIC_LIST_REPORTS: 'diagnostic:listReports',

  TRAINING_SAVE_PLAN: 'training:savePlan',
  TRAINING_GET_ACTIVE_PLAN: 'training:getActivePlan',
  TRAINING_LIST_PLANS: 'training:listPlans',
  TRAINING_SAVE_SESSION: 'training:saveSession',
  TRAINING_LIST_SESSIONS: 'training:listSessions',

  PROGRESS_SAVE_SNAPSHOT: 'progress:saveSnapshot',
  PROGRESS_LIST_SNAPSHOTS: 'progress:listSnapshots',

  DATA_EXPORT_PLAYER: 'data:exportPlayer',
  DATA_IMPORT_PLAYER: 'data:importPlayer',
  DATA_CREATE_BACKUP: 'data:createBackup',
  DATA_LIST_BACKUPS: 'data:listBackups',
  DATA_RESTORE_BACKUP: 'data:restoreBackup',
  DATA_SAVE_FILE: 'data:saveFile',
} as const;

export const AppendEventsPayloadSchema = z.object({
  sessionId: z.string().min(1).max(128),
  events: z.array(AssessmentEventSchema).max(2000),
});

export const CompleteSessionPayloadSchema = z.object({
  sessionId: z.string().min(1),
  completedAt: z.string(),
  metrics: z.array(CalculatedMetricSchema),
});

export const InterruptSessionPayloadSchema = z.object({
  sessionId: z.string().min(1),
  interruptedAt: z.string(),
  reason: z.string(),
  metrics: z.array(CalculatedMetricSchema).default([]),
});

export const SaveFilePayloadSchema = z.object({
  defaultFilename: z.string().min(1).max(255),
  filters: z
    .array(
      z.object({
        name: z.string().max(64),
        extensions: z.array(z.string().max(16)).max(8),
      })
    )
    .max(5),
  contentBase64: z.string().max(70 * 1024 * 1024),
});

export interface AppRuntimeInfo {
  appVersion: string;
  userDataPath: string;
  databasePath: string;
  backupsPath: string;
  isPortable: boolean;
  platform: string;
  electronVersion: string;
}

export interface BackupEntry {
  filename: string;
  fullPath: string;
  createdAt: string;
  sizeBytes: number;
}

export interface GplElectronApi {
  getAppInfo(): Promise<AppRuntimeInfo>;
  getAppSettings(): Promise<AppSettings>;
  updateAppSettings(settings: AppSettings): Promise<AppSettings>;

  listPlayers(): Promise<PlayerProfile[]>;
  getPlayer(playerId: string): Promise<PlayerProfile | null>;
  createPlayer(input: CreatePlayerInput): Promise<PlayerProfile>;
  updatePlayer(input: UpdatePlayerInput): Promise<PlayerProfile>;
  deletePlayer(playerId: string): Promise<{ deleted: boolean }>;

  listDeviceProfiles(playerId: string): Promise<DeviceProfile[]>;
  saveDeviceProfile(profile: DeviceProfile): Promise<DeviceProfile>;

  createAssessmentSession(session: AssessmentSession): Promise<AssessmentSession>;
  appendAssessmentEvents(sessionId: string, events: AssessmentEvent[]): Promise<{ saved: number }>;
  completeAssessmentSession(
    sessionId: string,
    completedAt: string,
    metrics: CalculatedMetric[]
  ): Promise<AssessmentSession>;
  interruptAssessmentSession(
    sessionId: string,
    interruptedAt: string,
    reason: string,
    metrics?: CalculatedMetric[]
  ): Promise<AssessmentSession>;
  listAssessmentSessions(playerId: string): Promise<AssessmentSession[]>;
  getAssessmentEvents(sessionId: string): Promise<AssessmentEvent[]>;

  saveDiagnosticReport(report: DiagnosticReport): Promise<DiagnosticReport>;
  listDiagnosticReports(playerId: string): Promise<DiagnosticReport[]>;

  saveTrainingPlan(plan: TrainingPlan): Promise<TrainingPlan>;
  getActiveTrainingPlan(playerId: string): Promise<TrainingPlan | null>;
  listTrainingPlans(playerId: string): Promise<TrainingPlan[]>;
  saveTrainingSession(session: TrainingSession): Promise<TrainingSession>;
  listTrainingSessions(playerId: string): Promise<TrainingSession[]>;

  saveProgressSnapshot(snapshot: ProgressSnapshot): Promise<ProgressSnapshot>;
  listProgressSnapshots(playerId: string): Promise<ProgressSnapshot[]>;

  exportPlayerBundle(playerId: string): Promise<PlayerExportBundle>;
  importPlayerBundle(bundle: PlayerExportBundle): Promise<{ player: PlayerProfile; importedCounts: Record<string, number> }>;
  createBackup(label?: string): Promise<BackupEntry>;
  listBackups(): Promise<BackupEntry[]>;
  restoreBackup(filename: string): Promise<{ restored: boolean; preRestoreBackup: string }>;
  saveFileWithDialog(payload: {
    defaultFilename: string;
    filters: { name: string; extensions: string[] }[];
    contentBase64: string;
  }): Promise<{ saved: boolean; filePath?: string }>;
}

export {
  AppSettingsSchema,
  AssessmentEventSchema,
  AssessmentSessionSchema,
  CalculatedMetricSchema,
  CreatePlayerInputSchema,
  DeviceProfileSchema,
  DiagnosticReportSchema,
  PlayerExportBundleSchema,
  ProgressSnapshotSchema,
  TrainingPlanSchema,
  TrainingSessionSchema,
  UpdatePlayerInputSchema,
};
