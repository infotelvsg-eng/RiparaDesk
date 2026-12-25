import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Minus,
  Percent,
  Phone,
  Plus,
  RotateCcw,
  Share2,
  Tag,
  User,
  X,
} from 'lucide-react';
import {
  buildQuoteWhatsAppMessage,
  buildWhatsAppUrl,
  calculateQuotePricingSummary,
  formatEuro,
  formatQuoteSpareAvailability,
  type QuoteDiscount,
  type QuoteDiscountType,
  type QuoteLineItem,
} from '../../shared/logic';
import { buildQuotePdfFilename, generateQuotePdf } from '../../shared/quotePdf';
import type { ShopSettings } from '../../shared/types';
import { copyTextToClipboard } from '../utils/clipboard';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

export interface QuoteWhatsAppDraft {
  category: string;
  brand: string;
  model: string;
  quality: string;
  customerPrice: number;
  items?: QuoteLineItem[];
  customerName?: string;
  customerPhone?: string;
}

interface QuoteWhatsAppModalProps {
  open: boolean;
  quote: QuoteWhatsAppDraft | null;
  settings: ShopSettings;
  onClose: () => void;
}

type DiscountDecision = 'unset' | 'no' | 'yes';

function buildInitialLineItems(quote: QuoteWhatsAppDraft): QuoteLineItem[] {
  if (Array.isArray(quote.items) && quote.items.length > 0) {
    return quote.items.map((item) => ({
      ...item,
      quantity:
        typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
          ? Math.max(1, Math.round(item.quantity))
          : 1,
      unitPrice:
        typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0
          ? Math.round(item.unitPrice * 100) / 100
          : 0,
    }));
  }
  return [
    {
      category: quote.category || 'Riparazione',
      brand: quote.brand || '',
      model: quote.model || '',
      quality: quote.quality || 'Standard',
      quantity: 1,
      unitPrice:
        typeof quote.customerPrice === 'number' &&
        Number.isFinite(quote.customerPrice) &&
        quote.customerPrice > 0
          ? Math.round(quote.customerPrice * 100) / 100
          : 0,
    },
  ];
}

function parseNumericInput(raw: string): number {
  const cleaned = raw.trim().replace(/[%€\s]/g, '').replace(',', '.');
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function QuoteWhatsAppModal({
  open,
  quote,
  settings,
  onClose,
}: QuoteWhatsAppModalProps) {
  const [lineItems, setLineItems] = useState<QuoteLineItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [validityDays, setValidityDays] = useState(15);
  const [notes, setNotes] = useState('');
  const [messageText, setMessageText] = useState('');
  const [showPdfPreview, setShowPdfPreview] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [canSharePdfFile, setCanSharePdfFile] = useState(false);

  const [discountDecision, setDiscountDecision] = useState<DiscountDecision>('unset');
  const [discountType, setDiscountType] = useState<QuoteDiscountType>('percent');
  const [discountValueText, setDiscountValueText] = useState<string>('');
  const [showPreSendDiscountPrompt, setShowPreSendDiscountPrompt] = useState(false);
  const [pendingSendMode, setPendingSendMode] = useState<'whatsapp' | 'share'>('whatsapp');

  const userEditedMessageRef = useRef(false);
  const discountSectionRef = useRef<HTMLDivElement | null>(null);
  const discountInputRef = useRef<HTMLInputElement | null>(null);

  // Detect Web Share API file support for PDFs
  useEffect(() => {
    if (!open) return;
    let supported = false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
        const probe = new File(['%PDF-1.4\n'], 'preventivo.pdf', { type: 'application/pdf' });
        supported = navigator.canShare({ files: [probe] });
      }
    } catch {
      supported = false;
    }
    setCanSharePdfFile(supported);
  }, [open]);

  // Initialize modal fields when opened
  useEffect(() => {
    if (!open || !quote) {
      setShowPdfPreview(false);
      setCopiedText(false);
      setFeedback('');
      setShowPreSendDiscountPrompt(false);
      userEditedMessageRef.current = false;
      return;
    }
    userEditedMessageRef.current = false;
    const initialItems = buildInitialLineItems(quote);
    const initName = (quote.customerName || '').trim();
    const initPhone = (quote.customerPhone || '').trim();
    setLineItems(initialItems);
    setCustomerName(initName);
    setPhoneInput(initPhone);
    setValidityDays(15);
    setNotes('');
    setDiscountDecision('unset');
    setDiscountType('percent');
    setDiscountValueText('');
    setShowPreSendDiscountPrompt(false);
    setShowPdfPreview(false);
    setCopiedText(false);
    setFeedback('');
    setMessageText(
      buildQuoteWhatsAppMessage({
        shopName: settings.shopName,
        shopPhone: settings.shopPhone,
        customerName: initName,
        category: quote.category,
        brand: quote.brand,
        model: quote.model,
        quality: quote.quality,
        customerPrice: quote.customerPrice,
        items: initialItems,
        discount: null,
        validityDays: 15,
        notes: '',
      })
    );
  }, [open, quote, settings.shopName, settings.shopPhone]);

  const activeDiscount: QuoteDiscount | null = useMemo(() => {
    if (discountDecision !== 'yes') return null;
    const val = parseNumericInput(discountValueText);
    if (val <= 0) return null;
    return { type: discountType, value: val };
  }, [discountDecision, discountType, discountValueText]);

  const pricing = useMemo(
    () => calculateQuotePricingSummary(lineItems, activeDiscount),
    [lineItems, activeDiscount]
  );

  // Keep message in sync with items/discount/name/validity/notes unless operator customized the message manually
  useEffect(() => {
    if (!open || !quote || userEditedMessageRef.current) return;
    setMessageText(
      buildQuoteWhatsAppMessage({
        shopName: settings.shopName,
        shopPhone: settings.shopPhone,
        customerName,
        category: quote.category,
        brand: quote.brand,
        model: quote.model,
        quality: quote.quality,
        customerPrice: pricing.finalTotal,
        items: lineItems,
        discount: activeDiscount,
        validityDays,
        notes,
      })
    );
  }, [
    open,
    quote,
    settings.shopName,
    settings.shopPhone,
    customerName,
    validityDays,
    notes,
    lineItems,
    activeDiscount,
    pricing.finalTotal,
  ]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showPreSendDiscountPrompt) {
          setShowPreSendDiscountPrompt(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, showPreSendDiscountPrompt]);

  const pdfFilename = useMemo(() => {
    if (!quote) return 'Preventivo.pdf';
    const first = lineItems[0];
    return buildQuotePdfFilename({
      brand: first?.brand || quote.brand,
      model: first?.model || quote.model,
      category: first?.category || quote.category,
      itemCount: lineItems.length,
    });
  }, [quote, lineItems]);

  const pdfBytes = useMemo(() => {
    if (!open || !quote || lineItems.length === 0) return null;
    return generateQuotePdf({
      category: quote.category,
      brand: quote.brand,
      model: quote.model,
      quality: quote.quality,
      customerPrice: pricing.finalTotal,
      items: lineItems,
      discount: activeDiscount,
      customerName,
      customerPhone: phoneInput,
      validityDays,
      notes,
      shop: {
        shopName: settings.shopName,
        shopAddress: settings.shopAddress,
        shopPhone: settings.shopPhone,
        shopEmail: settings.shopEmail,
        shopVatNumber: settings.shopVatNumber,
        shopOpeningHours: settings.shopOpeningHours,
      },
    });
  }, [
    open,
    quote,
    lineItems,
    activeDiscount,
    pricing.finalTotal,
    customerName,
    phoneInput,
    validityDays,
    notes,
    settings.shopName,
    settings.shopAddress,
    settings.shopPhone,
    settings.shopEmail,
    settings.shopVatNumber,
    settings.shopOpeningHours,
  ]);

  const pdfBlobUrl = useMemo(() => {
    if (!pdfBytes) return '';
    const buf = new ArrayBuffer(pdfBytes.byteLength);
    new Uint8Array(buf).set(pdfBytes);
    const blob = new Blob([buf], { type: 'application/pdf' });
    return URL.createObjectURL(blob);
  }, [pdfBytes]);

  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  if (!open || !quote) return null;

  const waUrl = buildWhatsAppUrl(phoneInput, messageText);
  const isMultiItem = lineItems.length > 1;
  const hasDeviceOrQualityDetails = pricing.items.some((item) =>
    Boolean(item.brand?.trim() || item.model?.trim() || item.quality?.trim())
  );
  const singleDeviceLabel = [lineItems[0]?.brand?.trim(), lineItems[0]?.model?.trim()]
    .filter(Boolean)
    .join(' ');
  const headerSubtitle = isMultiItem
    ? `${lineItems.length} ricambi nel preventivo`
    : singleDeviceLabel
      ? `${singleDeviceLabel} · ${lineItems[0]?.category || quote.category || 'Ricambio'}`
      : lineItems[0]?.category || quote.category || 'Preventivo rapido';

  const updateItemQuantity = (index: number, delta: number) => {
    setLineItems((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item
      )
    );
  };

  const triggerPdfDownload = () => {
    if (!pdfBlobUrl) return;
    const link = document.createElement('a');
    link.href = pdfBlobUrl;
    link.download = pdfFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPdfOnly = () => {
    triggerPdfDownload();
    setFeedback(`PDF "${pdfFilename}" scaricato: puoi allegarlo subito nella chat WhatsApp.`);
  };

  const handleCopyMessage = async () => {
    const trimmed = messageText.trim();
    if (!trimmed) return;
    const ok = await copyTextToClipboard(trimmed);
    if (!ok) {
      setFeedback('Copia automatica bloccata dal browser: seleziona il testo del preventivo e premi Ctrl+C.');
      return;
    }
    setCopiedText(true);
    setFeedback('Messaggio preventivo copiato negli appunti.');
    window.setTimeout(() => setCopiedText(false), 2200);
  };

  const handleResetMessage = () => {
    userEditedMessageRef.current = false;
    setMessageText(
      buildQuoteWhatsAppMessage({
        shopName: settings.shopName,
        shopPhone: settings.shopPhone,
        customerName,
        category: quote.category,
        brand: quote.brand,
        model: quote.model,
        quality: quote.quality,
        customerPrice: pricing.finalTotal,
        items: lineItems,
        discount: activeDiscount,
        validityDays,
        notes,
      })
    );
    setFeedback('Messaggio ripristinato con i dati del preventivo.');
  };

  const executeNativeSharePdf = async () => {
    if (!canSharePdfFile || !pdfBytes) return;
    try {
      const buf = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(buf).set(pdfBytes);
      const pdfFile = new File([buf], pdfFilename, { type: 'application/pdf' });
      await navigator.share({
        title: `Preventivo ${headerSubtitle}`,
        text: messageText.trim(),
        files: [pdfFile],
      });
      setFeedback('Preventivo PDF e messaggio condivisi con successo.');
    } catch {
      // User cancelled share sheet
    }
  };

  const handleNativeShareClick = () => {
    if (discountDecision === 'unset') {
      setPendingSendMode('share');
      setShowPreSendDiscountPrompt(true);
      return;
    }
    void executeNativeSharePdf();
  };

  const focusDiscountEditor = () => {
    setDiscountDecision('yes');
    setShowPreSendDiscountPrompt(false);
    window.setTimeout(() => {
      discountSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      discountInputRef.current?.focus();
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quote-whatsapp-modal-title"
      data-testid="quote-whatsapp-modal"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <WhatsAppIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="quote-whatsapp-modal-title"
                className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Invia preventivo su WhatsApp
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {headerSubtitle} ·{' '}
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatEuro(pricing.finalTotal)}
                </span>
                {pricing.discountAmount > 0 && (
                  <span className="ml-1.5 font-mono text-[11px] text-amber-700 dark:text-amber-400">
                    ({pricing.discountLabel}: -{formatEuro(pricing.discountAmount)})
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi invio preventivo WhatsApp"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Selected Spares Summary Table */}
          <div
            data-testid="quote-wa-items-summary"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-700/80 px-3.5 py-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Riepilogo ricambi inclusi nel preventivo ({pricing.items.length})
              </span>
              <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                Subtotale: {formatEuro(pricing.subtotal)}
              </span>
            </div>
            <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-700/70">
              {pricing.items.map((item, idx) => {
                const dev = [item.brand?.trim(), item.model?.trim()].filter(Boolean).join(' ');
                const itemTitle = dev
                  ? `${item.category || 'Ricambio'} · ${dev}`
                  : item.category || 'Ricambio';
                const itemAriaLabel = dev || item.category || `voce ${idx + 1}`;
                const availabilityText = formatQuoteSpareAvailability(
                  item.availability,
                  item.expectedArrivalDate
                );
                return (
                  <div
                    key={item.id || `${idx}-${item.model}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {itemTitle}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.quality?.trim() ? `${item.quality.trim()} · ` : ''}Unitario{' '}
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                          {formatEuro(item.unitPrice)}
                        </span>
                      </p>
                      {availabilityText && (
                        <p
                          className={`mt-0.5 truncate text-[10.5px] font-semibold ${
                            item.availability === 'disponibile'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {availabilityText}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                        <button
                          type="button"
                          aria-label={`Diminuisci quantità ${itemAriaLabel}`}
                          disabled={item.quantity <= 1}
                          onClick={() => updateItemQuantity(idx, -1)}
                          className="flex h-6 w-6 items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
                        >
                          <Minus className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <span className="min-w-[22px] text-center font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Aumenta quantità ${itemAriaLabel}`}
                          onClick={() => updateItemQuantity(idx, 1)}
                          className="flex h-6 w-6 items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Plus className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      <span className="w-20 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatEuro(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Discount Configuration Section */}
          <div
            ref={discountSectionRef}
            data-testid="quote-wa-discount-section"
            className="rounded-xl border border-amber-200/80 dark:border-amber-800/70 bg-amber-50/55 dark:bg-amber-950/25 p-3.5 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Vuoi applicare uno sconto al preventivo?
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quote-wa-discount-no-btn"
                  onClick={() => {
                    setDiscountDecision('no');
                    setDiscountValueText('');
                  }}
                  className={`h-7 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                    discountDecision === 'no'
                      ? 'border-slate-700 dark:border-slate-300 bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  No, prezzo pieno
                </button>
                <button
                  type="button"
                  data-testid="quote-wa-discount-yes-btn"
                  onClick={() => {
                    setDiscountDecision('yes');
                    window.setTimeout(() => discountInputRef.current?.focus(), 40);
                  }}
                  className={`h-7 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                    discountDecision === 'yes'
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  Sì, applica sconto
                </button>
              </div>
            </div>

            {discountDecision === 'yes' && (
              <div className="space-y-2.5 border-t border-amber-200/70 dark:border-amber-800/60 pt-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Tipo di sconto"
                    className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5"
                  >
                    <button
                      type="button"
                      data-testid="quote-wa-discount-type-percent"
                      onClick={() => setDiscountType('percent')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        discountType === 'percent'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Percent className="h-3 w-3" aria-hidden="true" />
                      <span>Percentuale</span>
                    </button>
                    <button
                      type="button"
                      data-testid="quote-wa-discount-type-fixed"
                      onClick={() => setDiscountType('fixed')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                        discountType === 'fixed'
                          ? 'bg-amber-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span>Importo €</span>
                    </button>
                  </div>

                  <div className="relative w-32">
                    <input
                      ref={discountInputRef}
                      type="text"
                      inputMode="decimal"
                      data-testid="quote-wa-discount-input"
                      aria-label={
                        discountType === 'percent' ? 'Percentuale sconto' : 'Importo sconto in euro'
                      }
                      value={discountValueText}
                      onChange={(e) => setDiscountValueText(e.target.value)}
                      placeholder={discountType === 'percent' ? 'es. 10' : 'es. 20,00'}
                      className="h-8 w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 pl-2.5 pr-7 font-mono text-xs font-bold text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:outline-none"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                      {discountType === 'percent' ? '%' : '€'}
                    </span>
                  </div>

                  {discountType === 'percent' && (
                    <div className="flex flex-wrap items-center gap-1">
                      {[5, 10, 15, 20].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          data-testid={`quote-wa-discount-preset-${pct}`}
                          onClick={() => setDiscountValueText(String(pct))}
                          className={`h-7 rounded-md border px-2 font-mono text-[11px] font-semibold transition-colors ${
                            parseNumericInput(discountValueText) === pct
                              ? 'border-amber-600 bg-amber-600 text-white'
                              : 'border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-950/60'
                          }`}
                        >
                          -{pct}%
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/90 dark:bg-slate-900/80 border border-amber-200/70 dark:border-amber-800/50 px-3 py-2 text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Subtotale <span className="font-mono font-semibold">{formatEuro(pricing.subtotal)}</span>
                    {pricing.discountAmount > 0 && (
                      <>
                        {' · '}
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          {pricing.discountLabel}: -{formatEuro(pricing.discountAmount)}
                        </span>
                      </>
                    )}
                  </span>
                  <span
                    data-testid="quote-wa-final-total"
                    className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400"
                  >
                    Totale: {formatEuro(pricing.finalTotal)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Customer Recipient Inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="quote-wa-customer-name"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>Nome cliente (opzionale)</span>
              </label>
              <input
                id="quote-wa-customer-name"
                data-testid="quote-wa-customer-name"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="es. Marco Bellini"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="quote-wa-phone"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Numero WhatsApp cliente</span>
              </label>
              <input
                id="quote-wa-phone"
                data-testid="quote-wa-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="es. 333 4829104"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          {/* PDF Options & Document Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/45 p-3.5 space-y-3">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400">
                  <FileText className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    PDF del preventivo pronto
                  </p>
                  <p
                    data-testid="quote-wa-pdf-filename"
                    className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    {pdfFilename}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quote-wa-preview-pdf-btn"
                  onClick={() => setShowPdfPreview((prev) => !prev)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {showPdfPreview ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Nascondi anteprima</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Anteprima PDF</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="quote-wa-download-pdf-btn"
                  onClick={handleDownloadPdfOnly}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Scarica PDF</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 border-t border-slate-200/80 dark:border-slate-700/80 pt-2.5">
              <div>
                <label
                  htmlFor="quote-wa-validity"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                >
                  Validità preventivo (giorni)
                </label>
                <input
                  id="quote-wa-validity"
                  data-testid="quote-wa-validity"
                  type="number"
                  min={1}
                  max={365}
                  value={validityDays}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setValidityDays(Number.isFinite(n) && n > 0 ? Math.min(365, n) : 15);
                  }}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="quote-wa-pdf-notes"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400"
                >
                  Note aggiuntive (incluse nel PDF e nel messaggio)
                </label>
                <input
                  id="quote-wa-pdf-notes"
                  data-testid="quote-wa-pdf-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="es. Ricambio disponibile in 24/48h, garanzia 90 giorni..."
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {showPdfPreview && (
              <div
                data-testid="quote-wa-pdf-preview"
                className="overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-white text-slate-900 shadow-xs"
              >
                <div className="h-2 w-full bg-blue-600" />
                <div className="space-y-3 p-4 text-[11px]">
                  {/* Preview Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-slate-900">
                        {settings.shopName || 'Centro Assistenza'}
                      </p>
                      {settings.shopAddress && (
                        <p className="text-[10px] text-slate-500">{settings.shopAddress}</p>
                      )}
                      {(settings.shopPhone || settings.shopEmail) && (
                        <p className="text-[10px] text-slate-500">
                          {[
                            settings.shopPhone ? `Tel: ${settings.shopPhone}` : '',
                            settings.shopEmail ? `Email: ${settings.shopEmail}` : '',
                          ]
                            .filter(Boolean)
                            .join('  |  ')}
                        </p>
                      )}
                      {settings.shopVatNumber && (
                        <p className="text-[10px] text-slate-500">
                          P.IVA / C.F.: {settings.shopVatNumber}
                        </p>
                      )}
                    </div>
                    <div className="rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-right">
                      <p className="text-xs font-extrabold tracking-wide text-blue-700">
                        PREVENTIVO
                      </p>
                      <p className="text-[10px] text-slate-600">
                        Data: {new Date().toLocaleDateString('it-IT')}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        Validità: {validityDays} giorni
                      </p>
                    </div>
                  </div>

                  {/* Preview Customer */}
                  {(customerName.trim() || phoneInput.trim()) && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                        Destinatario
                      </p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900">
                        {[
                          customerName.trim() ? `Cliente: ${customerName.trim()}` : '',
                          phoneInput.trim() ? `Recapito: ${phoneInput.trim()}` : '',
                        ]
                          .filter(Boolean)
                          .join('  |  ')}
                      </p>
                    </div>
                  )}

                  {/* Preview Multi-item Table */}
                  <div>
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-700">
                      {pricing.items.length > 1
                        ? `Riepilogo ricambi e interventi (${pricing.items.length})`
                        : 'Dettaglio intervento preventivato'}
                    </p>
                    <div className="overflow-hidden rounded border border-slate-200">
                      <div className="grid grid-cols-12 bg-blue-600 px-2.5 py-1.5 text-[9.5px] font-bold uppercase text-white">
                        {hasDeviceOrQualityDetails ? (
                          <>
                            <span className="col-span-3">Tipologia</span>
                            <span className="col-span-4">Dispositivo / Qualità</span>
                          </>
                        ) : (
                          <span className="col-span-7">Descrizione ricambio / intervento</span>
                        )}
                        <span className="col-span-1 text-center">Q.tà</span>
                        <span className="col-span-2 text-right">Unitario</span>
                        <span className="col-span-2 text-right">Totale</span>
                      </div>
                      <div className="divide-y divide-slate-200">
                        {pricing.items.map((item, idx) => {
                          const dev = [item.brand?.trim(), item.model?.trim()]
                            .filter(Boolean)
                            .join(' ');
                          const devLabel = dev
                            ? item.quality?.trim()
                              ? `${dev} (${item.quality.trim()})`
                              : dev
                            : item.quality?.trim() || '—';
                          const availabilityText = formatQuoteSpareAvailability(
                            item.availability,
                            item.expectedArrivalDate
                          );
                          return (
                            <div
                              key={item.id || idx}
                              className="grid grid-cols-12 items-center px-2.5 py-2 text-[10.5px]"
                            >
                              {hasDeviceOrQualityDetails ? (
                                <>
                                  <span className="col-span-3 font-semibold text-slate-900">
                                    {item.category || 'Riparazione'}
                                  </span>
                                  <span className="col-span-4 text-slate-800">
                                    <span className="block">{devLabel}</span>
                                    {availabilityText && (
                                      <span className="mt-0.5 block text-[9.5px] font-medium text-slate-600">
                                        {availabilityText}
                                      </span>
                                    )}
                                  </span>
                                </>
                              ) : (
                                <span className="col-span-7 font-semibold text-slate-900">
                                  <span className="block">{item.category || 'Riparazione'}</span>
                                  {availabilityText && (
                                    <span className="mt-0.5 block text-[9.5px] font-normal text-slate-600">
                                      {availabilityText}
                                    </span>
                                  )}
                                </span>
                              )}
                              <span className="col-span-1 text-center font-mono text-slate-700">
                                {item.quantity}
                              </span>
                              <span className="col-span-2 text-right font-mono text-slate-700">
                                {formatEuro(item.unitPrice)}
                              </span>
                              <span className="col-span-2 text-right font-mono font-bold text-slate-900">
                                {formatEuro(item.lineTotal)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Preview Total Card */}
                  <div className="flex justify-end">
                    <div className="rounded-md border border-emerald-500/50 bg-emerald-50 px-3.5 py-2 text-right space-y-0.5">
                      {(pricing.items.length > 1 || pricing.discountAmount > 0) && (
                        <p className="text-[10px] text-slate-600">
                          Subtotale ricambi:{' '}
                          <span className="font-mono font-semibold">
                            {formatEuro(pricing.subtotal)}
                          </span>
                        </p>
                      )}
                      {pricing.discountAmount > 0 && (
                        <p className="text-[10px] font-bold text-amber-700">
                          {pricing.discountLabel}: -{formatEuro(pricing.discountAmount)}
                        </p>
                      )}
                      <p className="text-[9px] font-bold uppercase tracking-wide text-emerald-800">
                        Totale complessivo (IVA e manodopera incluse)
                      </p>
                      <p className="font-mono text-base font-extrabold text-emerald-900">
                        {formatEuro(pricing.finalTotal)}
                      </p>
                    </div>
                  </div>

                  {/* Preview Notes */}
                  {notes.trim() && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
                        Note e condizioni del preventivo
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-700">{notes.trim()}</p>
                    </div>
                  )}

                  <p className="border-t border-slate-200 pt-2 text-[9.5px] leading-relaxed text-slate-500">
                    Il presente preventivo è comprensivo di ricambio, manodopera tecnica e IVA, ed ha validità di {validityDays} giorni dalla data di emissione.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Customizable WhatsApp Message */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="quote-wa-message"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Messaggio WhatsApp (personalizzabile)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="quote-wa-reset-msg-btn"
                  onClick={handleResetMessage}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Ripristina</span>
                </button>
                <button
                  type="button"
                  data-testid="quote-wa-copy-msg-btn"
                  onClick={() => void handleCopyMessage()}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  {copiedText ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                      <span className="text-emerald-700 dark:text-emerald-400">Copiato</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" aria-hidden="true" />
                      <span>Copia testo</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <textarea
              id="quote-wa-message"
              data-testid="quote-wa-message-input"
              data-preserve-case="true"
              rows={8}
              value={messageText}
              onChange={(e) => {
                userEditedMessageRef.current = true;
                setMessageText(e.target.value);
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
            {!waUrl && (
              <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                Inserisci un numero WhatsApp valido del cliente per aprire direttamente la chat (puoi comunque scaricare il PDF o copiare il messaggio).
              </p>
            )}
          </div>

          {feedback && (
            <div
              role="status"
              data-testid="quote-wa-feedback"
              className="rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200"
            >
              {feedback}
            </div>
          )}
        </div>

        {/* Pre-send Discount Confirmation Overlay */}
        {showPreSendDiscountPrompt && (
          <div
            data-testid="quote-wa-discount-prompt"
            className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[1px]"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400">
                  <Tag className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Vuoi applicare uno sconto prima di inviare?
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    Totale attuale per {pricing.items.length}{' '}
                    {pricing.items.length === 1 ? 'articolo' : 'articoli'}:{' '}
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {formatEuro(pricing.subtotal)}
                    </span>
                    . Puoi applicare uno sconto in percentuale o in euro prima di generare e inviare il PDF.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  data-testid="quote-wa-prompt-apply-discount-btn"
                  onClick={focusDiscountEditor}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3.5 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60"
                >
                  <Percent className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sì, applica sconto</span>
                </button>

                {pendingSendMode === 'share' ? (
                  <button
                    type="button"
                    data-testid="quote-wa-prompt-send-no-discount-btn"
                    onClick={() => {
                      setDiscountDecision('no');
                      setShowPreSendDiscountPrompt(false);
                      void executeNativeSharePdf();
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>No, condividi senza sconto</span>
                  </button>
                ) : waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="quote-wa-prompt-send-no-discount-btn"
                    onClick={() => {
                      setDiscountDecision('no');
                      setShowPreSendDiscountPrompt(false);
                      triggerPdfDownload();
                      setFeedback(
                        `PDF "${pdfFilename}" scaricato! Allegalo nella chat WhatsApp appena aperta (messaggio già compilato).`
                      );
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    <span>No, invia senza sconto</span>
                  </a>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            Chiudi
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canSharePdfFile && (
              <button
                type="button"
                data-testid="quote-wa-native-share-btn"
                onClick={handleNativeShareClick}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Condividi PDF + Testo</span>
              </button>
            )}

            {waUrl ? (
              discountDecision === 'unset' ? (
                <button
                  type="button"
                  data-testid="quote-wa-send-btn"
                  onClick={() => {
                    setPendingSendMode('whatsapp');
                    setShowPreSendDiscountPrompt(true);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Scarica PDF e Apri WhatsApp</span>
                </button>
              ) : (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="quote-wa-send-btn"
                  onClick={() => {
                    triggerPdfDownload();
                    setFeedback(
                      `PDF "${pdfFilename}" scaricato! Allegalo nella chat WhatsApp appena aperta (messaggio già compilato).`
                    );
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                  <span>Scarica PDF e Apri WhatsApp</span>
                </a>
              )
            ) : (
              <button
                type="button"
                disabled
                data-testid="quote-wa-send-btn"
                className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-lg bg-emerald-600/45 px-4 text-xs font-semibold text-white whitespace-nowrap"
              >
                <WhatsAppIcon className="h-4 w-4" />
                <span>Scarica PDF e Apri WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
