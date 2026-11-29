import { GplElectronApi } from '../types/ipc';

declare global {
  interface Window {
    gplApi?: GplElectronApi;
  }
}

export function isElectronAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.gplApi !== 'undefined';
}

export function getGplApi(): GplElectronApi {
  if (typeof window !== 'undefined' && window.gplApi) {
    return window.gplApi;
  }
  throw new Error(
    'Electron IPC bridge (window.gplApi) is not available. Launch Gaming Performance Lab through Electron.'
  );
}
