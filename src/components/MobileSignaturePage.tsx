import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, PenTool, Smartphone } from 'lucide-react';
import { api, type PublicSignatureSessionInfo } from '../utils/api';
import { CustomerSignaturePad } from './CustomerSignaturePad';

interface MobileSignaturePageProps {
  token: string;
}

function formatTimeLabel(iso?: string): string {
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

export function MobileSignaturePage({ token }: MobileSignaturePageProps) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<PublicSignatureSessionInfo | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .fetchPublicSignatureSession(token)
      .then((res) => {
        if (cancelled) return;
        setInfo(res);
        if (res.completed) {
          setSubmittedAt(res.signedAt || new Date().toISOString());
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Sessione firma non valida o scaduta. Genera un nuovo QR code dal gestionale.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSaveSignature = async (pngDataUrl: string) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.submitPublicSignature(token, pngDataUrl);
      setSubmittedAt(res.signedAt);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Impossibile inviare la firma. Controlla la connessione e riprova.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isOperatorSignature = info?.kind === 'operator';
  const isUsedPurchaseSignature = info?.kind === 'used_purchase';

  return (
    <div
      data-testid="mobile-signature-page"
      className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <PenTool className="h-4.5 w-4.5 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {info?.shopName || 'Acquisizione Firma'}
                </p>
                <p className="text-[11px] text-slate-300">
                  {isOperatorSignature
                    ? 'Firma digitale del tecnico'
                    : isUsedPurchaseSignature
                      ? 'Firma digitale venditore — Acquisto usato'
                      : 'Firma digitale accettazione riparazione'}
                </p>
              </div>
            </div>
            {info?.ticketNumber && (
              <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-white">
                {info.ticketNumber}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-slate-500" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-600">
                Caricamento modulo di firma...
              </p>
            </div>
          ) : error ? (
            <div
              data-testid="mobile-signature-error"
              role="alert"
              className="flex flex-col items-center gap-3 py-8 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-base font-bold text-slate-900">
                QR Code non disponibile
              </h1>
              <p className="max-w-sm text-sm text-slate-600">{error}</p>
            </div>
          ) : submittedAt ? (
            <div
              data-testid="mobile-signature-success"
              className="flex flex-col items-center gap-3 py-8 text-center"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                Firma acquisita con successo!
              </h1>
              <p className="max-w-sm text-sm text-slate-600">
                {isOperatorSignature ? (
                  <>
                    La firma del tecnico{' '}
                    <span className="font-semibold text-slate-900">
                      {info?.customerDisplay || 'Tecnico'}
                    </span>{' '}
                    è stata inviata automaticamente al gestionale per la stampa delle ricevute. Puoi chiudere questa pagina.
                  </>
                ) : isUsedPurchaseSignature ? (
                  <>
                    La firma del venditore{' '}
                    <span className="font-semibold text-slate-900">
                      {info?.customerDisplay || 'Venditore'}
                    </span>{' '}
                    è stata inviata automaticamente al modulo di acquisto usato. Puoi chiudere questa pagina.
                  </>
                ) : (
                  <>
                    La firma per la scheda{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {info?.ticketNumber}
                    </span>{' '}
                    è stata inviata automaticamente al gestionale. Puoi chiudere questa pagina.
                  </>
                )}
              </p>
              {formatTimeLabel(submittedAt) && (
                <p className="text-xs font-mono text-slate-500">
                  Registrata il {formatTimeLabel(submittedAt)}
                </p>
              )}
            </div>
          ) : info ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">
                    {isOperatorSignature
                      ? 'Tecnico'
                      : isUsedPurchaseSignature
                        ? 'Venditore'
                        : 'Cliente'}
                  </span>
                  <span className="font-semibold text-slate-900">{info.customerDisplay}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">
                    {isOperatorSignature ? 'Utilizzo' : 'Dispositivo'}
                  </span>
                  <span className="font-semibold text-slate-900">{info.deviceLabel}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Smartphone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  Apponi la firma con il dito nel riquadro qui sotto e premi{' '}
                  <strong>Salva firma PNG</strong>.
                </span>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {submitError}
                </div>
              )}

              <div className={submitting ? 'pointer-events-none opacity-60' : ''}>
                <CustomerSignaturePad
                  ticketNumber={info.ticketNumber}
                  onSaveSignature={(pngDataUrl) => {
                    void handleSaveSignature(pngDataUrl);
                  }}
                  onClearSignature={() => {}}
                />
              </div>

              {submitting && (
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Invio firma al gestionale in corso...</span>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
