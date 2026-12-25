import { useEffect, useState } from 'react';
import { Download, ImageIcon, QrCode, Trash2, X } from 'lucide-react';
import { extractMediaFileExtension, formatPhotoCaptureTimestamp } from '../../shared/logic';
import type { DevicePhoto } from '../../shared/types';

interface DevicePhotosModalProps {
  open: boolean;
  photos: DevicePhoto[];
  onAttachClick: () => void;
  onRemovePhoto: (photoId: string) => void;
  onClose: () => void;
}

export function DevicePhotosModal({
  open,
  photos,
  onAttachClick,
  onRemovePhoto,
  onClose,
}: DevicePhotosModalProps) {
  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    if (photos.length === 0) {
      setActiveId('');
      return;
    }
    if (!photos.some((p) => p.id === activeId)) {
      setActiveId(photos[0].id);
    }
  }, [open, photos, activeId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activePhoto = photos.find((p) => p.id === activeId) || photos[0] || null;

  const handleDownloadPhoto = (photo: DevicePhoto) => {
    const ext = extractMediaFileExtension(photo.dataUrl);
    if (!ext || ext === 'pdf') return;
    const baseName = (photo.name || 'foto-dispositivo')
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '_')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80);
    const filename = `${baseName || 'foto-dispositivo'}.${ext}`;
    const link = document.createElement('a');
    link.href = photo.dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-photos-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <div>
            <h3
              id="device-photos-modal-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Foto segni o rotture riscontrate
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {photos.length === 0
                ? 'Nessuna foto allegata alla scheda'
                : `${photos.length} ${photos.length === 1 ? 'foto allegata' : 'foto allegate'}`}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAttachClick}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Allega foto</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi galleria foto"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!activePhoto ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-6 py-14 text-center">
              <ImageIcon className="h-10 w-10 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                Nessuna foto presente
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Genera il QR Code per scattare una o più foto dal cellulare e allegarle direttamente a questa scheda.
              </p>
              <button
                type="button"
                onClick={onAttachClick}
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Allega foto con QR Code</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Primary preview frame */}
              <div className="relative flex min-h-[260px] max-h-[52vh] items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-2">
                {activePhoto.dataUrl ? (
                  <div className="relative inline-flex max-h-[48vh] max-w-full items-center justify-center">
                    <img
                      src={activePhoto.dataUrl}
                      alt={activePhoto.name || 'Foto dispositivo'}
                      referrerPolicy="no-referrer"
                      className="max-h-[48vh] w-auto max-w-full rounded object-contain"
                    />
                    {!activePhoto.timestamped && (activePhoto.capturedAt || activePhoto.addedAt) && (
                      <span
                        data-testid="photo-yellow-timestamp-overlay"
                        className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/65 px-2 py-0.5 font-mono text-xs font-bold tracking-tight text-yellow-300 shadow-xs"
                      >
                        {formatPhotoCaptureTimestamp(activePhoto.capturedAt || activePhoto.addedAt)}
                      </span>
                    )}
                  </div>
                ) : null}
              </div>

              {/* Active photo metadata + delete action */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {activePhoto.name || 'Foto dispositivo'}
                  </span>
                  {(activePhoto.capturedAt || activePhoto.addedAt) && (
                    <>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatPhotoCaptureTimestamp(activePhoto.capturedAt || activePhoto.addedAt)}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="download-device-photo-btn"
                    onClick={() => handleDownloadPhoto(activePhoto)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Scarica</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemovePhoto(activePhoto.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Elimina questa foto</span>
                  </button>
                </div>
              </div>

              {/* Thumbnail strip */}
              {photos.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-1">
                  {photos.map((photo, index) => {
                    const isSelected = photo.id === activePhoto.id;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setActiveId(photo.id)}
                        aria-label={`Mostra foto ${index + 1}: ${photo.name}`}
                        className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors ${
                          isSelected
                            ? 'border-[var(--app-accent)]'
                            : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                        }`}
                      >
                        {photo.dataUrl ? (
                          <img
                            src={photo.dataUrl}
                            alt={photo.name || `Miniatura ${index + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
