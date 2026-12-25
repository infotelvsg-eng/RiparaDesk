// electron/preload.ts
var import_electron = require("electron");
var ALLOWED_CHANNELS = {
  getInfo: "desktop:get-info",
  checkForUpdates: "desktop:check-updates",
  downloadUpdate: "desktop:download-update",
  installUpdate: "desktop:install-update",
  openDataFolder: "desktop:open-data-folder",
  updateStatusEvent: "desktop:update-status"
};
import_electron.contextBridge.exposeInMainWorld("desktopApp", {
  getInfo: () => import_electron.ipcRenderer.invoke(ALLOWED_CHANNELS.getInfo),
  checkForUpdates: () => import_electron.ipcRenderer.invoke(ALLOWED_CHANNELS.checkForUpdates),
  downloadUpdate: () => import_electron.ipcRenderer.invoke(ALLOWED_CHANNELS.downloadUpdate),
  installUpdate: () => import_electron.ipcRenderer.invoke(ALLOWED_CHANNELS.installUpdate),
  openDataFolder: () => import_electron.ipcRenderer.invoke(ALLOWED_CHANNELS.openDataFolder),
  onUpdateStatus: (callback) => {
    if (typeof callback !== "function") {
      return () => {
      };
    }
    const listener = (_event, status) => {
      callback(status);
    };
    import_electron.ipcRenderer.on(ALLOWED_CHANNELS.updateStatusEvent, listener);
    return () => {
      import_electron.ipcRenderer.removeListener(ALLOWED_CHANNELS.updateStatusEvent, listener);
    };
  }
});
