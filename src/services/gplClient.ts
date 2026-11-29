import { GplElectronApi } from '../types/ipc';
import { createWebDemoApi } from './webDemoClient';

declare global {
  interface Window {
    gplApi?: GplElectronApi;
  }
}

export const IS_WEB_DEMO: boolean = import.meta.env.VITE_WEB_DEMO === 'true';

let cachedWebDemoApi: GplElectronApi | null = null;

export function isElectronAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.gplApi !== 'undefined';
}

export function getGplApi(): GplElectronApi {
  if (typeof window !== 'undefined' && window.gplApi) {
    return window.gplApi;
  }
  if (IS_WEB_DEMO) {
    if (!cachedWebDemoApi) {
      cachedWebDemoApi = createWebDemoApi();
    }
    return cachedWebDemoApi;
  }
  throw new Error(
    'Electron IPC bridge (window.gplApi) is not available. Launch Gaming Performance Lab through Electron.'
  );
}
