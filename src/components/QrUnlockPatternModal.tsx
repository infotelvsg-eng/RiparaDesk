import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl } from '../../shared/logic';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';

interface QrUnlockPatternModalProps {
  open: boolean;
  repairId: string;
  ticketNumber: string;
  customerPhone?: string;
  customerName?: string;
  onPatternAcquired: (pattern: number[]) => void;
  onClose: () => void;
}

function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  if (totalSeconds >= 3600) {
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function toSafeHttpUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function QrUnlockPatternModal({
  open,
  repairId,
  ticketNumber,
  customerPhone,
  customerName,
  onPatternAcquired,
  onClose,
}: QrUnlockPatternModalProps) {
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [patternUrl, setPatternUrl] = useState('');
  const [remoteMode, setRemoteMode] = useState<'tunnel' | 'public_origin' | 'lan_only' | null>(
    null
  );
  const [remoteNotice, setRemoteNotice] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [remainingMs, setRemainingMs] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showManualLink, setShowManualLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const onAcquiredRef = useRef(onPatternAcquired);
  onAcquiredRef.current = onPatternAcquired;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const generateQrSession = useCallback(async () => {
    if (!repairId) return;
    setLoadingQr(true);
    setQrError('');
    setRemoteNotice('');
    setCopiedLink(false);
    setShowManualLink(false);
    try {
      const session = await api.createPatternSession(repairId);
      const fallbackUrl = new URL(window.location.origin);
      fallbackUrl.searchParams.set('patternToken', session.token);

      const safeRemote = toSafeHttpUrl(session.remoteUrl);
      const safeLan = toSafeHttpUrl(session.lanUrl);
      const fullUrl = safeRemote || safeLan || fallbackUrl.toString();

      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setSessionToken(session.token);
      setExpiresAt(session.expiresAt);
      setPatternUrl(fullUrl);
      setRemoteMode(session.remoteMode ?? (safeRemote ? 'tunnel' : 'lan_only'));
      setRemoteNotice(session.remoteError ?? '');
      setQrImageUrl(qrDataUrl);
      setRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il QR Code. Riprova tra qualche istante.'
      );
    } finally {
      setLoadingQr(false);
    }
  }, [repairId]);

  useEffect(() => {
    if (!open) {
      setSessionToken(null);
      setExpiresAt(null);
      setPatternUrl('');
      setRemoteMode(null);
      setRemoteNotice('');
      setQrImageUrl('');
      setQrError('');
      setCopiedLink(false);
      setShowManualLink(false);
      return;
    }
    void generateQrSession();
  }, [open, repairId, generateQrSession]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !expiresAt) return;
    const update = () => setRemainingMs(Math.max(0, expiresAt - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [open, expiresAt]);

  // Poll session status every 2s as resilient companion to live WebSocket sync
  useEffect(() => {
    if (!open || !sessionToken || !repairId) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getPatternSessionStatus(repairId, sessionToken);
        if (!active) return;
        if (res.status === 'completed' && Array.isArray(res.pattern) && res.pattern.length >= 2) {
          onAcquiredRef.current(res.pattern);
          setSessionToken(null);
          onCloseRef.current();
        } else if (res.status === 'expired') {
          setQrError('Il QR Code è scaduto. Premi "Rigenera QR Code" per crearne uno nuovo.');
          setSessionToken(null);
        }
      } catch {
        // Silent retry on transient network error
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [open, sessionToken, repairId]);

  const whatsAppShareUrl = useMemo(() => {
    if (!patternUrl || !customerPhone) return null;
    const greeting = customerName?.trim() ? `Gentile ${customerName.trim()},` : 'Buongiorno,';
    const message = `${greeting} per completare i test sulla scheda ${ticketNumber}, può inviarci in modo sicuro il segno di sblocco dal seguente link:\n${patternUrl}`;
    return buildWhatsAppUrl(customerPhone, message);
  }, [patternUrl, customerPhone, customerName, ticketNumber]);

  if (!open) return null;

  const isRemoteActive = remoteMode === 'tunnel' || remoteMode === 'public_origin';

  const handleCopyLink = async () => {
    if (!patternUrl) return;
    const ok = await copyTextToClipboard(patternUrl);
    if (ok) {
      setShowManualLink(false);
      setCopiedLink(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
        copyTimerRef.current = null;
      }, 2200);
    } else {
      setShowManualLink(true);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pattern-qr-modal-title"
      data-testid="pattern-qr-modal"
      data-pattern-url={patternUrl}
      data-remote-mode={remoteMode ?? ''}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="pattern-qr-modal-title"
                className="truncate text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Segno di sblocco da smartphone tramite QR Code
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scheda <span className="font-mono font-semibold">{ticketNumber}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra QR segno di sblocco"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Smartphone className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Fai inquadrare il QR Code o invia il link al cliente anche a distanza</span>
          </div>

          {loadingQr || (!qrImageUrl && !qrError) ? (
            <div className="mx-auto my-4 flex h-[204px] w-[204px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--app-accent)]" aria-hidden="true" />
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Attivazione link remoto e QR Code...
              </span>
            </div>
          ) : qrError ? (
            <div
              role="alert"
              className="my-4 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-4 py-4 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {qrError}
            </div>
          ) : (
            <>
              <div className="mx-auto my-2 inline-block rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                <img
                  src={qrImageUrl}
                  alt={`QR Code inserimento segno di sblocco per scheda ${ticketNumber}`}
                  data-testid="pattern-qr-image"
                  width={204}
                  height={204}
                  className="block h-[196px] w-[196px] sm:h-[204px] sm:w-[204px]"
                />
              </div>

              {isRemoteActive ? (
                <div
                  data-testid="pattern-remote-status"
                  className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Link remoto attivo · Funziona anche fuori dalla rete Wi-Fi (4G/5G)</span>
                </div>
              ) : (
                <div
                  data-testid="pattern-remote-status"
                  className="mx-auto mt-2 max-w-md rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-left text-[11px] text-amber-900 dark:text-amber-200"
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Solo rete Wi-Fi locale (link remoto non raggiungibile)</span>
                  </div>
                  {remoteNotice && <p className="mt-0.5 text-[11px] opacity-90">{remoteNotice}</p>}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                  In attesa del segno di sblocco dal cellulare...
                </span>
                {expiresAt && (
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Validità: {formatRemainingTime(remainingMs)}
                  </span>
                )}
              </div>

              <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Appena il cliente traccia e conferma il segno di sblocco dal proprio smartphone, la sequenza viene salvata automaticamente sulla scheda (anche se chiudi questa finestra).
              </p>

              {showManualLink && patternUrl && (
                <div className="mt-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 text-left">
                  <p className="mb-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                    Copia automatica bloccata dal browser: seleziona il link qui sotto e premi Ctrl+C.
                  </p>
                  <input
                    type="text"
                    readOnly
                    value={patternUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                    aria-label="Link manuale segno di sblocco"
                    className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void generateQrSession()}
              disabled={loadingQr}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rigenera QR Code</span>
            </button>

            {patternUrl && !qrError && (
              <button
                type="button"
                data-testid="copy-pattern-link-btn"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Link copiato</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copia link</span>
                  </>
                )}
              </button>
            )}

            {whatsAppShareUrl && !qrError && (
              <a
                href={whatsAppShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="whatsapp-pattern-link-btn"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Invia WhatsApp</span>
              </a>
            )}
          </div>

          <button
            type="button"
            data-testid="close-pattern-qr-modal-btn"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <span>Chiudi</span>
          </button>
        </div>
      </div>
    </div>
  );
}
