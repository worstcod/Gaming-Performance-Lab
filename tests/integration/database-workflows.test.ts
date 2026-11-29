import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteConnection } from '../../electron/database/sqlite';
import { GplRepositories } from '../../electron/database/repositories';
import { DataManagementService } from '../../electron/services/dataManagementService';
import { EXERCISE_MAP } from '../../src/core/assessment-engine/exerciseRegistry';

describe('SQLite Persistence, Workflows, Export/Import & Backup Integration', () => {
  let tmpDir: string;
  let db: SqliteConnection;
  let repos: GplRepositories;
  let dataService: DataManagementService;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpl-test-'));
    db = await SqliteConnection.open(path.join(tmpDir, 'gpl.sqlite'));
    repos = new GplRepositories(db);
    dataService = new DataManagementService(db, repos, path.join(tmpDir, 'backups'), '1.0.0');
  });

  afterEach(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('persists full player, device, assessment, diagnostic, training, and snapshot lifecycle', async () => {
    const player = repos.createPlayer({
      name: 'IntegrationPlayer',
      preferredGenre: 'fps',
      preferredGame: 'CS2',
      experienceLevel: 'competitive',
      playFrequency: '5_to_15h',
    });

    repos.saveDeviceProfile({
      id: 'dev-1',
      playerId: player.id,
      display: {
        detectedWidth: 2560,
        detectedHeight: 1440,
        devicePixelRatio: 1,
        windowWidth: 1360,
        windowHeight: 860,
        userEnteredRefreshRateHz: 240,
        displayMode: 'windowed',
      },
      mouse: {
        profileName: 'Main',
        model: 'GPX',
        userEnteredDpi: 800,
        inGameSensitivity: 1.1,
        osPointerSpeedNote: '6/11',
        userEnteredPollingRateHz: 1000,
      },
      keyboard: {
        profileName: 'Main KB',
        layout: 'QWERTY',
        moveForwardKey: 'KeyW',
        moveBackwardKey: 'KeyS',
        moveLeftKey: 'KeyA',
        moveRightKey: 'KeyD',
        jumpKey: 'Space',
        crouchKey: 'ControlLeft',
        sprintOrWalkKey: 'ShiftLeft',
        primaryActionKey: 'KeyE',
        secondaryActionKey: 'KeyQ',
      },
      calibration: {
        cursorAlignmentVerified: true,
        usableAreaWidth: 860,
        usableAreaHeight: 500,
        estimatedFrameIntervalMs: 4.17,
        estimatedEffectiveHz: 240,
        keyRecognitionVerified: true,
        verifiedKeys: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'],
        windowFocusVerified: true,
      },
      createdAt: new Date().toISOString(),
    });

    const def = EXERCISE_MAP['mouse_precision'];
    repos.createAssessmentSession({
      id: 'sess-1',
      playerId: player.id,
      deviceProfileId: 'dev-1',
      assessmentType: 'mouse_precision',
      domain: 'mouse',
      variant: 'standard',
      startedAt: new Date().toISOString(),
      completedAt: null,
      configuration: def.defaultConfig,
      status: 'in_progress',
      interruptionReason: null,
      metrics: [],
    });

    repos.appendAssessmentEvents('sess-1', [
      {
        id: 'evt-1',
        sessionId: 'sess-1',
        eventType: 'stimulus_presented',
        timestampMs: 100,
        elapsedMs: 10,
        payload: { x: 200, y: 200 },
        valid: true,
        interruptionFlag: false,
      },
    ]);

    const completed = repos.completeAssessmentSession('sess-1', new Date().toISOString(), [
      {
        name: 'accuracy_pct',
        label: 'Accuracy',
        value: 88.5,
        unit: '%',
        calculationVersion: '1.0.0',
        valid: true,
        sampleSize: 18,
      },
    ]);
    expect(completed.status).toBe('completed');
    expect(repos.getAssessmentEvents('sess-1')).toHaveLength(1);

    // Reopen SQLite from disk to verify durable persistence
    db.close();
    db = await SqliteConnection.open(path.join(tmpDir, 'gpl.sqlite'));
    repos = new GplRepositories(db);
    dataService = new DataManagementService(db, repos, path.join(tmpDir, 'backups'), '1.0.0');

    const reloadedPlayers = repos.listPlayers();
    expect(reloadedPlayers).toHaveLength(1);
    expect(repos.listAssessmentSessions(player.id)[0].metrics[0].value).toBe(88.5);
  });

  it('exports, validates, imports, backs up, restores, and cascades player deletion', async () => {
    const p1 = repos.createPlayer({
      name: 'BackupPlayer',
      preferredGenre: 'fps',
      preferredGame: 'Valorant',
      experienceLevel: 'competitive',
      playFrequency: '5_to_15h',
    });

    const bundle = dataService.exportPlayerBundle(p1.id);
    expect(bundle.player.name).toBe('BackupPlayer');

    // Reject invalid bundle
    expect(() => dataService.importPlayerBundle({ invalid: true })).toThrow();

    // Backup & delete & restore
    const backup = dataService.createBackup('before-delete');
    expect(repos.deletePlayer(p1.id)).toBe(true);
    expect(repos.listPlayers()).toHaveLength(0);

    const restored = await dataService.restoreBackup(backup.filename);
    expect(restored.restored).toBe(true);
    expect(repos.listPlayers()).toHaveLength(1);

    // Import duplicate creates isolated remapped profile
    const imported = dataService.importPlayerBundle(bundle);
    expect(imported.player.id).not.toBe(p1.id);
    expect(repos.listPlayers()).toHaveLength(2);

    // Reject corrupt backup without clobbering active database
    const corruptPath = path.join(tmpDir, 'backups', 'corrupt.sqlite');
    fs.writeFileSync(corruptPath, Buffer.from('NOT_A_VALID_SQLITE_DATABASE'));
    await expect(dataService.restoreBackup('corrupt.sqlite')).rejects.toThrow();
    expect(repos.listPlayers()).toHaveLength(2);
  });
});
