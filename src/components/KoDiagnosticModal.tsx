import { useEffect, useMemo, useRef, useState } from 'react';
import { Euro, XCircle } from 'lucide-react';
import {
  calculateRepairBillingSummary,
  formatEuro,
  getExistingKoDiagnosticFee,
  KO_DIAGNOSTIC_FEE_DESCRIPTION,
  KO_DIAGNOSTIC_FEE_ITEM_ID,
} from '../../shared/logic';
import type { RepairTicket, StatusConfig } from '../../shared/types';
import { EuroPriceInput } from './EuroPriceInput';

interface KoDiagnosticModalProps {
  open: boolean;
  repair: RepairTicket | null;
  koStatus: StatusConfig | null;
  saving?: boolean;
  onCancel: () => void;
  onSave: (chargeDiagnosis: boolean, diagnosticFeeAmount: number) => void | Promise<void>;
}

export function KoDiagnosticModal({
  open,
  repair,
  koStatus,
  saving = false,
  onCancel,
  onSave,
}: KoDiagnosticModalProps) {
  const [chargeDiagnosis, setChargeDiagnosis] = useState(true);
  const [priceAmount, setPriceAmount] = useState(0);
  const [error, setError] = useState('');
  const priceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !repair) return;
    const existingFee = getExistingKoDiagnosticFee(repair);
    setChargeDiagnosis(true);
    setPriceAmount(existingFee !== null && existingFee > 0 ? existingFee : 0);
    setError('');
    const raf = requestAnimationFrame(() => {
      priceInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, repair?.id]);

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

  const parsedFee = chargeDiagnosis ? priceAmount : 0;

  const billingPreview = useMemo(() => {
    if (!repair) return null;
    const baseItems = (repair.costItems ?? []).filter(
      (item) => item.id !== KO_DIAGNOSTIC_FEE_ITEM_ID
    );
    const currentBase = calculateRepairBillingSummary(
      baseItems,
      repair.repairDiscount,
      repair.depositAmount
    );
    const projectedItems =
      parsedFee > 0
        ? [
            ...baseItems,
            {
              id: KO_DIAGNOSTIC_FEE_ITEM_ID,
              description: KO_DIAGNOSTIC_FEE_DESCRIPTION,
              type: 'manodopera' as const,
              quantity: 1,
              unitPrice: parsedFee,
              discount: 0,
            },
          ]
        : baseItems;
    const projected = calculateRepairBillingSummary(
      projectedItems,
      repair.repairDiscount,
      repair.depositAmount
    );
    return { currentBase, projected };
  }, [repair, parsedFee]);

  if (!open || !repair || !koStatus || !billingPreview) return null;

  const customerName =
    `${repair.customerLastName} ${repair.customerFirstName}`.trim() || 'Cliente';
  const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ');

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (chargeDiagnosis && parsedFee <= 0) {
      setError(
        'Inserisci un importo di diagnosi maggiore di 0 € oppure scegli "No, nessun addebito".'
      );
      priceInputRef.current?.focus();
      return;
    }
    setError('');
    void onSave(chargeDiagnosis, parsedFee);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ko-diagnostic-modal-title"
      data-testid="ko-diagnostic-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onCancel();
        }
      }}
    >
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="flex items-start gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400">
            <XCircle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="ko-diagnostic-modal-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              {koStatus.label} · Costo di diagnosi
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

        <div className="space-y-4 px-5 py-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Vuoi addebitare il costo di diagnosi al cliente?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="ko-charge-yes"
                aria-pressed={chargeDiagnosis}
                onClick={() => {
                  setChargeDiagnosis(true);
                  setError('');
                  requestAnimationFrame(() => priceInputRef.current?.focus());
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  chargeDiagnosis
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                Sì, addebita diagnosi
              </button>
              <button
                type="button"
                data-testid="ko-charge-no"
                aria-pressed={!chargeDiagnosis}
                onClick={() => {
                  setChargeDiagnosis(false);
                  setError('');
                }}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  !chargeDiagnosis
                    ? 'border-slate-700 dark:border-slate-300 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                No, nessun addebito
              </button>
            </div>
          </fieldset>

          {chargeDiagnosis && (
            <div>
              <label
                htmlFor="ko-diagnostic-price"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Costo di diagnosi (€)
              </label>
              <div className="relative mt-1.5">
                <Euro
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                  aria-hidden="true"
                />
                <EuroPriceInput
                  ref={priceInputRef}
                  id="ko-diagnostic-price"
                  data-testid="ko-diagnostic-price-input"
                  value={priceAmount}
                  onValueChange={(amount) => {
                    setPriceAmount(amount);
                    if (error) setError('');
                  }}
                  placeholder="0,00"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2.5 pl-9 pr-3 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100 placeholder:font-normal placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>
              {error && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </div>
          )}

          {/* Riepilogo automatico aggiornamento totale da pagare */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
              <span>Voci riparazione esistenti</span>
              <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                {formatEuro(billingPreview.currentBase.itemsSubtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
              <span>Costo di diagnosi</span>
              <span className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400">
                + {formatEuro(parsedFee)}
              </span>
            </div>
            {billingPreview.projected.globalDiscount > 0 && (
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Sconto applicato</span>
                <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                  − {formatEuro(billingPreview.projected.globalDiscount)}
                </span>
              </div>
            )}
            {billingPreview.projected.depositAmount > 0 && (
              <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                <span>Acconto già versato</span>
                <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                  − {formatEuro(billingPreview.projected.depositAmount)}
                </span>
              </div>
            )}
            <div className="flex items-baseline justify-between border-t border-slate-200 dark:border-slate-700 pt-2">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Totale da pagare
              </span>
              <span
                data-testid="ko-modal-new-total"
                className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {formatEuro(billingPreview.projected.totalToPay)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-5 py-3.5">
          <button
            type="button"
            data-testid="ko-modal-cancel"
            disabled={saving}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            Annulla
          </button>
          <button
            type="submit"
            data-testid="ko-modal-save"
            disabled={saving}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
          >
            {saving ? 'Salvataggio...' : 'Salva'}
          </button>
        </div>
      </form>
    </div>
  );
}
