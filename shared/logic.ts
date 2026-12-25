import type {
  AestheticCondition,
  Appointment,
  AppointmentStatus,
  AutoBackupFrequency,
  AutoBackupSettings,
  ColumnConfig,
  Customer,
  CustomerFieldConfig,
  CustomerFieldInputType,
  DeviceChecklist,
  OperationLogEntry,
  OperationLogType,
  Operator,
  PrintOrientation,
  PrintPaperFormat,
  PrintProfileConfig,
  PrintProfileKey,
  PrintSettingsConfig,
  QuoteColumnConfig,
  QuoteColumnKey,
  ReceiptConditionItem,
  ReceiptConditionScope,
  Reminder,
  RepairCostItem,
  RepairTicket,
  ShopSettings,
  SparePart,
  SparePartStatus,
  StatusConfig,
  StatusHistoryEntry,
  UsedPurchasePaymentMethod,
  UsedValuationLink,
  WhatsAppTemplate,
} from './types';

const EMAIL_FORMAT_REGEX = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/;

export function normalizeEmailAddress(value: string): string {
  return value.trim().toLocaleLowerCase('it-IT');
}

export function isValidEmailFormat(value: string): boolean {
  const normalized = normalizeEmailAddress(value);
  if (!normalized) return true;
  return EMAIL_FORMAT_REGEX.test(normalized);
}

export const DEFAULT_SHOP_OPENING_HOURS =
  'Siamo aperti dal lunedì al sabato dalle ore 9 alle ore 13 e dalle ore 16 alle ore 20';

const SAFE_IMAGE_DATA_URL_REGEX = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_INTERNAL_IMAGE_MEDIA_URL_REGEX = /^\/api\/media\/[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif)$/;
const SAFE_INTERNAL_PNG_MEDIA_URL_REGEX = /^\/api\/media\/[a-f0-9]{32}\.png$/;
const SAFE_INTERNAL_ANY_MEDIA_URL_REGEX = /^\/api\/media\/[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf)$/;
const MAX_SHOP_LOGO_DATA_URL_LENGTH = 1_500_000;

export function isInternalMediaUrl(value: unknown): value is string {
  return typeof value === 'string' && SAFE_INTERNAL_ANY_MEDIA_URL_REGEX.test(value.trim());
}

export function extractMediaFileExtension(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const dataMatch = /^data:(image\/(jpeg|jpg|png|webp|gif)|application\/pdf);base64,/i.exec(trimmed);
  if (dataMatch) {
    if (dataMatch[1].toLowerCase() === 'application/pdf') return 'pdf';
    const rawExt = (dataMatch[2] || 'jpg').toLowerCase();
    return rawExt === 'jpeg' ? 'jpg' : rawExt;
  }
  const mediaMatch = /^\/api\/media\/[a-f0-9]{32}\.(png|jpg|jpeg|webp|gif|pdf)$/i.exec(trimmed);
  if (mediaMatch) {
    const rawExt = mediaMatch[1].toLowerCase();
    return rawExt === 'jpeg' ? 'jpg' : rawExt;
  }
  return null;
}

export function sanitizeShopLogoDataUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SHOP_LOGO_DATA_URL_LENGTH) return '';
  if (SAFE_INTERNAL_IMAGE_MEDIA_URL_REGEX.test(trimmed)) return trimmed;
  return SAFE_IMAGE_DATA_URL_REGEX.test(trimmed) ? trimmed : '';
}

export const IMEI_MAX_LENGTH = 15;

export const DEFAULT_DEVICE_TYPES: string[] = [
  'SMARTPHONE',
  'TABLET',
  'PC PORTATILE',
  'PC FISSO',
  'SMARTWATCH',
  'CONSOLE',
  'AURICOLARI',
  'MONOPATTINO',
  'ALTRO',
];

export const DEFAULT_DEVICE_BRANDS: string[] = [
  'APPLE',
  'SAMSUNG',
  'XIAOMI',
  'OPPO',
  'HONOR',
  'MOTOROLA',
  'GOOGLE',
  'HUAWEI',
  'REALME',
  'ONEPLUS',
  'NOTHING',
  'SONY',
  'ASUS',
  'NOKIA',
];

export const DEFAULT_QUICK_FAULTS: string[] = [
  'DISPLAY ROTTO',
  'BATTERIA ESAUSTA',
  'CONNETTORE DI RICARICA',
  'NON SI ACCENDE',
  'DANNO DA LIQUIDI',
  'VETRO POSTERIORE ROTTO',
  'FOTOCAMERA NON FUNZIONANTE',
  'MICROFONO / ALTOPARLANTE',
  'PROBLEMA SOFTWARE',
  'RECUPERO DATI',
];

export const DEFAULT_REPAIR_PART_PRESETS: string[] = [
  'DISPLAY OLED',
  'DISPLAY LCD',
  'BATTERIA',
  'CONNETTORE DI RICARICA',
  'VETRO POSTERIORE',
  'FOTOCAMERA POSTERIORE',
  'FOTOCAMERA ANTERIORE',
  'ALTOPARLANTE / EARPIECE',
  'MICROFONO',
  'TASTO POWER / VOLUME',
  'SCOCCA / FRAME',
  'MANODOPERA',
  'PULIZIA / DIAGNOSI',
  'PELLICOLA PROTETTIVA',
];

export const DEFAULT_SPARE_CATEGORIES: string[] = [
  'SCHERMO',
  'BATTERIA',
  'CONNETTORE RICARICA',
  'FOTOCAMERA',
  'SCOCCA / BACKCOVER',
  'ALTOPARLANTE / MICROFONO',
  'ALTRO',
];

export const DEFAULT_SPARE_QUALITIES: string[] = [
  'ORIGINALE',
  'OEM',
  'COMPATIBILE AAA',
  'RIGENERATO',
];

export function normalizePresetList(items: unknown, defaults: string[]): string[] {
  if (!Array.isArray(items)) {
    return [...defaults];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

export function normalizeHiddenPresets(hiddenItems: unknown, allItems: string[]): string[] {
  if (!Array.isArray(hiddenItems)) return [];
  const validSet = new Set(normalizePresetList(allItems, []));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of hiddenItems) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    if (!clean || seen.has(clean) || !validSet.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
  }
  return result;
}

export function getVisiblePresets(allItems: string[], hiddenItems?: string[]): string[] {
  const normalizedAll = normalizePresetList(allItems, []);
  const hiddenSet = new Set(normalizeHiddenPresets(hiddenItems, normalizedAll));
  return normalizedAll.filter((item) => !hiddenSet.has(item));
}

export function filterPresetSuggestions(allItems: string[], query: string): string[] {
  const normalizedAll = normalizePresetList(allItems, []);
  const q = query.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
  if (!q) return normalizedAll;

  const startsWithMatches: string[] = [];
  const containsMatches: string[] = [];
  for (const item of normalizedAll) {
    if (item.startsWith(q)) {
      startsWithMatches.push(item);
    } else if (item.includes(q)) {
      containsMatches.push(item);
    }
  }
  return [...startsWithMatches, ...containsMatches];
}

export function normalizeDeviceTypes(types?: string[]): string[] {
  return normalizePresetList(types, DEFAULT_DEVICE_TYPES);
}

export function normalizeHiddenDeviceTypes(hiddenTypes: unknown, allTypes: string[]): string[] {
  return normalizeHiddenPresets(hiddenTypes, allTypes);
}

export function normalizeDeviceBrands(brands?: string[]): string[] {
  return normalizePresetList(brands, DEFAULT_DEVICE_BRANDS);
}

export function normalizeHiddenDeviceBrands(
  hiddenBrands: unknown,
  allBrands: string[]
): string[] {
  return normalizeHiddenPresets(hiddenBrands, allBrands);
}

export function getVisibleDeviceBrands(
  allBrands: string[],
  hiddenBrands?: string[]
): string[] {
  return getVisiblePresets(allBrands, hiddenBrands);
}

export function filterBrandSuggestions(allBrands: string[], query: string): string[] {
  return filterPresetSuggestions(allBrands, query);
}

export function normalizeDeviceModels(models?: unknown): string[] {
  if (!Array.isArray(models)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of models) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('it-IT');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function normalizeQuickFaults(faults?: string[]): string[] {
  return normalizePresetList(faults, DEFAULT_QUICK_FAULTS);
}

export function normalizeHiddenQuickFaults(hiddenFaults: unknown, allFaults: string[]): string[] {
  return normalizeHiddenPresets(hiddenFaults, allFaults);
}

export function normalizeRepairPartPresets(parts?: string[]): string[] {
  return normalizePresetList(parts, DEFAULT_REPAIR_PART_PRESETS);
}

export function normalizeHiddenRepairPartPresets(
  hiddenParts: unknown,
  allParts: string[]
): string[] {
  return normalizeHiddenPresets(hiddenParts, allParts);
}

export function normalizeSpareCategories(categories?: string[]): string[] {
  return normalizePresetList(categories, DEFAULT_SPARE_CATEGORIES);
}

export function normalizeHiddenSpareCategories(
  hiddenCategories: unknown,
  allCategories: string[]
): string[] {
  return normalizeHiddenPresets(hiddenCategories, allCategories);
}

export function normalizeSpareQualities(qualities?: string[]): string[] {
  return normalizePresetList(qualities, DEFAULT_SPARE_QUALITIES);
}

export function normalizeHiddenSpareQualities(
  hiddenQualities: unknown,
  allQualities: string[]
): string[] {
  return normalizeHiddenPresets(hiddenQualities, allQualities);
}

export const DEFAULT_QUOTE_COLUMNS: QuoteColumnConfig[] = [
  { key: 'category', label: 'Tipologia', visible: true, order: 0 },
  { key: 'brand', label: 'Marca', visible: true, order: 1 },
  { key: 'model', label: 'Modello', visible: true, order: 2 },
  { key: 'quality', label: 'Qualità', visible: true, order: 3 },
  { key: 'purchasePrice', label: 'Prezzo acquisto', visible: true, order: 4 },
  { key: 'laborCost', label: 'Manodopera', visible: true, order: 5 },
  { key: 'price', label: 'Prezzo finale', visible: true, order: 6 },
  { key: 'status', label: 'Stato', visible: true, order: 7 },
  { key: 'supplier', label: 'Fornitore', visible: false, order: 8 },
];

export function normalizeQuoteColumns(input: unknown): QuoteColumnConfig[] {
  const defaultByKey = new Map<QuoteColumnKey, QuoteColumnConfig>(
    DEFAULT_QUOTE_COLUMNS.map((col) => [col.key, col])
  );

  if (!Array.isArray(input) || input.length === 0) {
    return DEFAULT_QUOTE_COLUMNS.map((col) => ({ ...col }));
  }

  const seen = new Set<QuoteColumnKey>();
  const merged: QuoteColumnConfig[] = [];

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate = raw as Partial<QuoteColumnConfig>;
    if (typeof candidate.key !== 'string') continue;
    const key = candidate.key as QuoteColumnKey;
    const def = defaultByKey.get(key);
    if (!def || seen.has(key)) continue;
    seen.add(key);
    merged.push({
      key,
      label: def.label,
      visible: typeof candidate.visible === 'boolean' ? candidate.visible : def.visible,
      order:
        typeof candidate.order === 'number' && Number.isFinite(candidate.order)
          ? candidate.order
          : merged.length,
    });
  }

  for (const def of DEFAULT_QUOTE_COLUMNS) {
    if (!seen.has(def.key)) {
      merged.push({ ...def, order: merged.length + def.order + 100 });
    }
  }

  merged.sort((a, b) => a.order - b.order);
  const reindexed = merged.map((col, idx) => ({ ...col, order: idx }));
  if (!reindexed.some((col) => col.visible) && reindexed.length > 0) {
    reindexed[0].visible = true;
  }
  return reindexed;
}

export function parseIssueSegments(issueText: string): string[] {
  return issueText
    .split(',')
    .map((part) => part.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
}

export function hasQuickFaultSelected(issueText: string, fault: string): boolean {
  const target = fault.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
  if (!target) return false;
  return parseIssueSegments(issueText).some(
    (seg) => seg.toLocaleUpperCase('it-IT') === target
  );
}

export function toggleQuickFaultInIssue(issueText: string, fault: string): string {
  const cleanFault = fault.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
  if (!cleanFault) return issueText;
  const segments = parseIssueSegments(issueText);
  const existingIdx = segments.findIndex(
    (seg) => seg.toLocaleUpperCase('it-IT') === cleanFault
  );
  if (existingIdx >= 0) {
    return segments.filter((_, idx) => idx !== existingIdx).join(', ');
  }
  return [...segments, cleanFault].join(', ');
}

export function getLastIssueSegment(issueText: string): string {
  const lastComma = issueText.lastIndexOf(',');
  const tail = lastComma >= 0 ? issueText.slice(lastComma + 1) : issueText;
  return tail.trim();
}

export function applyFaultSuggestionToIssue(issueText: string, suggestion: string): string {
  const cleanSuggestion = suggestion.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
  if (!cleanSuggestion) return issueText;
  const lastComma = issueText.lastIndexOf(',');
  if (lastComma < 0) {
    return cleanSuggestion;
  }
  const prefixSegments = parseIssueSegments(issueText.slice(0, lastComma));
  const alreadyPresent = prefixSegments.some(
    (seg) => seg.toLocaleUpperCase('it-IT') === cleanSuggestion
  );
  if (alreadyPresent) {
    return prefixSegments.join(', ');
  }
  return [...prefixSegments, cleanSuggestion].join(', ');
}

export function getItalianDateInputValue(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : '';
}

export function sanitizeIsoDateInput(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function sanitizeEuroAmount(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num =
    typeof value === 'number'
      ? value
      : Number.parseFloat(String(value).replace(',', '.').trim());
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.round(num * 100) / 100;
}

export function getEffectiveRepairTotal(repair: RepairTicket): number {
  if (Array.isArray(repair.costItems) && repair.costItems.length > 0) {
    return calculateRepairTotals(
      repair.costItems,
      repair.vatRate,
      repair.pricesIncludeVat,
      repair.repairDiscount ?? 0
    ).totalGross;
  }
  return typeof repair.quoteAmount === 'number' && Number.isFinite(repair.quoteAmount) && repair.quoteAmount > 0
    ? repair.quoteAmount
    : 0;
}

export function sanitizeImeiOrSerial(value: string): string {
  return value.slice(0, IMEI_MAX_LENGTH);
}

export function sanitizeUnlockPattern(pattern: unknown): number[] {
  if (!Array.isArray(pattern)) return [];
  const seen = new Set<number>();
  const clean: number[] = [];
  for (const item of pattern) {
    const num = typeof item === 'number' ? item : Number.parseInt(String(item), 10);
    if (!Number.isInteger(num) || num < 1 || num > 9 || seen.has(num)) continue;
    seen.add(num);
    clean.push(num);
  }
  return clean;
}

export function formatUnlockPattern(pattern?: number[]): string {
  const clean = sanitizeUnlockPattern(pattern);
  return clean.length > 0 ? clean.join(' → ') : '';
}

export interface DuplicateCustomerMatch {
  baseFirstName: string;
  suggestedFirstName: string;
  occurrenceNumber: number;
  existingCount: number;
  matchedCustomers: Customer[];
}

function normalizePersonText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function stripDuplicateNameSuffix(firstName: string): string {
  return firstName
    .trim()
    .replace(/\s*\(\d+\)\s*$/, '')
    .trim();
}

function parseDuplicateNameIndex(firstName: string): number {
  const match = /\((\d+)\)\s*$/.exec(firstName.trim());
  if (!match) return 1;
  const num = Number.parseInt(match[1], 10);
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

export function findDuplicateCustomerName(
  customers: Customer[],
  lastName: string,
  firstName: string,
  excludeCustomerId?: string
): DuplicateCustomerMatch | null {
  const cleanLast = lastName.trim().replace(/\s+/g, ' ');
  const cleanFirst = firstName.trim().replace(/\s+/g, ' ');
  if (!cleanLast || !cleanFirst) return null;

  const normLast = normalizePersonText(cleanLast);
  const normFullFirst = normalizePersonText(cleanFirst);
  const baseFirst = stripDuplicateNameSuffix(cleanFirst);
  const normBaseFirst = normalizePersonText(baseFirst);
  if (!normBaseFirst) return null;

  const sameFamily = customers.filter((c) => {
    if (excludeCustomerId && c.id === excludeCustomerId) return false;
    return (
      normalizePersonText(c.lastName) === normLast &&
      normalizePersonText(stripDuplicateNameSuffix(c.firstName)) === normBaseFirst
    );
  });

  if (sameFamily.length === 0) return null;

  const hasExactDuplicate = sameFamily.some(
    (c) => normalizePersonText(c.firstName) === normFullFirst
  );
  if (!hasExactDuplicate) return null;

  let maxIndex = 1;
  for (const c of sameFamily) {
    const idx = parseDuplicateNameIndex(c.firstName);
    if (idx > maxIndex) maxIndex = idx;
  }

  const occurrenceNumber = Math.max(sameFamily.length + 1, maxIndex + 1);
  return {
    baseFirstName: baseFirst,
    suggestedFirstName: `${baseFirst} (${occurrenceNumber})`,
    occurrenceNumber,
    existingCount: sameFamily.length,
    matchedCustomers: sameFamily,
  };
}

/**
 * Finds existing customers matching live typed Cognome and/or Nome inputs.
 * Shared between Riquadro 01 (Accettazione e dati cliente) and Rubrica clienti
 * so live suggestions and highlights stay 100% consistent.
 */
export function findLiveCustomerMatches(
  customers: Customer[],
  typedLastName: string,
  typedFirstName: string,
  linkedCustomer?: Pick<Customer, 'id' | 'lastName' | 'firstName'> | null
): Customer[] {
  const typedLast = (typedLastName || '').trim().toLocaleLowerCase('it-IT');
  const typedFirst = (typedFirstName || '').trim().toLocaleLowerCase('it-IT');
  if (!typedLast && !typedFirst) return [];

  // If the currently recalled/edited customer still matches identically, don't suggest itself as a new match
  const linkedSameAsTyped =
    Boolean(linkedCustomer) &&
    (linkedCustomer?.lastName || '').trim().toLocaleLowerCase('it-IT') === typedLast &&
    (linkedCustomer?.firstName || '').trim().toLocaleLowerCase('it-IT') === typedFirst;

  const scored: { customer: Customer; rank: number }[] = [];
  for (const c of customers) {
    if (linkedSameAsTyped && linkedCustomer && c.id === linkedCustomer.id) continue;
    const cLast = (c.lastName || '').trim().toLocaleLowerCase('it-IT');
    const cFirst = (c.firstName || '').trim().toLocaleLowerCase('it-IT');

    if (typedLast && typedFirst) {
      if (cLast.includes(typedLast) && cFirst.includes(typedFirst)) {
        const rank =
          cLast.startsWith(typedLast) && cFirst.startsWith(typedFirst)
            ? 0
            : cLast.startsWith(typedLast) || cFirst.startsWith(typedFirst)
              ? 1
              : 2;
        scored.push({ customer: c, rank });
      }
    } else if (typedLast) {
      if (cLast.includes(typedLast)) {
        scored.push({ customer: c, rank: cLast.startsWith(typedLast) ? 0 : 1 });
      }
    } else if (typedFirst) {
      if (cFirst.includes(typedFirst)) {
        scored.push({ customer: c, rank: cFirst.startsWith(typedFirst) ? 0 : 1 });
      }
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const lastCmp = (a.customer.lastName || '').localeCompare(b.customer.lastName || '', 'it', {
      sensitivity: 'base',
    });
    if (lastCmp !== 0) return lastCmp;
    return (a.customer.firstName || '').localeCompare(b.customer.firstName || '', 'it', {
      sensitivity: 'base',
    });
  });

  return scored.map((s) => s.customer);
}

/**
 * Sorts customers alphabetically (Cognome, then Nome in Italian locale) and filters
 * by both "Cognome Nome" and "Nome Cognome", phone (with or without spaces), email, notes, and custom fields.
 */
export function sortAndFilterCustomersDirectory(
  customers: Customer[],
  rawQuery: string
): Customer[] {
  const sorted = [...customers].sort((a, b) => {
    const lastCmp = (a.lastName || '').localeCompare(b.lastName || '', 'it', {
      sensitivity: 'base',
    });
    if (lastCmp !== 0) return lastCmp;
    return (a.firstName || '').localeCompare(b.firstName || '', 'it', {
      sensitivity: 'base',
    });
  });

  const q = rawQuery.trim().toLocaleLowerCase('it-IT');
  if (!q) return sorted;

  const qDigits = q.replace(/\D/g, '');
  return sorted.filter((c) => {
    const customVals = c.customFields ? Object.values(c.customFields).join(' ') : '';
    const haystack = `${c.lastName || ''} ${c.firstName || ''} ${c.firstName || ''} ${
      c.lastName || ''
    } ${c.phone || ''} ${c.phone2 || ''} ${c.email || ''} ${c.notes || ''} ${customVals}`.toLocaleLowerCase(
      'it-IT'
    );
    if (haystack.includes(q)) return true;
    if (qDigits.length >= 3) {
      const phoneDigits = `${c.phone || ''}${c.phone2 || ''}`.replace(/\D/g, '');
      if (phoneDigits.includes(qDigits)) return true;
    }
    return false;
  });
}

const LEGACY_CHECKLIST_LABELS: { key: keyof DeviceChecklist; label: string }[] = [
  { key: 'schermo', label: 'Schermo' },
  { key: 'scocca', label: 'Scocca' },
  { key: 'fotocamera', label: 'Fotocamera' },
  { key: 'accensione', label: 'Accensione' },
];

const LEGACY_CONDITION_LABELS: Record<AestheticCondition, string> = {
  integro: 'Integro',
  graffiato: 'Graffiato',
  danneggiato: 'Danneggiato',
  non_funzionante: 'Non funzionante',
  non_testabile: 'Non testabile',
};

export function getEffectiveAestheticNotes(
  repair: Pick<RepairTicket, 'aestheticNotes' | 'checklist'>
): string {
  if (typeof repair.aestheticNotes === 'string') {
    return repair.aestheticNotes;
  }
  if (!repair.checklist) return '';
  const parts: string[] = [];
  for (const { key, label } of LEGACY_CHECKLIST_LABELS) {
    const item = repair.checklist[key];
    if (!item) continue;
    const note = item.note?.trim() || '';
    if (item.status !== 'integro' || note.length > 0) {
      const statusText = LEGACY_CONDITION_LABELS[item.status] || item.status;
      parts.push(note ? `${label}: ${statusText} (${note})` : `${label}: ${statusText}`);
    }
  }
  return parts.join(' · ');
}

export function hasAestheticDamageOrPhotos(
  repair: Pick<RepairTicket, 'aestheticNotes' | 'checklist' | 'aestheticPhotos'>
): boolean {
  if ((repair.aestheticPhotos?.length ?? 0) > 0) {
    return true;
  }
  return getEffectiveAestheticNotes(repair).trim().length > 0;
}

export interface TotalsBreakdown {
  subtotalNet: number;
  vatAmount: number;
  totalGross: number;
}

export interface RepairBillingSummary {
  totalQuantity: number;
  itemsGross: number;
  lineDiscountsTotal: number;
  itemsSubtotal: number;
  globalDiscount: number;
  totalAfterDiscount: number;
  depositAmount: number;
  totalToPay: number;
}

export function calculateCostItemSubtotal(
  item: Pick<RepairCostItem, 'quantity' | 'unitPrice' | 'discount'>
): number {
  const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
  const price = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
  const gross = qty * price;
  const discount =
    typeof item.discount === 'number' && Number.isFinite(item.discount) && item.discount > 0
      ? Math.min(gross, item.discount)
      : 0;
  return roundCurrency(Math.max(0, gross - discount));
}

export function calculateRepairBillingSummary(
  items: RepairCostItem[],
  globalDiscountInput?: number,
  depositAmountInput?: number
): RepairBillingSummary {
  let totalQuantity = 0;
  let itemsGross = 0;
  let lineDiscountsTotal = 0;
  let itemsSubtotal = 0;

  for (const item of items) {
    const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
    const price = Number.isFinite(item.unitPrice) && item.unitPrice >= 0 ? item.unitPrice : 0;
    const gross = roundCurrency(qty * price);
    const discount =
      typeof item.discount === 'number' && Number.isFinite(item.discount) && item.discount > 0
        ? roundCurrency(Math.min(gross, item.discount))
        : 0;
    const sub = roundCurrency(Math.max(0, gross - discount));

    totalQuantity += qty;
    itemsGross = roundCurrency(itemsGross + gross);
    lineDiscountsTotal = roundCurrency(lineDiscountsTotal + discount);
    itemsSubtotal = roundCurrency(itemsSubtotal + sub);
  }

  const globalDiscount =
    typeof globalDiscountInput === 'number' &&
    Number.isFinite(globalDiscountInput) &&
    globalDiscountInput > 0
      ? roundCurrency(globalDiscountInput)
      : 0;
  const totalAfterDiscount = roundCurrency(Math.max(0, itemsSubtotal - globalDiscount));
  const depositAmount =
    typeof depositAmountInput === 'number' &&
    Number.isFinite(depositAmountInput) &&
    depositAmountInput > 0
      ? roundCurrency(depositAmountInput)
      : 0;
  const totalToPay = roundCurrency(Math.max(0, totalAfterDiscount - depositAmount));

  return {
    totalQuantity,
    itemsGross,
    lineDiscountsTotal,
    itemsSubtotal,
    globalDiscount,
    totalAfterDiscount,
    depositAmount,
    totalToPay,
  };
}

export interface RepairListAmounts {
  quoteAmount: number | null;
  depositAmount: number;
  amountDue: number;
}

/**
 * Computes the three summary amounts displayed in Lista Riparazioni column 5:
 * - quoteAmount: explicit quoteAmount if provided, else totalAfterDiscount from costItems (or null if neither)
 * - depositAmount: deposit already paid (0 if not set)
 * - amountDue: remaining balance to pay (costItems totalToPay when items exist, else max(0, quote - deposit))
 */
export function getRepairListAmounts(repair: RepairTicket): RepairListAmounts {
  const hasCostItems = (repair.costItems ?? []).length > 0;
  const billing = calculateRepairBillingSummary(
    repair.costItems ?? [],
    repair.repairDiscount,
    repair.depositAmount
  );

  const explicitQuote =
    typeof repair.quoteAmount === 'number' &&
    Number.isFinite(repair.quoteAmount) &&
    repair.quoteAmount >= 0
      ? roundCurrency(repair.quoteAmount)
      : null;

  const quoteAmount =
    explicitQuote !== null ? explicitQuote : hasCostItems ? billing.totalAfterDiscount : null;

  const depositAmount = billing.depositAmount;
  const amountDue = hasCostItems
    ? billing.totalToPay
    : quoteAmount !== null
      ? roundCurrency(Math.max(0, quoteAmount - depositAmount))
      : 0;

  return {
    quoteAmount,
    depositAmount,
    amountDue,
  };
}

export function calculateRepairTotals(
  items: RepairCostItem[],
  vatRate: number,
  pricesIncludeVat = true,
  extraDiscount = 0
): TotalsBreakdown {
  const safeRate = Number.isFinite(vatRate) && vatRate >= 0 ? vatRate : 22;
  const itemsSum = items.reduce((acc, item) => acc + calculateCostItemSubtotal(item), 0);
  const safeExtraDiscount =
    Number.isFinite(extraDiscount) && extraDiscount > 0 ? extraDiscount : 0;
  const rawSum = Math.max(0, itemsSum - safeExtraDiscount);

  if (pricesIncludeVat) {
    const totalGross = roundCurrency(rawSum);
    const subtotalNet = roundCurrency(totalGross / (1 + safeRate / 100));
    const vatAmount = roundCurrency(totalGross - subtotalNet);
    return { subtotalNet, vatAmount, totalGross };
  }

  const subtotalNet = roundCurrency(rawSum);
  const vatAmount = roundCurrency(subtotalNet * (safeRate / 100));
  const totalGross = roundCurrency(subtotalNet + vatAmount);
  return { subtotalNet, vatAmount, totalGross };
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatEuro(value: number): string {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
  }).format(Number.isFinite(value) ? value : 0);
}

export function getItalianCalendarYear(date: Date = new Date()): number {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    year: 'numeric',
  }).format(date);
  const parsed = Number.parseInt(formatted, 10);
  return Number.isFinite(parsed) ? parsed : date.getFullYear();
}

export function formatTicketNumber(
  sequenceNumber: number,
  year = getItalianCalendarYear()
): string {
  const seq = Math.max(1, Math.floor(sequenceNumber));
  return `${seq}-${year}`;
}

export function parseAnnualTicketSequence(ticketNumber: string, year: number): number | null {
  const match = /^(\d+)-(\d{4})$/.exec(ticketNumber.trim());
  if (!match) return null;
  const seq = Number.parseInt(match[1], 10);
  const ticketYear = Number.parseInt(match[2], 10);
  if (!Number.isFinite(seq) || seq < 1 || ticketYear !== year) return null;
  return seq;
}

export function findLowestAvailableTicketSequence(
  repairs: ReadonlyArray<Pick<RepairTicket, 'ticketNumber'>>,
  year = getItalianCalendarYear(),
  extraTicketNumbers?: Iterable<string>
): number {
  const used = new Set<number>();
  for (const r of repairs) {
    const seq = parseAnnualTicketSequence(r.ticketNumber, year);
    if (seq !== null) {
      used.add(seq);
    }
  }
  if (extraTicketNumbers) {
    for (const rawTicketNumber of extraTicketNumbers) {
      const seq = parseAnnualTicketSequence(rawTicketNumber, year);
      if (seq !== null) {
        used.add(seq);
      }
    }
  }
  let candidate = 1;
  while (used.has(candidate)) {
    candidate += 1;
  }
  return candidate;
}

export function generateNextTicketNumber(
  repairs: ReadonlyArray<Pick<RepairTicket, 'ticketNumber'>>,
  year = getItalianCalendarYear(),
  _existingYearCounter?: number
): string {
  return formatTicketNumber(findLowestAvailableTicketSequence(repairs, year), year);
}

export function formatAcceptanceDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export type DeliveryUrgencyLevel = 'none' | 'ok' | 'soon' | 'today' | 'overdue';

export interface DeliveryUrgencyInfo {
  level: DeliveryUrgencyLevel;
  daysRemaining: number | null;
  label: string;
}

function parseIsoDateToUtcMs(isoDate: string | undefined): number | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

/**
 * Evaluates how close or past an estimated delivery date is relative to today (Europe/Rome).
 * Delivered tickets ('consegnato') return 'none' so they don't pulse or trigger overdue alerts.
 */
export function getDeliveryUrgencyInfo(
  estimatedDeliveryDate: string | undefined,
  statusId: string,
  todayIso = getItalianDateInputValue(new Date())
): DeliveryUrgencyInfo {
  if (statusId === 'consegnato') {
    return { level: 'none', daysRemaining: null, label: 'Dispositivo consegnato' };
  }
  const deliveryMs = parseIsoDateToUtcMs(estimatedDeliveryDate);
  const todayMs = parseIsoDateToUtcMs(todayIso);
  if (deliveryMs === null || todayMs === null) {
    return { level: 'none', daysRemaining: null, label: '' };
  }

  const daysRemaining = Math.round((deliveryMs - todayMs) / 86_400_000);
  if (daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    return {
      level: 'overdue',
      daysRemaining,
      label: `Consegna scaduta da ${overdueDays} ${overdueDays === 1 ? 'giorno' : 'giorni'} · Sollecito automatico attivo`,
    };
  }
  if (daysRemaining === 0) {
    return {
      level: 'today',
      daysRemaining: 0,
      label: 'Consegna prevista per oggi',
    };
  }
  if (daysRemaining <= 2) {
    return {
      level: 'soon',
      daysRemaining,
      label: `Consegna in scadenza tra ${daysRemaining} ${daysRemaining === 1 ? 'giorno' : 'giorni'}`,
    };
  }
  return {
    level: 'ok',
    daysRemaining,
    label: `Consegna prevista tra ${daysRemaining} giorni`,
  };
}

/**
 * Returns true when today's date is strictly greater than estimatedDeliveryDate
 * on a non-delivered repair ticket.
 */
export function isRepairDeliveryOverdue(
  repair: Pick<RepairTicket, 'estimatedDeliveryDate' | 'statusId'>,
  todayIso = getItalianDateInputValue(new Date())
): boolean {
  return getDeliveryUrgencyInfo(repair.estimatedDeliveryDate, repair.statusId, todayIso).level === 'overdue';
}

/**
 * Normalizes a scanned or typed barcode/ticket query:
 * - trims whitespace and optional Code 39 '*' wrappers
 * - converts scanner keyboard-layout hyphen substitutions (', /, _, –, —) to '-'
 */
export function normalizeTicketBarcodeQuery(raw: string): string {
  return (raw ?? '')
    .trim()
    .replace(/^\*+|\*+$/g, '')
    .replace(/['/_–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .toLowerCase();
}

/**
 * Extracts a canonical annual ticket key ("1-2026") from strings like
 * "1-2026", "0001-2026", "1'2026", "1/2026", or "*1-2026*".
 */
export function canonicalAnnualTicketKey(raw: string): string | null {
  const normalized = normalizeTicketBarcodeQuery(raw);
  const match = /^0*(\d+)-(\d{4})$/.exec(normalized);
  if (!match) return null;
  const seq = Number.parseInt(match[1], 10);
  if (!Number.isFinite(seq) || seq <= 0) return null;
  return `${seq}-${match[2]}`;
}

export function filterAndSortRepairs(
  repairs: RepairTicket[],
  options: {
    query: string;
    statusFilter: string;
    sortOrder: 'newest' | 'oldest';
  }
): RepairTicket[] {
  const rawQuery = options.query.trim();
  const q = rawQuery.toLowerCase();
  const normalizedBarcodeQ = normalizeTicketBarcodeQuery(rawQuery);
  const canonicalQueryTicket = canonicalAnnualTicketKey(rawQuery);
  const statusFilter = options.statusFilter;

  const byStatus = repairs.filter((repair) => {
    if (statusFilter && statusFilter !== 'all' && repair.statusId !== statusFilter) {
      return false;
    }
    return true;
  });

  const sortResults = (items: RepairTicket[]) =>
    items.sort((a, b) => {
      const timeA = Date.parse(a.createdAt) || 0;
      const timeB = Date.parse(b.createdAt) || 0;
      return options.sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
    });

  if (!q) {
    return sortResults([...byStatus]);
  }

  // When scanning or typing an exact full ticket barcode (e.g. "1-2026" or "1'2026"),
  // prefer exact ticket match so "1-2026" doesn't also return "11-2026" or "21-2026".
  if (canonicalQueryTicket) {
    const exactAnnualMatches = byStatus.filter(
      (repair) => canonicalAnnualTicketKey(repair.ticketNumber) === canonicalQueryTicket
    );
    if (exactAnnualMatches.length > 0) {
      return sortResults(exactAnnualMatches);
    }
  }

  const exactNormalizedTicketMatches = byStatus.filter(
    (repair) =>
      normalizedBarcodeQ.length > 0 &&
      normalizeTicketBarcodeQuery(repair.ticketNumber) === normalizedBarcodeQ
  );
  if (exactNormalizedTicketMatches.length > 0) {
    return sortResults(exactNormalizedTicketMatches);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const queryDigits = rawQuery.replace(/\D+/g, '');

  const filtered = byStatus.filter((repair) => {
    const ticketNormalized = normalizeTicketBarcodeQuery(repair.ticketNumber);
    const ticketCanonical = canonicalAnnualTicketKey(repair.ticketNumber) ?? '';
    const ticketDigitsOnly = ticketNormalized.replace(/-/g, '');
    const costTexts = (repair.costItems ?? []).map(
      (item) => `${item.description} ${item.type} ${item.unitPrice}`
    );
    const attachmentTexts = (repair.attachments ?? []).map((att) => att.name);
    const photoTexts = (repair.aestheticPhotos ?? []).map((ph) => ph.name);
    const historyTexts = (repair.statusHistory ?? []).map(
      (h) => `${h.note ?? ''} ${h.operatorName ?? ''}`
    );
    const logTexts = (repair.operationLog ?? []).map(
      (l) => `${l.title ?? ''} ${l.details ?? ''} ${l.operatorName ?? ''}`
    );

    const haystack = [
      repair.ticketNumber,
      ticketNormalized,
      ticketCanonical,
      ticketDigitsOnly,
      repair.customerFirstName,
      repair.customerLastName,
      `${repair.customerFirstName} ${repair.customerLastName}`,
      `${repair.customerLastName} ${repair.customerFirstName}`,
      repair.customerPhone,
      repair.customerPhone.replace(/\D+/g, ''),
      repair.customerPhone2 ?? '',
      (repair.customerPhone2 ?? '').replace(/\D+/g, ''),
      repair.customerEmail,
      repair.customerNotes ?? '',
      repair.deviceType ?? '',
      repair.brand,
      repair.model,
      `${repair.brand} ${repair.model}`,
      repair.imeiOrSerial,
      repair.unlockCode ?? '',
      repair.unlockPattern?.length ? formatUnlockPattern(repair.unlockPattern) : '',
      repair.deliveredAccessories ?? '',
      repair.reportedIssue,
      getEffectiveAestheticNotes(repair),
      repair.internalNotes,
      repair.repairNotes ?? '',
      repair.deliveryNotes ?? '',
      repair.attachmentNotes ?? '',
      repair.courtesyDeviceDetails ?? '',
      repair.courtesyAccessoriesDetails ?? '',
      repair.entryDate ?? '',
      repair.estimatedDeliveryDate ?? '',
      repair.assignedOperator ?? '',
      repair.urgent ? 'urgente' : '',
      repair.warranty90Days ? 'garanzia 90 giorni' : '',
      repair.warrantyPurchase ? 'garanzia acquisto' : '',
      repair.warrantyExternalManagement ? 'garanzia gestione esterna' : '',
      ...costTexts,
      ...attachmentTexts,
      ...photoTexts,
      ...historyTexts,
      ...logTexts,
    ]
      .join(' ')
      .toLowerCase();

    if (haystack.includes(q)) return true;
    if (normalizedBarcodeQ.length > 0 && haystack.includes(normalizedBarcodeQ)) return true;
    if (queryDigits.length >= 4 && haystack.includes(queryDigits)) return true;
    if (tokens.length > 1 && tokens.every((tok) => haystack.includes(tok))) return true;
    return false;
  });

  return sortResults(filtered);
}

export function countRepairsByStatus(
  repairs: RepairTicket[],
  statuses: StatusConfig[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const s of statuses) {
    counts[s.id] = 0;
  }
  for (const r of repairs) {
    counts[r.statusId] = (counts[r.statusId] ?? 0) + 1;
  }
  return counts;
}

export function appendStatusHistoryIfChanged(
  existingHistory: StatusHistoryEntry[],
  previousStatusId: string | null,
  nextStatusId: string,
  operatorName: string,
  nowIso = new Date().toISOString(),
  note?: string
): StatusHistoryEntry[] {
  if (previousStatusId === nextStatusId) {
    return existingHistory;
  }
  const entry: StatusHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fromStatusId: previousStatusId,
    toStatusId: nextStatusId,
    changedAt: nowIso,
    operatorName: operatorName || 'Operatore',
    note,
  };
  return [...existingHistory, entry];
}

export function normalizeItalianPhoneForWhatsApp(phone: string): string {
  const digitsOnly = phone.replace(/[^\d+]/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.startsWith('+')) {
    return digitsOnly.slice(1);
  }
  if (digitsOnly.startsWith('00')) {
    return digitsOnly.slice(2);
  }
  if (digitsOnly.startsWith('39') && digitsOnly.length >= 11) {
    return digitsOnly;
  }
  return `39${digitsOnly}`;
}

export type WhatsAppMessageKind = 'preventivo' | 'aggiornamento' | 'pronto';

export function resolveWhatsAppKindForStatus(
  status: Pick<StatusConfig, 'id' | 'label'>
): WhatsAppMessageKind {
  const idLower = status.id.trim().toLowerCase();
  const labelLower = status.label.trim().toLowerCase();
  if (idLower === 'pronto' || labelLower.includes('pronto')) {
    return 'pronto';
  }
  return 'aggiornamento';
}

export function buildWhatsAppMessage(
  repair: RepairTicket,
  statusLabel: string,
  shopName: string,
  kind: WhatsAppMessageKind
): string {
  const customerName = `${repair.customerFirstName} ${repair.customerLastName}`.trim() || 'Cliente';
  const device = `${repair.brand} ${repair.model}`.trim() || 'il suo dispositivo';
  const totals = calculateRepairTotals(repair.costItems, repair.vatRate, repair.pricesIncludeVat);
  const formattedTotal = formatEuro(totals.totalGross);

  switch (kind) {
    case 'preventivo':
      return `Gentile ${customerName}, da ${shopName} le inviamo il preventivo per la riparazione del suo ${device} (Scheda ${repair.ticketNumber}): totale ${formattedTotal} IVA inclusa. Ci faccia sapere se possiamo procedere con l'intervento.`;
    case 'aggiornamento':
      return `Gentile ${customerName}, aggiornamento da ${shopName} sulla scheda ${repair.ticketNumber} (${device}): lo stato attuale della lavorazione è "${statusLabel}". Restiamo a disposizione per qualsiasi informazione.`;
    case 'pronto':
      return `Gentile ${customerName}, il suo ${device} (Scheda ${repair.ticketNumber}) è pronto per il ritiro presso ${shopName}! Importo totale: ${formattedTotal} IVA inclusa. La aspettiamo in negozio.`;
  }
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const normalized = normalizeItalianPhoneForWhatsApp(phone);
  if (!normalized || normalized.length < 7) {
    return null;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function getSortedVisibleStatuses(statuses: StatusConfig[]): StatusConfig[] {
  return [...statuses]
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);
}

export function getSortedVisibleColumns(columns: ColumnConfig[]): ColumnConfig[] {
  return [...columns]
    .filter((c) => c.visible)
    .sort((a, b) => a.order - b.order);
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplate[] = [
  {
    id: 'wa_accettazione',
    title: 'Conferma accettazione',
    body: 'Gentile {cliente}, confermiamo la presa in carico del suo dispositivo {dispositivo} (Scheda {scheda}) presso {negozio}. La aggiorneremo appena la lavorazione sarà completata.',
  },
  {
    id: 'wa_preventivo',
    title: 'Preventivo pronto',
    body: 'Gentile {cliente}, il preventivo per la scheda {scheda} ({dispositivo}) è di {totale}. Ci confermi gentilmente se possiamo procedere con la riparazione.',
  },
  {
    id: 'wa_attesa_ricambio',
    title: 'Attesa ricambio',
    body: 'Gentile {cliente}, per la scheda {scheda} ({dispositivo}) stiamo attendendo l’arrivo del ricambio necessario. La ricontatteremo appena il dispositivo sarà pronto.',
  },
  {
    id: 'wa_pronto_ritiro',
    title: 'Pronto per il ritiro',
    body: 'Gentile {cliente}, il suo dispositivo {dispositivo} (Scheda {scheda}) è pronto per il ritiro presso {negozio}! Totale da saldare: {totale}. La aspettiamo in negozio.',
  },
  {
    id: 'wa_info_sblocco',
    title: 'Richiesta informazioni / sblocco',
    body: 'Gentile {cliente}, per completare il collaudo della scheda {scheda} ({dispositivo}) avremmo bisogno del codice di sblocco o di una sua conferma. Grazie, {negozio}.',
  },
];

export function normalizeWhatsAppTemplates(input?: unknown): WhatsAppTemplate[] {
  if (!Array.isArray(input)) {
    return DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t }));
  }
  const seen = new Set<string>();
  const result: WhatsAppTemplate[] = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i] as Partial<WhatsAppTemplate> | null;
    if (!item || typeof item !== 'object') continue;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const body = typeof item.body === 'string' ? item.body.trim() : '';
    if (!title || !body) continue;
    const rawId = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `wa_tpl_${i + 1}`;
    if (seen.has(rawId)) continue;
    seen.add(rawId);
    result.push({ id: rawId, title: title.slice(0, 80), body: body.slice(0, 1200) });
    if (result.length >= 30) break;
  }
  return result.length > 0 ? result : DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t }));
}

export function interpolateWhatsAppTemplate(
  templateBody: string,
  context: {
    repair: RepairTicket;
    shopName: string;
    totalFormatted: string;
    deliveryFormatted: string;
  }
): string {
  const { repair, shopName, totalFormatted, deliveryFormatted } = context;
  const customerName =
    `${repair.customerFirstName} ${repair.customerLastName}`.trim() || 'Cliente';
  const device =
    `${repair.brand} ${repair.model}`.trim() ||
    (repair.deviceType || '').trim() ||
    'dispositivo';

  return templateBody
    .replace(/\{cliente\}/gi, customerName)
    .replace(/\{scheda\}/gi, repair.ticketNumber || '—')
    .replace(/\{dispositivo\}/gi, device)
    .replace(/\{totale\}/gi, totalFormatted)
    .replace(/\{consegna\}/gi, deliveryFormatted)
    .replace(/\{negozio\}/gi, shopName || 'Centro Assistenza');
}

export function isAllowedOperationLogType(type: OperationLogType): boolean {
  return type === 'stato' || type === 'whatsapp';
}

export function getEffectiveOperationLog(
  repair: RepairTicket,
  statuses: StatusConfig[]
): OperationLogEntry[] {
  if (Array.isArray(repair.operationLog) && repair.operationLog.length > 0) {
    return repair.operationLog
      .filter((entry) => isAllowedOperationLogType(entry.type))
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }
  const statusMap = new Map(statuses.map((s) => [s.id, s.label]));
  const entries: OperationLogEntry[] = [];
  for (const h of repair.statusHistory ?? []) {
    if (!h.fromStatusId) continue;
    const fromLabel = statusMap.get(h.fromStatusId) || h.fromStatusId;
    const toLabel = statusMap.get(h.toStatusId) || h.toStatusId;
    entries.push({
      id: `op_hist_${h.id}`,
      type: 'stato',
      title: `Stato aggiornato: ${toLabel}`,
      details: `Da «${fromLabel}» a «${toLabel}»`,
      timestamp: h.changedAt,
      operatorName: h.operatorName || 'Operatore',
    });
  }
  return entries.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

function normalizeTimeHHMM(raw: string | undefined): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec((raw || '').trim());
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return '';
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function addDaysToIsoDate(isoDate: string, days: number): string {
  const [y, mo, d] = isoDate.split('-').map(Number);
  if (![y, mo, d].every(Number.isFinite)) return isoDate;
  const dt = new Date(Date.UTC(y, mo - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getTimeZoneOffsetForLocalDateTime(
  isoDate: string,
  timeHHMM: string,
  timeZone = 'Europe/Rome'
): string {
  const [y, mo, d] = isoDate.split('-').map(Number);
  const [h, mi] = timeHHMM.split(':').map(Number);
  if (![y, mo, d, h, mi].every(Number.isFinite)) {
    return '+01:00';
  }
  const utcGuessMs = Date.UTC(y, mo - 1, d, h, mi, 0);

  const computeOffsetMinutes = (instantMs: number): number => {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(instantMs));
    const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const tzAsUtcMs = Date.UTC(
      getPart('year'),
      getPart('month') - 1,
      getPart('day'),
      getPart('hour'),
      getPart('minute'),
      getPart('second')
    );
    return Math.round((tzAsUtcMs - instantMs) / 60_000);
  };

  const firstPass = computeOffsetMinutes(utcGuessMs);
  const offsetMinutes = computeOffsetMinutes(utcGuessMs - firstPass * 60_000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const offH = String(Math.floor(abs / 60)).padStart(2, '0');
  const offM = String(abs % 60).padStart(2, '0');
  return `${sign}${offH}:${offM}`;
}

export function buildGoogleCalendarEventPayload(appointment: Appointment, shopName: string) {
  const timeZone = 'Europe/Rome';
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test((appointment.date || '').trim())
    ? appointment.date.trim()
    : getItalianDateInputValue(new Date());

  // Parse timeSlot like "10:00 - 10:30" or "9:00"
  const parts = (appointment.timeSlot || '').split('-').map((p) => p.trim());
  const startTime = normalizeTimeHHMM(parts[0]) || '09:00';
  let endTime = normalizeTimeHHMM(parts[1]);
  let endDate = safeDate;

  const [startH, startM] = startTime.split(':').map(Number);
  const startTotalMinutes = startH * 60 + startM;

  if (!endTime) {
    const endTotalMinutes = startTotalMinutes + 30;
    if (endTotalMinutes >= 24 * 60) {
      endDate = addDaysToIsoDate(safeDate, 1);
    }
    const wrapped = endTotalMinutes % (24 * 60);
    const endH = String(Math.floor(wrapped / 60)).padStart(2, '0');
    const endM = String(wrapped % 60).padStart(2, '0');
    endTime = `${endH}:${endM}`;
  } else {
    const [endH, endM] = endTime.split(':').map(Number);
    if (endH * 60 + endM <= startTotalMinutes) {
      endDate = addDaysToIsoDate(safeDate, 1);
    }
  }

  const startOffset = getTimeZoneOffsetForLocalDateTime(safeDate, startTime, timeZone);
  const endOffset = getTimeZoneOffsetForLocalDateTime(endDate, endTime, timeZone);

  const cleanShop = (shopName || '').trim() || 'Centro Assistenza';
  const cleanCustomer = (appointment.customerName || '').trim() || 'Cliente';
  const cleanDevice = (appointment.deviceModel || '').trim();
  const summary = cleanDevice
    ? `[${cleanShop}] ${cleanCustomer} - ${cleanDevice}`
    : `[${cleanShop}] ${cleanCustomer}`;

  const descriptionLines = [
    `Cliente: ${cleanCustomer}`,
    appointment.phone ? `Telefono: ${appointment.phone}` : '',
    cleanDevice ? `Dispositivo: ${cleanDevice}` : '',
    appointment.reason ? `Motivo: ${appointment.reason}` : '',
    `Stato: ${appointment.status}`,
  ].filter(Boolean);

  return {
    summary,
    description: descriptionLines.join('\n'),
    start: {
      dateTime: `${safeDate}T${startTime}:00${startOffset}`,
      timeZone,
    },
    end: {
      dateTime: `${endDate}T${endTime}:00${endOffset}`,
      timeZone,
    },
  };
}

export const MAX_RETAINED_BACKUPS = 10;

export const DEFAULT_MEDIA_FOLDER = 'media';

export const DEFAULT_AUTO_BACKUP_SETTINGS: AutoBackupSettings = {
  enabled: true,
  scope: 'database',
  frequency: 'daily',
  destinationFolder: 'backups',
  mediaFolder: DEFAULT_MEDIA_FOLDER,
};

export function isAbsoluteBackupPath(raw?: string | null): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Windows drive path (e.g. C:\Backups or D:/RiparaDesk)
  if (/^[a-zA-Z]:[\\/]/.test(trimmed)) return true;
  // Windows UNC share (e.g. \\NAS\Backups)
  if (/^\\\\[^\\/\0]+\\[^\\/\0]+/.test(trimmed)) return true;
  // POSIX absolute path (e.g. /Users/shop/Backups or /mnt/nas/backups)
  if (trimmed.startsWith('/')) return true;
  return false;
}

function sanitizeStorageFolderPath(raw: string | null | undefined, defaultFolder: string): string {
  if (typeof raw !== 'string') return defaultFolder;
  const trimmed = raw.trim().replace(/\0/g, '');
  if (!trimmed) return defaultFolder;

  // Windows drive path (e.g. C:\Users\Shop\Backups)
  const winDriveMatch = /^([a-zA-Z]):[\\/](.*)$/.exec(trimmed);
  if (winDriveMatch) {
    const drive = winDriveMatch[1].toUpperCase();
    const rest = winDriveMatch[2]
      .replace(/\//g, '\\')
      .split('\\')
      .map((seg) => seg.trim().replace(/[<>:"|?*]/g, '').replace(/^\.+$/, ''))
      .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
    return rest.length > 0 ? `${drive}:\\${rest.join('\\')}` : `${drive}:\\`;
  }

  // Windows UNC share (e.g. \\NAS\RiparaDesk\Backups)
  if (trimmed.startsWith('\\\\')) {
    const uncParts = trimmed
      .slice(2)
      .replace(/\//g, '\\')
      .split('\\')
      .map((seg) => seg.trim().replace(/[<>:"|?*]/g, '').replace(/^\.+$/, ''))
      .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
    if (uncParts.length >= 2) {
      return `\\\\${uncParts.join('\\')}`;
    }
    return defaultFolder;
  }

  // POSIX absolute path (e.g. /Users/shop/Backups) — only keep leading / when path has no traversal or wildcard chars
  if (trimmed.startsWith('/')) {
    const rawParts = trimmed.split(/[\\/]/);
    const hasTraversal = rawParts.some((seg) => seg.trim() === '..');
    const hasUnsafeChars = /[<>:"|?*\\]/.test(trimmed);
    const cleanParts = rawParts
      .map((seg) => seg.trim().replace(/[^a-zA-Z0-9._ -]/g, '').replace(/^\.+$/, ''))
      .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
    if (cleanParts.length === 0) return defaultFolder;
    if (!hasTraversal && !hasUnsafeChars) {
      return `/${cleanParts.join('/')}`;
    }
    return cleanParts.slice(0, 4).join('/');
  }

  // Relative subfolder inside active NAS directory
  const segments = trimmed
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim().replace(/[^a-zA-Z0-9._ -]/g, '').replace(/^\.+$/, ''))
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .slice(0, 4);
  if (segments.length === 0) return defaultFolder;
  return segments.join('/');
}

export function sanitizeBackupFolderPath(raw?: string | null): string {
  return sanitizeStorageFolderPath(raw, DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder);
}

export function sanitizeMediaFolderPath(raw?: string | null): string {
  return sanitizeStorageFolderPath(raw, DEFAULT_MEDIA_FOLDER);
}

export const SQLITE_BACKUP_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.(?:db|sqlite|sqlite3)$/i;
export const SQLITE_FILE_HEADER_ASCII = 'SQLite format 3\0';

export function isValidSqliteBackupFilename(filename: unknown): filename is string {
  if (typeof filename !== 'string') return false;
  const trimmed = filename.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return false;
  }
  return SQLITE_BACKUP_FILENAME_REGEX.test(trimmed);
}

export function isSqliteFileHeader(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 16) return false;
  for (let i = 0; i < 16; i++) {
    if (bytes[i] !== SQLITE_FILE_HEADER_ASCII.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

export function normalizeAutoBackupSettings(
  raw?: Partial<AutoBackupSettings> | null
): AutoBackupSettings {
  const rawFilename =
    typeof raw?.lastBackupFilename === 'string' && isValidSqliteBackupFilename(raw.lastBackupFilename)
      ? raw.lastBackupFilename.trim()
      : undefined;

  return {
    // Automatic SQLite backup is always enabled and strictly runs daily on first app launch
    enabled: true,
    scope: 'database',
    frequency: 'daily',
    destinationFolder: sanitizeBackupFolderPath(raw?.destinationFolder),
    mediaFolder: sanitizeMediaFolderPath(raw?.mediaFolder),
    lastBackupAt:
      rawFilename && typeof raw?.lastBackupAt === 'string' && raw.lastBackupAt
        ? raw.lastBackupAt
        : undefined,
    lastBackupFilename: rawFilename,
    lastBackupScope: rawFilename ? 'database' : undefined,
    lastBackupTrigger:
      rawFilename &&
      (raw?.lastBackupTrigger === 'manual' ||
        raw?.lastBackupTrigger === 'startup' ||
        raw?.lastBackupTrigger === 'scheduled')
        ? raw.lastBackupTrigger
        : undefined,
    lastBackupSizeBytes:
      rawFilename &&
      typeof raw?.lastBackupSizeBytes === 'number' &&
      Number.isFinite(raw.lastBackupSizeBytes)
        ? raw.lastBackupSizeBytes
        : undefined,
    lastBackupAttachmentsCount:
      rawFilename &&
      typeof raw?.lastBackupAttachmentsCount === 'number' &&
      Number.isFinite(raw.lastBackupAttachmentsCount)
        ? raw.lastBackupAttachmentsCount
        : undefined,
  };
}

/**
 * Given a list of backup records, returns the older records beyond `maxKeep`
 * (default 10) that should be automatically deleted.
 */
export function selectBackupsToPrune<T extends { filename: string; createdAt: string }>(
  records: readonly T[],
  maxKeep: number = MAX_RETAINED_BACKUPS
): T[] {
  const safeKeep = Math.max(1, Math.floor(maxKeep));
  if (records.length <= safeKeep) return [];
  const sortedNewestFirst = [...records].sort((a, b) => {
    const aMs = Date.parse(a.createdAt);
    const bMs = Date.parse(b.createdAt);
    const timeDiff = (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
    if (timeDiff !== 0) return timeDiff;
    return b.filename.localeCompare(a.filename);
  });
  return sortedNewestFirst.slice(safeKeep);
}

export function getAutoBackupIntervalMs(frequency: AutoBackupFrequency): number {
  switch (frequency) {
    case 'hourly':
      return 60 * 60 * 1000;
    case 'daily':
      return 24 * 60 * 60 * 1000;
    case 'weekly':
      return 7 * 24 * 60 * 60 * 1000;
    case 'monthly':
      return 30 * 24 * 60 * 60 * 1000;
  }
}

/**
 * Automatic SQLite backup runs strictly once per Italian calendar day (Europe/Rome)
 * at the first app launch on any workstation.
 * Comparing by calendar day ensures that a backup taken yesterday afternoon (e.g. 18:00)
 * still triggers a fresh backup at first launch the next morning (e.g. 08:30).
 */
export function isAutoBackupDue(
  config: AutoBackupSettings,
  nowMs: number = Date.now()
): boolean {
  if (!config.lastBackupAt) return true;
  const lastMs = Date.parse(config.lastBackupAt);
  if (!Number.isFinite(lastMs)) return true;
  const lastDay = getItalianDateInputValue(new Date(lastMs));
  const todayDay = getItalianDateInputValue(new Date(nowMs));
  return lastDay !== todayDay;
}

export function getNextAutoBackupIso(
  config: AutoBackupSettings,
  nowMs: number = Date.now()
): string | null {
  if (isAutoBackupDue(config, nowMs)) return null;
  const todayDay = getItalianDateInputValue(new Date(nowMs));
  const [y, m, d] = todayDay.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d + 1, 0, 0, 0)).toISOString();
}

export const ACCESSORY_ORDER_CATEGORIES = [
  'Custodia / Cover',
  'Pellicola / Vetro temperato',
  'Caricabatterie / Alimentatore',
  'Cavo dati / ricarica',
  'Auricolari / Cuffie',
  'Powerbank',
  'Supporto auto / bici',
  'Adattatore',
  'Accessorio al banco',
  'Altro accessorio',
] as const;

const LEGACY_ACCESSORY_CATEGORY_SET = new Set(
  ACCESSORY_ORDER_CATEGORIES.map((c) => c.toLowerCase())
);

export function isAccessoryOrder(
  spare: Pick<SparePart, 'itemType' | 'category'>
): boolean {
  if (spare.itemType === 'accessorio') return true;
  if (spare.itemType === 'ricambio') return false;
  return LEGACY_ACCESSORY_CATEGORY_SET.has((spare.category || '').trim().toLowerCase());
}

export function getOrderTotalAmount(
  spare: Pick<SparePart, 'price' | 'quantity'>
): number {
  const unitPrice = Number.isFinite(spare.price) && spare.price > 0 ? spare.price : 0;
  const qty = Number.isFinite(spare.quantity) && spare.quantity > 0 ? Math.floor(spare.quantity) : 1;
  return Math.round(unitPrice * qty * 100) / 100;
}

export function getOrderBalanceDue(
  spare: Pick<SparePart, 'price' | 'quantity' | 'depositAmount'>
): number {
  const total = getOrderTotalAmount(spare);
  const deposit =
    typeof spare.depositAmount === 'number' &&
    Number.isFinite(spare.depositAmount) &&
    spare.depositAmount > 0
      ? spare.depositAmount
      : 0;
  return Math.max(0, Math.round((total - deposit) * 100) / 100);
}

export function buildAccessoryArrivalWhatsAppMessage(
  spare: Pick<
    SparePart,
    'category' | 'brand' | 'model' | 'quantity' | 'price' | 'depositAmount' | 'customerName'
  >,
  shopName: string
): string {
  const greeting = spare.customerName?.trim()
    ? `Gentile ${spare.customerName.trim()},`
    : 'Buongiorno,';
  const rawCategory = (spare.category || '').trim();
  const includeCategory =
    rawCategory &&
    rawCategory.toLowerCase() !== 'accessorio al banco' &&
    rawCategory.toLowerCase() !== 'altro accessorio';
  const itemDesc = [includeCategory ? rawCategory : '', spare.brand, spare.model]
    .map((v) => (v || '').trim())
    .filter((v) => v && v.toLowerCase() !== 'universale')
    .join(' ');
  const qtySuffix = spare.quantity > 1 ? ` (x${spare.quantity})` : '';
  const balance = getOrderBalanceDue(spare);
  const balanceLine =
    balance > 0 ? ` Saldo al ritiro: ${formatEuro(balance)}.` : '';
  const center = shopName.trim() || 'il nostro centro';
  return `${greeting} l'accessorio ordinato (${itemDesc}${qtySuffix}) è arrivato ed è pronto per il ritiro presso ${center}.${balanceLine} Ti aspettiamo!`;
}

export const KO_REPAIR_STATUS_ID = 'ko_riparazione';
export const KO_DIAGNOSTIC_FEE_ITEM_ID = 'diag_ko_fee';
export const KO_DIAGNOSTIC_FEE_DESCRIPTION = 'COSTO DIAGNOSI (NON RIPARATO)';

export function isKoRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const normalized = status.trim().toLowerCase().replace(/\s+/g, ' ');
    return (
      normalized === KO_REPAIR_STATUS_ID ||
      normalized === 'ko riparazione' ||
      normalized === 'non riparato'
    );
  }
  const idLower = (status.id || '').trim().toLowerCase();
  const labelLower = (status.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    idLower === KO_REPAIR_STATUS_ID ||
    labelLower === 'ko riparazione' ||
    labelLower === 'non riparato' ||
    labelLower.startsWith('ko ')
  );
}

export function getExistingKoDiagnosticFee(
  repair?: Pick<RepairTicket, 'costItems'> | null
): number | null {
  if (!repair || !Array.isArray(repair.costItems)) return null;
  const existing = repair.costItems.find((item) => item.id === KO_DIAGNOSTIC_FEE_ITEM_ID);
  if (!existing) return null;
  return Number.isFinite(existing.unitPrice) && existing.unitPrice >= 0
    ? roundCurrency(existing.unitPrice)
    : null;
}

export const DELIVERED_REPAIR_STATUS_ID = 'consegnato';

export function isDeliveredRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const normalized = status.trim().toLowerCase();
    return normalized === DELIVERED_REPAIR_STATUS_ID || normalized === 'consegnato';
  }
  const idLower = (status.id || '').trim().toLowerCase();
  const labelLower = (status.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return idLower === DELIVERED_REPAIR_STATUS_ID || labelLower === 'consegnato';
}

export const DELIVERED_IMEI_REQUIRED_ERROR =
  'Compila il campo obbligatorio IMEI / Seriale (almeno 1 carattere) prima di impostare lo stato su Consegnato.';

export function hasValidImeiOrSerialForDelivery(imeiOrSerial?: string | null): boolean {
  return typeof imeiOrSerial === 'string' && imeiOrSerial.trim().length >= 1;
}

export function canTransitionRepairToStatus(
  repair: Pick<RepairTicket, 'imeiOrSerial'>,
  nextStatus: Pick<StatusConfig, 'id' | 'label'> | string | null | undefined
): { allowed: true } | { allowed: false; reason: string } {
  if (
    isDeliveredRepairStatus(nextStatus) &&
    !hasValidImeiOrSerialForDelivery(repair.imeiOrSerial)
  ) {
    return { allowed: false, reason: DELIVERED_IMEI_REQUIRED_ERROR };
  }
  return { allowed: true };
}

/**
 * Computes the delivery total shown on the Ricevuta di consegna ("Totale da pagare").
 */
export function getDeliveryHandoverTotal(
  repair: Pick<RepairTicket, 'costItems' | 'repairDiscount' | 'depositAmount'>
): number {
  const billing = calculateRepairBillingSummary(
    repair.costItems ?? [],
    repair.repairDiscount,
    repair.depositAmount
  );
  return billing.totalToPay;
}

/**
 * Determines whether clicking "Consegna" should execute the delivery receipt print step first.
 * If the delivery total is 0, printing is skipped and the repair moves directly to "Consegnato".
 */
export function shouldPrintDeliveryReceiptOnHandover(
  repair: Pick<RepairTicket, 'costItems' | 'repairDiscount' | 'depositAmount'>
): boolean {
  return getDeliveryHandoverTotal(repair) > 0;
}

export const READY_REPAIR_STATUS_ID = 'pronto';

export function isReadyRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const normalized = status.trim().toLowerCase().replace(/\s+/g, ' ');
    return (
      normalized === READY_REPAIR_STATUS_ID ||
      normalized === 'pronto' ||
      normalized === 'riparato' ||
      normalized.startsWith('pronto ')
    );
  }
  const idLower = (status.id || '').trim().toLowerCase();
  const labelLower = (status.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    idLower === READY_REPAIR_STATUS_ID ||
    labelLower === 'pronto' ||
    labelLower === 'riparato' ||
    labelLower.startsWith('pronto ')
  );
}

export function shouldSuggestWhatsAppForStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  return isReadyRepairStatus(status);
}

export function isWaitingRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const norm = status.trim().toLowerCase();
    return norm === 'attesa' || norm === 'in_attesa' || norm === 'in attesa';
  }
  const idNorm = (status.id || '').trim().toLowerCase();
  const labelNorm = (status.label || '').trim().toLowerCase();
  return idNorm === 'attesa' || idNorm === 'in_attesa' || labelNorm === 'in attesa';
}

export function isInProgressRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const norm = status.trim().toLowerCase();
    return norm === 'lavorazione' || norm === 'in_lavorazione' || norm === 'in lavorazione';
  }
  const idNorm = (status.id || '').trim().toLowerCase();
  const labelNorm = (status.label || '').trim().toLowerCase();
  return (
    idNorm === 'lavorazione' ||
    idNorm === 'in_lavorazione' ||
    labelNorm === 'in lavorazione' ||
    labelNorm === 'lavorazione'
  );
}

/**
 * Returns true for statuses that automatically remove any active "Sollecita" alert:
 * In lavorazione, Riparato (Pronto), Non riparato (KO), or Consegnato.
 */
export function isSollecitoClearingStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  return (
    isInProgressRepairStatus(status) ||
    isReadyRepairStatus(status) ||
    isKoRepairStatus(status) ||
    isDeliveredRepairStatus(status)
  );
}

/**
 * Returns true when a status transition must clear any active "Sollecita" alert:
 * either transitioning to In lavorazione / Riparato / Non riparato / Consegnato,
 * or transitioning out of "In Attesa" to any other status.
 */
export function shouldClearUrgentOnStatusChange(
  previousStatusId: string | null | undefined,
  nextStatus: Pick<StatusConfig, 'id' | 'label'>,
  statuses: StatusConfig[] = []
): boolean {
  if (!previousStatusId || previousStatusId === nextStatus.id) return false;
  if (isSollecitoClearingStatus(nextStatus)) return true;
  const prevConfig = statuses.find((s) => s.id === previousStatusId) ?? previousStatusId;
  return isWaitingRepairStatus(prevConfig) && !isWaitingRepairStatus(nextStatus);
}

export function buildStatusChangeRepairUpdate(
  repair: RepairTicket,
  nextStatus: Pick<StatusConfig, 'id' | 'label'>,
  statuses: StatusConfig[],
  operatorName?: string,
  nowIso = new Date().toISOString()
): RepairTicket {
  if (nextStatus.id === repair.statusId) return repair;
  const prevStatusLabel =
    statuses.find((s) => s.id === repair.statusId)?.label || repair.statusId;
  const existingLog = getEffectiveOperationLog(repair, statuses);
  const clearUrgent = shouldClearUrgentOnStatusChange(repair.statusId, nextStatus, statuses);
  const newEntry: OperationLogEntry = {
    id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    type: 'stato',
    title: `Stato: ${nextStatus.label}`,
    details: `Da «${prevStatusLabel}» a «${nextStatus.label}»`,
    timestamp: nowIso,
    operatorName: operatorName || repair.assignedOperator || 'Operatore',
  };
  return {
    ...repair,
    statusId: nextStatus.id,
    ...(clearUrgent ? { urgent: false } : {}),
    stagnationSollecitoKey: undefined,
    stagnationReminderAckKey: undefined,
    operationLog: [newEntry, ...existingLog],
  };
}

export function applyCourtesyDeviceReturnToRepair(
  repair: RepairTicket,
  deliveredStatus: Pick<StatusConfig, 'id' | 'label'>,
  statuses: StatusConfig[],
  operatorName?: string,
  nowIso = new Date().toISOString()
): RepairTicket {
  const updated = buildStatusChangeRepairUpdate(
    repair,
    deliveredStatus,
    statuses,
    operatorName,
    nowIso
  );
  const detailsSummary = (repair.courtesyDeviceDetails || '').trim();
  const returnNote = detailsSummary
    ? `Riconsegna dispositivo di cortesia confermata (${detailsSummary})`
    : 'Riconsegna dispositivo di cortesia confermata';
  const nextLog = [...(updated.operationLog ?? [])];
  if (nextLog.length > 0 && nextLog[0].type === 'stato') {
    nextLog[0] = {
      ...nextLog[0],
      details: nextLog[0].details ? `${nextLog[0].details} · ${returnNote}` : returnNote,
    };
  }
  return {
    ...updated,
    courtesyDeviceDelivered: false,
    operationLog: nextLog,
  };
}

export function applyKoDiagnosticFeeToRepair(
  repair: RepairTicket,
  koStatus: Pick<StatusConfig, 'id' | 'label'>,
  chargeDiagnosis: boolean,
  diagnosticFeeAmount: number,
  options?: {
    statuses?: StatusConfig[];
    operatorName?: string;
    nowIso?: string;
  }
): RepairTicket {
  const statuses = options?.statuses ?? [];
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const cleanFee =
    chargeDiagnosis && Number.isFinite(diagnosticFeeAmount) && diagnosticFeeAmount > 0
      ? roundCurrency(diagnosticFeeAmount)
      : 0;

  const baseItems = (repair.costItems ?? []).filter(
    (item) => item.id !== KO_DIAGNOSTIC_FEE_ITEM_ID
  );

  const nextCostItems: RepairCostItem[] =
    cleanFee > 0
      ? [
          ...baseItems,
          {
            id: KO_DIAGNOSTIC_FEE_ITEM_ID,
            description: KO_DIAGNOSTIC_FEE_DESCRIPTION,
            type: 'manodopera',
            quantity: 1,
            unitPrice: cleanFee,
            discount: 0,
          },
        ]
      : baseItems;

  const prevStatusLabel =
    statuses.find((s) => s.id === repair.statusId)?.label || repair.statusId;
  const existingLog = getEffectiveOperationLog(repair, statuses);
  const statusChanged = repair.statusId !== koStatus.id;
  const prevFee = getExistingKoDiagnosticFee(repair) ?? 0;
  const feeChanged = prevFee !== cleanFee;

  const feeDetail =
    cleanFee > 0
      ? `Costo diagnosi addebitato: ${formatEuro(cleanFee)}`
      : 'Nessun costo diagnosi addebitato';

  let nextLog = existingLog;
  if (statusChanged || feeChanged) {
    const newEntry: OperationLogEntry = {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'stato',
      title: `Stato: ${koStatus.label}`,
      details: statusChanged
        ? `Da «${prevStatusLabel}» a «${koStatus.label}» · ${feeDetail}`
        : `${koStatus.label} · ${feeDetail}`,
      timestamp: nowIso,
      operatorName: options?.operatorName || repair.assignedOperator || 'Operatore',
    };
    nextLog = [newEntry, ...existingLog];
  }

  const clearUrgent = shouldClearUrgentOnStatusChange(repair.statusId, koStatus, statuses);

  return {
    ...repair,
    statusId: koStatus.id,
    ...(clearUrgent ? { urgent: false } : {}),
    ...(statusChanged || clearUrgent
      ? { stagnationSollecitoKey: undefined, stagnationReminderAckKey: undefined }
      : {}),
    costItems: nextCostItems,
    repairSectionEnabled: cleanFee > 0 ? true : repair.repairSectionEnabled,
    operationLog: nextLog,
  };
}

export interface ImportedCustomerDraft {
  lastName: string;
  firstName: string;
  phone: string;
  phone2: string;
  email: string;
  notes: string;
}

export interface ParsedCustomersCsvResult {
  rows: ImportedCustomerDraft[];
  skipped: { line: number; reason: string }[];
  delimiter: ';' | ',' | '\t';
}

function escapeCsvCell(value: string | undefined, delimiter = ';'): string {
  const str = String(value ?? '');
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports customers to UTF-8 BOM CSV with semicolon delimiter (Excel IT friendly)
 * and standard RFC-4180 quoting.
 */
export function exportCustomersToCsv(customers: Customer[]): string {
  const delimiter = ';';
  const headers = ['Cognome', 'Nome', 'Cellulare', 'Telefono 2', 'Email', 'Note'];
  const lines: string[] = [headers.join(delimiter)];

  for (const c of customers) {
    lines.push(
      [
        escapeCsvCell(c.lastName || '', delimiter),
        escapeCsvCell(c.firstName || '', delimiter),
        escapeCsvCell(c.phone || '', delimiter),
        escapeCsvCell(c.phone2 || '', delimiter),
        escapeCsvCell(c.email || '', delimiter),
        escapeCsvCell(c.notes || '', delimiter),
      ].join(delimiter)
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function detectCsvDelimiter(headerLine: string): ';' | ',' | '\t' {
  let inQuotes = false;
  let semi = 0;
  let comma = 0;
  let tab = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ';') semi += 1;
      else if (ch === ',') comma += 1;
      else if (ch === '\t') tab += 1;
    }
  }
  if (semi >= comma && semi >= tab && semi > 0) return ';';
  if (tab > comma && tab > semi) return '\t';
  return ',';
}

function parseRawCsvMatrix(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r') {
        if (text[i + 1] === '\n') i += 1;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function normalizeCsvHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const CUSTOMER_CSV_HEADER_MAP: Record<string, keyof ImportedCustomerDraft> = {
  cognome: 'lastName',
  'cognome cliente': 'lastName',
  lastname: 'lastName',
  'last name': 'lastName',
  surname: 'lastName',
  nome: 'firstName',
  'nome cliente': 'firstName',
  firstname: 'firstName',
  'first name': 'firstName',
  name: 'firstName',
  cliente: 'firstName',
  cellulare: 'phone',
  telefono: 'phone',
  'telefono 1': 'phone',
  telefono1: 'phone',
  tel: 'phone',
  cell: 'phone',
  phone: 'phone',
  'phone 1': 'phone',
  mobile: 'phone',
  recapito: 'phone',
  'recapito telefonico': 'phone',
  numero: 'phone',
  'telefono 2': 'phone2',
  telefono2: 'phone2',
  'cellulare 2': 'phone2',
  cellulare2: 'phone2',
  'tel 2': 'phone2',
  phone2: 'phone2',
  'phone 2': 'phone2',
  'altro telefono': 'phone2',
  email: 'email',
  'e mail': 'email',
  mail: 'email',
  posta: 'email',
  'indirizzo email': 'email',
  note: 'notes',
  notes: 'notes',
  'note cliente': 'notes',
  annotazioni: 'notes',
  commenti: 'notes',
};

/**
 * Parses a customers CSV file (supports UTF-8 BOM, `;` / `,` / tab delimiters,
 * quoted fields, and Italian/English column headers).
 */
export function parseCustomersCsv(csvText: string): ParsedCustomersCsvResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const firstLineEnd = cleanText.search(/\r?\n/);
  const firstLine = firstLineEnd === -1 ? cleanText : cleanText.slice(0, firstLineEnd);
  const delimiter = detectCsvDelimiter(firstLine);

  const matrix = parseRawCsvMatrix(cleanText, delimiter);
  const rows: ImportedCustomerDraft[] = [];
  const skipped: { line: number; reason: string }[] = [];

  if (matrix.length === 0) {
    return { rows, skipped, delimiter };
  }

  const firstRowNormalized = matrix[0].map(normalizeCsvHeaderKey);
  const mappedFields = firstRowNormalized.map((key) => CUSTOMER_CSV_HEADER_MAP[key] || null);
  const hasHeader = mappedFields.some(Boolean);

  const columnMap: (keyof ImportedCustomerDraft | null)[] = hasHeader
    ? mappedFields
    : ['lastName', 'firstName', 'phone', 'phone2', 'email', 'notes'];

  const startIdx = hasHeader ? 1 : 0;

  for (let i = startIdx; i < matrix.length; i++) {
    const rawRow = matrix[i];
    if (rawRow.every((c) => !c.trim())) continue;

    const draft: ImportedCustomerDraft = {
      lastName: '',
      firstName: '',
      phone: '',
      phone2: '',
      email: '',
      notes: '',
    };

    for (let col = 0; col < columnMap.length; col++) {
      const field = columnMap[col];
      if (!field) continue;
      const val = (rawRow[col] ?? '').trim();
      if (val && !draft[field]) {
        draft[field] = val;
      }
    }

    // If only lastName or a combined "Cognome Nome" was provided and firstName is empty
    if (!draft.firstName && draft.lastName) {
      const parts = draft.lastName.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        draft.lastName = parts[0];
        draft.firstName = parts.slice(1).join(' ');
      } else {
        draft.firstName = draft.lastName;
        draft.lastName = '';
      }
    }

    if (!draft.firstName) {
      skipped.push({ line: i + 1, reason: 'Nome cliente mancante' });
      continue;
    }

    const normalizedEmail = normalizeEmailAddress(draft.email);
    if (!isValidEmailFormat(normalizedEmail)) {
      skipped.push({
        line: i + 1,
        reason: `Email non valida (${draft.email})`,
      });
      continue;
    }
    draft.email = normalizedEmail;

    rows.push(draft);
  }

  return { rows, skipped, delimiter };
}

function normalizePhoneDigits(phone?: string): string {
  return (phone || '').replace(/\D+/g, '');
}

function normalizePersonNamePart(value?: string): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function matchExistingCustomerForImport(
  existingCustomers: Customer[],
  imported: ImportedCustomerDraft
): Customer | undefined {
  const impFirst = normalizePersonNamePart(imported.firstName);
  const impLast = normalizePersonNamePart(imported.lastName);
  const impPhone = normalizePhoneDigits(imported.phone);

  return existingCustomers.find((c) => {
    const cFirst = normalizePersonNamePart(c.firstName);
    const cLast = normalizePersonNamePart(c.lastName);
    if (cFirst !== impFirst || cLast !== impLast) return false;
    const cPhone = normalizePhoneDigits(c.phone);
    if (impPhone && cPhone) {
      return impPhone === cPhone;
    }
    return true;
  });
}

export interface ResolvedImportCustomerName {
  firstName: string;
  renamedFromDuplicate: boolean;
}

/**
 * Applies the existing incremental `(n)` duplicate rule on the customer's firstName
 * during CSV directory imports (e.g. `Antonio` -> `Antonio (2)` -> `Antonio (3)`),
 * covering both full (lastName + firstName) and firstName-only entries.
 */
export function resolveImportedCustomerFirstName(
  existingCustomers: Customer[],
  lastName: string,
  firstName: string
): ResolvedImportCustomerName {
  const cleanLast = lastName.trim().replace(/\s+/g, ' ');
  const cleanFirst = firstName.trim().replace(/\s+/g, ' ');
  if (!cleanFirst) {
    return { firstName: cleanFirst, renamedFromDuplicate: false };
  }

  if (cleanLast) {
    const duplicate = findDuplicateCustomerName(existingCustomers, cleanLast, cleanFirst);
    if (duplicate) {
      return {
        firstName: duplicate.suggestedFirstName,
        renamedFromDuplicate: true,
      };
    }
    return { firstName: cleanFirst, renamedFromDuplicate: false };
  }

  // Fallback for entries without a surname: apply the exact same (n) suffix rule among surname-less customers
  const normFullFirst = normalizePersonText(cleanFirst);
  const baseFirst = stripDuplicateNameSuffix(cleanFirst);
  const normBaseFirst = normalizePersonText(baseFirst);
  if (!normBaseFirst) {
    return { firstName: cleanFirst, renamedFromDuplicate: false };
  }

  const sameFamily = existingCustomers.filter(
    (c) =>
      normalizePersonText(c.lastName) === '' &&
      normalizePersonText(stripDuplicateNameSuffix(c.firstName)) === normBaseFirst
  );
  if (sameFamily.length === 0) {
    return { firstName: cleanFirst, renamedFromDuplicate: false };
  }

  const hasExactDuplicate = sameFamily.some(
    (c) => normalizePersonText(c.firstName) === normFullFirst
  );
  if (!hasExactDuplicate) {
    return { firstName: cleanFirst, renamedFromDuplicate: false };
  }

  let maxIndex = 1;
  for (const c of sameFamily) {
    const idx = parseDuplicateNameIndex(c.firstName);
    if (idx > maxIndex) maxIndex = idx;
  }
  const occurrenceNumber = Math.max(sameFamily.length + 1, maxIndex + 1);
  return {
    firstName: `${baseFirst} (${occurrenceNumber})`,
    renamedFromDuplicate: true,
  };
}

export const DEFAULT_RECEIPT_CONDITIONS: ReceiptConditionItem[] = [
  {
    id: 'cond_privacy_gdpr',
    title: 'Informativa Privacy e GDPR',
    text: 'Ai sensi del Regolamento UE 2016/679 (GDPR), i dati personali raccolti sono trattati esclusivamente per la gestione dell’intervento tecnico, le comunicazioni sullo stato della riparazione e gli adempimenti fiscali connessi.',
    scope: 'entrambe',
    visible: true,
    order: 0,
  },
  {
    id: 'cond_backup_dati',
    title: 'Backup Dati e Responsabilità',
    text: 'Il cliente dichiara di aver effettuato copia di sicurezza (backup) dei propri dati. Il centro assistenza non è responsabile di eventuali perdite di dati, configurazioni o contenuti durante le operazioni di diagnosi o riparazione.',
    scope: 'accettazione',
    visible: true,
    order: 1,
  },
  {
    id: 'cond_garanzia',
    title: 'Durata della Garanzia',
    text: 'La garanzia sull’intervento eseguito e sui ricambi sostituiti ha validità di 90 giorni dalla data di consegna (salvo diversa indicazione scritta) e non copre danni accidentali, urti, infiltrazioni di liquidi o manomissioni successive.',
    scope: 'entrambe',
    visible: true,
    order: 2,
  },
  {
    id: 'cond_ritiro_giacenza',
    title: 'Ritiro e Giacenza Dispositivo',
    text: 'Il dispositivo riparato o non riparabile deve essere ritirato entro 30 giorni dalla comunicazione di pronto/esito. La consegna avviene esclusivamente previa esibizione della presente ricevuta.',
    scope: 'accettazione',
    visible: true,
    order: 3,
  },
];

const VALID_RECEIPT_SCOPES = new Set<ReceiptConditionScope>([
  'entrambe',
  'accettazione',
  'consegna',
]);

export function normalizeReceiptConditions(
  raw?: ReceiptConditionItem[]
): ReceiptConditionItem[] {
  if (raw === undefined) {
    return DEFAULT_RECEIPT_CONDITIONS.map((item) => ({ ...item }));
  }
  if (!Array.isArray(raw)) {
    return DEFAULT_RECEIPT_CONDITIONS.map((item) => ({ ...item }));
  }
  const seenIds = new Set<string>();
  const cleaned: ReceiptConditionItem[] = [];

  for (let i = 0; i < raw.length && cleaned.length < 40; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const rawId = typeof entry.id === 'string' ? entry.id.trim().slice(0, 80) : '';
    const id = rawId && !seenIds.has(rawId) ? rawId : `cond_${i + 1}_${seenIds.size}`;
    seenIds.add(id);

    const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, 120) : '';
    const text = typeof entry.text === 'string' ? entry.text.trim().slice(0, 2000) : '';
    const scope: ReceiptConditionScope =
      typeof entry.scope === 'string' && VALID_RECEIPT_SCOPES.has(entry.scope as ReceiptConditionScope)
        ? (entry.scope as ReceiptConditionScope)
        : 'entrambe';
    const visible = typeof entry.visible === 'boolean' ? entry.visible : true;
    const order =
      typeof entry.order === 'number' && Number.isFinite(entry.order) ? entry.order : i;

    cleaned.push({ id, title, text, scope, visible, order });
  }

  return cleaned
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));
}

export function getReceiptConditionsForMode(
  settings: Pick<ShopSettings, 'receiptConditions'>,
  mode: 'accettazione' | 'consegna'
): ReceiptConditionItem[] {
  return normalizeReceiptConditions(settings.receiptConditions).filter(
    (item) =>
      item.visible &&
      (item.title.length > 0 || item.text.length > 0) &&
      (item.scope === 'entrambe' || item.scope === mode)
  );
}

export interface LaborDifficultyTier {
  cost: number;
  level: string;
  timeLabel: string;
}

export const LABOR_DIFFICULTY_TIERS: LaborDifficultyTier[] = [
  { cost: 60, level: 'Base', timeLabel: '~30 min' },
  { cost: 70, level: 'Standard', timeLabel: '~45 min' },
  { cost: 80, level: 'Media', timeLabel: '~60 min' },
  { cost: 90, level: 'Media-Alta', timeLabel: '~75 min' },
  { cost: 100, level: 'Alta', timeLabel: '~90 min' },
  { cost: 110, level: 'Complessa', timeLabel: '~2 ore' },
  { cost: 120, level: 'Specialistica', timeLabel: '2+ ore' },
];

/**
 * Rounds a raw sum (part cost + labor cost) up or down to the nearest "decina - 1"
 * (ending in 9: ..., 59, 69, 79, 89, 99, ...).
 * Example: 25 + 60 = 85 -> 89; 22 + 60 = 82 -> 79; 30 + 60 = 90 -> 89.
 */
export function roundQuoteCustomerPrice(rawSum: number): number {
  if (!Number.isFinite(rawSum) || rawSum <= 0) return 0;
  const roundedTenMinusOne = Math.round((rawSum + 1) / 10) * 10 - 1;
  return Math.max(9, roundedTenMinusOne);
}

export interface AutoQuoteCalculation {
  purchasePrice: number;
  laborCost: number;
  rawTotal: number;
  customerPrice: number;
  roundingDelta: number;
}

export function calculateAutoQuoteCustomerPrice(
  purchasePrice: number,
  laborCost: number
): AutoQuoteCalculation {
  const safePurchase =
    Number.isFinite(purchasePrice) && purchasePrice > 0 ? roundCurrency(purchasePrice) : 0;
  const safeLabor =
    Number.isFinite(laborCost) && laborCost > 0 ? roundCurrency(laborCost) : 0;
  const rawTotal = roundCurrency(safePurchase + safeLabor);
  const customerPrice = roundQuoteCustomerPrice(rawTotal);
  const roundingDelta = roundCurrency(customerPrice - rawTotal);
  return {
    purchasePrice: safePurchase,
    laborCost: safeLabor,
    rawTotal,
    customerPrice,
    roundingDelta,
  };
}

export const QUOTE_PURCHASE_VAT_RATE = 22;

export function calculatePurchasePriceWithVat(
  amountExclVat: number,
  vatRate = QUOTE_PURCHASE_VAT_RATE
): number {
  if (!Number.isFinite(amountExclVat) || amountExclVat <= 0) return 0;
  const safeVat = Number.isFinite(vatRate) && vatRate >= 0 ? vatRate : QUOTE_PURCHASE_VAT_RATE;
  return roundCurrency(amountExclVat * (1 + safeVat / 100));
}

export interface QuotePurchaseVatState {
  activeField: 'excl' | 'incl' | null;
  exclDisabled: boolean;
  inclDisabled: boolean;
  exclAmount: number;
  inclAmount: number;
  effectivePurchasePrice: number;
  addedVatAmount: number;
}

/**
 * Resolves the mutually-exclusive purchase price fields in Nuovo Preventivo:
 * - "Acquisto IVA esclusa": automatically computes value + 22% VAT and disables "Acquisto IVA inclusa".
 * - "Acquisto IVA inclusa": uses the entered amount directly and disables "Acquisto IVA esclusa".
 * - When both are 0, both fields are enabled.
 */
export function resolveQuotePurchaseVatState(
  exclAmountRaw: number,
  inclAmountRaw: number,
  vatRate = QUOTE_PURCHASE_VAT_RATE
): QuotePurchaseVatState {
  const exclAmount =
    Number.isFinite(exclAmountRaw) && exclAmountRaw > 0 ? roundCurrency(exclAmountRaw) : 0;
  const inclAmount =
    Number.isFinite(inclAmountRaw) && inclAmountRaw > 0 ? roundCurrency(inclAmountRaw) : 0;

  if (exclAmount > 0) {
    const effectivePurchasePrice = calculatePurchasePriceWithVat(exclAmount, vatRate);
    return {
      activeField: 'excl',
      exclDisabled: false,
      inclDisabled: true,
      exclAmount,
      inclAmount: 0,
      effectivePurchasePrice,
      addedVatAmount: roundCurrency(effectivePurchasePrice - exclAmount),
    };
  }

  if (inclAmount > 0) {
    return {
      activeField: 'incl',
      exclDisabled: true,
      inclDisabled: false,
      exclAmount: 0,
      inclAmount,
      effectivePurchasePrice: inclAmount,
      addedVatAmount: 0,
    };
  }

  return {
    activeField: null,
    exclDisabled: false,
    inclDisabled: false,
    exclAmount: 0,
    inclAmount: 0,
    effectivePurchasePrice: 0,
    addedVatAmount: 0,
  };
}

export function getInitialQuotePurchaseFields(
  spare?: Pick<SparePart, 'purchasePrice' | 'purchasePriceVatMode' | 'purchasePriceExclVat'> | null
): { exclAmount: number; inclAmount: number } {
  if (!spare) return { exclAmount: 0, inclAmount: 0 };
  if (
    spare.purchasePriceVatMode === 'excl' &&
    typeof spare.purchasePriceExclVat === 'number' &&
    Number.isFinite(spare.purchasePriceExclVat) &&
    spare.purchasePriceExclVat > 0
  ) {
    return {
      exclAmount: roundCurrency(spare.purchasePriceExclVat),
      inclAmount: 0,
    };
  }
  if (
    typeof spare.purchasePrice === 'number' &&
    Number.isFinite(spare.purchasePrice) &&
    spare.purchasePrice > 0
  ) {
    return {
      exclAmount: 0,
      inclAmount: roundCurrency(spare.purchasePrice),
    };
  }
  return { exclAmount: 0, inclAmount: 0 };
}

export type QuoteSpareAvailability = 'disponibile' | 'da_ordinare';

export interface QuoteLineItem {
  id?: string;
  category: string;
  brand: string;
  model: string;
  quality?: string;
  quantity: number;
  unitPrice: number;
  availability?: QuoteSpareAvailability;
  expectedArrivalDate?: string;
}

/**
 * Formats spare availability and expected arrival time in clear Italian for
 * WhatsApp quote summaries and PDF documents.
 */
export function formatQuoteSpareAvailability(
  availability?: QuoteSpareAvailability | '',
  expectedArrivalDate?: string,
  todayIso = getItalianDateInputValue(new Date())
): string {
  if (availability === 'disponibile') {
    return 'Ricambio disponibile in sede';
  }
  if (availability === 'da_ordinare') {
    const cleanDate = (expectedArrivalDate || '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
    if (!match) {
      return 'Ricambio da ordinare';
    }
    const italianDate = `${match[3]}/${match[2]}/${match[1]}`;
    const diffDays = diffItalianCalendarDays(todayIso, cleanDate);
    if (diffDays === 0) {
      return `Ricambio da ordinare — arrivo previsto oggi (${italianDate})`;
    }
    if (diffDays === 1) {
      return `Ricambio da ordinare — arrivo previsto in 1 giorno (${italianDate})`;
    }
    if (diffDays > 1) {
      return `Ricambio da ordinare — arrivo previsto in ${diffDays} giorni (${italianDate})`;
    }
    return `Ricambio da ordinare — arrivo previsto il ${italianDate}`;
  }
  return '';
}

export type QuoteDiscountType = 'percent' | 'fixed';

export interface QuoteDiscount {
  type: QuoteDiscountType;
  value: number;
}

export interface QuotePricingSummary {
  items: Array<QuoteLineItem & { lineTotal: number }>;
  subtotal: number;
  discountAmount: number;
  finalTotal: number;
  discountLabel: string;
}

export function calculateQuotePricingSummary(
  items: QuoteLineItem[],
  discount?: QuoteDiscount | null
): QuotePricingSummary {
  const normalizedItems = items.map((item) => {
    const qty =
      typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
        ? Math.max(1, Math.round(item.quantity))
        : 1;
    const unit =
      typeof item.unitPrice === 'number' && Number.isFinite(item.unitPrice) && item.unitPrice > 0
        ? roundCurrency(item.unitPrice)
        : 0;
    return {
      ...item,
      quantity: qty,
      unitPrice: unit,
      lineTotal: roundCurrency(qty * unit),
    };
  });

  const subtotal = roundCurrency(
    normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );

  let discountAmount = 0;
  let discountLabel = '';
  if (discount && typeof discount.value === 'number' && Number.isFinite(discount.value) && discount.value > 0) {
    if (discount.type === 'percent') {
      const pct = Math.min(100, Math.max(0, roundCurrency(discount.value)));
      discountAmount = roundCurrency(Math.min(subtotal, (subtotal * pct) / 100));
      const pctText = pct % 1 === 0 ? String(pct) : pct.toFixed(2).replace('.', ',');
      discountLabel = `Sconto ${pctText}%`;
    } else {
      const fixed = roundCurrency(Math.max(0, discount.value));
      discountAmount = roundCurrency(Math.min(subtotal, fixed));
      discountLabel = 'Sconto';
    }
  }

  const finalTotal = roundCurrency(Math.max(0, subtotal - discountAmount));

  return {
    items: normalizedItems,
    subtotal,
    discountAmount,
    finalTotal,
    discountLabel,
  };
}

export interface QuoteWhatsAppMessageInput {
  shopName: string;
  shopPhone?: string;
  customerName?: string;
  category?: string;
  brand?: string;
  model?: string;
  quality?: string;
  customerPrice?: number;
  availability?: QuoteSpareAvailability;
  expectedArrivalDate?: string;
  items?: QuoteLineItem[];
  discount?: QuoteDiscount | null;
  validityDays?: number;
  notes?: string;
  todayIso?: string;
}

/**
 * Builds a clean, editable Italian WhatsApp message for sending a repair quote
 * (single or multi-item, with optional discount) alongside the generated PDF summary.
 */
export function buildQuoteWhatsAppMessage(input: QuoteWhatsAppMessageInput): string {
  const shop = (input.shopName || 'il nostro centro assistenza').trim();
  const greeting = input.customerName?.trim()
    ? `Gentile ${input.customerName.trim()},`
    : 'Buongiorno,';
  const validity =
    typeof input.validityDays === 'number' && Number.isFinite(input.validityDays) && input.validityDays > 0
      ? Math.round(input.validityDays)
      : 15;
  const todayIso = input.todayIso || getItalianDateInputValue(new Date());

  const lines: string[] = [
    greeting,
    `le inviamo il preventivo richiesto da ${shop}:`,
    '',
  ];

  const hasExplicitItems = Array.isArray(input.items) && input.items.length > 0;
  const pricing = hasExplicitItems
    ? calculateQuotePricingSummary(input.items!, input.discount)
    : calculateQuotePricingSummary(
        [
          {
            category: input.category || '',
            brand: input.brand || '',
            model: input.model || '',
            quality: input.quality || '',
            quantity: 1,
            unitPrice:
              typeof input.customerPrice === 'number' &&
              Number.isFinite(input.customerPrice) &&
              input.customerPrice > 0
                ? roundCurrency(input.customerPrice)
                : 0,
            ...(input.availability ? { availability: input.availability } : {}),
            ...(input.expectedArrivalDate ? { expectedArrivalDate: input.expectedArrivalDate } : {}),
          },
        ],
        input.discount
      );

  const isMultiLine =
    pricing.items.length > 1 || (pricing.items.length === 1 && pricing.items[0].quantity > 1);

  if (isMultiLine) {
    lines.push('Riepilogo ricambi / interventi:');
    for (const item of pricing.items) {
      const dev = [item.brand?.trim(), item.model?.trim()].filter(Boolean).join(' ');
      const desc = [item.category?.trim(), dev].filter(Boolean).join(' ');
      const qual = item.quality?.trim() ? ` (${item.quality.trim()})` : '';
      const pricePart =
        item.quantity > 1
          ? `${formatEuro(item.unitPrice)}/cad → ${formatEuro(item.lineTotal)}`
          : formatEuro(item.unitPrice);
      const availabilityText = formatQuoteSpareAvailability(
        item.availability,
        item.expectedArrivalDate,
        todayIso
      );
      lines.push(
        `• ${item.quantity}× ${desc || 'Ricambio'}${qual} — ${pricePart}${
          availabilityText ? ` · ${availabilityText}` : ''
        }`
      );
    }
    lines.push('');
    if (pricing.discountAmount > 0) {
      lines.push(`• Subtotale: ${formatEuro(pricing.subtotal)}`);
      lines.push(`• ${pricing.discountLabel}: -${formatEuro(pricing.discountAmount)}`);
    }
    lines.push(`• Totale complessivo (IVA inclusa): ${formatEuro(pricing.finalTotal)}`);
  } else {
    const single = pricing.items[0];
    const device = [single?.brand?.trim(), single?.model?.trim()].filter(Boolean).join(' ');
    const category = (single?.category || '').trim();
    const quality = (single?.quality || '').trim();
    const availabilityText = formatQuoteSpareAvailability(
      single?.availability ?? input.availability,
      single?.expectedArrivalDate ?? input.expectedArrivalDate,
      todayIso
    );
    if (device) lines.push(`• Dispositivo: ${device}`);
    if (category) lines.push(`• Intervento / Ricambio: ${category}`);
    if (quality) lines.push(`• Qualità ricambio: ${quality}`);
    if (availabilityText) lines.push(`• Disponibilità: ${availabilityText}`);
    if (pricing.discountAmount > 0) {
      lines.push(`• Importo listino: ${formatEuro(pricing.subtotal)}`);
      lines.push(`• ${pricing.discountLabel}: -${formatEuro(pricing.discountAmount)}`);
    }
    lines.push(`• Totale preventivo (IVA inclusa): ${formatEuro(pricing.finalTotal)}`);
  }

  lines.push(`• Validità preventivo: ${validity} giorni`);

  if (input.notes?.trim()) {
    lines.push('');
    lines.push(`Note: ${input.notes.trim()}`);
  }

  lines.push('');
  lines.push('In allegato trova il PDF riepilogativo del preventivo.');
  lines.push('Per confermare o richiedere informazioni risponda pure a questo messaggio.');

  if (input.shopPhone?.trim()) {
    lines.push(`${shop} · Tel. ${input.shopPhone.trim()}`);
  } else {
    lines.push(`Grazie, ${shop}.`);
  }

  return lines.join('\n');
}

export type CustomerDuplicateReason = 'name' | 'phone';

export interface CustomerDuplicateGroup {
  key: string;
  reason: CustomerDuplicateReason;
  label: string;
  customers: Customer[];
}

export interface CustomerDuplicateSuffixRename {
  customer: Customer;
  nextFirstName: string;
  occurrenceNumber: number;
}

function compareCustomersChronologically(a: Customer, b: Customer): number {
  const timeA = Date.parse(a.createdAt || '') || 0;
  const timeB = Date.parse(b.createdAt || '') || 0;
  if (timeA !== timeB) return timeA - timeB;
  return a.id.localeCompare(b.id);
}

/**
 * Finds duplicate customer groups in the directory:
 * 1) Exact same normalized full name (firstName + lastName, case-insensitive)
 * 2) Exact same normalized primary phone number (>= 6 digits) when not already grouped under the exact same name.
 */
export function findCustomerDuplicateGroups(customers: Customer[]): CustomerDuplicateGroup[] {
  const nameBuckets = new Map<string, Customer[]>();

  for (const c of customers) {
    const normFirst = normalizePersonText(c.firstName || '');
    const normLast = normalizePersonText(c.lastName || '');
    if (!normFirst && !normLast) continue;
    const key = `name:${normLast}||${normFirst}`;
    const list = nameBuckets.get(key);
    if (list) list.push(c);
    else nameBuckets.set(key, [c]);
  }

  const groups: CustomerDuplicateGroup[] = [];
  const nameGroupMemberSets: Set<string>[] = [];

  for (const [key, list] of nameBuckets.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort(compareCustomersChronologically);
    const first = sorted[0];
    const displayLabel = [first.firstName.trim(), first.lastName.trim()].filter(Boolean).join(' ');
    groups.push({
      key,
      reason: 'name',
      label: displayLabel || 'Cliente senza nome',
      customers: sorted,
    });
    nameGroupMemberSets.push(new Set(sorted.map((c) => c.id)));
  }

  const phoneBuckets = new Map<string, Customer[]>();
  for (const c of customers) {
    const digits = normalizePhoneDigits(c.phone);
    if (digits.length < 6) continue;
    const key = `phone:${digits}`;
    const list = phoneBuckets.get(key);
    if (list) list.push(c);
    else phoneBuckets.set(key, [c]);
  }

  for (const [key, list] of phoneBuckets.entries()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort(compareCustomersChronologically);
    // Skip phone group if every member is already inside a single exact-name group
    const alreadyCoveredByNameGroup = nameGroupMemberSets.some((memberSet) =>
      sorted.every((c) => memberSet.has(c.id))
    );
    if (alreadyCoveredByNameGroup) continue;
    groups.push({
      key,
      reason: 'phone',
      label: sorted[0].phone.trim(),
      customers: sorted,
    });
  }

  return groups.sort((a, b) => {
    if (a.reason !== b.reason) return a.reason === 'name' ? -1 : 1;
    if (b.customers.length !== a.customers.length) return b.customers.length - a.customers.length;
    return a.label.localeCompare(b.label, 'it', { sensitivity: 'base' });
  });
}

/**
 * Computes the next available "(N)" suffixed firstName for a single duplicate customer,
 * ensuring no collision against any existing customer in the same surname + base-firstName family.
 */
export function getNextDuplicateSuffixName(
  customer: Customer,
  allCustomers: Customer[]
): { nextFirstName: string; occurrenceNumber: number } {
  const cleanFirst = (customer.firstName || '').trim().replace(/\s+/g, ' ');
  const baseFirst = stripDuplicateNameSuffix(cleanFirst) || cleanFirst || 'Cliente';
  const normLast = normalizePersonText(customer.lastName || '');
  const normBaseFirst = normalizePersonText(baseFirst);

  const usedIndices = new Set<number>([1]);
  for (const other of allCustomers) {
    if (other.id === customer.id) continue;
    if (normalizePersonText(other.lastName || '') !== normLast) continue;
    if (normalizePersonText(stripDuplicateNameSuffix(other.firstName || '')) !== normBaseFirst) {
      continue;
    }
    usedIndices.add(parseDuplicateNameIndex(other.firstName || ''));
  }

  let candidate = 2;
  while (usedIndices.has(candidate)) {
    candidate += 1;
  }

  return {
    nextFirstName: `${baseFirst} (${candidate})`,
    occurrenceNumber: candidate,
  };
}

/**
 * Builds a collision-free rename plan adding "(2)", "(3)", ... suffixes to all duplicate
 * occurrences after the first (oldest) contact in one or more duplicate groups.
 */
export function buildDuplicateSuffixRenames(
  groups: CustomerDuplicateGroup[],
  allCustomers: Customer[]
): CustomerDuplicateSuffixRename[] {
  const workingCustomers = allCustomers.map((c) => ({ ...c }));
  const plan: CustomerDuplicateSuffixRename[] = [];
  const plannedIds = new Set<string>();

  for (const group of groups) {
    if (group.customers.length < 2) continue;
    const sorted = [...group.customers].sort(compareCustomersChronologically);
    // Keep the first (original) occurrence untouched; suffix occurrences 2..N
    for (let i = 1; i < sorted.length; i++) {
      const target = sorted[i];
      if (plannedIds.has(target.id)) continue;
      const workingTarget = workingCustomers.find((c) => c.id === target.id) ?? target;
      const { nextFirstName, occurrenceNumber } = getNextDuplicateSuffixName(
        workingTarget,
        workingCustomers
      );
      if (normalizePersonText(workingTarget.firstName) === normalizePersonText(nextFirstName)) {
        continue;
      }
      plannedIds.add(target.id);
      workingTarget.firstName = nextFirstName;
      plan.push({
        customer: target,
        nextFirstName,
        occurrenceNumber,
      });
    }
  }

  return plan;
}

export const BUILTIN_CUSTOMER_FIELD_IDS = [
  'lastName',
  'firstName',
  'phone',
  'phone2',
  'email',
  'notes',
] as const;

export type BuiltInCustomerFieldId = (typeof BUILTIN_CUSTOMER_FIELD_IDS)[number];

const BUILTIN_CUSTOMER_FIELD_SET = new Set<string>(BUILTIN_CUSTOMER_FIELD_IDS);

const VALID_CUSTOMER_FIELD_TYPES = new Set<CustomerFieldInputType>([
  'text',
  'tel',
  'email',
  'number',
  'date',
  'textarea',
]);

export const DEFAULT_CUSTOMER_FIELDS: CustomerFieldConfig[] = [
  {
    id: 'lastName',
    label: 'Cognome',
    type: 'text',
    placeholder: '',
    required: true,
    visible: true,
    order: 0,
    builtIn: true,
  },
  {
    id: 'firstName',
    label: 'Nome',
    type: 'text',
    placeholder: '',
    required: true,
    visible: true,
    order: 1,
    builtIn: true,
  },
  {
    id: 'phone',
    label: 'Cellulare',
    type: 'tel',
    placeholder: '',
    required: true,
    visible: true,
    order: 2,
    builtIn: true,
  },
  {
    id: 'phone2',
    label: 'Telefono 2',
    type: 'tel',
    placeholder: '',
    required: false,
    visible: true,
    order: 3,
    builtIn: true,
  },
  {
    id: 'email',
    label: 'e-mail',
    type: 'email',
    placeholder: 'es. nome@dominio.it',
    required: false,
    visible: true,
    order: 4,
    builtIn: true,
  },
  {
    id: 'notes',
    label: 'Note',
    type: 'text',
    placeholder: '',
    required: false,
    visible: true,
    order: 5,
    builtIn: true,
  },
];

export function isBuiltInCustomerFieldId(id: string): id is BuiltInCustomerFieldId {
  return BUILTIN_CUSTOMER_FIELD_SET.has(id);
}

export function createCustomCustomerFieldId(label: string, existingIds: string[]): string {
  const used = new Set(existingIds);
  const slug = label
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const base = `cf_${slug || 'campo'}`;
  if (!used.has(base)) return base;
  let i = 2;
  while (used.has(`${base}_${i}`)) {
    i += 1;
  }
  return `${base}_${i}`;
}

export function normalizeCustomerFields(raw?: unknown): CustomerFieldConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CUSTOMER_FIELDS.map((f) => ({ ...f }));
  }

  const defaultById = new Map(DEFAULT_CUSTOMER_FIELDS.map((f) => [f.id, f]));
  const seen = new Set<string>();
  const cleaned: CustomerFieldConfig[] = [];

  for (let i = 0; i < raw.length && cleaned.length < 30; i++) {
    const entry = raw[i] as Partial<CustomerFieldConfig> | null;
    if (!entry || typeof entry !== 'object') continue;
    const rawId = typeof entry.id === 'string' ? entry.id.trim().slice(0, 64) : '';
    if (!rawId || seen.has(rawId) || rawId === '__proto__' || rawId === 'constructor' || rawId === 'prototype') {
      continue;
    }
    const defaultDef = defaultById.get(rawId);
    const builtIn = isBuiltInCustomerFieldId(rawId);
    const label =
      typeof entry.label === 'string' && entry.label.trim()
        ? entry.label.trim().slice(0, 60)
        : defaultDef?.label || '';
    if (!label) continue;

    const rawType = entry.type;
    const type: CustomerFieldInputType =
      builtIn && defaultDef
        ? defaultDef.type
        : typeof rawType === 'string' && VALID_CUSTOMER_FIELD_TYPES.has(rawType as CustomerFieldInputType)
          ? (rawType as CustomerFieldInputType)
          : 'text';

    const placeholder =
      typeof entry.placeholder === 'string'
        ? entry.placeholder.trim().slice(0, 100)
        : defaultDef?.placeholder || '';

    const required =
      rawId === 'firstName'
        ? true
        : typeof entry.required === 'boolean'
          ? entry.required
          : Boolean(defaultDef?.required);

    const visible =
      rawId === 'firstName'
        ? true
        : typeof entry.visible === 'boolean'
          ? entry.visible
          : true;

    const order =
      typeof entry.order === 'number' && Number.isFinite(entry.order) ? entry.order : i;

    seen.add(rawId);
    cleaned.push({
      id: rawId,
      label,
      type,
      placeholder,
      required,
      visible,
      order,
      builtIn,
    });
  }

  if (cleaned.length === 0) {
    return DEFAULT_CUSTOMER_FIELDS.map((f) => ({ ...f }));
  }

  // Always guarantee primary "firstName" field exists and is visible
  if (!seen.has('firstName')) {
    const defaultFirstName = defaultById.get('firstName')!;
    cleaned.unshift({ ...defaultFirstName, order: -1 });
  }

  const sorted = cleaned
    .sort((a, b) => a.order - b.order)
    .map((item, idx) => ({ ...item, order: idx }));

  if (!sorted.some((f) => f.visible)) {
    const firstNameField = sorted.find((f) => f.id === 'firstName') ?? sorted[0];
    firstNameField.visible = true;
  }

  return sorted;
}

const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeCustomerCustomFields(raw?: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawValue] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 40) break;
    const key = rawKey.trim().slice(0, 64);
    if (!key || FORBIDDEN_RECORD_KEYS.has(key) || BUILTIN_CUSTOMER_FIELD_SET.has(key)) continue;
    if (typeof rawValue !== 'string' && typeof rawValue !== 'number') continue;
    const val = String(rawValue).trim().slice(0, 500);
    if (val.length === 0) continue;
    result[key] = val;
    count += 1;
  }
  return result;
}

export function buildDuplicatedRepairPayload(
  source: RepairTicket,
  now: Date = new Date()
): Partial<RepairTicket> {
  const stamp = now.getTime();
  const suffix = Math.random().toString(36).slice(2, 6);
  const todayIso = getItalianDateInputValue(now);

  return {
    customerId: source.customerId || '',
    customerFirstName: source.customerFirstName || '',
    customerLastName: source.customerLastName || '',
    customerPhone: source.customerPhone || '',
    customerPhone2: source.customerPhone2 || '',
    customerEmail: source.customerEmail || '',
    customerNotes: source.customerNotes || '',
    deviceType: source.deviceType || '',
    brand: source.brand || '',
    model: source.model || '',
    imeiOrSerial: source.imeiOrSerial || '',
    unlockCode: source.unlockCode || '',
    unlockCodePrivacy: Boolean(source.unlockCodePrivacy),
    unlockPattern: Array.isArray(source.unlockPattern) ? [...source.unlockPattern] : [],
    deliveredAccessories: source.deliveredAccessories || '',
    checklist: source.checklist
      ? {
          schermo: { ...source.checklist.schermo },
          scocca: { ...source.checklist.scocca },
          fotocamera: { ...source.checklist.fotocamera },
          accensione: { ...source.checklist.accensione },
        }
      : undefined,
    aestheticNotes: source.aestheticNotes,
    aestheticPhotos: Array.isArray(source.aestheticPhotos)
      ? source.aestheticPhotos.map((photo, idx) => ({
          ...photo,
          id: `photo_dup_${stamp}_${idx}_${suffix}`,
        }))
      : [],
    reportedIssue: source.reportedIssue || '',
    entryDate: todayIso,
    estimatedDeliveryDate: source.estimatedDeliveryDate || '',
    quoteDescription: source.quoteDescription || '',
    quoteAmount: source.quoteAmount,
    quoteConfirmed: Boolean(source.quoteConfirmed),
    quoteRejected: Boolean(source.quoteRejected) && !Boolean(source.quoteConfirmed),
    depositAmount: source.depositAmount,
    warranty90Days: Boolean(source.warranty90Days),
    warrantyPurchase: Boolean(source.warrantyPurchase),
    warrantyExternalManagement: Boolean(source.warrantyExternalManagement),
    courtesyDeviceDelivered: Boolean(source.courtesyDeviceDelivered),
    courtesyDeviceDetails: source.courtesyDeviceDetails || '',
    courtesyAccessoriesDelivered: Boolean(source.courtesyAccessoriesDelivered),
    courtesyAccessoriesDetails: source.courtesyAccessoriesDetails || '',
    internalNotes: source.internalNotes || '',
    repairSectionEnabled: Boolean(source.repairSectionEnabled),
    repairNotes: source.repairNotes || '',
    deliveryNotesEnabled: Boolean(source.deliveryNotesEnabled),
    deliveryNotes: source.deliveryNotes || '',
    repairDiscount: source.repairDiscount,
    urgent: Boolean(source.urgent),
    customerSignature: source.customerSignature,
    customerSignatureSignedAt: source.customerSignatureSignedAt,
    attachmentNotes: source.attachmentNotes || '',
    attachments: Array.isArray(source.attachments)
      ? source.attachments.map((att, idx) => ({
          ...att,
          id: `att_dup_${stamp}_${idx}_${suffix}`,
        }))
      : [],
    statusId: source.statusId,
    costItems: Array.isArray(source.costItems)
      ? source.costItems.map((item, idx) => ({
          ...item,
          id: `ci_dup_${stamp}_${idx}_${suffix}`,
        }))
      : [],
    vatRate: source.vatRate,
    pricesIncludeVat: source.pricesIncludeVat,
    assignedOperator: source.assignedOperator,
  };
}

export function buildCustomerPrefillFromRepair(source: RepairTicket): Partial<Customer> {
  return {
    id: source.customerId || '',
    firstName: source.customerFirstName || '',
    lastName: source.customerLastName || '',
    phone: source.customerPhone || '',
    phone2: source.customerPhone2 || '',
    email: source.customerEmail || '',
    notes: source.customerNotes || '',
  };
}

const VALID_PNG_SIGNATURE_DATA_URL_REGEX = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

export function toSentenceCaseText(value: string): string {
  if (!value) return '';
  let result = '';
  let capitalizeNext = true;

  for (const ch of value) {
    if (ch === '.') {
      result += ch;
      capitalizeNext = true;
    } else if (capitalizeNext) {
      if (/^\p{L}$/u.test(ch)) {
        result += ch.toLocaleUpperCase('it-IT');
        capitalizeNext = false;
      } else if (/^\s$/u.test(ch)) {
        result += ch;
      } else {
        result += ch;
        capitalizeNext = false;
      }
    } else {
      result += ch;
    }
  }

  return result;
}

export function isValidPngSignatureDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (SAFE_INTERNAL_PNG_MEDIA_URL_REGEX.test(value.trim())) return true;
  return (
    value.length >= 100 &&
    value.length <= 2_000_000 &&
    VALID_PNG_SIGNATURE_DATA_URL_REGEX.test(value)
  );
}

function sortOperatorsByLatestSignature(ops: Operator[]): Operator[] {
  return [...ops].sort((a, b) => {
    const tA = a.signatureSignedAt ? Date.parse(a.signatureSignedAt) : 0;
    const tB = b.signatureSignedAt ? Date.parse(b.signatureSignedAt) : 0;
    const safeA = Number.isFinite(tA) ? tA : 0;
    const safeB = Number.isFinite(tB) ? tB : 0;
    return safeB - safeA;
  });
}

export function resolveTechnicianSignatureForReceipt(
  repair: RepairTicket,
  operators: Operator[] = [],
  currentOperator?: Operator | null,
  settings?: ShopSettings | null
): { signatureDataUrl: string; technicianName: string } | null {
  const activeWithSignature = sortOperatorsByLatestSignature(
    operators.filter((op) => op.active !== false && isValidPngSignatureDataUrl(op.signatureDataUrl))
  );

  const assignedNorm = (repair.assignedOperator || '').trim().toLowerCase();
  if (assignedNorm) {
    const exactTech = activeWithSignature.find(
      (op) =>
        op.role === 'tecnico' &&
        (op.displayName.trim().toLowerCase() === assignedNorm ||
          op.username.trim().toLowerCase() === assignedNorm)
    );
    if (exactTech && exactTech.signatureDataUrl) {
      return {
        signatureDataUrl: exactTech.signatureDataUrl,
        technicianName: exactTech.displayName,
      };
    }
    const exactAny = activeWithSignature.find(
      (op) =>
        op.displayName.trim().toLowerCase() === assignedNorm ||
        op.username.trim().toLowerCase() === assignedNorm
    );
    if (exactAny && exactAny.signatureDataUrl) {
      return {
        signatureDataUrl: exactAny.signatureDataUrl,
        technicianName: exactAny.displayName,
      };
    }
  }

  if (currentOperator) {
    const refreshedCurrent =
      activeWithSignature.find((op) => op.id === currentOperator.id) ?? currentOperator;
    if (
      refreshedCurrent.role === 'tecnico' &&
      isValidPngSignatureDataUrl(refreshedCurrent.signatureDataUrl)
    ) {
      return {
        signatureDataUrl: refreshedCurrent.signatureDataUrl,
        technicianName: refreshedCurrent.displayName,
      };
    }
  }

  const fallbackTech = activeWithSignature.find((op) => op.role === 'tecnico');
  if (fallbackTech && fallbackTech.signatureDataUrl) {
    return {
      signatureDataUrl: fallbackTech.signatureDataUrl,
      technicianName: fallbackTech.displayName,
    };
  }

  if (settings && isValidPngSignatureDataUrl(settings.technicianSignature)) {
    return {
      signatureDataUrl: settings.technicianSignature,
      technicianName: settings.technicianSignatureName?.trim() || 'Tecnico',
    };
  }

  const anyDeposited = activeWithSignature[0];
  if (anyDeposited && anyDeposited.signatureDataUrl) {
    return {
      signatureDataUrl: anyDeposited.signatureDataUrl,
      technicianName: anyDeposited.displayName,
    };
  }

  return null;
}

export const A4_PAGE_WIDTH_MM = 210;
export const A4_PAGE_HEIGHT_MM = 297;
export const A4_PRINT_MARGIN_MM = 8;
export const A4_PRINTABLE_WIDTH_MM = A4_PAGE_WIDTH_MM - A4_PRINT_MARGIN_MM * 2; // 194mm
export const A4_PRINTABLE_HEIGHT_MM = A4_PAGE_HEIGHT_MM - A4_PRINT_MARGIN_MM * 2; // 281mm

export function calculateA4AutoFitScale(
  contentHeightPx: number,
  availableHeightPx: number,
  options?: { minScale?: number; safetyBufferPx?: number }
): { scale: number; fitsWithoutScaling: boolean; scaledHeightPx: number } {
  const minScale = options?.minScale ?? 0.55;
  const safetyBufferPx = options?.safetyBufferPx ?? 8;

  if (
    !Number.isFinite(contentHeightPx) ||
    contentHeightPx <= 0 ||
    !Number.isFinite(availableHeightPx) ||
    availableHeightPx <= safetyBufferPx
  ) {
    return {
      scale: 1,
      fitsWithoutScaling: true,
      scaledHeightPx: Math.max(0, Math.ceil(contentHeightPx || 0)),
    };
  }

  const targetHeightPx = availableHeightPx - safetyBufferPx;
  if (contentHeightPx <= targetHeightPx) {
    return {
      scale: 1,
      fitsWithoutScaling: true,
      scaledHeightPx: Math.ceil(contentHeightPx),
    };
  }

  const rawScale = targetHeightPx / contentHeightPx;
  const scale = Math.max(minScale, Math.min(1, Math.floor(rawScale * 1000) / 1000));
  return {
    scale,
    fitsWithoutScaling: false,
    scaledHeightPx: Math.ceil(contentHeightPx * scale),
  };
}

export const COMPLETED_APPOINTMENT_RETENTION_HOURS = 48;
export const COMPLETED_APPOINTMENT_RETENTION_MS =
  COMPLETED_APPOINTMENT_RETENTION_HOURS * 60 * 60 * 1000;

export function isCompletedAppointmentExpired(
  appointment: Pick<Appointment, 'status' | 'completedAt' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): boolean {
  if (appointment.status !== 'completato') return false;
  const referenceIso = appointment.completedAt || appointment.updatedAt || appointment.createdAt;
  if (!referenceIso) return false;
  const completedMs = Date.parse(referenceIso);
  if (!Number.isFinite(completedMs)) return false;
  return nowMs - completedMs >= COMPLETED_APPOINTMENT_RETENTION_MS;
}

export function partitionExpiredCompletedAppointments(
  appointments: Appointment[],
  nowMs = Date.now()
): { active: Appointment[]; expiredIds: string[] } {
  const active: Appointment[] = [];
  const expiredIds: string[] = [];
  for (const apt of appointments) {
    if (isCompletedAppointmentExpired(apt, nowMs)) {
      expiredIds.push(apt.id);
    } else {
      active.push(apt);
    }
  }
  return { active, expiredIds };
}

export const COMPLETED_REMINDER_RETENTION_MINUTES = 120;
export const COMPLETED_REMINDER_RETENTION_MS =
  COMPLETED_REMINDER_RETENTION_MINUTES * 60 * 1000;

export function isCompletedReminderExpired(
  reminder: Pick<Reminder, 'status' | 'completedAt' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): boolean {
  if (reminder.status !== 'completato') return false;
  const referenceIso = reminder.completedAt || reminder.updatedAt || reminder.createdAt;
  if (!referenceIso) return false;
  const completedMs = Date.parse(referenceIso);
  if (!Number.isFinite(completedMs)) return false;
  return nowMs - completedMs >= COMPLETED_REMINDER_RETENTION_MS;
}

export function partitionExpiredCompletedReminders(
  reminders: Reminder[],
  nowMs = Date.now()
): { active: Reminder[]; expiredIds: string[] } {
  const active: Reminder[] = [];
  const expiredIds: string[] = [];
  for (const item of reminders) {
    if (isCompletedReminderExpired(item, nowMs)) {
      expiredIds.push(item.id);
    } else {
      active.push(item);
    }
  }
  return { active, expiredIds };
}

export function getReminderAutoDeleteRemainingMinutes(
  reminder: Pick<Reminder, 'status' | 'completedAt' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): number | null {
  if (reminder.status !== 'completato') return null;
  const referenceIso = reminder.completedAt || reminder.updatedAt || reminder.createdAt;
  if (!referenceIso) return null;
  const completedMs = Date.parse(referenceIso);
  if (!Number.isFinite(completedMs)) return null;
  const remainingMs = COMPLETED_REMINDER_RETENTION_MS - (nowMs - completedMs);
  if (remainingMs <= 0) return 0;
  return Math.ceil(remainingMs / 60000);
}

export function sortAndFilterReminders(
  reminders: Reminder[],
  options?: { query?: string; statusFilter?: 'all' | 'attivo' | 'completato' }
): Reminder[] {
  const q = (options?.query || '').trim().toLocaleLowerCase('it-IT');
  const statusFilter = options?.statusFilter || 'all';

  return [...reminders]
    .filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      const dateParts = item.date.split('-');
      const italianDate =
        dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}` : item.date;
      const haystack = `${item.date} ${italianDate} ${item.customerName} ${item.phone} ${item.activity}`
        .toLocaleLowerCase('it-IT');
      return haystack.includes(q);
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'attivo' ? -1 : 1;
      }
      if (a.status === 'attivo') {
        const dateCmp = (a.date || '').localeCompare(b.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      }
      const aDone = a.completedAt || a.updatedAt || '';
      const bDone = b.completedAt || b.updatedAt || '';
      return bDone.localeCompare(aDone);
    });
}

export function buildAppointmentReminderWhatsAppMessage(
  appointment: Pick<Appointment, 'customerName' | 'date' | 'timeSlot' | 'deviceModel' | 'reason'>,
  shopName: string
): string {
  const customer = (appointment.customerName || '').trim();
  const greeting = customer ? `Gentile ${customer},` : 'Buongiorno,';
  const center = (shopName || '').trim() || 'il nostro centro assistenza';
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((appointment.date || '').trim());
  const formattedDate = dateMatch
    ? `${dateMatch[3]}/${dateMatch[2]}/${dateMatch[1]}`
    : (appointment.date || '').trim();
  const slot = (appointment.timeSlot || '').trim();
  const device = (appointment.deviceModel || '').trim();
  const reason = (appointment.reason || '').trim();

  const datePart = formattedDate ? ` per il giorno ${formattedDate}` : '';
  const slotPart = slot ? ` nella fascia oraria ${slot}` : '';
  const devicePart = device ? ` (dispositivo: ${device})` : '';
  const reasonPart = reason ? ` — ${reason}` : '';

  return `${greeting} le confermiamo il suo appuntamento presso ${center}${datePart}${slotPart}${devicePart}${reasonPart}. La aspettiamo in negozio!`;
}

export function splitCustomerFullName(fullName: string): { firstName: string; lastName: string } {
  const cleaned = (fullName || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { firstName: '', lastName: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

export function formatCustomerDirectoryDisplayName(
  customer: Pick<Customer, 'firstName' | 'lastName'>
): string {
  return `${customer.firstName || ''} ${customer.lastName || ''}`.trim().replace(/\s+/g, ' ');
}

export function findCustomerForAppointment(
  customers: Customer[],
  input: {
    customerId?: string;
    customerName?: string;
    customerFirstName?: string;
    customerLastName?: string;
    phone?: string;
  }
): Customer | undefined {
  const targetId = (input.customerId || '').trim();
  if (targetId) {
    const byId = customers.find((c) => c.id === targetId);
    if (byId) return byId;
  }

  const targetFirst = normalizePersonNamePart(input.customerFirstName);
  const targetLast = normalizePersonNamePart(input.customerLastName);
  const composedInputName = composeCounterOrderCustomerName(
    input.customerFirstName,
    input.customerLastName,
    input.customerName
  );
  const normName = normalizePersonNamePart(composedInputName);
  if (!normName) return undefined;

  const targetPhone = normalizePhoneDigits(input.phone);
  const nameMatches = customers.filter((c) => {
    const cFirst = normalizePersonNamePart(c.firstName);
    const cLast = normalizePersonNamePart(c.lastName);
    if (targetFirst && targetLast && cFirst === targetFirst && cLast === targetLast) {
      return true;
    }
    const firstLast = normalizePersonNamePart(`${c.firstName || ''} ${c.lastName || ''}`);
    const lastFirst = normalizePersonNamePart(`${c.lastName || ''} ${c.firstName || ''}`);
    return firstLast === normName || lastFirst === normName;
  });

  if (nameMatches.length === 0) return undefined;
  if (nameMatches.length === 1 || !targetPhone) return nameMatches[0];

  const withSamePhone = nameMatches.find(
    (c) =>
      normalizePhoneDigits(c.phone) === targetPhone ||
      normalizePhoneDigits(c.phone2) === targetPhone
  );
  return withSamePhone ?? nameMatches[0];
}

export interface RepairDevicePrefill {
  deviceType?: string;
  brand: string;
  model: string;
  reportedIssue: string;
}

const APPLE_MODEL_PREFIXES = ['iphone', 'ipad', 'macbook', 'imac', 'apple watch', 'airpods'];

export function parseDeviceBrandAndModel(
  rawDeviceModel: string,
  knownBrands: string[] = DEFAULT_DEVICE_BRANDS
): { brand: string; model: string } {
  const cleaned = (rawDeviceModel || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { brand: '', model: '' };

  const lower = cleaned.toLowerCase();
  const sortedBrands = [...knownBrands]
    .map((b) => b.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  for (const brand of sortedBrands) {
    const brandLower = brand.toLowerCase();
    if (lower === brandLower) {
      return { brand, model: '' };
    }
    if (lower.startsWith(`${brandLower} `)) {
      return {
        brand,
        model: cleaned.slice(brand.length).trim(),
      };
    }
  }

  if (APPLE_MODEL_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix} `))) {
    const appleBrand = sortedBrands.find((b) => b.toLowerCase() === 'apple') || 'APPLE';
    return { brand: appleBrand, model: cleaned };
  }

  return { brand: '', model: cleaned };
}

export function buildRepairPrefillFromAppointment(
  appointment: Pick<
    Appointment,
    'customerId' | 'customerName' | 'customerFirstName' | 'customerLastName' | 'phone' | 'deviceModel' | 'reason'
  >,
  customers: Customer[],
  knownBrands: string[] = DEFAULT_DEVICE_BRANDS
): { prefillCustomer: Partial<Customer>; prefillDevice: RepairDevicePrefill } {
  const matched = findCustomerForAppointment(customers, appointment);
  const explicitFirst = (appointment.customerFirstName || '').trim();
  const explicitLast = (appointment.customerLastName || '').trim();
  const split =
    explicitFirst || explicitLast
      ? { firstName: explicitFirst, lastName: explicitLast }
      : splitCustomerFullName(appointment.customerName);

  const prefillCustomer: Partial<Customer> = matched
    ? {
        id: matched.id,
        firstName: matched.firstName,
        lastName: matched.lastName,
        phone: matched.phone || appointment.phone || '',
        phone2: matched.phone2 || '',
        email: matched.email || '',
        notes: matched.notes || '',
      }
    : {
        firstName: split.firstName,
        lastName: split.lastName,
        phone: (appointment.phone || '').trim(),
      };

  const { brand, model } = parseDeviceBrandAndModel(appointment.deviceModel || '', knownBrands);

  return {
    prefillCustomer,
    prefillDevice: {
      brand,
      model,
      reportedIssue: (appointment.reason || '').trim(),
    },
  };
}

export const DELIVERED_ORDER_RETENTION_HOURS = 24;
export const DELIVERED_ORDER_RETENTION_MS =
  DELIVERED_ORDER_RETENTION_HOURS * 60 * 60 * 1000;

/**
 * Only counter accessory orders ("Ordini al banco") can transition to "consegnato"
 * (and subsequently auto-purge after 24h). Laboratory / quote spare parts
 * ("Ricambio · Preventivi" / "Ordini laboratorio") stop at "disponibile" ("Segna arrivato")
 * so they remain permanently preserved in the Preventivi catalog.
 */
export function canOrderTransitionToDelivered(
  spare: Partial<Pick<SparePart, 'itemType' | 'category'>>
): boolean {
  return isAccessoryOrder({ itemType: spare.itemType, category: spare.category ?? '' });
}

/**
 * Normalizes a spare part order status for its item type: laboratory/quote spare parts
 * cannot be assigned "consegnato" and are capped at "disponibile" ("Arrivato / Pronto").
 */
export function sanitizeSpareStatusForItemType(
  status: SparePart['status'],
  itemType?: SparePart['itemType'],
  category?: string
): SparePart['status'] {
  if (status === 'consegnato' && !canOrderTransitionToDelivered({ itemType, category })) {
    return 'disponibile';
  }
  return status;
}

/**
 * Determines whether a SparePart record should appear in the "Ordini ricambi e accessori" list.
 * - Counter accessory orders ("Ordini al banco") remain visible across all statuses (including
 *   "disponibile" for customer pickup and "consegnato" until auto-purge).
 * - Laboratory / Preventivi spare parts ("ricambio") are removed from the orders list as soon
 *   as they become "disponibile", while staying permanently available in the Preventivi catalog.
 */
export function isVisibleInOrdersList(
  spare: Partial<Pick<SparePart, 'itemType' | 'category' | 'status'>>
): boolean {
  if (isAccessoryOrder({ itemType: spare.itemType, category: spare.category ?? '' })) {
    return true;
  }
  return spare.status !== 'disponibile';
}

export interface OrdersSidebarCounts {
  daOrdinare: number;
  ordinati: number;
  arrivati: number;
}

/**
 * Computes the three status counts shown on the sidebar "Ordini" button
 * (matching the items visible in the Ordini section):
 * - daOrdinare: lab spares + counter accessories in "da_ordinare"
 * - ordinati: lab spares + counter accessories in "ordinato"
 * - arrivati: visible arrived orders ("disponibile", i.e. counter orders ready for pickup)
 */
export function getOrdersSidebarCounts(
  spares: Array<Partial<Pick<SparePart, 'itemType' | 'category' | 'status'>>>
): OrdersSidebarCounts {
  let daOrdinare = 0;
  let ordinati = 0;
  let arrivati = 0;
  for (const spare of spares) {
    if (!isVisibleInOrdersList(spare)) continue;
    if (spare.status === 'da_ordinare') {
      daOrdinare += 1;
    } else if (spare.status === 'ordinato') {
      ordinati += 1;
    } else if (spare.status === 'disponibile') {
      arrivati += 1;
    }
  }
  return { daOrdinare, ordinati, arrivati };
}

export function isDeliveredOrderExpired(
  spare: Pick<SparePart, 'status' | 'deliveredAt' | 'updatedAt' | 'createdAt' | 'itemType' | 'category'>,
  nowMs = Date.now()
): boolean {
  if (spare.status !== 'consegnato') return false;
  if (!canOrderTransitionToDelivered(spare)) return false;
  const referenceIso = spare.deliveredAt || spare.updatedAt || spare.createdAt;
  if (!referenceIso) return false;
  const deliveredMs = Date.parse(referenceIso);
  if (!Number.isFinite(deliveredMs)) return false;
  return nowMs - deliveredMs >= DELIVERED_ORDER_RETENTION_MS;
}

export function partitionExpiredDeliveredOrders(
  spares: SparePart[],
  nowMs = Date.now()
): { active: SparePart[]; expiredIds: string[] } {
  const active: SparePart[] = [];
  const expiredIds: string[] = [];
  for (const sp of spares) {
    if (isDeliveredOrderExpired(sp, nowMs)) {
      expiredIds.push(sp.id);
    } else {
      active.push(sp);
    }
  }
  return { active, expiredIds };
}

const MAX_AUTO_PRICE_DIGITS = 9; // up to 9.999.999,99 €

/**
 * Formats a numeric Euro price for the global auto-comma price input (e.g. 12.5 -> "12,50").
 * Returns empty string for 0/empty so placeholder "0,00" is displayed cleanly.
 */
export function formatPriceValueForAutoInput(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return '';
  }
  const cents = Math.round(value * 100);
  if (cents <= 0) return '';
  const euros = Math.floor(cents / 100);
  const remCents = cents % 100;
  return `${euros},${String(remCents).padStart(2, '0')}`;
}

/**
 * Global auto-comma price entry rule:
 * Typing digits without pressing comma shifts digits into cents automatically:
 * "5" -> "0,05" (0.05), "50" -> "0,50" (0.50), "500" -> "5,00" (5.00), "1250" -> "12,50" (12.50).
 * Pressing comma or dot is harmlessly ignored so typing "12,50" also yields "12,50".
 */
export function parseAutoDecimalPriceTyping(raw: string): { formatted: string; amount: number } {
  const digitsOnly = (raw || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_AUTO_PRICE_DIGITS);
  if (!digitsOnly) {
    return { formatted: '', amount: 0 };
  }
  const cents = Number.parseInt(digitsOnly, 10);
  if (!Number.isFinite(cents) || cents <= 0) {
    return { formatted: '', amount: 0 };
  }
  const amount = Math.round(cents) / 100;
  return {
    formatted: formatPriceValueForAutoInput(amount),
    amount,
  };
}

/**
 * Parses pasted price text:
 * - If pasted text explicitly contains a decimal separator (e.g. "49,5", "49.90", "1.250,50"),
 *   interprets it as a standard decimal Euro amount and formats to "XX,XX".
 * - Otherwise applies the standard auto-comma digit-shifting rule.
 */
export function parsePastedEuroPrice(pasted: string): { formatted: string; amount: number } {
  const trimmed = (pasted || '').trim().replace(/€/g, '').replace(/\s+/g, '');
  if (!trimmed) return { formatted: '', amount: 0 };

  if (/[.,]/.test(trimmed)) {
    let normalized = trimmed;
    if (trimmed.includes(',') && trimmed.includes('.')) {
      // Determine whichever separator comes last as the decimal separator
      if (trimmed.lastIndexOf(',') > trimmed.lastIndexOf('.')) {
        normalized = trimmed.replace(/\./g, '').replace(',', '.');
      } else {
        normalized = trimmed.replace(/,/g, '');
      }
    } else if (trimmed.includes(',')) {
      normalized = trimmed.replace(',', '.');
    }
    const parsed = Number.parseFloat(normalized);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { formatted: '', amount: 0 };
    }
    const cents = Math.min(Math.round(parsed * 100), 999_999_999);
    const amount = cents / 100;
    return {
      formatted: formatPriceValueForAutoInput(amount),
      amount,
    };
  }

  return parseAutoDecimalPriceTyping(trimmed);
}

export type RepairQuoteDecision = 'accepted' | 'rejected' | 'none';

export function getRepairQuoteDecision(
  repair: Pick<RepairTicket, 'quoteConfirmed' | 'quoteRejected'>
): RepairQuoteDecision {
  if (repair.quoteConfirmed) return 'accepted';
  if (repair.quoteRejected) return 'rejected';
  return 'none';
}

export interface RepairUnlockSummary {
  used: boolean;
  label: string;
  tooltip: string;
}

/**
 * Determines whether the PIN / Segno section of a repair ticket has any data
 * (PIN code, Privacy flag, or unlock pattern) and returns a compact label + tooltip.
 */
export function getRepairUnlockSummary(
  repair: Pick<RepairTicket, 'unlockCode' | 'unlockCodePrivacy' | 'unlockPattern'>
): RepairUnlockSummary {
  const trimmedPin = (repair.unlockCode || '').trim();
  const pattern = sanitizeUnlockPattern(repair.unlockPattern);
  const hasPrivacy = Boolean(repair.unlockCodePrivacy);
  const hasPin = trimmedPin.length > 0;
  const hasPattern = pattern.length > 0;

  if (!hasPrivacy && !hasPin && !hasPattern) {
    return {
      used: false,
      label: 'Vuoto',
      tooltip: 'Sezione PIN / Segno vuota',
    };
  }

  if (hasPrivacy) {
    return {
      used: true,
      label: 'Privacy',
      tooltip: 'Codice di sblocco non fornito dal cliente per privacy',
    };
  }

  const patternText = hasPattern ? formatUnlockPattern(pattern) : '';

  if (hasPin && hasPattern) {
    return {
      used: true,
      label: 'PIN + Segno',
      tooltip: `PIN: ${trimmedPin} · Segno: ${patternText}`,
    };
  }

  if (hasPin) {
    return {
      used: true,
      label: `PIN: ${trimmedPin}`,
      tooltip: `Codice PIN: ${trimmedPin}`,
    };
  }

  return {
    used: true,
    label: 'Segno',
    tooltip: `Segno di sblocco: ${patternText}`,
  };
}

export type CounterOrderRequiredFieldKey =
  | 'customerName'
  | 'customerLastName'
  | 'customerFirstName'
  | 'customerPhone'
  | 'model'
  | 'price';

export interface CounterOrderValidationResult {
  valid: boolean;
  missingKeys: CounterOrderRequiredFieldKey[];
  missingLabels: string[];
  errorMessage: string;
}

/**
 * Composes the full display name for a counter order from separate Nome and Cognome fields.
 */
export function composeCounterOrderCustomerName(
  firstName?: string,
  lastName?: string,
  fallbackName?: string
): string {
  const first = (firstName || '').trim();
  const last = (lastName || '').trim();
  if (first || last) {
    return `${first} ${last}`.trim().replace(/\s+/g, ' ');
  }
  return (fallbackName || '').trim().replace(/\s+/g, ' ');
}

/**
 * Validates required fields for "Nuovo ordine al banco":
 * Cognome, Nome (or legacy Cliente), Recapito telefonico, Descrizione articolo, Costo tot (> 0).
 * Acconto (depositAmount) is optional.
 */
export function validateCounterOrderDraft(
  draft: Pick<
    Partial<SparePart>,
    | 'customerName'
    | 'customerLastName'
    | 'customerFirstName'
    | 'customerPhone'
    | 'model'
    | 'price'
    | 'depositAmount'
  >
): CounterOrderValidationResult {
  const missingKeys: CounterOrderRequiredFieldKey[] = [];
  const missingLabels: string[] = [];

  const usesSplitName =
    draft.customerLastName !== undefined || draft.customerFirstName !== undefined;
  if (usesSplitName) {
    if (!(draft.customerLastName || '').trim()) {
      missingKeys.push('customerLastName');
      missingLabels.push('Cognome');
    }
    if (!(draft.customerFirstName || '').trim()) {
      missingKeys.push('customerFirstName');
      missingLabels.push('Nome');
    }
  } else if (!(draft.customerName || '').trim()) {
    missingKeys.push('customerName');
    missingLabels.push('Cliente');
  }
  if (!(draft.customerPhone || '').trim()) {
    missingKeys.push('customerPhone');
    missingLabels.push('Recapito');
  }
  if (!(draft.model || '').trim()) {
    missingKeys.push('model');
    missingLabels.push('Descrizione articolo');
  }
  if (!(typeof draft.price === 'number' && Number.isFinite(draft.price) && draft.price > 0)) {
    missingKeys.push('price');
    missingLabels.push('Costo tot');
  }

  return {
    valid: missingKeys.length === 0,
    missingKeys,
    missingLabels,
    errorMessage:
      missingLabels.length > 0
        ? `Compila i campi obbligatori: ${missingLabels.join(', ')}.`
        : '',
  };
}

export const DEFAULT_DELIVERED_ACCESSORIES = 'Nessuno';

export function isDefaultDeliveredAccessories(value?: string | null): boolean {
  const trimmed = (value || '').trim();
  return !trimmed || trimmed.toLowerCase() === DEFAULT_DELIVERED_ACCESSORIES.toLowerCase();
}

export function normalizeImeiSerialForLookup(value?: string | null): string {
  return (value || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function getRepairSortTimestamp(repair: Pick<RepairTicket, 'createdAt' | 'updatedAt'>): number {
  const created = Date.parse(repair.createdAt || '');
  if (Number.isFinite(created)) return created;
  const updated = Date.parse(repair.updatedAt || '');
  return Number.isFinite(updated) ? updated : 0;
}

/**
 * Returns all OTHER repairs belonging to the same customer as `currentRepair`,
 * matched by customerId, normalized phone/phone2 (>= 6 digits), or exact
 * normalized lastName + firstName, sorted newest first.
 */
export function findRelatedCustomerRepairs(
  currentRepair: Pick<
    RepairTicket,
    'id' | 'customerId' | 'customerLastName' | 'customerFirstName' | 'customerPhone' | 'customerPhone2'
  > | null,
  allRepairs: RepairTicket[]
): RepairTicket[] {
  if (!currentRepair) return [];

  const currentCustomerId = (currentRepair.customerId || '').trim();
  const currentPhones = new Set<string>();
  for (const rawPhone of [currentRepair.customerPhone, currentRepair.customerPhone2]) {
    const digits = normalizePhoneDigits(rawPhone || '');
    if (digits.length >= 6) {
      currentPhones.add(digits);
    }
  }
  const currentLast = normalizePersonNamePart(currentRepair.customerLastName || '');
  const currentFirst = normalizePersonNamePart(currentRepair.customerFirstName || '');
  const hasFullName = Boolean(currentLast && currentFirst);

  if (!currentCustomerId && currentPhones.size === 0 && !hasFullName) {
    return [];
  }

  return allRepairs
    .filter((candidate) => {
      if (!candidate || candidate.id === currentRepair.id) return false;

      if (currentCustomerId && (candidate.customerId || '').trim() === currentCustomerId) {
        return true;
      }

      if (currentPhones.size > 0) {
        const candPhone1 = normalizePhoneDigits(candidate.customerPhone || '');
        const candPhone2 = normalizePhoneDigits(candidate.customerPhone2 || '');
        if (
          (candPhone1.length >= 6 && currentPhones.has(candPhone1)) ||
          (candPhone2.length >= 6 && currentPhones.has(candPhone2))
        ) {
          return true;
        }
      }

      if (hasFullName) {
        const candLast = normalizePersonNamePart(candidate.customerLastName || '');
        const candFirst = normalizePersonNamePart(candidate.customerFirstName || '');
        if (candLast === currentLast && candFirst === currentFirst) {
          return true;
        }
      }

      return false;
    })
    .sort((a, b) => getRepairSortTimestamp(b) - getRepairSortTimestamp(a));
}

/**
 * Returns all OTHER repairs sharing the same normalized IMEI or serial number
 * as `currentRepair` (minimum 4 alphanumeric characters), regardless of customer,
 * sorted newest first.
 */
export function findRelatedDeviceRepairsByImei(
  currentRepair: Pick<RepairTicket, 'id' | 'imeiOrSerial'> | null,
  allRepairs: RepairTicket[]
): RepairTicket[] {
  if (!currentRepair) return [];
  const targetImei = normalizeImeiSerialForLookup(currentRepair.imeiOrSerial);
  if (targetImei.length < 4) return [];

  return allRepairs
    .filter((candidate) => {
      if (!candidate || candidate.id === currentRepair.id) return false;
      const candImei = normalizeImeiSerialForLookup(candidate.imeiOrSerial);
      return candImei.length >= 4 && candImei === targetImei;
    })
    .sort((a, b) => getRepairSortTimestamp(b) - getRepairSortTimestamp(a));
}

/**
 * Formats a photo capture date/time in Italian Europe/Rome timezone as "DD/MM/YYYY HH:mm".
 */
export function formatPhotoCaptureTimestamp(
  input?: Date | string | number | null,
  fallbackNow: Date = new Date()
): string {
  let date: Date;
  if (input instanceof Date) {
    date = input;
  } else if (typeof input === 'number' && Number.isFinite(input) && input > 0) {
    date = new Date(input);
  } else if (typeof input === 'string' && input.trim()) {
    date = new Date(input);
  } else {
    date = fallbackNow;
  }

  if (Number.isNaN(date.getTime())) {
    date = fallbackNow;
  }

  try {
    const parts = new Intl.DateTimeFormat('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const day = get('day');
    const month = get('month');
    const year = get('year');
    const hour = get('hour');
    const minute = get('minute');
    if (day && month && year && hour && minute) {
      return `${day}/${month}/${year} ${hour}:${minute}`;
    }
  } catch {
    // Fallback below if Intl timeZone is unavailable
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/**
 * Builds the real-time Italian WhatsApp message proving the aesthetic condition
 * of the device at acceptance (notes, timestamped photos count, and optional live proof link).
 */
export function buildAestheticConditionProofWhatsAppMessage(
  repair: Pick<
    RepairTicket,
    | 'ticketNumber'
    | 'customerFirstName'
    | 'customerLastName'
    | 'brand'
    | 'model'
    | 'deviceType'
    | 'imeiOrSerial'
    | 'aestheticNotes'
    | 'checklist'
    | 'aestheticPhotos'
  >,
  shopName: string,
  options?: {
    proofUrl?: string;
    nowDate?: Date;
  }
): string {
  const safeShop = (shopName || 'Centro Assistenza').trim();
  const customerName = `${repair.customerFirstName || ''} ${repair.customerLastName || ''}`.trim() || 'Cliente';
  const deviceLabel =
    [repair.brand, repair.model].filter(Boolean).join(' ').trim() ||
    (repair.deviceType || '').trim() ||
    'Dispositivo';
  const imei = (repair.imeiOrSerial || '').trim();
  const notes = (
    typeof repair.aestheticNotes === 'string'
      ? repair.aestheticNotes
      : getEffectiveAestheticNotes(repair)
  ).trim();
  const photos = repair.aestheticPhotos ?? [];
  const timestamp = formatPhotoCaptureTimestamp(options?.nowDate ?? new Date());

  const lines: string[] = [
    `Gentile ${customerName},`,
    `da ${safeShop} le inviamo la documentazione dello stato del dispositivo al momento della verifica (Scheda ${repair.ticketNumber}).`,
    `Dispositivo: ${deviceLabel}${imei ? ` · IMEI/Seriale: ${imei}` : ''}`,
    `Data e ora rilevazione: ${timestamp}`,
  ];

  if (notes) {
    lines.push(`Segni o rotture riscontrate: ${notes}`);
  } else {
    lines.push('Segni o rotture riscontrate: nessuno segnalato per iscritto.');
  }

  if (photos.length > 0) {
    lines.push(
      photos.length === 1
        ? 'Foto allegata con data e ora di scatto: 1'
        : `Foto allegate con data e ora di scatto: ${photos.length}`
    );
  }

  const proofUrl = (options?.proofUrl || '').trim();
  if (proofUrl) {
    lines.push(`Visualizza la prova fotografica in tempo reale: ${proofUrl}`);
  }

  lines.push('Restiamo a disposizione per qualsiasi chiarimento.');
  return lines.join('\n');
}

export type UniversalSearchCategory =
  | 'riparazioni'
  | 'preventivi'
  | 'ordini_laboratorio'
  | 'ordini_banco'
  | 'appuntamenti'
  | 'promemoria'
  | 'clienti';

export interface UniversalSearchResult {
  id: string;
  entityId: string;
  category: UniversalSearchCategory;
  title: string;
  subtitle: string;
  badgeLabel?: string;
  badgeColor?: string;
  matchedField: string;
  matchedSnippet: string;
  score: number;
  sortTime: number;
  targetQuery: string;
  targetDate?: string;
  linkedRepairId?: string;
}

export interface UniversalSearchInput {
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  reminders: Reminder[];
  statuses: StatusConfig[];
  customerFields?: CustomerFieldConfig[];
  nowMs?: number;
}

export interface UniversalSearchResponse {
  results: UniversalSearchResult[];
  countsByCategory: Record<UniversalSearchCategory, number>;
  totalCount: number;
}

interface SearchableFieldEntry {
  label: string;
  value: string;
  priority: number;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatSearchDateVariants(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const trimmed = isoOrDate.trim();
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (ymd) {
    return `${ymd[3]}/${ymd[2]}/${ymd[1]} ${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  return `${formatPhotoCaptureTimestamp(d)} ${trimmed}`;
}

function formatIsoDateShortIt(isoDate?: string): string {
  if (!isoDate) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function buildMatchedSnippet(rawValue: string, queryNorm: string): string {
  const clean = rawValue.replace(/\s+/g, ' ').trim();
  if (clean.length <= 72) return clean;
  const norm = normalizeSearchText(clean);
  const idx = norm.indexOf(queryNorm);
  if (idx < 0) return `${clean.slice(0, 69)}…`;
  const start = Math.max(0, idx - 22);
  const end = Math.min(clean.length, idx + Math.max(queryNorm.length, 16) + 34);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

function evaluateFieldEntries(
  fields: SearchableFieldEntry[],
  normQuery: string,
  tokens: string[],
  normalizedBarcodeQ: string,
  queryDigits: string
): { matched: boolean; score: number; matchedField: string; matchedSnippet: string } {
  const nonEmpty = fields.filter((f) => f.value && f.value.trim().length > 0);
  if (nonEmpty.length === 0) {
    return { matched: false, score: 0, matchedField: '', matchedSnippet: '' };
  }

  const normalizedEntries = nonEmpty.map((f) => ({
    ...f,
    norm: normalizeSearchText(f.value),
    digits: f.value.replace(/\D+/g, ''),
  }));

  let bestField: (typeof normalizedEntries)[number] | null = null;
  let bestScore = -1;

  // 1. Check direct phrase / barcode / phone-digits match on individual fields
  for (const entry of normalizedEntries) {
    let fieldScore = -1;
    if (entry.norm === normQuery) {
      fieldScore = entry.priority + 60;
    } else if (entry.norm.startsWith(normQuery)) {
      fieldScore = entry.priority + 35;
    } else if (entry.norm.includes(normQuery)) {
      fieldScore = entry.priority + 15;
    } else if (normalizedBarcodeQ.length > 0 && entry.norm.includes(normalizedBarcodeQ)) {
      fieldScore = entry.priority + 20;
    } else if (queryDigits.length >= 4 && entry.digits.includes(queryDigits)) {
      fieldScore = entry.priority + 12;
    }

    if (fieldScore > bestScore) {
      bestScore = fieldScore;
      bestField = entry;
    }
  }

  if (bestField && bestScore >= 0) {
    return {
      matched: true,
      score: bestScore,
      matchedField: bestField.label,
      matchedSnippet: buildMatchedSnippet(bestField.value, normQuery),
    };
  }

  // 2. Multi-word AND match across all fields combined
  if (tokens.length > 1) {
    const combinedNorm = normalizedEntries.map((e) => e.norm).join(' ');
    const combinedDigits = normalizedEntries.map((e) => e.digits).join(' ');
    const allTokensMatch = tokens.every((tok) => {
      const tokDigits = tok.replace(/\D+/g, '');
      return (
        combinedNorm.includes(tok) ||
        (tokDigits.length >= 4 && combinedDigits.includes(tokDigits))
      );
    });
    if (allTokensMatch) {
      // Pick the highest-priority field matching at least one token (preferring non-trivial tokens)
      let chosen = normalizedEntries[0];
      let chosenScore = -1;
      for (const entry of normalizedEntries) {
        const hitCount = tokens.filter((t) => entry.norm.includes(t)).length;
        if (hitCount > 0) {
          const score = entry.priority + hitCount * 10;
          if (score > chosenScore) {
            chosenScore = score;
            chosen = entry;
          }
        }
      }
      const firstHitToken = tokens.find((t) => chosen.norm.includes(t)) ?? tokens[0];
      return {
        matched: true,
        score: Math.max(chosenScore, 10),
        matchedField: chosen.label,
        matchedSnippet: buildMatchedSnippet(chosen.value, firstHitToken),
      };
    }
  }

  return { matched: false, score: 0, matchedField: '', matchedSnippet: '' };
}

const SPARE_STATUS_LABELS: Record<SparePartStatus, string> = {
  da_ordinare: 'Da ordinare',
  ordinato: 'Ordinato',
  disponibile: 'Disponibile',
  non_disponibile: 'Non disponibile',
  consegnato: 'Consegnato',
};

const SPARE_STATUS_COLORS: Record<SparePartStatus, string> = {
  da_ordinare: '#D97706',
  ordinato: '#2563EB',
  disponibile: '#059669',
  non_disponibile: '#DC2626',
  consegnato: '#475569',
};

const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  confermato: 'Confermato',
  in_attesa: 'In attesa',
  completato: 'Completato',
  annullato: 'Annullato',
};

const APPOINTMENT_STATUS_COLORS: Record<AppointmentStatus, string> = {
  confermato: '#059669',
  in_attesa: '#D97706',
  completato: '#2563EB',
  annullato: '#64748B',
};

export const DASHBOARD_SEARCH_MIN_CHARS = 3;

/**
 * Evolved universal dashboard search across ALL fields of loaded repair tickets,
 * customers (including custom fields), quotes/spares catalog, lab orders,
 * counter accessory orders, appointments, and active reminders.
 * Starts searching only once at least DASHBOARD_SEARCH_MIN_CHARS (3) characters are entered.
 */
export function searchAllWorkspaceData(
  input: UniversalSearchInput,
  rawQuery: string
): UniversalSearchResponse {
  const emptyCounts: Record<UniversalSearchCategory, number> = {
    riparazioni: 0,
    preventivi: 0,
    ordini_laboratorio: 0,
    ordini_banco: 0,
    appuntamenti: 0,
    promemoria: 0,
    clienti: 0,
  };

  const trimmed = rawQuery.trim();
  if (trimmed.length < DASHBOARD_SEARCH_MIN_CHARS) {
    return { results: [], countsByCategory: emptyCounts, totalCount: 0 };
  }

  const normQuery = normalizeSearchText(trimmed);
  const tokens = normQuery.split(/\s+/).filter(Boolean);
  const normalizedBarcodeQ = normalizeTicketBarcodeQuery(trimmed);
  const canonicalQueryTicket = canonicalAnnualTicketKey(trimmed);
  const queryDigits = trimmed.replace(/\D+/g, '');
  const nowMs = input.nowMs ?? Date.now();

  const statusMap = new Map<string, StatusConfig>();
  for (const st of input.statuses ?? []) {
    statusMap.set(st.id, st);
  }

  const customFieldLabelMap = new Map<string, string>();
  for (const cf of input.customerFields ?? []) {
    customFieldLabelMap.set(cf.id, cf.label);
  }

  const results: UniversalSearchResult[] = [];

  // 1. RIPARAZIONI (all 6 riquadri + cronologia)
  for (const repair of input.repairs ?? []) {
    const status = statusMap.get(repair.statusId);
    const ticketNormalized = normalizeTicketBarcodeQuery(repair.ticketNumber);
    const ticketCanonical = canonicalAnnualTicketKey(repair.ticketNumber) ?? '';
    const isExactTicket =
      (canonicalQueryTicket && ticketCanonical === canonicalQueryTicket) ||
      (normalizedBarcodeQ.length > 0 && ticketNormalized === normalizedBarcodeQ);

    const customerFull = `${repair.customerLastName} ${repair.customerFirstName}`.trim();
    const deviceLabel =
      [repair.brand, repair.model].filter(Boolean).join(' ').trim() ||
      (repair.deviceType || '').trim();
    const billing = calculateRepairBillingSummary(
      repair.costItems ?? [],
      repair.repairDiscount,
      repair.depositAmount
    );

    const fields: SearchableFieldEntry[] = [
      { label: 'Numero scheda', value: repair.ticketNumber, priority: 100 },
      { label: 'Barcode scheda', value: `${ticketNormalized} ${ticketCanonical}`, priority: 99 },
      { label: 'Cliente', value: customerFull, priority: 95 },
      { label: 'Telefono', value: [repair.customerPhone, repair.customerPhone2].filter(Boolean).join(' · '), priority: 94 },
      { label: 'IMEI / Seriale', value: repair.imeiOrSerial || '', priority: 93 },
      { label: 'Dispositivo', value: [repair.deviceType, repair.brand, repair.model].filter(Boolean).join(' '), priority: 88 },
      { label: 'Email cliente', value: repair.customerEmail || '', priority: 84 },
      { label: 'Guasto segnalato', value: repair.reportedIssue || '', priority: 82 },
      { label: 'Note riparazione', value: repair.repairNotes || '', priority: 78 },
      { label: 'Segni o rotture', value: getEffectiveAestheticNotes(repair), priority: 76 },
      { label: 'Stato', value: status?.label || '', priority: 74 },
      {
        label: 'Ricambi / Costi',
        value: (repair.costItems ?? [])
          .map((ci) => `${ci.description} (${formatEuro(ci.unitPrice)})`)
          .join(' · '),
        priority: 75,
      },
      {
        label: 'Importi / Preventivo',
        value: [
          (repair.quoteDescription || '').trim(),
          typeof repair.quoteAmount === 'number' && repair.quoteAmount > 0
            ? `Preventivo ${formatEuro(repair.quoteAmount)} ${repair.quoteAmount}`
            : '',
          typeof repair.depositAmount === 'number' && repair.depositAmount > 0
            ? `Acconto ${formatEuro(repair.depositAmount)} ${repair.depositAmount}`
            : '',
          billing.totalToPay > 0 ? `Totale ${formatEuro(billing.totalToPay)} ${billing.totalToPay}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 62,
      },
      { label: 'Note consegna', value: repair.deliveryNotes || '', priority: 70 },
      { label: 'Note interne', value: repair.internalNotes || '', priority: 68 },
      { label: 'Note cliente', value: repair.customerNotes || '', priority: 68 },
      { label: 'Accessori consegnati', value: repair.deliveredAccessories || '', priority: 66 },
      { label: 'Codice sblocco', value: repair.unlockCode || '', priority: 64 },
      {
        label: 'Segno sblocco',
        value: repair.unlockPattern?.length ? formatUnlockPattern(repair.unlockPattern) : '',
        priority: 60,
      },
      {
        label: 'Dispositivo di cortesia',
        value: [repair.courtesyDeviceDetails, repair.courtesyAccessoriesDetails]
          .filter(Boolean)
          .join(' · '),
        priority: 64,
      },
      { label: 'Note allegati', value: repair.attachmentNotes || '', priority: 64 },
      {
        label: 'Allegati',
        value: (repair.attachments ?? []).map((a) => a.name).join(' · '),
        priority: 63,
      },
      {
        label: 'Foto dispositivo',
        value: (repair.aestheticPhotos ?? []).map((p) => p.name).join(' · '),
        priority: 60,
      },
      { label: 'Operatore', value: repair.assignedOperator || '', priority: 58 },
      {
        label: 'Date scheda',
        value: [
          formatSearchDateVariants(repair.entryDate),
          formatSearchDateVariants(repair.estimatedDeliveryDate),
          formatSearchDateVariants(repair.createdAt),
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 56,
      },
      {
        label: 'Garanzia / Urgenza',
        value: [
          repair.urgent ? 'Urgente' : '',
          repair.warranty90Days ? 'Garanzia 90 giorni' : '',
          repair.warrantyPurchase ? 'Garanzia acquisto' : '',
          repair.warrantyExternalManagement ? 'Garanzia gestione esterna' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 55,
      },
      {
        label: 'Cronologia',
        value: [
          ...(repair.statusHistory ?? []).map((h) => `${h.note ?? ''} ${h.operatorName ?? ''}`.trim()),
          ...(repair.operationLog ?? []).map((l) => `${l.title} ${l.details ?? ''} ${l.operatorName}`.trim()),
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 48,
      },
    ];

    const match = isExactTicket
      ? {
          matched: true,
          score: 250,
          matchedField: 'Numero scheda',
          matchedSnippet: repair.ticketNumber,
        }
      : evaluateFieldEntries(
          fields,
          normQuery,
          tokens,
          normalizedBarcodeQ,
          queryDigits
        );

    if (match.matched) {
      results.push({
        id: `riparazioni:${repair.id}`,
        entityId: repair.id,
        category: 'riparazioni',
        title: `${repair.ticketNumber} · ${customerFull || 'Cliente non indicato'}`,
        subtitle: [
          deviceLabel || 'Dispositivo',
          repair.customerPhone || '',
          repair.reportedIssue || '',
        ]
          .filter(Boolean)
          .join(' · '),
        badgeLabel: status?.label,
        badgeColor: status?.color,
        matchedField: match.matchedField,
        matchedSnippet: match.matchedSnippet,
        score: match.score,
        sortTime: Date.parse(repair.updatedAt || repair.createdAt) || 0,
        targetQuery: repair.ticketNumber,
        linkedRepairId: repair.id,
      });
    }
  }

  // 2. PREVENTIVI, ORDINI LABORATORIO & ORDINI AL BANCO (SparePart)
  for (const spare of input.spares ?? []) {
    const accessory = isAccessoryOrder(spare);
    const isLabOrder =
      !accessory &&
      isVisibleInOrdersList(spare) &&
      (spare.status === 'da_ordinare' ||
        spare.status === 'ordinato' ||
        Boolean(spare.linkedTicketNumber?.trim()) ||
        Boolean(spare.customerName?.trim()));
    const category: UniversalSearchCategory = accessory
      ? 'ordini_banco'
      : isLabOrder
        ? 'ordini_laboratorio'
        : 'preventivi';

    const statusLabel = SPARE_STATUS_LABELS[spare.status] || spare.status;
    const fields: SearchableFieldEntry[] = [
      { label: 'Tipologia / Ricambio', value: spare.category || '', priority: 90 },
      { label: 'Marca e Modello', value: [spare.brand, spare.model].filter(Boolean).join(' '), priority: 89 },
      { label: 'Qualità', value: spare.quality || '', priority: 78 },
      { label: 'Cliente', value: spare.customerName || '', priority: 92 },
      { label: 'Telefono', value: spare.customerPhone || '', priority: 90 },
      { label: 'Scheda collegata', value: spare.linkedTicketNumber || '', priority: 94 },
      { label: 'Fornitore', value: spare.supplier || '', priority: 82 },
      { label: 'Note', value: spare.notes || '', priority: 74 },
      { label: 'Stato ordine', value: statusLabel, priority: 70 },
      {
        label: 'Prezzi',
        value: [
          spare.price > 0 ? `${formatEuro(spare.price)} ${spare.price}` : '',
          typeof spare.purchasePrice === 'number' && spare.purchasePrice > 0
            ? `Acquisto ${formatEuro(spare.purchasePrice)} ${spare.purchasePrice}`
            : '',
          typeof spare.laborCost === 'number' && spare.laborCost > 0
            ? `Manodopera ${formatEuro(spare.laborCost)} ${spare.laborCost}`
            : '',
          typeof spare.depositAmount === 'number' && spare.depositAmount > 0
            ? `Acconto ${formatEuro(spare.depositAmount)} ${spare.depositAmount}`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 60,
      },
      {
        label: 'Date ordine',
        value: [
          formatSearchDateVariants(spare.requestDate),
          formatSearchDateVariants(spare.deliveryDate),
        ]
          .filter(Boolean)
          .join(' · '),
        priority: 56,
      },
    ];

    const match = evaluateFieldEntries(
      fields,
      normQuery,
      tokens,
      normalizedBarcodeQ,
      queryDigits
    );

    if (match.matched) {
      const itemTitle = [spare.category, spare.brand, spare.model].filter(Boolean).join(' ').trim();
      const subtitleParts = [
        spare.quality || '',
        spare.customerName || '',
        spare.linkedTicketNumber ? `Scheda ${spare.linkedTicketNumber}` : '',
        spare.supplier ? `Fornitore: ${spare.supplier}` : '',
        spare.price > 0 ? formatEuro(spare.price) : '',
      ].filter(Boolean);

      results.push({
        id: `${category}:${spare.id}`,
        entityId: spare.id,
        category,
        title: itemTitle || 'Ricambio / Articolo',
        subtitle: subtitleParts.join(' · '),
        badgeLabel: statusLabel,
        badgeColor: SPARE_STATUS_COLORS[spare.status] || '#64748B',
        matchedField: match.matchedField,
        matchedSnippet: match.matchedSnippet,
        score: match.score - 2,
        sortTime: Date.parse(spare.updatedAt || spare.createdAt) || 0,
        targetQuery:
          spare.linkedTicketNumber?.trim() ||
          spare.customerName?.trim() ||
          spare.model?.trim() ||
          spare.category?.trim() ||
          trimmed,
      });
    }
  }

  // 3. APPUNTAMENTI
  for (const apt of input.appointments ?? []) {
    const statusLabel = APPOINTMENT_STATUS_LABELS[apt.status] || apt.status;
    const dateLabel = formatIsoDateShortIt(apt.date);
    const fields: SearchableFieldEntry[] = [
      { label: 'Cliente appuntamento', value: apt.customerName || '', priority: 92 },
      { label: 'Telefono', value: apt.phone || '', priority: 90 },
      { label: 'Dispositivo', value: apt.deviceModel || '', priority: 86 },
      { label: 'Motivo / Intervento', value: apt.reason || '', priority: 82 },
      { label: 'Data e fascia oraria', value: `${formatSearchDateVariants(apt.date)} ${apt.timeSlot || ''}`.trim(), priority: 74 },
      { label: 'Stato appuntamento', value: statusLabel, priority: 66 },
    ];

    const match = evaluateFieldEntries(
      fields,
      normQuery,
      tokens,
      normalizedBarcodeQ,
      queryDigits
    );

    if (match.matched) {
      results.push({
        id: `appuntamenti:${apt.id}`,
        entityId: apt.id,
        category: 'appuntamenti',
        title: `${apt.customerName || 'Appuntamento'}${dateLabel ? ` · ${dateLabel}` : ''}`,
        subtitle: [apt.timeSlot, apt.deviceModel, apt.reason, apt.phone].filter(Boolean).join(' · '),
        badgeLabel: statusLabel,
        badgeColor: APPOINTMENT_STATUS_COLORS[apt.status] || '#64748B',
        matchedField: match.matchedField,
        matchedSnippet: match.matchedSnippet,
        score: match.score - 3,
        sortTime: Date.parse(apt.updatedAt || apt.createdAt) || 0,
        targetQuery: apt.customerName || trimmed,
        targetDate: apt.date,
        linkedRepairId: apt.linkedRepairId,
      });
    }
  }

  // 4. PROMEMORIA (live, non-expired)
  for (const rem of input.reminders ?? []) {
    if (isCompletedReminderExpired(rem, nowMs)) continue;
    const statusLabel = rem.status === 'completato' ? 'Completato' : 'Da svolgere';
    const dateLabel = formatIsoDateShortIt(rem.date);
    const fields: SearchableFieldEntry[] = [
      { label: 'Attività promemoria', value: rem.activity || '', priority: 92 },
      { label: 'Cliente promemoria', value: rem.customerName || '', priority: 90 },
      { label: 'Telefono', value: rem.phone || '', priority: 88 },
      { label: 'Data promemoria', value: formatSearchDateVariants(rem.date), priority: 74 },
      { label: 'Stato promemoria', value: statusLabel, priority: 64 },
    ];

    const match = evaluateFieldEntries(
      fields,
      normQuery,
      tokens,
      normalizedBarcodeQ,
      queryDigits
    );

    if (match.matched) {
      results.push({
        id: `promemoria:${rem.id}`,
        entityId: rem.id,
        category: 'promemoria',
        title: `${rem.customerName || 'Promemoria'}${dateLabel ? ` · ${dateLabel}` : ''}`,
        subtitle: [rem.activity, rem.phone].filter(Boolean).join(' · '),
        badgeLabel: statusLabel,
        badgeColor: rem.status === 'completato' ? '#059669' : '#0891B2',
        matchedField: match.matchedField,
        matchedSnippet: match.matchedSnippet,
        score: match.score - 3,
        sortTime: Date.parse(rem.updatedAt || rem.createdAt) || 0,
        targetQuery: rem.customerName?.trim() || rem.activity?.trim() || trimmed,
      });
    }
  }

  // 5. RUBRICA CLIENTI (including all custom fields)
  for (const cust of input.customers ?? []) {
    const fullName = `${cust.lastName} ${cust.firstName}`.trim() || 'Cliente';
    const fields: SearchableFieldEntry[] = [
      { label: 'Rubrica · Cliente', value: fullName, priority: 90 },
      {
        label: 'Rubrica · Telefono',
        value: [cust.phone, cust.phone2].filter(Boolean).join(' · '),
        priority: 88,
      },
      { label: 'Rubrica · Email', value: cust.email || '', priority: 82 },
      { label: 'Rubrica · Note', value: cust.notes || '', priority: 74 },
    ];

    if (cust.customFields && typeof cust.customFields === 'object') {
      for (const [key, val] of Object.entries(cust.customFields)) {
        if (typeof val === 'string' && val.trim()) {
          const cfLabel = customFieldLabelMap.get(key) || key;
          fields.push({
            label: `Rubrica · ${cfLabel}`,
            value: val.trim(),
            priority: 76,
          });
        }
      }
    }

    const match = evaluateFieldEntries(
      fields,
      normQuery,
      tokens,
      normalizedBarcodeQ,
      queryDigits
    );

    if (match.matched) {
      results.push({
        id: `clienti:${cust.id}`,
        entityId: cust.id,
        category: 'clienti',
        title: fullName,
        subtitle: [cust.phone, cust.phone2, cust.email, cust.notes].filter(Boolean).join(' · '),
        badgeLabel: 'Rubrica',
        badgeColor: '#4F46E5',
        matchedField: match.matchedField,
        matchedSnippet: match.matchedSnippet,
        score: match.score - 4,
        sortTime: Date.parse(cust.updatedAt || cust.createdAt) || 0,
        targetQuery: fullName || cust.phone || trimmed,
      });
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.sortTime - a.sortTime;
  });

  const countsByCategory: Record<UniversalSearchCategory, number> = { ...emptyCounts };
  for (const r of results) {
    countsByCategory[r.category] += 1;
  }

  return {
    results,
    countsByCategory,
    totalCount: results.length,
  };
}

export const EXTERNAL_WARRANTY_FEE_OPTIONS = [19, 29] as const;
export type ExternalWarrantyFeeOption = (typeof EXTERNAL_WARRANTY_FEE_OPTIONS)[number];

/**
 * Applies the selected external warranty management fee (19 € or 29 €) to a repair ticket:
 * enables `warrantyExternalManagement`, writes `quoteAmount`, enables `quoteConfirmed` ("Accettato"),
 * and clears `quoteRejected`.
 */
export function applyExternalWarrantyFeeToRepair(
  repair: RepairTicket,
  fee: ExternalWarrantyFeeOption
): RepairTicket {
  return {
    ...repair,
    warrantyExternalManagement: true,
    quoteAmount: fee,
    quoteConfirmed: true,
    quoteRejected: false,
  };
}

export type AcceptanceBoxNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type AcceptanceEnterAction =
  | { type: 'focus_field'; fieldId: string }
  | { type: 'advance_tab'; nextTab: AcceptanceBoxNumber }
  | { type: 'none' };

export const ACCEPTANCE_REQUIRED_FIELDS_BY_TAB: Record<
  AcceptanceBoxNumber,
  readonly string[]
> = {
  1: ['rep-lastName', 'rep-firstName', 'rep-phone'],
  2: ['rep-device-type', 'rep-brand', 'rep-model'],
  3: [],
  4: [],
  5: [],
  6: [],
};

/**
 * Decides what pressing Enter inside an acceptance / repair sheet box should do:
 * 1. Focus the next empty required field after the current element in the active box.
 * 2. Otherwise wrap to any earlier empty required field in the active box.
 * 3. If the current element itself is required and still empty, stay on it.
 * 4. Otherwise (all required fields of the active box are complete), advance to activeTab + 1.
 */
export function resolveAcceptanceEnterAction(params: {
  activeTab: AcceptanceBoxNumber | 'history';
  currentFieldId: string;
  followingRequiredIds: readonly string[];
  requiredFieldValues: Record<string, string>;
}): AcceptanceEnterAction {
  const { activeTab, currentFieldId, followingRequiredIds, requiredFieldValues } = params;
  if (typeof activeTab !== 'number') {
    return { type: 'none' };
  }

  const boxRequiredIds = ACCEPTANCE_REQUIRED_FIELDS_BY_TAB[activeTab] ?? [];
  const isFilled = (id: string) => (requiredFieldValues[id] || '').trim().length > 0;

  const nextFollowingEmpty = followingRequiredIds.find(
    (id) => boxRequiredIds.includes(id) && !isFilled(id)
  );
  if (nextFollowingEmpty) {
    return { type: 'focus_field', fieldId: nextFollowingEmpty };
  }

  const earlierEmpty = boxRequiredIds.find((id) => id !== currentFieldId && !isFilled(id));
  if (earlierEmpty) {
    return { type: 'focus_field', fieldId: earlierEmpty };
  }

  if (boxRequiredIds.includes(currentFieldId) && !isFilled(currentFieldId)) {
    return { type: 'none' };
  }

  if (activeTab < 6) {
    return { type: 'advance_tab', nextTab: (activeTab + 1) as AcceptanceBoxNumber };
  }

  return { type: 'none' };
}

export type RepairInfoIndicatorId =
  | 'privacy'
  | 'aesthetic'
  | 'courtesy'
  | 'warranty'
  | 'deliveryNotes'
  | 'signature'
  | 'attachments';

export interface RepairInfoIndicator {
  id: RepairInfoIndicatorId;
  label: string;
  tooltip: string;
}

/**
 * Returns the ordered list of active informational flag indicators for a repair ticket
 * (used in the Lista riparazioni "Info" column).
 */
export function getRepairInfoIndicators(
  repair: Pick<
    RepairTicket,
    | 'unlockCodePrivacy'
    | 'aestheticNotes'
    | 'checklist'
    | 'aestheticPhotos'
    | 'courtesyDeviceDelivered'
    | 'courtesyDeviceDetails'
    | 'warranty90Days'
    | 'warrantyPurchase'
    | 'warrantyExternalManagement'
    | 'deliveryNotesEnabled'
    | 'deliveryNotes'
    | 'customerSignature'
    | 'attachments'
    | 'attachmentNotes'
  >
): RepairInfoIndicator[] {
  const indicators: RepairInfoIndicator[] = [];

  if (repair.unlockCodePrivacy) {
    indicators.push({
      id: 'privacy',
      label: 'Privacy',
      tooltip: 'Flag privacy attivo (codice di sblocco non richiesto)',
    });
  }

  if (hasAestheticDamageOrPhotos(repair)) {
    const notes = getEffectiveAestheticNotes(repair).trim();
    const photoCount = repair.aestheticPhotos?.length ?? 0;
    const parts: string[] = [];
    if (notes) parts.push(notes);
    if (photoCount > 0) parts.push(`${photoCount} foto`);
    indicators.push({
      id: 'aesthetic',
      label: 'Segni/rotture',
      tooltip:
        parts.length > 0
          ? `Segni o rotture riscontrate: ${parts.join(' · ')}`
          : 'Segni o rotture riscontrate',
    });
  }

  if (repair.courtesyDeviceDelivered) {
    const details = (repair.courtesyDeviceDetails || '').trim();
    indicators.push({
      id: 'courtesy',
      label: 'Cortesia',
      tooltip: details
        ? `Dispositivo di cortesia consegnato: ${details}`
        : 'Dispositivo di cortesia consegnato',
    });
  }

  const activeWarranties: string[] = [];
  if (repair.warranty90Days) activeWarranties.push('Garanzia 90gg');
  if (repair.warrantyPurchase) activeWarranties.push('Garanzia acquisto');
  if (repair.warrantyExternalManagement) activeWarranties.push('Gestione garanzia ext');
  if (activeWarranties.length > 0) {
    indicators.push({
      id: 'warranty',
      label: 'Garanzia',
      tooltip: `Garanzia attiva: ${activeWarranties.join(', ')}`,
    });
  }

  if (repair.deliveryNotesEnabled) {
    const noteText = (repair.deliveryNotes || '').trim();
    indicators.push({
      id: 'deliveryNotes',
      label: 'Note consegna',
      tooltip: noteText
        ? `Note per la consegna: ${noteText}`
        : 'Note per la consegna attive',
    });
  }

  if ((repair.customerSignature || '').trim().length > 0) {
    indicators.push({
      id: 'signature',
      label: 'Firma',
      tooltip: 'Firma cliente acquisita',
    });
  }

  const attCount = repair.attachments?.length ?? 0;
  const attNotes = (repair.attachmentNotes || '').trim();
  if (attCount > 0 || attNotes.length > 0) {
    const attParts: string[] = [];
    if (attCount > 0) attParts.push(`${attCount} ${attCount === 1 ? 'file' : 'file'}`);
    if (attNotes) attParts.push(attNotes);
    indicators.push({
      id: 'attachments',
      label: 'Allegati',
      tooltip: `Allegati: ${attParts.join(' · ')}`,
    });
  }

  return indicators;
}

/**
 * Returns ONLY the calculated "Totale da pagare" from Riquadro 4 (Riparazione e ricambi)
 * when cost items have been loaded on the repair sheet; returns null when no items exist.
 */
export function getRepairCalculatedTotalToPay(
  repair: Pick<RepairTicket, 'costItems' | 'repairDiscount' | 'depositAmount'>
): number | null {
  const items = repair.costItems ?? [];
  if (items.length === 0) return null;
  const billing = calculateRepairBillingSummary(
    items,
    repair.repairDiscount,
    repair.depositAmount
  );
  return billing.totalToPay;
}

export type RepairListFieldKey =
  | 'ticketNumber'
  | 'acceptanceDate'
  | 'estimatedDeliveryDate'
  | 'customer'
  | 'phone'
  | 'deviceType'
  | 'brand'
  | 'model'
  | 'unlock'
  | 'quote'
  | 'totalToPay'
  | 'info-privacy'
  | 'info-aesthetic'
  | 'info-courtesy'
  | 'info-warranty'
  | 'info-deliveryNotes'
  | 'info-signature'
  | 'info-attachments';

export interface RepairFieldNavigationTarget {
  tab: 1 | 2 | 3 | 4 | 5 | 6;
  elementId?: string;
}

/**
 * Maps a clicked column/field in Lista riparazioni directly to the Riquadro and element ID
 * where that field is entered inside the repair sheet.
 */
export function resolveRepairListFieldNavigation(
  field: RepairListFieldKey,
  options?: { unlockCodePrivacy?: boolean }
): RepairFieldNavigationTarget {
  switch (field) {
    case 'ticketNumber':
      return { tab: 1, elementId: 'rep-ticket-number' };
    case 'acceptanceDate':
      return { tab: 1, elementId: 'rep-acceptance-datetime' };
    case 'customer':
      return { tab: 1, elementId: 'rep-lastName' };
    case 'phone':
      return { tab: 1, elementId: 'rep-phone' };
    case 'deviceType':
      return { tab: 2, elementId: 'rep-device-type' };
    case 'brand':
      return { tab: 2, elementId: 'rep-brand' };
    case 'model':
      return { tab: 2, elementId: 'rep-model' };
    case 'unlock':
      return {
        tab: 2,
        elementId: options?.unlockCodePrivacy ? 'rep-unlock-privacy' : 'rep-unlock-code',
      };
    case 'estimatedDeliveryDate':
      return { tab: 3, elementId: 'rep-estimated-delivery-date' };
    case 'quote':
      return { tab: 3, elementId: 'rep-quote-amount' };
    case 'totalToPay':
      return { tab: 4, elementId: 'rep-total-to-pay' };
    case 'info-privacy':
      return { tab: 2, elementId: 'rep-unlock-privacy' };
    case 'info-aesthetic':
      return { tab: 2, elementId: 'rep-aesthetic-notes' };
    case 'info-courtesy':
      return { tab: 3, elementId: 'rep-courtesy-device-flag' };
    case 'info-warranty':
      return { tab: 3, elementId: 'rep-warranty-90-days' };
    case 'info-deliveryNotes':
      return { tab: 4, elementId: 'rep-delivery-notes-flag' };
    case 'info-signature':
      return { tab: 5, elementId: 'repair-panel-5' };
    case 'info-attachments':
      return { tab: 6, elementId: 'repair-panel-6' };
  }
}

export type DailyTeamQuoteTheme = 'Simpatico' | 'Motivazionale' | 'Empatico' | 'Emotivo';

export interface DailyTeamQuote {
  text: string;
  theme: DailyTeamQuoteTheme;
  dateKey: string;
}

export const DAILY_TEAM_QUOTES: ReadonlyArray<{ text: string; theme: DailyTeamQuoteTheme }> = [
  {
    text: 'Se un caffè non basta a risvegliare la giornata, ci pensa il primo telefono che torna a riaccendersi al primo colpo.',
    theme: 'Simpatico',
  },
  {
    text: 'Ogni vite messa al posto giusto racconta la nostra precisione: sono i dettagli silenziosi a fare un grande laboratorio.',
    theme: 'Motivazionale',
  },
  {
    text: 'Dietro ogni schermo rotto c’è qualcuno che si fida di noi: accoglierlo con un sorriso è già metà della riparazione.',
    theme: 'Empatico',
  },
  {
    text: 'Non ripariamo solo circuiti e vetri: spesso salviamo foto di famiglia, messaggi preziosi e ricordi irripetibili.',
    theme: 'Emotivo',
  },
  {
    text: 'Regola d’oro del banco: la vite più piccola cade sempre nel punto più lontano. Respira, sorridi e prendi la calamita!',
    theme: 'Simpatico',
  },
  {
    text: 'Un passo alla volta, una scheda alla volta: la costanza batte sempre la fretta e trasforma i problemi in risultati.',
    theme: 'Motivazionale',
  },
  {
    text: 'Ascoltare davvero il cliente per trenta secondi fa risparmiare trenta minuti e lascia una sensazione che resta nel tempo.',
    theme: 'Empatico',
  },
  {
    text: 'Quando un cliente tira un sospiro di sollievo rivedendo accendersi il suo dispositivo, il nostro lavoro ha fatto la differenza.',
    theme: 'Emotivo',
  },
  {
    text: '“Non ha preso acqua, giuro!” è il grande classico di ogni settimana: accogliamolo con un sorriso e tanta pazienza.',
    theme: 'Simpatico',
  },
  {
    text: 'Le sfide più complicate sono quelle che ci fanno crescere di più: oggi abbiamo già tutto ciò che serve per riuscirci.',
    theme: 'Motivazionale',
  },
  {
    text: 'Una parola gentile verso un collega o un cliente non costa nulla, ma cambia l’aria di tutta la giornata.',
    theme: 'Empatico',
  },
  {
    text: 'La fiducia si costruisce giorno dopo giorno, con mani esperte, trasparenza e il cuore messo in ciò che facciamo.',
    theme: 'Emotivo',
  },
  {
    text: 'Livello di carica della squadra stamattina: 100%, batteria originale e zero surriscaldamento!',
    theme: 'Simpatico',
  },
  {
    text: 'Qualità significa fare bene il proprio lavoro anche quando nessuno guarda sotto la scocca.',
    theme: 'Motivazionale',
  },
  {
    text: 'Mettersi nei panni di chi aspetta notizie ci ricorda quanto conti una risposta chiara, sincera e puntuale.',
    theme: 'Empatico',
  },
  {
    text: 'Ogni dispositivo riconsegnato funzionante porta con sé un piccolo grazie silenzioso che riempie di orgoglio la squadra.',
    theme: 'Emotivo',
  },
  {
    text: 'Oggi niente panico: se un problema sembra impossibile, vuol dire solo che ci serve un cacciavite migliore e una pausa caffè.',
    theme: 'Simpatico',
  },
  {
    text: 'Insieme lavoriamo meglio, risolviamo prima e rendiamo ogni giornata più leggera: la vera forza è la squadra.',
    theme: 'Motivazionale',
  },
  {
    text: 'Nessuna domanda di un cliente è banale: ciò che per noi è quotidiano, per chi entra in negozio è un grande sollievo.',
    theme: 'Empatico',
  },
  {
    text: 'Dare una seconda vita a ciò che sembrava perduto è un gesto bellissimo: per le persone e per il mondo che ci circonda.',
    theme: 'Emotivo',
  },
  {
    text: 'Promemoria tecnico del giorno: il 90% della magia consiste nel fare tutto con calma e non perdere il carrellino SIM!',
    theme: 'Simpatico',
  },
  {
    text: 'Ogni giornata è un’occasione nuova per superare noi stessi con ordine, competenza ed entusiasmo.',
    theme: 'Motivazionale',
  },
  {
    text: 'Chiedere “come stai?” a chi lavora accanto a noi vale quanto qualsiasi strumento sul banco.',
    theme: 'Empatico',
  },
  {
    text: 'Le mani aggiustano la tecnologia, ma è la cura con cui lavoriamo a lasciare il segno nelle persone.',
    theme: 'Emotivo',
  },
  {
    text: 'Se la giornata sembra un po’ scarica, ricordati che qui siamo specialisti nel ridare energia a qualsiasi cosa!',
    theme: 'Simpatico',
  },
  {
    text: 'Non serve essere perfetti, serve essere presenti, curiosi e fieri di migliorare un pezzetto ogni giorno.',
    theme: 'Motivazionale',
  },
  {
    text: 'Chi entra con un guasto cerca prima di tutto serenità: la nostra calma è il primo ricambio che offriamo.',
    theme: 'Empatico',
  },
  {
    text: 'Il momento più bello della giornata? Lo sguardo felice di chi pensava di aver perso tutto e invece ritrova ogni ricordo.',
    theme: 'Emotivo',
  },
  {
    text: 'Il buonumore in laboratorio è come la pasta termica: basta un filo messo bene per far funzionare tutto al meglio.',
    theme: 'Simpatico',
  },
  {
    text: 'Dietro ogni cliente soddisfatto c’è il lavoro silenzioso, coordinato e appassionato di tutto il nostro team.',
    theme: 'Motivazionale',
  },
  {
    text: 'Un tono calmo e comprensivo trasforma un imprevisto fastidioso in un’esperienza positiva che il cliente ricorderà.',
    theme: 'Empatico',
  },
  {
    text: 'Mettere passione in quello che facciamo trasforma un normale giorno di lavoro in qualcosa di cui andare davvero fieri.',
    theme: 'Emotivo',
  },
];

/**
 * Deterministically selects a daily Italian company quote keyed by the current
 * Europe/Rome calendar day so the phrase stays consistent throughout the day
 * and rotates automatically every morning across Simpatico, Motivazionale,
 * Empatico, and Emotivo themes.
 */
export function getDailyTeamQuote(date: Date = new Date()): DailyTeamQuote {
  const dateKey = getItalianDateInputValue(date);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  let dayIndex = 0;
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    dayIndex = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  }
  const len = DAILY_TEAM_QUOTES.length;
  const idx = ((dayIndex % len) + len) % len;
  const picked = DAILY_TEAM_QUOTES[idx];
  return {
    text: picked.text,
    theme: picked.theme,
    dateKey,
  };
}

export const STAGNATION_FIRST_REMINDER_DAYS = 5;
export const STAGNATION_SECOND_REMINDER_DAYS = 8;
export const STAGNATION_DAILY_START_DAYS = 9;

export type StagnationReminderStage = 'day_5' | 'day_8' | 'daily';

export interface RepairStagnationEvaluation {
  repairId: string;
  statusId: string;
  statusSinceIso: string;
  statusSinceDateKey: string;
  daysInStatus: number;
  episodeKey: string;
  stage: StagnationReminderStage | null;
  reminderKey: string | null;
  shouldAutoEnableSollecito: boolean;
  shouldShowReminderPopup: boolean;
  stageBadgeLabel: string;
}

export interface StagnantRepairEntry extends RepairStagnationEvaluation {
  repair: RepairTicket;
  statusConfig?: StatusConfig;
}

/**
 * Computes signed calendar-day difference (toDateIso - fromDateIso) for YYYY-MM-DD strings.
 */
export function diffItalianCalendarDays(fromDateIso: string, toDateIso: string): number {
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((fromDateIso || '').trim());
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((toDateIso || '').trim());
  if (!fromMatch || !toMatch) return 0;
  const fromUtc = Date.UTC(Number(fromMatch[1]), Number(fromMatch[2]) - 1, Number(fromMatch[3]));
  const toUtc = Date.UTC(Number(toMatch[1]), Number(toMatch[2]) - 1, Number(toMatch[3]));
  return Math.floor((toUtc - fromUtc) / 86_400_000);
}

/**
 * Resolves the ISO timestamp when the repair entered its current statusId,
 * inspecting statusHistory (latest matching entry), then operationLog status entries,
 * and finally falling back to createdAt.
 */
export function getRepairCurrentStatusSince(
  repair: Pick<RepairTicket, 'statusId' | 'statusHistory' | 'operationLog' | 'createdAt'>
): string {
  const history = Array.isArray(repair.statusHistory) ? repair.statusHistory : [];
  let latestMatchingMs = -Infinity;
  let latestMatchingIso = '';

  for (const entry of history) {
    if (!entry || entry.toStatusId !== repair.statusId) continue;
    const ts = typeof entry.changedAt === 'string' ? Date.parse(entry.changedAt) : Number.NaN;
    if (Number.isFinite(ts) && ts >= latestMatchingMs) {
      latestMatchingMs = ts;
      latestMatchingIso = entry.changedAt;
    }
  }
  if (latestMatchingIso) {
    return latestMatchingIso;
  }

  const opLog = Array.isArray(repair.operationLog) ? repair.operationLog : [];
  let latestOpMs = -Infinity;
  let latestOpIso = '';
  for (const entry of opLog) {
    if (!entry || entry.type !== 'stato') continue;
    const ts = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) : Number.NaN;
    if (Number.isFinite(ts) && ts >= latestOpMs) {
      latestOpMs = ts;
      latestOpIso = entry.timestamp;
    }
  }
  if (latestOpIso) {
    return latestOpIso;
  }

  return repair.createdAt || new Date().toISOString();
}

/**
 * Evaluates whether a repair has remained stagnant in its current status:
 * - Delivered repairs ("Consegnato") are exempt.
 * - Days 0..4: no reminder, no auto-sollecito.
 * - Days 5..7: 1st reminder milestone ("day_5") + auto-enable Sollecito (urgent: true).
 * - Day 8: 2nd reminder milestone ("day_8") — repeats popup.
 * - Day 9+: daily reminder milestone ("day_9", "day_10", ...) — repeats every day until status changes.
 */
export function evaluateRepairStagnation(
  repair: RepairTicket,
  statuses: StatusConfig[] = [],
  todayItalianIso = getItalianDateInputValue(new Date())
): RepairStagnationEvaluation {
  const statusConfig = statuses.find((s) => s.id === repair.statusId);
  const statusSinceIso = getRepairCurrentStatusSince(repair);
  const parsedSince = Date.parse(statusSinceIso);
  const statusSinceDateKey = Number.isFinite(parsedSince)
    ? getItalianDateInputValue(new Date(parsedSince))
    : todayItalianIso;
  const daysInStatus = Math.max(0, diffItalianCalendarDays(statusSinceDateKey, todayItalianIso));
  const episodeKey = `${repair.statusId}:${statusSinceDateKey}`;

  if (
    isDeliveredRepairStatus(statusConfig ?? repair.statusId) ||
    daysInStatus < STAGNATION_FIRST_REMINDER_DAYS
  ) {
    return {
      repairId: repair.id,
      statusId: repair.statusId,
      statusSinceIso,
      statusSinceDateKey,
      daysInStatus,
      episodeKey,
      stage: null,
      reminderKey: null,
      shouldAutoEnableSollecito: false,
      shouldShowReminderPopup: false,
      stageBadgeLabel: '',
    };
  }

  let stage: StagnationReminderStage;
  let stageToken: string;
  let stageBadgeLabel: string;

  if (daysInStatus >= STAGNATION_DAILY_START_DAYS) {
    stage = 'daily';
    stageToken = `day_${daysInStatus}`;
    stageBadgeLabel = `Avviso giornaliero (${daysInStatus} gg)`;
  } else if (daysInStatus >= STAGNATION_SECOND_REMINDER_DAYS) {
    stage = 'day_8';
    stageToken = 'day_8';
    stageBadgeLabel = '2° avviso (8 gg)';
  } else {
    stage = 'day_5';
    stageToken = 'day_5';
    stageBadgeLabel =
      daysInStatus === STAGNATION_FIRST_REMINDER_DAYS
        ? '1° avviso (5 gg)'
        : `1° avviso (${daysInStatus} gg)`;
  }

  const reminderKey = `${episodeKey}:${stageToken}`;
  const shouldAutoEnableSollecito =
    !repair.urgent && repair.stagnationSollecitoKey !== episodeKey;
  const shouldShowReminderPopup = repair.stagnationReminderAckKey !== reminderKey;

  return {
    repairId: repair.id,
    statusId: repair.statusId,
    statusSinceIso,
    statusSinceDateKey,
    daysInStatus,
    episodeKey,
    stage,
    reminderKey,
    shouldAutoEnableSollecito,
    shouldShowReminderPopup,
    stageBadgeLabel,
  };
}

/**
 * Evaluates all repairs and returns stagnant ones (5+ days in the same non-delivered status),
 * sorted by most stagnant (highest daysInStatus) first.
 */
export function evaluateStagnantRepairs(
  repairs: RepairTicket[],
  statuses: StatusConfig[] = [],
  todayItalianIso = getItalianDateInputValue(new Date())
): StagnantRepairEntry[] {
  const statusMap = new Map(statuses.map((s) => [s.id, s]));
  const result: StagnantRepairEntry[] = [];
  for (const repair of repairs) {
    const evalInfo = evaluateRepairStagnation(repair, statuses, todayItalianIso);
    if (evalInfo.stage !== null) {
      result.push({
        ...evalInfo,
        repair,
        statusConfig: statusMap.get(repair.statusId),
      });
    }
  }
  result.sort((a, b) => b.daysInStatus - a.daysInStatus || a.repair.ticketNumber.localeCompare(b.repair.ticketNumber));
  return result;
}

export const QUICK_REPAIR_QUOTE_ITEM_ID = 'quick_repair_quote_item';

/**
 * Validates and normalizes an HH:mm delivery time string (00:00..23:59).
 */
export function sanitizeDeliveryTimeInput(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return '';
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return '';
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export interface QuickRepairStatusOption {
  key: 'attesa' | 'pronto' | 'consegnato';
  statusId: string;
  label: string;
  color: string;
  statusConfig: StatusConfig;
}

/**
 * Resolves the 3 streamlined status buttons for Riparazione veloce:
 * In attesa -> Riparato -> Consegnato, mapped cleanly onto the shop's configured statuses.
 */
export function resolveQuickRepairStatuses(statuses: StatusConfig[]): QuickRepairStatusOption[] {
  const byId = new Map(statuses.map((s) => [s.id, s]));
  const attesaStatus =
    byId.get('attesa') ||
    statuses.find((s) => /attesa/i.test(s.label)) ||
    statuses[0] || {
      id: 'attesa',
      label: 'In Attesa',
      color: '#D97706',
      icon: 'Clock',
      visible: true,
      order: 0,
    };
  const prontoStatus =
    byId.get('pronto') ||
    statuses.find((s) => /pronto|riparato/i.test(s.label)) || {
      id: 'pronto',
      label: 'Riparato',
      color: '#16A34A',
      icon: 'CheckCircle2',
      visible: true,
      order: 6,
    };
  const consegnatoStatus =
    byId.get('consegnato') ||
    statuses.find((s) => /consegnat/i.test(s.label)) || {
      id: 'consegnato',
      label: 'Consegnato',
      color: '#475569',
      icon: 'CheckCheck',
      visible: true,
      order: 7,
    };

  return [
    {
      key: 'attesa',
      statusId: attesaStatus.id,
      label: 'In attesa',
      color: attesaStatus.color || '#D97706',
      statusConfig: attesaStatus,
    },
    {
      key: 'pronto',
      statusId: prontoStatus.id,
      label: 'Riparato',
      color: prontoStatus.color || '#16A34A',
      statusConfig: prontoStatus,
    },
    {
      key: 'consegnato',
      statusId: consegnatoStatus.id,
      label: 'Consegnato',
      color: consegnatoStatus.color || '#475569',
      statusConfig: consegnatoStatus,
    },
  ];
}

export interface QuickRepairDraftInput {
  id?: string;
  customerId?: string;
  customerFirstName: string;
  customerLastName: string;
  customerPhone: string;
  customerPhone2?: string;
  customerEmail?: string;
  brand: string;
  model: string;
  imeiOrSerial?: string;
  unlockCode?: string;
  unlockPattern?: number[];
  reportedIssue: string;
  quoteAmount: number;
  quoteDecision: 'none' | 'accepted' | 'rejected';
  estimatedDeliveryDate?: string;
  estimatedDeliveryTime: string;
  repairNotes: string;
  statusId: string;
}

/**
 * Builds the RepairTicket upsert payload for a Riparazione veloce, syncing the
 * quick quote line item (when no custom Riquadro 4 items exist) so both
 * Ricevuta di consegna and Lista riparazioni display the exact amount.
 */
export function buildQuickRepairPayload(
  draft: QuickRepairDraftInput,
  existing?: RepairTicket | null
): Partial<RepairTicket> {
  const safeQuoteAmount =
    typeof draft.quoteAmount === 'number' && Number.isFinite(draft.quoteAmount) && draft.quoteAmount > 0
      ? roundCurrency(draft.quoteAmount)
      : 0;
  const quoteConfirmed = draft.quoteDecision === 'accepted';
  const quoteRejected = draft.quoteDecision === 'rejected';
  const cleanNotes = (draft.repairNotes || '').trim();
  const cleanIssue = (draft.reportedIssue || '').trim();
  const cleanUnlockCode = (draft.unlockCode || '').trim();
  const cleanUnlockPattern = sanitizeUnlockPattern(draft.unlockPattern);
  const cleanDeliveryTime = sanitizeDeliveryTimeInput(draft.estimatedDeliveryTime);
  const cleanDeliveryDate = sanitizeIsoDateInput(draft.estimatedDeliveryDate || '');

  const existingCostItems = Array.isArray(existing?.costItems) ? existing.costItems : [];
  const hasCustomCostItems = existingCostItems.some((item) => item.id !== QUICK_REPAIR_QUOTE_ITEM_ID);

  let nextCostItems = existingCostItems;
  if (!hasCustomCostItems) {
    if (safeQuoteAmount > 0 && !quoteRejected) {
      const description =
        cleanNotes ||
        cleanIssue ||
        [draft.brand.trim(), draft.model.trim()].filter(Boolean).join(' ') ||
        'Riparazione veloce';
      nextCostItems = [
        {
          id: QUICK_REPAIR_QUOTE_ITEM_ID,
          description: description.slice(0, 140),
          type: 'manodopera',
          quantity: 1,
          unitPrice: safeQuoteAmount,
        },
      ];
    } else {
      nextCostItems = [];
    }
  }

  const nextStatusId = draft.statusId || existing?.statusId || 'attesa';
  const clearUrgentOnQuickStatusChange = Boolean(
    existing?.statusId &&
      existing.statusId !== nextStatusId &&
      (isSollecitoClearingStatus(nextStatusId) ||
        (isWaitingRepairStatus(existing.statusId) && !isWaitingRepairStatus(nextStatusId)))
  );

  return {
    ...(existing?.id || draft.id ? { id: existing?.id || draft.id } : {}),
    quickRepair: true,
    customerId: draft.customerId || existing?.customerId || '',
    customerFirstName: draft.customerFirstName.trim(),
    customerLastName: draft.customerLastName.trim(),
    customerPhone: draft.customerPhone.trim(),
    customerPhone2: (
      draft.customerPhone2 !== undefined
        ? draft.customerPhone2
        : existing?.customerPhone2 || ''
    ).trim(),
    customerEmail:
      draft.customerEmail !== undefined
        ? normalizeEmailAddress(draft.customerEmail)
        : normalizeEmailAddress(existing?.customerEmail || ''),
    brand: draft.brand.trim(),
    model: draft.model.trim(),
    ...(draft.imeiOrSerial !== undefined
      ? { imeiOrSerial: sanitizeImeiOrSerial(draft.imeiOrSerial.trim()) }
      : existing?.imeiOrSerial !== undefined
        ? { imeiOrSerial: sanitizeImeiOrSerial(existing.imeiOrSerial) }
        : {}),
    unlockCode: cleanUnlockCode,
    unlockPattern: cleanUnlockPattern,
    ...(cleanUnlockCode || cleanUnlockPattern.length > 0 ? { unlockCodePrivacy: false } : {}),
    reportedIssue: cleanIssue,
    entryDate: existing?.entryDate || getItalianDateInputValue(new Date()),
    estimatedDeliveryDate: cleanDeliveryDate,
    estimatedDeliveryTime: cleanDeliveryTime,
    quoteAmount: safeQuoteAmount > 0 ? safeQuoteAmount : undefined,
    quoteConfirmed,
    quoteRejected,
    repairSectionEnabled: Boolean(cleanNotes || safeQuoteAmount > 0),
    repairNotes: cleanNotes,
    statusId: nextStatusId,
    ...(clearUrgentOnQuickStatusChange
      ? { urgent: false, stagnationSollecitoKey: undefined, stagnationReminderAckKey: undefined }
      : {}),
    costItems: nextCostItems,
  };
}

export type QuickRepairRequiredFieldId =
  | 'qr-lastname'
  | 'qr-firstname'
  | 'qr-phone'
  | 'qr-brand'
  | 'qr-model'
  | 'qr-issue';

export const QUICK_REPAIR_REQUIRED_FIELDS: ReadonlyArray<{
  id: QuickRepairRequiredFieldId;
  label: string;
}> = [
  { id: 'qr-lastname', label: 'Cognome' },
  { id: 'qr-firstname', label: 'Nome' },
  { id: 'qr-phone', label: 'Cellulare' },
  { id: 'qr-brand', label: 'Marca' },
  { id: 'qr-model', label: 'Modello' },
  { id: 'qr-issue', label: 'Descrizione del guasto' },
];

export function validateQuickRepairRequiredFields(
  values: Record<QuickRepairRequiredFieldId, string>
): Array<{ id: QuickRepairRequiredFieldId; label: string }> {
  return QUICK_REPAIR_REQUIRED_FIELDS.filter(
    (field) => !(values[field.id] || '').trim()
  );
}

/**
 * Resolves which required field should receive focus when pressing Enter in Riparazione veloce:
 * 1. If the current field is one of the 6 required fields, focus the next empty required field after it;
 *    if all following required fields are already filled, focus the immediate next required field (i + 1).
 * 2. When pressing Enter on the last required field (or an optional field), focus the first remaining
 *    empty required field if any exist.
 */
export function resolveQuickRepairEnterNextFieldId(
  currentFieldId: string,
  values: Record<QuickRepairRequiredFieldId, string>
): QuickRepairRequiredFieldId | null {
  const orderedIds = QUICK_REPAIR_REQUIRED_FIELDS.map((f) => f.id);
  const isEmpty = (id: QuickRepairRequiredFieldId) => !(values[id] || '').trim();
  const currentIdx = orderedIds.indexOf(currentFieldId as QuickRepairRequiredFieldId);

  if (currentIdx >= 0) {
    for (let i = currentIdx + 1; i < orderedIds.length; i++) {
      if (isEmpty(orderedIds[i])) {
        return orderedIds[i];
      }
    }
    if (currentIdx < orderedIds.length - 1) {
      return orderedIds[currentIdx + 1];
    }
    for (let i = 0; i < currentIdx; i++) {
      if (isEmpty(orderedIds[i])) {
        return orderedIds[i];
      }
    }
    return null;
  }

  for (const id of orderedIds) {
    if (isEmpty(id)) {
      return id;
    }
  }
  return null;
}

/**
 * Builds the deduplicated suggestion list for "Riparazione eseguita" in Riparazione veloce,
 * combining saved repair-part presets (same list as Riquadro 4) and existing spare part names.
 */
export function buildQuickRepairPartSuggestions(
  repairPartPresets?: string[],
  spares?: Array<Pick<SparePart, 'category' | 'brand' | 'model'>>
): string[] {
  const savedPresets = normalizeRepairPartPresets(repairPartPresets);
  const spareLabels: string[] = [];
  for (const s of spares ?? []) {
    const category = (s?.category || '').trim();
    const fullLabel = [category, (s?.brand || '').trim(), (s?.model || '').trim()]
      .filter(Boolean)
      .join(' ');
    if (category) spareLabels.push(category);
    if (fullLabel && fullLabel !== category) spareLabels.push(fullLabel);
  }
  return normalizePresetList([...savedPresets, ...spareLabels], DEFAULT_REPAIR_PART_PRESETS);
}

/**
 * Safely formats an ISO date/timestamp in Italian locale (Europe/Rome), returning '—'
 * instead of "Invalid Date" when the source value is missing or malformed.
 */
export function formatSafeItalianDate(value?: string | null): string {
  if (!value || typeof value !== 'string') return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' });
}

export function formatSafeItalianDateTime(
  value?: string | null,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!value || typeof value !== 'string') return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('it-IT', options ?? { timeZone: 'Europe/Rome' });
}

export interface SafeDatabaseTextOptions {
  /** Allow standard line breaks (\n) as in multiline textareas. Defaults to false. */
  multiline?: boolean;
  /** Strict repair-ticket mode: also blocks parser/markup/path characters (< > \ ` { } |). Defaults to true. */
  strictTicketMode?: boolean;
  /** Allows braces/pipe in device unlock passwords while still blocking control chars and < > \ `. */
  allowUnlockSymbols?: boolean;
  /** Allows curly braces ({ and }) for preset message placeholders while still blocking < > \ ` |. */
  allowBraces?: boolean;
}

export interface BlockedDatabaseCharsInspection {
  sanitized: string;
  hadBlockedChars: boolean;
  blockedChars: string[];
}

const STRICT_TICKET_FORBIDDEN_SET = new Set(['<', '>', '\\', '`', '{', '}', '|']);
const UNLOCK_FORBIDDEN_SET = new Set(['<', '>', '\\', '`']);
const BRACES_ALLOWED_FORBIDDEN_SET = new Set(['<', '>', '\\', '`', '|']);

function isUnsafeControlOrUnicodeCodeUnit(code: number, allowNewline: boolean): boolean {
  // NULL byte and ASCII C0 control characters (except \n when multiline, and \t which becomes space)
  if (code === 0x00) return true;
  if (code >= 0x01 && code <= 0x08) return true;
  if (code === 0x0b || code === 0x0c) return true;
  if (code === 0x0a || code === 0x0d) return !allowNewline;
  if (code >= 0x0e && code <= 0x1f) return true;
  // DEL + C1 control characters
  if (code >= 0x7f && code <= 0x9f) return true;
  // Unicode line/paragraph separators, BOM, Bidi overrides/isolates, non-characters
  if (
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0xfeff ||
    code === 0xfffe ||
    code === 0xffff ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  ) {
    return true;
  }
  return false;
}

/**
 * Inspects and sanitizes text before it enters a repair ticket or SQLite database record,
 * stripping characters that can cause crashes, JSON/SQLite/UTF-8 corruption, or export/file errors:
 * - NULL bytes (\0), ASCII C0/C1 control chars, unpaired UTF-16 surrogates, BOM/Bidi/non-characters
 * - In repair-ticket mode: markup/path/parser-breaking characters (< > \ ` { } |)
 */
export function inspectBlockedDatabaseCharacters(
  value: string,
  options: SafeDatabaseTextOptions = {}
): BlockedDatabaseCharsInspection {
  if (typeof value !== 'string' || value.length === 0) {
    return { sanitized: '', hadBlockedChars: false, blockedChars: [] };
  }

  const multiline = options.multiline === true;
  const strictTicketMode = options.strictTicketMode !== false;
  const allowUnlockSymbols = options.allowUnlockSymbols === true;
  const allowBraces = options.allowBraces === true;
  const forbiddenVisible = strictTicketMode
    ? allowUnlockSymbols
      ? UNLOCK_FORBIDDEN_SET
      : allowBraces
        ? BRACES_ALLOWED_FORBIDDEN_SET
        : STRICT_TICKET_FORBIDDEN_SET
    : null;

  let out = '';
  let hadBlockedChars = false;
  const blockedSet = new Set<string>();

  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const ch = value[i];

    // Normalize \r\n -> \n in multiline mode
    if (multiline && code === 0x0d) {
      if (i + 1 < value.length && value.charCodeAt(i + 1) === 0x0a) {
        continue;
      }
      out += '\n';
      continue;
    }

    // Replace tab with space in single-line inputs
    if (!multiline && code === 0x09) {
      out += ' ';
      continue;
    }

    // Handle UTF-16 surrogates: keep valid surrogate pairs, strip broken/lone surrogates
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < value.length) {
        const nextCode = value.charCodeAt(i + 1);
        if (nextCode >= 0xdc00 && nextCode <= 0xdfff) {
          out += ch + value[i + 1];
          i += 1;
          continue;
        }
      }
      hadBlockedChars = true;
      blockedSet.add('carattere Unicode non valido');
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      hadBlockedChars = true;
      blockedSet.add('carattere Unicode non valido');
      continue;
    }

    // Strip NULL, C0/C1 control chars, Bidi overrides, BOM, non-characters
    if (isUnsafeControlOrUnicodeCodeUnit(code, multiline)) {
      // Single-line paste containing \r or \n turns cleanly into a space instead of fusing words
      if (!multiline && (code === 0x0a || code === 0x0d)) {
        out += ' ';
        continue;
      }
      hadBlockedChars = true;
      blockedSet.add(code === 0x00 ? 'carattere NULL' : 'carattere di controllo');
      continue;
    }

    // Block parser/path/markup-breaking characters on repair ticket inputs
    if (forbiddenVisible && forbiddenVisible.has(ch)) {
      hadBlockedChars = true;
      blockedSet.add(ch);
      continue;
    }

    out += ch;
  }

  return {
    sanitized: out,
    hadBlockedChars,
    blockedChars: Array.from(blockedSet),
  };
}

export function sanitizeSafeDatabaseText(
  value: string,
  options: SafeDatabaseTextOptions = {}
): string {
  return inspectBlockedDatabaseCharacters(value, options).sanitized;
}

/**
 * Sanitizes an uploaded or exported attachment/photo filename so it cannot contain
 * control bytes, path separators, or OS-forbidden filename characters.
 */
export function sanitizeSafeFilename(name: string, fallback = 'allegato'): string {
  if (typeof name !== 'string') return fallback;
  const cleaned = sanitizeSafeDatabaseText(name, {
    multiline: false,
    strictTicketMode: true,
  })
    .replace(/[:/"*?<>\\|]+/g, ' ')
    .replace(/\.\.+/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

const GOOGLE_SYNC_TIMESTAMP_TOLERANCE_MS = 5000;

/**
 * Returns appointments that need to be created or updated on Google Calendar:
 * - Active (non-cancelled) appointments without a linked googleEventId
 * - Already-synced appointments whose updatedAt is meaningfully newer than googleSyncedAt
 */
export function getAppointmentsPendingGoogleSync(appointments: Appointment[]): Appointment[] {
  return appointments.filter((apt) => {
    const hasGoogleEvent = Boolean(apt.googleEventId?.trim());
    if (!hasGoogleEvent) {
      return apt.status !== 'annullato';
    }
    if (!apt.googleSyncedAt?.trim()) {
      return true;
    }
    const updatedMs = Date.parse(apt.updatedAt);
    const syncedMs = Date.parse(apt.googleSyncedAt);
    if (!Number.isFinite(updatedMs) || !Number.isFinite(syncedMs)) {
      return false;
    }
    return updatedMs - syncedMs > GOOGLE_SYNC_TIMESTAMP_TOLERANCE_MS;
  });
}

export const PRINT_PROFILE_KEYS: readonly PrintProfileKey[] = [
  'quickAcceptance',
  'quickDelivery',
  'repairAcceptance',
  'repairDelivery',
] as const;

export const PRINT_PROFILE_META: Record<
  PrintProfileKey,
  {
    key: PrintProfileKey;
    group: 'quick' | 'repair';
    groupLabel: string;
    title: string;
    mode: 'accettazione' | 'consegna';
    description: string;
  }
> = {
  quickAcceptance: {
    key: 'quickAcceptance',
    group: 'quick',
    groupLabel: 'Riparazione veloce',
    title: 'Ricevuta accettazione',
    mode: 'accettazione',
    description:
      'Stampante e formato usati cliccando "Ricevuta accettazione" dentro Riparazione veloce.',
  },
  quickDelivery: {
    key: 'quickDelivery',
    group: 'quick',
    groupLabel: 'Riparazione veloce',
    title: 'Ricevuta di consegna',
    mode: 'consegna',
    description:
      'Stampante e formato usati cliccando "Ricevuta di consegna" o "Consegna" in Riparazione veloce.',
  },
  repairAcceptance: {
    key: 'repairAcceptance',
    group: 'repair',
    groupLabel: 'Scheda di riparazione',
    title: 'Ricevuta di accettazione',
    mode: 'accettazione',
    description:
      'Stampante e formato usati cliccando "Ricevuta accettazione" nella scheda di riparazione completa.',
  },
  repairDelivery: {
    key: 'repairDelivery',
    group: 'repair',
    groupLabel: 'Scheda di riparazione',
    title: 'Ricevuta di consegna',
    mode: 'consegna',
    description:
      'Stampante e formato usati cliccando "Ricevuta di consegna" o "Consegna" nella scheda completa e dalla lista.',
  },
};

export const DEFAULT_PRINT_SETTINGS: PrintSettingsConfig = {
  quickAcceptance: {
    printerName: '',
    directPrintEnabled: false,
    paperFormat: 'thermal80mm',
    copies: 1,
    orientation: 'portrait',
    marginMm: 1.5,
    autoFitSinglePage: true,
    includeConditions: true,
    autoCut: true,
  },
  quickDelivery: {
    printerName: '',
    directPrintEnabled: false,
    paperFormat: 'a4',
    copies: 1,
    orientation: 'portrait',
    marginMm: 8,
    autoFitSinglePage: true,
    includeConditions: true,
    autoCut: false,
  },
  repairAcceptance: {
    printerName: '',
    directPrintEnabled: false,
    paperFormat: 'thermal80mm',
    copies: 1,
    orientation: 'portrait',
    marginMm: 1.5,
    autoFitSinglePage: true,
    includeConditions: true,
    autoCut: true,
  },
  repairDelivery: {
    printerName: '',
    directPrintEnabled: false,
    paperFormat: 'a4',
    copies: 1,
    orientation: 'portrait',
    marginMm: 8,
    autoFitSinglePage: true,
    includeConditions: true,
    autoCut: false,
  },
};

const SAFE_PRINTER_NAME_REGEX = /^[\p{L}\p{N}\s._()\-:/+#@]{1,140}$/u;

export function isValidPrintProfileKey(value: unknown): value is PrintProfileKey {
  return typeof value === 'string' && (PRINT_PROFILE_KEYS as readonly string[]).includes(value);
}

/**
 * Sanitizes an OS/network printer name so it can never inject CLI flags (leading '-')
 * or shell/control characters.
 */
export function sanitizePrinterName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  if (/[\u0000-\u001F\u007F]/.test(raw)) return '';
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > 140 || cleaned.startsWith('-')) return '';
  if (!SAFE_PRINTER_NAME_REGEX.test(cleaned)) return '';
  return cleaned;
}

export function normalizePrintProfileConfig(
  raw: unknown,
  fallback: PrintProfileConfig
): PrintProfileConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<PrintProfileConfig>) : {};
  const paperFormat: PrintPaperFormat =
    obj.paperFormat === 'thermal80mm' || obj.paperFormat === 'a4'
      ? obj.paperFormat
      : fallback.paperFormat;
  const orientation: PrintOrientation =
    paperFormat === 'thermal80mm'
      ? 'portrait'
      : obj.orientation === 'landscape' || obj.orientation === 'portrait'
        ? obj.orientation
        : fallback.orientation;
  const rawCopies = typeof obj.copies === 'number' && Number.isFinite(obj.copies)
    ? Math.round(obj.copies)
    : fallback.copies;
  const copies = Math.min(10, Math.max(1, rawCopies));
  const rawMargin = typeof obj.marginMm === 'number' && Number.isFinite(obj.marginMm)
    ? Math.round(obj.marginMm * 10) / 10
    : paperFormat === 'thermal80mm'
      ? 1.5
      : fallback.marginMm;
  const maxMargin = paperFormat === 'thermal80mm' ? 10 : 25;
  const marginMm = Math.min(maxMargin, Math.max(0, rawMargin));

  return {
    printerName: sanitizePrinterName(obj.printerName ?? fallback.printerName),
    directPrintEnabled:
      typeof obj.directPrintEnabled === 'boolean'
        ? obj.directPrintEnabled
        : fallback.directPrintEnabled,
    paperFormat,
    copies,
    orientation,
    marginMm,
    autoFitSinglePage:
      typeof obj.autoFitSinglePage === 'boolean'
        ? obj.autoFitSinglePage
        : fallback.autoFitSinglePage,
    includeConditions:
      typeof obj.includeConditions === 'boolean'
        ? obj.includeConditions
        : fallback.includeConditions,
    autoCut:
      paperFormat === 'thermal80mm'
        ? typeof obj.autoCut === 'boolean'
          ? obj.autoCut
          : true
        : false,
  };
}

export function normalizePrintSettings(raw: unknown): PrintSettingsConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<PrintSettingsConfig>) : {};
  return {
    quickAcceptance: normalizePrintProfileConfig(
      obj.quickAcceptance,
      DEFAULT_PRINT_SETTINGS.quickAcceptance
    ),
    quickDelivery: normalizePrintProfileConfig(
      obj.quickDelivery,
      DEFAULT_PRINT_SETTINGS.quickDelivery
    ),
    repairAcceptance: normalizePrintProfileConfig(
      obj.repairAcceptance,
      DEFAULT_PRINT_SETTINGS.repairAcceptance
    ),
    repairDelivery: normalizePrintProfileConfig(
      obj.repairDelivery,
      DEFAULT_PRINT_SETTINGS.repairDelivery
    ),
  };
}

export function getPrintProfileForDocument(
  settings: Pick<ShopSettings, 'printSettings'> | null | undefined,
  key: PrintProfileKey
): PrintProfileConfig {
  return normalizePrintSettings(settings?.printSettings)[key];
}

export const DEFAULT_USED_VALUATION_LINKS: readonly UsedValuationLink[] = [
  {
    id: 'val_1',
    label: 'Valutazione 1',
    url: 'https://ireplace.valutaora.it/gds/valuate',
  },
  {
    id: 'val_2',
    label: 'Valutazione 2',
    url: 'https://trovausati.it/valuta',
  },
  {
    id: 'val_3',
    label: 'Valutazione 3',
    url: 'https://www.rebuy.it/vendere',
  },
];

export const USED_PURCHASE_DOCUMENT_TYPES: readonly string[] = [
  "Carta d'identità",
  'Patente di guida',
  'Passaporto',
  'Permesso di soggiorno',
  'Altro documento',
];

export const MAX_USED_VALUATION_LINKS = 30;

/**
 * Validates and normalizes an external valuation link URL.
 * Allows strictly http: and https: URLs; auto-prefixes https:// when the user enters a bare domain.
 * Rejects javascript:, data:, file:, vbscript:, and malformed URLs by returning ''.
 */
export function sanitizeUsedValuationUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = sanitizeSafeDatabaseText(raw, {
    multiline: false,
    strictTicketMode: false,
  })
    .trim()
    .slice(0, 1000);
  if (!cleaned) return '';

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned);
  const candidate = hasScheme ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractDisplayHostFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return rawUrl;
  }
}

export function normalizeUsedValuationLinks(raw: unknown): UsedValuationLink[] {
  if (raw === undefined || raw === null) {
    return DEFAULT_USED_VALUATION_LINKS.map((item) => ({ ...item }));
  }
  if (!Array.isArray(raw)) {
    return DEFAULT_USED_VALUATION_LINKS.map((item) => ({ ...item }));
  }

  const out: UsedValuationLink[] = [];
  const usedIds = new Set<string>();
  for (let i = 0; i < raw.length && out.length < MAX_USED_VALUATION_LINKS; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Partial<UsedValuationLink>;
    const safeUrl = sanitizeUsedValuationUrl(rec.url);
    if (!safeUrl) continue;

    const rawLabel =
      typeof rec.label === 'string'
        ? sanitizeSafeDatabaseText(rec.label, { multiline: false, strictTicketMode: true })
            .trim()
            .slice(0, 80)
        : '';
    const label = rawLabel || `Valutazione ${out.length + 1}`;

    let id =
      typeof rec.id === 'string'
        ? rec.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 60)
        : '';
    if (!id || usedIds.has(id)) {
      id = `val_${out.length + 1}`;
      let suffix = 2;
      while (usedIds.has(id)) {
        id = `val_${out.length + 1}_${suffix++}`;
      }
    }
    usedIds.add(id);
    out.push({ id, label, url: safeUrl });
  }
  return out;
}

export function normalizeUsedPurchasePaymentMethod(raw: unknown): UsedPurchasePaymentMethod {
  return raw === 'bonifico' ? 'bonifico' : 'contanti';
}

export function getItalianTimeInputValue(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '09';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh === '24' ? '00' : hh}:${mm}`;
}

export const MAX_USED_PURCHASE_DOCUMENTS = 6;
const USED_DOC_MEDIA_URL_REGEX = /^\/api\/media\/[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|pdf)$/;
const USED_DOC_DATA_URL_REGEX =
  /^data:(?:image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/;
const MAX_USED_DOC_DATA_URL_LENGTH = 14_000_000;

export function isValidUsedPurchaseDocumentDataUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (USED_DOC_MEDIA_URL_REGEX.test(trimmed)) return true;
  if (trimmed.length > MAX_USED_DOC_DATA_URL_LENGTH) return false;
  return USED_DOC_DATA_URL_REGEX.test(trimmed);
}

/**
 * Extracts a clean city/place name from an Italian shop address such as
 * "Via Roma 48, 20121 Milano" -> "Milano" or "Corso Italia 10, 00100 Roma (RM)" -> "Roma (RM)".
 */
export function extractCityFromShopAddress(address?: string): string {
  if (typeof address !== 'string') return '';
  const trimmed = address.trim();
  if (!trimmed) return '';
  const segments = trimmed
    .split(/,|\s-\s/)
    .map((part) => part.trim())
    .filter(Boolean);
  const tail = segments.length > 1 ? segments[segments.length - 1] : segments[0];
  const withoutCap = tail.replace(/^\d{5}\s+/, '').trim();
  return withoutCap || tail;
}

/**
 * Sanitizes an editable progressive module number (e.g. "1", "12", "12-bis", "2026/01").
 */
export function sanitizeUsedPurchaseProgressiveNumber(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return String(Math.floor(raw));
  }
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s./_-]/gu, '')
    .trim()
    .slice(0, 24);
}

function extractProgressiveInteger(value?: string): number | null {
  const clean = sanitizeUsedPurchaseProgressiveNumber(value);
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const parsed = Number.parseInt(clean, 10);
    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
  }
  return null;
}

function canonicalProgressiveKey(value?: string): string {
  const clean = sanitizeUsedPurchaseProgressiveNumber(value);
  if (!clean) return '';
  const intVal = extractProgressiveInteger(clean);
  if (intVal !== null) return `#${intVal}`;
  return clean.toLowerCase();
}

/**
 * Computes the smallest unused positive integer ("1", "2", "3", ...) across existing used purchases
 * so saved modules never leave gaps (e.g. deleting #2 lets the next saved purchase reuse #2).
 */
export function findNextUsedPurchaseProgressiveNumber(
  purchases: ReadonlyArray<{ progressiveNumber?: string }>
): string {
  const used = new Set<number>();
  for (const item of purchases) {
    const n = extractProgressiveInteger(item.progressiveNumber);
    if (n !== null) used.add(n);
  }
  let candidate = 1;
  while (used.has(candidate)) {
    candidate += 1;
  }
  return String(candidate);
}

export function hasDuplicateUsedPurchaseProgressiveNumber(
  purchases: ReadonlyArray<{ id: string; progressiveNumber?: string }>,
  candidate: string,
  excludeId?: string
): boolean {
  const targetKey = canonicalProgressiveKey(candidate);
  if (!targetKey) return false;
  return purchases.some((item) => {
    if (excludeId && item.id === excludeId) return false;
    return canonicalProgressiveKey(item.progressiveNumber) === targetKey;
  });
}

/**
 * Ensures any legacy used purchases without a progressiveNumber receive gap-free sequential
 * numbers ordered chronologically, without modifying already-numbered records.
 */
export function backfillUsedPurchaseProgressiveNumbers<
  T extends { id: string; progressiveNumber?: string; purchaseDate?: string; purchaseTime?: string; createdAt?: string }
>(purchases: T[]): T[] {
  if (!Array.isArray(purchases) || purchases.length === 0) return [];
  const missing = purchases.filter(
    (item) => !sanitizeUsedPurchaseProgressiveNumber(item.progressiveNumber)
  );
  if (missing.length === 0) return purchases;

  const used = new Set<number>();
  for (const item of purchases) {
    const n = extractProgressiveInteger(item.progressiveNumber);
    if (n !== null) used.add(n);
  }

  const missingOrdered = [...missing].sort((a, b) => {
    const aKey = `${a.purchaseDate || ''} ${a.purchaseTime || ''} ${a.createdAt || ''}`;
    const bKey = `${b.purchaseDate || ''} ${b.purchaseTime || ''} ${b.createdAt || ''}`;
    return aKey.localeCompare(bKey);
  });

  const assignedById = new Map<string, string>();
  let nextNum = 1;
  for (const item of missingOrdered) {
    while (used.has(nextNum)) nextNum += 1;
    used.add(nextNum);
    assignedById.set(item.id, String(nextNum));
    nextNum += 1;
  }

  return purchases.map((item) => {
    const assigned = assignedById.get(item.id);
    return assigned ? { ...item, progressiveNumber: assigned } : item;
  });
}







