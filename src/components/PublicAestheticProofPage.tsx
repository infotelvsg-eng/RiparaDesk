import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Download,
  Loader2,
  Phone,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { extractMediaFileExtension, formatPhotoCaptureTimestamp } from '../../shared/logic';
import type { DevicePhoto } from '../../shared/types';
import { api, type PublicAestheticProofPayload } from '../utils/api';

interface PublicAestheticProofPageProps {
  token: string;
}

export function PublicAestheticProofPage({ token }: PublicAestheticProofPageProps) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PublicAestheticProofPayload | null>(null);
  const [error, setError] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<DevicePhoto | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .fetchPublicAestheticProof(token)
      .then((res) => {
        if (cancelled) return;
        setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Impossibile caricare la documentazione fotografica.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleDownload = (photo: DevicePhoto) => {
    const ext = extractMediaFileExtension(photo.dataUrl);
    if (!ext || ext === 'pdf') return;
    const baseName = (photo.name || 'prova-dispositivo')
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '_')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80);
    const link = document.createElement('a');
    link.href = photo.dataUrl;
    link.download = `${baseName || 'prova-dispositivo'}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      data-testid="public-aesthetic-proof-page"
      className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 flex flex-col items-center"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {data?.shopLogo ? (
                <img
                  src={data.shopLogo}
                  alt={data.shopName}
                  className="h-10 w-10 shrink-0 rounded-lg bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold leading-tight">
                  {data?.shopName || 'Documentazione Stato Dispositivo'}
                </p>
                <p className="text-[11px] text-slate-300">
                  Prova fotografica e stato estetico in accettazione
                </p>
              </div>
            </div>
            {data?.ticketNumber && (
              <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-white">
                Scheda {data.ticketNumber}
              </span>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-slate-500" aria-hidden="true" />
              <p className="text-sm font-medium text-slate-600">
                Caricamento documentazione in corso...
              </p>
            </div>
          ) : error ? (
            <div
              data-testid="public-proof-error"
              role="alert"
              className="flex flex-col items-center gap-3 py-10 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="text-base font-bold text-slate-900">
                Documentazione non disponibile
              </h1>
              <p className="max-w-sm text-sm text-slate-600">{error}</p>
            </div>
          ) : data ? (
            <div className="space-y-5">
              {/* Device summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Smartphone className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <span>{data.deviceLabel}</span>
                  </div>
                  {data.customerDisplay && (
                    <span className="text-xs font-medium text-slate-600">
                      Cliente: {data.customerDisplay}
                    </span>
                  )}
                </div>
                {data.imeiOrSerial && (
                  <p className="font-mono text-xs text-slate-600">
                    IMEI / Seriale: <span className="font-semibold text-slate-900">{data.imeiOrSerial}</span>
                  </p>
                )}
                {data.shopPhone && (
                  <p className="flex items-center gap-1.5 text-xs text-slate-600">
                    <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>Contatto negozio: {data.shopPhone}</span>
                  </p>
                )}
              </div>

              {/* Aesthetic notes */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Segni o rotture riscontrate
                </h2>
                <p
                  data-testid="public-proof-notes"
                  className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-900"
                >
                  {data.aestheticNotes.trim()
                    ? data.aestheticNotes.trim()
                    : 'Nessuna nota scritta segnalata.'}
                </p>
              </div>

              {/* Photos */}
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                    <Camera className="h-4 w-4 text-slate-500" aria-hidden="true" />
                    <span>
                      Foto allegate ({data.photos.length})
                    </span>
                  </h2>
                  {data.photos.length > 0 && (
                    <span className="text-[11px] text-slate-500">
                      Tocca una foto per ingrandirla
                    </span>
                  )}
                </div>

                {data.photos.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                    Nessuna fotografia allegata al momento.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {data.photos.map((photo, idx) => {
                      const tsLabel = formatPhotoCaptureTimestamp(
                        photo.capturedAt || photo.addedAt
                      );
                      return (
                        <div
                          key={photo.id}
                          data-testid={`public-proof-photo-${idx}`}
                          className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 shadow-xs"
                        >
                          <button
                            type="button"
                            onClick={() => setZoomPhoto(photo)}
                            aria-label={`Ingrandisci foto ${idx + 1}`}
                            className="relative block aspect-[4/3] w-full overflow-hidden bg-slate-900"
                          >
                            <img
                              src={photo.dataUrl}
                              alt={photo.name || `Foto stato dispositivo ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain"
                            />
                            {!photo.timestamped && (
                              <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/65 px-2 py-0.5 font-mono text-xs font-bold text-yellow-300">
                                {tsLabel}
                              </span>
                            )}
                          </button>
                          <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-xs">
                            <span className="truncate font-mono text-[11px] font-medium text-slate-600">
                              Scatto: {tsLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDownload(photo)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Download className="h-3 w-3" aria-hidden="true" />
                              <span>Scarica</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Lightbox zoom modal */}
      {zoomPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Foto ingrandita"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setZoomPhoto(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomPhoto(null)}
              aria-label="Chiudi anteprima"
              className="absolute -top-10 right-0 rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="relative inline-flex max-h-[85vh] max-w-full">
              <img
                src={zoomPhoto.dataUrl}
                alt={zoomPhoto.name || 'Foto ingrandita'}
                referrerPolicy="no-referrer"
                className="max-h-[85vh] max-w-full rounded-lg object-contain"
              />
              {!zoomPhoto.timestamped && (
                <span className="pointer-events-none absolute right-3 bottom-3 rounded bg-black/70 px-2.5 py-1 font-mono text-sm font-bold text-yellow-300">
                  {formatPhotoCaptureTimestamp(zoomPhoto.capturedAt || zoomPhoto.addedAt)}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
