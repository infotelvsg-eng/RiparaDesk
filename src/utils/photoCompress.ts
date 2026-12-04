const VALID_RASTER_DATA_URL_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine'));
    reader.readAsDataURL(blob);
  });
}

export async function compressMobilePhotoFile(
  file: File
): Promise<{ name: string; dataUrl: string }> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  let finalDataUrl = rawDataUrl;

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
      const compressed = canvas.toDataURL('image/jpeg', 0.8);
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

  return {
    name: safeName || 'foto-dispositivo.jpg',
    dataUrl: finalDataUrl,
  };
}
