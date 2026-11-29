export interface Migration {
  version: number;
  name: string;
  upSql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    upSql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        settings_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS players (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        preferred_genre TEXT NOT NULL DEFAULT 'fps',
        preferred_game TEXT NOT NULL DEFAULT '',
        experience_level TEXT NOT NULL DEFAULT 'competitive',
        play_frequency TEXT NOT NULL DEFAULT '5_to_15h',
        settings_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS device_profiles (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        screen_resolution TEXT NOT NULL,
        refresh_rate INTEGER NOT NULL,
        display_configuration_json TEXT NOT NULL,
        mouse_configuration_json TEXT NOT NULL,
        keyboard_configuration_json TEXT NOT NULL,
        calibration_data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS assessment_sessions (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        device_profile_id TEXT,
        assessment_type TEXT NOT NULL,
        domain TEXT NOT NULL,
        variant TEXT NOT NULL DEFAULT 'standard',
        started_at TEXT NOT NULL,
        completed_at TEXT,
        configuration_json TEXT NOT NULL,
        status TEXT NOT NULL,
        interruption_reason TEXT,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
        FOREIGN KEY (device_profile_id) REFERENCES device_profiles(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS assessment_events (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        timestamp_ms REAL NOT NULL,
        elapsed_time_ms REAL NOT NULL,
        stimulus_id TEXT,
        expected_action TEXT,
        actual_action TEXT,
        event_payload_json TEXT NOT NULL,
        valid INTEGER NOT NULL DEFAULT 1,
        interruption_flag INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (session_id) REFERENCES assessment_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS assessment_metrics (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        metric_name TEXT NOT NULL,
        metric_label TEXT NOT NULL,
        metric_value REAL NOT NULL,
        unit TEXT NOT NULL,
        calculation_version TEXT NOT NULL,
        valid INTEGER NOT NULL DEFAULT 1,
        sample_size INTEGER NOT NULL DEFAULT 0,
        note TEXT,
        FOREIGN KEY (session_id) REFERENCES assessment_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS diagnostic_reports (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        assessment_session_id TEXT,
        findings_json TEXT NOT NULL,
        confidence_json TEXT NOT NULL,
        data_quality_notes_json TEXT NOT NULL,
        generated_at TEXT NOT NULL,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
        FOREIGN KEY (assessment_session_id) REFERENCES assessment_sessions(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS training_plans (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        source_diagnostic_id TEXT,
        source_session_ids_json TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        reassessment_recommended_after INTEGER NOT NULL DEFAULT 6,
        completed_sessions_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
        FOREIGN KEY (source_diagnostic_id) REFERENCES diagnostic_reports(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS training_sessions (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        training_plan_id TEXT,
        exercise_id TEXT NOT NULL,
        domain TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        difficulty_level REAL NOT NULL,
        status TEXT NOT NULL,
        results_json TEXT NOT NULL,
        adjustment_json TEXT,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
        FOREIGN KEY (training_plan_id) REFERENCES training_plans(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS progress_snapshots (
        id TEXT PRIMARY KEY,
        player_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        domain_scores_json TEXT NOT NULL,
        overall_metrics_json TEXT NOT NULL,
        FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_device_profiles_player ON device_profiles(player_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_assessment_sessions_player ON assessment_sessions(player_id, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_assessment_sessions_domain ON assessment_sessions(player_id, domain, status);
      CREATE INDEX IF NOT EXISTS idx_assessment_events_session ON assessment_events(session_id, elapsed_time_ms);
      CREATE INDEX IF NOT EXISTS idx_assessment_metrics_session ON assessment_metrics(session_id, metric_name);
      CREATE INDEX IF NOT EXISTS idx_diagnostic_reports_player ON diagnostic_reports(player_id, generated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_training_plans_player ON training_plans(player_id, status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_training_sessions_player ON training_sessions(player_id, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_progress_snapshots_player ON progress_snapshots(player_id, captured_at DESC);
    `,
  },
];
