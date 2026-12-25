import { useEffect, useState } from 'react';
import { Camera, Download, ImageOff, Trash2, X, ZoomIn } from 'lucide-react';
import { formatSafeItalianDateTime } from '../../shared/logic';
import type { DevicePhoto } from '../../shared/types';

interface RepairPhotosModalProps {
  open: boolean;
  ticketNumber: string;
  photos: DevicePhoto[];
  onClose: () => void;
  onTriggerAttach: () => void;
  onDeletePhoto: (photoId: string) => void;
}

export function RepairPhotosModal({
  open,
  ticketNumber,
  photos,
  onClose,
  onTriggerAttach,
  onDeletePhoto,
}: RepairPhotosModalProps) {
  const [previewPhoto, setPreviewPhoto] = useState<DevicePhoto | null>(null);

  useEffect(() => {
    if (!open) {
      setPreviewPhoto(null);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewPhoto) {
          setPreviewPhoto(null);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, previewPhoto, onClose]);

  useEffect(() => {
    if (previewPhoto && !photos.some((p) => p.id === previewPhoto.id)) {
      setPreviewPhoto(null);
    }
  }, [photos, previewPhoto]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px] no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto stato estetico scheda ${ticketNumber}`}
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Foto Stato Estetico · <span className="font-mono">{ticketNumber}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {photos.length === 0
                ? 'Nessuna foto allegata alla scheda'
                : `${photos.length} ${photos.length === 1 ? 'foto allegata' : 'foto allegate'} all’accettazione`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTriggerAttach}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Allega foto</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi galleria foto"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {previewPhoto ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Torna alla griglia
                </button>
                <div className="flex items-center gap-2">
                  <a
                    href={previewPhoto.dataUrl}
                    download={previewPhoto.name}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Scarica</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onDeletePhoto(previewPhoto.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Elimina</span>
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-3">
                {previewPhoto.dataUrl ? (
                  <img
                    src={previewPhoto.dataUrl}
                    alt={previewPhoto.name}
                    className="max-h-[58vh] w-auto rounded-lg object-contain"
                  />
                ) : null}
              </div>
              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                {previewPhoto.name} · Caricata il{' '}
                {formatSafeItalianDateTime(previewPhoto.addedAt)}
              </p>
            </div>
          ) : photos.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                <ImageOff className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
                Nessuna foto allegata
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Allega una o più fotografie dello stato estetico del dispositivo al momento
                dell’accettazione.
              </p>
              <button
                type="button"
                onClick={onTriggerAttach}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Allega prima foto</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/70 shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewPhoto(photo)}
                    className="relative block aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-900 focus:outline-none"
                    title="Ingrandisci foto"
                  >
                    {photo.dataUrl ? (
                      <img
                        src={photo.dataUrl}
                        alt={photo.name}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                      />
                    ) : null}
                    <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <ZoomIn className="h-3 w-3" aria-hidden="true" />
                      <span>Ingrandisci</span>
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {photo.name}
                      </p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-500">
                        {formatSafeItalianDateTime(photo.addedAt, {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={photo.dataUrl}
                        download={photo.name}
                        title="Scarica foto"
                        aria-label={`Scarica ${photo.name}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onDeletePhoto(photo.id)}
                        title="Elimina foto"
                        aria-label={`Elimina ${photo.name}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
