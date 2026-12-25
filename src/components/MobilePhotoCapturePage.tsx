import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileText,
  Images,
  Loader2,
  Smartphone,
} from 'lucide-react';
import { formatPhotoCaptureTimestamp } from '../../shared/logic';
import type { DevicePhoto } from '../../shared/types';
import { api, type PublicPhotoSessionInfo } from '../utils/api';
import { compressMobilePhotoFile } from '../utils/photoCompress';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Impossibile leggere il file selezionato.'));
    };
    reader.onerror = () => reject(new Error('Errore durante la lettura del file.'));
    reader.readAsDataURL(file);
  });
}

interface MobilePhotoCapturePageProps {
  token: string;
}

export function MobilePhotoCapturePage({ token }: MobilePhotoCapturePageProps) {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<PublicPhotoSessionInfo | null>(null);
  const [error, setError] = useState('');
  const [uploadedPhotos, setUploadedPhotos] = useState<DevicePhoto[]>([]);
  const [totalOnRepair, setTotalOnRepair] = useState(0);
  const [maxPhotos, setMaxPhotos] = useState(20);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [lastBatchSuccessCount, setLastBatchSuccessCount] = useState(0);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .fetchPublicPhotoSession(token)
      .then((res) => {
        if (cancelled) return;
        setInfo(res);
        setUploadedPhotos(res.uploadedPhotos ?? []);
        setTotalOnRepair(res.existingCount);
        setMaxPhotos(res.maxPhotos || 20);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Sessione foto non valida o scaduta. Genera un nuovo QR code dal gestionale.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const isUsedPurchaseDoc = info?.target === 'used_purchase_document';
  const remainingSlots = Math.max(0, maxPhotos - totalOnRepair);

  const handleSelectedFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !info) return;
    setUploadError('');
    setLastBatchSuccessCount(0);

    const currentRemaining = Math.max(0, maxPhotos - totalOnRepair);
    if (currentRemaining === 0) {
      setUploadError(
        isUsedPurchaseDoc
          ? `Limite massimo raggiunto (${maxPhotos} documenti per acquisto).`
          : `Limite massimo raggiunto (${maxPhotos} foto per scheda).`
      );
      return;
    }

    const acceptedFiles = Array.from(files)
      .filter((f) => {
        const isImg =
          f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
        const isPdf =
          isUsedPurchaseDoc &&
          (f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
        return isImg || isPdf;
      })
      .slice(0, currentRemaining);

    if (acceptedFiles.length === 0) {
      setUploadError(
        isUsedPurchaseDoc
          ? 'Seleziona una foto valida oppure un file PDF del documento.'
          : 'Seleziona almeno una foto valida.'
      );
      return;
    }

    setUploading(true);
    let sentCount = 0;
    try {
      for (let i = 0; i < acceptedFiles.length; i++) {
        const currentFile = acceptedFiles[i];
        const isPdf =
          currentFile.type === 'application/pdf' || /\.pdf$/i.test(currentFile.name);
        setUploadProgress(
          acceptedFiles.length > 1
            ? `Invio ${isUsedPurchaseDoc ? 'file' : 'foto'} ${i + 1} di ${acceptedFiles.length}...`
            : isPdf
              ? 'Invio PDF in corso...'
              : 'Compressione e invio foto...'
        );

        let payloadItem: { name: string; dataUrl: string; capturedAt?: string; timestamped?: boolean };
        if (isPdf) {
          if (currentFile.size > 10 * 1024 * 1024) {
            throw new Error(`Il file "${currentFile.name}" supera i 10 MB consentiti.`);
          }
          const pdfDataUrl = await readFileAsDataUrl(currentFile);
          payloadItem = {
            name: currentFile.name || `documento-${Date.now()}.pdf`,
            dataUrl: pdfDataUrl,
          };
        } else {
          const shouldStampDateTime =
            info.target !== 'attachments' && info.target !== 'used_purchase_document';
          const captureDate =
            typeof currentFile.lastModified === 'number' &&
            Number.isFinite(currentFile.lastModified) &&
            currentFile.lastModified > 0
              ? new Date(currentFile.lastModified)
              : new Date();
          payloadItem = await compressMobilePhotoFile(
            currentFile,
            shouldStampDateTime
              ? { watermarkTimestamp: formatPhotoCaptureTimestamp(captureDate) }
              : undefined
          );
        }

        const res = await api.submitPublicPhotos(token, [payloadItem]);
        sentCount += res.addedPhotos.length;
        setUploadedPhotos((prev) => [...prev, ...res.addedPhotos]);
        setTotalOnRepair(res.totalPhotos);
        setMaxPhotos(res.maxPhotos);
      }
      setLastBatchSuccessCount(sentCount);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Errore durante l’invio dei file. Controlla la connessione e riprova.'
      );
      if (sentCount > 0) {
        setLastBatchSuccessCount(sentCount);
      }
    } finally {
      setUploading(false);
      setUploadProgress('');
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
    }
  };

  return (
    <div
      data-testid="mobile-photo-page"
      className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 flex flex-col items-center justify-center"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-lg overflow-hidden">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                <Camera className="h-4.5 w-4.5 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {info?.shopName || 'Acquisizione Foto'}
                </p>
                <p className="text-[11px] text-slate-300">
                  {isUsedPurchaseDoc
                    ? 'Documento di riconoscimento · acquisto usato'
                    : info?.target === 'attachments'
                      ? 'Allegati scheda · scontrini, fatture o foto'
                      : 'Foto stato dispositivo · accettazione riparazione'}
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
                Caricamento sessione fotografica...
              </p>
            </div>
          ) : error ? (
            <div
              data-testid="mobile-photo-error"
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
          ) : info ? (
            <div className="space-y-4">
              {/* Minimal Ticket Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">
                    {isUsedPurchaseDoc ? 'Venditore' : 'Cliente'}
                  </span>
                  <span className="font-semibold text-slate-900">{info.customerDisplay}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Dispositivo</span>
                  <span className="font-semibold text-slate-900">{info.deviceLabel}</span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80">
                  <span className="text-slate-500">
                    {isUsedPurchaseDoc ? 'Documenti caricati' : 'Foto sulla scheda'}
                  </span>
                  <span
                    data-testid="mobile-photo-counter"
                    className="font-mono font-semibold tabular-nums text-slate-900"
                  >
                    {totalOnRepair} / {maxPhotos}
                  </span>
                </div>
              </div>

              {/* Hidden mobile file inputs (rear camera + multi-select gallery/files) */}
              <input
                ref={cameraInputRef}
                data-testid="mobile-camera-input"
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleSelectedFiles(e.target.files)}
              />
              <input
                ref={galleryInputRef}
                data-testid="mobile-gallery-input"
                type="file"
                accept={isUsedPurchaseDoc ? 'image/*,application/pdf' : 'image/*'}
                multiple
                className="hidden"
                onChange={(e) => void handleSelectedFiles(e.target.files)}
              />

              {/* Action Buttons */}
              {remainingSlots > 0 ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    data-testid="mobile-take-photo-btn"
                    disabled={uploading}
                    onClick={() => cameraInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-blue-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                        <span>{uploadProgress || 'Invio foto in corso...'}</span>
                      </>
                    ) : (
                      <>
                        <Camera className="h-5 w-5" aria-hidden="true" />
                        <span>
                          {isUsedPurchaseDoc
                            ? uploadedPhotos.length > 0
                              ? 'Scatta un’altra foto (es. retro documento)'
                              : 'Scatta foto del documento'
                            : uploadedPhotos.length > 0
                              ? 'Scatta un’altra foto'
                              : 'Scatta foto con fotocamera'}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="mobile-pick-gallery-btn"
                    disabled={uploading}
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
                  >
                    <Images className="h-4 w-4 text-blue-600" aria-hidden="true" />
                    <span>
                      {isUsedPurchaseDoc
                        ? `Seleziona foto o PDF dalla galleria (${remainingSlots} disponibili)`
                        : `Seleziona più foto dalla galleria (${remainingSlots} disponibili)`}
                    </span>
                  </button>

                  <div className="flex items-start gap-2 text-xs text-slate-500 pt-0.5">
                    <Smartphone className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" aria-hidden="true" />
                    <span>
                      {isUsedPurchaseDoc
                        ? `Scatta fronte e retro del documento o seleziona un PDF: i file appariranno automaticamente nel modulo acquisto usato (fino a ${maxPhotos} allegati).`
                        : `Ogni foto scattata o selezionata viene inviata subito alla scheda sul gestionale. Puoi scattare tutte le foto necessarie fino a ${maxPhotos} foto totali.`}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-xs font-semibold text-amber-800"
                >
                  Limite massimo raggiunto ({maxPhotos} {isUsedPurchaseDoc ? 'documenti' : 'foto'}). Puoi chiudere questa pagina.
                </div>
              )}

              {uploadError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {uploadError}
                </div>
              )}

              {lastBatchSuccessCount > 0 && (
                <div
                  data-testid="mobile-photo-success-banner"
                  className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span>
                    {isUsedPurchaseDoc
                      ? lastBatchSuccessCount === 1
                        ? 'Documento inviato e allegato automaticamente al modulo!'
                        : `${lastBatchSuccessCount} documenti inviati e allegati automaticamente al modulo!`
                      : lastBatchSuccessCount === 1
                        ? 'Foto inviata e allegata automaticamente alla scheda!'
                        : `${lastBatchSuccessCount} foto inviate e allegate automaticamente alla scheda!`}
                  </span>
                </div>
              )}

              {/* Uploaded items in this session */}
              {uploadedPhotos.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      {isUsedPurchaseDoc
                        ? `Documenti inviati (${uploadedPhotos.length})`
                        : `Foto inviate in questa sessione (${uploadedPhotos.length})`}
                    </h2>
                    <span className="text-[11px] font-medium text-emerald-700">
                      Sincronizzate
                    </span>
                  </div>
                  <div
                    data-testid="mobile-uploaded-photos-grid"
                    className="grid grid-cols-3 gap-2"
                  >
                    {uploadedPhotos.map((photo, idx) => {
                      const isPdf =
                        photo.dataUrl?.toLowerCase().endsWith('.pdf') ||
                        photo.dataUrl?.startsWith('data:application/pdf') ||
                        /\.pdf$/i.test(photo.name || '');
                      return (
                        <div
                          key={photo.id}
                          className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                        >
                          {isPdf ? (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-rose-600">
                              <FileText className="h-6 w-6" />
                              <span className="line-clamp-2 text-[10px] font-semibold text-slate-700">
                                {photo.name || 'PDF'}
                              </span>
                            </div>
                          ) : photo.dataUrl ? (
                            <img
                              src={photo.dataUrl}
                              alt={photo.name || `Foto inviata ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                          <span className="absolute bottom-1 right-1 rounded bg-slate-900/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            #{idx + 1}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
