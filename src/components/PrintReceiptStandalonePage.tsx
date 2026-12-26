import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Loader2, Printer } from 'lucide-react';
import { api, type PublicPrintSessionPayload } from '../utils/api';
import {
  THERMAL_80MM_PAGE_WIDTH_MM,
  THERMAL_80MM_PRINT_MARGIN_MM,
  type ReceiptPaperFormat,
} from '../utils/printReceipt';
import { A4AutoFitSheet, type A4FitMetrics, type PrintPreviewZoom } from './A4AutoFitSheet';
import { ReceiptDocumentBody, ThermalAcceptanceReceipt80mmBody } from './PrintReceiptOverlay';

interface PrintReceiptStandalonePageProps {
  token: string;
}

export function PrintReceiptStandalonePage({ token }: PrintReceiptStandalonePageProps) {
  const initialAutoFit = useMemo(() => {
    if (typeof window === 'undefined') return true;
    const param = new URLSearchParams(window.location.search).get('autoFit');
    return param !== '0';
  }, []);

  const paperFormat = useMemo<ReceiptPaperFormat>(() => {
    if (typeof window === 'undefined') return 'a4';
    const param = new URLSearchParams(window.location.search).get('paperFormat');
    return param === 'thermal80mm' ? 'thermal80mm' : 'a4';
  }, []);

  const initialIncludeConditions = useMemo(() => {
    if (typeof window === 'undefined') return true;
    const param = new URLSearchParams(window.location.search).get('includeConditions');
    return param !== '0';
  }, []);

  const isSilentElectron = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('silentElectron') === '1';
  }, []);

  const isThermal80mm = paperFormat === 'thermal80mm';

  const [payload, setPayload] = useState<PublicPrintSessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [autoFitA4, setAutoFitA4] = useState(initialAutoFit);
  const [includeConditions, setIncludeConditions] = useState(initialIncludeConditions);
  const [showPrintPreview, setShowPrintPreview] = useState(true);
  const [previewZoom, setPreviewZoom] = useState<PrintPreviewZoom>('fit');
  const [fitMetrics, setFitMetrics] = useState<A4FitMetrics | null>(null);
  const autoPrintedRef = useRef(false);

  const handleMetricsChange = useCallback((next: A4FitMetrics) => {
    setFitMetrics(next);
  }, []);

  useEffect(() => {
    if (!isThermal80mm) return;
    document.body.classList.add('printing-thermal-80mm');
    return () => {
      document.body.classList.remove('printing-thermal-80mm');
    };
  }, [isThermal80mm]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .fetchPublicPrintSession(token)
      .then((res) => {
        if (!active) return;
        setPayload(res);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          err instanceof Error ? err.message : 'Sessione di stampa non valida o scaduta.';
        setError(msg);
        if (isSilentElectron) {
          document.documentElement.dataset.electronPrintError = msg;
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, isSilentElectron]);

  const readyToAutoPrint = Boolean(payload && (isThermal80mm || fitMetrics?.ready));

  useEffect(() => {
    if (!payload || !readyToAutoPrint || autoPrintedRef.current) return;
    autoPrintedRef.current = true;

    const isDelivery = payload.mode === 'consegna';
    document.title = `${
      isDelivery
        ? 'Ricevuta di Consegna'
        : isThermal80mm
          ? 'Ricevuta di Accettazione 80mm'
          : 'Ricevuta di Accettazione'
    } ${payload.repair.ticketNumber} - ${payload.settings.shopName}`;
    document.documentElement.classList.remove('dark');

    let cancelled = false;
    const triggerSystemPrint = async () => {
      const images = Array.from(document.querySelectorAll('img'));
      await Promise.race([
        Promise.all([
          ...images.map(
            (img) =>
              new Promise<void>((resolve) => {
                if (img.complete) {
                  resolve();
                  return;
                }
                const done = () => {
                  img.removeEventListener('load', done);
                  img.removeEventListener('error', done);
                  resolve();
                };
                img.addEventListener('load', done);
                img.addEventListener('error', done);
              })
          ),
          'fonts' in document && document.fonts?.ready
            ? document.fonts.ready.catch(() => undefined)
            : Promise.resolve(),
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);

      if (cancelled) return;
      setTimeout(() => {
        if (!cancelled) {
          if (isSilentElectron) {
            document.documentElement.dataset.electronPrintReady = 'true';
          } else {
            window.focus();
            window.print();
          }
        }
      }, 180);
    };

    void triggerSystemPrint();
    return () => {
      cancelled = true;
    };
  }, [payload, readyToAutoPrint, isThermal80mm, isSilentElectron]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-800">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <Loader2 className="h-5 w-5 animate-spin text-blue-600" aria-hidden="true" />
          <span className="text-sm font-medium">
            {isThermal80mm
              ? 'Preparazione ricevuta su rotolo 80 mm...'
              : 'Preparazione documento di stampa A4...'}
          </span>
        </div>
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-slate-800">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <AlertCircle className="mx-auto h-8 w-8 text-red-600" aria-hidden="true" />
          <h1 className="mt-3 text-base font-bold text-slate-900">
            Documento di stampa non disponibile
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {error || 'La sessione di stampa è scaduta. Riapri la ricevuta dalla scheda.'}
          </p>
        </div>
      </div>
    );
  }

  const isDelivery = payload.mode === 'consegna';
  const scalePercent = Math.round((autoFitA4 ? (fitMetrics?.scale ?? 1) : 1) * 100);

  if (isThermal80mm) {
    return (
      <div className="min-h-screen bg-slate-100 px-3 py-4 sm:px-6 sm:py-6 print:min-h-0 print:bg-white print:p-0">
        <style>{`@media print { @page { size: ${THERMAL_80MM_PAGE_WIDTH_MM}mm auto; margin: ${THERMAL_80MM_PRINT_MARGIN_MM}mm; } }`}</style>
        <div className="mx-auto mb-4 max-w-[520px] space-y-2.5 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-sm font-bold text-slate-900">
                Ricevuta di Accettazione (Rotolo 80mm) · {payload.repair.ticketNumber}
              </h1>
              <p className="text-xs text-slate-600">
                Carta termica a rotolo · Larghezza 80 mm · Margini minimi (1,5 mm)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                window.focus();
                window.print();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Stampa ora</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
            <button
              type="button"
              role="switch"
              aria-checked={includeConditions}
              onClick={() => setIncludeConditions((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold ${
                includeConditions
                  ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Check
                className={`h-3.5 w-3.5 ${includeConditions ? 'opacity-100' : 'opacity-30'}`}
                aria-hidden="true"
              />
              <span>Includi condizioni di accettazione</span>
            </button>
            <span className="font-mono text-[11px] font-semibold text-slate-600">
              80 mm · Margini 1,5 mm
            </span>
          </div>
        </div>

        <div className="mx-auto flex justify-center print-only-container print:block">
          <div className="thermal-80mm-sheet w-[80mm] max-w-full rounded-sm border border-slate-300 bg-white px-[1.5mm] py-[2mm] shadow-md print:w-[77mm] print:border-0 print:p-0 print:shadow-none">
            <ThermalAcceptanceReceipt80mmBody
              repair={payload.repair}
              settings={payload.settings}
              statuses={payload.statuses}
              resolvedTechnicianSignature={payload.technicianSignature}
              includeConditions={includeConditions}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 px-3 py-4 sm:px-6 sm:py-6 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto mb-4 max-w-[940px] space-y-2.5 rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-sm no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-sm font-bold text-slate-900">
              {isDelivery
                ? `Ricevuta di Consegna (A4) · ${payload.repair.ticketNumber}`
                : `Ricevuta di Accettazione (A4) · ${payload.repair.ticketNumber}`}
            </h1>
            <p className="text-xs text-slate-600">
              Anteprima foglio A4 · Adattamento automatico su 1 foglio (Scala {scalePercent}%)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPrintPreview((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                showPrintPreview
                  ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {showPrintPreview ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nascondi anteprima foglio</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mostra anteprima di stampa</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                window.focus();
                window.print();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Stampa ora</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
          <button
            type="button"
            role="switch"
            aria-checked={autoFitA4}
            onClick={() => setAutoFitA4((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold ${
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

          {showPrintPreview && (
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
                  className={`rounded-md border px-2 py-1 text-xs font-semibold ${
                    previewZoom === opt.id
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[940px] print-only-container">
        <A4AutoFitSheet
          autoFit={autoFitA4}
          showPrintPreview={showPrintPreview}
          previewZoom={previewZoom}
          onMetricsChange={handleMetricsChange}
        >
          <ReceiptDocumentBody
            mode={payload.mode}
            repair={payload.repair}
            settings={payload.settings}
            statuses={payload.statuses}
            resolvedTechnicianSignature={payload.technicianSignature}
          />
        </A4AutoFitSheet>
      </div>
    </div>
  );
}
