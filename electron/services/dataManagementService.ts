import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  PlayerExportBundle,
  PlayerExportBundleSchema,
  PlayerProfile,
} from '../../src/types/models';
import { BackupEntry } from '../../src/types/ipc';
import { GplRepositories } from '../database/repositories';
import { SqliteConnection } from '../database/sqlite';

export class DataManagementService {
  constructor(
    private readonly db: SqliteConnection,
    private readonly repos: GplRepositories,
    private readonly backupsDir: string,
    private readonly appVersion: string
  ) {
    fs.mkdirSync(this.backupsDir, { recursive: true });
  }

  public exportPlayerBundle(playerId: string): PlayerExportBundle {
    const player = this.repos.getPlayer(playerId);
    if (!player) {
      throw new Error(`Cannot export missing player: ${playerId}`);
    }

    const bundle: PlayerExportBundle = {
      schemaVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      appVersion: this.appVersion,
      player,
      deviceProfiles: this.repos.listDeviceProfiles(playerId),
      assessmentSessions: this.repos.listAssessmentSessions(playerId),
      assessmentEvents: this.repos.getAllEventsForPlayer(playerId),
      diagnosticReports: this.repos.listDiagnosticReports(playerId),
      trainingPlans: this.repos.listTrainingPlans(playerId),
      trainingSessions: this.repos.listTrainingSessions(playerId),
      progressSnapshots: this.repos.listProgressSnapshots(playerId),
    };

    return PlayerExportBundleSchema.parse(bundle);
  }

  public importPlayerBundle(rawBundle: unknown): {
    player: PlayerProfile;
    importedCounts: Record<string, number>;
  } {
    const bundle = PlayerExportBundleSchema.parse(rawBundle);

    // If a player with the same ID already exists, assign fresh remapped IDs so existing profiles are never overwritten.
    const existing = this.repos.getPlayer(bundle.player.id);
    const idMap = new Map<string, string>();
    const mapId = (oldId: string): string => {
      if (!existing) return oldId;
      const mapped = idMap.get(oldId);
      if (mapped) return mapped;
      const next = crypto.randomUUID();
      idMap.set(oldId, next);
      return next;
    };

    const targetPlayerId = mapId(bundle.player.id);
    const playerName = existing ? `${bundle.player.name} (Imported)` : bundle.player.name;
    const importedPlayer: PlayerProfile = {
      ...bundle.player,
      id: targetPlayerId,
      name: playerName,
      updatedAt: new Date().toISOString(),
    };

    this.db.transaction(() => {
      this.repos.insertRawPlayer(importedPlayer);

      for (const dp of bundle.deviceProfiles) {
        this.repos.saveDeviceProfile({
          ...dp,
          id: mapId(dp.id),
          playerId: targetPlayerId,
        });
      }

      for (const session of bundle.assessmentSessions) {
        const mappedSessionId = mapId(session.id);
        this.db.run(
          `INSERT INTO assessment_sessions (
            id, player_id, device_profile_id, assessment_type, domain, variant,
            started_at, completed_at, configuration_json, status, interruption_reason
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mappedSessionId,
            targetPlayerId,
            session.deviceProfileId ? mapId(session.deviceProfileId) : null,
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
        for (const m of session.metrics) {
          this.db.run(
            `INSERT INTO assessment_metrics (
              id, session_id, metric_name, metric_label, metric_value,
              unit, calculation_version, valid, sample_size, note
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              mappedSessionId,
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
      }

      for (const evt of bundle.assessmentEvents) {
        this.db.run(
          `INSERT OR IGNORE INTO assessment_events (
            id, session_id, event_type, timestamp_ms, elapsed_time_ms,
            stimulus_id, expected_action, actual_action, event_payload_json,
            valid, interruption_flag
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(evt.id),
            mapId(evt.sessionId),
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

      for (const rep of bundle.diagnosticReports) {
        this.db.run(
          `INSERT INTO diagnostic_reports (
            id, player_id, assessment_session_id, findings_json,
            confidence_json, data_quality_notes_json, generated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(rep.id),
            targetPlayerId,
            rep.assessmentSessionId ? mapId(rep.assessmentSessionId) : null,
            JSON.stringify(rep.findings),
            JSON.stringify(rep.overallConfidence),
            JSON.stringify(rep.dataQualityNotes),
            rep.generatedAt,
          ]
        );
      }

      for (const plan of bundle.trainingPlans) {
        this.db.run(
          `INSERT INTO training_plans (
            id, player_id, source_diagnostic_id, source_session_ids_json,
            plan_json, status, reassessment_recommended_after,
            completed_sessions_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(plan.id),
            targetPlayerId,
            plan.sourceDiagnosticId ? mapId(plan.sourceDiagnosticId) : null,
            JSON.stringify(plan.sourceSessionIds.map((id) => mapId(id))),
            JSON.stringify(plan.exercises),
            plan.status,
            plan.reassessmentRecommendedAfterSessions,
            plan.completedSessionsCount,
            plan.createdAt,
          ]
        );
      }

      for (const ts of bundle.trainingSessions) {
        this.db.run(
          `INSERT INTO training_sessions (
            id, player_id, training_plan_id, exercise_id, domain,
            started_at, completed_at, difficulty_level, status, results_json, adjustment_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            mapId(ts.id),
            targetPlayerId,
            ts.trainingPlanId ? mapId(ts.trainingPlanId) : null,
            ts.exerciseId,
            ts.domain,
            ts.startedAt,
            ts.completedAt ?? null,
            ts.difficultyLevel,
            ts.status,
            JSON.stringify(ts.metrics),
            ts.adjustment ? JSON.stringify(ts.adjustment) : null,
          ]
        );
      }

      for (const snap of bundle.progressSnapshots) {
        this.db.run(
          `INSERT INTO progress_snapshots (
            id, player_id, captured_at, domain_scores_json, overall_metrics_json
          ) VALUES (?, ?, ?, ?, ?)`,
          [
            mapId(snap.id),
            targetPlayerId,
            snap.capturedAt,
            JSON.stringify(snap.domainScores),
            JSON.stringify({
              integratedScore: snap.integratedScore,
              integratedProvisional: snap.integratedProvisional,
              methodologyVersion: snap.methodologyVersion,
            }),
          ]
        );
      }
    });

    this.db.flush();

    return {
      player: importedPlayer,
      importedCounts: {
        deviceProfiles: bundle.deviceProfiles.length,
        assessmentSessions: bundle.assessmentSessions.length,
        assessmentEvents: bundle.assessmentEvents.length,
        diagnosticReports: bundle.diagnosticReports.length,
        trainingPlans: bundle.trainingPlans.length,
        trainingSessions: bundle.trainingSessions.length,
        progressSnapshots: bundle.progressSnapshots.length,
      },
    };
  }

  public createBackup(label?: string): BackupEntry {
    this.db.flush();
    fs.mkdirSync(this.backupsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeLabel = label ? `-${label.replace(/[^a-zA-Z0-9_-]/g, '_')}` : '';
    const filename = `gpl-backup-${stamp}${safeLabel}.sqlite`;
    const fullPath = path.join(this.backupsDir, filename);
    const bytes = this.db.exportBytes();
    fs.writeFileSync(fullPath, Buffer.from(bytes));
    const stat = fs.statSync(fullPath);
    return {
      filename,
      fullPath,
      createdAt: stat.mtime.toISOString(),
      sizeBytes: stat.size,
    };
  }

  public listBackups(): BackupEntry[] {
    if (!fs.existsSync(this.backupsDir)) return [];
    const files = fs
      .readdirSync(this.backupsDir)
      .filter((f) => f.endsWith('.sqlite') || f.endsWith('.db'));

    return files
      .map((filename) => {
        const fullPath = path.join(this.backupsDir, filename);
        const stat = fs.statSync(fullPath);
        return {
          filename,
          fullPath,
          createdAt: stat.mtime.toISOString(),
          sizeBytes: stat.size,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async restoreBackup(filename: string): Promise<{ restored: boolean; preRestoreBackup: string }> {
    const safeName = path.basename(filename);
    const fullPath = path.join(this.backupsDir, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Backup file not found: ${safeName}`);
    }
    const preRestore = this.createBackup('pre-restore');
    const bytes = fs.readFileSync(fullPath);
    await this.db.replaceFromBytes(new Uint8Array(bytes));
    return {
      restored: true,
      preRestoreBackup: preRestore.filename,
    };
  }
}
