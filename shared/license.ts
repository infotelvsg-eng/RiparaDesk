import { diffItalianCalendarDays, getItalianDateInputValue } from './logic';
import type { LicensePlan, LicenseRecord, LicenseStatus } from './types';

export const LICENSE_SERIAL_PREFIX = 'RSFT';
export const LICENSE_SERIAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LICENSE_SERIAL_REGEX = /^RSFT-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

export const LICENSE_PLAN_OPTIONS: ReadonlyArray<{
  id: LicensePlan;
  label: string;
  badgeClass: string;
  defaultMaxActivations: number;
}> = [
  {
    id: 'trial',
    label: 'Prova (Trial)',
    badgeClass: 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300',
    defaultMaxActivations: 1,
  },
  {
    id: 'standard',
    label: 'Standard',
    badgeClass: 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
    defaultMaxActivations: 1,
  },
  {
    id: 'pro',
    label: 'Professionale',
    badgeClass: 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300',
    defaultMaxActivations: 3,
  },
  {
    id: 'enterprise',
    label: 'Multi-Sede / Enterprise',
    badgeClass: 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
    defaultMaxActivations: 10,
  },
];

export const LICENSE_STATUS_META: Record<
  LicenseStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  attivo: {
    label: 'Attiva',
    badgeClass:
      'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  sospeso: {
    label: 'Sospesa',
    badgeClass:
      'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  revocato: {
    label: 'Revocata',
    badgeClass:
      'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300',
    dotClass: 'bg-red-500',
  },
  scaduto: {
    label: 'Scaduta',
    badgeClass:
      'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
    dotClass: 'bg-slate-400',
  },
};

export function normalizeLicensePlan(raw: unknown): LicensePlan {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (v === 'trial' || v === 'standard' || v === 'pro' || v === 'enterprise') {
    return v;
  }
  return 'standard';
}

export function normalizeLicenseStatus(raw: unknown): LicenseStatus {
  const v = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (v === 'attivo' || v === 'sospeso' || v === 'revocato' || v === 'scaduto') {
    return v;
  }
  return 'attivo';
}

/**
 * Strips whitespace/hyphens and formats an uppercase serial key as RSFT-XXXX-XXXX-XXXX-XXXX.
 */
export function normalizeSerialKey(raw: string): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const body = cleaned.startsWith(LICENSE_SERIAL_PREFIX)
    ? cleaned.slice(LICENSE_SERIAL_PREFIX.length)
    : cleaned;
  const trimmed = body.slice(0, 16);
  const chunks: string[] = [LICENSE_SERIAL_PREFIX];
  for (let i = 0; i < trimmed.length; i += 4) {
    chunks.push(trimmed.slice(i, i + 4));
  }
  return chunks.join('-');
}

/**
 * Live input formatter for serial key fields so typing or pasting automatically inserts hyphens.
 */
export function formatSerialKeyInput(raw: string): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const chunks: string[] = [];
  for (let i = 0; i < Math.min(20, cleaned.length); i += 4) {
    chunks.push(cleaned.slice(i, i + 4));
  }
  return chunks.join('-');
}

export function isValidSerialFormat(serial: string): boolean {
  return LICENSE_SERIAL_REGEX.test(normalizeSerialKey(serial));
}

export function maskSerialKey(serial: string): string {
  const norm = normalizeSerialKey(serial);
  const parts = norm.split('-');
  if (parts.length !== 5) return '****';
  return `${parts[0]}-${parts[1]}-****-****-${parts[4]}`;
}

export function computeEffectiveLicenseStatus(
  record: Pick<LicenseRecord, 'status' | 'expiresAt'>,
  todayIso = getItalianDateInputValue(new Date())
): LicenseStatus {
  if (record.status === 'revocato') return 'revocato';
  if (record.status === 'sospeso') return 'sospeso';
  const exp = (record.expiresAt || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
    const diff = diffItalianCalendarDays(todayIso, exp);
    if (diff < 0) return 'scaduto';
  }
  return record.status === 'scaduto' ? 'scaduto' : 'attivo';
}

export function getLicenseDaysRemaining(
  expiresAt?: string,
  todayIso = getItalianDateInputValue(new Date())
): number | null {
  const exp = (expiresAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) return null;
  return diffItalianCalendarDays(todayIso, exp);
}

export function getLicensePlanLabel(plan: LicensePlan): string {
  return LICENSE_PLAN_OPTIONS.find((p) => p.id === plan)?.label || 'Standard';
}

export function formatLicenseDeliveryMessage(record: LicenseRecord, appName = 'RiparaSoft'): string {
  const planLabel = getLicensePlanLabel(record.plan);
  const expiryLine = record.expiresAt
    ? `• Scadenza licenza: ${record.expiresAt.split('-').reverse().join('/')}`
    : '• Durata: Licenza a vita (senza scadenza)';
  const companyLine = record.customerCompany?.trim()
    ? ` (${record.customerCompany.trim()})`
    : '';
  return [
    `Gentile ${record.customerName}${companyLine},`,
    `ecco i dettagli della sua licenza ${appName}:`,
    '',
    `• Codice Seriale: ${record.serialKey}`,
    `• Piano: ${planLabel}`,
    `• Postazioni consentite: ${record.maxActivations}`,
    expiryLine,
    '',
    `Per attivare il gestionale, inserisca il codice seriale nella schermata di attivazione all'avvio dell'app.`,
  ].join('\n');
}

function escapeCsvCellSafe(value: string | number | undefined): string {
  const raw = String(value ?? '');
  // Neutralize spreadsheet formula injection characters
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (safe.includes(';') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportLicensesToCsv(licenses: LicenseRecord[], todayIso = getItalianDateInputValue(new Date())): string {
  const headers = [
    'Seriale',
    'Stato',
    'Piano',
    'Intestatario',
    'Azienda / Negozio',
    'Email',
    'Telefono',
    'P.IVA / C.F.',
    'Postazioni Attive',
    'Postazioni Max',
    'Data Emissione',
    'Prima Attivazione',
    'Scadenza',
    'Note',
  ];
  const rows = licenses.map((lic) => {
    const effStatus = computeEffectiveLicenseStatus(lic, todayIso);
    return [
      lic.serialKey,
      LICENSE_STATUS_META[effStatus].label,
      getLicensePlanLabel(lic.plan),
      lic.customerName,
      lic.customerCompany || '',
      lic.customerEmail || '',
      lic.customerPhone || '',
      lic.customerVat || '',
      lic.boundInstallations.length,
      lic.maxActivations,
      lic.issuedAt.slice(0, 10),
      lic.activatedAt ? lic.activatedAt.slice(0, 10) : '',
      lic.expiresAt || 'A vita',
      lic.notes || '',
    ]
      .map(escapeCsvCellSafe)
      .join(';');
  });
  return '\uFEFF' + [headers.map(escapeCsvCellSafe).join(';'), ...rows].join('\r\n');
}
