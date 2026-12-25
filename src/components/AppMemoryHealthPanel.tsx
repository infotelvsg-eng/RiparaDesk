import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Database,
  Eraser,
  FileImage,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { formatSafeItalianDateTime } from '../../shared/logic';
import type {
  AppIntegrityReport,
  AppMaintenanceActionResult,
  AppMaintenanceStatus,
} from '../../shared/types';
import { api } from '../utils/api';

interface AppMemoryHealthPanelProps {
  onRefreshWorkspace?: () => Promise<void>;
  onRefreshBackupInfo?: () => Promise<void>;
  onFeedback?: (message: string) => void;
  onError?: (message: string) => void;
}

interface BrowserCacheMetrics {
  cacheStorageBuckets: number;
  sessionStorageItems: number;
  localStorageItems: number;
  estimatedBrowserBytes: number | null;
}

type BusyAction =
  | null
  | 'load'
  | 'clear-cache'
  | 'optimize-db'
  | 'clean-orphans'
  | 'integrity-check'
  | 'sync-workspace'
  | 'full-health-check';

const PRESERVED_LOCAL_STORAGE_KEYS = new Set<string>(['riparadesk_sidebar_collapsed']);

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function readBrowserCacheMetrics(): Promise<BrowserCacheMetrics> {
  let cacheStorageBuckets = 0;
  let sessionStorageItems = 0;
  let localStorageItems = 0;
  let estimatedBrowserBytes: number | null = null;

  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches?.keys) {
      const keys = await window.caches.keys();
      cacheStorageBuckets = keys.length;
    }
  } catch {
    cacheStorageBuckets = 0;
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      sessionStorageItems = window.sessionStorage.length;
    }
  } catch {
    sessionStorageItems = 0;
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorageItems = window.localStorage.length;
    }
  } catch {
    localStorageItems = 0;
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number' && Number.isFinite(est.usage)) {
        estimatedBrowserBytes = est.usage;
      }
    }
  } catch {
    estimatedBrowserBytes = null;
  }

  return {
    cacheStorageBuckets,
    sessionStorageItems,
    localStorageItems,
    estimatedBrowserBytes,
  };
}

/**
 * Safely clears only ephemeral browser caches without touching active authentication
 * (stored in memory), user preferences, or any server-persisted database records.
 */
async function clearBrowserCachesSafely(): Promise<{
  deletedCacheBuckets: number;
  clearedSessionItems: number;
  clearedTempLocalItems: number;
}> {
  let deletedCacheBuckets = 0;
  let clearedSessionItems = 0;
  let clearedTempLocalItems = 0;

  try {
    if (typeof window !== 'undefined' && 'caches' in window && window.caches?.keys) {
      const names = await window.caches.keys();
      for (const name of names) {
        const deleted = await window.caches.delete(name);
        if (deleted) deletedCacheBuckets += 1;
      }
    }
  } catch {
    // Ignore restricted CacheStorage contexts
  }

  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      clearedSessionItems = window.sessionStorage.length;
      window.sessionStorage.clear();
    }
  } catch {
    // Ignore storage access errors
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (!key || PRESERVED_LOCAL_STORAGE_KEYS.has(key)) continue;
        // Remove only temporary/cache entries if any exist, never touching user settings
        if (key.includes('cache') || key.includes('tmp') || key.includes('temp')) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        window.localStorage.removeItem(key);
        clearedTempLocalItems += 1;
      }
    }
  } catch {
    // Ignore storage access errors
  }

  return {
    deletedCacheBuckets,
    clearedSessionItems,
    clearedTempLocalItems,
  };
}

export function AppMemoryHealthPanel({
  onRefreshWorkspace,
  onRefreshBackupInfo,
  onFeedback,
  onError,
}: AppMemoryHealthPanelProps) {
  const [status, setStatus] = useState<AppMaintenanceStatus | null>(null);
  const [browserMetrics, setBrowserMetrics] = useState<BrowserCacheMetrics>({
    cacheStorageBuckets: 0,
    sessionStorageItems: 0,
    localStorageItems: 0,
    estimatedBrowserBytes: null,
  });
  const [busyAction, setBusyAction] = useState<BusyAction>('load');
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    title: string;
    summary: string;
    timestamp: string;
    integrity?: AppIntegrityReport;
  } | null>(null);
  const [localError, setLocalError] = useState('');

  const loadMetrics = useCallback(async () => {
    setBusyAction('load');
    setLocalError('');
    try {
      const [serverStatus, clientStats] = await Promise.all([
        api.getMaintenanceStatus(),
        readBrowserCacheMetrics(),
      ]);
      setStatus(serverStatus);
      setBrowserMetrics(clientStats);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossibile leggere lo stato della memoria dell’app.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  }, [onError]);

  useEffect(() => {
    void loadMetrics();
  }, [loadMetrics]);

  const applyActionResult = useCallback(
    (title: string, res: AppMaintenanceActionResult, extraNote?: string) => {
      setStatus(res.status);
      const summary = extraNote ? `${res.summary} ${extraNote}` : res.summary;
      setLastResult({
        ok: res.ok,
        title,
        summary,
        timestamp: new Date().toISOString(),
        integrity: res.details.integrity,
      });
      onFeedback?.(summary);
    },
    [onFeedback]
  );

  const handleClearCache = async () => {
    setBusyAction('clear-cache');
    setLocalError('');
    onError?.('');
    try {
      const browserCleared = await clearBrowserCachesSafely();
      const serverRes = await api.clearAppCache();
      if (onRefreshWorkspace) {
        await onRefreshWorkspace();
      }
      setBrowserMetrics(await readBrowserCacheMetrics());
      const browserTotal =
        browserCleared.deletedCacheBuckets +
        browserCleared.clearedSessionItems +
        browserCleared.clearedTempLocalItems;
      const browserNote =
        browserTotal > 0
          ? `Cache locale browser azzerata (${browserTotal} elementi temporanei rimossi) e dati riallineati.`
          : 'Cache locale browser verificata e dati riallineati dal server.';
      applyActionResult('Svuotamento cache completato', serverRes, browserNote);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore durante lo svuotamento della cache.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleOptimizeDb = async () => {
    setBusyAction('optimize-db');
    setLocalError('');
    onError?.('');
    try {
      const res = await api.optimizeDatabase();
      if (onRefreshBackupInfo) {
        await onRefreshBackupInfo();
      }
      applyActionResult('Ottimizzazione database completata', res);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore durante l’ottimizzazione del database.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanOrphans = async () => {
    setBusyAction('clean-orphans');
    setLocalError('');
    onError?.('');
    try {
      const res = await api.cleanOrphanMedia();
      const removedExpired =
        (res.details.expiredAppointmentsRemoved || 0) +
        (res.details.expiredOrdersRemoved || 0) +
        (res.details.expiredRemindersRemoved || 0);
      if (removedExpired > 0 && onRefreshWorkspace) {
        await onRefreshWorkspace();
      } else if (onRefreshBackupInfo) {
        await onRefreshBackupInfo();
      }
      applyActionResult('Pulizia allegati orfani e scadenze', res);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore durante la pulizia degli allegati orfani.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleIntegrityCheck = async () => {
    setBusyAction('integrity-check');
    setLocalError('');
    onError?.('');
    try {
      const res = await api.runIntegrityCheck();
      applyActionResult('Verifica integrità completata', res);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore durante la verifica integrità del database.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncWorkspace = async () => {
    setBusyAction('sync-workspace');
    setLocalError('');
    onError?.('');
    try {
      if (onRefreshWorkspace) {
        await onRefreshWorkspace();
      }
      const [serverStatus, clientStats] = await Promise.all([
        api.getMaintenanceStatus(),
        readBrowserCacheMetrics(),
      ]);
      setStatus(serverStatus);
      setBrowserMetrics(clientStats);
      const summary =
        'Dati locali ricaricati e sincronizzati con il database del server senza uscire dalla sessione.';
      setLastResult({
        ok: true,
        title: 'Sincronizzazione completata',
        summary,
        timestamp: new Date().toISOString(),
      });
      onFeedback?.(summary);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Impossibile sincronizzare i dati con il server.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFullHealthCheck = async () => {
    setBusyAction('full-health-check');
    setLocalError('');
    onError?.('');
    try {
      await clearBrowserCachesSafely();
      const res = await api.runFullHealthCheck();
      if (onRefreshWorkspace) {
        await onRefreshWorkspace();
      } else if (onRefreshBackupInfo) {
        await onRefreshBackupInfo();
      }
      setBrowserMetrics(await readBrowserCacheMetrics());
      applyActionResult('Manutenzione completa eseguita', res);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Errore durante la manutenzione completa dell’app.';
      setLocalError(msg);
      onError?.(msg);
    } finally {
      setBusyAction(null);
    }
  };

  const isBusy = busyAction !== null;
  const hasOrphans = (status?.media.orphanFiles ?? 0) > 0;
  const hasMissingMedia = (status?.media.missingReferences ?? 0) > 0;
  const hasReclaimableDb = (status?.database.reclaimableBytes ?? 0) > 32 * 1024;

  return (
    <section
      role="tabpanel"
      aria-label="Gestione memoria e salute dell'app"
      data-testid="memory-health-panel"
      className="space-y-5"
    >
      {/* Top Header & One-Click Recommended Maintenance */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Gestione memoria e salute dell’app
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Svuota la cache dell’app, compatta il database SQLite, libera allegati non più usati
                e verifica l’integrità dei dati. Tutte le operazioni sono sicure e preservano il 100%
                di schede, clienti, preventivi e impostazioni.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Operazioni non distruttive · Nessun dato perso
                </span>
                {status?.lastMaintenanceAt && (
                  <span className="text-slate-500 dark:text-slate-400">
                    Ultima manutenzione: {formatSafeItalianDateTime(status.lastMaintenanceAt)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void loadMetrics()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busyAction === 'load' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Aggiorna analisi</span>
            </button>

            <button
              type="button"
              data-testid="btn-full-health-check"
              disabled={isBusy}
              onClick={() => void handleFullHealthCheck()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
            >
              {busyAction === 'full-health-check' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Esegui manutenzione completa</span>
            </button>
          </div>
        </div>

        {localError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{localError}</span>
          </div>
        )}

        {lastResult && (
          <div
            data-testid="maintenance-last-result"
            role="status"
            className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
              lastResult.ok
                ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200'
            }`}
          >
            {lastResult.ok ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{lastResult.title}</p>
                <span className="text-[11px] opacity-75">
                  {formatSafeItalianDateTime(lastResult.timestamp)}
                </span>
              </div>
              <p className="mt-0.5 leading-relaxed">{lastResult.summary}</p>
            </div>
          </div>
        )}
      </div>

      {/* Real Storage & Memory Breakdown */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div
          data-testid="memory-stat-db"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Database SQLite
            </span>
            <Database className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {status ? formatBytes(status.database.totalBytes) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {status ? `${status.records.total} record salvati` : 'Analisi in corso...'}
          </p>
          {status && (
            <p
              className={`mt-1.5 text-[11px] font-medium ${
                hasReclaimableDb
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {hasReclaimableDb
                ? `Compattabile (~${formatBytes(status.database.reclaimableBytes)})`
                : 'Compatto e veloce'}
            </p>
          )}
        </div>

        <div
          data-testid="memory-stat-media"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Allegati e Foto
            </span>
            <FileImage className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {status ? formatBytes(status.media.totalBytes) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {status
              ? `${status.media.totalFiles} file (${status.media.referencedFiles} collegati)`
              : 'Analisi in corso...'}
          </p>
          {status && (
            <p
              className={`mt-1.5 text-[11px] font-medium ${
                hasOrphans || hasMissingMedia
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {hasOrphans
                ? `${status.media.orphanFiles} file orfani (${formatBytes(status.media.orphanBytes)})`
                : hasMissingMedia
                  ? `${status.media.missingReferences} riferimenti mancanti`
                  : 'Archivio allegati pulito'}
            </p>
          )}
        </div>

        <div
          data-testid="memory-stat-backups"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Backup Archiviati
            </span>
            <Archive className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {status ? formatBytes(status.backups.totalBytes) : '—'}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {status
              ? `${status.backups.count} copie .db in cartella backup`
              : 'Analisi in corso...'}
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Rotazione automatica attiva
          </p>
        </div>

        <div
          data-testid="memory-stat-cache"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Cache e Temporanei
            </span>
            <HardDrive className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {browserMetrics.estimatedBrowserBytes !== null
              ? formatBytes(browserMetrics.estimatedBrowserBytes)
              : `${browserMetrics.cacheStorageBuckets + browserMetrics.sessionStorageItems} voci`}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {browserMetrics.cacheStorageBuckets} cache browser · {status?.tempSessionsCount ?? 0}{' '}
            sessioni QR/stampa
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            Svuotabile in sicurezza
          </p>
        </div>
      </div>

      {/* Individual Maintenance Actions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 1. Svuota cache dell'app (senza perdere dati) */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                <Eraser className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Svuota cache dell’app (senza perdere dati)
              </h4>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Elimina file temporanei del browser, svuota le sessioni QR/stampa scadute sul server e
              ricarica subito i dati freschi dal database. Non chiude il login e non tocca alcuna
              scheda, cliente, preventivo o impostazione.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              data-testid="btn-clear-app-cache"
              disabled={isBusy}
              onClick={() => void handleClearCache()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-accent)] bg-transparent px-3.5 py-2 text-xs font-semibold text-[var(--app-accent)] transition-colors hover:bg-[var(--app-accent-soft)] disabled:opacity-50"
            >
              {busyAction === 'clear-cache' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Svuota cache ora</span>
            </button>
          </div>
        </div>

        {/* 2. Ottimizza e compatta database (VACUUM) */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                <Zap className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Ottimizza e compatta database
              </h4>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Esegue la compattazione SQLite (<span className="font-medium">VACUUM</span>), consolida
              il registro WAL e aggiorna gli indici interni per recuperare spazio rimasto da schede
              modificate o eliminate e mantenere ricerche e liste reattive.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              data-testid="btn-optimize-db"
              disabled={isBusy}
              onClick={() => void handleOptimizeDb()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] disabled:opacity-50"
            >
              {busyAction === 'optimize-db' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Compatta e ottimizza DB</span>
            </button>
          </div>
        </div>

        {/* 3. Pulisci allegati orfani e scadenze */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pulisci allegati orfani e scadenze
              </h4>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Rimuove solo le foto o i PDF rimasti su disco senza più alcuna scheda o profilo
              collegato e archivia eventuali appuntamenti, promemoria o ordini già scaduti. Tutti
              gli allegati attivi rimangono intatti.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              data-testid="btn-clean-orphans"
              disabled={isBusy}
              onClick={() => void handleCleanOrphans()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] disabled:opacity-50"
            >
              {busyAction === 'clean-orphans' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {hasOrphans
                  ? `Libera ${status?.media.orphanFiles} file orfani`
                  : 'Controlla e pulisci orfani'}
              </span>
            </button>
          </div>
        </div>

        {/* 4. Verifica integrità database e allegati */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Verifica integrità database e allegati
              </h4>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Esegue un controllo diagnostico completo sulla struttura del file{' '}
              <span className="font-medium">gestionale.db</span> e verifica che ogni foto, firma,
              logo e PDF referenziato dalle schede sia presente e leggibile su disco.
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              data-testid="btn-integrity-check"
              disabled={isBusy}
              onClick={() => void handleIntegrityCheck()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] disabled:opacity-50"
            >
              {busyAction === 'integrity-check' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Avvia verifica integrità</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5. Ricarica e sincronizza memoria postazione + Dettaglio record */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Ricarica e sincronizza memoria della postazione
            </h4>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Utile se questa postazione è rimasta aperta a lungo o dopo una breve interruzione di
              rete: riallinea immediatamente schede, clienti, ordini e preventivi con il server.
            </p>
          </div>
          <button
            type="button"
            data-testid="btn-sync-workspace"
            disabled={isBusy}
            onClick={() => void handleSyncWorkspace()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] disabled:opacity-50"
          >
            {busyAction === 'sync-workspace' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Sincronizza dati ora</span>
          </button>
        </div>

        {status && (
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 sm:grid-cols-6">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Schede</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.repairs}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Clienti</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.customers}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Ricambi/Ordini</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.spares}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Appuntamenti</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.appointments}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Promemoria</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.reminders}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 text-center">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Operatori</p>
              <p className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {status.records.operators}
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
