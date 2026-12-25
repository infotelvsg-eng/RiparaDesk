import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DevicePhoto,
  Operator,
  RepairAttachment,
  RepairTicket,
  ShopSettings,
  UsedPurchase,
} from '../shared/types';

export const MEDIA_URL_PREFIX = '/api/media/';
export const SAFE_MEDIA_FILENAME_REGEX = /^[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf)$/;
export const SAFE_MEDIA_URL_REGEX = /^\/api\/media\/([a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf))$/;

const DATA_URL_REGEX =
  /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/;

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
};

export interface MediaStats {
  mediaFolderPath: string;
  fileCount: number;
  totalBytes: number;
}

export function getMimeTypeForMediaFilename(filename: string): string | null {
  if (!SAFE_MEDIA_FILENAME_REGEX.test(filename)) return null;
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  return EXT_TO_MIME[ext] ?? null;
}

export function extractMediaFilenameFromUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = SAFE_MEDIA_URL_REGEX.exec(value.trim());
  return match ? match[1] : null;
}

export interface MediaBlobEntry {
  filename: string;
  mimeType: string;
  content: Buffer;
}

const MAX_SINGLE_MEDIA_BLOB_BYTES = 25 * 1024 * 1024;

export class LocalMediaStore {
  private mediaDir: string;
  private hmacKey: Buffer;

  constructor(baseDir: string, hmacKeyHex: string, customMediaDir?: string) {
    this.mediaDir = customMediaDir ? path.resolve(customMediaDir) : path.join(baseDir, 'media');
    this.hmacKey = Buffer.from(hmacKeyHex, 'hex');
    fs.mkdirSync(this.mediaDir, { recursive: true });
  }

  public getMediaDir(): string {
    return this.mediaDir;
  }

  /**
   * Switches the active media directory, verifies it is writable, and optionally
   * copies all existing valid media files from the previous folder so no attachments are lost.
   */
  public setMediaDir(
    nextMediaDir: string,
    options?: { migrateExisting?: boolean }
  ): { migratedCount: number } {
    const resolvedNext = path.resolve(nextMediaDir);
    fs.mkdirSync(resolvedNext, { recursive: true });

    // Verify write access before switching
    const probePath = path.resolve(
      resolvedNext,
      `.riparasoft-write-probe-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
    );
    const nextBoundary = resolvedNext.endsWith(path.sep) ? resolvedNext : resolvedNext + path.sep;
    if (!probePath.startsWith(nextBoundary)) {
      throw new Error('Percorso cartella media non consentito.');
    }
    try {
      fs.writeFileSync(probePath, 'ok', 'utf8');
      fs.unlinkSync(probePath);
    } catch {
      throw new Error(
        `Impossibile scrivere nella cartella media "${resolvedNext}". Verifica i permessi della cartella.`
      );
    }

    const prevDir = this.mediaDir;
    const isSameDir =
      process.platform === 'win32'
        ? prevDir.toLowerCase() === resolvedNext.toLowerCase()
        : prevDir === resolvedNext;

    let migratedCount = 0;
    if (!isSameDir && options?.migrateExisting !== false && fs.existsSync(prevDir)) {
      const prevBoundary = prevDir.endsWith(path.sep) ? prevDir : prevDir + path.sep;
      try {
        const entries = fs.readdirSync(prevDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !SAFE_MEDIA_FILENAME_REGEX.test(entry.name)) continue;
          const srcPath = path.resolve(prevDir, entry.name);
          const dstPath = path.resolve(resolvedNext, entry.name);
          if (!srcPath.startsWith(prevBoundary) || !dstPath.startsWith(nextBoundary)) continue;
          if (fs.existsSync(dstPath)) continue;
          const tmpDst = `${dstPath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
          try {
            fs.copyFileSync(srcPath, tmpDst);
            fs.renameSync(tmpDst, dstPath);
            migratedCount += 1;
          } catch (err) {
            try {
              if (fs.existsSync(tmpDst)) fs.unlinkSync(tmpDst);
            } catch {
              // ignore temp cleanup error
            }
            throw err;
          }
        }
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? `Errore durante la migrazione dei file media: ${err.message}`
            : 'Errore durante la migrazione dei file media nella nuova cartella.'
        );
      }
    }

    this.mediaDir = resolvedNext;
    return { migratedCount };
  }

  public resolveMediaFilePath(filename: string): string | null {
    const safeName = path.basename(filename);
    if (safeName !== filename || !SAFE_MEDIA_FILENAME_REGEX.test(safeName)) {
      return null;
    }
    const target = path.resolve(this.mediaDir, safeName);
    const boundary = this.mediaDir.endsWith(path.sep)
      ? this.mediaDir
      : this.mediaDir + path.sep;
    if (!target.startsWith(boundary)) {
      return null;
    }
    return fs.existsSync(target) ? target : null;
  }

  /**
   * Stores raw validated binary content (image or PDF) in `<activeDir>/media/<hmac32>.<ext>`
   * with deduplication and atomic write, returning `/api/media/<hmac32>.<ext>`.
   */
  public storeBinaryMedia(mimeType: string, binary: Uint8Array | Buffer): string | null {
    const normalizedMime = mimeType.trim().toLowerCase();
    const ext = MIME_TO_EXT[normalizedMime];
    if (!ext) return null;
    const buf = Buffer.isBuffer(binary) ? binary : Buffer.from(binary);
    if (buf.length === 0 || buf.length > MAX_SINGLE_MEDIA_BLOB_BYTES) return null;

    const digest = crypto
      .createHmac('sha256', this.hmacKey)
      .update(normalizedMime)
      .update(':')
      .update(buf)
      .digest('hex')
      .slice(0, 32);

    const filename = `${digest}.${ext}`;
    const targetPath = path.resolve(this.mediaDir, filename);
    const boundary = this.mediaDir.endsWith(path.sep)
      ? this.mediaDir
      : this.mediaDir + path.sep;
    if (!targetPath.startsWith(boundary)) {
      throw new Error('Percorso file media non consentito');
    }

    if (!fs.existsSync(targetPath)) {
      fs.mkdirSync(this.mediaDir, { recursive: true });
      const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      try {
        fs.writeFileSync(tmpPath, buf);
        fs.renameSync(tmpPath, targetPath);
      } catch (err) {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore cleanup failure
        }
        throw err;
      }
    }

    return `${MEDIA_URL_PREFIX}${filename}`;
  }

  /**
   * Converts an inline data URL (`data:image/...;base64,...` or `data:application/pdf;base64,...`)
   * into an externalized, deduplicated binary file in `<activeDir>/media/<hmac32>.<ext>`
   * and returns the internal URL `/api/media/<hmac32>.<ext>`.
   * Existing `/api/media/...` URLs and empty values are returned unchanged.
   */
  public externalizeDataUrl(value: string | undefined): string {
    if (!value || typeof value !== 'string') return '';
    const trimmed = value.trim();
    if (!trimmed) return '';
    if (SAFE_MEDIA_URL_REGEX.test(trimmed)) return trimmed;

    const match = DATA_URL_REGEX.exec(trimmed);
    if (!match) return trimmed;

    const mime = match[1].toLowerCase();
    const binary = Buffer.from(match[2], 'base64');
    return this.storeBinaryMedia(mime, binary) ?? '';
  }

  public externalizeRepair(repair: RepairTicket): RepairTicket {
    const nextPhotos: DevicePhoto[] | undefined = Array.isArray(repair.aestheticPhotos)
      ? repair.aestheticPhotos.map((photo) => ({
          ...photo,
          dataUrl: this.externalizeDataUrl(photo.dataUrl),
        }))
      : repair.aestheticPhotos;

    const nextAttachments: RepairAttachment[] | undefined = Array.isArray(repair.attachments)
      ? repair.attachments.map((att) => ({
          ...att,
          dataUrl: this.externalizeDataUrl(att.dataUrl),
        }))
      : repair.attachments;

    const nextSignature = repair.customerSignature
      ? this.externalizeDataUrl(repair.customerSignature)
      : repair.customerSignature;

    return {
      ...repair,
      ...(nextPhotos !== undefined ? { aestheticPhotos: nextPhotos } : {}),
      ...(nextAttachments !== undefined ? { attachments: nextAttachments } : {}),
      ...(nextSignature !== undefined ? { customerSignature: nextSignature } : {}),
    };
  }

  public externalizeUsedPurchase(purchase: UsedPurchase): UsedPurchase {
    const nextSignature = purchase.sellerSignature
      ? this.externalizeDataUrl(purchase.sellerSignature)
      : purchase.sellerSignature;
    const nextDocuments = Array.isArray(purchase.documentAttachments)
      ? purchase.documentAttachments.map((doc) => ({
          ...doc,
          dataUrl: this.externalizeDataUrl(doc.dataUrl),
        }))
      : purchase.documentAttachments;

    return {
      ...purchase,
      ...(nextSignature !== undefined ? { sellerSignature: nextSignature } : {}),
      ...(nextDocuments !== undefined ? { documentAttachments: nextDocuments } : {}),
    };
  }

  public externalizeSettings(settings: ShopSettings): ShopSettings {
    return {
      ...settings,
      shopLogo: settings.shopLogo ? this.externalizeDataUrl(settings.shopLogo) : '',
      ...(settings.shopStamp !== undefined
        ? { shopStamp: settings.shopStamp ? this.externalizeDataUrl(settings.shopStamp) : '' }
        : {}),
      ...(settings.technicianSignature
        ? { technicianSignature: this.externalizeDataUrl(settings.technicianSignature) }
        : {}),
    };
  }

  public externalizeOperator<T extends Operator>(op: T): T {
    if (!op.signatureDataUrl) return op;
    return {
      ...op,
      signatureDataUrl: this.externalizeDataUrl(op.signatureDataUrl),
    };
  }

  public readReferencedMediaBlobs(data: {
    repairs: RepairTicket[];
    operators: Operator[];
    settings: ShopSettings;
    usedPurchases?: UsedPurchase[];
  }): MediaBlobEntry[] {
    const filenames = this.collectReferencedFilenames(data);
    const blobs: MediaBlobEntry[] = [];
    for (const filename of filenames) {
      const filePath = this.resolveMediaFilePath(filename);
      const mimeType = getMimeTypeForMediaFilename(filename);
      if (!filePath || !mimeType) continue;
      try {
        const content = fs.readFileSync(filePath);
        if (content.length > 0 && content.length <= MAX_SINGLE_MEDIA_BLOB_BYTES) {
          blobs.push({ filename, mimeType, content });
        }
      } catch {
        // skip unreadable file
      }
    }
    return blobs;
  }

  public importMediaBlobs(blobs: readonly MediaBlobEntry[]): Map<string, string> {
    const urlMap = new Map<string, string>();
    for (const blob of blobs) {
      if (!blob || typeof blob.filename !== 'string') continue;
      if (!SAFE_MEDIA_FILENAME_REGEX.test(blob.filename)) continue;
      const mimeType =
        typeof blob.mimeType === 'string' && MIME_TO_EXT[blob.mimeType.trim().toLowerCase()]
          ? blob.mimeType.trim().toLowerCase()
          : getMimeTypeForMediaFilename(blob.filename);
      if (!mimeType || !blob.content) continue;
      const newUrl = this.storeBinaryMedia(mimeType, blob.content);
      if (newUrl) {
        urlMap.set(`${MEDIA_URL_PREFIX}${blob.filename}`, newUrl);
      }
    }
    return urlMap;
  }

  public remapMediaUrlsInSnapshot<
    T extends {
      repairs: RepairTicket[];
      operators: Operator[];
      settings: ShopSettings;
      usedPurchases?: UsedPurchase[];
    },
  >(snapshot: T, urlMap: Map<string, string>): T {
    if (urlMap.size === 0) return snapshot;
    const remap = (val: string | undefined): string | undefined => {
      if (!val || typeof val !== 'string') return val;
      return urlMap.get(val.trim()) ?? val;
    };
    return {
      ...snapshot,
      operators: snapshot.operators.map((op) =>
        op.signatureDataUrl ? { ...op, signatureDataUrl: remap(op.signatureDataUrl) } : op
      ),
      repairs: snapshot.repairs.map((r) => ({
        ...r,
        ...(r.customerSignature ? { customerSignature: remap(r.customerSignature) } : {}),
        ...(Array.isArray(r.aestheticPhotos)
          ? {
              aestheticPhotos: r.aestheticPhotos.map((p) => ({
                ...p,
                dataUrl: remap(p.dataUrl) ?? p.dataUrl,
              })),
            }
          : {}),
        ...(Array.isArray(r.attachments)
          ? {
              attachments: r.attachments.map((a) => ({
                ...a,
                dataUrl: remap(a.dataUrl) ?? a.dataUrl,
              })),
            }
          : {}),
      })),
      ...(Array.isArray(snapshot.usedPurchases)
        ? {
            usedPurchases: snapshot.usedPurchases.map((u) => ({
              ...u,
              ...(u.sellerSignature ? { sellerSignature: remap(u.sellerSignature) } : {}),
              ...(Array.isArray(u.documentAttachments)
                ? {
                    documentAttachments: u.documentAttachments.map((d) => ({
                      ...d,
                      dataUrl: remap(d.dataUrl) ?? d.dataUrl,
                    })),
                  }
                : {}),
            })),
          }
        : {}),
      settings: {
        ...snapshot.settings,
        shopLogo: remap(snapshot.settings.shopLogo) ?? snapshot.settings.shopLogo ?? '',
        ...(snapshot.settings.shopStamp
          ? { shopStamp: remap(snapshot.settings.shopStamp) }
          : {}),
        ...(snapshot.settings.technicianSignature
          ? { technicianSignature: remap(snapshot.settings.technicianSignature) }
          : {}),
      },
    };
  }

  public collectReferencedFilenames(data: {
    repairs: RepairTicket[];
    operators: Operator[];
    settings: ShopSettings;
    usedPurchases?: UsedPurchase[];
  }): Set<string> {
    const refs = new Set<string>();
    const addIfMedia = (url: unknown) => {
      const name = extractMediaFilenameFromUrl(url);
      if (name) refs.add(name);
    };

    for (const r of data.repairs) {
      addIfMedia(r.customerSignature);
      if (Array.isArray(r.aestheticPhotos)) {
        for (const p of r.aestheticPhotos) addIfMedia(p?.dataUrl);
      }
      if (Array.isArray(r.attachments)) {
        for (const a of r.attachments) addIfMedia(a?.dataUrl);
      }
    }

    if (Array.isArray(data.usedPurchases)) {
      for (const u of data.usedPurchases) {
        addIfMedia(u.sellerSignature);
        if (Array.isArray(u.documentAttachments)) {
          for (const doc of u.documentAttachments) addIfMedia(doc?.dataUrl);
        }
      }
    }

    for (const op of data.operators) {
      addIfMedia(op.signatureDataUrl);
    }

    addIfMedia(data.settings.shopLogo);
    addIfMedia(data.settings.shopStamp);
    addIfMedia(data.settings.technicianSignature);

    return refs;
  }

  public pruneOrphanFiles(data: {
    repairs: RepairTicket[];
    operators: Operator[];
    settings: ShopSettings;
    usedPurchases?: UsedPurchase[];
  }): number {
    return this.pruneOrphanFilesWithStats(data).removedCount;
  }

  public pruneOrphanFilesWithStats(data: {
    repairs: RepairTicket[];
    operators: Operator[];
    settings: ShopSettings;
    usedPurchases?: UsedPurchase[];
  }): { removedCount: number; freedBytes: number } {
    if (!fs.existsSync(this.mediaDir)) return { removedCount: 0, freedBytes: 0 };
    const referenced = this.collectReferencedFilenames(data);
    let removedCount = 0;
    let freedBytes = 0;
    try {
      const entries = fs.readdirSync(this.mediaDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (!SAFE_MEDIA_FILENAME_REGEX.test(entry.name)) continue;
        if (referenced.has(entry.name)) continue;
        const fullPath = path.resolve(this.mediaDir, entry.name);
        const boundary = this.mediaDir.endsWith(path.sep)
          ? this.mediaDir
          : this.mediaDir + path.sep;
        if (!fullPath.startsWith(boundary)) continue;
        let fileSize = 0;
        try {
          fileSize = fs.statSync(fullPath).size;
        } catch {
          fileSize = 0;
        }
        try {
          fs.unlinkSync(fullPath);
          removedCount += 1;
          freedBytes += fileSize;
        } catch {
          // ignore deletion failure on locked file
        }
      }
    } catch {
      // ignore read directory errors
    }
    return { removedCount, freedBytes };
  }

  public inspectMediaHealth(data: {
    repairs: RepairTicket[];
    operators: Operator[];
    settings: ShopSettings;
    usedPurchases?: UsedPurchase[];
  }): {
    totalFiles: number;
    totalBytes: number;
    referencedFiles: number;
    orphanFiles: number;
    orphanBytes: number;
    missingReferences: number;
  } {
    const referenced = this.collectReferencedFilenames(data);
    const existingFiles = new Set<string>();
    let totalFiles = 0;
    let totalBytes = 0;
    let orphanFiles = 0;
    let orphanBytes = 0;

    if (fs.existsSync(this.mediaDir)) {
      try {
        const entries = fs.readdirSync(this.mediaDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !SAFE_MEDIA_FILENAME_REGEX.test(entry.name)) continue;
          existingFiles.add(entry.name);
          let size = 0;
          try {
            size = fs.statSync(path.join(this.mediaDir, entry.name)).size;
          } catch {
            size = 0;
          }
          totalFiles += 1;
          totalBytes += size;
          if (!referenced.has(entry.name)) {
            orphanFiles += 1;
            orphanBytes += size;
          }
        }
      } catch {
        // ignore directory errors
      }
    }

    let missingReferences = 0;
    for (const refName of referenced) {
      if (!existingFiles.has(refName)) {
        missingReferences += 1;
      }
    }

    return {
      totalFiles,
      totalBytes,
      referencedFiles: referenced.size,
      orphanFiles,
      orphanBytes,
      missingReferences,
    };
  }

  public getStats(): MediaStats {
    if (!fs.existsSync(this.mediaDir)) {
      return { mediaFolderPath: this.mediaDir, fileCount: 0, totalBytes: 0 };
    }
    let fileCount = 0;
    let totalBytes = 0;
    try {
      const entries = fs.readdirSync(this.mediaDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || !SAFE_MEDIA_FILENAME_REGEX.test(entry.name)) continue;
        try {
          const stat = fs.statSync(path.join(this.mediaDir, entry.name));
          fileCount += 1;
          totalBytes += stat.size;
        } catch {
          // ignore stat errors
        }
      }
    } catch {
      // ignore directory errors
    }
    return {
      mediaFolderPath: this.mediaDir,
      fileCount,
      totalBytes,
    };
  }
}
