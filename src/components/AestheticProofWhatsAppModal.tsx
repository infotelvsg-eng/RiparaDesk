import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import {
  buildAestheticConditionProofWhatsAppMessage,
  buildWhatsAppUrl,
  extractMediaFileExtension,
  formatPhotoCaptureTimestamp,
  getEffectiveAestheticNotes,
} from '../../shared/logic';
import type { DevicePhoto, RepairTicket, ShopSettings } from '../../shared/types';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { resolveQrSessionLink, type QrRemoteMode } from '../utils/qrSessionUrl';
import { QrRemoteStatusBadge } from './QrRemoteStatusBadge';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

interface AestheticProofWhatsAppModalProps {
  open: boolean;
  repair: RepairTicket;
  settings: ShopSettings;
  onClose: () => void;
  onLogCommunication: (info: {
    phone: string;
    message: string;
    photoCount: number;
    channel: 'whatsapp' | 'copia' | 'condivisione';
  }) => void;
}

async function dataUrlToFile(photo: DevicePhoto, index: number): Promise<File | null> {
  try {
    const res = await fetch(photo.dataUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = blob.type || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
    const baseName = (photo.name || `stato-dispositivo-${index + 1}`)
      .replace(/[/\\:*?"<>|]+/g, '_')
      .replace(/\.[^.]+$/, '')
      .slice(0, 60);
    return new File([blob], `${baseName || `foto-${index + 1}`}.${ext}`, { type: mime });
  } catch {
    return null;
  }
}

export function AestheticProofWhatsAppModal({
  open,
  repair,
  settings,
  onClose,
  onLogCommunication,
}: AestheticProofWhatsAppModalProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [messageText, setMessageText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofRemoteMode, setProofRemoteMode] = useState<QrRemoteMode | null>(null);
  const [proofRemoteNotice, setProofRemoteNotice] = useState('');
  const [loadingProofLink, setLoadingProofLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedPhotoId, setCopiedPhotoId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [canShareFiles, setCanShareFiles] = useState(false);
  const userEditedMessageRef = useRef(false);

  const photos = useMemo(() => repair.aestheticPhotos ?? [], [repair.aestheticPhotos]);
  const effectiveNotes = useMemo(
    () =>
      (typeof repair.aestheticNotes === 'string'
        ? repair.aestheticNotes
        : getEffectiveAestheticNotes(repair)
      ).trim(),
    [repair]
  );

  // Detect Web Share API file support (mobile/tablet/modern desktop)
  useEffect(() => {
    if (!open) return;
    let supported = false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function') {
        const probe = new File(['x'], 'probe.jpg', { type: 'image/jpeg' });
        supported = navigator.canShare({ files: [probe] });
      }
    } catch {
      supported = false;
    }
    setCanShareFiles(supported);
  }, [open]);

  // Initialize fields and create real-time public proof link when opened
  useEffect(() => {
    if (!open) {
      setProofUrl('');
      setProofRemoteMode(null);
      setProofRemoteNotice('');
      setLoadingProofLink(false);
      setCopiedText(false);
      setCopiedPhotoId(null);
      setFeedback('');
      userEditedMessageRef.current = false;
      return;
    }

    let cancelled = false;
    userEditedMessageRef.current = false;
    setPhoneInput(repair.customerPhone || repair.customerPhone2 || '');
    setFeedback('');
    setCopiedText(false);
    setCopiedPhotoId(null);

    const baseMessage = buildAestheticConditionProofWhatsAppMessage(repair, settings.shopName);
    setMessageText(baseMessage);

    if (repair.id) {
      setLoadingProofLink(true);
      api
        .createAestheticProofSession(repair.id)
        .then((session) => {
          if (cancelled) return;
          const { fullUrl, remoteMode: resolvedMode, remoteNotice: resolvedNotice } =
            resolveQrSessionLink(session, 'proofToken');
          setProofUrl(fullUrl);
          setProofRemoteMode(resolvedMode);
          setProofRemoteNotice(resolvedNotice);
          if (!userEditedMessageRef.current) {
            setMessageText(
              buildAestheticConditionProofWhatsAppMessage(repair, settings.shopName, {
                proofUrl: fullUrl,
              })
            );
          }
        })
        .catch(() => {
          // Graceful fallback: message works even without public link
        })
        .finally(() => {
          if (!cancelled) setLoadingProofLink(false);
        });
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, repair.id]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const waUrl = buildWhatsAppUrl(phoneInput, messageText);

  const handleCopyMessage = async () => {
    const trimmed = messageText.trim();
    if (!trimmed) return;
    const ok = await copyTextToClipboard(trimmed);
    if (!ok) {
      setFeedback('Copia automatica bloccata dal browser: seleziona il testo del messaggio e premi Ctrl+C.');
      return;
    }
    setCopiedText(true);
    setFeedback('Messaggio di prova copiato e registrato in cronologia.');
    onLogCommunication({
      phone: phoneInput.trim() || '—',
      message: trimmed,
      photoCount: photos.length,
      channel: 'copia',
    });
    setTimeout(() => setCopiedText(false), 2200);
  };

  const handleDownloadPhoto = (photo: DevicePhoto, idx: number) => {
    const ext = extractMediaFileExtension(photo.dataUrl);
    if (!ext || ext === 'pdf') return;
    const baseName = (photo.name || `stato-${repair.ticketNumber}-${idx + 1}`)
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '_')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80);
    const link = document.createElement('a');
    link.href = photo.dataUrl;
    link.download = `${baseName || `stato-${idx + 1}`}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyPhotoImage = async (photo: DevicePhoto) => {
    try {
      const res = await fetch(photo.dataUrl);
      if (!res.ok) throw new Error('Photo fetch failed');
      const blob = await res.blob();
      // ClipboardItem works best with image/png across browsers
      let pngBlob = blob;
      if (blob.type !== 'image/png') {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Image load failed'));
          el.src = photo.dataUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const converted = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png')
          );
          if (converted) pngBlob = converted;
        }
      }
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        setCopiedPhotoId(photo.id);
        setFeedback('Foto copiata negli appunti: puoi incollarla direttamente nella chat WhatsApp.');
        setTimeout(() => setCopiedPhotoId(null), 2200);
        return;
      }
    } catch {
      // Fallback to download
    }
    handleDownloadPhoto(photo, 0);
    setFeedback('Foto scaricata: allegala nella chat WhatsApp.');
  };

  const handleNativeShareWithPhotos = async () => {
    if (!canShareFiles || photos.length === 0) return;
    try {
      const files = (
        await Promise.all(photos.map((p, idx) => dataUrlToFile(p, idx)))
      ).filter((f): f is File => Boolean(f));
      if (files.length === 0) return;
      await navigator.share({
        title: `Prova stato dispositivo · Scheda ${repair.ticketNumber}`,
        text: messageText.trim(),
        files,
      });
      setFeedback('Prova fotografica condivisa con successo e registrata in cronologia.');
      onLogCommunication({
        phone: phoneInput.trim() || '—',
        message: messageText.trim(),
        photoCount: photos.length,
        channel: 'condivisione',
      });
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aesthetic-proof-wa-title"
      data-testid="aesthetic-proof-whatsapp-modal"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
              <WhatsAppIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="aesthetic-proof-wa-title"
                className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Invia prova condizioni dispositivo su WhatsApp
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Scheda {repair.ticketNumber} ·{' '}
                {`${repair.customerLastName} ${repair.customerFirstName}`.trim() || 'Cliente'}
                {repair.brand || repair.model
                  ? ` · ${[repair.brand, repair.model].filter(Boolean).join(' ')}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Chiudi invio prova WhatsApp"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Recipient phone */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="proof-wa-phone"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Numero WhatsApp cliente
              </label>
              {repair.customerPhone && repair.customerPhone2 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPhoneInput(repair.customerPhone)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                      phoneInput === repair.customerPhone
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Principale
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhoneInput(repair.customerPhone2 || '')}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                      phoneInput === repair.customerPhone2
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Telefono 2
                  </button>
                </div>
              )}
            </div>
            <div className="relative mt-1">
              <Phone
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="proof-wa-phone"
                data-testid="proof-wa-phone-input"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="es. 333 1234567"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-9 pr-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>
          </div>

          {/* Attached photos preview strip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Camera className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>
                  Foto stato dispositivo allegate ({photos.length})
                </span>
              </div>
              {proofUrl ? (
                <a
                  href={proofUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="proof-public-preview-link"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <span>Apri anteprima link prova</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : loadingProofLink ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span>Attivazione link remoto...</span>
                </span>
              ) : null}
            </div>

            {proofUrl && proofRemoteMode && (
              <div className="mt-2">
                <QrRemoteStatusBadge
                  remoteMode={proofRemoteMode}
                  remoteNotice={proofRemoteNotice}
                  testId="proof-remote-status"
                  compact
                />
              </div>
            )}

            {photos.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Nessuna foto allegata al momento: puoi comunque inviare subito su WhatsApp le note rilevate
                {effectiveNotes ? '' : ' (o allegare prima una foto con il tasto "Allega foto")'}.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {photos.map((photo, idx) => {
                  const tsLabel = formatPhotoCaptureTimestamp(photo.capturedAt || photo.addedAt);
                  return (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <div className="relative aspect-[4/3] w-full bg-slate-950">
                        <img
                          src={photo.dataUrl}
                          alt={photo.name || `Foto ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        {!photo.timestamped && (
                          <span className="pointer-events-none absolute right-1 bottom-1 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[10px] font-bold text-yellow-300">
                            {tsLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyPhotoImage(photo)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Copia immagine con data/ora per incollarla in WhatsApp"
                        >
                          {copiedPhotoId === photo.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              <span>Copiata</span>
                            </>
                          ) : (
                            <>
                              <ImageIcon className="h-3 w-3" aria-hidden="true" />
                              <span>Copia</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPhoto(photo, idx)}
                          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Scarica foto con data/ora"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>Salva</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Editable WhatsApp proof message */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="proof-wa-message"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Messaggio WhatsApp in tempo reale (modificabile)
              </label>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {messageText.length} caratteri
              </span>
            </div>
            <textarea
              id="proof-wa-message"
              data-testid="proof-wa-message-textarea"
              rows={7}
              value={messageText}
              onChange={(e) => {
                userEditedMessageRef.current = true;
                setMessageText(e.target.value);
              }}
              className="mt-1 w-full resize-y rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
            />
          </div>

          {feedback && (
            <div
              data-testid="proof-wa-feedback"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </div>
          )}

          {!waUrl && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Inserisci un numero di telefono valido del cliente per inviare subito su WhatsApp.
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="proof-wa-copy-btn"
              disabled={!messageText.trim()}
              onClick={() => void handleCopyMessage()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              {copiedText ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Copiato</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copia testo</span>
                </>
              )}
            </button>

            {canShareFiles && photos.length > 0 && (
              <button
                type="button"
                onClick={() => void handleNativeShareWithPhotos()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              >
                <Share2 className="h-4 w-4" aria-hidden="true" />
                <span>Condividi con foto</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 items-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Chiudi
            </button>

            {waUrl && messageText.trim() ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="proof-wa-send-link"
                onClick={() => {
                  setFeedback('Invio prova stato dispositivo su WhatsApp registrato in cronologia.');
                  onLogCommunication({
                    phone: phoneInput.trim(),
                    message: messageText.trim(),
                    photoCount: photos.length,
                    channel: 'whatsapp',
                  });
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
              >
                <WhatsAppIcon className="h-4 w-4" />
                <span>Invia su WhatsApp</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white opacity-45 cursor-not-allowed"
              >
                <WhatsAppIcon className="h-4 w-4" />
                <span>Invia su WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
