import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Smartphone } from 'lucide-react';
import type { RepairTicket, StatusConfig } from '../../shared/types';

interface CourtesyDeviceReturnModalProps {
  open: boolean;
  repair: RepairTicket | null;
  deliveredStatus: StatusConfig | null;
  saving?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function CourtesyDeviceReturnModal({
  open,
  repair,
  deliveredStatus,
  saving = false,
  onCancel,
  onConfirm,
}: CourtesyDeviceReturnModalProps) {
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
  const courtesyDetails = (repair.courtesyDeviceDetails || '').trim();
  const courtesyAccessoriesDetails = (repair.courtesyAccessoriesDetails || '').trim();
  const showAccessoriesRow =
    Boolean(repair.courtesyAccessoriesDelivered) || Boolean(courtesyAccessoriesDetails);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="courtesy-return-modal-title"
      data-testid="courtesy-return-modal"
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
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="courtesy-return-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Dispositivo di cortesia da riconsegnare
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
              Ricorda che al cliente è stato consegnato un{' '}
              <strong className="font-semibold">dispositivo di cortesia</strong> da riconsegnare
              prima di impostare lo stato su{' '}
              <strong className="font-semibold">«{deliveredStatus.label}»</strong>.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-3 space-y-1.5 text-xs">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
                Dispositivo di cortesia
              </span>
              <span className="text-right font-semibold text-slate-900 dark:text-slate-100">
                {courtesyDetails || 'Consegnato (nessun dettaglio inserito)'}
              </span>
            </div>

            {showAccessoriesRow && (
              <div className="flex items-baseline justify-between gap-3 border-t border-slate-200/80 dark:border-slate-700/70 pt-1.5">
                <span className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
                  Accessori consegnati
                </span>
                <span className="text-right font-semibold text-slate-900 dark:text-slate-100">
                  {courtesyAccessoriesDetails || 'Sì (nessun dettaglio inserito)'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-5 py-3.5">
          <button
            type="button"
            data-testid="courtesy-return-cancel-btn"
            disabled={saving}
            onClick={onCancel}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Annulla
          </button>
          <button
            type="button"
            data-testid="courtesy-return-confirm-btn"
            disabled={saving}
            onClick={() => void onConfirm()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{saving ? 'Salvataggio...' : 'Conferma riconsegna'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
