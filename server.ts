import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  analyzeImportedColumns,
  isSupportedRepairImportFilename,
  parseRepairImportFileBytes,
} from './shared/repairImportExport';
import {
  generatePrinterTestPagePdf,
  generateReceiptPdf,
} from './shared/receiptPdf';
import {
  buildPrinterTestPageHtml,
  discoverSystemPrinters,
  sendPdfToSystemPrinter,
} from './server/printerService';
import {
  extractLanIpv4Addresses,
  formatLanStartupBanner,
  openUrlInDefaultBrowser,
} from './server/lan';
import {
  canLaunchNativeFolderPicker,
  createSubfolderInDir,
  listServerFolders,
  openNativeOsFolderPicker,
} from './server/folderPicker';
import {
  buildRemoteQrSessionUrls,
  createRemoteCustomerTunnelManager,
  isPrivateOrLocalHostname,
  normalizePublicBaseUrl,
  REMOTE_CLIENT_IP_HEADER,
  REMOTE_GATEWAY_SECRET_HEADER,
  type RemoteQrTokenParam,
} from './server/remoteTunnel';
import type {
  Appointment,
  Customer,
  DevicePhoto,
  OperationLogEntry,
  OperationLogType,
  OperatorRole,
  Reminder,
  RepairAttachment,
  RepairTicket,
  ShopSettings,
  SparePart,
  UsedPurchase,
  UsedPurchaseDocumentAttachment,
} from './shared/types';
import {
  DEFAULT_DELIVERED_ACCESSORIES,
  MAX_USED_PURCHASE_DOCUMENTS,
  PRINT_PROFILE_META,
  appendStatusHistoryIfChanged,
  canTransitionRepairToStatus,
  composeCounterOrderCustomerName,
  findCustomerForAppointment,
  findNextUsedPurchaseProgressiveNumber,
  getEffectiveOperationLog,
  getItalianDateInputValue,
  getPrintProfileForDocument,
  hasDuplicateUsedPurchaseProgressiveNumber,
  isAccessoryOrder,
  isDeliveredRepairStatus,
  isValidPrintProfileKey,
  isValidUsedPurchaseDocumentDataUrl,
  sanitizeDeliveryTimeInput,
  sanitizeSpareStatusForItemType,
  isValidEmailFormat,
  normalizeAutoBackupSettings,
  normalizeCustomerFields,
  normalizeDeviceBrands,
  normalizeDeviceTypes,
  normalizeEmailAddress,
  normalizeHiddenDeviceBrands,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeHiddenSpareCategories,
  normalizeHiddenSpareQualities,
  normalizePrintProfileConfig,
  normalizePrintSettings,
  normalizeQuickFaults,
  normalizeQuoteColumns,
  normalizeReceiptConditions,
  normalizeRepairPartPresets,
  normalizeSpareCategories,
  normalizeSpareQualities,
  normalizeUsedPurchasePaymentMethod,
  normalizeUsedValuationLinks,
  normalizeWhatsAppTemplates,
  resolveTechnicianSignatureForReceipt,
  sanitizeBackupFolderPath,
  sanitizeCustomerCustomFields,
  sanitizeEuroAmount,
  sanitizeImeiOrSerial,
  sanitizeIsoDateInput,
  sanitizeSafeDatabaseText,
  sanitizeSafeFilename,
  sanitizeShopLogoDataUrl,
  sanitizeUnlockPattern,
  sanitizeUsedPurchaseProgressiveNumber,
  splitCustomerFullName,
} from './shared/logic';
import { normalizeAppTheme } from './shared/theme';
import {
  authenticateCredentials,
  clearAdminPasswordFailures,
  clearLoginFailures,
  isAdminPasswordRateLimited,
  isLoginRateLimited,
  needsInitialSetup,
  pruneExpiredAuthRateLimits,
  recordAdminPasswordFailure,
  recordLoginFailure,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyAdminPassword,
  type AuthenticatedRequest,
} from './server/auth';
import { db } from './server/db';
import {
  activateLicenseOnThisInstallation,
  authenticateLicenseSuperuser,
  clearLicenseAttemptFailures,
  createNewLicenseRecord,
  evaluateLicenseRecordForInstallation,
  getLocalLicenseGateStatus,
  invalidateRemoteLicenseCache,
  isLicenseRateLimited,
  isLicenseSuperuserConfigured,
  recordLicenseAttemptFailure,
  requireActiveLicense,
  requireLicenseManager,
  rotateLicenseSuperuserPassword,
  setLicenseGateSuspended,
  setupInitialLicenseSuperuser,
  updateExistingLicenseRecord,
} from './server/licenseService';
import { getMimeTypeForMediaFilename } from './server/mediaStore';
import { realtimeHub } from './server/ws';
import { isValidSerialFormat, normalizeSerialKey } from './shared/license';

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number.parseInt(process.argv[portFlagIdx + 1], 10);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number.parseInt(process.env.PORT || '', 10);
  const nginxPort = Number.parseInt(process.env.NGINX_PORT || '', 10);
  const defaultAppPort = Number.parseInt(process.env.DEFAULT_APP_PORT || '3000', 10);
  if (
    Number.isFinite(envPort) &&
    envPort > 0 &&
    (!Number.isFinite(nginxPort) || envPort !== nginxPort)
  ) {
    return envPort;
  }
  return Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
}

const PORT = resolvePort();
const SAFE_RASTER_PHOTO_REGEX =
  /^(?:data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+|\/api\/media\/[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif))$/;
const SAFE_ATTACHMENT_DATA_URL_REGEX =
  /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/;
const SAFE_INTERNAL_ATTACHMENT_MEDIA_REGEX = /^\/api\/media\/([a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf))$/;
const SAFE_INTERNAL_PNG_SIGNATURE_REGEX = /^\/api\/media\/[a-f0-9]{32}\.png$/;
const MAX_PHOTO_DATA_URL_LENGTH = 3_000_000;
const MAX_ATTACHMENT_DATA_URL_LENGTH = 7_000_000;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function resolveAllowedAttachmentMime(value: string): string | null {
  const dataMatch = SAFE_ATTACHMENT_DATA_URL_REGEX.exec(value);
  if (dataMatch) {
    return dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
  }
  const mediaMatch = SAFE_INTERNAL_ATTACHMENT_MEDIA_REGEX.exec(value);
  if (mediaMatch) {
    return getMimeTypeForMediaFilename(mediaMatch[1]);
  }
  return null;
}

function isAllowedPngSignatureInput(value: unknown, maxLength: number): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (SAFE_INTERNAL_PNG_SIGNATURE_REGEX.test(trimmed)) return true;
  return (
    trimmed.length >= 100 &&
    trimmed.length <= maxLength &&
    /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  );
}
const VALID_SPARE_STATUSES = new Set([
  'da_ordinare',
  'ordinato',
  'disponibile',
  'non_disponibile',
  'consegnato',
]);
const VALID_APPOINTMENT_STATUSES = new Set(['confermato', 'in_attesa', 'completato', 'annullato']);

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string'
    ? sanitizeSafeDatabaseText(value, { multiline: true, strictTicketMode: false })
    : fallback;
}

function asSafeTicketText(
  value: unknown,
  fallback = '',
  options?: { multiline?: boolean; allowUnlockSymbols?: boolean; maxLength?: number }
): string {
  const base = typeof value === 'string' ? value : fallback;
  const cleaned = sanitizeSafeDatabaseText(base, {
    multiline: options?.multiline === true,
    strictTicketMode: true,
    allowUnlockSymbols: options?.allowUnlockSymbols === true,
  });
  return typeof options?.maxLength === 'number' ? cleaned.slice(0, options.maxLength) : cleaned;
}

async function startServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');
  const remoteTunnelManager = createRemoteCustomerTunnelManager({
    localPort: PORT,
    isProd,
  });

  // Express 4 does not automatically forward rejected Promises from async route handlers.
  // Wrap route verb registrations so every async route safely forwards errors to our JSON error handler.
  const wrapRouteHandler = (handler: unknown): unknown => {
    if (typeof handler !== 'function' || handler.length >= 4) return handler;
    return function asyncSafeHandler(
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) {
      try {
        const result = (handler as express.RequestHandler)(req, res, next) as unknown;
        if (result && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch(next);
        }
      } catch (err) {
        next(err);
      }
    };
  };
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    const original = app[method].bind(app) as (...args: unknown[]) => unknown;
    (app as unknown as Record<string, (...args: unknown[]) => unknown>)[method] = (
      ...args: unknown[]
    ) => {
      if (method === 'get' && args.length === 1) {
        return original(...args);
      }
      const [routePath, ...handlers] = args;
      return original(routePath, ...handlers.map(wrapRouteHandler));
    };
  }

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storageEngine: 'sqlite',
      appVersion: process.env.APP_VERSION || '1.0.0',
    });
  });

  // Externalized binary media files (photos, PDF attachments, signatures, shop logo)
  // Secured by 128-bit HMAC capability filenames, strict regex + path confinement, and safe MIME/CSP headers
  app.get('/api/media/:filename', (req, res) => {
    const filename = typeof req.params.filename === 'string' ? req.params.filename : '';
    const mimeType = getMimeTypeForMediaFilename(filename);
    if (!mimeType) {
      res.status(404).json({ error: 'File allegato non trovato.' });
      return;
    }
    const filePath = db.resolveMediaFilePath(filename);
    if (!filePath) {
      res.status(404).json({ error: 'File allegato non trovato.' });
      return;
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src 'self'; object-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
    );
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(filePath);
  });

  // Auth & License status endpoint (always accessible before activation/login)
  app.get('/api/auth/status', async (_req, res) => {
    const settings = db.getData().settings;
    const license = await getLocalLicenseGateStatus();
    res.json({
      needsSetup: needsInitialSetup(),
      shopName: settings.shopName,
      theme: normalizeAppTheme(settings.theme),
      license,
    });
  });

  // License gate & remote activation/verification endpoints
  app.get('/api/licenses/status', async (req, res) => {
    const forceRemoteRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const status = await getLocalLicenseGateStatus({ forceRemoteRefresh });
    res.json(status);
  });

  app.post('/api/licenses/activate', async (req, res) => {
    const clientIp = req.ip || 'unknown';
    const rateKey = `activate:${clientIp}`;
    if (isLicenseRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi di attivazione falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }

    const rawSerial = typeof req.body?.serialKey === 'string' ? req.body.serialKey : '';
    const label = typeof req.body?.label === 'string' ? req.body.label : undefined;
    const remoteInstallationId =
      typeof req.body?.installationId === 'string' ? req.body.installationId.trim() : '';

    // Remote client mode: another sold copy validating & binding against this vendor license server
    if (remoteInstallationId.length > 0) {
      if (remoteInstallationId.length < 8 || remoteInstallationId.length > 120) {
        recordLicenseAttemptFailure(rateKey);
        res.status(400).json({ valid: false, error: 'Identificativo postazione non valido.' });
        return;
      }
      const normalized = normalizeSerialKey(rawSerial);
      if (!isValidSerialFormat(normalized)) {
        recordLicenseAttemptFailure(rateKey);
        res.status(400).json({
          valid: false,
          reason: 'invalid_format',
          message: 'Formato seriale non valido. Usa il formato RSFT-XXXX-XXXX-XXXX-XXXX.',
        });
        return;
      }
      const record = db.findLicenseBySerial(normalized);
      const evaluation = evaluateLicenseRecordForInstallation(record, remoteInstallationId, {
        bindIfAllowed: true,
        label,
      });
      if (evaluation.valid && evaluation.updatedRecord) {
        db.upsertLicense(evaluation.updatedRecord);
        clearLicenseAttemptFailures(rateKey);
        res.json({
          valid: true,
          license: evaluation.summary ?? null,
        });
        return;
      }
      recordLicenseAttemptFailure(rateKey);
      res.status(403).json({
        valid: false,
        reason: evaluation.reason,
        message: evaluation.message || 'Attivazione seriale non consentita.',
        license: evaluation.summary ?? null,
      });
      return;
    }

    // Local installation activation mode
    const status = await activateLicenseOnThisInstallation(rawSerial, label);
    if (!status.valid) {
      recordLicenseAttemptFailure(rateKey);
      res.status(403).json({
        error: status.message || 'Codice seriale non valido o non attivo.',
        ...status,
      });
      return;
    }
    clearLicenseAttemptFailures(rateKey);
    res.json(status);
  });

  app.post('/api/licenses/verify', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const rateKey = `verify:${clientIp}`;
    if (isLicenseRateLimited(rateKey)) {
      res.status(429).json({
        valid: false,
        error: 'Troppi tentativi di verifica licenza. Riprova tra qualche minuto.',
      });
      return;
    }

    const rawSerial = typeof req.body?.serialKey === 'string' ? req.body.serialKey : '';
    const installationId =
      typeof req.body?.installationId === 'string' ? req.body.installationId.trim() : '';
    const normalized = normalizeSerialKey(rawSerial);

    if (!isValidSerialFormat(normalized) || installationId.length < 8 || installationId.length > 120) {
      recordLicenseAttemptFailure(rateKey);
      res.status(400).json({
        valid: false,
        reason: 'invalid_format',
        message: 'Parametri di verifica licenza non validi.',
      });
      return;
    }

    const record = db.findLicenseBySerial(normalized);
    const evaluation = evaluateLicenseRecordForInstallation(record, installationId, {
      bindIfAllowed: false,
    });
    if (!evaluation.valid || !record) {
      recordLicenseAttemptFailure(rateKey);
      res.status(403).json({
        valid: false,
        reason: evaluation.reason,
        message: evaluation.message || 'Licenza non valida.',
        license: evaluation.summary ?? null,
      });
      return;
    }

    const boundIndex = record.boundInstallations.findIndex(
      (item) => item.installationId === installationId
    );
    if (boundIndex === -1) {
      recordLicenseAttemptFailure(rateKey);
      res.status(403).json({
        valid: false,
        reason: 'not_found',
        message: 'Questa postazione non risulta ancora attivata per il seriale indicato.',
        license: evaluation.summary ?? null,
      });
      return;
    }

    // Refresh lastSeenAt at most every 5 minutes to keep disk writes minimal
    const lastSeenMs = Date.parse(record.boundInstallations[boundIndex].lastSeenAt || '');
    const nowIso = new Date().toISOString();
    if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > 5 * 60_000) {
      const nextBindings = [...record.boundInstallations];
      nextBindings[boundIndex] = {
        ...nextBindings[boundIndex],
        lastSeenAt: nowIso,
      };
      db.upsertLicense({
        ...record,
        boundInstallations: nextBindings,
        updatedAt: nowIso,
      });
    }

    clearLicenseAttemptFailures(rateKey);
    res.json({
      valid: true,
      license: evaluation.summary ?? null,
    });
  });

  // Hidden programmer-only superuser authentication (Ctrl+Shift+Alt+L console)
  app.post('/api/licenses/superuser-auth', (req, res) => {
    const clientIp = req.ip || 'unknown';
    const rateKey = `superuser:${clientIp}`;
    if (isLicenseRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }

    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (req.body?.setup === true && !isLicenseSuperuserConfigured()) {
      try {
        const result = setupInitialLicenseSuperuser(username, password);
        clearLicenseAttemptFailures(rateKey);
        res.status(201).json(result);
        return;
      } catch (err) {
        recordLicenseAttemptFailure(rateKey);
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Errore configurazione superuser.',
        });
        return;
      }
    }

    const result = authenticateLicenseSuperuser(username, password);
    if (!result) {
      recordLicenseAttemptFailure(rateKey);
      res.status(401).json({ error: 'Credenziali superuser non valide.' });
      return;
    }

    clearLicenseAttemptFailures(rateKey);
    res.json(result);
  });

  app.post('/api/licenses/superuser-password', requireLicenseManager, (req: AuthenticatedRequest, res) => {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    try {
      rotateLicenseSuperuserPassword(currentPassword, newPassword);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore aggiornamento password superuser.',
      });
    }
  });

  app.post('/api/licenses/deactivate', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const activeSerial = db.getActiveLicenseSerial();
    const installationId = db.getOrCreateInstallationId();
    const shouldUnbind = req.body?.unbindThisInstallation !== false;

    if (shouldUnbind && activeSerial) {
      const existing = db.findLicenseBySerial(activeSerial);
      if (existing) {
        const filtered = existing.boundInstallations.filter(
          (item) => item.installationId !== installationId
        );
        if (filtered.length !== existing.boundInstallations.length) {
          db.upsertLicense({
            ...existing,
            boundInstallations: filtered,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    db.setActiveLicenseSerial('');
    invalidateRemoteLicenseCache();
    const status = await getLocalLicenseGateStatus();
    res.json(status);
  });

  app.post('/api/licenses/gate', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const suspended = Boolean(req.body?.suspended);
    try {
      setLicenseGateSuspended(suspended);
      const status = await getLocalLicenseGateStatus();
      res.json(status);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore aggiornamento stato blocco seriale.',
      });
    }
  });

  // Commercial License & Serial Management API (admin / vendor only)
  app.get('/api/admin/licenses', requireLicenseManager, async (_req: AuthenticatedRequest, res) => {
    const licenses = db.listLicenses();
    const status = await getLocalLicenseGateStatus();
    res.json({ licenses, status });
  });

  app.post('/api/admin/licenses', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    try {
      let record = createNewLicenseRecord({
        customerName: req.body?.customerName,
        customerCompany: req.body?.customerCompany,
        customerEmail: req.body?.customerEmail,
        customerPhone: req.body?.customerPhone,
        customerVat: req.body?.customerVat,
        plan: req.body?.plan,
        status: req.body?.status,
        maxActivations: req.body?.maxActivations,
        expiresAt: req.body?.expiresAt,
        notes: req.body?.notes,
        customSerialKey: req.body?.customSerialKey,
        createdBy: req.operator?.displayName || 'Amministratore',
      });

      if (req.body?.activateLocally === true) {
        const activation = await activateLicenseOnThisInstallation(
          record.serialKey,
          typeof req.body?.installationLabel === 'string' ? req.body.installationLabel : undefined
        );
        if (activation.valid) {
          record = db.findLicenseById(record.id) || record;
        }
      }

      const status = await getLocalLicenseGateStatus();
      res.status(201).json({ record, status });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore creazione codice seriale.',
      });
    }
  });

  app.put('/api/admin/licenses/:id', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const existing = db.findLicenseById(id);
    if (!existing) {
      res.status(404).json({ error: 'Licenza non trovata.' });
      return;
    }
    try {
      const record = updateExistingLicenseRecord(existing, {
        customerName: req.body?.customerName,
        customerCompany: req.body?.customerCompany,
        customerEmail: req.body?.customerEmail,
        customerPhone: req.body?.customerPhone,
        customerVat: req.body?.customerVat,
        plan: req.body?.plan,
        status: req.body?.status,
        maxActivations: req.body?.maxActivations,
        expiresAt: req.body?.expiresAt,
        notes: req.body?.notes,
      });
      invalidateRemoteLicenseCache();
      const status = await getLocalLicenseGateStatus();
      res.json({ record, status });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore aggiornamento licenza.',
      });
    }
  });

  app.patch('/api/admin/licenses/:id/status', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const existing = db.findLicenseById(id);
    if (!existing) {
      res.status(404).json({ error: 'Licenza non trovata.' });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus !== 'attivo' && nextStatus !== 'sospeso' && nextStatus !== 'revocato') {
      res.status(400).json({ error: 'Stato licenza non valido.' });
      return;
    }
    const record = updateExistingLicenseRecord(existing, { status: nextStatus });
    invalidateRemoteLicenseCache();
    const status = await getLocalLicenseGateStatus();
    res.json({ record, status });
  });

  app.post('/api/admin/licenses/:id/unbind', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const existing = db.findLicenseById(id);
    if (!existing) {
      res.status(404).json({ error: 'Licenza non trovata.' });
      return;
    }
    const targetInstallationId =
      typeof req.body?.installationId === 'string' ? req.body.installationId.trim() : '';
    const nextBindings = targetInstallationId
      ? existing.boundInstallations.filter((item) => item.installationId !== targetInstallationId)
      : [];
    const record = db.upsertLicense({
      ...existing,
      boundInstallations: nextBindings,
      updatedAt: new Date().toISOString(),
    });
    invalidateRemoteLicenseCache();
    const status = await getLocalLicenseGateStatus();
    res.json({ record, status });
  });

  app.delete('/api/admin/licenses/:id', requireLicenseManager, async (req: AuthenticatedRequest, res) => {
    const id = typeof req.params.id === 'string' ? req.params.id : '';
    const existing = db.findLicenseById(id);
    if (!existing) {
      res.status(404).json({ error: 'Licenza non trovata.' });
      return;
    }
    db.deleteLicense(id);
    if (db.getActiveLicenseSerial() === existing.serialKey) {
      db.setActiveLicenseSerial('');
    }
    invalidateRemoteLicenseCache();
    const status = await getLocalLicenseGateStatus();
    res.json({ ok: true, status });
  });

  // Enforce active valid software license on all protected auth & workspace APIs
  // (Public QR customer endpoints under /api/public/* remain accessible for active customer sessions)
  app.use('/api', (req, res, next) => {
    if (req.path.startsWith('/public/')) {
      next();
      return;
    }
    requireActiveLicense(req, res, next).catch(next);
  });

  app.post('/api/auth/setup', async (req, res) => {
    if (!needsInitialSetup()) {
      res.status(409).json({ error: 'Configurazione iniziale già completata' });
      return;
    }
    const { username, displayName, password } = req.body ?? {};
    if (
      typeof username !== 'string' ||
      username.trim().length < 2 ||
      typeof displayName !== 'string' ||
      displayName.trim().length < 2 ||
      typeof password !== 'string' ||
      password.length < 6
    ) {
      res.status(400).json({ error: 'Inserisci nome operatore, username e password (minimo 6 caratteri)' });
      return;
    }

    try {
      const operator = await db.createOperator({
        username,
        displayName,
        role: 'admin',
        password,
      });
      const token = signSessionToken({
        operatorId: operator.id,
        username: operator.username,
        displayName: operator.displayName,
        role: operator.role,
      });
      res.status(201).json({ operator, token });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Errore creazione amministratore' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Credenziali mancanti' });
      return;
    }
    const clientIp = req.ip || 'unknown';
    const rateKey = `${clientIp}:${username.trim().toLowerCase()}`;
    if (isLoginRateLimited(rateKey, clientIp)) {
      res.status(429).json({
        error: 'Troppi tentativi di accesso falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }
    const auth = authenticateCredentials(username, password);
    if (!auth) {
      recordLoginFailure(rateKey, clientIp);
      res.status(401).json({ error: 'Username o password non validi' });
      return;
    }
    clearLoginFailures(rateKey);
    res.json(auth);
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ operator: req.operator });
  });

  const pruneExpiredCompletedAppointmentsAndBroadcast = async () => {
    const expiredIds = await db.pruneExpiredCompletedAppointments();
    for (const id of expiredIds) {
      realtimeHub.broadcast({ type: 'appointment:deleted', id });
    }
    return expiredIds;
  };

  const pruneExpiredDeliveredOrdersAndBroadcast = async () => {
    const expiredIds = await db.pruneExpiredDeliveredOrders();
    for (const id of expiredIds) {
      realtimeHub.broadcast({ type: 'spare:deleted', id });
    }
    return expiredIds;
  };

  const pruneExpiredCompletedRemindersAndBroadcast = async () => {
    const expiredIds = await db.pruneExpiredCompletedReminders();
    for (const id of expiredIds) {
      realtimeHub.broadcast({ type: 'reminder:deleted', id });
    }
    return expiredIds;
  };

  // Bootstrap snapshot for authenticated workstation (completes due auto-backup on app startup)
  app.get('/api/bootstrap', requireAuth, async (_req, res) => {
    try {
      await pruneExpiredCompletedAppointmentsAndBroadcast();
      await pruneExpiredDeliveredOrdersAndBroadcast();
      await pruneExpiredCompletedRemindersAndBroadcast();
    } catch (err) {
      console.error('[Bootstrap] Errore pulizia scadenze:', err);
    }
    let startupBackup = null;
    try {
      startupBackup = await db.runScheduledBackupIfDue('startup');
      if (startupBackup) {
        realtimeHub.broadcast({ type: 'settings:updated', settings: db.getData().settings });
      }
    } catch (err) {
      console.error('[Bootstrap] Backup automatico all’avvio non riuscito:', err);
    }
    const data = db.getData();
    res.json({
      repairs: data.repairs,
      customers: data.customers,
      spares: data.spares,
      appointments: data.appointments,
      reminders: data.reminders,
      usedPurchases: data.usedPurchases,
      settings: data.settings,
      operators: db.getOperatorsSafe(),
      nasInfo: db.getNasInfo(),
      backupInfo: db.getBackupInfo(),
      startupBackup,
      stations: realtimeHub.getConnectedStations(),
    });
  });

  // Repairs
  app.post('/api/repairs/reserve', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const operatorName = req.operator?.displayName || 'Operatore';
    const rawPrefill = req.body?.prefillCustomer;
    const prefillCustomer: Partial<Customer> | undefined =
      rawPrefill && typeof rawPrefill === 'object'
        ? {
            id: typeof rawPrefill.id === 'string' ? rawPrefill.id : '',
            firstName: asSafeTicketText(rawPrefill.firstName, '', { maxLength: 120 }),
            lastName: asSafeTicketText(rawPrefill.lastName, '', { maxLength: 120 }),
            phone: asSafeTicketText(rawPrefill.phone, '', { maxLength: 60 }),
            phone2: asSafeTicketText(rawPrefill.phone2, '', { maxLength: 60 }),
            email: asSafeTicketText(rawPrefill.email, '', { maxLength: 160 }),
            notes: asSafeTicketText(rawPrefill.notes, '', { multiline: true, maxLength: 1000 }),
          }
        : undefined;

    const rawDevicePrefill = req.body?.prefillDevice;
    const prefillDevice =
      rawDevicePrefill && typeof rawDevicePrefill === 'object'
        ? {
            deviceType: asSafeTicketText(rawDevicePrefill.deviceType, '', { maxLength: 80 }).trim(),
            brand: asSafeTicketText(rawDevicePrefill.brand, '', { maxLength: 80 }).trim(),
            model: asSafeTicketText(rawDevicePrefill.model, '', { maxLength: 120 }).trim(),
            reportedIssue: asSafeTicketText(rawDevicePrefill.reportedIssue, '', {
              multiline: true,
              maxLength: 500,
            }).trim(),
          }
        : undefined;

    const reserved = await db.reserveNextRepair({
      operatorName,
      prefillCustomer,
      prefillDevice,
    });
    realtimeHub.broadcast({ type: 'repair:upserted', repair: reserved, actorId });
    res.status(201).json(reserved);
  });

  app.post('/api/repairs', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as Partial<RepairTicket>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dati riparazione incompleti' });
      return;
    }

    const nowDate = new Date();
    const now = nowDate.toISOString();
    const existingData = db.getData();
    const existing = body.id ? existingData.repairs.find((r) => r.id === body.id) : undefined;
    const operatorName = req.operator?.displayName || 'Operatore';

    const nextFirstName = asSafeTicketText(
      body.customerFirstName,
      existing?.customerFirstName ?? '',
      { maxLength: 120 }
    ).trim();
    const nextLastName = asSafeTicketText(
      body.customerLastName,
      existing?.customerLastName ?? '',
      { maxLength: 120 }
    ).trim();
    const nextPhone = asSafeTicketText(body.customerPhone, existing?.customerPhone ?? '', {
      maxLength: 60,
    }).trim();
    const nextPhone2 = asSafeTicketText(body.customerPhone2, existing?.customerPhone2 ?? '', {
      maxLength: 60,
    }).trim();
    const nextEmail = normalizeEmailAddress(
      asSafeTicketText(body.customerEmail, existing?.customerEmail ?? '', { maxLength: 160 })
    );
    if (!isValidEmailFormat(nextEmail)) {
      res.status(400).json({ error: 'Formato e-mail non valido: usa la forma nome@dominio.it' });
      return;
    }

    const nextStatusId =
      body.statusId || existing?.statusId || existingData.settings.statuses[0]?.id || 'attesa';
    const previousStatusId = existing ? existing.statusId : null;
    const nextImeiOrSerial = sanitizeImeiOrSerial(
      asSafeTicketText(body.imeiOrSerial, existing?.imeiOrSerial ?? '', { maxLength: 120 })
    );
    const nextStatusConfig =
      existingData.settings.statuses.find((s) => s.id === nextStatusId) ?? nextStatusId;
    const previousStatusConfig = previousStatusId
      ? existingData.settings.statuses.find((s) => s.id === previousStatusId) ?? previousStatusId
      : null;
    const isEnteringDelivered =
      isDeliveredRepairStatus(nextStatusConfig) &&
      (!existing || !isDeliveredRepairStatus(previousStatusConfig));
    if (isEnteringDelivered) {
      const statusGuard = canTransitionRepairToStatus(
        { imeiOrSerial: nextImeiOrSerial },
        nextStatusConfig
      );
      if (!statusGuard.allowed) {
        res.status(400).json({ error: statusGuard.reason });
        return;
      }
    }

    const nextCustomerNotes = asSafeTicketText(
      body.customerNotes,
      existing?.customerNotes ?? '',
      { multiline: true, maxLength: 2000 }
    ).trim();

    let customerId = body.customerId ?? existing?.customerId ?? '';
    if (nextFirstName && nextLastName && nextPhone) {
      const normalizedPhone = nextPhone.replace(/\s+/g, '');
      const linkedCustomer = customerId
        ? existingData.customers.find((c) => c.id === customerId)
        : existingData.customers.find(
            (c) =>
              c.phone.replace(/\s+/g, '') === normalizedPhone &&
              c.lastName.trim().toLowerCase() === nextLastName.toLowerCase() &&
              c.firstName.trim().toLowerCase() === nextFirstName.toLowerCase()
          );

      if (linkedCustomer) {
        customerId = linkedCustomer.id;
        const updatedCustomer: Customer = {
          ...linkedCustomer,
          firstName: nextFirstName,
          lastName: nextLastName,
          phone: nextPhone,
          phone2: nextPhone2,
          email: nextEmail,
          notes: nextCustomerNotes,
          updatedAt: now,
        };
        await db.upsertCustomer(updatedCustomer);
        realtimeHub.broadcast({ type: 'customer:upserted', customer: updatedCustomer, actorId });
      } else {
        customerId = `cust_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        const newCustomer: Customer = {
          id: customerId,
          firstName: nextFirstName,
          lastName: nextLastName,
          phone: nextPhone,
          phone2: nextPhone2,
          email: nextEmail,
          notes: nextCustomerNotes,
          createdAt: now,
          updatedAt: now,
        };
        await db.upsertCustomer(newCustomer);
        realtimeHub.broadcast({ type: 'customer:upserted', customer: newCustomer, actorId });
      }
    }

    const baseHistory = existing ? existing.statusHistory : body.statusHistory || [];
    const statusHistory = appendStatusHistoryIfChanged(
      baseHistory,
      previousStatusId,
      nextStatusId,
      operatorName,
      now
    );

    // Ticket number and acceptance timestamp are immutable once assigned
    const ticketNumber = existing?.ticketNumber || db.allocateNextTicketNumber(nowDate);
    const createdAt = existing?.createdAt || now;

    const ticket: RepairTicket = {
      id: existing?.id || body.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ticketNumber,
      customerId: customerId || existing?.customerId || '',
      customerFirstName: asSafeTicketText(
        body.customerFirstName,
        existing?.customerFirstName ?? '',
        { maxLength: 120 }
      ),
      customerLastName: asSafeTicketText(
        body.customerLastName,
        existing?.customerLastName ?? '',
        { maxLength: 120 }
      ),
      customerPhone: asSafeTicketText(body.customerPhone, existing?.customerPhone ?? '', {
        maxLength: 60,
      }),
      customerPhone2: asSafeTicketText(body.customerPhone2, existing?.customerPhone2 ?? '', {
        maxLength: 60,
      }),
      customerEmail: nextEmail,
      customerNotes: asSafeTicketText(body.customerNotes, existing?.customerNotes ?? '', {
        multiline: true,
        maxLength: 2000,
      }),
      deviceType: asSafeTicketText(body.deviceType, existing?.deviceType ?? '', { maxLength: 80 }),
      brand: asSafeTicketText(body.brand, existing?.brand ?? '', { maxLength: 100 }),
      model: asSafeTicketText(body.model, existing?.model ?? '', { maxLength: 160 }),
      imeiOrSerial: nextImeiOrSerial,
      unlockCode: asSafeTicketText(body.unlockCode, existing?.unlockCode ?? '', {
        allowUnlockSymbols: true,
        maxLength: 120,
      }),
      unlockCodePrivacy:
        typeof body.unlockCodePrivacy === 'boolean'
          ? body.unlockCodePrivacy
          : existing?.unlockCodePrivacy ?? false,
      unlockPattern: sanitizeUnlockPattern(
        body.unlockPattern !== undefined ? body.unlockPattern : existing?.unlockPattern
      ),
      deliveredAccessories: asSafeTicketText(
        body.deliveredAccessories,
        existing ? (existing.deliveredAccessories ?? '') : DEFAULT_DELIVERED_ACCESSORIES,
        { maxLength: 500 }
      ),
      checklist: body.checklist ?? existing?.checklist,
      aestheticNotes:
        typeof body.aestheticNotes === 'string'
          ? asSafeTicketText(body.aestheticNotes, '', { multiline: true, maxLength: 2000 })
          : existing?.aestheticNotes,
      aestheticPhotos: Array.isArray(body.aestheticPhotos)
        ? body.aestheticPhotos
            .filter(
              (p) =>
                p &&
                typeof p.id === 'string' &&
                typeof p.dataUrl === 'string' &&
                p.dataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH &&
                SAFE_RASTER_PHOTO_REGEX.test(p.dataUrl)
            )
            .slice(0, 20)
            .map((p) => ({
              id: p.id,
              name:
                typeof p.name === 'string'
                  ? sanitizeSafeFilename(p.name, 'foto-dispositivo.jpg').slice(0, 80)
                  : 'foto-dispositivo.jpg',
              dataUrl: p.dataUrl,
              addedAt: typeof p.addedAt === 'string' ? p.addedAt : now,
              ...(typeof p.capturedAt === 'string' ? { capturedAt: p.capturedAt } : {}),
              ...(typeof p.timestamped === 'boolean' ? { timestamped: p.timestamped } : {}),
            }))
        : existing?.aestheticPhotos ?? [],
      reportedIssue: asSafeTicketText(body.reportedIssue, existing?.reportedIssue ?? '', {
        multiline: true,
        maxLength: 3000,
      }),
      entryDate:
        body.entryDate !== undefined
          ? sanitizeIsoDateInput(body.entryDate)
          : existing?.entryDate ?? getItalianDateInputValue(createdAt),
      estimatedDeliveryDate:
        body.estimatedDeliveryDate !== undefined
          ? sanitizeIsoDateInput(body.estimatedDeliveryDate)
          : existing?.estimatedDeliveryDate ?? '',
      estimatedDeliveryTime:
        body.estimatedDeliveryTime !== undefined
          ? sanitizeDeliveryTimeInput(body.estimatedDeliveryTime)
          : existing?.estimatedDeliveryTime ?? '',
      quickRepair:
        typeof body.quickRepair === 'boolean'
          ? body.quickRepair
          : existing?.quickRepair ?? false,
      quoteDescription:
        typeof body.quoteDescription === 'string'
          ? asSafeTicketText(body.quoteDescription, '', { maxLength: 500 })
          : existing?.quoteDescription ?? '',
      quoteAmount:
        body.quoteAmount !== undefined
          ? sanitizeEuroAmount(body.quoteAmount)
          : existing?.quoteAmount,
      quoteConfirmed:
        typeof body.quoteConfirmed === 'boolean'
          ? body.quoteConfirmed
          : existing?.quoteConfirmed ?? false,
      quoteRejected: (() => {
        const confirmed =
          typeof body.quoteConfirmed === 'boolean'
            ? body.quoteConfirmed
            : existing?.quoteConfirmed ?? false;
        if (confirmed) return false;
        return typeof body.quoteRejected === 'boolean'
          ? body.quoteRejected
          : existing?.quoteRejected ?? false;
      })(),
      depositAmount:
        body.depositAmount !== undefined
          ? sanitizeEuroAmount(body.depositAmount)
          : existing?.depositAmount,
      warranty90Days:
        typeof body.warranty90Days === 'boolean'
          ? body.warranty90Days
          : existing?.warranty90Days ?? false,
      warrantyPurchase:
        typeof body.warrantyPurchase === 'boolean'
          ? body.warrantyPurchase
          : existing?.warrantyPurchase ?? false,
      warrantyExternalManagement:
        typeof body.warrantyExternalManagement === 'boolean'
          ? body.warrantyExternalManagement
          : existing?.warrantyExternalManagement ?? false,
      courtesyDeviceDelivered:
        typeof body.courtesyDeviceDelivered === 'boolean'
          ? body.courtesyDeviceDelivered
          : existing?.courtesyDeviceDelivered ?? false,
      courtesyDeviceDetails:
        typeof body.courtesyDeviceDetails === 'string'
          ? asSafeTicketText(body.courtesyDeviceDetails, '', { multiline: true, maxLength: 500 })
          : existing?.courtesyDeviceDetails ?? '',
      courtesyAccessoriesDelivered:
        typeof body.courtesyAccessoriesDelivered === 'boolean'
          ? body.courtesyAccessoriesDelivered
          : existing?.courtesyAccessoriesDelivered ?? false,
      courtesyAccessoriesDetails:
        typeof body.courtesyAccessoriesDetails === 'string'
          ? asSafeTicketText(body.courtesyAccessoriesDetails, '', {
              multiline: true,
              maxLength: 500,
            })
          : existing?.courtesyAccessoriesDetails ?? '',
      internalNotes: asSafeTicketText(body.internalNotes, existing?.internalNotes ?? '', {
        multiline: true,
        maxLength: 3000,
      }),
      repairSectionEnabled:
        typeof body.repairSectionEnabled === 'boolean'
          ? body.repairSectionEnabled
          : existing?.repairSectionEnabled ?? false,
      repairNotes:
        typeof body.repairNotes === 'string'
          ? asSafeTicketText(body.repairNotes, '', { multiline: true, maxLength: 3000 })
          : existing?.repairNotes ?? '',
      deliveryNotesEnabled:
        typeof body.deliveryNotesEnabled === 'boolean'
          ? body.deliveryNotesEnabled
          : existing?.deliveryNotesEnabled ?? false,
      deliveryNotes:
        typeof body.deliveryNotes === 'string'
          ? asSafeTicketText(body.deliveryNotes, '', { multiline: true, maxLength: 2000 })
          : existing?.deliveryNotes ?? '',
      repairDiscount:
        body.repairDiscount !== undefined
          ? sanitizeEuroAmount(body.repairDiscount)
          : existing?.repairDiscount,
      urgent:
        typeof body.urgent === 'boolean'
          ? body.urgent
          : existing?.urgent ?? false,
      stagnationSollecitoKey:
        previousStatusId && previousStatusId !== nextStatusId
          ? undefined
          : body.stagnationSollecitoKey === null || body.stagnationSollecitoKey === ''
            ? undefined
            : typeof body.stagnationSollecitoKey === 'string'
              ? body.stagnationSollecitoKey.trim().slice(0, 120)
              : existing?.stagnationSollecitoKey,
      stagnationReminderAckKey:
        previousStatusId && previousStatusId !== nextStatusId
          ? undefined
          : body.stagnationReminderAckKey === null || body.stagnationReminderAckKey === ''
            ? undefined
            : typeof body.stagnationReminderAckKey === 'string'
              ? body.stagnationReminderAckKey.trim().slice(0, 120)
              : existing?.stagnationReminderAckKey,
      customerSignature:
        body.customerSignature === '' || body.customerSignature === null
          ? undefined
          : isAllowedPngSignatureInput(body.customerSignature, 2_000_000)
            ? body.customerSignature.trim()
            : existing?.customerSignature,
      customerSignatureSignedAt:
        body.customerSignature === '' || body.customerSignature === null
          ? undefined
          : isAllowedPngSignatureInput(body.customerSignature, 2_000_000)
            ? typeof body.customerSignatureSignedAt === 'string' && body.customerSignatureSignedAt
              ? body.customerSignatureSignedAt
              : existing?.customerSignature === body.customerSignature.trim() &&
                  existing?.customerSignatureSignedAt
                ? existing.customerSignatureSignedAt
                : now
            : existing?.customerSignatureSignedAt,
      attachmentNotes:
        typeof body.attachmentNotes === 'string'
          ? asSafeTicketText(body.attachmentNotes, '', { multiline: true, maxLength: 10_000 })
          : existing?.attachmentNotes ?? '',
      attachments: Array.isArray(body.attachments)
        ? body.attachments
            .reduce<RepairAttachment[]>((acc, item) => {
              if (
                acc.length >= 20 ||
                !item ||
                typeof item.id !== 'string' ||
                !item.id.trim() ||
                typeof item.dataUrl !== 'string' ||
                item.dataUrl.length < 40 ||
                item.dataUrl.length > MAX_ATTACHMENT_DATA_URL_LENGTH
              ) {
                return acc;
              }
              const derivedMime = resolveAllowedAttachmentMime(item.dataUrl.trim());
              if (!derivedMime) return acc;
              const fallbackName =
                derivedMime === 'application/pdf' ? 'documento.pdf' : 'allegato.jpg';
              const cleanName =
                typeof item.name === 'string'
                  ? sanitizeSafeFilename(item.name, fallbackName)
                  : fallbackName;
              acc.push({
                id: item.id.trim().slice(0, 80),
                name: cleanName,
                mimeType: derivedMime,
                dataUrl: item.dataUrl.trim(),
                sizeBytes:
                  typeof item.sizeBytes === 'number' && Number.isFinite(item.sizeBytes) && item.sizeBytes >= 0
                    ? Math.round(item.sizeBytes)
                    : undefined,
                addedAt:
                  typeof item.addedAt === 'string' && !Number.isNaN(new Date(item.addedAt).getTime())
                    ? item.addedAt
                    : now,
              });
              return acc;
            }, [])
        : existing?.attachments ?? [],
      statusId: nextStatusId,
      statusHistory,
      costItems: Array.isArray(body.costItems)
        ? body.costItems.map((item, idx) => ({
            id: typeof item?.id === 'string' && item.id ? item.id : `ci_${Date.now()}_${idx}`,
            description:
              typeof item?.description === 'string'
                ? asSafeTicketText(item.description, '', { maxLength: 300 })
                : '',
            type: item?.type === 'manodopera' ? 'manodopera' : 'ricambio',
            quantity:
              typeof item?.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity >= 0
                ? item.quantity
                : 0,
            unitPrice: sanitizeEuroAmount(item?.unitPrice) ?? 0,
            discount: sanitizeEuroAmount(item?.discount) ?? 0,
          }))
        : existing?.costItems ?? [],
      vatRate:
        typeof body.vatRate === 'number' &&
        Number.isFinite(body.vatRate) &&
        body.vatRate >= 0 &&
        body.vatRate <= 100
          ? body.vatRate
          : existing?.vatRate ?? existingData.settings.defaultVatRate,
      pricesIncludeVat:
        typeof body.pricesIncludeVat === 'boolean'
          ? body.pricesIncludeVat
          : existing?.pricesIncludeVat ?? true,
      assignedOperator:
        asSafeTicketText(body.assignedOperator, existing?.assignedOperator ?? operatorName, {
          maxLength: 100,
        }) ||
        existing?.assignedOperator ||
        operatorName,
      createdAt,
      updatedAt: now,
    };

    // Build / merge comprehensive operation log for every action performed on the customer/ticket
    const validOpTypes = new Set<OperationLogType>(['stato', 'whatsapp']);
    const existingLog: OperationLogEntry[] = (
      existing
        ? existing.operationLog && existing.operationLog.length > 0
          ? [...existing.operationLog]
          : getEffectiveOperationLog(existing, existingData.settings.statuses)
        : []
    ).filter((e) => validOpTypes.has(e.type));
    const seenIds = new Set(existingLog.map((e) => e.id));
    const mergedLog: OperationLogEntry[] = [...existingLog];
    let addedClientStatusEntry = false;

    if (Array.isArray(body.operationLog)) {
      for (const entry of body.operationLog) {
        if (
          entry &&
          typeof entry.id === 'string' &&
          entry.id.trim() &&
          !seenIds.has(entry.id) &&
          typeof entry.title === 'string' &&
          entry.title.trim() &&
          validOpTypes.has(entry.type)
        ) {
          seenIds.add(entry.id);
          if (entry.type === 'stato') {
            addedClientStatusEntry = true;
          }
          mergedLog.push({
            id: entry.id.trim().slice(0, 80),
            type: entry.type,
            title: entry.title.trim().slice(0, 160),
            details:
              typeof entry.details === 'string' && entry.details.trim()
                ? entry.details.trim().slice(0, 400)
                : undefined,
            timestamp:
              typeof entry.timestamp === 'string' && !Number.isNaN(new Date(entry.timestamp).getTime())
                ? entry.timestamp
                : now,
            operatorName:
              typeof entry.operatorName === 'string' && entry.operatorName.trim()
                ? entry.operatorName.trim().slice(0, 80)
                : operatorName,
          });
        }
      }
    }

    if (existing && existing.statusId !== ticket.statusId && !addedClientStatusEntry) {
      const statusMap = new Map(existingData.settings.statuses.map((s) => [s.id, s.label]));
      const fromLabel = statusMap.get(existing.statusId) || existing.statusId;
      const toLabel = statusMap.get(ticket.statusId) || ticket.statusId;
      mergedLog.push({
        id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'stato',
        title: `Stato aggiornato: ${toLabel}`,
        details: `Da «${fromLabel}» a «${toLabel}»`,
        timestamp: now,
        operatorName,
      });
    }

    // Keep latest 150 entries (exclusively status changes and WhatsApp messages) sorted newest first
    ticket.operationLog = mergedLog
      .filter((e) => validOpTypes.has(e.type))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 150);

    const saved = await db.upsertRepair(ticket);
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved, actorId });
    res.json(saved);
  });

  app.delete('/api/repairs/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteRepair(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Scheda non trovata' });
      return;
    }
    realtimeHub.broadcast({ type: 'repair:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  app.post('/api/repairs/delete-by-year', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const rateKey = `${req.operator?.operatorId || 'anon'}:${req.ip || 'unknown'}`;
    if (isAdminPasswordRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }
    const { year, adminPassword, confirmStep1, confirmStep2 } = req.body ?? {};
    const parsedYear = Number(year);
    if (!Number.isInteger(parsedYear) || parsedYear < 1990 || parsedYear > 2100) {
      res.status(400).json({ error: 'Anno selezionato non valido.' });
      return;
    }
    if (confirmStep1 !== true || confirmStep2 !== true) {
      res.status(400).json({
        error: 'Sono richieste entrambe le conferme prima di eliminare definitivamente le schede.',
      });
      return;
    }
    if (typeof adminPassword !== 'string' || adminPassword.length === 0) {
      res.status(400).json({ error: 'Password amministratore obbligatoria.' });
      return;
    }
    if (!verifyAdminPassword(adminPassword)) {
      recordAdminPasswordFailure(rateKey);
      res.status(403).json({ error: 'Password amministratore non valida.' });
      return;
    }
    clearAdminPasswordFailures(rateKey);
    const result = await db.deleteRepairsByYear(parsedYear);
    realtimeHub.broadcast({ type: 'database:restored', actorId });
    res.json({
      ok: true,
      year: parsedYear,
      deletedCount: result.deletedCount,
      remainingCount: result.remainingCount,
    });
  });

  app.post('/api/repairs/parse-import-file', requireAuth, (req: AuthenticatedRequest, res) => {
    const filename = typeof req.body?.filename === 'string' ? req.body.filename.trim() : '';
    const contentBase64 =
      typeof req.body?.contentBase64 === 'string' ? req.body.contentBase64.trim() : '';

    if (!filename || !isSupportedRepairImportFilename(filename)) {
      res.status(400).json({
        error:
          'Formato file non supportato. Sono consentiti solo file XLS/XLSX (Excel), PDF, RTF, HTML o CSV/TSV (Google Fogli).',
      });
      return;
    }
    if (!contentBase64) {
      res.status(400).json({ error: 'Il file selezionato è vuoto.' });
      return;
    }
    const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
    const rawBuffer = Buffer.from(contentBase64, 'base64');
    if (rawBuffer.length === 0 || rawBuffer.length > MAX_IMPORT_BYTES) {
      res.status(400).json({
        error: 'Dimensione file non valida (massimo 12 MB).',
      });
      return;
    }

    const MAX_INFLATED_STREAM_BYTES = 25 * 1024 * 1024;
    try {
      const parsed = parseRepairImportFileBytes(filename, new Uint8Array(rawBuffer), {
        inflateRawSync: (chunk) =>
          zlib.inflateRawSync(chunk, { maxOutputLength: MAX_INFLATED_STREAM_BYTES }),
        inflateSync: (chunk) =>
          zlib.inflateSync(chunk, { maxOutputLength: MAX_INFLATED_STREAM_BYTES }),
      });
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        res.status(400).json({
          error: 'Nessuna tabella o riga di schede trovata nel file selezionato.',
        });
        return;
      }
      const analysis = analyzeImportedColumns(parsed.headers);
      res.json({
        ok: true,
        format: parsed.format,
        headers: parsed.headers,
        rows: parsed.rows.slice(0, 2000),
        analysis,
      });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Impossibile leggere o interpretare il file selezionato.',
      });
    }
  });

  app.post('/api/repairs/import', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const rows = req.body?.repairs;
    if (!Array.isArray(rows) || rows.length === 0) {
      res.status(400).json({ error: 'Nessuna scheda valida da importare.' });
      return;
    }
    if (rows.length > 2000) {
      res.status(400).json({ error: 'È possibile importare al massimo 2000 schede per volta.' });
      return;
    }
    const operatorName = req.operator?.displayName || 'Operatore';
    const created = await db.importRepairsBulk(rows as Partial<RepairTicket>[], operatorName);
    realtimeHub.broadcast({ type: 'database:restored', actorId });
    res.json({
      ok: true,
      importedCount: created.length,
      repairs: created,
    });
  });

  // Mobile QR signature capture sessions (short-lived, single-use, scoped tokens)
  interface SignatureSessionRecord {
    token: string;
    kind: 'repair' | 'operator' | 'used_purchase';
    repairId?: string;
    operatorId?: string;
    operatorName?: string;
    usedPurchaseId?: string;
    sellerName?: string;
    deviceLabel?: string;
    createdAt: number;
    expiresAt: number;
    completed: boolean;
    signedAt?: string;
    signatureDataUrl?: string;
  }

  const SIGNATURE_SESSION_TTL_MS = 15 * 60 * 1000;
  const SIGNATURE_SESSION_COMPLETED_KEEP_MS = 5 * 60 * 1000;
  const MAX_ACTIVE_SIGNATURE_SESSIONS = 500;
  const SIGNATURE_TOKEN_REGEX = /^[A-Za-z0-9_-]{20,80}$/;
  const PNG_SIGNATURE_REGEX = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
  const MAX_SIGNATURE_DATA_URL_LENGTH = 2_000_000;
  const signatureSessions = new Map<string, SignatureSessionRecord>();
  const publicSigRateMap = new Map<string, { count: number; resetAt: number }>();

  const pruneSignatureSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of signatureSessions.entries()) {
      const expireCutoff = rec.completed
        ? Math.min(rec.expiresAt, (rec.signedAt ? Date.parse(rec.signedAt) : rec.createdAt) + SIGNATURE_SESSION_COMPLETED_KEEP_MS)
        : rec.expiresAt;
      if (nowMs > expireCutoff) {
        signatureSessions.delete(tok);
      }
    }
    if (signatureSessions.size > MAX_ACTIVE_SIGNATURE_SESSIONS) {
      const sorted = Array.from(signatureSessions.values()).sort((a, b) => a.createdAt - b.createdAt);
      const excess = signatureSessions.size - MAX_ACTIVE_SIGNATURE_SESSIONS;
      for (let i = 0; i < excess; i++) {
        signatureSessions.delete(sorted[i].token);
      }
    }
  };

  const resolvePublicClientIp = (req: express.Request): string => {
    const rawRemoteAddr = req.socket.remoteAddress || '';
    const isLoopbackPeer =
      rawRemoteAddr === '127.0.0.1' ||
      rawRemoteAddr === '::1' ||
      rawRemoteAddr === '::ffff:127.0.0.1';
    const trustedRemoteIp =
      isLoopbackPeer &&
      req.headers[REMOTE_GATEWAY_SECRET_HEADER] === remoteTunnelManager.gatewaySecret &&
      typeof req.headers[REMOTE_CLIENT_IP_HEADER] === 'string' &&
      req.headers[REMOTE_CLIENT_IP_HEADER].trim().length > 0
        ? req.headers[REMOTE_CLIENT_IP_HEADER].trim()
        : null;
    return trustedRemoteIp || req.ip || rawRemoteAddr || 'unknown';
  };

  const checkPublicSignatureRateLimit = (req: express.Request, res: express.Response): boolean => {
    const ip = resolvePublicClientIp(req);
    const nowMs = Date.now();
    const bucket = publicSigRateMap.get(ip);
    if (!bucket || nowMs > bucket.resetAt) {
      publicSigRateMap.set(ip, { count: 1, resetAt: nowMs + 60_000 });
      if (publicSigRateMap.size > 1000) {
        for (const [key, entry] of publicSigRateMap.entries()) {
          if (nowMs > entry.resetAt) publicSigRateMap.delete(key);
        }
      }
      return true;
    }
    bucket.count += 1;
    if (bucket.count > 90) {
      res.status(429).json({ error: 'Troppe richieste. Riprova tra qualche secondo.' });
      return false;
    }
    return true;
  };

  const formatMinimalCustomerDisplay = (firstName: string, lastName: string): string => {
    const f = firstName.trim();
    const l = lastName.trim();
    if (f && l) return `${f} ${l.charAt(0).toUpperCase()}.`;
    return f || l || 'Cliente';
  };

  const resolveRemoteQrSessionUrls = async (
    reqObj: express.Request,
    tokenParam: RemoteQrTokenParam,
    token: string
  ) => {
    const forwardedProto = String(reqObj.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    const proto =
      forwardedProto === 'https' || forwardedProto === 'http'
        ? forwardedProto
        : reqObj.protocol || 'http';
    const hostHeader = String(reqObj.headers['x-forwarded-host'] || reqObj.headers.host || '')
      .split(',')[0]
      ?.trim();
    const requestOrigin = hostHeader ? `${proto}://${hostHeader}` : `http://localhost:${PORT}`;
    const lanIps = extractLanIpv4Addresses(os.networkInterfaces());
    const configuredPublicOrigin = normalizePublicBaseUrl(process.env.PUBLIC_APP_URL);

    let requestHostname = 'localhost';
    let requestIsHttps = false;
    try {
      const parsedOrigin = new URL(requestOrigin);
      requestHostname = parsedOrigin.hostname;
      requestIsHttps = parsedOrigin.protocol === 'https:';
    } catch {
      // Keep default loopback fallback
    }

    const needsTunnel =
      !configuredPublicOrigin && (!requestIsHttps || isPrivateOrLocalHostname(requestHostname));
    const tunnelResult = needsTunnel
      ? await remoteTunnelManager.ensurePublicUrl()
      : { url: null as string | null, error: undefined as string | undefined };

    const urlInfo = buildRemoteQrSessionUrls({
      tokenParam,
      token,
      requestOrigin,
      lanIp: lanIps[0],
      port: PORT,
      configuredPublicOrigin,
      tunnelBaseUrl: tunnelResult.url,
      remoteError: tunnelResult.error,
    });

    let mobileOrigin = requestOrigin;
    try {
      mobileOrigin = new URL(urlInfo.primaryUrl).origin;
    } catch {
      // Keep fallback
    }

    return {
      remoteUrl: urlInfo.remoteUrl,
      lanUrl: urlInfo.lanUrl,
      remoteMode: urlInfo.remoteMode,
      ...(urlInfo.remoteError ? { remoteError: urlInfo.remoteError } : {}),
      mobileOrigin,
    };
  };

  app.post('/api/repairs/:id/signature-session', requireAuth, async (req, res) => {
    pruneSignatureSessions();
    const repair = db.getData().repairs.find((r) => r.id === req.params.id);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata' });
      return;
    }
    // Replace any older pending session for the same repair so only the active QR is valid
    for (const [tok, rec] of signatureSessions.entries()) {
      if (rec.kind === 'repair' && rec.repairId === repair.id && !rec.completed) {
        signatureSessions.delete(tok);
      }
    }
    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: SignatureSessionRecord = {
      token,
      kind: 'repair',
      repairId: repair.id,
      createdAt: nowMs,
      expiresAt: nowMs + SIGNATURE_SESSION_TTL_MS,
      completed: false,
    };
    signatureSessions.set(token, record);
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'signToken', record.token);
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
      ...qrUrls,
    });
  });

  // Short-lived print receipt sessions for direct system printing in standalone tab
  interface PrintSessionRecord {
    token: string;
    repairId: string;
    mode: 'accettazione' | 'consegna';
    operatorId?: string;
    createdAt: number;
    expiresAt: number;
  }
  const PRINT_SESSION_TTL_MS = 10 * 60 * 1000;
  const MAX_ACTIVE_PRINT_SESSIONS = 500;
  const printSessions = new Map<string, PrintSessionRecord>();
  const prunePrintSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of printSessions.entries()) {
      if (nowMs > rec.expiresAt) {
        printSessions.delete(tok);
      }
    }
    if (printSessions.size > MAX_ACTIVE_PRINT_SESSIONS) {
      const sorted = Array.from(printSessions.values()).sort((a, b) => a.createdAt - b.createdAt);
      const excess = printSessions.size - MAX_ACTIVE_PRINT_SESSIONS;
      for (let i = 0; i < excess; i++) {
        printSessions.delete(sorted[i].token);
      }
    }
  };

  const sanitizeRepairForPrintSession = (
    repair: RepairTicket,
    mode: 'accettazione' | 'consegna'
  ): RepairTicket => {
    const hideUnlockData = mode === 'consegna' || Boolean(repair.unlockCodePrivacy);
    return {
      ...repair,
      customerNotes: '',
      internalNotes: '',
      attachmentNotes: '',
      attachments: [],
      aestheticPhotos: [],
      operationLog: [],
      statusHistory: [],
      unlockCode: hideUnlockData ? '' : repair.unlockCode,
      ...(hideUnlockData ? { unlockPattern: undefined } : {}),
    };
  };

  app.post('/api/repairs/:id/print-session', requireAuth, (req: AuthenticatedRequest, res) => {
    prunePrintSessions();
    const repair = db.getData().repairs.find((r) => r.id === req.params.id);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata' });
      return;
    }
    const rawMode = req.body?.mode;
    const mode: 'accettazione' | 'consegna' = rawMode === 'consegna' ? 'consegna' : 'accettazione';
    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: PrintSessionRecord = {
      token,
      repairId: repair.id,
      mode,
      operatorId: req.operator?.operatorId,
      createdAt: nowMs,
      expiresAt: nowMs + PRINT_SESSION_TTL_MS,
    };
    printSessions.set(token, record);
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      mode: record.mode,
      expiresAt: record.expiresAt,
    });
  });

  app.get('/api/public/print-session/:token', (req, res) => {
    if (!checkPublicSignatureRateLimit(req, res)) return;
    prunePrintSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'Sessione di stampa non valida o scaduta.' });
      return;
    }
    const session = printSessions.get(token);
    if (!session || Date.now() > session.expiresAt) {
      if (session) printSessions.delete(token);
      res.status(410).json({ error: 'Sessione di stampa scaduta. Riapri la ricevuta dalla scheda.' });
      return;
    }
    const data = db.getData();
    const repair = data.repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata.' });
      return;
    }
    const operators = db.getOperatorsSafe();
    const requestingOperator = session.operatorId
      ? operators.find((op) => op.id === session.operatorId) ?? null
      : null;
    const technicianSignature = resolveTechnicianSignatureForReceipt(
      repair,
      operators,
      requestingOperator,
      data.settings
    );
    const safeSettings: ShopSettings = {
      shopName: data.settings.shopName,
      shopLogo: data.settings.shopLogo,
      shopAddress: data.settings.shopAddress,
      shopPhone: data.settings.shopPhone,
      shopEmail: data.settings.shopEmail,
      shopOpeningHours: data.settings.shopOpeningHours,
      shopVatNumber: data.settings.shopVatNumber,
      defaultVatRate: data.settings.defaultVatRate,
      nasFolderLabel: '',
      receiptConditions: data.settings.receiptConditions,
      statuses: data.settings.statuses,
      columns: [],
    };
    res.json({
      mode: session.mode,
      repair: sanitizeRepairForPrintSession(repair, session.mode),
      settings: safeSettings,
      statuses: data.settings.statuses,
      technicianSignature,
      expiresAt: session.expiresAt,
    });
  });

  app.get('/api/repairs/:id/signature-session/:token', requireAuth, (req, res) => {
    pruneSignatureSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    const session = signatureSessions.get(token);
    if (!session || session.kind !== 'repair' || session.repairId !== req.params.id) {
      res.json({ status: 'expired' });
      return;
    }
    if (session.completed) {
      res.json({
        status: 'completed',
        signedAt: session.signedAt,
        signatureDataUrl: session.signatureDataUrl,
      });
      return;
    }
    if (Date.now() > session.expiresAt) {
      signatureSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    res.json({ status: 'pending', expiresAt: session.expiresAt });
  });

  // Technician QR signature session routes (Admin only)
  app.post('/api/operators/signature-session', requireAuth, requireAdmin, async (req, res) => {
    pruneSignatureSessions();
    const rawOperatorId = typeof req.body?.operatorId === 'string' ? req.body.operatorId.trim() : '';
    const rawOperatorName =
      typeof req.body?.operatorName === 'string' ? req.body.operatorName.trim().slice(0, 80) : '';

    let resolvedOperatorId: string | undefined;
    let resolvedOperatorName = rawOperatorName || 'Tecnico';

    if (rawOperatorId) {
      const targetOp = db.getData().operators.find((o) => o.id === rawOperatorId);
      if (!targetOp) {
        res.status(404).json({ error: 'Operatore non trovato' });
        return;
      }
      if (targetOp.role !== 'tecnico') {
        res.status(400).json({ error: 'La firma del tecnico è disponibile solo per il ruolo Tecnico' });
        return;
      }
      resolvedOperatorId = targetOp.id;
      resolvedOperatorName = targetOp.displayName;
      for (const [tok, rec] of signatureSessions.entries()) {
        if (rec.kind === 'operator' && rec.operatorId === targetOp.id && !rec.completed) {
          signatureSessions.delete(tok);
        }
      }
    }

    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: SignatureSessionRecord = {
      token,
      kind: 'operator',
      operatorId: resolvedOperatorId,
      operatorName: resolvedOperatorName,
      createdAt: nowMs,
      expiresAt: nowMs + SIGNATURE_SESSION_TTL_MS,
      completed: false,
    };
    signatureSessions.set(token, record);
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'signToken', record.token);
    res.status(201).json({
      token: record.token,
      operatorId: record.operatorId,
      operatorName: record.operatorName,
      expiresAt: record.expiresAt,
      ...qrUrls,
    });
  });

  app.get('/api/operators/signature-session/:token', requireAuth, requireAdmin, (req, res) => {
    pruneSignatureSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    const session = signatureSessions.get(token);
    if (!session || session.kind !== 'operator') {
      res.json({ status: 'expired' });
      return;
    }
    if (session.completed) {
      res.json({
        status: 'completed',
        signedAt: session.signedAt,
        signatureDataUrl: session.signatureDataUrl,
        operators: db.getOperatorsSafe(),
        settings: db.getData().settings,
      });
      return;
    }
    if (Date.now() > session.expiresAt) {
      signatureSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    res.json({ status: 'pending', expiresAt: session.expiresAt });
  });

  // Used device seller QR signature session routes (authenticated operator)
  app.post('/api/used-purchases/signature-session', requireAuth, async (req, res) => {
    pruneSignatureSessions();
    const rawUsedPurchaseId =
      typeof req.body?.usedPurchaseId === 'string' ? req.body.usedPurchaseId.trim().slice(0, 80) : '';
    const rawSellerName = sanitizeSafeDatabaseText(asString(req.body?.sellerName, ''))
      .trim()
      .slice(0, 120);
    const rawDeviceLabel = sanitizeSafeDatabaseText(asString(req.body?.deviceLabel, ''))
      .trim()
      .slice(0, 120);

    let resolvedSellerName = rawSellerName || 'Venditore';
    let resolvedDeviceLabel = rawDeviceLabel || 'Dispositivo usato';
    let resolvedUsedPurchaseId: string | undefined;

    if (rawUsedPurchaseId) {
      const existingPurchase = db
        .getData()
        .usedPurchases.find((u) => u.id === rawUsedPurchaseId);
      if (existingPurchase) {
        resolvedUsedPurchaseId = existingPurchase.id;
        resolvedSellerName =
          rawSellerName ||
          `${existingPurchase.sellerLastName} ${existingPurchase.sellerFirstName}`.trim() ||
          'Venditore';
        resolvedDeviceLabel =
          rawDeviceLabel ||
          `${existingPurchase.brand} ${existingPurchase.model}`.trim() ||
          'Dispositivo usato';
      }
      for (const [tok, rec] of signatureSessions.entries()) {
        if (
          rec.kind === 'used_purchase' &&
          rec.usedPurchaseId &&
          rec.usedPurchaseId === rawUsedPurchaseId &&
          !rec.completed
        ) {
          signatureSessions.delete(tok);
        }
      }
    }

    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: SignatureSessionRecord = {
      token,
      kind: 'used_purchase',
      usedPurchaseId: resolvedUsedPurchaseId,
      sellerName: resolvedSellerName,
      deviceLabel: resolvedDeviceLabel,
      createdAt: nowMs,
      expiresAt: nowMs + SIGNATURE_SESSION_TTL_MS,
      completed: false,
    };
    signatureSessions.set(token, record);
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'signToken', record.token);
    res.status(201).json({
      token: record.token,
      usedPurchaseId: record.usedPurchaseId,
      sellerName: resolvedSellerName,
      deviceLabel: resolvedDeviceLabel,
      expiresAt: record.expiresAt,
      ...qrUrls,
    });
  });

  app.get('/api/used-purchases/signature-session/:token', requireAuth, (req, res) => {
    pruneSignatureSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ status: 'expired' });
      return;
    }
    const session = signatureSessions.get(token);
    if (!session || session.kind !== 'used_purchase') {
      res.json({ status: 'expired' });
      return;
    }
    if (session.completed) {
      res.json({
        status: 'completed',
        signedAt: session.signedAt,
        signatureDataUrl: session.signatureDataUrl,
      });
      return;
    }
    if (Date.now() > session.expiresAt) {
      signatureSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    res.json({ status: 'pending', expiresAt: session.expiresAt });
  });

  app.get('/api/public/signature-session/:token', (req, res) => {
    if (!checkPublicSignatureRateLimit(req, res)) return;
    pruneSignatureSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    const session = signatureSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    if (!session.completed && Date.now() > session.expiresAt) {
      signatureSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }
    const data = db.getData();
    if (session.kind === 'operator') {
      res.json({
        kind: 'operator',
        ticketNumber: '',
        shopName: data.settings.shopName,
        deviceLabel: 'Ricevuta accettazione e consegna',
        customerDisplay: session.operatorName || 'Tecnico',
        expiresAt: session.expiresAt,
        completed: session.completed,
        signedAt: session.signedAt,
      });
      return;
    }
    if (session.kind === 'used_purchase') {
      res.json({
        kind: 'used_purchase',
        ticketNumber: '',
        shopName: data.settings.shopName,
        deviceLabel: session.deviceLabel || 'Dispositivo usato',
        customerDisplay: session.sellerName || 'Venditore',
        expiresAt: session.expiresAt,
        completed: session.completed,
        signedAt: session.signedAt,
      });
      return;
    }
    const repair = data.repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      signatureSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }
    const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ').trim() || repair.deviceType || 'Dispositivo';
    res.json({
      kind: 'repair',
      ticketNumber: repair.ticketNumber,
      shopName: data.settings.shopName,
      deviceLabel,
      customerDisplay: formatMinimalCustomerDisplay(repair.customerFirstName, repair.customerLastName),
      expiresAt: session.expiresAt,
      completed: session.completed,
      signedAt: session.signedAt,
    });
  });

  app.post('/api/public/signature-session/:token', async (req, res) => {
    if (!checkPublicSignatureRateLimit(req, res)) return;
    pruneSignatureSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    const session = signatureSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    if (session.completed) {
      res.status(409).json({ error: 'La firma per questo QR code è già stata acquisita.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      signatureSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }

    const rawSignature = req.body?.signatureDataUrl;
    if (
      typeof rawSignature !== 'string' ||
      rawSignature.length < 100 ||
      rawSignature.length > MAX_SIGNATURE_DATA_URL_LENGTH ||
      !PNG_SIGNATURE_REGEX.test(rawSignature)
    ) {
      res.status(400).json({ error: 'Formato firma non valido. Riprova a firmare.' });
      return;
    }

    const nowIso = new Date().toISOString();

    if (session.kind === 'operator') {
      let persistedSignatureUrl = rawSignature;
      if (session.operatorId) {
        const updated = await db.updateOperator(session.operatorId, {
          signatureDataUrl: rawSignature,
          signatureSignedAt: nowIso,
        });
        if (!updated) {
          signatureSessions.delete(token);
          res.status(404).json({ error: 'Operatore tecnico non più disponibile.' });
          return;
        }
        persistedSignatureUrl = updated.signatureDataUrl || rawSignature;
        realtimeHub.broadcast({ type: 'operators:updated', operators: db.getOperatorsSafe() });
      } else {
        const currentSettings = db.getData().settings;
        const savedSettings = await db.updateSettings({
          ...currentSettings,
          technicianSignature: rawSignature,
          technicianSignatureSignedAt: nowIso,
          technicianSignatureName: session.operatorName || 'Tecnico',
        });
        persistedSignatureUrl = savedSettings.technicianSignature || rawSignature;
        realtimeHub.broadcast({ type: 'settings:updated', settings: savedSettings });
      }
      session.completed = true;
      session.signedAt = nowIso;
      session.signatureDataUrl = persistedSignatureUrl;
      res.json({
        ok: true,
        kind: 'operator',
        signedAt: nowIso,
        ticketNumber: '',
      });
      return;
    }

    if (session.kind === 'used_purchase') {
      const persistedSignatureUrl = db.externalizeMediaDataUrl(rawSignature) || rawSignature;
      if (session.usedPurchaseId) {
        const existingPurchase = db
          .getData()
          .usedPurchases.find((u) => u.id === session.usedPurchaseId);
        if (existingPurchase) {
          const savedPurchase = await db.upsertUsedPurchase({
            ...existingPurchase,
            sellerSignature: persistedSignatureUrl,
            sellerSignedAt: nowIso,
            updatedAt: nowIso,
          });
          realtimeHub.broadcast({ type: 'usedPurchase:upserted', usedPurchase: savedPurchase });
        }
      }
      session.completed = true;
      session.signedAt = nowIso;
      session.signatureDataUrl = persistedSignatureUrl;
      res.json({
        ok: true,
        kind: 'used_purchase',
        signedAt: nowIso,
        ticketNumber: '',
      });
      return;
    }

    const repair = db.getData().repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      signatureSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }

    const updatedRepair: RepairTicket = {
      ...repair,
      customerSignature: rawSignature,
      customerSignatureSignedAt: nowIso,
      updatedAt: nowIso,
    };
    const saved = await db.upsertRepair(updatedRepair);
    session.completed = true;
    session.signedAt = nowIso;
    session.signatureDataUrl = saved.customerSignature || rawSignature;
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
    res.json({
      ok: true,
      kind: 'repair',
      signedAt: nowIso,
      ticketNumber: saved.ticketNumber,
    });
  });

  // Mobile QR multi-photo & document capture sessions (short-lived, scoped tokens)
  type PhotoSessionTarget = 'aestheticPhotos' | 'attachments' | 'used_purchase_document';

  interface PhotoSessionRecord {
    token: string;
    repairId: string;
    target: PhotoSessionTarget;
    usedPurchaseId?: string;
    sellerName?: string;
    deviceLabel?: string;
    initialExistingCount?: number;
    uploadedDocuments?: UsedPurchaseDocumentAttachment[];
    createdAt: number;
    expiresAt: number;
    uploadedIds: string[];
  }

  const PHOTO_SESSION_TTL_MS = 15 * 60 * 1000;
  const MAX_ACTIVE_PHOTO_SESSIONS = 500;
  const MAX_DEVICE_PHOTOS = 20;
  const MAX_PHOTOS_PER_UPLOAD_BATCH = 10;
  const MOBILE_RASTER_PHOTO_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const MAX_MOBILE_PHOTO_DATA_URL_LENGTH = 2_500_000;
  const photoSessions = new Map<string, PhotoSessionRecord>();
  const publicPhotoRateMap = new Map<string, { count: number; resetAt: number }>();

  const prunePhotoSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of photoSessions.entries()) {
      if (nowMs > rec.expiresAt) {
        photoSessions.delete(tok);
      }
    }
    if (photoSessions.size > MAX_ACTIVE_PHOTO_SESSIONS) {
      const sorted = Array.from(photoSessions.values()).sort((a, b) => a.createdAt - b.createdAt);
      const excess = photoSessions.size - MAX_ACTIVE_PHOTO_SESSIONS;
      for (let i = 0; i < excess; i++) {
        photoSessions.delete(sorted[i].token);
      }
    }
  };

  const checkPublicPhotoRateLimit = (req: express.Request, res: express.Response): boolean => {
    const ip = resolvePublicClientIp(req);
    const nowMs = Date.now();
    const bucket = publicPhotoRateMap.get(ip);
    if (!bucket || nowMs > bucket.resetAt) {
      publicPhotoRateMap.set(ip, { count: 1, resetAt: nowMs + 60_000 });
      if (publicPhotoRateMap.size > 1000) {
        for (const [key, entry] of publicPhotoRateMap.entries()) {
          if (nowMs > entry.resetAt) publicPhotoRateMap.delete(key);
        }
      }
      return true;
    }
    bucket.count += 1;
    if (bucket.count > 120) {
      res.status(429).json({ error: 'Troppe richieste. Riprova tra qualche secondo.' });
      return false;
    }
    return true;
  };

  app.post('/api/repairs/:id/photo-session', requireAuth, async (req, res) => {
    prunePhotoSessions();
    const repair = db.getData().repairs.find((r) => r.id === req.params.id);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata' });
      return;
    }
    const target: PhotoSessionTarget =
      req.body?.target === 'attachments' ? 'attachments' : 'aestheticPhotos';
    // Replace any older active photo session for the same repair + target so only the latest QR is active
    for (const [tok, rec] of photoSessions.entries()) {
      if (rec.repairId === repair.id && rec.target === target) {
        photoSessions.delete(tok);
      }
    }
    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: PhotoSessionRecord = {
      token,
      repairId: repair.id,
      target,
      createdAt: nowMs,
      expiresAt: nowMs + PHOTO_SESSION_TTL_MS,
      uploadedIds: [],
    };
    photoSessions.set(token, record);
    const existingCount =
      target === 'attachments'
        ? repair.attachments?.length ?? 0
        : repair.aestheticPhotos?.length ?? 0;
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'photoToken', record.token);
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      target: record.target,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
      existingCount,
      maxPhotos: MAX_DEVICE_PHOTOS,
      ...qrUrls,
    });
  });

  app.get('/api/repairs/:id/photo-session/:token', requireAuth, (req, res) => {
    prunePhotoSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.json({ status: 'expired' });
      return;
    }
    const session = photoSessions.get(token);
    if (!session || session.repairId !== req.params.id) {
      res.json({ status: 'expired' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      photoSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    const repair = db.getData().repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      photoSessions.delete(token);
      res.json({ status: 'expired' });
      return;
    }
    const currentPhotos =
      session.target === 'attachments'
        ? (repair.attachments ?? []).map((a) => ({
            id: a.id,
            name: a.name,
            dataUrl: a.dataUrl,
            addedAt: a.addedAt,
          }))
        : repair.aestheticPhotos ?? [];
    res.json({
      status: 'active',
      target: session.target,
      expiresAt: session.expiresAt,
      photos: currentPhotos,
      attachments: session.target === 'attachments' ? repair.attachments ?? [] : undefined,
      uploadedIds: session.uploadedIds,
      addedCount: session.uploadedIds.length,
      maxPhotos: MAX_DEVICE_PHOTOS,
    });
  });

  // Used-purchase identity document upload via smartphone QR code (works for drafts & saved records)
  app.post('/api/used-purchases/document-session', requireAuth, async (req, res) => {
    prunePhotoSessions();
    const rawUsedPurchaseId =
      typeof req.body?.usedPurchaseId === 'string' ? req.body.usedPurchaseId.trim() : '';
    const existingPurchase = rawUsedPurchaseId
      ? db.getData().usedPurchases.find((u) => u.id === rawUsedPurchaseId)
      : undefined;
    const rawExistingCount = Number(req.body?.existingCount);
    const clientCount =
      Number.isFinite(rawExistingCount) && rawExistingCount > 0
        ? Math.min(MAX_USED_PURCHASE_DOCUMENTS, Math.floor(rawExistingCount))
        : 0;
    const existingCount = existingPurchase
      ? Math.min(
          MAX_USED_PURCHASE_DOCUMENTS,
          Math.max(existingPurchase.documentAttachments?.length ?? 0, clientCount)
        )
      : clientCount;

    const sellerName =
      typeof req.body?.sellerName === 'string' && req.body.sellerName.trim()
        ? sanitizeSafeDatabaseText(req.body.sellerName).trim().slice(0, 120)
        : existingPurchase
          ? `${existingPurchase.sellerLastName} ${existingPurchase.sellerFirstName}`.trim()
          : '';
    const deviceLabel =
      typeof req.body?.deviceLabel === 'string' && req.body.deviceLabel.trim()
        ? sanitizeSafeDatabaseText(req.body.deviceLabel).trim().slice(0, 120)
        : existingPurchase
          ? `${existingPurchase.brand} ${existingPurchase.model}`.trim()
          : '';

    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: PhotoSessionRecord = {
      token,
      repairId: '',
      target: 'used_purchase_document',
      usedPurchaseId: existingPurchase?.id || undefined,
      sellerName,
      deviceLabel,
      initialExistingCount: existingCount,
      uploadedDocuments: [],
      createdAt: nowMs,
      expiresAt: nowMs + PHOTO_SESSION_TTL_MS,
      uploadedIds: [],
    };
    photoSessions.set(token, record);
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'photoToken', record.token);
    res.status(201).json({
      token: record.token,
      target: record.target,
      expiresAt: record.expiresAt,
      existingCount,
      maxPhotos: MAX_USED_PURCHASE_DOCUMENTS,
      ...qrUrls,
    });
  });

  app.get('/api/used-purchases/document-session/:token', requireAuth, (req, res) => {
    prunePhotoSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.json({ status: 'expired' });
      return;
    }
    const session = photoSessions.get(token);
    if (!session || session.target !== 'used_purchase_document') {
      res.json({ status: 'expired' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      photoSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    res.json({
      status: 'active',
      target: session.target,
      expiresAt: session.expiresAt,
      documents: session.uploadedDocuments ?? [],
      uploadedIds: session.uploadedIds,
      addedCount: session.uploadedIds.length,
      maxPhotos: MAX_USED_PURCHASE_DOCUMENTS,
    });
  });

  app.get('/api/public/photo-session/:token', (req, res) => {
    if (!checkPublicPhotoRateLimit(req, res)) return;
    prunePhotoSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    const session = photoSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      photoSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }
    const data = db.getData();
    if (session.target === 'used_purchase_document') {
      const linkedPurchase = session.usedPurchaseId
        ? data.usedPurchases.find((u) => u.id === session.usedPurchaseId)
        : undefined;
      const uploadedDocs = session.uploadedDocuments ?? [];
      const existingCount = Math.min(
        MAX_USED_PURCHASE_DOCUMENTS,
        Math.max(
          (session.initialExistingCount ?? 0) + uploadedDocs.length,
          linkedPurchase?.documentAttachments?.length ?? 0
        )
      );
      const sellerParts = (session.sellerName || '').trim().split(/\s+/);
      const sellerDisplay =
        sellerParts.length >= 2
          ? formatMinimalCustomerDisplay(sellerParts.slice(1).join(' '), sellerParts[0])
          : session.sellerName || 'Venditore';
      res.json({
        ticketNumber: 'ACQUISTO USATO',
        shopName: data.settings.shopName,
        target: 'used_purchase_document',
        deviceLabel: session.deviceLabel || 'Dispositivo usato',
        customerDisplay: sellerDisplay,
        expiresAt: session.expiresAt,
        existingCount,
        maxPhotos: MAX_USED_PURCHASE_DOCUMENTS,
        remainingSlots: Math.max(0, MAX_USED_PURCHASE_DOCUMENTS - existingCount),
        uploadedPhotos: uploadedDocs.map((d) => ({
          id: d.id,
          name: d.name,
          dataUrl: d.dataUrl,
          addedAt: d.addedAt,
        })),
      });
      return;
    }

    const repair = data.repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      photoSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }
    const allItems =
      session.target === 'attachments'
        ? (repair.attachments ?? []).map((a) => ({
            id: a.id,
            name: a.name,
            dataUrl: a.dataUrl,
            addedAt: a.addedAt,
          }))
        : repair.aestheticPhotos ?? [];
    const uploadedIdSet = new Set(session.uploadedIds);
    // Expose only items uploaded during this specific session, never pre-existing photos/documents from the repair
    const uploadedPhotos = allItems.filter((p) => uploadedIdSet.has(p.id));
    const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ').trim() || repair.deviceType || 'Dispositivo';
    res.json({
      ticketNumber: repair.ticketNumber,
      shopName: data.settings.shopName,
      target: session.target,
      deviceLabel,
      customerDisplay: formatMinimalCustomerDisplay(repair.customerFirstName, repair.customerLastName),
      expiresAt: session.expiresAt,
      existingCount: allItems.length,
      maxPhotos: MAX_DEVICE_PHOTOS,
      remainingSlots: Math.max(0, MAX_DEVICE_PHOTOS - allItems.length),
      uploadedPhotos,
    });
  });

  app.post('/api/public/photo-session/:token', async (req, res) => {
    if (!checkPublicPhotoRateLimit(req, res)) return;
    prunePhotoSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    const session = photoSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      photoSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }

    if (session.target === 'used_purchase_document') {
      const linkedPurchase = session.usedPurchaseId
        ? db.getData().usedPurchases.find((u) => u.id === session.usedPurchaseId)
        : undefined;
      const uploadedDocs = session.uploadedDocuments ?? [];
      const currentCount = Math.min(
        MAX_USED_PURCHASE_DOCUMENTS,
        Math.max(
          (session.initialExistingCount ?? 0) + uploadedDocs.length,
          linkedPurchase?.documentAttachments?.length ?? 0
        )
      );
      const remainingSlots = Math.max(0, MAX_USED_PURCHASE_DOCUMENTS - currentCount);
      if (remainingSlots === 0) {
        res.status(409).json({
          error: `Limite massimo raggiunto (${MAX_USED_PURCHASE_DOCUMENTS} documenti per acquisto).`,
        });
        return;
      }

      const rawItems = Array.isArray(req.body?.photos)
        ? req.body.photos
        : req.body?.dataUrl
          ? [{ name: req.body?.name, dataUrl: req.body.dataUrl }]
          : null;
      if (!rawItems || rawItems.length === 0) {
        res.status(400).json({ error: 'Nessun documento valido ricevuto.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const cappedItems = rawItems.slice(0, remainingSlots);
      const acceptedDocs: UsedPurchaseDocumentAttachment[] = [];

      for (let i = 0; i < cappedItems.length; i++) {
        const item = cappedItems[i] as { name?: unknown; dataUrl?: unknown; mimeType?: unknown };
        const rawDataUrl = typeof item?.dataUrl === 'string' ? item.dataUrl.trim() : '';
        if (
          rawDataUrl.length < 40 ||
          !isValidUsedPurchaseDocumentDataUrl(rawDataUrl) ||
          !rawDataUrl.startsWith('data:')
        ) {
          res.status(400).json({
            error: 'Formato documento non valido. Sono supportati solo file JPEG, PNG, WEBP o PDF.',
          });
          return;
        }
        const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,/i.exec(
          rawDataUrl
        );
        const derivedMime =
          mimeMatch && mimeMatch[1].toLowerCase() !== 'image/jpg'
            ? mimeMatch[1].toLowerCase()
            : 'image/jpeg';
        const ext = derivedMime === 'application/pdf' ? 'pdf' : derivedMime === 'image/png' ? 'png' : 'jpg';
        const num = currentCount + acceptedDocs.length + 1;
        const cleanName = sanitizeSafeFilename(
          typeof item?.name === 'string' && item.name.trim()
            ? item.name.trim()
            : `documento-${num}.${ext}`,
          `documento-${num}.${ext}`
        ).slice(0, 140);
        const externalizedUrl = db.externalizeMediaDataUrl(rawDataUrl);
        acceptedDocs.push({
          id: `udoc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          name: cleanName,
          mimeType: derivedMime,
          dataUrl: externalizedUrl,
          addedAt: nowIso,
        });
      }

      session.uploadedDocuments = [...uploadedDocs, ...acceptedDocs];
      for (const doc of acceptedDocs) {
        session.uploadedIds.push(doc.id);
      }

      let finalTotal = Math.min(
        MAX_USED_PURCHASE_DOCUMENTS,
        (session.initialExistingCount ?? 0) + session.uploadedDocuments.length
      );

      if (linkedPurchase) {
        const mergedDocs = [...(linkedPurchase.documentAttachments ?? []), ...acceptedDocs].slice(
          0,
          MAX_USED_PURCHASE_DOCUMENTS
        );
        const saved = await db.upsertUsedPurchase({
          ...linkedPurchase,
          documentAttachments: mergedDocs,
          updatedAt: nowIso,
        });
        finalTotal = saved.documentAttachments?.length ?? mergedDocs.length;
        realtimeHub.broadcast({ type: 'usedPurchase:upserted', usedPurchase: saved });
      }

      res.json({
        ok: true,
        addedPhotos: acceptedDocs.map((d) => ({
          id: d.id,
          name: d.name,
          dataUrl: d.dataUrl,
          addedAt: d.addedAt,
        })),
        totalPhotos: finalTotal,
        remainingSlots: Math.max(0, MAX_USED_PURCHASE_DOCUMENTS - finalTotal),
        maxPhotos: MAX_USED_PURCHASE_DOCUMENTS,
      });
      return;
    }

    const repair = db.getData().repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      photoSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }

    const isAttachmentTarget = session.target === 'attachments';
    const existingCount = isAttachmentTarget
      ? repair.attachments?.length ?? 0
      : repair.aestheticPhotos?.length ?? 0;
    const remainingSlots = Math.max(0, MAX_DEVICE_PHOTOS - existingCount);
    if (remainingSlots === 0) {
      res.status(409).json({
        error: `Limite massimo raggiunto (${MAX_DEVICE_PHOTOS} ${isAttachmentTarget ? 'allegati' : 'foto'} per scheda).`,
      });
      return;
    }

    const rawPhotos = Array.isArray(req.body?.photos)
      ? req.body.photos
      : req.body?.dataUrl
        ? [{ name: req.body?.name, dataUrl: req.body.dataUrl }]
        : null;

    if (!rawPhotos || rawPhotos.length === 0) {
      res.status(400).json({ error: 'Nessuna foto valida ricevuta.' });
      return;
    }
    if (rawPhotos.length > MAX_PHOTOS_PER_UPLOAD_BATCH) {
      res.status(400).json({
        error: `Puoi inviare al massimo ${MAX_PHOTOS_PER_UPLOAD_BATCH} foto per volta.`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const cappedItems = rawPhotos.slice(0, remainingSlots);

    if (isAttachmentTarget) {
      const existingAttachments = repair.attachments ?? [];
      const acceptedAttachments: RepairAttachment[] = [];
      for (let i = 0; i < cappedItems.length; i++) {
        const item = cappedItems[i] as { name?: unknown; dataUrl?: unknown };
        const rawDataUrl = item?.dataUrl;
        if (
          typeof rawDataUrl !== 'string' ||
          rawDataUrl.length < 100 ||
          rawDataUrl.length > MAX_MOBILE_PHOTO_DATA_URL_LENGTH ||
          !MOBILE_RASTER_PHOTO_REGEX.test(rawDataUrl)
        ) {
          res.status(400).json({
            error: 'Formato immagine non valido. Sono supportate solo foto JPEG, PNG o WEBP.',
          });
          return;
        }
        const mimeMatch = /^data:(image\/(?:jpeg|jpg|png|webp));base64,/i.exec(rawDataUrl);
        const derivedMime =
          mimeMatch && mimeMatch[1].toLowerCase() !== 'image/jpg'
            ? mimeMatch[1].toLowerCase()
            : 'image/jpeg';
        const rawName =
          typeof item?.name === 'string'
            ? item.name.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 80)
            : '';
        const num = existingAttachments.length + acceptedAttachments.length + 1;
        acceptedAttachments.push({
          id: `att_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          name: rawName || `allegato-${num}.jpg`,
          mimeType: derivedMime,
          dataUrl: rawDataUrl,
          addedAt: nowIso,
        });
      }
      const mergedAttachments = [...existingAttachments, ...acceptedAttachments].slice(
        0,
        MAX_DEVICE_PHOTOS
      );
      const updatedRepair: RepairTicket = {
        ...repair,
        attachments: mergedAttachments,
        updatedAt: nowIso,
      };
      const saved = await db.upsertRepair(updatedRepair);
      const acceptedIds = new Set(acceptedAttachments.map((a) => a.id));
      const savedAddedAttachments = (saved.attachments ?? acceptedAttachments).filter((a) =>
        acceptedIds.has(a.id)
      );
      for (const a of acceptedAttachments) {
        session.uploadedIds.push(a.id);
      }
      realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
      res.json({
        ok: true,
        addedPhotos: savedAddedAttachments.map((a) => ({
          id: a.id,
          name: a.name,
          dataUrl: a.dataUrl,
          addedAt: a.addedAt,
        })),
        totalPhotos: saved.attachments?.length ?? mergedAttachments.length,
        remainingSlots: Math.max(
          0,
          MAX_DEVICE_PHOTOS - (saved.attachments?.length ?? mergedAttachments.length)
        ),
        maxPhotos: MAX_DEVICE_PHOTOS,
      });
      return;
    }

    const existingPhotos = repair.aestheticPhotos ?? [];
    const acceptedPhotos: DevicePhoto[] = [];

    for (let i = 0; i < cappedItems.length; i++) {
      const item = cappedItems[i] as {
        name?: unknown;
        dataUrl?: unknown;
        capturedAt?: unknown;
        timestamped?: unknown;
      };
      const rawDataUrl = item?.dataUrl;
      if (
        typeof rawDataUrl !== 'string' ||
        rawDataUrl.length < 100 ||
        rawDataUrl.length > MAX_MOBILE_PHOTO_DATA_URL_LENGTH ||
        !MOBILE_RASTER_PHOTO_REGEX.test(rawDataUrl)
      ) {
        res.status(400).json({
          error: 'Formato immagine non valido. Sono supportate solo foto JPEG, PNG o WEBP.',
        });
        return;
      }
      const rawName = typeof item?.name === 'string' ? item.name.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 80) : '';
      const rawCapturedAt =
        typeof item?.capturedAt === 'string' && !Number.isNaN(Date.parse(item.capturedAt))
          ? item.capturedAt
          : nowIso;
      const isTimestamped = item?.timestamped === true;
      const photoNumber = existingPhotos.length + acceptedPhotos.length + 1;
      acceptedPhotos.push({
        id: `photo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        name: rawName || `foto-${photoNumber}.jpg`,
        dataUrl: rawDataUrl,
        addedAt: nowIso,
        capturedAt: rawCapturedAt,
        timestamped: isTimestamped,
      });
    }

    const mergedPhotos = [...existingPhotos, ...acceptedPhotos].slice(0, MAX_DEVICE_PHOTOS);
    const updatedRepair: RepairTicket = {
      ...repair,
      aestheticPhotos: mergedPhotos,
      updatedAt: nowIso,
    };
    const saved = await db.upsertRepair(updatedRepair);
    const acceptedPhotoIds = new Set(acceptedPhotos.map((p) => p.id));
    const savedAddedPhotos = (saved.aestheticPhotos ?? acceptedPhotos).filter((p) =>
      acceptedPhotoIds.has(p.id)
    );
    for (const p of acceptedPhotos) {
      session.uploadedIds.push(p.id);
    }
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
    res.json({
      ok: true,
      addedPhotos: savedAddedPhotos,
      totalPhotos: saved.aestheticPhotos?.length ?? mergedPhotos.length,
      remainingSlots: Math.max(0, MAX_DEVICE_PHOTOS - (saved.aestheticPhotos?.length ?? mergedPhotos.length)),
      maxPhotos: MAX_DEVICE_PHOTOS,
    });
  });

  // Real-time public aesthetic condition proof sessions (for instant WhatsApp sharing with customer)
  interface AestheticProofSessionRecord {
    token: string;
    repairId: string;
    createdAt: number;
    expiresAt: number;
  }
  const AESTHETIC_PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const MAX_ACTIVE_PROOF_SESSIONS = 1000;
  const aestheticProofSessions = new Map<string, AestheticProofSessionRecord>();

  const pruneAestheticProofSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of aestheticProofSessions.entries()) {
      if (nowMs > rec.expiresAt) {
        aestheticProofSessions.delete(tok);
      }
    }
    if (aestheticProofSessions.size > MAX_ACTIVE_PROOF_SESSIONS) {
      const sorted = Array.from(aestheticProofSessions.values()).sort(
        (a, b) => a.createdAt - b.createdAt
      );
      const excess = aestheticProofSessions.size - MAX_ACTIVE_PROOF_SESSIONS;
      for (let i = 0; i < excess; i++) {
        aestheticProofSessions.delete(sorted[i].token);
      }
    }
  };

  app.post('/api/repairs/:id/aesthetic-proof-session', requireAuth, async (req, res) => {
    pruneAestheticProofSessions();
    const repair = db.getData().repairs.find((r) => r.id === req.params.id);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata' });
      return;
    }
    const nowMs = Date.now();
    // Reuse an existing active token for the same repair if it still has >24h validity
    for (const rec of aestheticProofSessions.values()) {
      if (rec.repairId === repair.id && rec.expiresAt - nowMs > 24 * 60 * 60 * 1000) {
        const qrUrls = await resolveRemoteQrSessionUrls(req, 'proofToken', rec.token);
        res.status(200).json({
          token: rec.token,
          repairId: rec.repairId,
          ticketNumber: repair.ticketNumber,
          expiresAt: rec.expiresAt,
          ...qrUrls,
        });
        return;
      }
    }
    const token = crypto.randomBytes(24).toString('base64url');
    const record: AestheticProofSessionRecord = {
      token,
      repairId: repair.id,
      createdAt: nowMs,
      expiresAt: nowMs + AESTHETIC_PROOF_TTL_MS,
    };
    aestheticProofSessions.set(token, record);
    const qrUrls = await resolveRemoteQrSessionUrls(req, 'proofToken', record.token);
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
      ...qrUrls,
    });
  });

  app.get('/api/public/aesthetic-proof/:token', (req, res) => {
    if (!checkPublicPhotoRateLimit(req, res)) return;
    pruneAestheticProofSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'Link prova stato dispositivo non valido o scaduto.' });
      return;
    }
    const session = aestheticProofSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'Link prova stato dispositivo non valido o scaduto.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      aestheticProofSessions.delete(token);
      res.status(410).json({ error: 'Questo link di verifica fotografica è scaduto.' });
      return;
    }
    const data = db.getData();
    const repair = data.repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      aestheticProofSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }
    const deviceLabel =
      [repair.brand, repair.model].filter(Boolean).join(' ').trim() ||
      repair.deviceType ||
      'Dispositivo';
    res.json({
      shopName: data.settings.shopName,
      shopLogo: data.settings.shopLogo || '',
      shopPhone: data.settings.shopPhone || '',
      ticketNumber: repair.ticketNumber,
      createdAt: repair.createdAt,
      customerDisplay: formatMinimalCustomerDisplay(
        repair.customerFirstName,
        repair.customerLastName
      ),
      deviceLabel,
      imeiOrSerial: repair.imeiOrSerial || '',
      aestheticNotes: repair.aestheticNotes || '',
      photos: (repair.aestheticPhotos ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        dataUrl: p.dataUrl,
        addedAt: p.addedAt,
        capturedAt: p.capturedAt,
        timestamped: p.timestamped,
      })),
      expiresAt: session.expiresAt,
    });
  });

  // Mobile QR unlock pattern capture sessions (short-lived, single-use, repair-scoped tokens)
  interface PatternSessionRecord {
    token: string;
    repairId: string;
    createdAt: number;
    expiresAt: number;
    completed: boolean;
    capturedAt?: string;
    pattern?: number[];
  }

  const PATTERN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
  const PATTERN_SESSION_COMPLETED_KEEP_MS = 5 * 60 * 1000;
  const MAX_ACTIVE_PATTERN_SESSIONS = 500;
  const patternSessions = new Map<string, PatternSessionRecord>();
  const publicPatternRateMap = new Map<string, { count: number; resetAt: number }>();

  const prunePatternSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of patternSessions.entries()) {
      const expireCutoff = rec.completed
        ? Math.min(
            rec.expiresAt,
            (rec.capturedAt ? Date.parse(rec.capturedAt) : rec.createdAt) +
              PATTERN_SESSION_COMPLETED_KEEP_MS
          )
        : rec.expiresAt;
      if (nowMs > expireCutoff) {
        patternSessions.delete(tok);
      }
    }
    if (patternSessions.size > MAX_ACTIVE_PATTERN_SESSIONS) {
      const sorted = Array.from(patternSessions.values()).sort((a, b) => a.createdAt - b.createdAt);
      const excess = patternSessions.size - MAX_ACTIVE_PATTERN_SESSIONS;
      for (let i = 0; i < excess; i++) {
        patternSessions.delete(sorted[i].token);
      }
    }
  };

  const checkPublicPatternRateLimit = (req: express.Request, res: express.Response): boolean => {
    const ip = resolvePublicClientIp(req);
    const nowMs = Date.now();
    const bucket = publicPatternRateMap.get(ip);
    if (!bucket || nowMs > bucket.resetAt) {
      publicPatternRateMap.set(ip, { count: 1, resetAt: nowMs + 60_000 });
      if (publicPatternRateMap.size > 1000) {
        for (const [key, entry] of publicPatternRateMap.entries()) {
          if (nowMs > entry.resetAt) publicPatternRateMap.delete(key);
        }
      }
      return true;
    }
    bucket.count += 1;
    if (bucket.count > 90) {
      res.status(429).json({ error: 'Troppe richieste. Riprova tra qualche secondo.' });
      return false;
    }
    return true;
  };

  app.post('/api/repairs/:id/pattern-session', requireAuth, async (req, res) => {
    prunePatternSessions();
    const repair = db.getData().repairs.find((r) => r.id === req.params.id);
    if (!repair) {
      res.status(404).json({ error: 'Scheda riparazione non trovata' });
      return;
    }
    for (const [tok, rec] of patternSessions.entries()) {
      if (rec.repairId === repair.id && !rec.completed) {
        patternSessions.delete(tok);
      }
    }
    const nowMs = Date.now();
    const token = crypto.randomBytes(24).toString('base64url');
    const record: PatternSessionRecord = {
      token,
      repairId: repair.id,
      createdAt: nowMs,
      expiresAt: nowMs + PATTERN_SESSION_TTL_MS,
      completed: false,
    };
    patternSessions.set(token, record);

    const qrUrls = await resolveRemoteQrSessionUrls(req, 'patternToken', record.token);
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
      ...qrUrls,
    });
  });

  app.get('/api/repairs/:id/pattern-session/:token', requireAuth, (req, res) => {
    prunePatternSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.json({ status: 'expired' });
      return;
    }
    const session = patternSessions.get(token);
    if (!session || session.repairId !== req.params.id) {
      res.json({ status: 'expired' });
      return;
    }
    if (session.completed) {
      res.json({
        status: 'completed',
        capturedAt: session.capturedAt,
        pattern: session.pattern ?? [],
      });
      return;
    }
    if (Date.now() > session.expiresAt) {
      patternSessions.delete(token);
      res.json({ status: 'expired', expiresAt: session.expiresAt });
      return;
    }
    res.json({ status: 'pending', expiresAt: session.expiresAt });
  });

  app.get('/api/public/pattern-session/:token', (req, res) => {
    if (!checkPublicPatternRateLimit(req, res)) return;
    prunePatternSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    const session = patternSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto. Generane uno nuovo dal gestionale.' });
      return;
    }
    if (!session.completed && Date.now() > session.expiresAt) {
      patternSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }
    const data = db.getData();
    const repair = data.repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      patternSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }
    const deviceLabel = [repair.brand, repair.model].filter(Boolean).join(' ').trim() || repair.deviceType || 'Dispositivo';
    res.json({
      ticketNumber: repair.ticketNumber,
      shopName: data.settings.shopName,
      deviceLabel,
      customerDisplay: formatMinimalCustomerDisplay(repair.customerFirstName, repair.customerLastName),
      expiresAt: session.expiresAt,
      completed: session.completed,
      capturedAt: session.capturedAt,
    });
  });

  app.post('/api/public/pattern-session/:token', async (req, res) => {
    if (!checkPublicPatternRateLimit(req, res)) return;
    prunePatternSessions();
    const token = req.params.token;
    if (!SIGNATURE_TOKEN_REGEX.test(token)) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    const session = patternSessions.get(token);
    if (!session) {
      res.status(404).json({ error: 'QR code non valido o scaduto.' });
      return;
    }
    if (session.completed) {
      res.status(409).json({ error: 'Il segno di sblocco per questo QR code è già stato inviato.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      patternSessions.delete(token);
      res.status(410).json({ error: 'Il QR code è scaduto. Genera un nuovo QR code dal gestionale.' });
      return;
    }

    const sanitizedPattern = sanitizeUnlockPattern(req.body?.pattern);
    if (sanitizedPattern.length < 2) {
      res.status(400).json({ error: 'Traccia almeno 2 punti sulla griglia per inviare il segno di sblocco.' });
      return;
    }

    const repair = db.getData().repairs.find((r) => r.id === session.repairId);
    if (!repair) {
      patternSessions.delete(token);
      res.status(404).json({ error: 'Scheda riparazione non più disponibile.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const updatedRepair: RepairTicket = {
      ...repair,
      unlockPattern: sanitizedPattern,
      updatedAt: nowIso,
    };
    const saved = await db.upsertRepair(updatedRepair);
    session.completed = true;
    session.capturedAt = nowIso;
    session.pattern = sanitizedPattern;
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
    res.json({
      ok: true,
      capturedAt: nowIso,
      ticketNumber: saved.ticketNumber,
    });
  });

  // Customers
  app.get('/api/customers', requireAuth, (_req, res) => {
    res.json(db.getData().customers);
  });

  app.post('/api/customers', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as Partial<Customer>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Nome cliente obbligatorio' });
      return;
    }
    const cleanFirstName = asString(body.firstName, '').trim();
    if (!cleanFirstName) {
      res.status(400).json({ error: 'Nome cliente obbligatorio' });
      return;
    }
    const normalizedEmail = normalizeEmailAddress(asString(body.email, ''));
    if (!isValidEmailFormat(normalizedEmail)) {
      res.status(400).json({ error: 'Formato e-mail non valido: usa la forma nome@dominio.it' });
      return;
    }
    const now = new Date().toISOString();
    const existing =
      typeof body.id === 'string' && body.id
        ? db.getData().customers.find((c) => c.id === body.id)
        : undefined;
    const sanitizedCustomFields =
      body.customFields !== undefined
        ? sanitizeCustomerCustomFields(body.customFields)
        : sanitizeCustomerCustomFields(existing?.customFields);
    const customer: Customer = {
      id:
        existing?.id ||
        (typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      firstName: cleanFirstName,
      lastName: asString(body.lastName, '').trim(),
      phone: asString(body.phone, '').trim(),
      phone2: asString(body.phone2, existing?.phone2 ?? '').trim(),
      email: normalizedEmail,
      notes: asString(body.notes, existing?.notes ?? ''),
      ...(Object.keys(sanitizedCustomFields).length > 0
        ? { customFields: sanitizedCustomFields }
        : {}),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const saved = await db.upsertCustomer(customer);
    realtimeHub.broadcast({ type: 'customer:upserted', customer: saved, actorId });

    res.json(saved);
  });

  app.post('/api/auth/verify-admin-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const rateKey = `${req.operator?.operatorId || 'anon'}:${req.ip || 'unknown'}`;
    if (isAdminPasswordRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }
    const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
    if (!adminPassword) {
      res.status(400).json({ error: 'Inserisci la password amministratore' });
      return;
    }
    if (!verifyAdminPassword(adminPassword)) {
      recordAdminPasswordFailure(rateKey);
      res.status(403).json({ error: 'Password amministratore non valida' });
      return;
    }
    clearAdminPasswordFailures(rateKey);
    res.json({ ok: true });
  });

  app.post('/api/customers/clear-all', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const rateKey = `${req.operator?.operatorId || 'anon'}:${req.ip || 'unknown'}`;
    if (isAdminPasswordRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }
    const { adminPassword, confirmStep1, confirmStep2 } = req.body ?? {};
    if (confirmStep1 !== true || confirmStep2 !== true) {
      res.status(400).json({
        error: 'Sono richieste entrambe le conferme prima di eliminare l’intera rubrica clienti.',
      });
      return;
    }
    if (typeof adminPassword !== 'string' || adminPassword.length === 0) {
      res.status(400).json({ error: 'Password amministratore obbligatoria' });
      return;
    }
    if (!verifyAdminPassword(adminPassword)) {
      recordAdminPasswordFailure(rateKey);
      res.status(403).json({ error: 'Password amministratore non valida' });
      return;
    }
    clearAdminPasswordFailures(rateKey);
    const deletedCount = await db.clearAllCustomers();
    realtimeHub.broadcast({ type: 'customers:cleared', actorId });
    res.json({ ok: true, deletedCount });
  });

  app.delete('/api/customers/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteCustomer(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Cliente non trovato' });
      return;
    }
    realtimeHub.broadcast({ type: 'customer:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  // Spares / Preventivi & Ordini ricambi e accessori
  app.post('/api/spares', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as Partial<SparePart>;
    const existing =
      typeof body?.id === 'string' && body.id
        ? db.getData().spares.find((s) => s.id === body.id)
        : undefined;

    const rawCategory = asString(body?.category, existing?.category ?? '').trim();
    const resolvedItemType: SparePart['itemType'] =
      body?.itemType === 'accessorio' || body?.itemType === 'ricambio'
        ? body.itemType
        : existing?.itemType ?? (isAccessoryOrder({ category: rawCategory }) ? 'accessorio' : 'ricambio');

    const cleanedModel = asString(body?.model, '').trim();
    const cleanedBrand = asString(body?.brand, '').trim();

    if (!body || !cleanedModel) {
      res.status(400).json({
        error:
          resolvedItemType === 'accessorio'
            ? 'Descrizione o modello accessorio obbligatori'
            : 'Marca e modello ricambio obbligatori',
      });
      return;
    }
    if (resolvedItemType === 'ricambio' && !cleanedBrand) {
      res.status(400).json({ error: 'Marca e modello ricambio obbligatori' });
      return;
    }

    const now = new Date().toISOString();
    const fallbackStatus: SparePart['status'] =
      existing?.status && VALID_SPARE_STATUSES.has(existing.status)
        ? existing.status
        : 'da_ordinare';
    const rawNextStatus =
      typeof body.status === 'string' && VALID_SPARE_STATUSES.has(body.status)
        ? (body.status as SparePart['status'])
        : fallbackStatus;
    const nextStatus = sanitizeSpareStatusForItemType(
      rawNextStatus,
      resolvedItemType,
      rawCategory
    );

    const depositAmount =
      typeof body.depositAmount === 'number' &&
      Number.isFinite(body.depositAmount) &&
      body.depositAmount >= 0
        ? Math.round(body.depositAmount * 100) / 100
        : existing?.depositAmount ?? 0;

    let orderedAt = existing?.orderedAt;
    let arrivedAt = existing?.arrivedAt;
    let deliveredAt = existing?.deliveredAt;
    if (nextStatus === 'da_ordinare') {
      orderedAt = undefined;
      arrivedAt = undefined;
      deliveredAt = undefined;
    } else if (nextStatus === 'ordinato') {
      orderedAt = orderedAt || now;
      arrivedAt = undefined;
      deliveredAt = undefined;
    } else if (nextStatus === 'disponibile') {
      orderedAt = orderedAt || now;
      arrivedAt = arrivedAt || now;
      deliveredAt = undefined;
    } else if (nextStatus === 'non_disponibile') {
      arrivedAt = undefined;
      deliveredAt = undefined;
    } else if (nextStatus === 'consegnato') {
      orderedAt = orderedAt || now;
      arrivedAt = arrivedAt || now;
      deliveredAt =
        existing?.status === 'consegnato' && existing.deliveredAt ? existing.deliveredAt : now;
    }

    const requestDate =
      body.requestDate !== undefined
        ? sanitizeIsoDateInput(body.requestDate) || undefined
        : existing?.requestDate ??
          (resolvedItemType === 'accessorio' ? getItalianDateInputValue(now) : undefined);
    const deliveryDate =
      body.deliveryDate !== undefined
        ? sanitizeIsoDateInput(body.deliveryDate) || undefined
        : existing?.deliveryDate;

    const purchasePrice =
      body.purchasePrice !== undefined
        ? typeof body.purchasePrice === 'number' &&
          Number.isFinite(body.purchasePrice) &&
          body.purchasePrice >= 0
          ? Math.round(body.purchasePrice * 100) / 100
          : 0
        : existing?.purchasePrice;
    const purchasePriceVatMode: SparePart['purchasePriceVatMode'] =
      body.purchasePriceVatMode !== undefined
        ? body.purchasePriceVatMode === 'excl' || body.purchasePriceVatMode === 'incl'
          ? body.purchasePriceVatMode
          : undefined
        : existing?.purchasePriceVatMode;
    const purchasePriceExclVat =
      body.purchasePriceExclVat !== undefined
        ? typeof body.purchasePriceExclVat === 'number' &&
          Number.isFinite(body.purchasePriceExclVat) &&
          body.purchasePriceExclVat > 0
          ? Math.round(body.purchasePriceExclVat * 100) / 100
          : undefined
        : existing?.purchasePriceExclVat;
    const laborCost =
      body.laborCost !== undefined
        ? typeof body.laborCost === 'number' &&
          Number.isFinite(body.laborCost) &&
          body.laborCost >= 0
          ? Math.round(body.laborCost * 100) / 100
          : 0
        : existing?.laborCost;

    const trimmedCustomerFirstName = asString(
      body.customerFirstName,
      existing?.customerFirstName ?? ''
    )
      .trim()
      .slice(0, 80);
    const trimmedCustomerLastName = asString(
      body.customerLastName,
      existing?.customerLastName ?? ''
    )
      .trim()
      .slice(0, 80);
    const trimmedCustomerName = composeCounterOrderCustomerName(
      trimmedCustomerFirstName,
      trimmedCustomerLastName,
      asString(body.customerName, existing?.customerName ?? '').trim()
    ).slice(0, 120);
    const trimmedCustomerPhone = asString(body.customerPhone, existing?.customerPhone ?? '')
      .trim()
      .slice(0, 40);
    const requestedCustomerId =
      typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim().slice(0, 80)
        : existing?.customerId;

    let resolvedCustomerId = requestedCustomerId;
    if (resolvedItemType === 'accessorio' && (trimmedCustomerName || requestedCustomerId)) {
      const matchedCustomer = findCustomerForAppointment(db.getData().customers, {
        customerId: requestedCustomerId,
        customerName: trimmedCustomerName,
        customerFirstName: trimmedCustomerFirstName || undefined,
        customerLastName: trimmedCustomerLastName || undefined,
        phone: trimmedCustomerPhone,
      });
      if (matchedCustomer) {
        resolvedCustomerId = matchedCustomer.id;
        if (trimmedCustomerPhone && !matchedCustomer.phone.trim()) {
          const updatedCustomer: Customer = {
            ...matchedCustomer,
            phone: trimmedCustomerPhone,
            updatedAt: now,
          };
          const savedCustomer = await db.upsertCustomer(updatedCustomer);
          realtimeHub.broadcast({ type: 'customer:upserted', customer: savedCustomer });
        }
      } else if (trimmedCustomerName) {
        const split =
          trimmedCustomerFirstName || trimmedCustomerLastName
            ? {
                firstName: trimmedCustomerFirstName || trimmedCustomerLastName,
                lastName: trimmedCustomerFirstName ? trimmedCustomerLastName : '',
              }
            : splitCustomerFullName(trimmedCustomerName);
        if (split.firstName) {
          const newCustomer: Customer = {
            id: `cust_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            firstName: split.firstName,
            lastName: split.lastName,
            phone: trimmedCustomerPhone,
            phone2: '',
            email: '',
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
          const savedCustomer = await db.upsertCustomer(newCustomer);
          resolvedCustomerId = savedCustomer.id;
          realtimeHub.broadcast({ type: 'customer:upserted', customer: savedCustomer });
        }
      } else {
        resolvedCustomerId = undefined;
      }
    }

    const spare: SparePart = {
      id:
        existing?.id ||
        (typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `sp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`),
      itemType: resolvedItemType,
      category:
        rawCategory.slice(0, 80) ||
        (resolvedItemType === 'accessorio' ? 'Accessorio al banco' : 'SCHERMO'),
      brand: cleanedBrand.slice(0, 80) || 'Universale',
      model: cleanedModel.slice(0, 120),
      quality:
        asString(body.quality, existing?.quality ?? 'ORIGINALE').trim().slice(0, 80) ||
        'ORIGINALE',
      purchasePrice,
      purchasePriceVatMode,
      purchasePriceExclVat,
      laborCost,
      price:
        body.price !== undefined
          ? typeof body.price === 'number' && Number.isFinite(body.price) && body.price >= 0
            ? Math.round(body.price * 100) / 100
            : 0
          : existing?.price ?? 0,
      quantity:
        body.quantity !== undefined
          ? typeof body.quantity === 'number' && Number.isFinite(body.quantity) && body.quantity > 0
            ? Math.floor(body.quantity)
            : 1
          : existing?.quantity ?? 1,
      status: nextStatus,
      supplier: asString(body.supplier, existing?.supplier ?? '').trim(),
      linkedTicketNumber: asString(body.linkedTicketNumber, existing?.linkedTicketNumber ?? '').trim(),
      customerId: resolvedCustomerId,
      customerName: trimmedCustomerName,
      customerFirstName: trimmedCustomerFirstName || undefined,
      customerLastName: trimmedCustomerLastName || undefined,
      customerPhone: trimmedCustomerPhone,
      requestDate,
      deliveryDate,
      depositAmount: depositAmount > 0 ? depositAmount : undefined,
      orderedAt,
      arrivedAt,
      deliveredAt,
      notes: asString(body.notes, existing?.notes ?? '').trim().slice(0, 500),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const saved = await db.upsertSpare(spare);
    realtimeHub.broadcast({ type: 'spare:upserted', spare: saved, actorId });
    res.json(saved);
  });

  app.delete('/api/spares/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteSpare(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Ricambio non trovato' });
      return;
    }
    realtimeHub.broadcast({ type: 'spare:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  // Appointments
  app.post('/api/appointments', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as
      | (Partial<Appointment> & {
          googleEventId?: string | null;
          googleSyncedAt?: string | null;
        })
      | null
      | undefined;
    if (!body || typeof body !== 'object') {
      res
        .status(400)
        .json({ error: 'Cognome o nome cliente e data appuntamento valida (AAAA-MM-GG) obbligatori' });
      return;
    }
    const trimmedFirstName = asString(body.customerFirstName, '').trim().slice(0, 80);
    const trimmedLastName = asString(body.customerLastName, '').trim().slice(0, 80);
    const rawCustomerName = asString(body.customerName, '').trim();
    const composedName = composeCounterOrderCustomerName(
      trimmedFirstName,
      trimmedLastName,
      rawCustomerName
    ).slice(0, 120);
    const validatedDate = sanitizeIsoDateInput(asString(body.date, ''));

    if (!composedName || !validatedDate) {
      res
        .status(400)
        .json({ error: 'Cognome o nome cliente e data appuntamento valida (AAAA-MM-GG) obbligatori' });
      return;
    }
    const now = new Date().toISOString();
    const existing =
      typeof body.id === 'string' && body.id
        ? db.getData().appointments.find((a) => a.id === body.id)
        : undefined;
    // New appointments always start automatically in "confermato" status
    const nextStatus: Appointment['status'] = !existing
      ? 'confermato'
      : typeof body.status === 'string' && VALID_APPOINTMENT_STATUSES.has(body.status)
        ? (body.status as Appointment['status'])
        : existing.status;
    // Track completion timestamp exclusively on the server for 48-hour auto-deletion
    const nextCompletedAt =
      nextStatus === 'completato'
        ? existing?.status === 'completato' && existing.completedAt
          ? existing.completedAt
          : now
        : undefined;
    const nextGoogleEventId =
      body.googleEventId === '' || body.googleEventId === null
        ? undefined
        : typeof body.googleEventId === 'string'
          ? body.googleEventId
          : existing?.googleEventId;
    const nextGoogleSyncedAt =
      body.googleSyncedAt === '' || body.googleSyncedAt === null
        ? undefined
        : typeof body.googleSyncedAt === 'string'
          ? body.googleSyncedAt
          : existing?.googleSyncedAt;

    const trimmedName = composedName;
    const trimmedPhone = asString(body.phone, '').trim();
    const requestedCustomerId =
      typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : existing?.customerId;

    // Synchronize appointment customer with the customer directory (rubrica)
    const matchedCustomer = findCustomerForAppointment(db.getData().customers, {
      customerId: requestedCustomerId,
      customerName: trimmedName,
      customerFirstName: trimmedFirstName || undefined,
      customerLastName: trimmedLastName || undefined,
      phone: trimmedPhone,
    });
    let resolvedCustomerId = matchedCustomer?.id;
    let resolvedFirstName = trimmedFirstName;
    let resolvedLastName = trimmedLastName;
    if (matchedCustomer) {
      if (!resolvedFirstName && !resolvedLastName) {
        resolvedFirstName = (matchedCustomer.firstName || '').trim();
        resolvedLastName = (matchedCustomer.lastName || '').trim();
      }
      if (trimmedPhone && !matchedCustomer.phone.trim()) {
        const updatedCustomer: Customer = {
          ...matchedCustomer,
          phone: trimmedPhone,
          updatedAt: now,
        };
        const savedCustomer = await db.upsertCustomer(updatedCustomer);
        realtimeHub.broadcast({ type: 'customer:upserted', customer: savedCustomer });
      }
    } else if (trimmedName) {
      const split =
        trimmedFirstName || trimmedLastName
          ? {
              firstName: trimmedFirstName || trimmedLastName,
              lastName: trimmedFirstName ? trimmedLastName : '',
            }
          : splitCustomerFullName(trimmedName);
      if (split.firstName) {
        const newCustomer: Customer = {
          id: `cust_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
          firstName: split.firstName,
          lastName: split.lastName,
          phone: trimmedPhone,
          phone2: '',
          email: '',
          notes: '',
          createdAt: now,
          updatedAt: now,
        };
        const savedCustomer = await db.upsertCustomer(newCustomer);
        resolvedCustomerId = savedCustomer.id;
        realtimeHub.broadcast({ type: 'customer:upserted', customer: savedCustomer });
      }
    }

    const nextLinkedRepairId =
      typeof body.linkedRepairId === 'string' && body.linkedRepairId.trim()
        ? body.linkedRepairId.trim()
        : existing?.linkedRepairId;

    const appointment: Appointment = {
      id:
        existing?.id ||
        (typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `apt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`),
      customerId: resolvedCustomerId,
      customerName: trimmedName,
      customerFirstName: resolvedFirstName || undefined,
      customerLastName: resolvedLastName || undefined,
      phone: trimmedPhone,
      deviceModel: asString(body.deviceModel, '').trim(),
      reason: asString(body.reason, '').trim(),
      date: validatedDate,
      timeSlot: asString(body.timeSlot, '10:00 - 10:30').trim() || '10:00 - 10:30',
      status: nextStatus,
      completedAt: nextCompletedAt,
      linkedRepairId: nextLinkedRepairId,
      googleEventId: nextGoogleEventId,
      googleSyncedAt: nextGoogleSyncedAt,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    const saved = await db.upsertAppointment(appointment);
    realtimeHub.broadcast({ type: 'appointment:upserted', appointment: saved, actorId });
    res.json(saved);
  });

  app.delete('/api/appointments/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteAppointment(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Appuntamento non trovato' });
      return;
    }
    realtimeHub.broadcast({ type: 'appointment:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  // Reminders (Promemoria)
  app.post('/api/reminders', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as Partial<Reminder> | null | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Inserisci una data valida per il promemoria.' });
      return;
    }
    const dateValue = sanitizeIsoDateInput(asString(body.date, ''));
    const trimmedCustomerName = asString(body.customerName, '').trim().slice(0, 140);
    const trimmedPhone = asString(body.phone, '').trim().slice(0, 50);
    const trimmedActivity = asString(body.activity, '').trim().slice(0, 1000);

    if (!dateValue) {
      res.status(400).json({ error: 'Inserisci una data valida per il promemoria.' });
      return;
    }
    if (!trimmedCustomerName) {
      res.status(400).json({ error: 'Inserisci il nome del cliente.' });
      return;
    }
    if (!trimmedActivity) {
      res.status(400).json({ error: "Inserisci l'attività da svolgere." });
      return;
    }

    const now = new Date().toISOString();
    const existing =
      typeof body.id === 'string' && body.id.trim()
        ? db.getData().reminders.find((r) => r.id === body.id?.trim())
        : undefined;

    const nextStatus: Reminder['status'] =
      body.status === 'completato' ? 'completato' : 'attivo';
    let nextCompletedAt: string | undefined;
    if (nextStatus === 'completato') {
      if (existing?.status === 'completato' && existing.completedAt) {
        nextCompletedAt = existing.completedAt;
      } else if (typeof body.completedAt === 'string' && body.completedAt.trim()) {
        nextCompletedAt = body.completedAt.trim();
      } else {
        nextCompletedAt = now;
      }
    } else {
      nextCompletedAt = undefined;
    }

    const reminder: Reminder = {
      id:
        existing?.id ||
        (typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `rem_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`),
      date: dateValue,
      customerId:
        typeof body.customerId === 'string' && body.customerId.trim()
          ? body.customerId.trim()
          : existing?.customerId,
      customerName: trimmedCustomerName,
      phone: trimmedPhone,
      activity: trimmedActivity,
      status: nextStatus,
      completedAt: nextCompletedAt,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const saved = await db.upsertReminder(reminder);
    realtimeHub.broadcast({ type: 'reminder:upserted', reminder: saved, actorId });
    res.json(saved);
  });

  app.delete('/api/reminders/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteReminder(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Promemoria non trovato' });
      return;
    }
    realtimeHub.broadcast({ type: 'reminder:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  // Used device purchases (Acquisto usato)
  app.post('/api/used-purchases', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const body = req.body as Partial<UsedPurchase> | null | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Dati acquisto usato incompleti.' });
      return;
    }

    const sellerLastName = sanitizeSafeDatabaseText(asString(body.sellerLastName, ''))
      .trim()
      .slice(0, 120);
    const sellerFirstName = sanitizeSafeDatabaseText(asString(body.sellerFirstName, ''))
      .trim()
      .slice(0, 120);
    const sellerPhone = sanitizeSafeDatabaseText(asString(body.sellerPhone, ''))
      .trim()
      .slice(0, 60);
    const documentType = sanitizeSafeDatabaseText(asString(body.documentType, ''))
      .trim()
      .slice(0, 80);
    const documentNumber = sanitizeSafeDatabaseText(asString(body.documentNumber, ''))
      .trim()
      .slice(0, 80)
      .toUpperCase();
    const documentIssueDate = sanitizeIsoDateInput(asString(body.documentIssueDate, ''));
    const documentExpiryDate = sanitizeIsoDateInput(asString(body.documentExpiryDate, ''));
    const brand = sanitizeSafeDatabaseText(asString(body.brand, '')).trim().slice(0, 80);
    const model = sanitizeSafeDatabaseText(asString(body.model, '')).trim().slice(0, 120);
    const imeiOrSerial = sanitizeImeiOrSerial(
      sanitizeSafeDatabaseText(asString(body.imeiOrSerial, '')).slice(0, 120)
    );
    const purchasePrice = sanitizeEuroAmount(body.purchasePrice);
    const paymentMethod = normalizeUsedPurchasePaymentMethod(body.paymentMethod);
    const purchaseDate =
      sanitizeIsoDateInput(asString(body.purchaseDate, '')) || getItalianDateInputValue();
    const rawTime = sanitizeDeliveryTimeInput(asString(body.purchaseTime, ''));
    const purchaseTime = rawTime || '00:00';

    if (!sellerLastName || !sellerFirstName) {
      res.status(400).json({ error: 'Inserisci sia il cognome sia il nome del venditore.' });
      return;
    }
    if (!sellerPhone) {
      res.status(400).json({ error: 'Inserisci il numero di cellulare del venditore.' });
      return;
    }
    if (!documentType || !documentNumber) {
      res
        .status(400)
        .json({ error: 'Inserisci il tipo e il numero del documento di riconoscimento.' });
      return;
    }
    if (!documentIssueDate || !documentExpiryDate) {
      res.status(400).json({
        error: 'Inserisci sia la data di rilascio sia la data di scadenza del documento.',
      });
      return;
    }
    if (documentExpiryDate < documentIssueDate) {
      res.status(400).json({
        error: 'La data di scadenza del documento non può essere precedente alla data di rilascio.',
      });
      return;
    }
    if (!brand || !model) {
      res.status(400).json({ error: 'Inserisci sia la marca sia il modello del dispositivo.' });
      return;
    }
    if (!imeiOrSerial) {
      res.status(400).json({ error: "Inserisci l'IMEI o il numero seriale del dispositivo." });
      return;
    }
    if (typeof purchasePrice !== 'number' || !Number.isFinite(purchasePrice) || purchasePrice <= 0) {
      res.status(400).json({ error: 'Inserisci un prezzo di acquisto valido maggiore di zero.' });
      return;
    }

    const now = new Date().toISOString();
    const allUsedPurchases = db.getData().usedPurchases;
    const existing =
      typeof body.id === 'string' && body.id.trim()
        ? allUsedPurchases.find((u) => u.id === body.id?.trim())
        : undefined;

    const requestedProgressive = sanitizeUsedPurchaseProgressiveNumber(body.progressiveNumber);
    let progressiveNumber: string;
    if (requestedProgressive) {
      if (
        hasDuplicateUsedPurchaseProgressiveNumber(
          allUsedPurchases,
          requestedProgressive,
          existing?.id
        )
      ) {
        res.status(409).json({
          error: `Il numero progressivo "${requestedProgressive}" è già utilizzato da un altro modulo.`,
        });
        return;
      }
      progressiveNumber = requestedProgressive;
    } else if (existing?.progressiveNumber) {
      progressiveNumber = existing.progressiveNumber;
    } else {
      progressiveNumber = findNextUsedPurchaseProgressiveNumber(allUsedPurchases);
    }

    const purchasePlace = sanitizeSafeDatabaseText(
      asString(body.purchasePlace, existing?.purchasePlace ?? '')
    )
      .trim()
      .slice(0, 120);

    let sellerSignature: string | undefined;
    let sellerSignedAt: string | undefined;
    if (body.sellerSignature === undefined) {
      sellerSignature = existing?.sellerSignature;
      sellerSignedAt = existing?.sellerSignedAt;
    } else if (
      typeof body.sellerSignature === 'string' &&
      isAllowedPngSignatureInput(body.sellerSignature, MAX_SIGNATURE_DATA_URL_LENGTH)
    ) {
      sellerSignature = body.sellerSignature.trim();
      sellerSignedAt =
        typeof body.sellerSignedAt === 'string' && body.sellerSignedAt.trim()
          ? body.sellerSignedAt.trim().slice(0, 40)
          : existing?.sellerSignedAt || now;
    } else {
      sellerSignature = undefined;
      sellerSignedAt = undefined;
    }

    let documentAttachments: UsedPurchaseDocumentAttachment[] | undefined;
    if (body.documentAttachments === undefined) {
      documentAttachments = existing?.documentAttachments;
    } else if (Array.isArray(body.documentAttachments)) {
      const cleanDocs: UsedPurchaseDocumentAttachment[] = [];
      for (const rawDoc of body.documentAttachments.slice(0, MAX_USED_PURCHASE_DOCUMENTS)) {
        if (!rawDoc || typeof rawDoc !== 'object') continue;
        const dataUrl = typeof rawDoc.dataUrl === 'string' ? rawDoc.dataUrl.trim() : '';
        if (!isValidUsedPurchaseDocumentDataUrl(dataUrl)) continue;
        const name = sanitizeSafeFilename(
          typeof rawDoc.name === 'string' && rawDoc.name.trim() ? rawDoc.name.trim() : 'documento',
          'documento'
        ).slice(0, 140);
        const mimeType =
          typeof rawDoc.mimeType === 'string' && rawDoc.mimeType.trim()
            ? rawDoc.mimeType.trim().slice(0, 80)
            : dataUrl.endsWith('.pdf') || dataUrl.startsWith('data:application/pdf')
              ? 'application/pdf'
              : 'image/jpeg';
        const docId =
          typeof rawDoc.id === 'string' && rawDoc.id.trim()
            ? rawDoc.id.trim().slice(0, 80)
            : `udoc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        const addedAt =
          typeof rawDoc.addedAt === 'string' && rawDoc.addedAt.trim()
            ? rawDoc.addedAt.trim().slice(0, 40)
            : now;
        cleanDocs.push({
          id: docId,
          name,
          mimeType,
          dataUrl,
          addedAt,
        });
      }
      documentAttachments = cleanDocs;
    }

    const record: UsedPurchase = {
      id:
        existing?.id ||
        (typeof body.id === 'string' && body.id.trim()
          ? body.id.trim()
          : `used_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`),
      progressiveNumber,
      sellerLastName,
      sellerFirstName,
      sellerPhone,
      documentType,
      documentNumber,
      documentIssueDate,
      documentExpiryDate,
      brand,
      model,
      imeiOrSerial,
      purchasePrice,
      paymentMethod,
      purchaseDate,
      purchaseTime,
      ...(purchasePlace ? { purchasePlace } : {}),
      ...(sellerSignature ? { sellerSignature, sellerSignedAt } : {}),
      ...(documentAttachments && documentAttachments.length > 0 ? { documentAttachments } : {}),
      operatorName: existing?.operatorName || req.operator?.displayName || 'Operatore',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const saved = await db.upsertUsedPurchase(record);
    realtimeHub.broadcast({ type: 'usedPurchase:upserted', usedPurchase: saved, actorId });
    res.json(saved);
  });

  app.delete('/api/used-purchases/:id', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const deleted = await db.deleteUsedPurchase(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Acquisto usato non trovato' });
      return;
    }
    realtimeHub.broadcast({ type: 'usedPurchase:deleted', id: req.params.id, actorId });
    res.json({ ok: true });
  });

  // Settings & NAS management
  app.put('/api/settings', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const next = req.body as ShopSettings;
    if (!next || !Array.isArray(next.statuses) || !Array.isArray(next.columns)) {
      res.status(400).json({ error: 'Configurazione non valida' });
      return;
    }
    const normalizedShopEmail = normalizeEmailAddress(asString(next.shopEmail, ''));
    if (!isValidEmailFormat(normalizedShopEmail)) {
      res.status(400).json({
        error: 'Inserisci un indirizzo e-mail centro assistenza valido (es. nome@dominio.it).',
      });
      return;
    }
    const currentSettings = db.getData().settings;
    const currentBackupCfg = normalizeAutoBackupSettings(currentSettings.autoBackup);
    const requestedBackupCfg = next.autoBackup
      ? normalizeAutoBackupSettings({ ...currentBackupCfg, ...next.autoBackup })
      : currentBackupCfg;
    const storageFoldersChanged =
      requestedBackupCfg.destinationFolder !== currentBackupCfg.destinationFolder ||
      requestedBackupCfg.mediaFolder !== currentBackupCfg.mediaFolder;
    if (storageFoldersChanged && req.operator?.role !== 'admin') {
      res.status(403).json({
        error:
          'Solo un operatore Amministratore può modificare le cartelle di salvataggio backup o media.',
      });
      return;
    }

    const normalizedTypes = normalizeDeviceTypes(next.deviceTypes);
    const normalizedBrands = normalizeDeviceBrands(next.deviceBrands);
    const normalizedFaults = normalizeQuickFaults(next.quickFaults);
    const normalizedRepairParts = normalizeRepairPartPresets(next.repairPartPresets);
    const normalizedSpareCategories = normalizeSpareCategories(next.spareCategories);
    const normalizedSpareQualities = normalizeSpareQualities(next.spareQualities);
    try {
      const saved = await db.updateSettings({
        ...next,
        shopName: asString(next.shopName, currentSettings.shopName).trim() || currentSettings.shopName,
        shopAddress: asString(next.shopAddress, currentSettings.shopAddress).trim(),
        shopPhone: asString(next.shopPhone, currentSettings.shopPhone).trim(),
        shopVatNumber: asString(next.shopVatNumber, currentSettings.shopVatNumber).trim(),
        defaultVatRate:
          typeof next.defaultVatRate === 'number' &&
          Number.isFinite(next.defaultVatRate) &&
          next.defaultVatRate >= 0 &&
          next.defaultVatRate <= 100
            ? next.defaultVatRate
            : currentSettings.defaultVatRate,
        nasFolderLabel: currentSettings.nasFolderLabel,
        shopEmail: normalizedShopEmail,
        shopLogo: sanitizeShopLogoDataUrl(next.shopLogo),
        shopStamp: sanitizeShopLogoDataUrl(
          next.shopStamp !== undefined ? next.shopStamp : currentSettings.shopStamp
        ),
        shopOpeningHours: asString(next.shopOpeningHours, '').trim(),
        deviceTypes: normalizedTypes,
        hiddenDeviceTypes: normalizeHiddenDeviceTypes(next.hiddenDeviceTypes, normalizedTypes),
        deviceBrands: normalizedBrands,
        hiddenDeviceBrands: normalizeHiddenDeviceBrands(next.hiddenDeviceBrands, normalizedBrands),
        quickFaults: normalizedFaults,
        hiddenQuickFaults: normalizeHiddenQuickFaults(next.hiddenQuickFaults, normalizedFaults),
        repairPartPresets: normalizedRepairParts,
        hiddenRepairPartPresets: normalizeHiddenRepairPartPresets(
          next.hiddenRepairPartPresets,
          normalizedRepairParts
        ),
        spareCategories: normalizedSpareCategories,
        hiddenSpareCategories: normalizeHiddenSpareCategories(
          next.hiddenSpareCategories,
          normalizedSpareCategories
        ),
        spareQualities: normalizedSpareQualities,
        hiddenSpareQualities: normalizeHiddenSpareQualities(
          next.hiddenSpareQualities,
          normalizedSpareQualities
        ),
        quoteColumns: normalizeQuoteColumns(
          next.quoteColumns !== undefined ? next.quoteColumns : currentSettings.quoteColumns
        ),
        customerFields: normalizeCustomerFields(
          next.customerFields !== undefined ? next.customerFields : currentSettings.customerFields
        ),
        whatsappTemplates: normalizeWhatsAppTemplates(next.whatsappTemplates),
        receiptConditions: normalizeReceiptConditions(
          next.receiptConditions !== undefined
            ? next.receiptConditions
            : currentSettings.receiptConditions
        ),
        autoBackup: requestedBackupCfg,
        printSettings: normalizePrintSettings(
          next.printSettings !== undefined
            ? next.printSettings
            : currentSettings.printSettings
        ),
        usedValuationLinks: normalizeUsedValuationLinks(
          next.usedValuationLinks !== undefined
            ? next.usedValuationLinks
            : currentSettings.usedValuationLinks
        ),
        technicianSignature:
          next.technicianSignature === undefined
            ? currentSettings.technicianSignature
            : isAllowedPngSignatureInput(next.technicianSignature, MAX_SIGNATURE_DATA_URL_LENGTH)
              ? next.technicianSignature.trim()
              : undefined,
        technicianSignatureSignedAt:
          next.technicianSignature === undefined
            ? currentSettings.technicianSignatureSignedAt
            : isAllowedPngSignatureInput(next.technicianSignature, MAX_SIGNATURE_DATA_URL_LENGTH)
              ? typeof next.technicianSignatureSignedAt === 'string' &&
                next.technicianSignatureSignedAt.trim()
                ? next.technicianSignatureSignedAt.trim()
                : new Date().toISOString()
              : undefined,
        technicianSignatureName:
          next.technicianSignature === undefined
            ? currentSettings.technicianSignatureName
            : isAllowedPngSignatureInput(next.technicianSignature, MAX_SIGNATURE_DATA_URL_LENGTH)
              ? asString(next.technicianSignatureName, 'Tecnico').trim().slice(0, 80) || 'Tecnico'
              : undefined,
      });
      realtimeHub.broadcast({ type: 'settings:updated', settings: saved, actorId });
      res.json(saved);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Impossibile aggiornare le impostazioni di salvataggio dati.',
      });
    }
  });

  // System Printers & Direct Printing (Impostazioni di stampa)
  app.get('/api/printers', requireAuth, async (_req, res) => {
    try {
      const info = await discoverSystemPrinters();
      res.json(info);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Impossibile rilevare le stampanti di sistema.',
      });
    }
  });

  app.post('/api/printers/print-receipt', requireAuth, async (req: AuthenticatedRequest, res) => {
    const body = req.body as
      | {
          repairId?: unknown;
          profileKey?: unknown;
          overrideProfile?: unknown;
        }
      | null
      | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Richiesta di stampa non valida.' });
      return;
    }
    const repairId = typeof body.repairId === 'string' ? body.repairId.trim() : '';
    const profileKey = body.profileKey;
    if (!repairId || !isValidPrintProfileKey(profileKey)) {
      res.status(400).json({ error: 'Scheda o profilo di stampa non valido.' });
      return;
    }

    const data = db.getData();
    const repair = data.repairs.find((r) => r.id === repairId);
    if (!repair) {
      res.status(404).json({ error: 'Scheda di riparazione non trovata.' });
      return;
    }

    try {
      const savedProfile = getPrintProfileForDocument(data.settings, profileKey);
      const effectiveProfile =
        body.overrideProfile && typeof body.overrideProfile === 'object'
          ? normalizePrintProfileConfig(body.overrideProfile, savedProfile)
          : savedProfile;

      const meta = PRINT_PROFILE_META[profileKey];
      const operators = db.getOperatorsSafe();
      const currentOp = operators.find((o) => o.id === req.operator?.operatorId) ?? null;
      const resolvedTech = resolveTechnicianSignatureForReceipt(
        repair,
        operators,
        currentOp,
        data.settings
      );
      const pdfBytes = generateReceiptPdf({
        mode: meta.mode,
        repair,
        settings: data.settings,
        statuses: data.settings.statuses,
        profile: effectiveProfile,
        technicianName: resolvedTech?.technicianName || repair.assignedOperator || req.operator?.displayName,
      });
      const jobTitle = `${meta.title} ${repair.ticketNumber}`;

      // Create a short-lived local print token so the Electron Desktop app can render
      // and print the exact receipt silently without needing any external PDF viewer.
      let tempElectronToken: string | null = null;
      let electronUrl: string | undefined;
      if (process.env.ELECTRON_PRINT_BRIDGE === '1') {
        prunePrintSessions();
        tempElectronToken = crypto.randomBytes(24).toString('base64url');
        const nowMs = Date.now();
        printSessions.set(tempElectronToken, {
          token: tempElectronToken,
          repairId: repair.id,
          mode: meta.mode,
          operatorId: req.operator?.operatorId,
          createdAt: nowMs,
          expiresAt: nowMs + 2 * 60 * 1000,
        });
        const params = new URLSearchParams({
          printToken: tempElectronToken,
          paperFormat: effectiveProfile.paperFormat,
          autoFit: effectiveProfile.autoFitSinglePage ? '1' : '0',
          includeConditions: effectiveProfile.includeConditions ? '1' : '0',
          silentElectron: '1',
        });
        electronUrl = `http://127.0.0.1:${PORT}/?${params.toString()}`;
      }

      try {
        const result = await sendPdfToSystemPrinter(
          pdfBytes,
          effectiveProfile,
          jobTitle,
          electronUrl ? { url: electronUrl } : undefined
        );
        res.json(result);
      } finally {
        if (tempElectronToken) {
          printSessions.delete(tempElectronToken);
        }
      }
    } catch {
      res.status(500).json({ error: 'Errore durante la preparazione della stampa diretta.' });
    }
  });

  app.post('/api/printers/test', requireAuth, async (req: AuthenticatedRequest, res) => {
    const body = req.body as
      | {
          profileKey?: unknown;
          profile?: unknown;
        }
      | null
      | undefined;
    if (!body || typeof body !== 'object' || !isValidPrintProfileKey(body.profileKey)) {
      res.status(400).json({ error: 'Profilo di stampa non valido per il test.' });
      return;
    }
    try {
      const data = db.getData();
      const savedProfile = getPrintProfileForDocument(data.settings, body.profileKey);
      const effectiveProfile =
        body.profile && typeof body.profile === 'object'
          ? normalizePrintProfileConfig(body.profile, savedProfile)
          : savedProfile;
      const meta = PRINT_PROFILE_META[body.profileKey];
      const testPayload = {
        profileKey: body.profileKey,
        profileLabel: meta.title,
        groupLabel: meta.groupLabel,
        profile: effectiveProfile,
        shop: {
          shopName: data.settings.shopName,
          shopAddress: data.settings.shopAddress,
          shopPhone: data.settings.shopPhone,
        },
      };
      const pdfBytes = generatePrinterTestPagePdf(testPayload);
      const testHtml =
        process.env.ELECTRON_PRINT_BRIDGE === '1'
          ? buildPrinterTestPageHtml(testPayload)
          : undefined;
      const result = await sendPdfToSystemPrinter(
        pdfBytes,
        effectiveProfile,
        `Prova Stampa - ${meta.groupLabel} ${meta.title}`,
        testHtml ? { html: testHtml } : undefined
      );
      res.json(result);
    } catch {
      res.status(500).json({ error: 'Errore durante la generazione della stampa di prova.' });
    }
  });

  app.get('/api/backups/info', requireAuth, (_req, res) => {
    res.json(db.getBackupInfo());
  });

  app.post('/api/backups/run', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const rawDestinationFolder =
      typeof req.body?.destinationFolder === 'string' ? req.body.destinationFolder : undefined;
    const currentBackupCfg = normalizeAutoBackupSettings(db.getData().settings.autoBackup);
    const requestedFolder =
      rawDestinationFolder !== undefined
        ? sanitizeBackupFolderPath(rawDestinationFolder)
        : currentBackupCfg.destinationFolder;
    if (
      requestedFolder !== currentBackupCfg.destinationFolder &&
      req.operator?.role !== 'admin'
    ) {
      res.status(403).json({
        error:
          'Solo un operatore Amministratore può cambiare la cartella di destinazione del backup.',
      });
      return;
    }
    try {
      const backup = await db.createBackupSnapshot({
        destinationFolder: requestedFolder,
        trigger: 'manual',
      });
      const settings = db.getData().settings;
      realtimeHub.broadcast({ type: 'settings:updated', settings, actorId });
      res.json({
        backup,
        backupInfo: db.getBackupInfo(),
        settings,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore durante il salvataggio dei dati',
      });
    }
  });

  app.post('/api/backups/pick-folder', requireAuth, requireAdmin, async (req, res) => {
    const remoteAddress = req.socket.remoteAddress || req.ip;
    if (!canLaunchNativeFolderPicker(remoteAddress)) {
      res.json({ supported: false, cancelled: false });
      return;
    }
    const result = await openNativeOsFolderPicker();
    res.json(result);
  });

  app.get('/api/backups/browse-folders', requireAuth, requireAdmin, (req, res) => {
    const requestedDir = typeof req.query.dir === 'string' ? req.query.dir : undefined;
    const remoteAddress = req.socket.remoteAddress || req.ip;
    const nativeAvailable = canLaunchNativeFolderPicker(remoteAddress);
    const result = listServerFolders(requestedDir, db.getActiveDir(), nativeAvailable);
    res.json(result);
  });

  app.post('/api/backups/create-folder', requireAuth, requireAdmin, (req, res) => {
    const parentDir = typeof req.body?.parentDir === 'string' ? req.body.parentDir : '';
    const name = typeof req.body?.name === 'string' ? req.body.name : '';
    try {
      const createdPath = createSubfolderInDir(parentDir, name);
      res.status(201).json({ path: createdPath });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossibile creare la cartella',
      });
    }
  });

  const rawSqliteBodyParser = express.raw({
    type: ['application/octet-stream', 'application/x-sqlite3', 'application/vnd.sqlite3'],
    limit: '80mb',
  });

  app.post('/api/backups/inspect', requireAuth, requireAdmin, rawSqliteBodyParser, async (req, res) => {
    try {
      const buffer = Buffer.isBuffer(req.body) ? req.body : null;
      if (!buffer || buffer.length === 0) {
        res.status(400).json({ error: 'Nessun file database SQLite ricevuto.' });
        return;
      }
      const rawNameHeader = req.headers['x-backup-filename'];
      let decodedHeaderName = 'backup.db';
      if (typeof rawNameHeader === 'string' && rawNameHeader.trim()) {
        const trimmed = rawNameHeader.trim();
        try {
          decodedHeaderName = decodeURIComponent(trimmed);
        } catch {
          decodedHeaderName = trimmed;
        }
      }
      const filename = sanitizeSafeFilename(decodedHeaderName, 'backup.db');
      const result = await db.inspectSqliteBackupBuffer(buffer, filename);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'Il file selezionato non è un database SQLite valido.',
      });
    }
  });

  app.post('/api/backups/restore', requireAuth, requireAdmin, rawSqliteBodyParser, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    try {
      let result;
      if (Buffer.isBuffer(req.body)) {
        if (req.body.length === 0) {
          res.status(400).json({ error: 'File di backup SQLite vuoto.' });
          return;
        }
        result = await db.restoreDatabaseFromSqliteBuffer(req.body);
      } else if (req.body?.source === 'existing') {
        const filename = typeof req.body?.filename === 'string' ? req.body.filename : '';
        const folder = typeof req.body?.folder === 'string' ? req.body.folder : undefined;
        const filePath = db.resolveDownloadableBackupPath(filename, folder);
        if (!filePath) {
          res.status(404).json({ error: 'File di backup SQLite selezionato non trovato.' });
          return;
        }
        result = await db.restoreDatabaseFromSqliteFile(filePath);
      } else {
        res.status(400).json({ error: 'Origine ripristino SQLite non valida.' });
        return;
      }

      realtimeHub.broadcast({ type: 'database:restored', actorId });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Errore durante il ripristino del backup SQLite',
      });
    }
  });

  app.get('/api/backups/download/:filename', requireAuth, requireAdmin, (req, res) => {
    const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
    const filePath = db.resolveDownloadableBackupPath(req.params.filename, folder);
    if (!filePath) {
      res.status(404).json({ error: 'File di backup SQLite non trovato' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type('application/x-sqlite3');
    res.download(filePath, path.basename(filePath));
  });

  app.post('/api/nas/backup', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const backup = await db.createBackupSnapshot({ trigger: 'manual' });
    const settings = db.getData().settings;
    realtimeHub.broadcast({ type: 'settings:updated', settings, actorId });
    res.json({ backup, nasInfo: db.getNasInfo(), backupInfo: db.getBackupInfo() });
  });

  app.post('/api/nas/folder', requireAuth, requireAdmin, async (req, res) => {
    const { folderLabel } = req.body ?? {};
    if (typeof folderLabel !== 'string') {
      res.status(400).json({ error: 'Nome cartella non valido' });
      return;
    }
    try {
      await db.switchNasSubfolder(folderLabel);
      const settings = db.getData().settings;
      realtimeHub.broadcast({ type: 'settings:updated', settings });
      res.json({ nasInfo: db.getNasInfo(), backupInfo: db.getBackupInfo(), settings });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Errore cartella' });
    }
  });

  // Operators management (Admin only)
  app.post('/api/operators', requireAuth, requireAdmin, async (req, res) => {
    const { username, displayName, role, password, signatureDataUrl, signatureSignedAt } = req.body ?? {};
    if (
      typeof username !== 'string' ||
      username.trim().length < 2 ||
      typeof displayName !== 'string' ||
      displayName.trim().length < 2 ||
      typeof password !== 'string' ||
      password.length < 6
    ) {
      res
        .status(400)
        .json({ error: 'Dati operatore non validi (username/nome min 2 caratteri, password min 6)' });
      return;
    }
    const validRole: OperatorRole =
      role === 'admin' || role === 'tecnico' || role === 'accettazione' ? role : 'tecnico';
    let cleanSignature: string | undefined;
    if (validRole === 'tecnico' && typeof signatureDataUrl === 'string' && signatureDataUrl.trim()) {
      if (!isAllowedPngSignatureInput(signatureDataUrl, MAX_SIGNATURE_DATA_URL_LENGTH)) {
        res.status(400).json({ error: 'Formato firma tecnico non valido.' });
        return;
      }
      cleanSignature = signatureDataUrl.trim();
    }
    const cleanSignedAt =
      cleanSignature && typeof signatureSignedAt === 'string' && signatureSignedAt.trim()
        ? signatureSignedAt.trim()
        : undefined;
    try {
      const op = await db.createOperator({
        username,
        displayName,
        role: validRole,
        password,
        signatureDataUrl: cleanSignature,
        signatureSignedAt: cleanSignedAt,
      });
      const operators = db.getOperatorsSafe();
      realtimeHub.broadcast({ type: 'operators:updated', operators });
      res.status(201).json({ operator: op, operators });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Errore creazione operatore' });
    }
  });

  app.patch('/api/operators/:id/signature', requireAuth, requireAdmin, async (req, res) => {
    const target = db.getData().operators.find((o) => o.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Operatore non trovato' });
      return;
    }
    if (target.role !== 'tecnico') {
      res.status(400).json({ error: 'La firma del tecnico è disponibile solo per il ruolo Tecnico' });
      return;
    }
    const rawSignature = req.body?.signatureDataUrl;
    const rawSignedAt = req.body?.signatureSignedAt;
    let nextSig: string | null = null;
    if (typeof rawSignature === 'string' && rawSignature.trim()) {
      if (!isAllowedPngSignatureInput(rawSignature, MAX_SIGNATURE_DATA_URL_LENGTH)) {
        res.status(400).json({ error: 'Formato firma tecnico non valido.' });
        return;
      }
      nextSig = rawSignature.trim();
    }
    const updated = await db.updateOperator(target.id, {
      signatureDataUrl: nextSig,
      signatureSignedAt:
        nextSig && typeof rawSignedAt === 'string' && rawSignedAt.trim()
          ? rawSignedAt.trim()
          : nextSig
            ? new Date().toISOString()
            : null,
    });
    const operators = db.getOperatorsSafe();
    realtimeHub.broadcast({ type: 'operators:updated', operators });
    res.json({ operator: updated, operators });
  });

  app.delete('/api/operators/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    if (req.operator?.operatorId === req.params.id) {
      res.status(400).json({ error: 'Non puoi eliminare l’operatore attualmente connesso' });
      return;
    }
    const target = db.getData().operators.find((o) => o.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Operatore non trovato' });
      return;
    }
    if (target.role === 'admin' && target.active) {
      const hasEnvAdmin = (process.env.SHOP_ADMIN_PASSCODE || '').trim().length > 0;
      const otherActiveAdmins = db
        .getData()
        .operators.filter((o) => o.id !== target.id && o.role === 'admin' && o.active);
      if (!hasEnvAdmin && otherActiveAdmins.length === 0) {
        res.status(400).json({ error: 'Deve rimanere almeno un amministratore attivo' });
        return;
      }
    }
    await db.deleteOperator(req.params.id);
    realtimeHub.disconnectOperator(req.params.id);
    const operators = db.getOperatorsSafe();
    realtimeHub.broadcast({ type: 'operators:updated', operators });
    res.json({ operators });
  });

  // App memory, cache & database health maintenance (non-destructive, authenticated)
  const countActiveTempSessions = () =>
    signatureSessions.size +
    printSessions.size +
    photoSessions.size +
    aestheticProofSessions.size +
    patternSessions.size;

  const clearExpiredServerCaches = (): number => {
    const before = countActiveTempSessions();
    pruneSignatureSessions();
    prunePrintSessions();
    prunePhotoSessions();
    pruneAestheticProofSessions();
    prunePatternSessions();
    pruneExpiredAuthRateLimits();
    // Also clear completed single-use temporary sessions safely without touching active login tokens
    let extraRemoved = 0;
    for (const [tok, rec] of signatureSessions.entries()) {
      if (rec.completed) {
        signatureSessions.delete(tok);
        extraRemoved += 1;
      }
    }
    for (const [tok, rec] of patternSessions.entries()) {
      if (rec.completed) {
        patternSessions.delete(tok);
        extraRemoved += 1;
      }
    }
    const after = countActiveTempSessions();
    return Math.max(extraRemoved, before - after);
  };

  const formatMaintenanceBytes = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  app.get('/api/maintenance/status', requireAuth, (_req, res) => {
    res.json(db.getMaintenanceStatus(countActiveTempSessions()));
  });

  app.post('/api/maintenance/clear-cache', requireAuth, (_req, res) => {
    const clearedTempSessions = clearExpiredServerCaches();
    db.recordLastMaintenanceAt();
    const status = db.getMaintenanceStatus(countActiveTempSessions());
    res.json({
      ok: true,
      action: 'clear-cache',
      summary:
        clearedTempSessions > 0
          ? `Cache svuotata senza alcuna perdita di dati (${clearedTempSessions} sessioni temporanee rimosse).`
          : 'Cache svuotata senza alcuna perdita di dati. Tutte le schede e i clienti sono rimasti intatti.',
      details: { clearedTempSessions },
      status,
    });
  });

  app.post('/api/maintenance/optimize-db', requireAuth, (_req, res) => {
    const opt = db.optimizeDatabase();
    const status = db.getMaintenanceStatus(countActiveTempSessions());
    res.json({
      ok: true,
      action: 'optimize-db',
      summary:
        opt.bytesSaved > 0
          ? `Database SQLite compattato e indicizzato: recuperati ${formatMaintenanceBytes(opt.bytesSaved)} (${formatMaintenanceBytes(opt.bytesBefore)} → ${formatMaintenanceBytes(opt.bytesAfter)}).`
          : `Database SQLite già compatto (${formatMaintenanceBytes(opt.bytesAfter)}). Indici e file WAL aggiornati.`,
      details: opt,
      status,
    });
  });

  app.post('/api/maintenance/clean-orphans', requireAuth, async (_req, res) => {
    const orphanRes = db.cleanOrphanMedia();
    const expiredAppointments = await pruneExpiredCompletedAppointmentsAndBroadcast();
    const expiredOrders = await pruneExpiredDeliveredOrdersAndBroadcast();
    const expiredReminders = await pruneExpiredCompletedRemindersAndBroadcast();
    const status = db.getMaintenanceStatus(countActiveTempSessions());
    const totalExpired =
      expiredAppointments.length + expiredOrders.length + expiredReminders.length;

    const parts: string[] = [];
    if (orphanRes.removedCount > 0) {
      parts.push(
        `${orphanRes.removedCount} allegati orfani rimossi (${formatMaintenanceBytes(orphanRes.freedBytes)} liberati)`
      );
    }
    if (totalExpired > 0) {
      parts.push(`${totalExpired} elementi già scaduti archiviati`);
    }

    res.json({
      ok: true,
      action: 'clean-orphans',
      summary:
        parts.length > 0
          ? `Pulizia completata: ${parts.join(' · ')}.`
          : 'Nessun allegato orfano o elemento scaduto trovato: archivio già pulito.',
      details: {
        orphanFilesRemoved: orphanRes.removedCount,
        orphanBytesFreed: orphanRes.freedBytes,
        expiredAppointmentsRemoved: expiredAppointments.length,
        expiredOrdersRemoved: expiredOrders.length,
        expiredRemindersRemoved: expiredReminders.length,
      },
      status,
    });
  });

  app.post('/api/maintenance/integrity-check', requireAuth, (_req, res) => {
    const integrity = db.runIntegrityCheck();
    const status = db.getMaintenanceStatus(countActiveTempSessions());
    const summary =
      integrity.databaseOk && integrity.missingMediaCount === 0
        ? 'Verifica superata: database SQLite integro e tutti gli allegati collegati sono presenti.'
        : !integrity.databaseOk
          ? `Attenzione: rilevate anomalie nel database (${integrity.databaseMessages.join('; ')}). Esegui un backup prima di intervenire.`
          : `Database SQLite integro, ma risultano ${integrity.missingMediaCount} riferimenti ad allegati non trovati su disco.`;
    res.json({
      ok: integrity.databaseOk && integrity.missingMediaCount === 0,
      action: 'integrity-check',
      summary,
      details: { integrity },
      status,
    });
  });

  app.post('/api/maintenance/full-health-check', requireAuth, async (_req, res) => {
    const clearedTempSessions = clearExpiredServerCaches();
    const orphanRes = db.cleanOrphanMedia();
    const expiredAppointments = await pruneExpiredCompletedAppointmentsAndBroadcast();
    const expiredOrders = await pruneExpiredDeliveredOrdersAndBroadcast();
    const expiredReminders = await pruneExpiredCompletedRemindersAndBroadcast();
    const opt = db.optimizeDatabase();
    const integrity = db.runIntegrityCheck();
    const status = db.getMaintenanceStatus(countActiveTempSessions());

    const totalSavedBytes = opt.bytesSaved + orphanRes.freedBytes;
    const summaryParts: string[] = [];
    summaryParts.push(
      integrity.databaseOk ? 'Database integro' : 'Anomalie rilevate nel database'
    );
    if (totalSavedBytes > 0) {
      summaryParts.push(`${formatMaintenanceBytes(totalSavedBytes)} recuperati`);
    }
    if (orphanRes.removedCount > 0) {
      summaryParts.push(`${orphanRes.removedCount} file orfani rimossi`);
    }
    summaryParts.push('cache e indici aggiornati senza perdita di dati');

    res.json({
      ok: integrity.databaseOk && integrity.missingMediaCount === 0,
      action: 'full-health-check',
      summary: `Manutenzione completa terminata: ${summaryParts.join(' · ')}.`,
      details: {
        clearedTempSessions,
        bytesBefore: opt.bytesBefore,
        bytesAfter: opt.bytesAfter,
        bytesSaved: opt.bytesSaved,
        orphanFilesRemoved: orphanRes.removedCount,
        orphanBytesFreed: orphanRes.freedBytes,
        expiredAppointmentsRemoved: expiredAppointments.length,
        expiredOrdersRemoved: expiredOrders.length,
        expiredRemindersRemoved: expiredReminders.length,
        integrity,
      },
      status,
    });
  });

  const server = http.createServer(app);
  realtimeHub.attach(server);

  let viteServer: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;

  const shouldOpenBrowser = process.argv.includes('--open');

  // Return clean JSON 404 for unknown /api/* routes instead of HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API non trovato.' });
  });

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const viteModule = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ viteModule);
    const createdVite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    viteServer = createdVite;
    app.use(createdVite.middlewares);
  } else {
    const distDir = process.env.STATIC_DIST_DIR
      ? path.resolve(process.env.STATIC_DIST_DIR)
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build non trovata: esegui "npm run build" o AGGIORNA-E-AVVIA.bat');
      }
    });
  }

  // Global Express JSON error handler (catches invalid JSON, oversized payloads, and unexpected async errors)
  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const errObj = err as {
        status?: number;
        statusCode?: number;
        type?: string;
        message?: string;
      };
      if (errObj?.type === 'entity.too.large') {
        res.status(413).json({
          error: 'Richiesta troppo grande. Riduci la dimensione dei file allegati.',
        });
        return;
      }
      if (errObj?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
        res.status(400).json({ error: 'Formato JSON della richiesta non valido.' });
        return;
      }
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 && errObj.status < 600
          ? errObj.status
          : typeof errObj?.statusCode === 'number' &&
              errObj.statusCode >= 400 &&
              errObj.statusCode < 600
            ? errObj.statusCode
            : 500;
      console.error(`[API Error] ${req.method} ${req.originalUrl}:`, err);
      res.status(status).json({
        error:
          status >= 500
            ? 'Errore interno del server. Riprova tra qualche istante.'
            : errObj?.message || 'Richiesta non valida.',
      });
    }
  );

  server.listen(PORT, '0.0.0.0', () => {
    const lanIps = extractLanIpv4Addresses(os.networkInterfaces());
    console.log(formatLanStartupBanner(PORT, lanIps, isProd));
    if (typeof process.send === 'function') {
      process.send({ type: 'server-ready', port: PORT });
    }
    if (shouldOpenBrowser) {
      const targetHost = lanIps[0] || 'localhost';
      openUrlInDefaultBrowser(`http://${targetHost}:${PORT}`);
    }
    const runBackgroundTask = (label: string, fn: () => unknown) => {
      Promise.resolve()
        .then(fn)
        .catch((err) => {
          console.error(`[BackgroundTask] ${label}:`, err);
        });
    };

    runBackgroundTask('pruneOldBackupsInFolder', () => db.pruneOldBackupsInFolder());
    runBackgroundTask('startupBackup', async () => {
      const created = await db.runScheduledBackupIfDue('startup');
      if (created) {
        realtimeHub.broadcast({ type: 'settings:updated', settings: db.getData().settings });
      }
    });
    runBackgroundTask('pruneAppointments', () => pruneExpiredCompletedAppointmentsAndBroadcast());
    runBackgroundTask('pruneDeliveredOrders', () => pruneExpiredDeliveredOrdersAndBroadcast());
    runBackgroundTask('pruneReminders', () => pruneExpiredCompletedRemindersAndBroadcast());

    // Daily SQLite backup runs strictly on first app launch (server boot or first /api/bootstrap of the day).
    // Periodic timer handles only rate-limit and expiration cleanups.
    const periodicMaintenanceTimer = setInterval(() => {
      pruneExpiredAuthRateLimits();
      runBackgroundTask('pruneAppointments', () => pruneExpiredCompletedAppointmentsAndBroadcast());
      runBackgroundTask('pruneDeliveredOrders', () => pruneExpiredDeliveredOrdersAndBroadcast());
    }, 15 * 60 * 1000);
    periodicMaintenanceTimer.unref();

    const reminderCleanupTimer = setInterval(() => {
      runBackgroundTask('pruneReminders', () => pruneExpiredCompletedRemindersAndBroadcast());
    }, 60 * 1000);
    reminderCleanupTimer.unref();
  });

  const shutdown = () => {
    void remoteTunnelManager.close();
    server.close(() => {
      db.close();
      if (viteServer) {
        void viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => {
      db.close();
      process.exit(0);
    }, 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('[Process] Unhandled promise rejection intercettata:', reason);
});

if (process.argv.includes('--reset-admin')) {
  const removed = db.resetAllOperators();
  db.close();
  console.log('');
  console.log('====================================================================');
  console.log('  RiparaSoft - Reset credenziali amministratore completato');
  console.log('====================================================================');
  console.log(`  Operatori locali rimossi: ${removed}`);
  console.log('  Tutti i dati (riparazioni, clienti, ricambi, appuntamenti) sono intatti.');
  if ((process.env.SHOP_ADMIN_PASSCODE || '').trim().length > 0) {
    console.log(
      '  NOTA: Nel file .env e presente SHOP_ADMIN_PASSCODE, che ha priorita sulla configurazione iniziale.'
    );
  } else {
    console.log(
      '  Al prossimo avvio di RiparaSoft potrai impostare il nuovo username e password amministratore.'
    );
  }
  console.log('====================================================================');
  console.log('');
  process.exit(0);
}

startServer().catch((err) => {
  console.error('Errore avvio server:', err);
  process.exit(1);
});
