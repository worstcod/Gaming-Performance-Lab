import { contextBridge, ipcRenderer } from 'electron';
import { GplElectronApi, IPC_CHANNELS } from '../../src/types/ipc';

const gplApi: GplElectronApi = {
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
  getAppSettings: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_SETTINGS),
  updateAppSettings: (settings) => ipcRenderer.invoke(IPC_CHANNELS.APP_UPDATE_SETTINGS, settings),

  listPlayers: () => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_LIST),
  getPlayer: (playerId) => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_GET, playerId),
  createPlayer: (input) => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_CREATE, input),
  updatePlayer: (input) => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_UPDATE, input),
  deletePlayer: (playerId) => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_DELETE, playerId),

  listDeviceProfiles: (playerId) => ipcRenderer.invoke(IPC_CHANNELS.DEVICE_LIST_BY_PLAYER, playerId),
  saveDeviceProfile: (profile) => ipcRenderer.invoke(IPC_CHANNELS.DEVICE_SAVE, profile),

  createAssessmentSession: (session) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_CREATE_SESSION, session),
  appendAssessmentEvents: (sessionId, events) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_APPEND_EVENTS, { sessionId, events }),
  completeAssessmentSession: (sessionId, completedAt, metrics) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_COMPLETE_SESSION, {
      sessionId,
      completedAt,
      metrics,
    }),
  interruptAssessmentSession: (sessionId, interruptedAt, reason, metrics = []) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_INTERRUPT_SESSION, {
      sessionId,
      interruptedAt,
      reason,
      metrics,
    }),
  listAssessmentSessions: (playerId) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_LIST_SESSIONS, playerId),
  getAssessmentEvents: (sessionId) =>
    ipcRenderer.invoke(IPC_CHANNELS.ASSESSMENT_GET_EVENTS, sessionId),

  saveDiagnosticReport: (report) => ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTIC_SAVE_REPORT, report),
  listDiagnosticReports: (playerId) =>
    ipcRenderer.invoke(IPC_CHANNELS.DIAGNOSTIC_LIST_REPORTS, playerId),

  saveTrainingPlan: (plan) => ipcRenderer.invoke(IPC_CHANNELS.TRAINING_SAVE_PLAN, plan),
  getActiveTrainingPlan: (playerId) =>
    ipcRenderer.invoke(IPC_CHANNELS.TRAINING_GET_ACTIVE_PLAN, playerId),
  listTrainingPlans: (playerId) => ipcRenderer.invoke(IPC_CHANNELS.TRAINING_LIST_PLANS, playerId),
  saveTrainingSession: (session) => ipcRenderer.invoke(IPC_CHANNELS.TRAINING_SAVE_SESSION, session),
  listTrainingSessions: (playerId) =>
    ipcRenderer.invoke(IPC_CHANNELS.TRAINING_LIST_SESSIONS, playerId),

  saveProgressSnapshot: (snapshot) =>
    ipcRenderer.invoke(IPC_CHANNELS.PROGRESS_SAVE_SNAPSHOT, snapshot),
  listProgressSnapshots: (playerId) =>
    ipcRenderer.invoke(IPC_CHANNELS.PROGRESS_LIST_SNAPSHOTS, playerId),

  exportPlayerBundle: (playerId) => ipcRenderer.invoke(IPC_CHANNELS.DATA_EXPORT_PLAYER, playerId),
  importPlayerBundle: (bundle) => ipcRenderer.invoke(IPC_CHANNELS.DATA_IMPORT_PLAYER, bundle),
  createBackup: (label) => ipcRenderer.invoke(IPC_CHANNELS.DATA_CREATE_BACKUP, label),
  listBackups: () => ipcRenderer.invoke(IPC_CHANNELS.DATA_LIST_BACKUPS),
  restoreBackup: (filename) => ipcRenderer.invoke(IPC_CHANNELS.DATA_RESTORE_BACKUP, filename),
  saveFileWithDialog: (payload) => ipcRenderer.invoke(IPC_CHANNELS.DATA_SAVE_FILE, payload),
};

contextBridge.exposeInMainWorld('gplApi', gplApi);
