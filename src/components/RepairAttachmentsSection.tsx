import { useRef, useState } from 'react';
import {
  Download,
  FileText,
  Loader2,
  Paperclip,
  QrCode,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { RepairAttachment } from '../../shared/types';
import { compressMobilePhotoFile } from '../utils/photoCompress';

interface RepairAttachmentsSectionProps {
  notes: string;
  attachments: RepairAttachment[];
  disabled?: boolean;
  onNotesChange: (nextNotes: string) => void;
  onAddAttachments: (newItems: RepairAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  onOpenQrClick: () => void;
}

const MAX_ATTACHMENTS = 20;
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const SAFE_DOWNLOAD_DATA_URL_REGEX =
  /^data:(image\/(?:jpeg|jpg|png|webp|gif)|application\/pdf);base64,/i;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Impossibile leggere il file selezionato.'));
    reader.readAsDataURL(file);
  });
}

function formatAttachmentDate(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatSizeLabel(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RepairAttachmentsSection({
  notes,
  attachments,
  disabled = false,
  onNotesChange,
  onAddAttachments,
  onRemoveAttachment,
  onOpenQrClick,
}: RepairAttachmentsSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [previewAttachment, setPreviewAttachment] = useState<RepairAttachment | null>(null);

  const remainingSlots = Math.max(0, MAX_ATTACHMENTS - attachments.length);

  const handlePcFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');

    if (remainingSlots === 0) {
      setUploadError(`Limite massimo raggiunto (${MAX_ATTACHMENTS} allegati per scheda).`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    setUploading(true);
    const created: RepairAttachment[] = [];
    const errors: string[] = [];

    try {
      for (const file of picked) {
        const isPdf =
          file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
        const isImage =
          file.type.startsWith('image/') ||
          /\.(jpe?g|png|webp|gif)$/i.test(file.name || '');

        if (isPdf) {
          if (file.size > MAX_PDF_BYTES) {
            errors.push(`"${file.name}" supera il limite di 5 MB per i PDF.`);
            continue;
          }
          const rawUrl = await readFileAsDataUrl(file);
          if (!/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i.test(rawUrl)) {
            errors.push(`"${file.name}" non è un file PDF valido.`);
            continue;
          }
          created.push({
            id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: (file.name || 'documento.pdf').trim().slice(0, 120),
            mimeType: 'application/pdf',
            dataUrl: rawUrl,
            sizeBytes: file.size,
            addedAt: new Date().toISOString(),
          });
        } else if (isImage) {
          try {
            const compressed = await compressMobilePhotoFile(file);
            const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/i.exec(
              compressed.dataUrl
            );
            const mimeType =
              mimeMatch && mimeMatch[1].toLowerCase() !== 'image/jpg'
                ? mimeMatch[1].toLowerCase()
                : 'image/jpeg';
            created.push({
              id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              name: compressed.name,
              mimeType,
              dataUrl: compressed.dataUrl,
              sizeBytes: file.size,
              addedAt: new Date().toISOString(),
            });
          } catch {
            errors.push(`"${file.name}" non è un’immagine supportata (usa JPG, PNG o WEBP).`);
          }
        } else {
          errors.push(
            `"${file.name}" non supportato: carica immagini (JPG, PNG, WEBP) o documenti PDF.`
          );
        }
      }

      if (created.length > 0) {
        onAddAttachments(created);
      }
      if (errors.length > 0) {
        setUploadError(errors[0]);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadAttachment = (att: RepairAttachment) => {
    const match = SAFE_DOWNLOAD_DATA_URL_REGEX.exec(att.dataUrl || '');
    if (!match) return;
    const rawMime = match[1].toLowerCase();
    const ext =
      rawMime === 'application/pdf'
        ? 'pdf'
        : rawMime === 'image/jpeg' || rawMime === 'image/jpg'
          ? 'jpg'
          : rawMime.split('/')[1] || 'jpg';
    const baseName = (att.name || 'allegato')
      .trim()
      .replace(/[/\\:*?"<>|]+/g, '_')
      .replace(/\.[^.]+$/, '')
      .slice(0, 80);
    const filename = `${baseName || 'allegato'}.${ext}`;
    const link = document.createElement('a');
    link.href = att.dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="mt-4 space-y-5">
      {/* Note manuali */}
      <div className="space-y-1.5">
        <label
          htmlFor="rep-attachment-notes"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Note allegati e documenti
        </label>
        <textarea
          id="rep-attachment-notes"
          data-testid="attachment-notes-input"
          rows={3}
          disabled={disabled}
          value={notes}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="Inserisci note manuali su scontrini, fatture, prove d’acquisto, garanzie o altri documenti allegati..."
          className="min-h-[84px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:opacity-60"
        />
      </div>

      {/* Azioni caricamento: PC (scontrini, fatture, PDF, immagini) + QR Code da smartphone */}
      <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              File e documenti allegati ({attachments.length}/{MAX_ATTACHMENTS})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Carica scontrini, fatture, PDF o immagini dal PC oppure scatta foto direttamente dallo smartphone con QR Code.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              id="rep-attachment-pc-input"
              data-testid="attachment-pc-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handlePcFilesSelected(e.target.files)}
            />

            <button
              type="button"
              data-testid="upload-attachment-pc-btn"
              disabled={disabled || uploading || remainingSlots === 0}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-accent)]" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
              )}
              <span>{uploading ? 'Caricamento...' : 'Carica da PC'}</span>
            </button>

            <button
              type="button"
              data-testid="attach-attachment-qr-btn"
              disabled={disabled || remainingSlots === 0}
              onClick={onOpenQrClick}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-50 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Allega foto (QR Code)</span>
            </button>
          </div>
        </div>

        {uploadError && (
          <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
            {uploadError}
          </p>
        )}

        {attachments.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/35 px-6 py-10 text-center">
            <Paperclip className="h-8 w-8 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200">
              Nessun file allegato
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Puoi allegare scontrini, fatture, certificati di garanzia o altre immagini sia dal PC (JPG, PNG, WEBP, PDF) sia fotografandoli dal cellulare tramite QR Code.
            </p>
          </div>
        ) : (
          <div
            data-testid="repair-attachments-grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {attachments.map((att) => {
              const isPdf = att.mimeType === 'application/pdf';
              const formattedDate = formatAttachmentDate(att.addedAt);
              const sizeLabel = formatSizeLabel(att.sizeBytes);
              return (
                <div
                  key={att.id}
                  data-testid={`attachment-card-${att.id}`}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xs"
                >
                  {isPdf ? (
                    <div className="flex h-36 flex-col items-center justify-center gap-2 bg-red-50/70 dark:bg-red-950/25 px-4 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400">
                        <FileText className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <span className="rounded bg-red-100 dark:bg-red-900/60 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
                        Documento PDF
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setPreviewAttachment(att)}
                      className="group relative h-36 w-full overflow-hidden bg-slate-100 dark:bg-slate-800"
                      aria-label={`Ingrandisci allegato ${att.name}`}
                    >
                      {att.dataUrl ? (
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : null}
                    </button>
                  )}

                  <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
                    <div className="min-w-0">
                      <p
                        className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100"
                        title={att.name}
                      >
                        {att.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                        {formattedDate}
                        {sizeLabel ? ` · ${sizeLabel}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-2">
                      <button
                        type="button"
                        data-testid={`download-attachment-btn-${att.id}`}
                        onClick={() => handleDownloadAttachment(att)}
                        className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>Scarica</span>
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onRemoveAttachment(att.id)}
                        aria-label={`Elimina allegato ${att.name}`}
                        className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Image preview lightbox */}
      {previewAttachment && previewAttachment.mimeType !== 'application/pdf' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Anteprima ${previewAttachment.name}`}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewAttachment(null);
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
              <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {previewAttachment.name}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(previewAttachment)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Scarica</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  aria-label="Chiudi anteprima"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100 dark:bg-slate-950 p-4">
              {previewAttachment.dataUrl ? (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[72vh] w-auto max-w-full rounded object-contain"
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
