import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import type {
  Appointment,
  AutoBackupScope,
  Customer,
  DevicePhoto,
  OperationLogEntry,
  OperationLogType,
  OperatorRole,
  RepairAttachment,
  RepairTicket,
  ShopSettings,
  SparePart,
} from './shared/types';
import {
  appendStatusHistoryIfChanged,
  findCustomerForAppointment,
  getEffectiveOperationLog,
  getItalianDateInputValue,
  isAccessoryOrder,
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
  normalizeQuickFaults,
  normalizeQuoteColumns,
  normalizeReceiptConditions,
  normalizeRepairPartPresets,
  normalizeSpareCategories,
  normalizeSpareQualities,
  normalizeWhatsAppTemplates,
  resolveTechnicianSignatureForReceipt,
  sanitizeCustomerCustomFields,
  sanitizeEuroAmount,
  sanitizeImeiOrSerial,
  sanitizeIsoDateInput,
  sanitizeShopLogoDataUrl,
  sanitizeUnlockPattern,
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
  recordAdminPasswordFailure,
  recordLoginFailure,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyAdminPassword,
  type AuthenticatedRequest,
} from './server/auth';
import { db } from './server/db';
import { realtimeHub } from './server/ws';

function resolvePort(): number {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number.parseInt(process.argv[portFlagIdx + 1], 10);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const envPort = Number.parseInt(process.env.PORT || '3000', 10);
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

const PORT = resolvePort();
const SAFE_RASTER_PHOTO_REGEX = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_ATTACHMENT_DATA_URL_REGEX = /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_DATA_URL_LENGTH = 3_000_000;
const MAX_ATTACHMENT_DATA_URL_LENGTH = 7_000_000;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_SPARE_STATUSES = new Set([
  'da_ordinare',
  'ordinato',
  'disponibile',
  'non_disponibile',
  'consegnato',
]);
const VALID_APPOINTMENT_STATUSES = new Set(['confermato', 'in_attesa', 'completato', 'annullato']);

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Auth endpoints
  app.get('/api/auth/status', (_req, res) => {
    const settings = db.getData().settings;
    res.json({
      needsSetup: needsInitialSetup(),
      shopName: settings.shopName,
      theme: normalizeAppTheme(settings.theme),
    });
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
    const rateKey = `${req.ip || 'unknown'}:${username.trim().toLowerCase()}`;
    if (isLoginRateLimited(rateKey)) {
      res.status(429).json({
        error: 'Troppi tentativi di accesso falliti. Attendi qualche minuto prima di riprovare.',
      });
      return;
    }
    const auth = authenticateCredentials(username, password);
    if (!auth) {
      recordLoginFailure(rateKey);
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

  // Bootstrap snapshot for authenticated workstation (completes due auto-backup on app startup)
  app.get('/api/bootstrap', requireAuth, async (_req, res) => {
    await pruneExpiredCompletedAppointmentsAndBroadcast();
    await pruneExpiredDeliveredOrdersAndBroadcast();
    const startupBackup = await db.runScheduledBackupIfDue('startup');
    const data = db.getData();
    res.json({
      repairs: data.repairs,
      customers: data.customers,
      spares: data.spares,
      appointments: data.appointments,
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
            firstName: typeof rawPrefill.firstName === 'string' ? rawPrefill.firstName : '',
            lastName: typeof rawPrefill.lastName === 'string' ? rawPrefill.lastName : '',
            phone: typeof rawPrefill.phone === 'string' ? rawPrefill.phone : '',
            phone2: typeof rawPrefill.phone2 === 'string' ? rawPrefill.phone2 : '',
            email: typeof rawPrefill.email === 'string' ? rawPrefill.email : '',
            notes: typeof rawPrefill.notes === 'string' ? rawPrefill.notes : '',
          }
        : undefined;

    const rawDevicePrefill = req.body?.prefillDevice;
    const prefillDevice =
      rawDevicePrefill && typeof rawDevicePrefill === 'object'
        ? {
            deviceType:
              typeof rawDevicePrefill.deviceType === 'string'
                ? rawDevicePrefill.deviceType.trim().slice(0, 80)
                : '',
            brand:
              typeof rawDevicePrefill.brand === 'string'
                ? rawDevicePrefill.brand.trim().slice(0, 80)
                : '',
            model:
              typeof rawDevicePrefill.model === 'string'
                ? rawDevicePrefill.model.trim().slice(0, 120)
                : '',
            reportedIssue:
              typeof rawDevicePrefill.reportedIssue === 'string'
                ? rawDevicePrefill.reportedIssue.trim().slice(0, 500)
                : '',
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

    const nextFirstName = asString(body.customerFirstName, existing?.customerFirstName ?? '').trim();
    const nextLastName = asString(body.customerLastName, existing?.customerLastName ?? '').trim();
    const nextPhone = asString(body.customerPhone, existing?.customerPhone ?? '').trim();
    const nextPhone2 = asString(body.customerPhone2, existing?.customerPhone2 ?? '').trim();
    const nextEmail = normalizeEmailAddress(
      asString(body.customerEmail, existing?.customerEmail ?? '')
    );
    if (!isValidEmailFormat(nextEmail)) {
      res.status(400).json({ error: 'Formato e-mail non valido: usa la forma nome@dominio.it' });
      return;
    }
    const nextCustomerNotes = asString(body.customerNotes, existing?.customerNotes ?? '').trim();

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

    const nextStatusId = body.statusId || existing?.statusId || existingData.settings.statuses[0]?.id || 'attesa';
    const previousStatusId = existing ? existing.statusId : null;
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
      customerFirstName: asString(body.customerFirstName, existing?.customerFirstName ?? ''),
      customerLastName: asString(body.customerLastName, existing?.customerLastName ?? ''),
      customerPhone: asString(body.customerPhone, existing?.customerPhone ?? ''),
      customerPhone2: asString(body.customerPhone2, existing?.customerPhone2 ?? ''),
      customerEmail: nextEmail,
      customerNotes: asString(body.customerNotes, existing?.customerNotes ?? ''),
      deviceType: asString(body.deviceType, existing?.deviceType ?? ''),
      brand: asString(body.brand, existing?.brand ?? ''),
      model: asString(body.model, existing?.model ?? ''),
      imeiOrSerial: sanitizeImeiOrSerial(asString(body.imeiOrSerial, existing?.imeiOrSerial ?? '')),
      unlockCode: asString(body.unlockCode, existing?.unlockCode ?? ''),
      unlockCodePrivacy:
        typeof body.unlockCodePrivacy === 'boolean'
          ? body.unlockCodePrivacy
          : existing?.unlockCodePrivacy ?? false,
      unlockPattern: sanitizeUnlockPattern(
        body.unlockPattern !== undefined ? body.unlockPattern : existing?.unlockPattern
      ),
      deliveredAccessories: asString(
        body.deliveredAccessories,
        existing?.deliveredAccessories ?? ''
      ),
      checklist: body.checklist ?? existing?.checklist,
      aestheticNotes:
        typeof body.aestheticNotes === 'string'
          ? body.aestheticNotes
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
        : existing?.aestheticPhotos ?? [],
      reportedIssue: asString(body.reportedIssue, existing?.reportedIssue ?? ''),
      entryDate:
        body.entryDate !== undefined
          ? sanitizeIsoDateInput(body.entryDate)
          : existing?.entryDate ?? getItalianDateInputValue(createdAt),
      estimatedDeliveryDate:
        body.estimatedDeliveryDate !== undefined
          ? sanitizeIsoDateInput(body.estimatedDeliveryDate)
          : existing?.estimatedDeliveryDate ?? '',
      quoteAmount:
        body.quoteAmount !== undefined
          ? sanitizeEuroAmount(body.quoteAmount)
          : existing?.quoteAmount,
      quoteConfirmed:
        typeof body.quoteConfirmed === 'boolean'
          ? body.quoteConfirmed
          : existing?.quoteConfirmed ?? false,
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
          ? body.courtesyDeviceDetails.slice(0, 500)
          : existing?.courtesyDeviceDetails ?? '',
      courtesyAccessoriesDelivered:
        typeof body.courtesyAccessoriesDelivered === 'boolean'
          ? body.courtesyAccessoriesDelivered
          : existing?.courtesyAccessoriesDelivered ?? false,
      courtesyAccessoriesDetails:
        typeof body.courtesyAccessoriesDetails === 'string'
          ? body.courtesyAccessoriesDetails.slice(0, 500)
          : existing?.courtesyAccessoriesDetails ?? '',
      internalNotes: asString(body.internalNotes, existing?.internalNotes ?? ''),
      repairSectionEnabled:
        typeof body.repairSectionEnabled === 'boolean'
          ? body.repairSectionEnabled
          : existing?.repairSectionEnabled ?? false,
      repairNotes:
        typeof body.repairNotes === 'string'
          ? body.repairNotes
          : existing?.repairNotes ?? '',
      deliveryNotesEnabled:
        typeof body.deliveryNotesEnabled === 'boolean'
          ? body.deliveryNotesEnabled
          : existing?.deliveryNotesEnabled ?? false,
      deliveryNotes:
        typeof body.deliveryNotes === 'string'
          ? body.deliveryNotes.slice(0, 2000)
          : existing?.deliveryNotes ?? '',
      repairDiscount:
        body.repairDiscount !== undefined
          ? sanitizeEuroAmount(body.repairDiscount)
          : existing?.repairDiscount,
      urgent:
        typeof body.urgent === 'boolean'
          ? body.urgent
          : existing?.urgent ?? false,
      customerSignature:
        body.customerSignature === '' || body.customerSignature === null
          ? undefined
          : typeof body.customerSignature === 'string' &&
              body.customerSignature.startsWith('data:image/png;base64,') &&
              body.customerSignature.length <= 2_000_000
            ? body.customerSignature
            : existing?.customerSignature,
      customerSignatureSignedAt:
        body.customerSignature === '' || body.customerSignature === null
          ? undefined
          : typeof body.customerSignature === 'string' &&
              body.customerSignature.startsWith('data:image/png;base64,') &&
              body.customerSignature.length <= 2_000_000
            ? typeof body.customerSignatureSignedAt === 'string' && body.customerSignatureSignedAt
              ? body.customerSignatureSignedAt
              : existing?.customerSignature === body.customerSignature &&
                  existing?.customerSignatureSignedAt
                ? existing.customerSignatureSignedAt
                : now
            : existing?.customerSignatureSignedAt,
      attachmentNotes:
        typeof body.attachmentNotes === 'string'
          ? body.attachmentNotes.slice(0, 10_000)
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
              const match = SAFE_ATTACHMENT_DATA_URL_REGEX.exec(item.dataUrl);
              if (!match) return acc;
              const derivedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
              const cleanName =
                typeof item.name === 'string'
                  ? item.name.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 120)
                  : '';
              acc.push({
                id: item.id.trim().slice(0, 80),
                name: cleanName || (derivedMime === 'application/pdf' ? 'documento.pdf' : 'allegato.jpg'),
                mimeType: derivedMime,
                dataUrl: item.dataUrl,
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
            description: typeof item?.description === 'string' ? item.description : '',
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
      assignedOperator: body.assignedOperator ?? existing?.assignedOperator ?? operatorName,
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

  // Mobile QR signature capture sessions (short-lived, single-use, scoped tokens)
  interface SignatureSessionRecord {
    token: string;
    kind: 'repair' | 'operator';
    repairId?: string;
    operatorId?: string;
    operatorName?: string;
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

  const checkPublicSignatureRateLimit = (req: express.Request, res: express.Response): boolean => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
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

  app.post('/api/repairs/:id/signature-session', requireAuth, (req, res) => {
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
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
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
  const printSessions = new Map<string, PrintSessionRecord>();
  const prunePrintSessions = () => {
    const nowMs = Date.now();
    for (const [tok, rec] of printSessions.entries()) {
      if (nowMs > rec.expiresAt) {
        printSessions.delete(tok);
      }
    }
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
      repair,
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
  app.post('/api/operators/signature-session', requireAuth, requireAdmin, (req, res) => {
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
    res.status(201).json({
      token: record.token,
      operatorId: record.operatorId,
      operatorName: record.operatorName,
      expiresAt: record.expiresAt,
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
        realtimeHub.broadcast({ type: 'operators:updated', operators: db.getOperatorsSafe() });
      } else {
        const currentSettings = db.getData().settings;
        const savedSettings = await db.updateSettings({
          ...currentSettings,
          technicianSignature: rawSignature,
          technicianSignatureSignedAt: nowIso,
          technicianSignatureName: session.operatorName || 'Tecnico',
        });
        realtimeHub.broadcast({ type: 'settings:updated', settings: savedSettings });
      }
      session.completed = true;
      session.signedAt = nowIso;
      session.signatureDataUrl = rawSignature;
      res.json({
        ok: true,
        kind: 'operator',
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
    session.signatureDataUrl = rawSignature;
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
    res.json({
      ok: true,
      kind: 'repair',
      signedAt: nowIso,
      ticketNumber: saved.ticketNumber,
    });
  });

  // Mobile QR multi-photo capture sessions (short-lived, repair-scoped tokens)
  type PhotoSessionTarget = 'aestheticPhotos' | 'attachments';

  interface PhotoSessionRecord {
    token: string;
    repairId: string;
    target: PhotoSessionTarget;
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
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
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

  app.post('/api/repairs/:id/photo-session', requireAuth, (req, res) => {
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
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      target: record.target,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
      existingCount,
      maxPhotos: MAX_DEVICE_PHOTOS,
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
      for (const a of acceptedAttachments) {
        session.uploadedIds.push(a.id);
      }
      realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
      res.json({
        ok: true,
        addedPhotos: acceptedAttachments.map((a) => ({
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
      const rawName = typeof item?.name === 'string' ? item.name.trim().replace(/[\r\n\t]+/g, ' ').slice(0, 80) : '';
      const photoNumber = existingPhotos.length + acceptedPhotos.length + 1;
      acceptedPhotos.push({
        id: `photo_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        name: rawName || `foto-${photoNumber}.jpg`,
        dataUrl: rawDataUrl,
        addedAt: nowIso,
      });
    }

    const mergedPhotos = [...existingPhotos, ...acceptedPhotos].slice(0, MAX_DEVICE_PHOTOS);
    const updatedRepair: RepairTicket = {
      ...repair,
      aestheticPhotos: mergedPhotos,
      updatedAt: nowIso,
    };
    const saved = await db.upsertRepair(updatedRepair);
    for (const p of acceptedPhotos) {
      session.uploadedIds.push(p.id);
    }
    realtimeHub.broadcast({ type: 'repair:upserted', repair: saved });
    res.json({
      ok: true,
      addedPhotos: acceptedPhotos,
      totalPhotos: saved.aestheticPhotos?.length ?? mergedPhotos.length,
      remainingSlots: Math.max(0, MAX_DEVICE_PHOTOS - (saved.aestheticPhotos?.length ?? mergedPhotos.length)),
      maxPhotos: MAX_DEVICE_PHOTOS,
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

  const PATTERN_SESSION_TTL_MS = 15 * 60 * 1000;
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
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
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

  app.post('/api/repairs/:id/pattern-session', requireAuth, (req, res) => {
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
    res.status(201).json({
      token: record.token,
      repairId: record.repairId,
      ticketNumber: repair.ticketNumber,
      expiresAt: record.expiresAt,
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
    if (!body || typeof body.firstName !== 'string' || body.firstName.trim() === '') {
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
      firstName: body.firstName.trim(),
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
    const nextStatus =
      typeof body.status === 'string' && VALID_SPARE_STATUSES.has(body.status)
        ? (body.status as SparePart['status'])
        : fallbackStatus;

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
    const laborCost =
      body.laborCost !== undefined
        ? typeof body.laborCost === 'number' &&
          Number.isFinite(body.laborCost) &&
          body.laborCost >= 0
          ? Math.round(body.laborCost * 100) / 100
          : 0
        : existing?.laborCost;

    const trimmedCustomerName = asString(body.customerName, existing?.customerName ?? '')
      .trim()
      .slice(0, 120);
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
        const split = splitCustomerFullName(trimmedCustomerName);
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
    const body = req.body as Partial<Appointment> & {
      googleEventId?: string | null;
      googleSyncedAt?: string | null;
    };
    if (
      !body ||
      typeof body.customerName !== 'string' ||
      !body.customerName.trim() ||
      typeof body.date !== 'string' ||
      !ISO_DATE_REGEX.test(body.date.trim())
    ) {
      res.status(400).json({ error: 'Nome cliente e data appuntamento valida (AAAA-MM-GG) obbligatori' });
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

    const trimmedName = body.customerName.trim();
    const trimmedPhone = asString(body.phone, '').trim();
    const requestedCustomerId =
      typeof body.customerId === 'string' && body.customerId.trim()
        ? body.customerId.trim()
        : existing?.customerId;

    // Synchronize appointment customer with the customer directory (rubrica)
    const matchedCustomer = findCustomerForAppointment(db.getData().customers, {
      customerId: requestedCustomerId,
      customerName: trimmedName,
      phone: trimmedPhone,
    });
    let resolvedCustomerId = matchedCustomer?.id;
    if (matchedCustomer) {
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
      const split = splitCustomerFullName(trimmedName);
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
      phone: trimmedPhone,
      deviceModel: asString(body.deviceModel, '').trim(),
      reason: asString(body.reason, '').trim(),
      date: body.date.trim(),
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

  // Settings & NAS management
  app.put('/api/settings', requireAuth, async (req, res) => {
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
    const normalizedTypes = normalizeDeviceTypes(next.deviceTypes);
    const normalizedBrands = normalizeDeviceBrands(next.deviceBrands);
    const normalizedFaults = normalizeQuickFaults(next.quickFaults);
    const normalizedRepairParts = normalizeRepairPartPresets(next.repairPartPresets);
    const normalizedSpareCategories = normalizeSpareCategories(next.spareCategories);
    const normalizedSpareQualities = normalizeSpareQualities(next.spareQualities);
    const saved = await db.updateSettings({
      ...next,
      shopName: asString(next.shopName, currentSettings.shopName).trim() || currentSettings.shopName,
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
      shopOpeningHours: typeof next.shopOpeningHours === 'string' ? next.shopOpeningHours.trim() : '',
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
      autoBackup: next.autoBackup ? normalizeAutoBackupSettings(next.autoBackup) : undefined,
      technicianSignature:
        next.technicianSignature === undefined
          ? currentSettings.technicianSignature
          : typeof next.technicianSignature === 'string' &&
              next.technicianSignature.length >= 100 &&
              next.technicianSignature.length <= MAX_SIGNATURE_DATA_URL_LENGTH &&
              PNG_SIGNATURE_REGEX.test(next.technicianSignature)
            ? next.technicianSignature
            : undefined,
      technicianSignatureSignedAt:
        next.technicianSignature === undefined
          ? currentSettings.technicianSignatureSignedAt
          : typeof next.technicianSignature === 'string' &&
              next.technicianSignature.length >= 100 &&
              next.technicianSignature.length <= MAX_SIGNATURE_DATA_URL_LENGTH &&
              PNG_SIGNATURE_REGEX.test(next.technicianSignature)
            ? typeof next.technicianSignatureSignedAt === 'string' &&
              next.technicianSignatureSignedAt.trim()
              ? next.technicianSignatureSignedAt.trim()
              : new Date().toISOString()
            : undefined,
      technicianSignatureName:
        next.technicianSignature === undefined
          ? currentSettings.technicianSignatureName
          : typeof next.technicianSignature === 'string' &&
              next.technicianSignature.length >= 100 &&
              next.technicianSignature.length <= MAX_SIGNATURE_DATA_URL_LENGTH &&
              PNG_SIGNATURE_REGEX.test(next.technicianSignature)
            ? asString(next.technicianSignatureName, 'Tecnico').trim().slice(0, 80) || 'Tecnico'
            : undefined,
    });
    realtimeHub.broadcast({ type: 'settings:updated', settings: saved, actorId });
    res.json(saved);
  });

  app.get('/api/backups/info', requireAuth, (_req, res) => {
    res.json(db.getBackupInfo());
  });

  app.post('/api/backups/run', requireAuth, async (req, res) => {
    const actorId = req.headers['x-client-id'] as string | undefined;
    const rawScope = req.body?.scope;
    const scope: AutoBackupScope | undefined =
      rawScope === 'full_app' || rawScope === 'database' ? rawScope : undefined;
    const destinationFolder =
      typeof req.body?.destinationFolder === 'string' ? req.body.destinationFolder : undefined;
    try {
      const backup = await db.createBackupSnapshot({
        scope,
        destinationFolder,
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

  app.get('/api/backups/download/:filename', requireAuth, (req, res) => {
    const folder = typeof req.query.folder === 'string' ? req.query.folder : undefined;
    const filePath = db.resolveDownloadableBackupPath(req.params.filename, folder);
    if (!filePath) {
      res.status(404).json({ error: 'File di backup non trovato' });
      return;
    }
    res.download(filePath, path.basename(filePath));
  });

  app.post('/api/nas/backup', requireAuth, async (_req, res) => {
    const backup = await db.createBackupSnapshot({ trigger: 'manual' });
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
      typeof displayName !== 'string' ||
      typeof password !== 'string' ||
      password.length < 6
    ) {
      res.status(400).json({ error: 'Dati operatore non validi (password min 6 caratteri)' });
      return;
    }
    const validRole: OperatorRole =
      role === 'admin' || role === 'tecnico' || role === 'accettazione' ? role : 'tecnico';
    let cleanSignature: string | undefined;
    if (validRole === 'tecnico' && typeof signatureDataUrl === 'string' && signatureDataUrl.trim()) {
      if (
        signatureDataUrl.length < 100 ||
        signatureDataUrl.length > MAX_SIGNATURE_DATA_URL_LENGTH ||
        !PNG_SIGNATURE_REGEX.test(signatureDataUrl)
      ) {
        res.status(400).json({ error: 'Formato firma tecnico non valido.' });
        return;
      }
      cleanSignature = signatureDataUrl;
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
      if (
        rawSignature.length < 100 ||
        rawSignature.length > MAX_SIGNATURE_DATA_URL_LENGTH ||
        !PNG_SIGNATURE_REGEX.test(rawSignature)
      ) {
        res.status(400).json({ error: 'Formato firma tecnico non valido.' });
        return;
      }
      nextSig = rawSignature;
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
    const operators = db.getOperatorsSafe();
    realtimeHub.broadcast({ type: 'operators:updated', operators });
    res.json({ operators });
  });

  const server = http.createServer(app);
  realtimeHub.attach(server);

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RiparaDesk server in ascolto su http://0.0.0.0:${PORT}`);
    void db.runScheduledBackupIfDue('startup');
    void pruneExpiredCompletedAppointmentsAndBroadcast();
    void pruneExpiredDeliveredOrdersAndBroadcast();
    const periodicBackupTimer = setInterval(() => {
      void db.runScheduledBackupIfDue('scheduled');
      void pruneExpiredCompletedAppointmentsAndBroadcast();
      void pruneExpiredDeliveredOrdersAndBroadcast();
    }, 15 * 60 * 1000);
    periodicBackupTimer.unref();
  });

  const shutdown = () => {
    server.close(() => {
      if (viteServer) {
        void viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Errore avvio server:', err);
  process.exit(1);
});
