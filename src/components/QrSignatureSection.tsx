import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { isValidPngSignatureDataUrl } from '../../shared/logic';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { resolveQrSessionLink, type QrRemoteMode } from '../utils/qrSessionUrl';
import { QrRemoteStatusBadge } from './QrRemoteStatusBadge';

interface QrSignatureSectionProps {
  repairId: string;
  ticketNumber: string;
  signatureDataUrl?: string;
  signedAt?: string;
  disabled?: boolean;
  onSignatureAcquired: (pngDataUrl: string, signedAt: string) => void;
  onClearSignature: () => void;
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

function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QrSignatureSection({
  repairId,
  ticketNumber,
  signatureDataUrl,
  signedAt,
  disabled = false,
  onSignatureAcquired,
  onClearSignature,
}: QrSignatureSectionProps) {
  const hasSavedSignature = isValidPngSignatureDataUrl(signatureDataUrl);

  const [qrOpen, setQrOpen] = useState(false);
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [signUrl, setSignUrl] = useState('');
  const [remoteMode, setRemoteMode] = useState<QrRemoteMode | null>(null);
  const [remoteNotice, setRemoteNotice] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [justReceived, setJustReceived] = useState(false);

  const onAcquiredRef = useRef(onSignatureAcquired);
  onAcquiredRef.current = onSignatureAcquired;

  // Reset QR state when switching to a different repair ticket
  useEffect(() => {
    setQrOpen(false);
    setLoadingQr(false);
    setQrError('');
    setSessionToken(null);
    setExpiresAt(null);
    setSignUrl('');
    setRemoteMode(null);
    setRemoteNotice('');
    setQrImageUrl('');
    setCopiedLink(false);
    setJustReceived(false);
  }, [repairId]);

  const generateQrSession = useCallback(async () => {
    if (!repairId || disabled) return;
    setLoadingQr(true);
    setQrError('');
    setRemoteNotice('');
    setQrOpen(true);
    setCopiedLink(false);
    try {
      const session = await api.createSignatureSession(repairId);
      const { fullUrl, remoteMode: resolvedMode, remoteNotice: resolvedNotice } =
        resolveQrSessionLink(session, 'signToken');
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
      setSignUrl(fullUrl);
      setRemoteMode(resolvedMode);
      setRemoteNotice(resolvedNotice);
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
  }, [repairId, disabled]);

  // Countdown timer while QR session is open
  useEffect(() => {
    if (!qrOpen || !expiresAt) return;
    const update = () => setRemainingMs(Math.max(0, expiresAt - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [qrOpen, expiresAt]);

  // Poll session status every 2s as resilient companion to live WebSocket sync
  useEffect(() => {
    if (!qrOpen || !sessionToken || !repairId) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getSignatureSessionStatus(repairId, sessionToken);
        if (!active) return;
        if (res.status === 'completed' && res.signatureDataUrl) {
          onAcquiredRef.current(res.signatureDataUrl, res.signedAt || new Date().toISOString());
          setQrOpen(false);
          setSessionToken(null);
          setJustReceived(true);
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
  }, [qrOpen, sessionToken, repairId]);

  // If WebSocket delivered the signature directly while QR was open, close QR panel cleanly
  const prevSigRef = useRef<string | undefined>(signatureDataUrl);
  useEffect(() => {
    if (
      qrOpen &&
      signatureDataUrl &&
      signatureDataUrl !== prevSigRef.current &&
      isValidPngSignatureDataUrl(signatureDataUrl)
    ) {
      setQrOpen(false);
      setSessionToken(null);
      setJustReceived(true);
    }
    prevSigRef.current = signatureDataUrl;
  }, [signatureDataUrl, qrOpen]);

  const [showManualLink, setShowManualLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyLink = async () => {
    if (!signUrl) return;
    const ok = await copyTextToClipboard(signUrl);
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

  const handleDownloadPng = () => {
    if (!signatureDataUrl) return;
    const safeTicket = (ticketNumber || 'scheda').replace(/[^a-zA-Z0-9_-]/g, '_');
    const a = document.createElement('a');
    a.href = signatureDataUrl;
    a.download = `firma-cliente-${safeTicket}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formattedTime = formatSignedTimestamp(signedAt);

  if (qrOpen) {
    return (
      <div
        data-testid="signature-qr-panel"
        data-sign-url={signUrl}
        data-remote-mode={remoteMode ?? ''}
        className="mx-auto flex max-w-xl flex-col items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-6 py-4 text-center"
      >
        <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <Smartphone className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          <span>Inquadra il QR Code con la fotocamera del cellulare</span>
        </div>

        {loadingQr || (!qrImageUrl && !qrError) ? (
          <div className="my-4 flex h-[204px] w-[204px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--app-accent)]" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Attivazione link remoto e QR Code...
            </span>
          </div>
        ) : qrError ? (
          <div
            role="alert"
            className="my-4 w-full max-w-md rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-4 py-4 text-xs font-medium text-red-700 dark:text-red-300"
          >
            {qrError}
          </div>
        ) : (
          <>
            <div className="my-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
              <img
                src={qrImageUrl}
                alt={`QR Code acquisizione firma per scheda ${ticketNumber}`}
                data-testid="signature-qr-image"
                width={204}
                height={204}
                className="block h-[196px] w-[196px] sm:h-[204px] sm:w-[204px]"
              />
            </div>

            <QrRemoteStatusBadge
              remoteMode={remoteMode}
              remoteNotice={remoteNotice}
              testId="signature-remote-status"
            />

            <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                In attesa della firma dal cellulare...
              </span>
              {expiresAt && (
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Validità: {formatRemainingTime(remainingMs)}
                </span>
              )}
            </div>

            <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Appena il cliente conferma la firma sullo smartphone, l’immagine apparirà automaticamente qui nella scheda.
            </p>
          </>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void generateQrSession()}
            disabled={loadingQr}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Rigenera QR Code</span>
          </button>

          {signUrl && !qrError && (
            <button
              type="button"
              data-testid="copy-signature-link-btn"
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
                  <span>Copia link firma</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setQrOpen(false);
              setSessionToken(null);
              setQrError('');
              setShowManualLink(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Chiudi</span>
          </button>
        </div>
        {showManualLink && signUrl && (
          <div className="mt-3 w-full rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 text-left">
            <p className="mb-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
              Copia automatica bloccata: seleziona il link e premi Ctrl+C.
            </p>
            <input
              type="text"
              readOnly
              value={signUrl}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              aria-label="Link manuale firma cliente"
              className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-800 dark:text-slate-200"
            />
          </div>
        )}
      </div>
    );
  }

  if (hasSavedSignature) {
    return (
      <div className="mx-auto max-w-2xl space-y-3" data-testid="customer-signature-saved">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-4">
          <div className="flex min-h-[150px] items-center justify-center">
            <img
              src={signatureDataUrl}
              alt={`Firma cliente scheda ${ticketNumber}`}
              data-testid="customer-signature-img"
              className="max-h-[156px] w-auto max-w-full object-contain select-none"
            />
          </div>
          <div className="pointer-events-none mx-6 border-b border-dashed border-slate-300" />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {justReceived
                ? 'Firma acquisita dal cellulare e salvata sulla scheda'
                : 'Firma PNG acquisita'}
            </span>
            {formattedTime && (
              <span className="font-mono tabular-nums text-slate-500">
                Acquisita il {formattedTime}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            La firma è salvata sulla scheda e viene inclusa automaticamente nella ricevuta di stampa.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scarica PNG</span>
            </button>
            <button
              type="button"
              data-testid="show-signature-qr-btn"
              disabled={disabled}
              onClick={() => void generateQrSession()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <QrCode className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
              <span>Nuova firma via QR Code</span>
            </button>
            <button
              type="button"
              data-testid="clear-signature-btn"
              disabled={disabled}
              onClick={() => {
                setJustReceived(false);
                onClearSignature();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-900/60 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Elimina firma</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="qr-signature-trigger-card"
      className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 px-6 py-8 text-center"
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
        <QrCode className="h-6 w-6" aria-hidden="true" />
      </div>
      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
        Acquisizione firma da cellulare tramite QR Code
      </h4>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Genera un QR Code dedicato a questa scheda: il cliente potrà firmare direttamente dal proprio smartphone o da un dispositivo mobile e la firma verrà riportata automaticamente nell’app.
      </p>
      <button
        type="button"
        data-testid="show-signature-qr-btn"
        disabled={disabled || !repairId}
        onClick={() => void generateQrSession()}
        className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--app-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <QrCode className="h-4 w-4" aria-hidden="true" />
        <span>Mostra QR Code per firma</span>
      </button>
    </div>
  );
}
