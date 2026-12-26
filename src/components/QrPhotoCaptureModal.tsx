import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import type { DevicePhoto, RepairAttachment } from '../../shared/types';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { resolveQrSessionLink, type QrRemoteMode } from '../utils/qrSessionUrl';
import { QrRemoteStatusBadge } from './QrRemoteStatusBadge';

interface QrPhotoCaptureModalProps {
  open: boolean;
  repairId: string;
  ticketNumber: string;
  target?: 'aestheticPhotos' | 'attachments';
  currentPhotos: DevicePhoto[];
  onPhotosSynced: (photos: DevicePhoto[]) => void;
  onAttachmentsSynced?: (attachments: RepairAttachment[]) => void;
  onClose: () => void;
}

function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QrPhotoCaptureModal({
  open,
  repairId,
  ticketNumber,
  target = 'aestheticPhotos',
  currentPhotos,
  onPhotosSynced,
  onAttachmentsSynced,
  onClose,
}: QrPhotoCaptureModalProps) {
  const isAttachmentsTarget = target === 'attachments';
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [remoteMode, setRemoteMode] = useState<QrRemoteMode | null>(null);
  const [remoteNotice, setRemoteNotice] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [remainingMs, setRemainingMs] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showManualLink, setShowManualLink] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [maxPhotos, setMaxPhotos] = useState(20);
  const [sessionUploadedIds, setSessionUploadedIds] = useState<string[]>([]);

  const initialPhotoIdsRef = useRef<Set<string>>(new Set());
  const onPhotosSyncedRef = useRef(onPhotosSynced);
  onPhotosSyncedRef.current = onPhotosSynced;
  const onAttachmentsSyncedRef = useRef(onAttachmentsSynced);
  onAttachmentsSyncedRef.current = onAttachmentsSynced;

  const generateQrSession = useCallback(async () => {
    if (!repairId) return;
    setLoadingQr(true);
    setQrError('');
    setRemoteNotice('');
    setCopiedLink(false);
    try {
      const session = await api.createPhotoSession(repairId, target);
      const { fullUrl, remoteMode: resolvedMode, remoteNotice: resolvedNotice } =
        resolveQrSessionLink(session, 'photoToken');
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
      setPhotoUrl(fullUrl);
      setRemoteMode(resolvedMode);
      setRemoteNotice(resolvedNotice);
      setQrImageUrl(qrDataUrl);
      setMaxPhotos(session.maxPhotos || 20);
      setRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il QR Code per le foto. Riprova tra qualche istante.'
      );
    } finally {
      setLoadingQr(false);
    }
  }, [repairId, target]);

  // Snapshot existing photo IDs and generate QR whenever modal opens
  useEffect(() => {
    if (!open) {
      setSessionToken(null);
      setExpiresAt(null);
      setPhotoUrl('');
      setRemoteMode(null);
      setRemoteNotice('');
      setQrImageUrl('');
      setQrError('');
      setCopiedLink(false);
      setSessionUploadedIds([]);
      return;
    }
    initialPhotoIdsRef.current = new Set(currentPhotos.map((p) => p.id));
    setSessionUploadedIds([]);
    void generateQrSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, repairId, target]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  // Countdown timer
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
        const res = await api.getPhotoSessionStatus(repairId, sessionToken);
        if (!active) return;
        if (res.status === 'expired') {
          setQrError('Il QR Code è scaduto. Premi "Rigenera QR Code" per crearne uno nuovo.');
          setSessionToken(null);
          return;
        }
        if (Array.isArray(res.uploadedIds)) {
          setSessionUploadedIds(res.uploadedIds);
        }
        if (isAttachmentsTarget && Array.isArray(res.attachments)) {
          onAttachmentsSyncedRef.current?.(res.attachments);
        } else if (Array.isArray(res.photos)) {
          onPhotosSyncedRef.current(res.photos);
        }
      } catch {
        // Silent retry on transient network errors
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [open, sessionToken, repairId, isAttachmentsTarget]);

  useEffect(() => {
    if (!open) setShowManualLink(false);
  }, [open]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!open) return null;

  const sessionUploadedSet = new Set(sessionUploadedIds);
  const newlyReceivedPhotos = currentPhotos.filter(
    (p) => sessionUploadedSet.has(p.id) || !initialPhotoIdsRef.current.has(p.id)
  );
  const remainingSlots = Math.max(0, maxPhotos - currentPhotos.length);

  const handleCopyLink = async () => {
    if (!photoUrl) return;
    const ok = await copyTextToClipboard(photoUrl);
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
      aria-labelledby="photo-qr-modal-title"
      data-testid="photo-qr-modal"
      data-photo-url={photoUrl}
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
              <Camera className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="photo-qr-modal-title"
                className="truncate text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                {isAttachmentsTarget
                  ? 'Allega documenti o foto da cellulare tramite QR Code'
                  : 'Allega foto da cellulare tramite QR Code'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scheda <span className="font-mono font-semibold">{ticketNumber}</span> ·{' '}
                {currentPhotos.length}/{maxPhotos}{' '}
                {isAttachmentsTarget ? 'allegati presenti' : 'foto allegate'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi finestra QR foto"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Smartphone className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Inquadra il QR Code con la fotocamera del cellulare</span>
          </div>

          {remainingSlots === 0 && newlyReceivedPhotos.length === 0 ? (
            <div
              role="alert"
              className="my-4 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/40 px-4 py-4 text-xs font-semibold text-amber-800 dark:text-amber-300"
            >
              Questa scheda ha già raggiunto il limite massimo di {maxPhotos} foto allegate. Elimina una foto dalla galleria per aggiungerne di nuove.
            </div>
          ) : loadingQr || (!qrImageUrl && !qrError) ? (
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
                  alt={`QR Code acquisizione foto per scheda ${ticketNumber}`}
                  data-testid="photo-qr-image"
                  width={204}
                  height={204}
                  className="block h-[196px] w-[196px] sm:h-[204px] sm:w-[204px]"
                />
              </div>

              <QrRemoteStatusBadge
                remoteMode={remoteMode}
                remoteNotice={remoteNotice}
                testId="photo-remote-status"
              />

              <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-xs">
                {newlyReceivedPhotos.length > 0 ? (
                  <span
                    data-testid="photo-qr-received-status"
                    className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {newlyReceivedPhotos.length === 1
                      ? '1 foto ricevuta dal cellulare!'
                      : `${newlyReceivedPhotos.length} foto ricevute dal cellulare!`}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
                    In attesa di foto dal cellulare...
                  </span>
                )}
                {expiresAt && (
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Validità: {formatRemainingTime(remainingMs)}
                  </span>
                )}
              </div>

              <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
                Puoi scattare una o più foto in sequenza dallo smartphone: ogni foto verrà allegata automaticamente a questa scheda in tempo reale.
              </p>
            </>
          )}

          {/* Live thumbnail strip of photos received in this QR session */}
          {newlyReceivedPhotos.length > 0 && (
            <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-left">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Foto allegate in questa sessione ({newlyReceivedPhotos.length})
                </span>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  Totale scheda: {currentPhotos.length}/{maxPhotos}
                </span>
              </div>
              <div
                data-testid="photo-qr-received-thumbs"
                className="flex items-center gap-2 overflow-x-auto pb-0.5"
              >
                {newlyReceivedPhotos.filter((p) => Boolean(p.dataUrl)).map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white"
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.name || `Foto ricevuta ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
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

            {photoUrl && !qrError && (
              <button
                type="button"
                data-testid="copy-photo-link-btn"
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
                    <span>Copia link foto</span>
                  </>
                )}
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="close-photo-qr-modal-btn"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
          >
            <span>{newlyReceivedPhotos.length > 0 ? 'Fine' : 'Chiudi'}</span>
          </button>
          {showManualLink && photoUrl && (
            <div className="w-full rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 text-left">
              <p className="mb-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                Copia automatica bloccata: seleziona il link e premi Ctrl+C.
              </p>
              <input
                type="text"
                readOnly
                value={photoUrl}
                onFocus={(e) => e.currentTarget.select()}
                onClick={(e) => e.currentTarget.select()}
                aria-label="Link manuale acquisizione foto"
                className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-800 dark:text-slate-200"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
