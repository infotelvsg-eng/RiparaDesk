import type {
  AestheticCondition,
  Appointment,
  AutoBackupFrequency,
  AutoBackupScope,
  AutoBackupSettings,
  ColumnConfig,
  Customer,
  CustomerFieldConfig,
  CustomerFieldInputType,
  DeviceChecklist,
  OperationLogEntry,
  OperationLogType,
  Operator,
  QuoteColumnConfig,
  QuoteColumnKey,
  ReceiptConditionItem,
  ReceiptConditionScope,
  RepairCostItem,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
  StatusHistoryEntry,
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
const MAX_SHOP_LOGO_DATA_URL_LENGTH = 1_500_000;

export function sanitizeShopLogoDataUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SHOP_LOGO_DATA_URL_LENGTH) return '';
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

export function generateNextTicketNumber(
  repairs: Pick<RepairTicket, 'ticketNumber'>[],
  year = getItalianCalendarYear(),
  existingYearCounter = 0
): string {
  let maxSeq = Math.max(0, Number.isFinite(existingYearCounter) ? existingYearCounter : 0);
  for (const r of repairs) {
    const seq = parseAnnualTicketSequence(r.ticketNumber, year);
    if (seq !== null && seq > maxSeq) {
      maxSeq = seq;
    }
  }
  return formatTicketNumber(maxSeq + 1, year);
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

  const filtered = byStatus.filter((repair) => {
    const ticketNormalized = normalizeTicketBarcodeQuery(repair.ticketNumber);
    const ticketCanonical = canonicalAnnualTicketKey(repair.ticketNumber) ?? '';
    const ticketDigitsOnly = ticketNormalized.replace(/-/g, '');

    const haystack = [
      repair.ticketNumber,
      ticketNormalized,
      ticketCanonical,
      ticketDigitsOnly,
      repair.customerFirstName,
      repair.customerLastName,
      `${repair.customerFirstName} ${repair.customerLastName}`,
      repair.customerPhone,
      repair.customerPhone2 ?? '',
      repair.customerEmail,
      repair.customerNotes ?? '',
      repair.deviceType ?? '',
      repair.brand,
      repair.model,
      `${repair.brand} ${repair.model}`,
      repair.imeiOrSerial,
      repair.deliveredAccessories ?? '',
      repair.reportedIssue,
      getEffectiveAestheticNotes(repair),
      repair.internalNotes,
      repair.assignedOperator ?? '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(q) || (normalizedBarcodeQ.length > 0 && haystack.includes(normalizedBarcodeQ));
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

export const DEFAULT_AUTO_BACKUP_SETTINGS: AutoBackupSettings = {
  enabled: false,
  scope: 'database',
  frequency: 'daily',
  destinationFolder: 'backups',
};

export function sanitizeBackupFolderPath(raw?: string | null): string {
  if (typeof raw !== 'string') return DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder;
  const segments = raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim().replace(/[^a-zA-Z0-9._ -]/g, '').replace(/^\.+$/, ''))
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
    .slice(0, 4);
  if (segments.length === 0) return DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder;
  return segments.join('/');
}

export function normalizeAutoBackupSettings(
  raw?: Partial<AutoBackupSettings> | null
): AutoBackupSettings {
  const validScope: AutoBackupScope =
    raw?.scope === 'full_app' || raw?.scope === 'database' ? raw.scope : 'database';
  const validFrequency: AutoBackupFrequency =
    raw?.frequency === 'hourly' ||
    raw?.frequency === 'daily' ||
    raw?.frequency === 'weekly' ||
    raw?.frequency === 'monthly'
      ? raw.frequency
      : 'daily';

  return {
    enabled: Boolean(raw?.enabled),
    scope: validScope,
    frequency: validFrequency,
    destinationFolder: sanitizeBackupFolderPath(raw?.destinationFolder),
    lastBackupAt: typeof raw?.lastBackupAt === 'string' && raw.lastBackupAt ? raw.lastBackupAt : undefined,
    lastBackupFilename:
      typeof raw?.lastBackupFilename === 'string' && raw.lastBackupFilename
        ? raw.lastBackupFilename
        : undefined,
    lastBackupScope:
      raw?.lastBackupScope === 'full_app' || raw?.lastBackupScope === 'database'
        ? raw.lastBackupScope
        : undefined,
    lastBackupTrigger:
      raw?.lastBackupTrigger === 'manual' ||
      raw?.lastBackupTrigger === 'startup' ||
      raw?.lastBackupTrigger === 'scheduled'
        ? raw.lastBackupTrigger
        : undefined,
    lastBackupSizeBytes:
      typeof raw?.lastBackupSizeBytes === 'number' && Number.isFinite(raw.lastBackupSizeBytes)
        ? raw.lastBackupSizeBytes
        : undefined,
    lastBackupAttachmentsCount:
      typeof raw?.lastBackupAttachmentsCount === 'number' &&
      Number.isFinite(raw.lastBackupAttachmentsCount)
        ? raw.lastBackupAttachmentsCount
        : undefined,
  };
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

export function isAutoBackupDue(
  config: AutoBackupSettings,
  nowMs: number = Date.now()
): boolean {
  if (!config.enabled) return false;
  if (!config.lastBackupAt) return true;
  const lastMs = Date.parse(config.lastBackupAt);
  if (!Number.isFinite(lastMs)) return true;
  return nowMs - lastMs >= getAutoBackupIntervalMs(config.frequency);
}

export function getNextAutoBackupIso(config: AutoBackupSettings): string | null {
  if (!config.enabled) return null;
  if (!config.lastBackupAt) return null;
  const lastMs = Date.parse(config.lastBackupAt);
  if (!Number.isFinite(lastMs)) return null;
  return new Date(lastMs + getAutoBackupIntervalMs(config.frequency)).toISOString();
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
export const KO_DIAGNOSTIC_FEE_DESCRIPTION = 'COSTO DIAGNOSI (KO RIPARAZIONE)';

export function isKoRepairStatus(
  status?: Pick<StatusConfig, 'id' | 'label'> | string | null
): boolean {
  if (!status) return false;
  if (typeof status === 'string') {
    const normalized = status.trim().toLowerCase();
    return normalized === KO_REPAIR_STATUS_ID || normalized === 'ko riparazione';
  }
  const idLower = (status.id || '').trim().toLowerCase();
  const labelLower = (status.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return (
    idLower === KO_REPAIR_STATUS_ID ||
    labelLower === 'ko riparazione' ||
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

  return {
    ...repair,
    statusId: koStatus.id,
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
    quoteAmount: source.quoteAmount,
    quoteConfirmed: Boolean(source.quoteConfirmed),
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
  return (
    typeof value === 'string' &&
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
  input: { customerId?: string; customerName?: string; phone?: string }
): Customer | undefined {
  const targetId = (input.customerId || '').trim();
  if (targetId) {
    const byId = customers.find((c) => c.id === targetId);
    if (byId) return byId;
  }

  const normName = normalizePersonNamePart(input.customerName);
  if (!normName) return undefined;

  const targetPhone = normalizePhoneDigits(input.phone);
  const nameMatches = customers.filter((c) => {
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
  appointment: Pick<Appointment, 'customerId' | 'customerName' | 'phone' | 'deviceModel' | 'reason'>,
  customers: Customer[],
  knownBrands: string[] = DEFAULT_DEVICE_BRANDS
): { prefillCustomer: Partial<Customer>; prefillDevice: RepairDevicePrefill } {
  const matched = findCustomerForAppointment(customers, appointment);
  const split = splitCustomerFullName(appointment.customerName);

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

export function isDeliveredOrderExpired(
  spare: Pick<SparePart, 'status' | 'deliveredAt' | 'updatedAt' | 'createdAt'>,
  nowMs = Date.now()
): boolean {
  if (spare.status !== 'consegnato') return false;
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







