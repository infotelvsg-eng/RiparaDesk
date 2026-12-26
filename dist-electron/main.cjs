var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// electron/main.ts
var import_electron = require("electron");
var import_node_child_process = require("node:child_process");
var import_node_crypto = __toESM(require("node:crypto"), 1);
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_http = __toESM(require("node:http"), 1);
var import_node_net = __toESM(require("node:net"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_electron_updater = require("electron-updater");

// electron/security.ts
function isSameLocalAppOrigin(rawUrl, port) {
  if (typeof rawUrl !== "string" || !Number.isInteger(port) || port <= 0 || port > 65535) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:") return false;
    const isLoopbackHost = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
    const parsedPort = parsed.port ? Number.parseInt(parsed.port, 10) : 80;
    return isLoopbackHost && parsedPort === port;
  } catch {
    return false;
  }
}
function isSafeExternalDesktopUrl(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}
function sanitizeDesktopUpdateFeedUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1" || host.startsWith("10.") || host.startsWith("192.168.") || host.startsWith("169.254.") || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// electron/main.ts
var PREFERRED_PORT = Number.parseInt(process.env.PORT || "3000", 10) || 3e3;
var AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1e3;
var mainWindow = null;
var serverProcess = null;
var activeServerPort = PREFERRED_PORT;
var isShuttingDown = false;
var autoCheckTimer = null;
var updateFeedConfigured = false;
var currentUpdateStatus = {
  state: "idle",
  currentVersion: import_electron.app.getVersion()
};
function getPersistentDataDir() {
  const customEnv = (process.env.NAS_DB_DIR || "").trim();
  const normalizedEnv = customEnv.replace(/^\.[\\/]/, "").replace(/[\\/]+$/, "");
  const effectiveEnv = normalizedEnv === "00161100" ? "" : customEnv;
  const target = effectiveEnv ? import_node_path.default.resolve(effectiveEnv) : import_node_path.default.join(import_electron.app.getPath("userData"), "database");
  import_node_fs.default.mkdirSync(target, { recursive: true });
  return target;
}
function getAppIconPath() {
  const candidates = [
    import_node_path.default.join(process.resourcesPath || "", "icon.ico"),
    import_node_path.default.join(import_electron.app.getAppPath(), "build", "icon.ico"),
    import_node_path.default.join(import_electron.app.getAppPath(), "build", "icon.png")
  ];
  return candidates.find((p) => p && import_node_fs.default.existsSync(p));
}
function broadcastUpdateStatus(patch) {
  currentUpdateStatus = {
    ...currentUpdateStatus,
    ...patch,
    currentVersion: import_electron.app.getVersion()
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("desktop:update-status", currentUpdateStatus);
  }
  return currentUpdateStatus;
}
function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = import_node_net.default.createServer().once("error", () => resolve(false)).once("listening", () => {
      tester.close(() => resolve(true));
    }).listen(port, "0.0.0.0");
  });
}
async function resolveDesktopServerPort() {
  if (await checkPortAvailable(PREFERRED_PORT)) {
    return PREFERRED_PORT;
  }
  for (let candidate = PREFERRED_PORT + 1; candidate <= PREFERRED_PORT + 20; candidate++) {
    if (await checkPortAvailable(candidate)) {
      return candidate;
    }
  }
  return new Promise((resolve, reject) => {
    const srv = import_node_net.default.createServer();
    srv.once("error", reject);
    srv.listen(0, "0.0.0.0", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 3e3;
      srv.close(() => resolve(port));
    });
  });
}
function pollServerHealth(port, timeoutMs = 2e4) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isShuttingDown) {
        reject(new Error("Chiusura applicazione in corso."));
        return;
      }
      const req = import_node_http.default.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Il server locale ha risposto con stato ${res.statusCode}.`));
        } else {
          setTimeout(attempt, 250);
        }
      });
      req.setTimeout(1500, () => {
        req.destroy();
      });
      req.on("error", () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error("Timeout durante l\u2019avvio del server locale RiparaDesk."));
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}
async function startEmbeddedServer() {
  const port = await resolveDesktopServerPort();
  activeServerPort = port;
  const appPath = import_electron.app.getAppPath();
  const unpackedBase = import_electron.app.isPackaged ? import_node_path.default.join(process.resourcesPath, "app.asar.unpacked") : appPath;
  const serverEntry = import_node_fs.default.existsSync(import_node_path.default.join(unpackedBase, "dist-electron", "server.mjs")) ? import_node_path.default.join(unpackedBase, "dist-electron", "server.mjs") : import_node_path.default.join(appPath, "dist-electron", "server.mjs");
  const staticDistDir = import_node_fs.default.existsSync(import_node_path.default.join(unpackedBase, "dist", "index.html")) ? import_node_path.default.join(unpackedBase, "dist") : import_node_path.default.join(appPath, "dist");
  const dataDir = getPersistentDataDir();
  if (!import_node_fs.default.existsSync(serverEntry)) {
    throw new Error(
      `Bundle server non trovato in ${serverEntry}. Esegui prima "npm run build:desktop".`
    );
  }
  let stderrTail = "";
  const child = (0, import_node_child_process.fork)(serverEntry, ["--prod", "--port", String(port)], {
    execPath: process.execPath,
    silent: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      ELECTRON_PRINT_BRIDGE: "1",
      NODE_ENV: "production",
      PORT: String(port),
      NAS_DB_DIR: dataDir,
      STATIC_DIST_DIR: staticDistDir,
      APP_VERSION: import_electron.app.getVersion()
    }
  });
  serverProcess = child;
  child.on("message", (rawMsg) => {
    if (!rawMsg || typeof rawMsg !== "object") return;
    const msg = rawMsg;
    if (msg.type !== "electron-print-job" || !msg.requestId) return;
    const requestId = msg.requestId;
    void executeElectronSilentPrint({
      url: typeof msg.url === "string" ? msg.url : void 0,
      html: typeof msg.html === "string" ? msg.html : void 0,
      printerName: typeof msg.printerName === "string" ? msg.printerName : "",
      copies: typeof msg.copies === "number" ? msg.copies : 1,
      paperFormat: msg.paperFormat === "thermal80mm" ? "thermal80mm" : "a4",
      orientation: msg.orientation === "landscape" ? "landscape" : "portrait"
    }).then((result) => {
      if (child.connected) {
        child.send({ type: "electron-print-result", requestId, ...result });
      }
    }).catch((err) => {
      if (child.connected) {
        child.send({
          type: "electron-print-result",
          requestId,
          ok: false,
          error: err instanceof Error ? err.message : "Errore stampa silenziosa Electron."
        });
      }
    });
  });
  child.stdout?.on("data", (chunk) => {
    const text = String(chunk).trim();
    if (text) console.log(`[RiparaDesk Server] ${text}`);
  });
  child.stderr?.on("data", (chunk) => {
    const text = String(chunk).trim();
    if (text) {
      stderrTail = `${stderrTail}
${text}`.slice(-2e3);
      console.error(`[RiparaDesk Server Error] ${text}`);
    }
  });
  const earlyExitPromise = new Promise((_resolve, reject) => {
    child.once("exit", (code, signal) => {
      if (!isShuttingDown) {
        reject(
          new Error(
            `Il server interno si \xE8 arrestato inattesamente (code=${code}, signal=${signal}). ${stderrTail}`
          )
        );
      }
    });
  });
  const ipcReadyPromise = new Promise((resolve) => {
    const onMessage = (msg) => {
      if (msg && typeof msg === "object" && msg.type === "server-ready") {
        child.off("message", onMessage);
        resolve();
      }
    };
    child.on("message", onMessage);
  });
  await Promise.race([
    Promise.race([ipcReadyPromise, pollServerHealth(port)]),
    earlyExitPromise
  ]);
  return port;
}
async function executeElectronSilentPrint(job) {
  const isThermal = job.paperFormat === "thermal80mm";
  const copies = Math.min(10, Math.max(1, Math.round(job.copies || 1)));
  let tempHtmlPath = null;
  let printWin = null;
  try {
    printWin = new import_electron.BrowserWindow({
      show: false,
      width: isThermal ? 320 : 920,
      height: 1120,
      backgroundColor: "#ffffff",
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    });
    if (job.url) {
      if (!isSameLocalAppOrigin(job.url, activeServerPort)) {
        return { ok: false, error: "Origine URL di stampa non consentita." };
      }
      await printWin.loadURL(job.url);
      const deadline = Date.now() + 9e3;
      while (Date.now() < deadline) {
        if (printWin.isDestroyed()) {
          return { ok: false, error: "Finestra di stampa chiusa inattesamente." };
        }
        const state = await printWin.webContents.executeJavaScript(
          '({ ready: document.documentElement.dataset.electronPrintReady === "true", err: document.documentElement.dataset.electronPrintError || "" })'
        );
        if (state?.err) {
          return { ok: false, error: state.err };
        }
        if (state?.ready) {
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }
    } else if (job.html) {
      tempHtmlPath = import_node_path.default.join(
        import_node_os.default.tmpdir(),
        `riparadesk-print-${Date.now()}-${import_node_crypto.default.randomBytes(6).toString("hex")}.html`
      );
      import_node_fs.default.writeFileSync(tempHtmlPath, job.html, "utf8");
      await printWin.loadFile(tempHtmlPath);
      await new Promise((r) => setTimeout(r, 150));
    } else {
      return { ok: false, error: "Contenuto di stampa mancante." };
    }
    if (!isThermal && job.orientation === "landscape") {
      await printWin.webContents.insertCSS("@page { size: A4 landscape !important; margin: 8mm !important; }");
    }
    const availablePrinters = await printWin.webContents.getPrintersAsync();
    const requested = job.printerName.trim();
    let resolvedDeviceName = requested;
    if (requested) {
      const exact = availablePrinters.find(
        (p) => p.name === requested || p.displayName === requested
      );
      const ciMatch = exact || availablePrinters.find(
        (p) => p.name.toLowerCase() === requested.toLowerCase() || (p.displayName || "").toLowerCase() === requested.toLowerCase()
      );
      if (ciMatch) {
        resolvedDeviceName = ciMatch.name;
      }
    }
    let pageSize = "A4";
    if (isThermal) {
      let measuredHeightPx = 600;
      try {
        const rawH = await printWin.webContents.executeJavaScript(
          "Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0)"
        );
        if (typeof rawH === "number" && Number.isFinite(rawH) && rawH > 80) {
          measuredHeightPx = rawH;
        }
      } catch {
      }
      const heightMicrons = Math.max(
        8e4,
        Math.min(2e6, Math.ceil(measuredHeightPx * 264.583) + 12e3)
      );
      pageSize = { width: 8e4, height: heightMicrons };
    }
    const printOptions = {
      silent: true,
      printBackground: true,
      copies,
      landscape: !isThermal && job.orientation === "landscape",
      pageSize,
      margins: { marginType: "none" },
      ...resolvedDeviceName ? { deviceName: resolvedDeviceName } : {}
    };
    const printResult = await new Promise((resolve) => {
      const safetyTimer = setTimeout(() => {
        resolve({ ok: false, error: "Timeout durante l\u2019invio della stampa alla stampante." });
      }, 2e4);
      printWin.webContents.print(printOptions, (success, failureReason) => {
        clearTimeout(safetyTimer);
        if (success) {
          resolve({ ok: true });
        } else {
          resolve({
            ok: false,
            error: failureReason || "Stampa silenziosa rifiutata dal driver della stampante."
          });
        }
      });
    });
    return {
      ok: printResult.ok,
      printerName: resolvedDeviceName || requested || "Stampante predefinita",
      error: printResult.error
    };
  } finally {
    if (printWin && !printWin.isDestroyed()) {
      printWin.destroy();
    }
    if (tempHtmlPath) {
      try {
        if (import_node_fs.default.existsSync(tempHtmlPath)) import_node_fs.default.unlinkSync(tempHtmlPath);
      } catch {
      }
    }
  }
}
async function stopEmbeddedServer() {
  const proc = serverProcess;
  serverProcess = null;
  if (!proc || proc.killed || proc.exitCode !== null) return;
  await new Promise((resolve) => {
    const forceTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      resolve();
    }, 3e3);
    proc.once("exit", () => {
      clearTimeout(forceTimer);
      resolve();
    });
    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(forceTimer);
      resolve();
    }
  });
}
function normalizeReleaseNotes(raw) {
  if (typeof raw === "string") {
    return raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 500) || void 0;
  }
  if (Array.isArray(raw)) {
    const joined = raw.map((entry) => entry && typeof entry === "object" ? String(entry.note || "") : "").join(" ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    return joined.slice(0, 500) || void 0;
  }
  return void 0;
}
function setupAutoUpdater() {
  if (!import_electron.app.isPackaged) {
    updateFeedConfigured = false;
    broadcastUpdateStatus({
      state: "dev-mode",
      message: "Gli aggiornamenti online automatici sono attivi nella versione Windows installata."
    });
    return;
  }
  import_electron_updater.autoUpdater.autoDownload = false;
  import_electron_updater.autoUpdater.autoInstallOnAppQuit = true;
  const customFeedUrl = sanitizeDesktopUpdateFeedUrl(process.env.DESKTOP_UPDATE_URL);
  if (customFeedUrl) {
    import_electron_updater.autoUpdater.setFeedURL({
      provider: "generic",
      url: customFeedUrl
    });
    updateFeedConfigured = true;
  } else {
    const updateYmlPath = import_node_path.default.join(process.resourcesPath, "app-update.yml");
    updateFeedConfigured = import_node_fs.default.existsSync(updateYmlPath);
  }
  import_electron_updater.autoUpdater.on("checking-for-update", () => {
    broadcastUpdateStatus({
      state: "checking",
      message: "Controllo aggiornamenti online in corso...",
      checkedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  import_electron_updater.autoUpdater.on("update-available", (info) => {
    broadcastUpdateStatus({
      state: "available",
      availableVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      message: `Nuova versione ${info.version} disponibile per il download.`,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  import_electron_updater.autoUpdater.on("update-not-available", () => {
    broadcastUpdateStatus({
      state: "not-available",
      availableVersion: void 0,
      progressPercent: void 0,
      message: `RiparaDesk ${import_electron.app.getVersion()} \xE8 gi\xE0 aggiornato all\u2019ultima versione.`,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  import_electron_updater.autoUpdater.on("download-progress", (progress) => {
    broadcastUpdateStatus({
      state: "downloading",
      progressPercent: Math.round(progress.percent),
      bytesPerSecond: Math.round(progress.bytesPerSecond),
      transferredBytes: progress.transferred,
      totalBytes: progress.total,
      message: `Download aggiornamento in corso (${Math.round(progress.percent)}%)...`
    });
  });
  import_electron_updater.autoUpdater.on("update-downloaded", (info) => {
    broadcastUpdateStatus({
      state: "downloaded",
      availableVersion: info.version,
      progressPercent: 100,
      message: `Versione ${info.version} pronta: riavvia l\u2019app per completare l\u2019aggiornamento.`
    });
  });
  import_electron_updater.autoUpdater.on("error", (err) => {
    broadcastUpdateStatus({
      state: "error",
      message: err instanceof Error ? `Impossibile verificare gli aggiornamenti: ${err.message}` : "Impossibile verificare gli aggiornamenti online.",
      checkedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  if (updateFeedConfigured) {
    setTimeout(() => {
      void import_electron_updater.autoUpdater.checkForUpdates().catch(() => {
      });
    }, 8e3).unref();
    autoCheckTimer = setInterval(() => {
      void import_electron_updater.autoUpdater.checkForUpdates().catch(() => {
      });
    }, AUTO_CHECK_INTERVAL_MS);
    autoCheckTimer.unref();
  }
}
function registerDesktopIpcHandlers() {
  import_electron.ipcMain.handle("desktop:get-info", () => ({
    isDesktop: true,
    version: import_electron.app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: import_electron.app.isPackaged,
    serverPort: activeServerPort,
    dataDir: getPersistentDataDir(),
    updateFeedConfigured,
    updateStatus: currentUpdateStatus
  }));
  import_electron.ipcMain.handle("desktop:check-updates", async () => {
    if (!import_electron.app.isPackaged) {
      return broadcastUpdateStatus({
        state: "dev-mode",
        message: "Modalit\xE0 sviluppo: installa il pacchetto Windows (.exe) per ricevere gli aggiornamenti online.",
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    if (!updateFeedConfigured) {
      return broadcastUpdateStatus({
        state: "error",
        message: "Server di aggiornamento non ancora configurato in electron-builder.yml.",
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    try {
      await import_electron_updater.autoUpdater.checkForUpdates();
      return currentUpdateStatus;
    } catch (err) {
      return broadcastUpdateStatus({
        state: "error",
        message: err instanceof Error ? `Controllo aggiornamenti non riuscito: ${err.message}` : "Controllo aggiornamenti non riuscito.",
        checkedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
  });
  import_electron.ipcMain.handle("desktop:download-update", async () => {
    if (!import_electron.app.isPackaged || !updateFeedConfigured) {
      return { ok: false, error: "Aggiornamenti online non attivi in questa modalit\xE0." };
    }
    try {
      await import_electron_updater.autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Errore durante il download aggiornamento."
      };
    }
  });
  import_electron.ipcMain.handle("desktop:install-update", async () => {
    if (!import_electron.app.isPackaged || currentUpdateStatus.state !== "downloaded") {
      return { ok: false, error: "Nessun aggiornamento scaricato pronto per l\u2019installazione." };
    }
    isShuttingDown = true;
    await stopEmbeddedServer();
    setImmediate(() => {
      import_electron_updater.autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true };
  });
  import_electron.ipcMain.handle("desktop:open-data-folder", async () => {
    const dir = getPersistentDataDir();
    await import_electron.shell.openPath(dir);
    return { ok: true };
  });
}
function buildApplicationMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Apri cartella dati e backup",
          click: () => {
            void import_electron.shell.openPath(getPersistentDataDir());
          }
        },
        { type: "separator" },
        { label: "Esci", role: "quit" }
      ]
    },
    {
      label: "Modifica",
      submenu: [
        { label: "Annulla", role: "undo" },
        { label: "Ripeti", role: "redo" },
        { type: "separator" },
        { label: "Taglia", role: "cut" },
        { label: "Copia", role: "copy" },
        { label: "Incolla", role: "paste" },
        { label: "Seleziona tutto", role: "selectAll" }
      ]
    },
    {
      label: "Visualizza",
      submenu: [
        { label: "Ricarica", role: "reload" },
        { label: "Ingrandisci", role: "zoomIn" },
        { label: "Riduci", role: "zoomOut" },
        { label: "Zoom normale", role: "resetZoom" },
        { type: "separator" },
        { label: "Schermo intero", role: "togglefullscreen" }
      ]
    },
    {
      label: "Aggiornamenti",
      submenu: [
        {
          label: "Controlla aggiornamenti online",
          click: () => {
            if (import_electron.app.isPackaged && updateFeedConfigured) {
              void import_electron_updater.autoUpdater.checkForUpdates().catch(() => {
              });
            } else {
              void import_electron.dialog.showMessageBox({
                type: "info",
                title: "RiparaDesk",
                message: `Versione installata: ${import_electron.app.getVersion()}`,
                detail: "Gli aggiornamenti online automatici sono attivi quando l\u2019app viene compilata con il canale GitHub Releases o server HTTPS."
              });
            }
          }
        },
        {
          label: `Versione ${import_electron.app.getVersion()}`,
          enabled: false
        }
      ]
    }
  ];
  import_electron.Menu.setApplicationMenu(import_electron.Menu.buildFromTemplate(template));
}
function createMainWindow(port) {
  const preloadPath = import_node_path.default.join(import_electron.app.getAppPath(), "dist-electron", "preload.cjs");
  const win = new import_electron.BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: "RiparaDesk - Gestionale Riparazioni Smartphone",
    icon: getAppIconPath(),
    backgroundColor: "#f8fafc",
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true
    }
  });
  win.once("ready-to-show", () => {
    win.maximize();
    win.show();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSameLocalAppOrigin(url, port)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 980,
          height: 760,
          icon: getAppIconPath(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true
          }
        }
      };
    }
    if (isSafeExternalDesktopUrl(url)) {
      void import_electron.shell.openExternal(url);
    }
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, targetUrl) => {
    if (!isSameLocalAppOrigin(targetUrl, port)) {
      event.preventDefault();
      if (isSafeExternalDesktopUrl(targetUrl)) {
        void import_electron.shell.openExternal(targetUrl);
      }
    }
  });
  win.on("closed", () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });
  void win.loadURL(`http://127.0.0.1:${port}`);
  return win;
}
var gotSingleInstanceLock = import_electron.app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  import_electron.app.quit();
} else {
  import_electron.app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  import_electron.app.whenReady().then(async () => {
    buildApplicationMenu();
    registerDesktopIpcHandlers();
    setupAutoUpdater();
    try {
      const port = await startEmbeddedServer();
      mainWindow = createMainWindow(port);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Errore imprevisto durante l\u2019avvio del server interno.";
      import_electron.dialog.showErrorBox("Errore avvio RiparaDesk", message);
      import_electron.app.quit();
    }
  });
  import_electron.app.on("before-quit", async (event) => {
    if (autoCheckTimer) {
      clearInterval(autoCheckTimer);
      autoCheckTimer = null;
    }
    if (!isShuttingDown && serverProcess) {
      event.preventDefault();
      isShuttingDown = true;
      await stopEmbeddedServer();
      import_electron.app.quit();
    }
  });
  import_electron.app.on("window-all-closed", () => {
    import_electron.app.quit();
  });
}
