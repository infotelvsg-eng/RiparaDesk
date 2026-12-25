import type { DesktopAppInfo, DesktopUpdateStatus } from '../../electron/security';

export type { DesktopAppInfo, DesktopUpdateStatus };

interface DesktopAppBridge {
  getInfo: () => Promise<DesktopAppInfo>;
  checkForUpdates: () => Promise<DesktopUpdateStatus>;
  downloadUpdate: () => Promise<{ ok: boolean; error?: string }>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  openDataFolder: () => Promise<{ ok: boolean }>;
  onUpdateStatus: (callback: (status: DesktopUpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    desktopApp?: DesktopAppBridge;
  }
}

export function isWindowsDesktopApp(): boolean {
  return typeof window !== 'undefined' && typeof window.desktopApp?.getInfo === 'function';
}

export function getDesktopBridge(): DesktopAppBridge | null {
  if (!isWindowsDesktopApp()) return null;
  return window.desktopApp ?? null;
}
