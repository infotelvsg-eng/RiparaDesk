import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Loader2,
  Maximize2,
  Printer,
  Stamp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  extractCityFromShopAddress,
  formatEuro,
  isValidPngSignatureDataUrl,
  sanitizeShopLogoDataUrl,
} from '../../shared/logic';
import type { ShopSettings, UsedPurchasePaymentMethod } from '../../shared/types';
import { printElementViaSystemPrinter } from '../utils/printReceipt';
import { A4AutoFitSheet, type A4FitMetrics, type PrintPreviewZoom } from './A4AutoFitSheet';

export interface UsedPurchasePrintData {
  id?: string;
  progressiveNumber?: string;
  sellerLastName: string;
  sellerFirstName: string;
  sellerPhone: string;
  documentType: string;
  documentNumber: string;
  documentIssueDate: string;
  documentExpiryDate: string;
  brand: string;
  model: string;
  imeiOrSerial: string;
  purchasePrice: number;
  paymentMethod: UsedPurchasePaymentMethod;
  purchaseDate: string;
  purchaseTime: string;
  purchasePlace?: string;
  sellerSignature?: string;
  sellerSignedAt?: string;
}

interface PrintUsedPurchaseOverlayProps {
  open: boolean;
  purchase: UsedPurchasePrintData;
  settings: ShopSettings;
  onUploadShopStamp: (stampDataUrl: string) => Promise<void>;
  onClose: () => void;
}

const MAX_STAMP_FILE_BYTES = 4 * 1024 * 1024;
const ALLOWED_STAMP_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function formatItalianDateLabel(isoDate?: string): string {
  const clean = (isoDate || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return clean || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatSignedTimestamp(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossibile leggere il file selezionato.'));
      }
    };
    reader.onerror = () => reject(new Error('Errore durante la lettura del file.'));
    reader.readAsDataURL(file);
  });
}

export function UsedPurchaseDocumentBody({
  purchase,
  settings,
}: {
  purchase: UsedPurchasePrintData;
  settings: ShopSettings;
}) {
  const safeLogo = sanitizeShopLogoDataUrl(settings.shopLogo);
  const safeStamp = sanitizeShopLogoDataUrl(settings.shopStamp);
  const hasValidSellerSignature = isValidPngSignatureDataUrl(purchase.sellerSignature);
  const sellerFullName =
    `${purchase.sellerLastName || ''} ${purchase.sellerFirstName || ''}`.trim() || '—';
  const deviceTitle = `${purchase.brand || ''} ${purchase.model || ''}`.trim() || '—';
  const resolvedPlace =
    (purchase.purchasePlace || '').trim() ||
    extractCityFromShopAddress(settings.shopAddress) ||
    '';
  const signedTimestamp = formatSignedTimestamp(purchase.sellerSignedAt);
  const paymentLabel =
    purchase.paymentMethod === 'bonifico' ? 'Bonifico bancario' : 'Contanti';

  return (
    <div
      data-testid="used-purchase-a4-document"
      className="space-y-4 bg-white text-slate-950"
    >
      {/* 1. INTESTAZIONE: Logo + Dati del negozio + Titolo documento */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-3.5 sm:flex-nowrap print:flex-nowrap">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          {safeLogo && (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white p-1">
              <img
                src={safeLogo}
                alt={`Logo ${settings.shopName}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold leading-tight tracking-tight text-slate-950">
              {settings.shopName || 'Negozio'}
            </h1>
            {settings.shopAddress && (
              <p className="mt-0.5 text-[12.5px] leading-snug text-slate-800">
                {settings.shopAddress}
              </p>
            )}
            {(settings.shopPhone || settings.shopEmail) && (
              <p className="text-[12.5px] leading-snug text-slate-800">
                {settings.shopPhone ? `Tel: ${settings.shopPhone}` : ''}
                {settings.shopPhone && settings.shopEmail ? ' · ' : ''}
                {settings.shopEmail ? `Email: ${settings.shopEmail}` : ''}
              </p>
            )}
            {settings.shopVatNumber && (
              <p className="font-mono text-[12px] font-medium text-slate-800">
                P.IVA: {settings.shopVatNumber}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="inline-block rounded border border-slate-900 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-950">
            Modulo di Acquisto Usato
          </div>
          {purchase.progressiveNumber && (
            <p
              data-testid="print-used-purchase-progressive-number"
              className="mt-1.5 font-mono text-base font-extrabold text-slate-950"
            >
              Modulo N. {purchase.progressiveNumber}
            </p>
          )}
          <p className="mt-1 text-[12.5px] text-slate-800">
            Data operazione:{' '}
            <strong className="font-mono font-bold text-slate-950">
              {formatItalianDateLabel(purchase.purchaseDate)}
            </strong>
          </p>
          {purchase.purchaseTime && (
            <p className="text-[12.5px] text-slate-800">
              Ora:{' '}
              <strong className="font-mono font-bold text-slate-950">
                {purchase.purchaseTime}
              </strong>
            </p>
          )}
        </div>
      </header>

      {/* 2. DATI DEL VENDITORE */}
      <section className="print-avoid-break rounded-lg border border-slate-400 p-3.5">
        <h2 className="border-b border-slate-300 pb-1 text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
          1. Dati Anagrafici del Venditore
        </h2>
        <div className="mt-2.5 grid grid-cols-3 gap-x-4 gap-y-2 text-[13px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Cognome
            </p>
            <p className="mt-0.5 text-[14px] font-bold text-slate-950">
              {purchase.sellerLastName || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Nome
            </p>
            <p className="mt-0.5 text-[14px] font-bold text-slate-950">
              {purchase.sellerFirstName || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Cellulare
            </p>
            <p className="mt-0.5 font-mono text-[14px] font-bold text-slate-950">
              {purchase.sellerPhone || '—'}
            </p>
          </div>
        </div>
      </section>

      {/* 3. DOCUMENTO DI RICONOSCIMENTO */}
      <section className="print-avoid-break rounded-lg border border-slate-400 p-3.5">
        <h2 className="border-b border-slate-300 pb-1 text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
          2. Documento di Riconoscimento
        </h2>
        <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px] sm:grid-cols-4 print:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Tipo documento
            </p>
            <p className="mt-0.5 font-bold text-slate-950">
              {purchase.documentType || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Numero documento
            </p>
            <p className="mt-0.5 font-mono font-bold uppercase text-slate-950">
              {purchase.documentNumber || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Data rilascio
            </p>
            <p className="mt-0.5 font-mono font-semibold text-slate-950">
              {formatItalianDateLabel(purchase.documentIssueDate)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Data scadenza
            </p>
            <p className="mt-0.5 font-mono font-semibold text-slate-950">
              {formatItalianDateLabel(purchase.documentExpiryDate)}
            </p>
          </div>
        </div>
      </section>

      {/* 4. DATI DISPOSITIVO */}
      <section className="print-avoid-break rounded-lg border border-slate-400 p-3.5">
        <h2 className="border-b border-slate-300 pb-1 text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
          3. Dati del Dispositivo Acquistato
        </h2>
        <div className="mt-2.5 grid grid-cols-3 gap-x-4 gap-y-2 text-[13px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Marca
            </p>
            <p className="mt-0.5 text-[14px] font-bold text-slate-950">
              {purchase.brand || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Modello
            </p>
            <p className="mt-0.5 text-[14px] font-bold text-slate-950">
              {purchase.model || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              IMEI / Numero Seriale
            </p>
            <p className="mt-0.5 break-all font-mono text-[14px] font-bold uppercase text-slate-950">
              {purchase.imeiOrSerial || '—'}
            </p>
          </div>
        </div>
      </section>

      {/* 5. CORRISPETTIVO E PAGAMENTO */}
      <section className="print-avoid-break rounded-lg border border-slate-400 bg-slate-50/70 p-3.5">
        <h2 className="border-b border-slate-300 pb-1 text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
          4. Corrispettivo e Modalità di Pagamento
        </h2>
        <div className="mt-2.5 grid grid-cols-3 gap-x-4 gap-y-2 text-[13px]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Prezzo di acquisto pattuito
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-slate-950">
              {formatEuro(Number(purchase.purchasePrice) || 0)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Tipo pagamento
            </p>
            <p className="mt-1 text-[14px] font-bold text-slate-950">{paymentLabel}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Data e ora registrazione
            </p>
            <p className="mt-1 font-mono text-[13.5px] font-bold tabular-nums text-slate-950">
              {formatItalianDateLabel(purchase.purchaseDate)}
              {purchase.purchaseTime ? ` · ${purchase.purchaseTime}` : ''}
            </p>
          </div>
        </div>
      </section>

      {/* 6. DICHIARAZIONE DI LECITA PROVENIENZA E CESSIONE */}
      <section className="print-avoid-break rounded-lg border border-slate-300 bg-white p-3.5 text-[12px] leading-relaxed text-slate-900">
        <h2 className="mb-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
          Dichiarazione di Lecita Provenienza e Cessione
        </h2>
        <p>
          Il/La sottoscritto/a{' '}
          <strong className="font-bold text-slate-950">{sellerFullName}</strong> dichiara, sotto
          la propria personale responsabilità, che i dati anagrafici e gli estremi del documento
          di riconoscimento sopra riportati corrispondono al vero, di essere legittimo/a
          proprietario/a del dispositivo{' '}
          <strong className="font-bold text-slate-950">{deviceTitle}</strong> (IMEI/Seriale:{' '}
          <strong className="font-mono font-bold text-slate-950">
            {purchase.imeiOrSerial || '—'}
          </strong>
          ), che lo stesso è di lecita provenienza, libero da vincoli, finanziamenti residui,
          blocchi operatore o account personali, e di cederne definitivamente la proprietà a{' '}
          <strong className="font-bold text-slate-950">
            {settings.shopName || "l'acquirente"}
          </strong>{' '}
          ricevendo a saldo il corrispettivo indicato di{' '}
          <strong className="font-mono font-bold text-slate-950">
            {formatEuro(Number(purchase.purchasePrice) || 0)}
          </strong>{' '}
          ({paymentLabel}).
        </p>
      </section>

      {/* 7. PIÈ DI PAGINA: Luogo, Data, Firma venditore, Firma acquirente (Timbro negozio) */}
      <footer className="print-avoid-break space-y-5 border-t-2 border-slate-900 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-4 text-[13.5px] text-slate-950">
          <div>
            <span className="font-bold text-slate-700">Luogo:</span>{' '}
            <span className="inline-block min-w-[160px] border-b border-slate-500 pb-0.5 font-semibold text-slate-950">
              {resolvedPlace || '\u00A0'}
            </span>
          </div>
          <div>
            <span className="font-bold text-slate-700">Data:</span>{' '}
            <span className="inline-block min-w-[120px] border-b border-slate-500 pb-0.5 font-mono font-semibold text-slate-950">
              {formatItalianDateLabel(purchase.purchaseDate)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-10 pt-1 text-[13px] text-slate-900">
          {/* Firma venditore */}
          <div>
            <p className="font-extrabold uppercase tracking-wide text-[11.5px] text-slate-900">
              Firma Venditore
            </p>
            <div className="mt-2 flex h-24 items-end justify-start">
              {hasValidSellerSignature && (
                <img
                  src={purchase.sellerSignature}
                  alt={`Firma venditore ${sellerFullName}`}
                  data-testid="print-used-purchase-seller-signature"
                  className="max-h-24 max-w-full object-contain object-left"
                />
              )}
            </div>
            <div className="border-b border-slate-600" />
            <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-700">
              <span className="font-medium truncate">{sellerFullName}</span>
              {signedTimestamp && (
                <span className="font-mono text-[10.5px] text-slate-500 shrink-0">
                  Firmato il {signedTimestamp}
                </span>
              )}
            </div>
          </div>

          {/* Firma acquirente (Timbro del negozio) */}
          <div>
            <p className="font-extrabold uppercase tracking-wide text-[11.5px] text-slate-900">
              Firma Acquirente (Timbro del Negozio)
            </p>
            <div className="mt-2 flex h-24 items-end justify-start">
              {safeStamp && (
                <img
                  src={safeStamp}
                  alt={`Timbro ${settings.shopName}`}
                  data-testid="print-used-purchase-shop-stamp"
                  referrerPolicy="no-referrer"
                  className="max-h-24 max-w-full object-contain object-left"
                />
              )}
            </div>
            <div className="border-b border-slate-600" />
            <p className="mt-1 text-[11px] font-medium text-slate-700">
              {settings.shopName || 'Acquirente'}
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PrintUsedPurchaseOverlay({
  open,
  purchase,
  settings,
  onUploadShopStamp,
  onClose,
}: PrintUsedPurchaseOverlayProps) {
  const [autoFitA4, setAutoFitA4] = useState(true);
  const [previewZoom, setPreviewZoom] = useState<PrintPreviewZoom>('fit');
  const [fitMetrics, setFitMetrics] = useState<A4FitMetrics | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printNotice, setPrintNotice] = useState('');
  const [uploadingStamp, setUploadingStamp] = useState(false);
  const [stampError, setStampError] = useState('');
  const [stampSuccess, setStampSuccess] = useState('');

  const sheetRawRef = useRef<HTMLDivElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);

  const safeStamp = sanitizeShopLogoDataUrl(settings.shopStamp);

  const handleMetricsChange = useCallback((metrics: A4FitMetrics) => {
    setFitMetrics(metrics);
  }, []);

  useEffect(() => {
    if (!open) return;
    setPrintNotice('');
    setStampError('');
    setStampSuccess('');
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleStampFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setStampError('');
    setStampSuccess('');
    if (!ALLOWED_STAMP_MIME_TYPES.has(file.type)) {
      setStampError('Formato non supportato. Carica un file PNG, JPG o WEBP per il timbro.');
      return;
    }
    if (file.size > MAX_STAMP_FILE_BYTES) {
      setStampError('Il file del timbro supera i 4 MB. Scegli un’immagine più leggera.');
      return;
    }

    setUploadingStamp(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const safe = sanitizeShopLogoDataUrl(dataUrl);
      if (!safe) {
        setStampError('Immagine del timbro non valida.');
        return;
      }
      await onUploadShopStamp(safe);
      setStampSuccess('Timbro del negozio salvato e inserito nel modulo.');
      window.setTimeout(() => setStampSuccess(''), 3500);
    } catch (err) {
      setStampError(
        err instanceof Error ? err.message : 'Errore durante il caricamento del timbro.'
      );
    } finally {
      setUploadingStamp(false);
    }
  };

  const handleRemoveStamp = async () => {
    setStampError('');
    setStampSuccess('');
    setUploadingStamp(true);
    try {
      await onUploadShopStamp('');
      setStampSuccess('Timbro del negozio rimosso.');
      window.setTimeout(() => setStampSuccess(''), 3000);
    } catch (err) {
      setStampError(
        err instanceof Error ? err.message : 'Errore durante la rimozione del timbro.'
      );
    } finally {
      setUploadingStamp(false);
    }
  };

  const handlePrintNow = async () => {
    const el = sheetRawRef.current;
    if (!el || printing) return;
    setPrinting(true);
    setPrintNotice('');
    try {
      const sellerSlug = `${purchase.sellerLastName || ''}_${purchase.sellerFirstName || ''}`
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 40);
      const docTitle = `Modulo_Acquisto_Usato_${sellerSlug || purchase.purchaseDate || 'A4'}`;
      const outcome = await printElementViaSystemPrinter(el, docTitle, {
        autoFitA4,
        paperFormat: 'a4',
      });
      if (outcome === 'blocked') {
        try {
          window.print();
        } catch {
          setPrintNotice(
            'La finestra di stampa del browser è stata bloccata in questo riquadro. Premi Ctrl+P per stampare il foglio A4.'
          );
        }
      }
    } finally {
      setPrinting(false);
    }
  };

  if (!open) return null;

  const scalePercent = fitMetrics ? Math.round(fitMetrics.scale * 100) : 100;

  const overlayContent = (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 p-3 sm:p-6 print-receipt-portal print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label="Anteprima di stampa modulo acquisto usato A4"
    >
      <div className="mx-auto max-w-[940px] rounded-xl bg-white p-4 shadow-2xl sm:p-6 print-only-container">
        {/* Top Toolbar (hidden on print) */}
        <div className="mb-4 space-y-3 border-b border-slate-200 pb-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Modulo Acquisto Usato (Formato A4)
              </h2>
              <p className="text-xs text-slate-600">
                Intestazione negozio in alto · Luogo, data, firma venditore e timbro acquirente in basso
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={stampInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleStampFileChange(e)}
              />

              {!safeStamp ? (
                <button
                  type="button"
                  disabled={uploadingStamp}
                  onClick={() => stampInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {uploadingStamp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  )}
                  <span>Carica timbro negozio</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={uploadingStamp}
                    onClick={() => stampInputRef.current?.click()}
                    title="Modifica timbro del negozio"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60 cursor-pointer"
                  >
                    {uploadingStamp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Stamp className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    )}
                    <span>Modifica timbro</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingStamp}
                    onClick={() => void handleRemoveStamp()}
                    title="Rimuovi timbro negozio"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={printing}
                data-testid="print-used-purchase-now-btn"
                onClick={() => void handlePrintNow()}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
              >
                {printing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Printer className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{printing ? 'Avvio stampa...' : 'Stampa A4'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi anteprima modulo"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {stampSuccess && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{stampSuccess}</span>
            </div>
          )}

          {stampError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {stampError}
            </div>
          )}

          {printNotice && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {printNotice}
            </div>
          )}

          {/* Secondary options bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={autoFitA4}
                onClick={() => setAutoFitA4((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  autoFitA4
                    ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Check
                  className={`h-3.5 w-3.5 ${autoFitA4 ? 'opacity-100' : 'opacity-30'}`}
                  aria-hidden="true"
                />
                <span>Adatta automaticamente a 1 foglio A4</span>
              </button>

              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Maximize2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {autoFitA4
                  ? `Foglio A4 (1 di 1) · Scala ${scalePercent}%`
                  : 'Scala originale 100%'}
              </span>
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Zoom anteprima A4">
              <span className="mr-1 text-slate-500">Zoom foglio:</span>
              {(
                [
                  { id: 'fit', label: 'Adatta' },
                  { id: 0.85, label: '85%' },
                  { id: 1, label: '100%' },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => setPreviewZoom(opt.id)}
                  className={`rounded-md border px-2 py-1 text-xs font-semibold cursor-pointer ${
                    previewZoom === opt.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <A4AutoFitSheet
          autoFit={autoFitA4}
          showPrintPreview
          previewZoom={previewZoom}
          rawContentRef={sheetRawRef}
          onMetricsChange={handleMetricsChange}
        >
          <UsedPurchaseDocumentBody purchase={purchase} settings={settings} />
        </A4AutoFitSheet>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlayContent, document.body);
  }
  return overlayContent;
}
