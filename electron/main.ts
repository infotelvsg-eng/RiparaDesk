import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron';
import { fork, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { autoUpdater } from 'electron-updater';
import {
  isSafeExternalDesktopUrl,
  isSameLocalAppOrigin,
  sanitizeDesktopUpdateFeedUrl,
  type DesktopAppInfo,
  type DesktopUpdateStatus,
} from './security';

const PREFERRED_PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const AUTO_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;
let activeServerPort = PREFERRED_PORT;
let isShuttingDown = false;
let autoCheckTimer: NodeJS.Timeout | null = null;
let updateFeedConfigured = false;

let currentUpdateStatus: DesktopUpdateStatus = {
  state: 'idle',
  currentVersion: app.getVersion(),
};

function getPersistentDataDir(): string {
  const customEnv = (process.env.NAS_DB_DIR || '').trim();
  const normalizedEnv = customEnv.replace(/^\.[\\/]/, '').replace(/[\\/]+$/, '');
  const effectiveEnv = normalizedEnv === '00161100' ? '' : customEnv;
  const target = effectiveEnv
    ? path.resolve(effectiveEnv)
    : path.join(app.getPath('userData'), 'database');
  fs.mkdirSync(target, { recursive: true });
  return target;
}

function getAppIconPath(): string | undefined {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(app.getAppPath(), 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
  ];
  return candidates.find((p) => p && fs.existsSync(p));
}

function broadcastUpdateStatus(patch: Partial<DesktopUpdateStatus>): DesktopUpdateStatus {
  currentUpdateStatus = {
    ...currentUpdateStatus,
    ...patch,
    currentVersion: app.getVersion(),
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-status', currentUpdateStatus);
  }
  return currentUpdateStatus;
}

function checkPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.close(() => resolve(true));
      })
      .listen(port, '0.0.0.0');
  });
}

async function resolveDesktopServerPort(): Promise<number> {
  if (await checkPortAvailable(PREFERRED_PORT)) {
    return PREFERRED_PORT;
  }
  for (let candidate = PREFERRED_PORT + 1; candidate <= PREFERRED_PORT + 20; candidate++) {
    if (await checkPortAvailable(candidate)) {
      return candidate;
    }
  }
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '0.0.0.0', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function pollServerHealth(port: number, timeoutMs = 20_000): Promise<void> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      if (isShuttingDown) {
        reject(new Error('Chiusura applicazione in corso.'));
        return;
      }
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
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
      req.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error('Timeout durante l’avvio del server locale RiparaDesk.'));
        } else {
          setTimeout(attempt, 250);
        }
      });
    };
    attempt();
  });
}

async function startEmbeddedServer(): Promise<number> {
  const port = await resolveDesktopServerPort();
  activeServerPort = port;

  const appPath = app.getAppPath();
  const unpackedBase = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked')
    : appPath;
  const serverEntry = fs.existsSync(path.join(unpackedBase, 'dist-electron', 'server.mjs'))
    ? path.join(unpackedBase, 'dist-electron', 'server.mjs')
    : path.join(appPath, 'dist-electron', 'server.mjs');
  const staticDistDir = fs.existsSync(path.join(unpackedBase, 'dist', 'index.html'))
    ? path.join(unpackedBase, 'dist')
    : path.join(appPath, 'dist');
  const dataDir = getPersistentDataDir();

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Bundle server non trovato in ${serverEntry}. Esegui prima "npm run build:desktop".`
    );
  }

  let stderrTail = '';

  const child = fork(serverEntry, ['--prod', '--port', String(port)], {
    execPath: process.execPath,
    silent: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      ELECTRON_PRINT_BRIDGE: '1',
      NODE_ENV: 'production',
      PORT: String(port),
      NAS_DB_DIR: dataDir,
      STATIC_DIST_DIR: staticDistDir,
      APP_VERSION: app.getVersion(),
    },
  });

  serverProcess = child;

  child.on('message', (rawMsg: unknown) => {
    if (!rawMsg || typeof rawMsg !== 'object') return;
    const msg = rawMsg as {
      type?: string;
      requestId?: string;
      url?: string;
      html?: string;
      printerName?: string;
      copies?: number;
      paperFormat?: 'a4' | 'thermal80mm';
      orientation?: 'portrait' | 'landscape';
    };
    if (msg.type !== 'electron-print-job' || !msg.requestId) return;
    const requestId = msg.requestId;
    void executeElectronSilentPrint({
      url: typeof msg.url === 'string' ? msg.url : undefined,
      html: typeof msg.html === 'string' ? msg.html : undefined,
      printerName: typeof msg.printerName === 'string' ? msg.printerName : '',
      copies: typeof msg.copies === 'number' ? msg.copies : 1,
      paperFormat: msg.paperFormat === 'thermal80mm' ? 'thermal80mm' : 'a4',
      orientation: msg.orientation === 'landscape' ? 'landscape' : 'portrait',
    })
      .then((result) => {
        if (child.connected) {
          child.send({ type: 'electron-print-result', requestId, ...result });
        }
      })
      .catch((err) => {
        if (child.connected) {
          child.send({
            type: 'electron-print-result',
            requestId,
            ok: false,
            error: err instanceof Error ? err.message : 'Errore stampa silenziosa Electron.',
          });
        }
      });
  });

  child.stdout?.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) console.log(`[RiparaDesk Server] ${text}`);
  });

  child.stderr?.on('data', (chunk) => {
    const text = String(chunk).trim();
    if (text) {
      stderrTail = `${stderrTail}\n${text}`.slice(-2000);
      console.error(`[RiparaDesk Server Error] ${text}`);
    }
  });

  const earlyExitPromise = new Promise<never>((_resolve, reject) => {
    child.once('exit', (code, signal) => {
      if (!isShuttingDown) {
        reject(
          new Error(
            `Il server interno si è arrestato inattesamente (code=${code}, signal=${signal}). ${stderrTail}`
          )
        );
      }
    });
  });

  const ipcReadyPromise = new Promise<void>((resolve) => {
    const onMessage = (msg: unknown) => {
      if (msg && typeof msg === 'object' && (msg as { type?: string }).type === 'server-ready') {
        child.off('message', onMessage);
        resolve();
      }
    };
    child.on('message', onMessage);
  });

  await Promise.race([
    Promise.race([ipcReadyPromise, pollServerHealth(port)]),
    earlyExitPromise,
  ]);

  return port;
}

async function executeElectronSilentPrint(job: {
  url?: string;
  html?: string;
  printerName: string;
  copies: number;
  paperFormat: 'a4' | 'thermal80mm';
  orientation: 'portrait' | 'landscape';
}): Promise<{ ok: boolean; printerName?: string; error?: string }> {
  const isThermal = job.paperFormat === 'thermal80mm';
  const copies = Math.min(10, Math.max(1, Math.round(job.copies || 1)));
  let tempHtmlPath: string | null = null;
  let printWin: BrowserWindow | null = null;

  try {
    printWin = new BrowserWindow({
      show: false,
      width: isThermal ? 320 : 920,
      height: 1120,
      backgroundColor: '#ffffff',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });

    if (job.url) {
      if (!isSameLocalAppOrigin(job.url, activeServerPort)) {
        return { ok: false, error: 'Origine URL di stampa non consentita.' };
      }
      await printWin.loadURL(job.url);

      // Wait for React receipt, logo/signatures, fonts, and A4 auto-fit to finish
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        if (printWin.isDestroyed()) {
          return { ok: false, error: 'Finestra di stampa chiusa inattesamente.' };
        }
        const state = (await printWin.webContents.executeJavaScript(
          '({ ready: document.documentElement.dataset.electronPrintReady === "true", err: document.documentElement.dataset.electronPrintError || "" })'
        )) as { ready?: boolean; err?: string };
        if (state?.err) {
          return { ok: false, error: state.err };
        }
        if (state?.ready) {
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }
    } else if (job.html) {
      tempHtmlPath = path.join(
        os.tmpdir(),
        `riparadesk-print-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.html`
      );
      fs.writeFileSync(tempHtmlPath, job.html, 'utf8');
      await printWin.loadFile(tempHtmlPath);
      await new Promise((r) => setTimeout(r, 150));
    } else {
      return { ok: false, error: 'Contenuto di stampa mancante.' };
    }

    if (!isThermal && job.orientation === 'landscape') {
      await printWin.webContents.insertCSS('@page { size: A4 landscape !important; margin: 8mm !important; }');
    }

    const availablePrinters = await printWin.webContents.getPrintersAsync();
    const requested = job.printerName.trim();
    let resolvedDeviceName = requested;
    if (requested) {
      const exact = availablePrinters.find(
        (p) => p.name === requested || p.displayName === requested
      );
      const ciMatch =
        exact ||
        availablePrinters.find(
          (p) =>
            p.name.toLowerCase() === requested.toLowerCase() ||
            (p.displayName || '').toLowerCase() === requested.toLowerCase()
        );
      if (ciMatch) {
        resolvedDeviceName = ciMatch.name;
      }
    }

    let pageSize: Electron.WebContentsPrintOptions['pageSize'] = 'A4';
    if (isThermal) {
      let measuredHeightPx = 600;
      try {
        const rawH = await printWin.webContents.executeJavaScript(
          'Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0)'
        );
        if (typeof rawH === 'number' && Number.isFinite(rawH) && rawH > 80) {
          measuredHeightPx = rawH;
        }
      } catch {
        // fallback to default thermal height
      }
      // Convert CSS pixels (96 DPI) to microns (1 px = 264.583 microns) + small bottom margin
      const heightMicrons = Math.max(
        80_000,
        Math.min(2_000_000, Math.ceil(measuredHeightPx * 264.583) + 12_000)
      );
      pageSize = { width: 80_000, height: heightMicrons };
    }

    const printOptions: Electron.WebContentsPrintOptions = {
      silent: true,
      printBackground: true,
      copies,
      landscape: !isThermal && job.orientation === 'landscape',
      pageSize,
      margins: { marginType: 'none' },
      ...(resolvedDeviceName ? { deviceName: resolvedDeviceName } : {}),
    };

    const printResult = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const safetyTimer = setTimeout(() => {
        resolve({ ok: false, error: 'Timeout durante l’invio della stampa alla stampante.' });
      }, 20_000);

      printWin!.webContents.print(printOptions, (success, failureReason) => {
        clearTimeout(safetyTimer);
        if (success) {
          resolve({ ok: true });
        } else {
          resolve({
            ok: false,
            error: failureReason || 'Stampa silenziosa rifiutata dal driver della stampante.',
          });
        }
      });
    });

    return {
      ok: printResult.ok,
      printerName: resolvedDeviceName || requested || 'Stampante predefinita',
      error: printResult.error,
    };
  } finally {
    if (printWin && !printWin.isDestroyed()) {
      printWin.destroy();
    }
    if (tempHtmlPath) {
      try {
        if (fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath);
      } catch {
        // ignore temp cleanup failure
      }
    }
  }
}

async function stopEmbeddedServer(): Promise<void> {
  const proc = serverProcess;
  serverProcess = null;
  if (!proc || proc.killed || proc.exitCode !== null) return;

  await new Promise<void>((resolve) => {
    const forceTimer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 3000);

    proc.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });

    try {
      proc.kill('SIGTERM');
    } catch {
      clearTimeout(forceTimer);
      resolve();
    }
  });
}

function normalizeReleaseNotes(raw: unknown): string | undefined {
  if (typeof raw === 'string') {
    return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500) || undefined;
  }
  if (Array.isArray(raw)) {
    const joined = raw
      .map((entry) => (entry && typeof entry === 'object' ? String((entry as { note?: string }).note || '') : ''))
      .join(' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return joined.slice(0, 500) || undefined;
  }
  return undefined;
}

function setupAutoUpdater(): void {
  if (!app.isPackaged) {
    updateFeedConfigured = false;
    broadcastUpdateStatus({
      state: 'dev-mode',
      message: 'Gli aggiornamenti online automatici sono attivi nella versione Windows installata.',
    });
    return;
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  const customFeedUrl = sanitizeDesktopUpdateFeedUrl(process.env.DESKTOP_UPDATE_URL);
  if (customFeedUrl) {
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: customFeedUrl,
    });
    updateFeedConfigured = true;
  } else {
    // electron-builder generates app-update.yml inside resources/ when publish is configured
    const updateYmlPath = path.join(process.resourcesPath, 'app-update.yml');
    updateFeedConfigured = fs.existsSync(updateYmlPath);
  }

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateStatus({
      state: 'checking',
      message: 'Controllo aggiornamenti online in corso...',
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastUpdateStatus({
      state: 'available',
      availableVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      message: `Nuova versione ${info.version} disponibile per il download.`,
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-not-available', () => {
    broadcastUpdateStatus({
      state: 'not-available',
      availableVersion: undefined,
      progressPercent: undefined,
      message: `RiparaDesk ${app.getVersion()} è già aggiornato all’ultima versione.`,
      checkedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastUpdateStatus({
      state: 'downloading',
      progressPercent: Math.round(progress.percent),
      bytesPerSecond: Math.round(progress.bytesPerSecond),
      transferredBytes: progress.transferred,
      totalBytes: progress.total,
      message: `Download aggiornamento in corso (${Math.round(progress.percent)}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcastUpdateStatus({
      state: 'downloaded',
      availableVersion: info.version,
      progressPercent: 100,
      message: `Versione ${info.version} pronta: riavvia l’app per completare l’aggiornamento.`,
    });
  });

  autoUpdater.on('error', (err) => {
    broadcastUpdateStatus({
      state: 'error',
      message:
        err instanceof Error
          ? `Impossibile verificare gli aggiornamenti: ${err.message}`
          : 'Impossibile verificare gli aggiornamenti online.',
      checkedAt: new Date().toISOString(),
    });
  });

  if (updateFeedConfigured) {
    setTimeout(() => {
      void autoUpdater.checkForUpdates().catch(() => {});
    }, 8000).unref();

    autoCheckTimer = setInterval(() => {
      void autoUpdater.checkForUpdates().catch(() => {});
    }, AUTO_CHECK_INTERVAL_MS);
    autoCheckTimer.unref();
  }
}

function registerDesktopIpcHandlers(): void {
  ipcMain.handle('desktop:get-info', (): DesktopAppInfo => ({
    isDesktop: true,
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    serverPort: activeServerPort,
    dataDir: getPersistentDataDir(),
    updateFeedConfigured,
    updateStatus: currentUpdateStatus,
  }));

  ipcMain.handle('desktop:check-updates', async (): Promise<DesktopUpdateStatus> => {
    if (!app.isPackaged) {
      return broadcastUpdateStatus({
        state: 'dev-mode',
        message: 'Modalità sviluppo: installa il pacchetto Windows (.exe) per ricevere gli aggiornamenti online.',
        checkedAt: new Date().toISOString(),
      });
    }
    if (!updateFeedConfigured) {
      return broadcastUpdateStatus({
        state: 'error',
        message: 'Server di aggiornamento non ancora configurato in electron-builder.yml.',
        checkedAt: new Date().toISOString(),
      });
    }
    try {
      await autoUpdater.checkForUpdates();
      return currentUpdateStatus;
    } catch (err) {
      return broadcastUpdateStatus({
        state: 'error',
        message:
          err instanceof Error
            ? `Controllo aggiornamenti non riuscito: ${err.message}`
            : 'Controllo aggiornamenti non riuscito.',
        checkedAt: new Date().toISOString(),
      });
    }
  });

  ipcMain.handle('desktop:download-update', async () => {
    if (!app.isPackaged || !updateFeedConfigured) {
      return { ok: false, error: 'Aggiornamenti online non attivi in questa modalità.' };
    }
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Errore durante il download aggiornamento.',
      };
    }
  });

  ipcMain.handle('desktop:install-update', async () => {
    if (!app.isPackaged || currentUpdateStatus.state !== 'downloaded') {
      return { ok: false, error: 'Nessun aggiornamento scaricato pronto per l’installazione.' };
    }
    isShuttingDown = true;
    await stopEmbeddedServer();
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
    return { ok: true };
  });

  ipcMain.handle('desktop:open-data-folder', async () => {
    const dir = getPersistentDataDir();
    await shell.openPath(dir);
    return { ok: true };
  });
}

function buildApplicationMenu(): void {
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Apri cartella dati e backup',
          click: () => {
            void shell.openPath(getPersistentDataDir());
          },
        },
        { type: 'separator' },
        { label: 'Esci', role: 'quit' },
      ],
    },
    {
      label: 'Modifica',
      submenu: [
        { label: 'Annulla', role: 'undo' },
        { label: 'Ripeti', role: 'redo' },
        { type: 'separator' },
        { label: 'Taglia', role: 'cut' },
        { label: 'Copia', role: 'copy' },
        { label: 'Incolla', role: 'paste' },
        { label: 'Seleziona tutto', role: 'selectAll' },
      ],
    },
    {
      label: 'Visualizza',
      submenu: [
        { label: 'Ricarica', role: 'reload' },
        { label: 'Ingrandisci', role: 'zoomIn' },
        { label: 'Riduci', role: 'zoomOut' },
        { label: 'Zoom normale', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Schermo intero', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Aggiornamenti',
      submenu: [
        {
          label: 'Controlla aggiornamenti online',
          click: () => {
            if (app.isPackaged && updateFeedConfigured) {
              void autoUpdater.checkForUpdates().catch(() => {});
            } else {
              void dialog.showMessageBox({
                type: 'info',
                title: 'RiparaDesk',
                message: `Versione installata: ${app.getVersion()}`,
                detail:
                  'Gli aggiornamenti online automatici sono attivi quando l’app viene compilata con il canale GitHub Releases o server HTTPS.',
              });
            }
          },
        },
        {
          label: `Versione ${app.getVersion()}`,
          enabled: false,
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(port: number): BrowserWindow {
  const preloadPath = path.join(app.getAppPath(), 'dist-electron', 'preload.cjs');
  const win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'RiparaDesk - Gestionale Riparazioni Smartphone',
    icon: getAppIconPath(),
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
    },
  });

  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // Security: allow only same-origin popups (standalone print / OAuth callback); open HTTPS links externally
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSameLocalAppOrigin(url, port)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 980,
          height: 760,
          icon: getAppIconPath(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
          },
        },
      };
    }
    if (isSafeExternalDesktopUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Security: keep the main window strictly confined to the local RiparaDesk server origin
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isSameLocalAppOrigin(targetUrl, port)) {
      event.preventDefault();
      if (isSafeExternalDesktopUrl(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  void win.loadURL(`http://127.0.0.1:${port}`);
  return win;
}

// Single-instance lock: prevent duplicate servers on the same Windows PC
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildApplicationMenu();
    registerDesktopIpcHandlers();
    setupAutoUpdater();

    try {
      const port = await startEmbeddedServer();
      mainWindow = createMainWindow(port);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore imprevisto durante l’avvio del server interno.';
      dialog.showErrorBox('Errore avvio RiparaDesk', message);
      app.quit();
    }
  });

  app.on('before-quit', async (event) => {
    if (autoCheckTimer) {
      clearInterval(autoCheckTimer);
      autoCheckTimer = null;
    }
    if (!isShuttingDown && serverProcess) {
      event.preventDefault();
      isShuttingDown = true;
      await stopEmbeddedServer();
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
