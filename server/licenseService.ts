import crypto from 'node:crypto';
import os from 'node:os';
import type { NextFunction, Request, Response } from 'express';
import {
  LICENSE_SERIAL_ALPHABET,
  LICENSE_SERIAL_PREFIX,
  computeEffectiveLicenseStatus,
  isValidSerialFormat,
  maskSerialKey,
  normalizeLicensePlan,
  normalizeLicenseStatus,
  normalizeSerialKey,
} from '../shared/license';
import { getItalianDateInputValue, sanitizeIsoDateInput, sanitizeSafeDatabaseText } from '../shared/logic';
import type {
  ActiveLicenseSummary,
  LicenseGateStatus,
  LicensePlan,
  LicenseRecord,
  LicenseStatus,
} from '../shared/types';
import {
  signSessionToken,
  verifySessionToken,
  type AuthenticatedRequest,
} from './auth';
import { db, hashPassword, verifyPassword } from './db';

const LICENSE_RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LICENSE_MAX_ATTEMPTS_PER_WINDOW = 15;
const MAX_RATE_ENTRIES = 5_000;
const licenseAttempts = new Map<string, { count: number; firstAt: number }>();

const REMOTE_VERIFY_CACHE_TTL_MS = 60_000; // 60 seconds
let remoteVerifyCache: {
  serialKey: string;
  installationId: string;
  status: LicenseGateStatus;
  expiresAtMs: number;
} | null = null;

function getLicenseSigningSecret(): string {
  const fromEnv = (process.env.LICENSE_SIGNING_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  return db.getOrCreateLicenseSigningSecret();
}

export const LICENSE_SUPERUSER_OPERATOR_ID = 'op_license_superuser';

export function getLicenseSuperuserUsername(): string {
  const fromEnv = (process.env.LICENSE_SUPERUSER_USERNAME || 'superuser').trim().toLowerCase();
  return fromEnv || 'superuser';
}

function getEnvLicenseSuperuserPassword(): string {
  return (process.env.LICENSE_SUPERUSER_PASSWORD || '').trim();
}

export function isLicenseSuperuserEnvLocked(): boolean {
  return getEnvLicenseSuperuserPassword().length > 0;
}

export function isLicenseSuperuserConfigured(): boolean {
  return isLicenseSuperuserEnvLocked() || db.getLicenseSuperuserHash().length > 0;
}

/**
 * Controls whether the startup serial-key access gate is temporarily suspended.
 * Precedence: LICENSE_GATE_SUSPENDED env var -> persisted SQLite setting -> default (true during design phase).
 */
export function isLicenseGateSuspended(): boolean {
  const rawEnv = (process.env.LICENSE_GATE_SUSPENDED || '').trim().toLowerCase();
  if (rawEnv === 'false' || rawEnv === '0' || rawEnv === 'no') return false;
  if (rawEnv === 'true' || rawEnv === '1' || rawEnv === 'yes') return true;
  const stored = db.getLicenseGateSuspended();
  if (stored !== null) return stored;
  return true;
}

export function setLicenseGateSuspended(suspended: boolean): void {
  const rawEnv = (process.env.LICENSE_GATE_SUSPENDED || '').trim();
  if (rawEnv.length > 0) {
    throw new Error(
      'Lo stato del blocco seriale è gestito tramite variabile ambiente LICENSE_GATE_SUSPENDED sul server.'
    );
  }
  db.setLicenseGateSuspended(suspended);
  invalidateRemoteLicenseCache();
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Resolves and validates optional remote vendor license server URL from process.env.
 * Blocks unsafe schemes and cloud metadata endpoints to prevent SSRF.
 */
export function resolveRemoteLicenseServerUrl(): string | null {
  const raw = (process.env.LICENSE_SERVER_URL || '').trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    // Always block cloud metadata addresses
    if (host === '169.254.169.254' || host === 'metadata.google.internal') return null;
    if (
      process.env.NODE_ENV === 'production' &&
      (host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '::1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(host))
    ) {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function isLicenseRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const entry = licenseAttempts.get(ipKey);
  if (!entry) return false;
  if (now - entry.firstAt > LICENSE_RATE_WINDOW_MS) {
    licenseAttempts.delete(ipKey);
    return false;
  }
  return entry.count >= LICENSE_MAX_ATTEMPTS_PER_WINDOW;
}

export function recordLicenseAttemptFailure(ipKey: string): void {
  const now = Date.now();
  const existing = licenseAttempts.get(ipKey);
  if (!existing || now - existing.firstAt > LICENSE_RATE_WINDOW_MS) {
    if (!licenseAttempts.has(ipKey) && licenseAttempts.size >= MAX_RATE_ENTRIES) {
      for (const [k, v] of licenseAttempts.entries()) {
        if (now - v.firstAt > LICENSE_RATE_WINDOW_MS) {
          licenseAttempts.delete(k);
        }
      }
      while (licenseAttempts.size >= MAX_RATE_ENTRIES) {
        const oldest = licenseAttempts.keys().next().value;
        if (oldest === undefined) break;
        licenseAttempts.delete(oldest);
      }
    }
    licenseAttempts.set(ipKey, { count: 1, firstAt: now });
  } else {
    existing.count += 1;
  }
}

export function clearLicenseAttemptFailures(ipKey: string): void {
  licenseAttempts.delete(ipKey);
}

function encodeHmacTag4(payload: string, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(payload).digest();
  let tag = '';
  for (let i = 0; i < 4; i += 1) {
    tag += LICENSE_SERIAL_ALPHABET[digest[i] % LICENSE_SERIAL_ALPHABET.length];
  }
  return tag;
}

/**
 * Generates a cryptographically signed, collision-resistant serial key:
 * RSFT-XXXX-XXXX-XXXX-TTTT (where TTTT is a 4-char HMAC-SHA256 verification tag).
 */
export function generateSignedSerialKey(secretOverride?: string): string {
  const secret = secretOverride || getLicenseSigningSecret();
  const randomBytes = crypto.randomBytes(12);
  let body = '';
  for (let i = 0; i < 12; i += 1) {
    body += LICENSE_SERIAL_ALPHABET[randomBytes[i] % LICENSE_SERIAL_ALPHABET.length];
  }
  const base = `${LICENSE_SERIAL_PREFIX}-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
  const tag = encodeHmacTag4(base, secret);
  return `${base}-${tag}`;
}

export function verifySerialSignature(serialKey: string, secretOverride?: string): boolean {
  const norm = normalizeSerialKey(serialKey);
  if (!isValidSerialFormat(norm)) return false;
  const parts = norm.split('-');
  if (parts.length !== 5) return false;
  const base = parts.slice(0, 4).join('-');
  const providedTag = parts[4];
  const expectedTag = encodeHmacTag4(base, secretOverride || getLicenseSigningSecret());
  const a = Buffer.from(providedTag, 'utf8');
  const b = Buffer.from(expectedTag, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function toActiveSummary(record: LicenseRecord, todayIso: string): ActiveLicenseSummary {
  return {
    serialKey: record.serialKey,
    customerName: record.customerName,
    customerCompany: record.customerCompany,
    plan: record.plan,
    status: computeEffectiveLicenseStatus(record, todayIso),
    expiresAt: record.expiresAt,
    activatedAt: record.activatedAt,
    maxActivations: record.maxActivations,
    activeInstallations: record.boundInstallations.length,
  };
}

export function evaluateLicenseRecordForInstallation(
  record: LicenseRecord | null,
  installationId: string,
  options?: { bindIfAllowed?: boolean; label?: string; todayIso?: string; nowIso?: string }
): {
  valid: boolean;
  reason?: LicenseGateStatus['reason'];
  message?: string;
  updatedRecord?: LicenseRecord;
  summary?: ActiveLicenseSummary;
} {
  const todayIso = options?.todayIso || getItalianDateInputValue(new Date());
  const nowIso = options?.nowIso || new Date().toISOString();

  if (!record) {
    return {
      valid: false,
      reason: 'not_found',
      message: 'Codice seriale non riconosciuto. Verifica di averlo digitato correttamente.',
    };
  }

  const effectiveStatus = computeEffectiveLicenseStatus(record, todayIso);
  if (effectiveStatus === 'revocato') {
    return {
      valid: false,
      reason: 'revoked',
      message: 'Questo codice seriale è stato revocato. Contatta il fornitore per una nuova licenza.',
      summary: toActiveSummary(record, todayIso),
    };
  }
  if (effectiveStatus === 'sospeso') {
    return {
      valid: false,
      reason: 'suspended',
      message: 'La licenza associata a questo seriale è momentaneamente sospesa.',
      summary: toActiveSummary(record, todayIso),
    };
  }
  if (effectiveStatus === 'scaduto') {
    const expItalian = record.expiresAt ? record.expiresAt.split('-').reverse().join('/') : '';
    return {
      valid: false,
      reason: 'expired',
      message: expItalian
        ? `La licenza è scaduta il ${expItalian}. Rinnova il seriale per continuare ad accedere.`
        : 'La licenza è scaduta. Rinnova il seriale per continuare ad accedere.',
      summary: toActiveSummary(record, todayIso),
    };
  }

  const existingBindingIdx = record.boundInstallations.findIndex(
    (b) => b.installationId === installationId
  );

  if (existingBindingIdx === -1 && record.boundInstallations.length >= record.maxActivations) {
    return {
      valid: false,
      reason: 'limit_reached',
      message: `Limite massimo di postazioni raggiunto (${record.boundInstallations.length}/${record.maxActivations}) per questo seriale. Sgancia una postazione esistente o richiedi un upgrade.`,
      summary: toActiveSummary(record, todayIso),
    };
  }

  if (options?.bindIfAllowed) {
    const nextBindings = [...record.boundInstallations];
    const cleanLabel = (options.label || os.hostname() || 'Postazione').trim().slice(0, 80);
    if (existingBindingIdx >= 0) {
      nextBindings[existingBindingIdx] = {
        ...nextBindings[existingBindingIdx],
        label: nextBindings[existingBindingIdx].label || cleanLabel,
        lastSeenAt: nowIso,
      };
    } else {
      nextBindings.push({
        installationId,
        label: cleanLabel,
        activatedAt: nowIso,
        lastSeenAt: nowIso,
      });
    }
    const updatedRecord: LicenseRecord = {
      ...record,
      boundInstallations: nextBindings,
      activatedAt: record.activatedAt || nowIso,
      updatedAt: nowIso,
    };
    return {
      valid: true,
      updatedRecord,
      summary: toActiveSummary(updatedRecord, todayIso),
    };
  }

  return {
    valid: true,
    summary: toActiveSummary(record, todayIso),
  };
}

export function invalidateRemoteLicenseCache(): void {
  remoteVerifyCache = null;
}

export async function getLocalLicenseGateStatus(options?: {
  forceRemoteRefresh?: boolean;
}): Promise<LicenseGateStatus> {
  const installationId = db.getOrCreateInstallationId();
  const activeSerial = db.getActiveLicenseSerial();
  const remoteServerUrl = resolveRemoteLicenseServerUrl();
  const superuserConfigured = isLicenseSuperuserConfigured();
  const gateSuspended = isLicenseGateSuspended();
  const checkedAt = new Date().toISOString();

  const baseMeta = {
    installationId,
    gateSuspended,
    hasActiveSerial: Boolean(activeSerial),
    activeSerialMasked: activeSerial ? maskSerialKey(activeSerial) : undefined,
    remoteServerConfigured: Boolean(remoteServerUrl),
    superuserConfigured,
    checkedAt,
  };

  if (!activeSerial) {
    if (gateSuspended) {
      return {
        ...baseMeta,
        valid: true,
        message: 'Verifica seriale temporaneamente sospesa (modalità progettazione).',
        license: null,
      };
    }
    return {
      ...baseMeta,
      valid: false,
      reason: 'missing',
      message: 'Inserisci un codice seriale valido per attivare e accedere al gestionale.',
      license: null,
    };
  }

  if (remoteServerUrl) {
    const nowMs = Date.now();
    if (
      !options?.forceRemoteRefresh &&
      remoteVerifyCache &&
      remoteVerifyCache.serialKey === activeSerial &&
      remoteVerifyCache.installationId === installationId &&
      nowMs < remoteVerifyCache.expiresAtMs
    ) {
      const cached = { ...remoteVerifyCache.status, gateSuspended, checkedAt };
      if (gateSuspended && !cached.valid) {
        return {
          ...cached,
          valid: true,
          message: 'Verifica seriale temporaneamente sospesa (modalità progettazione).',
        };
      }
      return cached;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const resp = await fetch(`${remoteServerUrl}/api/licenses/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serialKey: activeSerial,
            installationId,
            label: os.hostname() || 'Postazione',
          }),
          signal: controller.signal,
        });
        const payload = (await resp.json()) as {
          valid?: boolean;
          reason?: LicenseGateStatus['reason'];
          message?: string;
          license?: ActiveLicenseSummary | null;
        };
        const rawValid = Boolean(resp.ok && payload.valid);
        const status: LicenseGateStatus = {
          ...baseMeta,
          valid: rawValid || gateSuspended,
          reason: rawValid ? undefined : payload.reason,
          message:
            !rawValid && gateSuspended
              ? 'Verifica seriale temporaneamente sospesa (modalità progettazione).'
              : payload.message,
          license: payload.license ?? null,
        };
        remoteVerifyCache = {
          serialKey: activeSerial,
          installationId,
          status: { ...status, valid: rawValid },
          expiresAtMs: nowMs + REMOTE_VERIFY_CACHE_TTL_MS,
        };
        return status;
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return {
        ...baseMeta,
        valid: gateSuspended,
        reason: gateSuspended ? undefined : 'remote_error',
        message: gateSuspended
          ? 'Verifica seriale temporaneamente sospesa (modalità progettazione).'
          : 'Impossibile verificare la licenza con il server centrale. Controlla la connessione.',
        license: null,
      };
    }
  }

  const record = db.findLicenseBySerial(activeSerial);
  const evaluation = evaluateLicenseRecordForInstallation(record, installationId, {
    bindIfAllowed: false,
  });

  if (!evaluation.valid && gateSuspended) {
    return {
      ...baseMeta,
      valid: true,
      reason: evaluation.reason,
      message: 'Verifica seriale temporaneamente sospesa (modalità progettazione).',
      license: evaluation.summary ?? null,
    };
  }

  return {
    ...baseMeta,
    valid: evaluation.valid,
    reason: evaluation.reason,
    message: evaluation.message,
    license: evaluation.summary ?? null,
  };
}

export async function activateLicenseOnThisInstallation(
  rawSerialKey: string,
  label?: string
): Promise<LicenseGateStatus> {
  const normalized = normalizeSerialKey(rawSerialKey);
  const installationId = db.getOrCreateInstallationId();
  const remoteServerUrl = resolveRemoteLicenseServerUrl();
  const superuserConfigured = isLicenseSuperuserConfigured();
  const checkedAt = new Date().toISOString();

  if (!isValidSerialFormat(normalized)) {
    return {
      valid: false,
      reason: 'invalid_format',
      message: 'Formato seriale non valido. Usa il formato RSFT-XXXX-XXXX-XXXX-XXXX.',
      installationId,
      hasActiveSerial: Boolean(db.getActiveLicenseSerial()),
      activeSerialMasked: db.getActiveLicenseSerial()
        ? maskSerialKey(db.getActiveLicenseSerial())
        : undefined,
      license: null,
      remoteServerConfigured: Boolean(remoteServerUrl),
      superuserConfigured,
      checkedAt,
    };
  }

  if (remoteServerUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const resp = await fetch(`${remoteServerUrl}/api/licenses/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            serialKey: normalized,
            installationId,
            label: (label || os.hostname() || 'Postazione').trim().slice(0, 80),
          }),
          signal: controller.signal,
        });
        const payload = (await resp.json()) as {
          valid?: boolean;
          reason?: LicenseGateStatus['reason'];
          message?: string;
          license?: ActiveLicenseSummary | null;
        };
        if (resp.ok && payload.valid) {
          db.setActiveLicenseSerial(normalized);
          invalidateRemoteLicenseCache();
        }
        return {
          valid: Boolean(resp.ok && payload.valid),
          reason: payload.reason,
          message: payload.message,
          installationId,
          hasActiveSerial: Boolean(db.getActiveLicenseSerial()),
          activeSerialMasked: db.getActiveLicenseSerial()
            ? maskSerialKey(db.getActiveLicenseSerial())
            : undefined,
          license: payload.license ?? null,
          remoteServerConfigured: true,
          superuserConfigured,
          checkedAt,
        };
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      return {
        valid: false,
        reason: 'remote_error',
        message: 'Impossibile contattare il server centrale licenze per l’attivazione.',
        installationId,
        hasActiveSerial: Boolean(db.getActiveLicenseSerial()),
        activeSerialMasked: db.getActiveLicenseSerial()
          ? maskSerialKey(db.getActiveLicenseSerial())
          : undefined,
        license: null,
        remoteServerConfigured: true,
        superuserConfigured,
        checkedAt,
      };
    }
  }

  const record = db.findLicenseBySerial(normalized);
  const evaluation = evaluateLicenseRecordForInstallation(record, installationId, {
    bindIfAllowed: true,
    label,
  });

  if (evaluation.valid && evaluation.updatedRecord) {
    db.upsertLicense(evaluation.updatedRecord);
    db.setActiveLicenseSerial(normalized);
  }

  return {
    valid: evaluation.valid,
    reason: evaluation.reason,
    message: evaluation.message,
    installationId,
    hasActiveSerial: Boolean(db.getActiveLicenseSerial()),
    activeSerialMasked: db.getActiveLicenseSerial()
      ? maskSerialKey(db.getActiveLicenseSerial())
      : undefined,
    license: evaluation.summary ?? null,
    remoteServerConfigured: false,
    superuserConfigured,
    checkedAt,
  };
}

export interface CreateLicenseInput {
  customerName: string;
  customerCompany?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerVat?: string;
  plan?: LicensePlan;
  status?: LicenseStatus;
  maxActivations?: number;
  expiresAt?: string;
  notes?: string;
  customSerialKey?: string;
  createdBy?: string;
}

export function createNewLicenseRecord(input: CreateLicenseInput): LicenseRecord {
  const customerName = sanitizeSafeDatabaseText(input.customerName || '', {
    multiline: false,
    strictTicketMode: false,
  })
    .trim()
    .slice(0, 140);

  if (customerName.length < 2) {
    throw new Error('Inserisci il nome o la ragione sociale dell’utente intestatario.');
  }

  let serialKey = '';
  if (typeof input.customSerialKey === 'string' && input.customSerialKey.trim()) {
    const candidate = normalizeSerialKey(input.customSerialKey);
    if (!isValidSerialFormat(candidate)) {
      throw new Error('Formato seriale personalizzato non valido (usa RSFT-XXXX-XXXX-XXXX-XXXX).');
    }
    serialKey = candidate;
  } else {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = generateSignedSerialKey();
      if (!db.findLicenseBySerial(candidate)) {
        serialKey = candidate;
        break;
      }
    }
    if (!serialKey) {
      throw new Error('Impossibile generare un seriale univoco. Riprova.');
    }
  }

  if (db.findLicenseBySerial(serialKey)) {
    throw new Error('Questo codice seriale è già presente nel registro licenze.');
  }

  const nowIso = new Date().toISOString();
  const cleanExpiry = input.expiresAt ? sanitizeIsoDateInput(input.expiresAt) : '';
  const maxActivations = Math.max(
    1,
    Math.min(100, Math.round(Number(input.maxActivations) || 1))
  );

  const record: LicenseRecord = {
    id: `lic_${crypto.randomBytes(8).toString('hex')}`,
    serialKey,
    customerName,
    customerCompany:
      sanitizeSafeDatabaseText(input.customerCompany || '', { multiline: false }).trim().slice(0, 140) ||
      undefined,
    customerEmail:
      sanitizeSafeDatabaseText(input.customerEmail || '', { multiline: false }).trim().slice(0, 160) ||
      undefined,
    customerPhone:
      sanitizeSafeDatabaseText(input.customerPhone || '', { multiline: false }).trim().slice(0, 60) ||
      undefined,
    customerVat:
      sanitizeSafeDatabaseText(input.customerVat || '', { multiline: false }).trim().slice(0, 40) ||
      undefined,
    plan: normalizeLicensePlan(input.plan),
    status: normalizeLicenseStatus(input.status),
    maxActivations,
    boundInstallations: [],
    issuedAt: nowIso,
    expiresAt: cleanExpiry || undefined,
    notes:
      sanitizeSafeDatabaseText(input.notes || '', { multiline: true }).trim().slice(0, 1000) ||
      undefined,
    createdBy: (input.createdBy || 'Amministratore').trim().slice(0, 100),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return db.upsertLicense(record);
}

export function updateExistingLicenseRecord(
  existing: LicenseRecord,
  patch: Partial<CreateLicenseInput>
): LicenseRecord {
  const customerName =
    patch.customerName !== undefined
      ? sanitizeSafeDatabaseText(patch.customerName, { multiline: false }).trim().slice(0, 140)
      : existing.customerName;
  if (customerName.length < 2) {
    throw new Error('Inserisci il nome o la ragione sociale dell’utente intestatario.');
  }

  const cleanExpiry =
    patch.expiresAt !== undefined
      ? patch.expiresAt.trim()
        ? sanitizeIsoDateInput(patch.expiresAt)
        : undefined
      : existing.expiresAt;

  const updated: LicenseRecord = {
    ...existing,
    customerName,
    customerCompany:
      patch.customerCompany !== undefined
        ? sanitizeSafeDatabaseText(patch.customerCompany, { multiline: false }).trim().slice(0, 140) ||
          undefined
        : existing.customerCompany,
    customerEmail:
      patch.customerEmail !== undefined
        ? sanitizeSafeDatabaseText(patch.customerEmail, { multiline: false }).trim().slice(0, 160) ||
          undefined
        : existing.customerEmail,
    customerPhone:
      patch.customerPhone !== undefined
        ? sanitizeSafeDatabaseText(patch.customerPhone, { multiline: false }).trim().slice(0, 60) ||
          undefined
        : existing.customerPhone,
    customerVat:
      patch.customerVat !== undefined
        ? sanitizeSafeDatabaseText(patch.customerVat, { multiline: false }).trim().slice(0, 40) ||
          undefined
        : existing.customerVat,
    plan: patch.plan !== undefined ? normalizeLicensePlan(patch.plan) : existing.plan,
    status: patch.status !== undefined ? normalizeLicenseStatus(patch.status) : existing.status,
    maxActivations:
      patch.maxActivations !== undefined
        ? Math.max(1, Math.min(100, Math.round(Number(patch.maxActivations) || 1)))
        : existing.maxActivations,
    expiresAt: cleanExpiry,
    notes:
      patch.notes !== undefined
        ? sanitizeSafeDatabaseText(patch.notes, { multiline: true }).trim().slice(0, 1000) ||
          undefined
        : existing.notes,
    updatedAt: new Date().toISOString(),
  };

  return db.upsertLicense(updated);
}

/**
 * Authenticates the sole programmer superuser allowed to manage commercial licenses.
 * Shop operators (including shop admins) are never permitted here.
 */
export function authenticateLicenseSuperuser(
  username: string,
  password: string
): { token: string; username: string; displayName: string; envLocked: boolean } | null {
  if (typeof username !== 'string' || typeof password !== 'string' || !password) {
    return null;
  }
  const expectedUsername = getLicenseSuperuserUsername();
  const providedUsername = username.trim().toLowerCase();
  if (!timingSafeTextEqual(providedUsername, expectedUsername)) {
    return null;
  }

  const envPassword = getEnvLicenseSuperuserPassword();
  let matched = false;
  if (envPassword.length > 0) {
    matched = timingSafeTextEqual(password, envPassword);
  } else {
    const storedHash = db.getLicenseSuperuserHash();
    if (storedHash.length > 0) {
      matched = verifyPassword(password, storedHash);
    }
  }

  if (!matched) return null;

  const token = signSessionToken({
    operatorId: LICENSE_SUPERUSER_OPERATOR_ID,
    username: expectedUsername,
    displayName: 'Superuser Licenze',
    role: 'admin',
  });
  return {
    token,
    username: expectedUsername,
    displayName: 'Superuser Licenze',
    envLocked: envPassword.length > 0,
  };
}

/**
 * One-time bootstrap claim for fresh deployments when LICENSE_SUPERUSER_PASSWORD is not set
 * and no scrypt hash has been saved in SQLite yet. Locks permanently once configured.
 */
export function setupInitialLicenseSuperuser(
  username: string,
  password: string
): { token: string; username: string; displayName: string; envLocked: boolean } {
  if (isLicenseSuperuserConfigured()) {
    throw new Error('Account superuser già configurato.');
  }
  const expectedUsername = getLicenseSuperuserUsername();
  const providedUsername = (username || '').trim().toLowerCase();
  if (providedUsername !== expectedUsername) {
    throw new Error(`Nome utente non valido. Usa "${expectedUsername}".`);
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('La password superuser deve contenere almeno 8 caratteri.');
  }
  const hash = hashPassword(password);
  db.setLicenseSuperuserHash(hash);

  const token = signSessionToken({
    operatorId: LICENSE_SUPERUSER_OPERATOR_ID,
    username: expectedUsername,
    displayName: 'Superuser Licenze',
    role: 'admin',
  });
  return {
    token,
    username: expectedUsername,
    displayName: 'Superuser Licenze',
    envLocked: false,
  };
}

/**
 * Allows the authenticated superuser to rotate the DB-stored password (unless overridden by env var).
 */
export function rotateLicenseSuperuserPassword(
  currentPassword: string,
  newPassword: string
): void {
  if (isLicenseSuperuserEnvLocked()) {
    throw new Error(
      'La password superuser è gestita tramite variabile ambiente LICENSE_SUPERUSER_PASSWORD sul server.'
    );
  }
  const storedHash = db.getLicenseSuperuserHash();
  if (!storedHash || !verifyPassword(currentPassword, storedHash)) {
    throw new Error('Password attuale non corretta.');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new Error('La nuova password deve contenere almeno 8 caratteri.');
  }
  db.setLicenseSuperuserHash(hashPassword(newPassword));
}

/**
 * Middleware strictly enforcing that ONLY the authenticated programmer superuser
 * can view, create, modify, suspend, revoke, unbind, delete, or deactivate licenses.
 * Shop operators (even with role === 'admin') are unconditionally blocked.
 */
export function requireLicenseManager(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticazione superuser richiesta.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const session = verifySessionToken(token);
  if (!session || session.operatorId !== LICENSE_SUPERUSER_OPERATOR_ID) {
    res.status(403).json({
      error: 'Accesso negato: la gestione licenze è riservata esclusivamente al programmatore.',
    });
    return;
  }

  req.operator = session;
  next();
}

/**
 * Middleware enforcing that this installation currently holds a valid, active,
 * non-expired, non-revoked license serial before accessing protected workspace APIs.
 */
export async function requireActiveLicense(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const status = await getLocalLicenseGateStatus();
  if (!status.valid) {
    res.status(403).json({
      error: status.message || 'Licenza software non attiva o non valida.',
      code: 'LICENSE_REQUIRED',
      licenseStatus: status,
    });
    return;
  }
  next();
}
