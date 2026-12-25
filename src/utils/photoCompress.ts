const VALID_RASTER_DATA_URL_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine'));
    reader.readAsDataURL(blob);
  });
}

export interface CompressPhotoOptions {
  /** Optional capture date/time label drawn in bright yellow in the bottom-right corner */
  watermarkTimestamp?: string;
}

export async function compressMobilePhotoFile(
  file: File,
  options?: CompressPhotoOptions
): Promise<{ name: string; dataUrl: string; capturedAt?: string; timestamped?: boolean }> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  let finalDataUrl = rawDataUrl;
  let appliedTimestamp = false;
  const watermarkLabel = (options?.watermarkTimestamp || '').trim();

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Immagine non valida'));
      el.src = rawDataUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, targetW, targetH);

      if (watermarkLabel) {
        const minEdge = Math.min(targetW, targetH);
        const fontSize = Math.max(14, Math.min(36, Math.round(minEdge * 0.042)));
        const padX = Math.max(10, Math.round(fontSize * 0.55));
        const padY = Math.max(8, Math.round(fontSize * 0.4));
        const margin = Math.max(10, Math.round(minEdge * 0.025));

        ctx.save();
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';

        const metrics = ctx.measureText(watermarkLabel);
        const boxW = Math.ceil(metrics.width + padX * 2);
        const boxH = Math.ceil(fontSize + padY * 1.6);
        const boxX = Math.max(4, targetW - margin - boxW);
        const boxY = Math.max(4, targetH - margin - boxH);

        // Subtle dark pill behind text so yellow timestamp stays crisp on bright/white phones
        ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
        ctx.fillRect(boxX, boxY, boxW, boxH);

        const textX = boxX + boxW - padX;
        const textY = boxY + boxH - Math.round(padY * 0.65);

        ctx.lineWidth = Math.max(2, Math.round(fontSize * 0.14));
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
        ctx.lineJoin = 'round';
        ctx.strokeText(watermarkLabel, textX, textY);

        ctx.fillStyle = '#FACC15';
        ctx.fillText(watermarkLabel, textX, textY);
        ctx.restore();
        appliedTimestamp = true;
      }

      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      if (VALID_RASTER_DATA_URL_REGEX.test(compressed)) {
        finalDataUrl = compressed;
      }
    }
  } catch {
    // Fallback to validated raw raster data URL if canvas fails
  }

  if (!VALID_RASTER_DATA_URL_REGEX.test(finalDataUrl)) {
    throw new Error('Formato immagine non supportato. Usa foto JPEG, PNG o WEBP.');
  }

  const safeName = (file.name || 'foto-dispositivo.jpg')
    .trim()
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 80);

  const captureMs =
    typeof file.lastModified === 'number' && Number.isFinite(file.lastModified) && file.lastModified > 0
      ? file.lastModified
      : Date.now();
  const captureDate = new Date(captureMs);
  const safeCapturedAt = Number.isNaN(captureDate.getTime())
    ? new Date().toISOString()
    : captureDate.toISOString();

  return {
    name: safeName || 'foto-dispositivo.jpg',
    dataUrl: finalDataUrl,
    capturedAt: safeCapturedAt,
    timestamped: appliedTimestamp,
  };
}
