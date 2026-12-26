import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  Laptop,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  getDesktopBridge,
  type DesktopAppInfo,
  type DesktopUpdateStatus,
} from '../utils/desktopBridge';

export function DesktopAppPanel() {
  const [desktopInfo, setDesktopInfo] = useState<DesktopAppInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<DesktopUpdateStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'check' | 'download' | 'install' | null>(null);
  const [actionError, setActionError] = useState('');

  const loadDesktopInfo = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setDesktopInfo(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const info = await bridge.getInfo();
      setDesktopInfo(info);
      setUpdateStatus(info.updateStatus);
    } catch {
      setDesktopInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDesktopInfo();
    const bridge = getDesktopBridge();
    if (!bridge) return;
    return bridge.onUpdateStatus((next) => {
      setUpdateStatus(next);
    });
  }, [loadDesktopInfo]);

  const handleCheckUpdates = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setBusyAction('check');
    setActionError('');
    try {
      const res = await bridge.checkForUpdates();
      setUpdateStatus(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Controllo aggiornamenti non riuscito.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadUpdate = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setBusyAction('download');
    setActionError('');
    try {
      const res = await bridge.downloadUpdate();
      if (!res.ok && res.error) setActionError(res.error);
    } finally {
      setBusyAction(null);
    }
  };

  const handleInstallUpdate = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    setBusyAction('install');
    setActionError('');
    try {
      const res = await bridge.installUpdate();
      if (!res.ok && res.error) setActionError(res.error);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenDataFolder = async () => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    await bridge.openDataFolder();
  };

  const effectiveStatus = updateStatus ?? desktopInfo?.updateStatus ?? null;

  return (
    <section
      role="tabpanel"
      aria-label="App Windows e Aggiornamenti"
      data-testid="desktop-app-panel"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
            <Laptop className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              App Windows e Aggiornamenti online
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Gestione dell’applicazione desktop Windows, cartella dati locale e aggiornamenti automatici.
            </p>
          </div>
        </div>

        {desktopInfo && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Desktop v{desktopInfo.version}</span>
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Verifica ambiente desktop in corso...</span>
        </div>
      ) : desktopInfo ? (
        <div className="space-y-4">
          {/* Desktop Info Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Versione installata
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                v{desktopInfo.version} ({desktopInfo.platform} {desktopInfo.arch})
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Server locale LAN
              </div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                Attivo sulla porta {desktopInfo.serverPort}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Cartella dati protetta
                </div>
                <div
                  title={desktopInfo.dataDir}
                  className="mt-1 truncate text-xs font-semibold text-slate-800 dark:text-slate-200"
                >
                  {desktopInfo.dataDir}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenDataFolder()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apri</span>
              </button>
            </div>
          </div>

          {/* Online Updater Box */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Aggiornamenti online automatici
                </h4>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {effectiveStatus?.state === 'available' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleDownloadUpdate()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {busyAction === 'download' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Scarica v{effectiveStatus.availableVersion}</span>
                  </button>
                )}

                {effectiveStatus?.state === 'downloaded' && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleInstallUpdate()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {busyAction === 'install' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Riavvia e installa</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="check-desktop-updates-btn"
                  disabled={busyAction !== null || effectiveStatus?.state === 'downloading'}
                  onClick={() => void handleCheckUpdates()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      busyAction === 'check' || effectiveStatus?.state === 'checking'
                        ? 'animate-spin'
                        : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>Controlla aggiornamenti</span>
                </button>
              </div>
            </div>

            {effectiveStatus?.state === 'downloading' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span>Download aggiornamento in corso...</span>
                  <span>{effectiveStatus.progressPercent ?? 0}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full bg-[var(--app-accent)] transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, effectiveStatus.progressPercent ?? 0))}%` }}
                  />
                </div>
              </div>
            )}

            {effectiveStatus?.message && (
              <p className="text-xs text-slate-600 dark:text-slate-300">{effectiveStatus.message}</p>
            )}

            {actionError && (
              <div className="flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/35 p-4 text-xs text-blue-950 dark:text-blue-100 space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Progetto pronto per la compilazione Windows (Setup.exe + Aggiornamenti Online)</span>
            </div>
            <p className="leading-relaxed text-blue-900/90 dark:text-blue-200/90">
              Attualmente stai usando l’app dal browser web. La configurazione completa per Windows Desktop (Electron + installer NSIS + aggiornamenti automatici online) è già integrata nel progetto:
            </p>
            <ol className="list-decimal space-y-1.5 pl-5 leading-relaxed">
              <li>
                <strong>Build automatica su GitHub (consigliata):</strong> pubblica il progetto su GitHub e crea una release/tag (es. <code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">v1.0.0</code>). GitHub Actions compila automaticamente <code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">RiparaDesk-Setup-1.0.0.exe</code> e il file di aggiornamento online.
              </li>
              <li>
                <strong>Compilazione diretta su un PC Windows:</strong> esegui <code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">npm install</code> e poi <code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">npm run dist:win</code> per ottenere il setup nella cartella <code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">release/</code>.
              </li>
              <li>
                <strong>Dati al sicuro e stampanti dirette:</strong> sull’app Windows installata il database SQLite resta al sicuro nella cartella utente (<code className="rounded bg-white/80 dark:bg-slate-900/80 px-1.5 py-0.5 font-mono">%APPDATA%\RiparaDesk\database</code>), tutte le stampanti Windows vengono rilevate in automatico e gli aggiornamenti si scaricano online con un clic.
              </li>
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
