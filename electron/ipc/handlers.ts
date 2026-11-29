import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, ipcMain, BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  AppendEventsPayloadSchema,
  AppRuntimeInfo,
  AppSettingsSchema,
  AssessmentSessionSchema,
  CompleteSessionPayloadSchema,
  CreatePlayerInputSchema,
  DeviceProfileSchema,
  DiagnosticReportSchema,
  InterruptSessionPayloadSchema,
  IPC_CHANNELS,
  PlayerExportBundleSchema,
  ProgressSnapshotSchema,
  SaveFilePayloadSchema,
  TrainingPlanSchema,
  TrainingSessionSchema,
  UpdatePlayerInputSchema,
} from '../../src/types/ipc';
import { GplRepositories } from '../database/repositories';
import { DataManagementService } from '../services/dataManagementService';

const StringIdSchema = z.string().min(1).max(128);

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const frameUrl = event.senderFrame?.url ?? '';
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl && frameUrl.startsWith(devUrl)) {
    return true;
  }
  return frameUrl.startsWith('file://');
}

export function registerIpcHandlers(params: {
  repos: GplRepositories;
  dataService: DataManagementService;
  runtimeInfo: AppRuntimeInfo;
  getMainWindow: () => BrowserWindow | null;
}): void {
  const { repos, dataService, runtimeInfo, getMainWindow } = params;

  const handleSecure = <T>(
    channel: string,
    handler: (event: IpcMainInvokeEvent, ...args: unknown[]) => T
  ) => {
    ipcMain.handle(channel, (event, ...args) => {
      if (!isTrustedSender(event)) {
        throw new Error(`Blocked IPC call on "${channel}" from untrusted origin.`);
      }
      return handler(event, ...args);
    });
  };

  handleSecure(IPC_CHANNELS.APP_GET_INFO, () => runtimeInfo);

  handleSecure(IPC_CHANNELS.APP_GET_SETTINGS, () => repos.getAppSettings());

  handleSecure(IPC_CHANNELS.APP_UPDATE_SETTINGS, (_event, raw) => {
    const parsed = AppSettingsSchema.parse(raw);
    return repos.updateAppSettings(parsed);
  });

  handleSecure(IPC_CHANNELS.PLAYER_LIST, () => repos.listPlayers());

  handleSecure(IPC_CHANNELS.PLAYER_GET, (_event, rawId) => {
    const id = StringIdSchema.parse(rawId);
    return repos.getPlayer(id);
  });

  handleSecure(IPC_CHANNELS.PLAYER_CREATE, (_event, rawInput) => {
    const input = CreatePlayerInputSchema.parse(rawInput);
    const created = repos.createPlayer(input);
    const settings = repos.getAppSettings();
    if (!settings.activePlayerId) {
      repos.updateAppSettings({ ...settings, activePlayerId: created.id });
    }
    return created;
  });

  handleSecure(IPC_CHANNELS.PLAYER_UPDATE, (_event, rawInput) => {
    const input = UpdatePlayerInputSchema.parse(rawInput);
    return repos.updatePlayer(input);
  });

  handleSecure(IPC_CHANNELS.PLAYER_DELETE, (_event, rawId) => {
    const id = StringIdSchema.parse(rawId);
    return { deleted: repos.deletePlayer(id) };
  });

  handleSecure(IPC_CHANNELS.DEVICE_LIST_BY_PLAYER, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listDeviceProfiles(playerId);
  });

  handleSecure(IPC_CHANNELS.DEVICE_SAVE, (_event, rawProfile) => {
    const profile = DeviceProfileSchema.parse(rawProfile);
    return repos.saveDeviceProfile(profile);
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_CREATE_SESSION, (_event, rawSession) => {
    const session = AssessmentSessionSchema.parse(rawSession);
    return repos.createAssessmentSession(session);
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_APPEND_EVENTS, (_event, rawPayload) => {
    const payload = AppendEventsPayloadSchema.parse(rawPayload);
    return { saved: repos.appendAssessmentEvents(payload.sessionId, payload.events) };
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_COMPLETE_SESSION, (_event, rawPayload) => {
    const payload = CompleteSessionPayloadSchema.parse(rawPayload);
    return repos.completeAssessmentSession(
      payload.sessionId,
      payload.completedAt,
      payload.metrics
    );
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_INTERRUPT_SESSION, (_event, rawPayload) => {
    const payload = InterruptSessionPayloadSchema.parse(rawPayload);
    return repos.interruptAssessmentSession(
      payload.sessionId,
      payload.interruptedAt,
      payload.reason,
      payload.metrics
    );
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_LIST_SESSIONS, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listAssessmentSessions(playerId);
  });

  handleSecure(IPC_CHANNELS.ASSESSMENT_GET_EVENTS, (_event, rawSessionId) => {
    const sessionId = StringIdSchema.parse(rawSessionId);
    return repos.getAssessmentEvents(sessionId);
  });

  handleSecure(IPC_CHANNELS.DIAGNOSTIC_SAVE_REPORT, (_event, rawReport) => {
    const report = DiagnosticReportSchema.parse(rawReport);
    return repos.saveDiagnosticReport(report);
  });

  handleSecure(IPC_CHANNELS.DIAGNOSTIC_LIST_REPORTS, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listDiagnosticReports(playerId);
  });

  handleSecure(IPC_CHANNELS.TRAINING_SAVE_PLAN, (_event, rawPlan) => {
    const plan = TrainingPlanSchema.parse(rawPlan);
    return repos.saveTrainingPlan(plan);
  });

  handleSecure(IPC_CHANNELS.TRAINING_GET_ACTIVE_PLAN, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.getActiveTrainingPlan(playerId);
  });

  handleSecure(IPC_CHANNELS.TRAINING_LIST_PLANS, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listTrainingPlans(playerId);
  });

  handleSecure(IPC_CHANNELS.TRAINING_SAVE_SESSION, (_event, rawSession) => {
    const session = TrainingSessionSchema.parse(rawSession);
    return repos.saveTrainingSession(session);
  });

  handleSecure(IPC_CHANNELS.TRAINING_LIST_SESSIONS, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listTrainingSessions(playerId);
  });

  handleSecure(IPC_CHANNELS.PROGRESS_SAVE_SNAPSHOT, (_event, rawSnap) => {
    const snap = ProgressSnapshotSchema.parse(rawSnap);
    return repos.saveProgressSnapshot(snap);
  });

  handleSecure(IPC_CHANNELS.PROGRESS_LIST_SNAPSHOTS, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return repos.listProgressSnapshots(playerId);
  });

  handleSecure(IPC_CHANNELS.DATA_EXPORT_PLAYER, (_event, rawPlayerId) => {
    const playerId = StringIdSchema.parse(rawPlayerId);
    return dataService.exportPlayerBundle(playerId);
  });

  handleSecure(IPC_CHANNELS.DATA_IMPORT_PLAYER, (_event, rawBundle) => {
    const bundle = PlayerExportBundleSchema.parse(rawBundle);
    return dataService.importPlayerBundle(bundle);
  });

  handleSecure(IPC_CHANNELS.DATA_CREATE_BACKUP, (_event, rawLabel) => {
    const label = rawLabel === undefined ? undefined : z.string().max(40).parse(rawLabel);
    return dataService.createBackup(label);
  });

  handleSecure(IPC_CHANNELS.DATA_LIST_BACKUPS, () => dataService.listBackups());

  handleSecure(IPC_CHANNELS.DATA_RESTORE_BACKUP, async (_event, rawFilename) => {
    const filename = StringIdSchema.parse(rawFilename);
    return dataService.restoreBackup(filename);
  });

  handleSecure(IPC_CHANNELS.DATA_SAVE_FILE, async (_event, rawPayload) => {
    const payload = SaveFilePayloadSchema.parse(rawPayload);
    const targetWin = getMainWindow() ?? BrowserWindow.getFocusedWindow();
    const safeDefaultName = path.basename(payload.defaultFilename);
    const dialogOpts = {
      defaultPath: safeDefaultName,
      filters: payload.filters,
    };
    const result = targetWin
      ? await dialog.showSaveDialog(targetWin, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts);
    if (result.canceled || !result.filePath) {
      return { saved: false };
    }
    const buffer = Buffer.from(payload.contentBase64, 'base64');
    fs.writeFileSync(result.filePath, buffer);
    return { saved: true, filePath: result.filePath };
  });

  // Prevent unhandled promise warning on app reference
  void app;
}
