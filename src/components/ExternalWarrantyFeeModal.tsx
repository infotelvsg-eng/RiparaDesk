import { useEffect, useRef } from 'react';
import { CheckCircle2, ShieldCheck, X } from 'lucide-react';
import {
  EXTERNAL_WARRANTY_FEE_OPTIONS,
  formatEuro,
  type ExternalWarrantyFeeOption,
} from '../../shared/logic';
import type { RepairTicket } from '../../shared/types';

interface ExternalWarrantyFeeModalProps {
  open: boolean;
  repair: RepairTicket | null;
  onSelectFee: (fee: ExternalWarrantyFeeOption) => void;
  onEnableWithoutFee: () => void;
  onCancel: () => void;
}

export function ExternalWarrantyFeeModal({
  open,
  repair,
  onSelectFee,
  onEnableWithoutFee,
  onCancel,
}: ExternalWarrantyFeeModalProps) {
  const firstOptionRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      firstOptionRef.current?.focus();
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onCancel]);

  if (!open || !repair) return null;

  const customerName =
    `${repair.customerLastName} ${repair.customerFirstName}`.trim() || 'Cliente';
  const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="external-warranty-fee-modal-title"
      data-testid="external-warranty-fee-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-start gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="external-warranty-fee-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Gestione garanzia esterna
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
          <button
            type="button"
            aria-label="Chiudi finestra gestione garanzia esterna"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-200">
            Vuoi inserire l&apos;importo per la gestione della garanzia esterna? Selezionando un
            importo verrà compilato automaticamente il campo{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">Preventivo</span> e
            verrà attivato il tasto{' '}
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">Accettato</span>.
          </p>

          <div className="grid grid-cols-2 gap-3">
            {EXTERNAL_WARRANTY_FEE_OPTIONS.map((fee, idx) => (
              <button
                key={fee}
                ref={idx === 0 ? firstOptionRef : undefined}
                type="button"
                data-testid={`ext-warranty-fee-${fee}-btn`}
                onClick={() => onSelectFee(fee)}
                className="group flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/35 px-4 py-4 text-center transition-all hover:border-amber-500 hover:bg-amber-100/80 dark:hover:border-amber-500 dark:hover:bg-amber-900/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
              >
                <span className="font-mono text-2xl font-extrabold tabular-nums text-amber-900 dark:text-amber-200">
                  {formatEuro(fee)}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Preventivo + Accettato</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-5 py-3.5">
          <button
            type="button"
            data-testid="ext-warranty-no-fee-btn"
            onClick={onEnableWithoutFee}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Abilita senza importo
          </button>
          <button
            type="button"
            data-testid="ext-warranty-cancel-btn"
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Annulla
          </button>
        </div>
      </div>
    </div>
  );
}
