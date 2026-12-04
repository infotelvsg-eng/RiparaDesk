import { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

interface IncompleteAcceptanceDialogProps {
  open: boolean;
  ticketNumber: string;
  missingFieldLabels: string[];
  isDeleting?: boolean;
  onContinue: () => void;
  onDelete: () => void;
}

export function IncompleteAcceptanceDialog({
  open,
  ticketNumber,
  missingFieldLabels,
  isDeleting = false,
  onContinue,
  onDelete,
}: IncompleteAcceptanceDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onContinue();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isDeleting, onContinue]);

  if (!open) return null;

  return (
    <div
      data-testid="incomplete-acceptance-dialog"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incomplete-acceptance-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="incomplete-acceptance-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Scheda {ticketNumber} incompleta
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                Alcuni campi obbligatori sono vuoti. Vuoi proseguire nell&apos;inserimento o
                eliminare la scheda?
              </p>
              {missingFieldLabels.length > 0 && (
                <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                  <span className="font-semibold">Campi mancanti:</span>{' '}
                  {missingFieldLabels.join(', ')}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onContinue}
            aria-label="Chiudi avviso e continua inserimento"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            data-testid="incomplete-continue-btn"
            disabled={isDeleting}
            onClick={onContinue}
            className="inline-flex items-center justify-center rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-60 whitespace-nowrap"
          >
            Continua inserimento
          </button>
          <button
            type="button"
            data-testid="incomplete-delete-btn"
            disabled={isDeleting}
            onClick={onDelete}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>{isDeleting ? 'Eliminazione...' : 'Elimina scheda'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
