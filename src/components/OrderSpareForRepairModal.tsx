import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, PackagePlus, ShoppingCart, X } from 'lucide-react';
import {
  formatEuro,
  isAccessoryOrder,
  normalizeDeviceBrands,
  normalizeSpareCategories,
  normalizeSpareQualities,
} from '../../shared/logic';
import type {
  RepairTicket,
  ShopSettings,
  SparePart,
  SparePartQuality,
  SparePartStatus,
} from '../../shared/types';
import { EuroPriceInput } from './EuroPriceInput';
import { usePresetSuggestionPrompt } from './PresetSuggestionPromptProvider';

interface OrderSpareForRepairModalProps {
  open: boolean;
  repair: RepairTicket;
  settings: ShopSettings;
  linkedSpares: SparePart[];
  onSaveSpare: (spare: Partial<SparePart>) => Promise<SparePart>;
  onClose: () => void;
}

function guessInitialCategory(repair: RepairTicket, categories: string[]): string {
  const issue = (repair.reportedIssue || '').toLowerCase();
  if (issue) {
    for (const cat of categories) {
      const catLower = cat.toLowerCase();
      if (issue.includes(catLower)) return cat;
    }
    if (issue.includes('display') || issue.includes('vetro') || issue.includes('schermo') || issue.includes('lcd') || issue.includes('oled')) {
      const match = categories.find((c) => /scherm|display/i.test(c));
      if (match) return match;
    }
    if (issue.includes('batteria')) {
      const match = categories.find((c) => /batteri/i.test(c));
      if (match) return match;
    }
    if (issue.includes('ricarica') || issue.includes('connettore') || issue.includes('usb')) {
      const match = categories.find((c) => /connett|ricaric/i.test(c));
      if (match) return match;
    }
    if (issue.includes('fotocamera') || issue.includes('camera')) {
      const match = categories.find((c) => /camera|fotocamer/i.test(c));
      if (match) return match;
    }
  }
  return categories[0] || 'Schermo';
}

const STATUS_LABELS: Record<SparePartStatus, string> = {
  da_ordinare: 'Da ordinare',
  ordinato: 'Ordinato',
  disponibile: 'Disponibile',
  non_disponibile: 'Non disponibile',
  consegnato: 'Consegnato',
};

export function OrderSpareForRepairModal({
  open,
  repair,
  settings,
  linkedSpares,
  onSaveSpare,
  onClose,
}: OrderSpareForRepairModalProps) {
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();
  const brandFocusRef = useRef('');
  const configuredCategories = useMemo(
    () => normalizeSpareCategories(settings.spareCategories),
    [settings.spareCategories]
  );
  const configuredQualities = useMemo(
    () => normalizeSpareQualities(settings.spareQualities),
    [settings.spareQualities]
  );
  const configuredBrands = useMemo(
    () => normalizeDeviceBrands(settings.deviceBrands),
    [settings.deviceBrands]
  );

  const [category, setCategory] = useState<string>('');
  const [brand, setBrand] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [quality, setQuality] = useState<SparePartQuality>('Originale');
  const [quantity, setQuantity] = useState<number>(1);
  const [price, setPrice] = useState<number>(0);
  const [status, setStatus] = useState<SparePartStatus>('da_ordinare');
  const [supplier, setSupplier] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    setCategory(guessInitialCategory(repair, configuredCategories));
    setBrand(repair.brand?.trim() || '');
    setModel(repair.model?.trim() || '');
    setQuality(configuredQualities[0] || 'Originale');
    setQuantity(1);
    setPrice(0);
    setStatus('da_ordinare');
    setSupplier('');
    setNotes('');
    setErrorMsg('');
    setSavedNotice('');
  }, [open, repair.id, repair.brand, repair.model, repair.reportedIssue, configuredCategories, configuredQualities]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const customerLabel = `${repair.customerLastName} ${repair.customerFirstName}`.trim();
  const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ').trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBrand = brand.trim();
    const cleanModel = model.trim();
    if (!cleanBrand || !cleanModel) {
      setErrorMsg('Inserisci marca e modello del ricambio da ordinare.');
      return;
    }

    setErrorMsg('');
    setSavedNotice('');
    setSaving(true);
    try {
      await onSaveSpare({
        itemType: 'ricambio',
        category: category || configuredCategories[0] || 'Schermo',
        brand: cleanBrand,
        model: cleanModel,
        quality: quality || configuredQualities[0] || 'Originale',
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        price: Number.isFinite(price) && price >= 0 ? price : 0,
        status,
        supplier: supplier.trim(),
        linkedTicketNumber: repair.ticketNumber,
        customerName: customerLabel || undefined,
        customerPhone: repair.customerPhone?.trim() || undefined,
        notes: notes.trim(),
      });
      setSavedNotice(
        `Ricambio "${category || 'Ricambio'} · ${cleanBrand} ${cleanModel}" inserito in Ordini ricambi e accessori per la scheda ${repair.ticketNumber}.`
      );
      setQuantity(1);
      setPrice(0);
      setSupplier('');
      setNotes('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossibile inserire il ricambio nell’elenco ordini.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-testid="order-spare-repair-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-spare-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px] no-print"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
              <ShoppingCart className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="order-spare-modal-title"
                className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Ordina ricambio · Scheda {repair.ticketNumber}
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Inserisce il ricambio in «Ordini ricambi e accessori» collegato automaticamente a questa scheda.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi ordina ricambio"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Linked repair summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-900 dark:bg-slate-700 px-2 py-0.5 font-mono font-bold text-white">
                {repair.ticketNumber}
              </span>
              {customerLabel && (
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {customerLabel}
                </span>
              )}
              {deviceLabel && (
                <span className="text-slate-600 dark:text-slate-300">· {deviceLabel}</span>
              )}
            </div>
            {repair.reportedIssue && (
              <span className="truncate max-w-full text-[11px] font-medium text-red-600 dark:text-red-400">
                Guasto: {repair.reportedIssue}
              </span>
            )}
          </div>

          {savedNotice && (
            <div
              role="status"
              data-testid="order-spare-saved-notice"
              className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{savedNotice}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <form id="order-spare-repair-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="modal-spare-cat"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tipologia ricambio
                </label>
                <select
                  id="modal-spare-cat"
                  value={category || configuredCategories[0] || 'Schermo'}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {configuredCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="modal-spare-qual"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Qualità
                </label>
                <select
                  id="modal-spare-qual"
                  value={quality || configuredQualities[0] || 'Originale'}
                  onChange={(e) => setQuality(e.target.value as SparePartQuality)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  {configuredQualities.map((q) => (
                    <option key={q} value={q}>
                      {q}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="modal-spare-brand"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Marca *
                </label>
                <input
                  id="modal-spare-brand"
                  type="text"
                  list="modal-spare-brand-list"
                  required
                  value={brand}
                  onFocus={() => {
                    brandFocusRef.current = brand;
                  }}
                  onBlur={() => {
                    const currentVal = brand.trim();
                    if (currentVal && currentVal !== brandFocusRef.current.trim()) {
                      promptAddPresetIfMissing({
                        key: 'deviceBrands',
                        value: currentVal,
                      });
                    }
                  }}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="es. Apple"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
                <datalist id="modal-spare-brand-list">
                  {configuredBrands.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="modal-spare-model"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Modello *
                </label>
                <input
                  id="modal-spare-model"
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="es. iPhone 15 Pro"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-spare-qty"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Quantità
                </label>
                <input
                  id="modal-spare-qty"
                  type="number"
                  min={1}
                  step={1}
                  value={quantity}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    setQuantity(Number.isFinite(parsed) && parsed > 0 ? parsed : 1);
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-spare-price"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Prezzo unitario (€)
                </label>
                <EuroPriceInput
                  id="modal-spare-price"
                  value={price}
                  onValueChange={setPrice}
                  placeholder="0,00"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-spare-status"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Stato ordine
                </label>
                <select
                  id="modal-spare-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SparePartStatus)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="da_ordinare">Da ordinare</option>
                  <option value="ordinato">Ordinato</option>
                  <option value="disponibile">Disponibile</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="modal-spare-supplier"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Fornitore (opzionale)
                </label>
                <input
                  id="modal-spare-supplier"
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="es. Fornitore ricambi"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="modal-spare-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Note ordine (opzionale)
                </label>
                <input
                  id="modal-spare-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="es. Colore cornice, codice ricambio o urgenza"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </form>

          {/* Existing linked orders for this repair */}
          {linkedSpares.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Ricambi già in ordine per questa scheda ({linkedSpares.length})
              </p>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                {linkedSpares.map((sp) => (
                  <div
                    key={sp.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {sp.category} · {sp.brand} {sp.model}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {isAccessoryOrder(sp) ? 'Accessorio' : sp.quality} · Q.tà {sp.quantity}
                        {sp.price > 0 ? ` · ${formatEuro(sp.price)}` : ''}
                      </span>
                    </div>
                    <span className="rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      {STATUS_LABELS[sp.status] || sp.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Chiudi
          </button>
          <button
            type="submit"
            form="order-spare-repair-form"
            data-testid="submit-order-spare-btn"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
          >
            <PackagePlus className="h-4 w-4" aria-hidden="true" />
            <span>{saving ? 'Inserimento...' : 'Aggiungi a Ordini ricambi'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
