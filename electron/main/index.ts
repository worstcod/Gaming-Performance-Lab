import path from 'node:path';
import { app, BrowserWindow } from 'electron';
import { AppRuntimeInfo } from '../../src/types/ipc';
import { GplRepositories } from '../database/repositories';
import { SqliteConnection } from '../database/sqlite';
import { registerIpcHandlers } from '../ipc/handlers';
import { DataManagementService } from '../services/dataManagementService';
import { createMainWindow } from './window';

let mainWindow: BrowserWindow | null = null;
let dbConnection: SqliteConnection | null = null;

function resolveDataDirectory(): string {
  const flag = process.argv.find((arg) => arg.startsWith('--data-dir='));
  if (flag) {
    const custom = flag.slice('--data-dir='.length).trim();
    if (custom) return path.resolve(custom);
  }
  return app.getPath('userData');
}

async function bootstrap(): Promise<void> {
  const userDataPath = resolveDataDirectory();
  const databasePath = path.join(userDataPath, 'gpl.sqlite');
  const backupsPath = path.join(userDataPath, 'backups');
  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

  dbConnection = await SqliteConnection.open(databasePath);
  const repos = new GplRepositories(dbConnection);
  const dataService = new DataManagementService(
    dbConnection,
    repos,
    backupsPath,
    app.getVersion()
  );

  const runtimeInfo: AppRuntimeInfo = {
    appVersion: app.getVersion(),
    userDataPath,
    databasePath,
    backupsPath,
    isPortable,
    platform: process.platform,
    electronVersion: process.versions.electron,
  };

  registerIpcHandlers({
    repos,
    dataService,
    runtimeInfo,
    getMainWindow: () => mainWindow,
  });

  mainWindow = createMainWindow();
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => bootstrap());

  app.on('before-quit', () => {
    if (dbConnection) {
      dbConnection.close();
      dbConnection = null;
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
}
