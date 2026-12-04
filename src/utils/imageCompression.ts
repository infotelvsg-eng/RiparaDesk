import type { DevicePhoto } from '../../shared/types';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossibile leggere il file immagine'));
      }
    };
    reader.onerror = () => reject(new Error('Errore durante la lettura del file'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Immagine non valida'));
    img.src = src;
  });
}

export async function compressDevicePhoto(file: File): Promise<DevicePhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`Il file "${file.name}" non è un'immagine supportata.`);
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  let finalDataUrl = rawDataUrl;

  try {
    const img = await loadImage(rawDataUrl);
    const maxDimension = 1280;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > 0 && height > 0) {
      if (width > maxDimension || height > maxDimension) {
        const scale = maxDimension / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        finalDataUrl = canvas.toDataURL('image/jpeg', 0.78);
      }
    }
  } catch {
    // Fallback to rawDataUrl if canvas resize fails (e.g. exotic format)
    finalDataUrl = rawDataUrl;
  }

  return {
    id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: file.name || 'foto-dispositivo.jpg',
    dataUrl: finalDataUrl,
    addedAt: new Date().toISOString(),
  };
}
