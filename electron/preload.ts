import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopAppInfo, DesktopUpdateStatus } from './security';

const ALLOWED_CHANNELS = {
  getInfo: 'desktop:get-info',
  checkForUpdates: 'desktop:check-updates',
  downloadUpdate: 'desktop:download-update',
  installUpdate: 'desktop:install-update',
  openDataFolder: 'desktop:open-data-folder',
  updateStatusEvent: 'desktop:update-status',
} as const;

contextBridge.exposeInMainWorld('desktopApp', {
  getInfo: (): Promise<DesktopAppInfo> => ipcRenderer.invoke(ALLOWED_CHANNELS.getInfo),
  checkForUpdates: (): Promise<DesktopUpdateStatus> =>
    ipcRenderer.invoke(ALLOWED_CHANNELS.checkForUpdates),
  downloadUpdate: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke(ALLOWED_CHANNELS.downloadUpdate),
  installUpdate: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke(ALLOWED_CHANNELS.installUpdate),
  openDataFolder: (): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke(ALLOWED_CHANNELS.openDataFolder),
  onUpdateStatus: (callback: (status: DesktopUpdateStatus) => void): (() => void) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event: Electron.IpcRendererEvent, status: DesktopUpdateStatus) => {
      callback(status);
    };
    ipcRenderer.on(ALLOWED_CHANNELS.updateStatusEvent, listener);
    return () => {
      ipcRenderer.removeListener(ALLOWED_CHANNELS.updateStatusEvent, listener);
    };
  },
});
