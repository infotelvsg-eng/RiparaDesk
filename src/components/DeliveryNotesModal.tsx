import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck } from 'lucide-react';
import type { RepairTicket, StatusConfig } from '../../shared/types';

interface DeliveryNotesModalProps {
  open: boolean;
  repair: RepairTicket | null;
  deliveredStatus: StatusConfig | null;
  saving?: boolean;
  hasCourtesyDeviceStep?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function DeliveryNotesModal({
  open,
  repair,
  deliveredStatus,
  saving = false,
  hasCourtesyDeviceStep = false,
  onCancel,
  onConfirm,
}: DeliveryNotesModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, saving, onCancel]);

  if (!open || !repair || !deliveredStatus) return null;

  const customerName =
    `${repair.customerLastName} ${repair.customerFirstName}`.trim() || 'Cliente';
  const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ');
  const noteText = (repair.deliveryNotes || '').trim();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-notes-modal-title"
      data-testid="delivery-notes-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="delivery-notes-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Note per la consegna
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                {repair.ticketNumber}
              </span>
              {' · '}
              {customerName}
              {deviceLabel ? ` · ${deviceLabel}` : ''}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-3.5 px-5 py-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/40 px-3.5 py-3 text-xs leading-relaxed text-amber-950 dark:text-amber-200">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <p>
              Prima di impostare lo stato su{' '}
              <strong className="font-semibold">«{deliveredStatus.label}»</strong>, verifica la
              seguente nota inserita dal tecnico per la consegna del dispositivo:
            </p>
          </div>

          <div
            data-testid="delivery-notes-modal-content"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/60 px-4 py-3 text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words"
          >
            {noteText || (
              <span className="italic text-slate-500 dark:text-slate-400">
                Flag «Note per la consegna» attivo, nessun dettaglio testuale inserito.
              </span>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-5 py-3.5">
          <button
            type="button"
            data-testid="delivery-notes-cancel-btn"
            disabled={saving}
            onClick={onCancel}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Annulla
          </button>
          <button
            type="button"
            data-testid="delivery-notes-confirm-btn"
            disabled={saving}
            onClick={() => void onConfirm()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {saving
                ? 'Salvataggio...'
                : hasCourtesyDeviceStep
                  ? 'Ho letto · Prosegui'
                  : 'Conferma e consegna'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
