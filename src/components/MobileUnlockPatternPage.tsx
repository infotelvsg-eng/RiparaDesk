import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Send,
  Smartphone,
} from 'lucide-react';
import { api, type PublicPatternSessionInfo } from '../utils/api';
import { UnlockPatternPad } from './UnlockPatternPad';

interface MobileUnlockPatternPageProps {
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

export function MobileUnlockPatternPage({ token }: MobileUnlockPatternPageProps) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<PublicPatternSessionInfo | null>(null);
  const [error, setError] = useState('');
  const [pattern, setPattern] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .fetchPublicPatternSession(token)
      .then((res) => {
        if (cancelled) return;
        setInfo(res);
        if (res.completed) {
          setSubmittedAt(res.capturedAt || new Date().toISOString());
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Sessione non valida o scaduta. Genera un nuovo QR code dal gestionale.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async () => {
    if (pattern.length < 2) {
      setSubmitError('Traccia almeno 2 punti sulla griglia prima di inviare.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.submitPublicPattern(token, pattern);
      setPattern([]);
      setSubmittedAt(res.capturedAt);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Impossibile inviare il segno di sblocco. Controlla la connessione e riprova.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="mobile-pattern-page"
      className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <Lock className="h-4.5 w-4.5 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {info?.shopName || 'Segno di Sblocco'}
                </p>
                <p className="text-[11px] text-slate-300">
                  Inserimento segno di sblocco dispositivo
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
                Caricamento griglia di sblocco...
              </p>
            </div>
          ) : error ? (
            <div
              data-testid="mobile-pattern-error"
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
              data-testid="mobile-pattern-success"
              className="flex flex-col items-center gap-3 py-8 text-center"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
              </div>
              <h1 className="text-lg font-bold text-slate-900">
                Segno di sblocco inviato!
              </h1>
              <p className="max-w-sm text-sm text-slate-600">
                Il segno di sblocco per la scheda{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {info?.ticketNumber}
                </span>{' '}
                è stato registrato automaticamente nel gestionale. Puoi chiudere questa pagina.
              </p>
              {formatTimeLabel(submittedAt) && (
                <p className="text-xs font-mono text-slate-500">
                  Registrato il {formatTimeLabel(submittedAt)}
                </p>
              )}
            </div>
          ) : info ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Cliente</span>
                  <span className="font-semibold text-slate-900">{info.customerDisplay}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Dispositivo</span>
                  <span className="font-semibold text-slate-900">{info.deviceLabel}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600">
                <Smartphone className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span>
                  Traccia il segno di sblocco sulla griglia qui sotto e premi{' '}
                  <strong>Conferma e invia segno</strong>.
                </span>
              </div>

              <UnlockPatternPad
                variant="mobile"
                value={pattern}
                onChange={(next) => {
                  setPattern(next);
                  if (submitError) setSubmitError('');
                }}
              />

              {submitError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {submitError}
                </div>
              )}

              <button
                type="button"
                data-testid="mobile-pattern-submit-btn"
                disabled={submitting || pattern.length < 2}
                onClick={() => void handleSubmit()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                    <span>Invio in corso...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Conferma e invia segno</span>
                  </>
                )}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
