import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  X,
} from 'lucide-react';
import type { BrowseFoldersResult } from '../../shared/types';
import { api } from '../utils/api';

interface FolderBrowserModalProps {
  open: boolean;
  initialPath?: string;
  onSelect: (folderPath: string) => void;
  onClose: () => void;
}

export function FolderBrowserModal({
  open,
  initialPath,
  onSelect,
  onClose,
}: FolderBrowserModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<BrowseFoldersResult | null>(null);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [pickingNative, setPickingNative] = useState(false);

  const loadDirectory = useCallback(async (dir?: string) => {
    setLoading(true);
    setError('');
    try {
      const result = await api.browseBackupFolders(dir);
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossibile esplorare le cartelle del server.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const initialPathRef = useRef(initialPath);
  initialPathRef.current = initialPath;

  useEffect(() => {
    if (!open) return;
    setNewFolderName('');
    setShowNewFolderInput(false);
    setError('');
    void loadDirectory(initialPathRef.current);
  }, [open, loadDirectory]);

  if (!open) return null;

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.currentPath || !newFolderName.trim()) return;
    setCreatingFolder(true);
    setError('');
    try {
      const created = await api.createBackupSubfolder({
        parentDir: data.currentPath,
        name: newFolderName.trim(),
      });
      setNewFolderName('');
      setShowNewFolderInput(false);
      await loadDirectory(created.path);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossibile creare la nuova cartella.'
      );
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleOpenNativePicker = async () => {
    setPickingNative(true);
    setError('');
    try {
      const res = await api.pickBackupFolder();
      if (res.supported && !res.cancelled && res.path) {
        onSelect(res.path);
      } else if (!res.supported) {
        setError(
          'Esplora file nativo non disponibile su questa postazione: seleziona la cartella qui sotto.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossibile aprire Esplora file di sistema.'
      );
    } finally {
      setPickingNative(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-browser-title"
      data-testid="folder-browser-modal"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
              <FolderOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="folder-browser-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Esplora risorse — Seleziona cartella salvataggio
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scegli o crea la cartella in cui salvare automaticamente i backup del database SQLite (.db).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi esplora cartelle"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Current Path Bar + Quick Actions */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/60">
          <button
            type="button"
            disabled={loading || !data?.parentPath}
            onClick={() => data?.parentPath && void loadDirectory(data.parentPath)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            title="Vai alla cartella superiore"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Su</span>
          </button>

          <div
            data-testid="folder-browser-current-path"
            className="min-w-0 flex-1 truncate rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            title={data?.currentPath || ''}
          >
            {data?.currentPath || 'Caricamento...'}
          </div>

          <button
            type="button"
            data-testid="folder-browser-new-folder-toggle"
            disabled={loading || !data?.currentPath}
            onClick={() => setShowNewFolderInput((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FolderPlus className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Nuova cartella</span>
          </button>

          {data?.nativePickerAvailable && (
            <button
              type="button"
              disabled={pickingNative}
              onClick={() => void handleOpenNativePicker()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-accent)]/40 bg-[var(--app-accent-soft)]/50 px-2.5 py-1.5 text-xs font-semibold text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] disabled:opacity-50"
            >
              <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{pickingNative ? 'Apertura...' : 'Apri Esplora file PC'}</span>
            </button>
          )}
        </div>

        {/* Inline New Folder Form */}
        {showNewFolderInput && (
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-blue-50/60 px-5 py-2.5 dark:border-slate-800 dark:bg-slate-800/80"
          >
            <label htmlFor="new-backup-folder-name" className="sr-only">
              Nome nuova cartella
            </label>
            <input
              id="new-backup-folder-name"
              data-testid="folder-browser-new-folder-input"
              type="text"
              data-preserve-case="true"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nome nuova cartella (es. Backup_Negozio)"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-[var(--app-accent)] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              data-testid="folder-browser-create-folder-btn"
              disabled={creatingFolder || !newFolderName.trim()}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--app-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
            >
              {creatingFolder ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Crea e apri</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolderInput(false);
                setNewFolderName('');
              }}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Annulla
            </button>
          </form>
        )}

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Body: Quick Roots + Folder List */}
        <div className="grid min-h-[260px] flex-1 grid-cols-1 overflow-hidden sm:grid-cols-[200px_1fr]">
          {/* Quick access roots */}
          <div className="overflow-y-auto border-b border-slate-200 bg-slate-50/70 p-3 sm:border-r sm:border-b-0 dark:border-slate-800 dark:bg-slate-950/40">
            <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Posizioni rapide
            </p>
            <div className="space-y-1">
              {(data?.roots ?? []).map((root) => {
                const isActive = data?.currentPath === root.path;
                return (
                  <button
                    key={root.path}
                    type="button"
                    onClick={() => void loadDirectory(root.path)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent)] font-semibold'
                        : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{root.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subfolders list */}
          <div className="overflow-y-auto p-3">
            {loading ? (
              <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--app-accent)]" aria-hidden="true" />
                <span>Lettura cartelle in corso...</span>
              </div>
            ) : data && data.folders.length > 0 ? (
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {data.folders.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => void loadDirectory(folder.path)}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 text-left text-xs font-medium text-slate-800 transition-colors hover:border-[var(--app-accent)]/50 hover:bg-[var(--app-accent-soft)]/30 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-[var(--app-accent)]/60 dark:hover:bg-slate-800"
                  >
                    <Folder className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    <span className="truncate">{folder.name}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex h-48 flex-col items-center justify-center gap-1.5 text-center text-xs text-slate-500 dark:text-slate-400">
                <FolderOpen className="h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="font-medium">Nessuna sottocartella qui.</p>
                <p className="text-[11px]">
                  Puoi selezionare direttamente questa posizione oppure premere «Nuova cartella».
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Clicca su una cartella per aprirla, poi conferma la destinazione.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Annulla
            </button>
            <button
              type="button"
              data-testid="folder-browser-confirm-btn"
              disabled={loading || !data?.currentPath}
              onClick={() => data?.currentPath && onSelect(data.currentPath)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Seleziona questa cartella</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
