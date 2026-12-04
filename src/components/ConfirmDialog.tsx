import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  requireDoubleConfirm?: boolean;
  firstConfirmLabel?: string;
  secondStepTitle?: string;
  secondStepDescription?: string;
  secondConfirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Conferma',
  cancelLabel = 'Annulla',
  variant = 'danger',
  requireDoubleConfirm = false,
  firstConfirmLabel,
  secondStepTitle,
  secondStepDescription,
  secondConfirmLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (!open) {
      setStep(1);
    }
  }, [open]);

  useEffect(() => {
    setStep(1);
  }, [title, requireDoubleConfirm]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  const isSecondStep = requireDoubleConfirm && step === 2;
  const activeTitle = isSecondStep ? secondStepTitle || 'Conferma definitiva' : title;
  const activeDescription = isSecondStep
    ? secondStepDescription ||
      'Questa operazione è definitiva e non potrà essere annullata. Confermi di voler procedere?'
    : description;
  const activeConfirmLabel = requireDoubleConfirm
    ? isSecondStep
      ? secondConfirmLabel || confirmLabel
      : firstConfirmLabel || 'Conferma (1/2)'
    : confirmLabel;

  const handlePrimaryClick = () => {
    if (requireDoubleConfirm && step === 1) {
      setStep(2);
      return;
    }
    onConfirm();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      data-testid="confirm-dialog"
      data-confirm-step={requireDoubleConfirm ? step : 1}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                variant === 'danger'
                  ? isSecondStep
                    ? 'bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 ring-1 ring-red-300 dark:ring-red-800'
                    : 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                  : 'bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
              }`}
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              {requireDoubleConfirm && (
                <div className="mb-1.5 flex items-center gap-2">
                  <span
                    className={`text-[11px] font-bold uppercase tracking-wide ${
                      isSecondStep
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {isSecondStep
                      ? 'Conferma 2 di 2 · Eliminazione definitiva'
                      : 'Conferma 1 di 2 · Verifica richiesta'}
                  </span>
                </div>
              )}
              <h3
                id="confirm-dialog-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {activeTitle}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {activeDescription}
              </p>
              {isSecondStep && (
                <div
                  role="alert"
                  className="mt-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  Attenzione: premendo &quot;{activeConfirmLabel}&quot; la scheda verrà rimossa in
                  modo permanente e non sarà più recuperabile.
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Chiudi finestra di conferma"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {requireDoubleConfirm && (
          <div className="mt-4 grid grid-cols-2 gap-1.5" aria-hidden="true">
            <div className="h-1.5 rounded-full bg-red-500" />
            <div
              className={`h-1.5 rounded-full transition-colors ${
                isSecondStep ? 'bg-red-600' : 'bg-slate-200 dark:bg-slate-700'
              }`}
            />
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          {isSecondStep && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="mr-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              Indietro
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid="confirm-dialog-primary-btn"
            onClick={handlePrimaryClick}
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white whitespace-nowrap ${
              variant === 'danger'
                ? isSecondStep
                  ? 'bg-red-700 hover:bg-red-800'
                  : 'bg-red-600 hover:bg-red-700'
                : 'bg-[var(--app-accent)] hover:bg-[var(--app-accent-hover)]'
            }`}
          >
            {activeConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
