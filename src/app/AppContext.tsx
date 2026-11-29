import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AppSettings,
  AssessmentConfiguration,
  AssessmentEvent,
  AssessmentSession,
  CalculatedMetric,
  CreatePlayerInput,
  DeviceProfile,
  DiagnosticReport,
  PlayerExportBundle,
  PlayerProfile,
  ProgressSnapshot,
  TrainingPlan,
  TrainingSession,
  UpdatePlayerInput,
} from '../types/models';
import { AppRuntimeInfo, BackupEntry } from '../types/ipc';
import { getGplApi } from '../services/gplClient';
import { buildProgressSnapshot } from '../core/analytics-engine/scoringEngine';
import { generateDiagnosticReport } from '../core/diagnostic-engine/diagnosticEngine';
import {
  evaluateAdaptiveDifficulty,
  generatePersonalizedTrainingPlan,
} from '../core/training-engine/trainingEngine';

export type NavSection =
  | 'overview'
  | 'assessment'
  | 'range3d'
  | 'training'
  | 'performance'
  | 'reports'
  | 'profile'
  | 'help'
  | 'download'
  | 'settings';

export interface GauntletStageResult {
  exerciseId: string;
  name: string;
  score: number | null;
  acc: number | null;
  medRt: number | null;
}

export interface ActiveRunnerRequest {
  mode: 'assessment' | 'training';
  exerciseId: string;
  config: AssessmentConfiguration;
  trainingPlanId?: string | null;
  isReassessment?: boolean;
  gauntletQueue?: string[];
  gauntletIndex?: number;
  gauntletStageResults?: GauntletStageResult[];
  isWarmup?: boolean;
}

interface AppContextValue {
  loading: boolean;
  error: string | null;
  runtimeInfo: AppRuntimeInfo | null;
  appSettings: AppSettings | null;
  players: PlayerProfile[];
  activePlayer: PlayerProfile | null;
  deviceProfiles: DeviceProfile[];
  latestDevice: DeviceProfile | null;
  assessmentSessions: AssessmentSession[];
  diagnosticReports: DiagnosticReport[];
  latestDiagnostic: DiagnosticReport | null;
  trainingPlans: TrainingPlan[];
  activeTrainingPlan: TrainingPlan | null;
  trainingSessions: TrainingSession[];
  progressSnapshots: ProgressSnapshot[];
  backups: BackupEntry[];
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  activeRunner: ActiveRunnerRequest | null;
  startRunner: (req: ActiveRunnerRequest) => void;
  closeRunner: () => void;
  showOnboarding: boolean;
  setShowOnboarding: (show: boolean) => void;

  refreshAll: () => Promise<void>;
  selectPlayer: (playerId: string) => Promise<void>;
  createPlayer: (input: CreatePlayerInput) => Promise<PlayerProfile>;
  updatePlayer: (input: UpdatePlayerInput) => Promise<PlayerProfile>;
  deletePlayer: (playerId: string) => Promise<void>;
  saveDeviceProfile: (profile: DeviceProfile) => Promise<DeviceProfile>;
  updateAppSettings: (settings: AppSettings) => Promise<void>;

  beginAssessmentSession: (session: AssessmentSession) => Promise<AssessmentSession>;
  flushAssessmentEvents: (sessionId: string, events: AssessmentEvent[]) => Promise<void>;
  finalizeAssessmentSession: (
    sessionId: string,
    metrics: CalculatedMetric[]
  ) => Promise<{
    session: AssessmentSession;
    report: DiagnosticReport;
    plan: TrainingPlan;
    snapshot: ProgressSnapshot;
  }>;
  interruptAssessmentSession: (
    sessionId: string,
    reason: string,
    metrics?: CalculatedMetric[]
  ) => Promise<AssessmentSession>;
  finalizeTrainingSession: (params: {
    exerciseId: string;
    domain: AssessmentSession['domain'];
    trainingPlanId: string | null;
    difficultyLevel: number;
    startedAt: string;
    status: 'completed' | 'interrupted';
    metrics: CalculatedMetric[];
  }) => Promise<TrainingSession>;
  regenerateDiagnosticAndPlan: () => Promise<void>;

  exportPlayerBundle: (playerId: string) => Promise<PlayerExportBundle>;
  importPlayerBundle: (bundle: PlayerExportBundle) => Promise<void>;
  createBackup: (label?: string) => Promise<BackupEntry>;
  restoreBackup: (filename: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runtimeInfo, setRuntimeInfo] = useState<AppRuntimeInfo | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [activePlayer, setActivePlayer] = useState<PlayerProfile | null>(null);
  const [deviceProfiles, setDeviceProfiles] = useState<DeviceProfile[]>([]);
  const [assessmentSessions, setAssessmentSessions] = useState<AssessmentSession[]>([]);
  const [diagnosticReports, setDiagnosticReports] = useState<DiagnosticReport[]>([]);
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [activeTrainingPlan, setActiveTrainingPlan] = useState<TrainingPlan | null>(null);
  const [trainingSessions, setTrainingSessions] = useState<TrainingSession[]>([]);
  const [progressSnapshots, setProgressSnapshots] = useState<ProgressSnapshot[]>([]);
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [activeRunner, setActiveRunner] = useState<ActiveRunnerRequest | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const loadPlayerData = useCallback(async (playerId: string) => {
    const api = getGplApi();
    const [devices, sessions, reports, plans, activePlan, tSessions, snapshots] =
      await Promise.all([
        api.listDeviceProfiles(playerId),
        api.listAssessmentSessions(playerId),
        api.listDiagnosticReports(playerId),
        api.listTrainingPlans(playerId),
        api.getActiveTrainingPlan(playerId),
        api.listTrainingSessions(playerId),
        api.listProgressSnapshots(playerId),
      ]);
    setDeviceProfiles(devices);
    setAssessmentSessions(sessions);
    setDiagnosticReports(reports);
    setTrainingPlans(plans);
    setActiveTrainingPlan(activePlan);
    setTrainingSessions(tSessions);
    setProgressSnapshots(snapshots);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const api = getGplApi();
      const [info, settings, playerList, backupList] = await Promise.all([
        api.getAppInfo(),
        api.getAppSettings(),
        api.listPlayers(),
        api.listBackups(),
      ]);
      setRuntimeInfo(info);
      setAppSettings(settings);
      setPlayers(playerList);
      setBackups(backupList);

      if (playerList.length === 0) {
        setActivePlayer(null);
        setDeviceProfiles([]);
        setAssessmentSessions([]);
        setDiagnosticReports([]);
        setTrainingPlans([]);
        setActiveTrainingPlan(null);
        setTrainingSessions([]);
        setProgressSnapshots([]);
        setShowOnboarding(true);
      } else {
        const chosen =
          playerList.find((p) => p.id === settings.activePlayerId) ?? playerList[0];
        setActivePlayer(chosen);
        await loadPlayerData(chosen.id);
        setShowOnboarding(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [loadPlayerData]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const selectPlayer = useCallback(
    async (playerId: string) => {
      const api = getGplApi();
      const target = players.find((p) => p.id === playerId);
      if (!target) return;
      if (appSettings) {
        const updated = await api.updateAppSettings({ ...appSettings, activePlayerId: playerId });
        setAppSettings(updated);
      }
      setActivePlayer(target);
      await loadPlayerData(playerId);
    },
    [appSettings, loadPlayerData, players]
  );

  const createPlayer = useCallback(
    async (input: CreatePlayerInput) => {
      const api = getGplApi();
      const created = await api.createPlayer(input);
      const nextPlayers = await api.listPlayers();
      setPlayers(nextPlayers);
      const currentSettings = appSettings ?? (await api.getAppSettings());
      const updatedSettings = await api.updateAppSettings({
        ...currentSettings,
        activePlayerId: created.id,
      });
      setAppSettings(updatedSettings);
      setActivePlayer(created);
      await loadPlayerData(created.id);
      return created;
    },
    [appSettings, loadPlayerData]
  );

  const updatePlayer = useCallback(
    async (input: UpdatePlayerInput) => {
      const api = getGplApi();
      const updated = await api.updatePlayer(input);
      const nextPlayers = await api.listPlayers();
      setPlayers(nextPlayers);
      if (activePlayer?.id === updated.id) {
        setActivePlayer(updated);
      }
      return updated;
    },
    [activePlayer]
  );

  const deletePlayer = useCallback(
    async (playerId: string) => {
      const api = getGplApi();
      await api.deletePlayer(playerId);
      await refreshAll();
    },
    [refreshAll]
  );

  const saveDeviceProfile = useCallback(
    async (profile: DeviceProfile) => {
      const api = getGplApi();
      const saved = await api.saveDeviceProfile(profile);
      const devices = await api.listDeviceProfiles(profile.playerId);
      setDeviceProfiles(devices);
      return saved;
    },
    []
  );

  const updateAppSettings = useCallback(async (settings: AppSettings) => {
    const api = getGplApi();
    const updated = await api.updateAppSettings(settings);
    setAppSettings(updated);
  }, []);

  const beginAssessmentSession = useCallback(async (session: AssessmentSession) => {
    const api = getGplApi();
    const created = await api.createAssessmentSession(session);
    setAssessmentSessions((prev) => [created, ...prev]);
    return created;
  }, []);

  const flushAssessmentEvents = useCallback(
    async (sessionId: string, events: AssessmentEvent[]) => {
      if (events.length === 0) return;
      const api = getGplApi();
      await api.appendAssessmentEvents(sessionId, events);
    },
    []
  );

  const finalizeAssessmentSession = useCallback(
    async (sessionId: string, metrics: CalculatedMetric[]) => {
      if (!activePlayer) throw new Error('No active player');
      const api = getGplApi();
      const completedAt = new Date().toISOString();
      const updatedSession = await api.completeAssessmentSession(sessionId, completedAt, metrics);
      const allSessions = await api.listAssessmentSessions(activePlayer.id);
      const latestDev = deviceProfiles[0] ?? null;

      const snapshot = buildProgressSnapshot(
        activePlayer.id,
        allSessions,
        crypto.randomUUID()
      );
      await api.saveProgressSnapshot(snapshot);

      const report = generateDiagnosticReport({
        reportId: crypto.randomUUID(),
        playerId: activePlayer.id,
        sessions: allSessions,
        latestDevice: latestDev,
        triggerSessionId: updatedSession.id,
      });
      await api.saveDiagnosticReport(report);

      const plan = generatePersonalizedTrainingPlan({
        planId: crypto.randomUUID(),
        player: activePlayer,
        sessions: allSessions,
        diagnosticReport: report,
        existingTrainingSessions: trainingSessions,
      });
      await api.saveTrainingPlan(plan);

      await loadPlayerData(activePlayer.id);
      return { session: updatedSession, report, plan, snapshot };
    },
    [activePlayer, deviceProfiles, loadPlayerData, trainingSessions]
  );

  const interruptAssessmentSession = useCallback(
    async (sessionId: string, reason: string, metrics: CalculatedMetric[] = []) => {
      const api = getGplApi();
      const interrupted = await api.interruptAssessmentSession(
        sessionId,
        new Date().toISOString(),
        reason,
        metrics
      );
      if (activePlayer) {
        const allSessions = await api.listAssessmentSessions(activePlayer.id);
        setAssessmentSessions(allSessions);
      }
      return interrupted;
    },
    [activePlayer]
  );

  const finalizeTrainingSession = useCallback(
    async (params: {
      exerciseId: string;
      domain: AssessmentSession['domain'];
      trainingPlanId: string | null;
      difficultyLevel: number;
      startedAt: string;
      status: 'completed' | 'interrupted';
      metrics: CalculatedMetric[];
    }) => {
      if (!activePlayer) throw new Error('No active player');
      const api = getGplApi();

      const tentativeSession: TrainingSession = {
        id: crypto.randomUUID(),
        playerId: activePlayer.id,
        trainingPlanId: params.trainingPlanId,
        exerciseId: params.exerciseId,
        domain: params.domain,
        startedAt: params.startedAt,
        completedAt: new Date().toISOString(),
        difficultyLevel: params.difficultyLevel,
        status: params.status,
        metrics: params.metrics,
        adjustment: null,
      };

      let adjustment = null;
      if (params.status === 'completed') {
        const combined = [...trainingSessions, tentativeSession];
        adjustment = evaluateAdaptiveDifficulty({
          exerciseId: params.exerciseId,
          currentDifficulty: params.difficultyLevel,
          recentSessionsForExercise: combined,
        });
        tentativeSession.adjustment = adjustment;
      }

      const saved = await api.saveTrainingSession(tentativeSession);

      // Update active plan's targetDifficulty if adjusted
      if (activeTrainingPlan && adjustment && adjustment.newDifficulty !== adjustment.previousDifficulty) {
        const updatedPlan: TrainingPlan = {
          ...activeTrainingPlan,
          exercises: activeTrainingPlan.exercises.map((item) =>
            item.exerciseId === params.exerciseId
              ? { ...item, targetDifficulty: adjustment.newDifficulty }
              : item
          ),
        };
        await api.saveTrainingPlan(updatedPlan);
      }

      await loadPlayerData(activePlayer.id);
      return saved;
    },
    [activePlayer, activeTrainingPlan, loadPlayerData, trainingSessions]
  );

  const regenerateDiagnosticAndPlan = useCallback(async () => {
    if (!activePlayer) return;
    const api = getGplApi();
    const allSessions = await api.listAssessmentSessions(activePlayer.id);
    const latestDev = deviceProfiles[0] ?? null;

    const snapshot = buildProgressSnapshot(activePlayer.id, allSessions, crypto.randomUUID());
    await api.saveProgressSnapshot(snapshot);

    const report = generateDiagnosticReport({
      reportId: crypto.randomUUID(),
      playerId: activePlayer.id,
      sessions: allSessions,
      latestDevice: latestDev,
    });
    await api.saveDiagnosticReport(report);

    const plan = generatePersonalizedTrainingPlan({
      planId: crypto.randomUUID(),
      player: activePlayer,
      sessions: allSessions,
      diagnosticReport: report,
      existingTrainingSessions: trainingSessions,
    });
    await api.saveTrainingPlan(plan);
    await loadPlayerData(activePlayer.id);
  }, [activePlayer, deviceProfiles, loadPlayerData, trainingSessions]);

  const exportPlayerBundle = useCallback(async (playerId: string) => {
    return getGplApi().exportPlayerBundle(playerId);
  }, []);

  const importPlayerBundle = useCallback(
    async (bundle: PlayerExportBundle) => {
      const api = getGplApi();
      const result = await api.importPlayerBundle(bundle);
      const settings = appSettings ?? (await api.getAppSettings());
      await api.updateAppSettings({ ...settings, activePlayerId: result.player.id });
      await refreshAll();
    },
    [appSettings, refreshAll]
  );

  const createBackup = useCallback(async (label?: string) => {
    const api = getGplApi();
    const entry = await api.createBackup(label);
    setBackups(await api.listBackups());
    return entry;
  }, []);

  const restoreBackup = useCallback(
    async (filename: string) => {
      const api = getGplApi();
      await api.restoreBackup(filename);
      await refreshAll();
    },
    [refreshAll]
  );

  return (
    <AppContext.Provider
      value={{
        loading,
        error,
        runtimeInfo,
        appSettings,
        players,
        activePlayer,
        deviceProfiles,
        latestDevice: deviceProfiles[0] ?? null,
        assessmentSessions,
        diagnosticReports,
        latestDiagnostic: diagnosticReports[0] ?? null,
        trainingPlans,
        activeTrainingPlan,
        trainingSessions,
        progressSnapshots,
        backups,
        activeNav,
        setActiveNav,
        activeRunner,
        startRunner: (req) => setActiveRunner(req),
        closeRunner: () => setActiveRunner(null),
        showOnboarding,
        setShowOnboarding,
        refreshAll,
        selectPlayer,
        createPlayer,
        updatePlayer,
        deletePlayer,
        saveDeviceProfile,
        updateAppSettings,
        beginAssessmentSession,
        flushAssessmentEvents,
        finalizeAssessmentSession,
        interruptAssessmentSession,
        finalizeTrainingSession,
        regenerateDiagnosticAndPlan,
        exportPlayerBundle,
        importPlayerBundle,
        createBackup,
        restoreBackup,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
