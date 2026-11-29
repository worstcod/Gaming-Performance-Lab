# Database Architecture

## 1. Engine & Storage Location

- **Engine:** SQLite 3 (`sql.js` WASM in Electron Main process)
- **Location:** `app.getPath('userData')/gpl.sqlite` (or custom `--data-dir=<path>/gpl.sqlite`)
- **Backups:** `app.getPath('userData')/backups/*.sqlite`
- **Timestamps:** Stored in ISO-8601 UTC (`new Date().toISOString()`) and formatted locally in the UI.

## 2. Schema & Relationships

- `schema_migrations`: Tracks applied migration versions.
- `app_settings`: Singleton row (`id = 1`) holding active player ID and runtime settings.
- `players`: Local player profiles (`id`, `name`, `preferred_genre`, `preferred_game`, `experience_level`, `play_frequency`, `settings_json`).
- `device_profiles` (`ON DELETE CASCADE` on `player_id`): Display, mouse, keyboard, and calibration verification records.
- `assessment_sessions` (`ON DELETE CASCADE` on `player_id`, `ON DELETE SET NULL` on `device_profile_id`): Session metadata, configuration snapshot, status (`in_progress`, `completed`, `interrupted`, `abandoned`), and interruption reason.
- `assessment_events` (`ON DELETE CASCADE` on `session_id`): Batched raw events (`timestamp_ms`, `elapsed_time_ms`, `stimulus_id`, `expected_action`, `actual_action`, `event_payload_json`, `valid`, `interruption_flag`).
- `assessment_metrics` (`ON DELETE CASCADE` on `session_id`): Normalized calculated metrics (`metric_name`, `metric_label`, `metric_value`, `unit`, `calculation_version`, `valid`, `sample_size`, `note`).
- `diagnostic_reports` (`ON DELETE CASCADE` on `player_id`): Rule-based diagnostic findings, overall confidence, and data quality notes.
- `training_plans` (`ON DELETE CASCADE` on `player_id`): Prioritized exercises, rationales, target difficulties, status (`active`, `superseded`, `completed`), and session progress counters.
- `training_sessions` (`ON DELETE CASCADE` on `player_id`): Completed/interrupted training runs and adaptive difficulty adjustment records.
- `progress_snapshots` (`ON DELETE CASCADE` on `player_id`): Historical domain score summaries and integrated scores.

## 3. Indexes

Indexes are created on `(player_id, started_at)`, `(player_id, domain, status)`, `(session_id, elapsed_time_ms)`, `(session_id, metric_name)`, `(player_id, generated_at)`, `(player_id, status, created_at)`, and `(player_id, captured_at)`.

## 4. Backup, Restore & Portability

- **Snapshot Backup:** Exports a clean binary `.sqlite` file to the backups directory.
- **Restore:** Automatically creates a `pre-restore` backup before replacing the live database and re-running migrations.
- **JSON Export/Import:** Exports a single player's complete profile, devices, sessions, events, diagnostics, plans, and snapshots validated by `PlayerExportBundleSchema`. Importing an existing player ID remaps all UUIDs inside a transaction so existing profiles are never clobbered.
