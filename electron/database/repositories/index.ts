import crypto from 'node:crypto';
import {
  AppSettings,
  AppSettingsSchema,
  AssessmentConfigurationSchema,
  AssessmentDomain,
  AssessmentEvent,
  AssessmentSession,
  CalculatedMetric,
  CalibrationCheckResultSchema,
  CreatePlayerInput,
  DeviceProfile,
  DiagnosticFindingSchema,
  DiagnosticReport,
  DifficultyAdjustmentRecordSchema,
  DisplayConfigurationSchema,
  DomainScoreSummarySchema,
  KeyboardConfigurationSchema,
  MouseConfigurationSchema,
  PlayerProfile,
  PlayerSettingsSchema,
  ProgressSnapshot,
  TrainingExercisePlanItemSchema,
  TrainingPlan,
  TrainingSession,
  UpdatePlayerInput,
} from '../../../src/types/models';
import { SqliteConnection } from '../sqlite';

function newId(): string {
  return crypto.randomUUID();
}

export class GplRepositories {
  constructor(private readonly db: SqliteConnection) {}

  // ==================== APP SETTINGS ====================

  public getAppSettings(): AppSettings {
    const row = this.db.get<{ settings_json: string }>(
      'SELECT settings_json FROM app_settings WHERE id = 1'
    );
    if (!row) {
      const defaults = AppSettingsSchema.parse({});
      this.updateAppSettings(defaults);
      return defaults;
    }
    return AppSettingsSchema.parse(JSON.parse(row.settings_json));
  }

  public updateAppSettings(settings: AppSettings): AppSettings {
    const parsed = AppSettingsSchema.parse(settings);
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO app_settings (id, settings_json, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at`,
      [JSON.stringify(parsed), now]
    );
    this.db.flush();
    return parsed;
  }

  // ==================== PLAYERS ====================

  public listPlayers(): PlayerProfile[] {
    const rows = this.db.all<{
      id: string;
      name: string;
      created_at: string;
      updated_at: string;
      preferred_genre: string;
      preferred_game: string;
      experience_level: string;
      play_frequency: string;
      settings_json: string;
    }>('SELECT * FROM players ORDER BY updated_at DESC, name ASC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      preferredGenre: r.preferred_genre as PlayerProfile['preferredGenre'],
      preferredGame: r.preferred_game,
      experienceLevel: r.experience_level as PlayerProfile['experienceLevel'],
      playFrequency: r.play_frequency as PlayerProfile['playFrequency'],
      settings: PlayerSettingsSchema.parse(JSON.parse(r.settings_json)),
    }));
  }

  public getPlayer(playerId: string): PlayerProfile | null {
    const r = this.db.get<{
      id: string;
      name: string;
      created_at: string;
      updated_at: string;
      preferred_genre: string;
      preferred_game: string;
      experience_level: string;
      play_frequency: string;
      settings_json: string;
    }>('SELECT * FROM players WHERE id = ?', [playerId]);
    if (!r) return null;
    return {
      id: r.id,
      name: r.name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      preferredGenre: r.preferred_genre as PlayerProfile['preferredGenre'],
      preferredGame: r.preferred_game,
      experienceLevel: r.experience_level as PlayerProfile['experienceLevel'],
      playFrequency: r.play_frequency as PlayerProfile['playFrequency'],
      settings: PlayerSettingsSchema.parse(JSON.parse(r.settings_json)),
    };
  }

  public createPlayer(input: CreatePlayerInput): PlayerProfile {
    const now = new Date().toISOString();
    const id = newId();
    const settings = PlayerSettingsSchema.parse(input.settings ?? {});
    const profile: PlayerProfile = {
      id,
      name: input.name.trim(),
      createdAt: now,
      updatedAt: now,
      preferredGenre: input.preferredGenre ?? 'fps',
      preferredGame: input.preferredGame ?? '',
      experienceLevel: input.experienceLevel ?? 'competitive',
      playFrequency: input.playFrequency ?? '5_to_15h',
      settings,
    };

    this.db.run(
      `INSERT INTO players (id, name, created_at, updated_at, preferred_genre, preferred_game, experience_level, play_frequency, settings_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        profile.id,
        profile.name,
        profile.createdAt,
        profile.updatedAt,
        profile.preferredGenre,
        profile.preferredGame,
        profile.experienceLevel,
        profile.playFrequency,
        JSON.stringify(profile.settings),
      ]
    );
    this.db.flush();
    return profile;
  }

  public insertRawPlayer(profile: PlayerProfile): void {
    this.db.run(
      `INSERT INTO players (id, name, created_at, updated_at, preferred_genre, preferred_game, experience_level, play_frequency, settings_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        profile.id,
        profile.name,
        profile.createdAt,
        profile.updatedAt,
        profile.preferredGenre,
        profile.preferredGame ?? '',
        profile.experienceLevel,
        profile.playFrequency ?? '5_to_15h',
        JSON.stringify(profile.settings),
      ]
    );
  }

  public updatePlayer(input: UpdatePlayerInput): PlayerProfile {
    const existing = this.getPlayer(input.id);
    if (!existing) {
      throw new Error(`Player not found: ${input.id}`);
    }
    const updated: PlayerProfile = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      preferredGenre: input.preferredGenre ?? existing.preferredGenre,
      preferredGame: input.preferredGame !== undefined ? input.preferredGame : existing.preferredGame,
      experienceLevel: input.experienceLevel ?? existing.experienceLevel,
      playFrequency: input.playFrequency ?? existing.playFrequency,
      settings: input.settings ? PlayerSettingsSchema.parse(input.settings) : existing.settings,
      updatedAt: new Date().toISOString(),
    };

    this.db.run(
      `UPDATE players SET name = ?, updated_at = ?, preferred_genre = ?, preferred_game = ?, experience_level = ?, play_frequency = ?, settings_json = ? WHERE id = ?`,
      [
        updated.name,
        updated.updatedAt,
        updated.preferredGenre,
        updated.preferredGame ?? '',
        updated.experienceLevel,
        updated.playFrequency ?? '5_to_15h',
        JSON.stringify(updated.settings),
        updated.id,
      ]
    );
    this.db.flush();
    return updated;
  }

  public deletePlayer(playerId: string): boolean {
    const existing = this.getPlayer(playerId);
    if (!existing) return false;

    this.db.transaction(() => {
      this.db.run('DELETE FROM players WHERE id = ?', [playerId]);
      const settings = this.getAppSettings();
      if (settings.activePlayerId === playerId) {
        const remaining = this.listPlayers();
        this.updateAppSettings({
          ...settings,
          activePlayerId: remaining.length > 0 ? remaining[0].id : null,
        });
      }
    });
    this.db.flush();
    return true;
  }

  // ==================== DEVICE PROFILES ====================

  public listDeviceProfiles(playerId: string): DeviceProfile[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      display_configuration_json: string;
      mouse_configuration_json: string;
      keyboard_configuration_json: string;
      calibration_data_json: string;
      created_at: string;
    }>('SELECT * FROM device_profiles WHERE player_id = ? ORDER BY created_at DESC', [playerId]);

    return rows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      display: DisplayConfigurationSchema.parse(JSON.parse(r.display_configuration_json)),
      mouse: MouseConfigurationSchema.parse(JSON.parse(r.mouse_configuration_json)),
      keyboard: KeyboardConfigurationSchema.parse(JSON.parse(r.keyboard_configuration_json)),
      calibration: CalibrationCheckResultSchema.parse(JSON.parse(r.calibration_data_json)),
      createdAt: r.created_at,
    }));
  }

  public saveDeviceProfile(profile: DeviceProfile): DeviceProfile {
    const resolution = `${profile.display.detectedWidth}x${profile.display.detectedHeight}`;
    this.db.run(
      `INSERT INTO device_profiles (
        id, player_id, screen_resolution, refresh_rate,
        display_configuration_json, mouse_configuration_json,
        keyboard_configuration_json, calibration_data_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        screen_resolution = excluded.screen_resolution,
        refresh_rate = excluded.refresh_rate,
        display_configuration_json = excluded.display_configuration_json,
        mouse_configuration_json = excluded.mouse_configuration_json,
        keyboard_configuration_json = excluded.keyboard_configuration_json,
        calibration_data_json = excluded.calibration_data_json`,
      [
        profile.id,
        profile.playerId,
        resolution,
        profile.display.userEnteredRefreshRateHz,
        JSON.stringify(profile.display),
        JSON.stringify(profile.mouse),
        JSON.stringify(profile.keyboard),
        JSON.stringify(profile.calibration),
        profile.createdAt,
      ]
    );
    this.db.flush();
    return profile;
  }

  // ==================== ASSESSMENT SESSIONS & EVENTS ====================

  public createAssessmentSession(session: AssessmentSession): AssessmentSession {
    this.db.run(
      `INSERT INTO assessment_sessions (
        id, player_id, device_profile_id, assessment_type, domain, variant,
        started_at, completed_at, configuration_json, status, interruption_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.playerId,
        session.deviceProfileId ?? null,
        session.assessmentType,
        session.domain,
        session.variant,
        session.startedAt,
        session.completedAt ?? null,
        JSON.stringify(session.configuration),
        session.status,
        session.interruptionReason ?? null,
      ]
    );
    this.db.flush();
    return session;
  }

  public appendAssessmentEvents(sessionId: string, events: AssessmentEvent[]): number {
    if (events.length === 0) return 0;
    this.db.transaction(() => {
      for (const evt of events) {
        this.db.run(
          `INSERT OR IGNORE INTO assessment_events (
            id, session_id, event_type, timestamp_ms, elapsed_time_ms,
            stimulus_id, expected_action, actual_action, event_payload_json,
            valid, interruption_flag
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            evt.id,
            sessionId,
            evt.eventType,
            evt.timestampMs,
            evt.elapsedMs,
            evt.stimulusId ?? null,
            evt.expectedAction ?? null,
            evt.actualAction ?? null,
            JSON.stringify(evt.payload ?? {}),
            evt.valid ? 1 : 0,
            evt.interruptionFlag ? 1 : 0,
          ]
        );
      }
    });
    this.db.flush();
    return events.length;
  }

  public completeAssessmentSession(
    sessionId: string,
    completedAt: string,
    metrics: CalculatedMetric[]
  ): AssessmentSession {
    this.db.transaction(() => {
      this.db.run(
        `UPDATE assessment_sessions SET status = 'completed', completed_at = ? WHERE id = ?`,
        [completedAt, sessionId]
      );
      this.db.run('DELETE FROM assessment_metrics WHERE session_id = ?', [sessionId]);
      for (const m of metrics) {
        this.db.run(
          `INSERT INTO assessment_metrics (
            id, session_id, metric_name, metric_label, metric_value,
            unit, calculation_version, valid, sample_size, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            sessionId,
            m.name,
            m.label,
            m.value,
            m.unit,
            m.calculationVersion,
            m.valid ? 1 : 0,
            m.sampleSize,
            m.note ?? null,
          ]
        );
      }
    });
    this.db.flush();
    const updated = this.getAssessmentSession(sessionId);
    if (!updated) throw new Error(`Session not found: ${sessionId}`);
    return updated;
  }

  public interruptAssessmentSession(
    sessionId: string,
    interruptedAt: string,
    reason: string,
    metrics: CalculatedMetric[] = []
  ): AssessmentSession {
    this.db.transaction(() => {
      this.db.run(
        `UPDATE assessment_sessions SET status = 'interrupted', completed_at = ?, interruption_reason = ? WHERE id = ?`,
        [interruptedAt, reason, sessionId]
      );
      this.db.run('DELETE FROM assessment_metrics WHERE session_id = ?', [sessionId]);
      for (const m of metrics) {
        this.db.run(
          `INSERT INTO assessment_metrics (
            id, session_id, metric_name, metric_label, metric_value,
            unit, calculation_version, valid, sample_size, note
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId(),
            sessionId,
            m.name,
            m.label,
            m.value,
            m.unit,
            m.calculationVersion,
            m.valid ? 1 : 0,
            m.sampleSize,
            m.note ?? null,
          ]
        );
      }
    });
    this.db.flush();
    const updated = this.getAssessmentSession(sessionId);
    if (!updated) throw new Error(`Session not found: ${sessionId}`);
    return updated;
  }

  public getAssessmentSession(sessionId: string): AssessmentSession | null {
    const r = this.db.get<{
      id: string;
      player_id: string;
      device_profile_id: string | null;
      assessment_type: string;
      domain: string;
      variant: string;
      started_at: string;
      completed_at: string | null;
      configuration_json: string;
      status: string;
      interruption_reason: string | null;
    }>('SELECT * FROM assessment_sessions WHERE id = ?', [sessionId]);
    if (!r) return null;
    const metrics = this.getMetricsForSession(r.id);
    return {
      id: r.id,
      playerId: r.player_id,
      deviceProfileId: r.device_profile_id,
      assessmentType: r.assessment_type,
      domain: r.domain as AssessmentDomain,
      variant: r.variant as AssessmentSession['variant'],
      startedAt: r.started_at,
      completedAt: r.completed_at,
      configuration: AssessmentConfigurationSchema.parse(JSON.parse(r.configuration_json)),
      status: r.status as AssessmentSession['status'],
      interruptionReason: r.interruption_reason,
      metrics,
    };
  }

  public getMetricsForSession(sessionId: string): CalculatedMetric[] {
    const rows = this.db.all<{
      metric_name: string;
      metric_label: string;
      metric_value: number;
      unit: string;
      calculation_version: string;
      valid: number;
      sample_size: number;
      note: string | null;
    }>('SELECT * FROM assessment_metrics WHERE session_id = ?', [sessionId]);
    return rows.map((m) => ({
      name: m.metric_name,
      label: m.metric_label,
      value: m.metric_value,
      unit: m.unit,
      calculationVersion: m.calculation_version,
      valid: m.valid === 1,
      sampleSize: m.sample_size,
      note: m.note ?? undefined,
    }));
  }

  public listAssessmentSessions(playerId: string): AssessmentSession[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      device_profile_id: string | null;
      assessment_type: string;
      domain: string;
      variant: string;
      started_at: string;
      completed_at: string | null;
      configuration_json: string;
      status: string;
      interruption_reason: string | null;
    }>('SELECT * FROM assessment_sessions WHERE player_id = ? ORDER BY started_at DESC', [playerId]);

    return rows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      deviceProfileId: r.device_profile_id,
      assessmentType: r.assessment_type,
      domain: r.domain as AssessmentDomain,
      variant: r.variant as AssessmentSession['variant'],
      startedAt: r.started_at,
      completedAt: r.completed_at,
      configuration: AssessmentConfigurationSchema.parse(JSON.parse(r.configuration_json)),
      status: r.status as AssessmentSession['status'],
      interruptionReason: r.interruption_reason,
      metrics: this.getMetricsForSession(r.id),
    }));
  }

  public getAssessmentEvents(sessionId: string): AssessmentEvent[] {
    const rows = this.db.all<{
      id: string;
      session_id: string;
      event_type: string;
      timestamp_ms: number;
      elapsed_time_ms: number;
      stimulus_id: string | null;
      expected_action: string | null;
      actual_action: string | null;
      event_payload_json: string;
      valid: number;
      interruption_flag: number;
    }>('SELECT * FROM assessment_events WHERE session_id = ? ORDER BY elapsed_time_ms ASC', [sessionId]);

    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      eventType: r.event_type as AssessmentEvent['eventType'],
      timestampMs: r.timestamp_ms,
      elapsedMs: r.elapsed_time_ms,
      stimulusId: r.stimulus_id ?? undefined,
      expectedAction: r.expected_action ?? undefined,
      actualAction: r.actual_action ?? undefined,
      payload: JSON.parse(r.event_payload_json),
      valid: r.valid === 1,
      interruptionFlag: r.interruption_flag === 1,
    }));
  }

  public getAllEventsForPlayer(playerId: string): AssessmentEvent[] {
    const rows = this.db.all<{
      id: string;
      session_id: string;
      event_type: string;
      timestamp_ms: number;
      elapsed_time_ms: number;
      stimulus_id: string | null;
      expected_action: string | null;
      actual_action: string | null;
      event_payload_json: string;
      valid: number;
      interruption_flag: number;
    }>(
      `SELECT e.* FROM assessment_events e
       INNER JOIN assessment_sessions s ON s.id = e.session_id
       WHERE s.player_id = ?
       ORDER BY s.started_at ASC, e.elapsed_time_ms ASC`,
      [playerId]
    );
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.session_id,
      eventType: r.event_type as AssessmentEvent['eventType'],
      timestampMs: r.timestamp_ms,
      elapsedMs: r.elapsed_time_ms,
      stimulusId: r.stimulus_id ?? undefined,
      expectedAction: r.expected_action ?? undefined,
      actualAction: r.actual_action ?? undefined,
      payload: JSON.parse(r.event_payload_json),
      valid: r.valid === 1,
      interruptionFlag: r.interruption_flag === 1,
    }));
  }

  // ==================== DIAGNOSTIC REPORTS ====================

  public saveDiagnosticReport(report: DiagnosticReport): DiagnosticReport {
    this.db.run(
      `INSERT INTO diagnostic_reports (
        id, player_id, assessment_session_id, findings_json,
        confidence_json, data_quality_notes_json, generated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        findings_json = excluded.findings_json,
        confidence_json = excluded.confidence_json,
        data_quality_notes_json = excluded.data_quality_notes_json`,
      [
        report.id,
        report.playerId,
        report.assessmentSessionId ?? null,
        JSON.stringify(report.findings),
        JSON.stringify(report.overallConfidence),
        JSON.stringify(report.dataQualityNotes),
        report.generatedAt,
      ]
    );
    this.db.flush();
    return report;
  }

  public listDiagnosticReports(playerId: string): DiagnosticReport[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      assessment_session_id: string | null;
      findings_json: string;
      confidence_json: string;
      data_quality_notes_json: string;
      generated_at: string;
    }>('SELECT * FROM diagnostic_reports WHERE player_id = ? ORDER BY generated_at DESC', [playerId]);

    return rows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      assessmentSessionId: r.assessment_session_id,
      generatedAt: r.generated_at,
      findings: (JSON.parse(r.findings_json) as unknown[]).map((f) => DiagnosticFindingSchema.parse(f)),
      overallConfidence: JSON.parse(r.confidence_json),
      dataQualityNotes: JSON.parse(r.data_quality_notes_json),
    }));
  }

  // ==================== TRAINING PLANS & SESSIONS ====================

  public saveTrainingPlan(plan: TrainingPlan): TrainingPlan {
    this.db.transaction(() => {
      if (plan.status === 'active') {
        this.db.run(
          `UPDATE training_plans SET status = 'superseded' WHERE player_id = ? AND status = 'active' AND id != ?`,
          [plan.playerId, plan.id]
        );
      }
      this.db.run(
        `INSERT INTO training_plans (
          id, player_id, source_diagnostic_id, source_session_ids_json,
          plan_json, status, reassessment_recommended_after,
          completed_sessions_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          plan_json = excluded.plan_json,
          status = excluded.status,
          reassessment_recommended_after = excluded.reassessment_recommended_after,
          completed_sessions_count = excluded.completed_sessions_count`,
        [
          plan.id,
          plan.playerId,
          plan.sourceDiagnosticId ?? null,
          JSON.stringify(plan.sourceSessionIds),
          JSON.stringify(plan.exercises),
          plan.status,
          plan.reassessmentRecommendedAfterSessions,
          plan.completedSessionsCount,
          plan.createdAt,
        ]
      );
    });
    this.db.flush();
    return plan;
  }

  public getActiveTrainingPlan(playerId: string): TrainingPlan | null {
    const r = this.db.get<{
      id: string;
      player_id: string;
      source_diagnostic_id: string | null;
      source_session_ids_json: string;
      plan_json: string;
      status: string;
      reassessment_recommended_after: number;
      completed_sessions_count: number;
      created_at: string;
    }>(
      `SELECT * FROM training_plans WHERE player_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
      [playerId]
    );
    if (!r) return null;
    return {
      id: r.id,
      playerId: r.player_id,
      sourceDiagnosticId: r.source_diagnostic_id,
      sourceSessionIds: JSON.parse(r.source_session_ids_json),
      exercises: (JSON.parse(r.plan_json) as unknown[]).map((e) =>
        TrainingExercisePlanItemSchema.parse(e)
      ),
      status: r.status as TrainingPlan['status'],
      reassessmentRecommendedAfterSessions: r.reassessment_recommended_after,
      completedSessionsCount: r.completed_sessions_count,
      createdAt: r.created_at,
    };
  }

  public listTrainingPlans(playerId: string): TrainingPlan[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      source_diagnostic_id: string | null;
      source_session_ids_json: string;
      plan_json: string;
      status: string;
      reassessment_recommended_after: number;
      completed_sessions_count: number;
      created_at: string;
    }>('SELECT * FROM training_plans WHERE player_id = ? ORDER BY created_at DESC', [playerId]);

    return rows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      sourceDiagnosticId: r.source_diagnostic_id,
      sourceSessionIds: JSON.parse(r.source_session_ids_json),
      exercises: (JSON.parse(r.plan_json) as unknown[]).map((e) =>
        TrainingExercisePlanItemSchema.parse(e)
      ),
      status: r.status as TrainingPlan['status'],
      reassessmentRecommendedAfterSessions: r.reassessment_recommended_after,
      completedSessionsCount: r.completed_sessions_count,
      createdAt: r.created_at,
    }));
  }

  public saveTrainingSession(session: TrainingSession): TrainingSession {
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO training_sessions (
          id, player_id, training_plan_id, exercise_id, domain,
          started_at, completed_at, difficulty_level, status, results_json, adjustment_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          completed_at = excluded.completed_at,
          difficulty_level = excluded.difficulty_level,
          status = excluded.status,
          results_json = excluded.results_json,
          adjustment_json = excluded.adjustment_json`,
        [
          session.id,
          session.playerId,
          session.trainingPlanId ?? null,
          session.exerciseId,
          session.domain,
          session.startedAt,
          session.completedAt ?? null,
          session.difficultyLevel,
          session.status,
          JSON.stringify(session.metrics),
          session.adjustment ? JSON.stringify(session.adjustment) : null,
        ]
      );

      if (session.trainingPlanId && session.status === 'completed') {
        this.db.run(
          `UPDATE training_plans
           SET completed_sessions_count = (
             SELECT COUNT(*) FROM training_sessions
             WHERE training_plan_id = ? AND status = 'completed'
           )
           WHERE id = ?`,
          [session.trainingPlanId, session.trainingPlanId]
        );
      }
    });
    this.db.flush();
    return session;
  }

  public listTrainingSessions(playerId: string): TrainingSession[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      training_plan_id: string | null;
      exercise_id: string;
      domain: string;
      started_at: string;
      completed_at: string | null;
      difficulty_level: number;
      status: string;
      results_json: string;
      adjustment_json: string | null;
    }>('SELECT * FROM training_sessions WHERE player_id = ? ORDER BY started_at DESC', [playerId]);

    return rows.map((r) => ({
      id: r.id,
      playerId: r.player_id,
      trainingPlanId: r.training_plan_id,
      exerciseId: r.exercise_id,
      domain: r.domain as AssessmentDomain,
      startedAt: r.started_at,
      completedAt: r.completed_at,
      difficultyLevel: r.difficulty_level,
      status: r.status as TrainingSession['status'],
      metrics: JSON.parse(r.results_json),
      adjustment: r.adjustment_json
        ? DifficultyAdjustmentRecordSchema.parse(JSON.parse(r.adjustment_json))
        : null,
    }));
  }

  // ==================== PROGRESS SNAPSHOTS ====================

  public saveProgressSnapshot(snapshot: ProgressSnapshot): ProgressSnapshot {
    this.db.run(
      `INSERT INTO progress_snapshots (
        id, player_id, captured_at, domain_scores_json, overall_metrics_json
      ) VALUES (?, ?, ?, ?, ?)`,
      [
        snapshot.id,
        snapshot.playerId,
        snapshot.capturedAt,
        JSON.stringify(snapshot.domainScores),
        JSON.stringify({
          integratedScore: snapshot.integratedScore,
          integratedProvisional: snapshot.integratedProvisional,
          methodologyVersion: snapshot.methodologyVersion,
        }),
      ]
    );
    this.db.flush();
    return snapshot;
  }

  public listProgressSnapshots(playerId: string): ProgressSnapshot[] {
    const rows = this.db.all<{
      id: string;
      player_id: string;
      captured_at: string;
      domain_scores_json: string;
      overall_metrics_json: string;
    }>('SELECT * FROM progress_snapshots WHERE player_id = ? ORDER BY captured_at ASC', [playerId]);

    return rows.map((r) => {
      const overall = JSON.parse(r.overall_metrics_json);
      return {
        id: r.id,
        playerId: r.player_id,
        capturedAt: r.captured_at,
        domainScores: (JSON.parse(r.domain_scores_json) as unknown[]).map((d) =>
          DomainScoreSummarySchema.parse(d)
        ),
        integratedScore: overall.integratedScore ?? null,
        integratedProvisional: Boolean(overall.integratedProvisional),
        methodologyVersion: overall.methodologyVersion ?? '1.0.0',
      };
    });
  }
}
