import { GplElectronApi } from '../types/ipc';
import {
  AppSettings,
  AssessmentEvent,
  AssessmentSession,
  CalculatedMetric,
  DeviceProfile,
  DiagnosticReport,
  PlayerExportBundle,
  PlayerProfile,
  PlayerSettingsSchema,
  ProgressSnapshot,
  TrainingPlan,
  TrainingSession,
} from '../types/models';

const STORAGE_KEY = 'gpl_web_demo_state_v1';

interface WebDemoState {
  settings: AppSettings;
  players: PlayerProfile[];
  devices: DeviceProfile[];
  sessions: AssessmentSession[];
  events: Record<string, AssessmentEvent[]>;
  reports: DiagnosticReport[];
  plans: TrainingPlan[];
  trainingSessions: TrainingSession[];
  snapshots: ProgressSnapshot[];
}

function createInitialDemoState(): WebDemoState {
  const now = new Date().toISOString();
  const demoPlayer: PlayerProfile = {
    id: 'demo-player-1',
    name: 'Demo_Gamer',
    createdAt: now,
    updatedAt: now,
    preferredGenre: 'fps',
    preferredGame: 'Valorant / CS2',
    experienceLevel: 'competitive',
    playFrequency: '5_to_15h',
    settings: {
      preferredAssessmentMode: 'windowed',
      audioEnabled: true,
      showDetailedStats: true,
      targetColorTheme: 'cyan',
      reduceMotionEffects: false,
      crosshairStyle: 'cross_dot',
      crosshairColor: '#35C98B',
      crosshairSize: 14,
    },
  };

  return {
    settings: {
      activePlayerId: demoPlayer.id,
      autoBackupBeforeRestore: true,
      eventFlushBatchSize: 50,
      defaultAssessmentMode: 'windowed',
    },
    players: [demoPlayer],
    devices: [],
    sessions: [],
    events: {},
    reports: [],
    plans: [],
    trainingSessions: [],
    snapshots: [],
  };
}

function loadState(): WebDemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const init = createInitialDemoState();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    return JSON.parse(raw) as WebDemoState;
  } catch {
    return createInitialDemoState();
  }
}

function saveState(state: WebDemoState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in browser demo
  }
}

export function createWebDemoApi(): GplElectronApi {
  return {
    async getAppInfo() {
      return {
        appVersion: '1.0.0-web-demo',
        userDataPath: 'Browser localStorage (Web Demo)',
        databasePath: 'In-Browser Demo Storage (Install Windows Desktop App for SQLite)',
        backupsPath: 'Desktop Only',
        isPortable: false,
        platform: 'web-demo',
        electronVersion: 'browser',
      };
    },
    async getAppSettings() {
      return loadState().settings;
    },
    async updateAppSettings(settings) {
      const st = loadState();
      st.settings = settings;
      saveState(st);
      return settings;
    },
    async listPlayers() {
      return loadState().players;
    },
    async getPlayer(playerId) {
      return loadState().players.find((p) => p.id === playerId) ?? null;
    },
    async createPlayer(input) {
      const st = loadState();
      const now = new Date().toISOString();
      const player: PlayerProfile = {
        id: crypto.randomUUID(),
        name: input.name,
        createdAt: now,
        updatedAt: now,
        preferredGenre: input.preferredGenre ?? 'fps',
        preferredGame: input.preferredGame ?? '',
        experienceLevel: input.experienceLevel ?? 'competitive',
        playFrequency: input.playFrequency ?? '5_to_15h',
        settings: PlayerSettingsSchema.parse(
          input.settings ?? st.players[0]?.settings ?? createInitialDemoState().players[0].settings
        ),
      };
      st.players.push(player);
      st.settings.activePlayerId = player.id;
      saveState(st);
      return player;
    },
    async updatePlayer(input) {
      const st = loadState();
      const idx = st.players.findIndex((p) => p.id === input.id);
      if (idx === -1) throw new Error('Player not found');
      st.players[idx] = {
        ...st.players[idx],
        ...input,
        settings: PlayerSettingsSchema.parse(input.settings ?? st.players[idx].settings),
        updatedAt: new Date().toISOString(),
      };
      saveState(st);
      return st.players[idx];
    },
    async deletePlayer(playerId) {
      const st = loadState();
      st.players = st.players.filter((p) => p.id !== playerId);
      saveState(st);
      return { deleted: true };
    },
    async listDeviceProfiles(playerId) {
      return loadState().devices.filter((d) => d.playerId === playerId);
    },
    async saveDeviceProfile(profile) {
      const st = loadState();
      st.devices = [profile, ...st.devices.filter((d) => d.id !== profile.id)];
      saveState(st);
      return profile;
    },
    async createAssessmentSession(session) {
      const st = loadState();
      st.sessions = [session, ...st.sessions];
      saveState(st);
      return session;
    },
    async appendAssessmentEvents(sessionId, events) {
      const st = loadState();
      const existing = st.events[sessionId] ?? [];
      // Keep sufficient samples for full cursor displacement & replay maps while bounding demo storage
      st.events[sessionId] = [...existing, ...events].slice(-800);
      saveState(st);
      return { saved: events.length };
    },
    async completeAssessmentSession(sessionId, completedAt, metrics: CalculatedMetric[]) {
      const st = loadState();
      const idx = st.sessions.findIndex((s) => s.id === sessionId);
      if (idx === -1) throw new Error('Session not found');
      st.sessions[idx] = {
        ...st.sessions[idx],
        status: 'completed',
        completedAt,
        metrics,
      };
      saveState(st);
      return st.sessions[idx];
    },
    async interruptAssessmentSession(sessionId, interruptedAt, reason, metrics = []) {
      const st = loadState();
      const idx = st.sessions.findIndex((s) => s.id === sessionId);
      if (idx === -1) throw new Error('Session not found');
      st.sessions[idx] = {
        ...st.sessions[idx],
        status: 'interrupted',
        completedAt: interruptedAt,
        interruptionReason: reason,
        metrics,
      };
      saveState(st);
      return st.sessions[idx];
    },
    async listAssessmentSessions(playerId) {
      return loadState().sessions.filter((s) => s.playerId === playerId);
    },
    async getAssessmentEvents(sessionId) {
      return loadState().events[sessionId] ?? [];
    },
    async saveDiagnosticReport(report) {
      const st = loadState();
      st.reports = [report, ...st.reports.filter((r) => r.id !== report.id)];
      saveState(st);
      return report;
    },
    async listDiagnosticReports(playerId) {
      return loadState().reports.filter((r) => r.playerId === playerId);
    },
    async saveTrainingPlan(plan) {
      const st = loadState();
      st.plans = st.plans.map((p) =>
        p.playerId === plan.playerId && p.status === 'active'
          ? { ...p, status: 'superseded' as const }
          : p
      );
      st.plans = [plan, ...st.plans];
      saveState(st);
      return plan;
    },
    async getActiveTrainingPlan(playerId) {
      return loadState().plans.find((p) => p.playerId === playerId && p.status === 'active') ?? null;
    },
    async listTrainingPlans(playerId) {
      return loadState().plans.filter((p) => p.playerId === playerId);
    },
    async saveTrainingSession(session) {
      const st = loadState();
      st.trainingSessions = [session, ...st.trainingSessions];
      saveState(st);
      return session;
    },
    async listTrainingSessions(playerId) {
      return loadState().trainingSessions.filter((t) => t.playerId === playerId);
    },
    async saveProgressSnapshot(snapshot) {
      const st = loadState();
      st.snapshots.push(snapshot);
      saveState(st);
      return snapshot;
    },
    async listProgressSnapshots(playerId) {
      return loadState().snapshots.filter((s) => s.playerId === playerId);
    },
    async exportPlayerBundle(): Promise<PlayerExportBundle> {
      throw new Error('Full JSON Bundle export is available in the Windows Desktop App.');
    },
    async importPlayerBundle() {
      throw new Error('JSON Bundle import is available in the Windows Desktop App.');
    },
    async createBackup() {
      throw new Error('Local SQLite Backups are available in the Windows Desktop App.');
    },
    async listBackups() {
      return [];
    },
    async restoreBackup() {
      throw new Error('Local SQLite Restore is available in the Windows Desktop App.');
    },
    async saveFileWithDialog() {
      throw new Error('Native file export is available in the Windows Desktop App.');
    },
  };
}
