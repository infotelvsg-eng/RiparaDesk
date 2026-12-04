import test from 'node:test';
import assert from 'node:assert/strict';
import {
  A4_PRINTABLE_HEIGHT_MM,
  A4_PRINTABLE_WIDTH_MM,
  appendStatusHistoryIfChanged,
  applyCourtesyDeviceReturnToRepair,
  applyFaultSuggestionToIssue,
  applyKoDiagnosticFeeToRepair,
  buildAccessoryArrivalWhatsAppMessage,
  calculateA4AutoFitScale,
  buildDuplicateSuffixRenames,
  buildCustomerPrefillFromRepair,
  buildDuplicatedRepairPayload,
  buildGoogleCalendarEventPayload,
  buildStatusChangeRepairUpdate,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateAutoQuoteCustomerPrice,
  calculateRepairBillingSummary,
  calculateRepairTotals,
  canonicalAnnualTicketKey,
  countRepairsByStatus,
  createCustomCustomerFieldId,
  DEFAULT_AUTO_BACKUP_SETTINGS,
  DEFAULT_CUSTOMER_FIELDS,
  DEFAULT_DEVICE_BRANDS,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_QUOTE_COLUMNS,
  DEFAULT_RECEIPT_CONDITIONS,
  exportCustomersToCsv,
  filterAndSortRepairs,
  filterBrandSuggestions,
  filterPresetSuggestions,
  findCustomerDuplicateGroups,
  findDuplicateCustomerName,
  formatAcceptanceDateTime,
  formatUnlockPattern,
  generateNextTicketNumber,
  getAutoBackupIntervalMs,
  getDeliveryUrgencyInfo,
  getEffectiveAestheticNotes,
  getEffectiveOperationLog,
  getEffectiveRepairTotal,
  getExistingKoDiagnosticFee,
  getItalianCalendarYear,
  getItalianDateInputValue,
  getLastIssueSegment,
  getNextAutoBackupIso,
  getNextDuplicateSuffixName,
  getOrderBalanceDue,
  getOrderTotalAmount,
  getReceiptConditionsForMode,
  getRepairListAmounts,
  getVisibleDeviceBrands,
  getVisiblePresets,
  hasAestheticDamageOrPhotos,
  hasQuickFaultSelected,
  isAccessoryOrder,
  isAutoBackupDue,
  isDeliveredRepairStatus,
  isKoRepairStatus,
  isRepairDeliveryOverdue,
  KO_DIAGNOSTIC_FEE_ITEM_ID,
  KO_REPAIR_STATUS_ID,
  LABOR_DIFFICULTY_TIERS,
  isValidEmailFormat,
  isValidPngSignatureDataUrl,
  matchExistingCustomerForImport,
  normalizeAutoBackupSettings,
  normalizeCustomerFields,
  normalizeDeviceBrands,
  normalizeDeviceTypes,
  normalizeEmailAddress,
  normalizeHiddenDeviceBrands,
  normalizeQuoteColumns,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeItalianPhoneForWhatsApp,
  parseCustomersCsv,
  normalizeQuickFaults,
  normalizeReceiptConditions,
  normalizeTicketBarcodeQuery,
  parseAnnualTicketSequence,
  resolveImportedCustomerFirstName,
  resolveTechnicianSignatureForReceipt,
  resolveWhatsAppKindForStatus,
  sanitizeBackupFolderPath,
  sanitizeCustomerCustomFields,
  sanitizeEuroAmount,
  sanitizeImeiOrSerial,
  sanitizeIsoDateInput,
  sanitizeUnlockPattern,
  stripDuplicateNameSuffix,
  buildAppointmentReminderWhatsAppMessage,
  buildRepairPrefillFromAppointment,
  COMPLETED_APPOINTMENT_RETENTION_MS,
  DELIVERED_ORDER_RETENTION_MS,
  findCustomerForAppointment,
  formatCustomerDirectoryDisplayName,
  formatPriceValueForAutoInput,
  isCompletedAppointmentExpired,
  isDeliveredOrderExpired,
  parseAutoDecimalPriceTyping,
  parseDeviceBrandAndModel,
  parsePastedEuroPrice,
  partitionExpiredCompletedAppointments,
  partitionExpiredDeliveredOrders,
  splitCustomerFullName,
  toSentenceCaseText,
  toggleQuickFaultInIssue,
} from './logic';
import { CODE128_PATTERNS, encodeCode128B, getTicketBarcodeValue } from './barcode';
import type { Appointment, Customer, RepairTicket, SparePart, StatusConfig } from './types';
import { DEFAULT_APP_THEME, normalizeAppTheme, resolveAdaptiveColumnColor } from './theme';

function makeRepair(overrides: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: 'rep_1',
    ticketNumber: 'RIP-2026-0001',
    customerId: 'cust_1',
    customerFirstName: 'Marco',
    customerLastName: 'Rossi',
    customerPhone: '3331234567',
    customerEmail: 'marco@example.it',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    imeiOrSerial: '356789012345678',
    unlockCode: '123456',
    checklist: {
      schermo: { status: 'danneggiato', note: 'Vetro crepato' },
      scocca: { status: 'integro', note: '' },
      fotocamera: { status: 'integro', note: '' },
      accensione: { status: 'integro', note: '' },
    },
    reportedIssue: 'Display rotto',
    internalNotes: 'Controllare Face ID',
    statusId: 'attesa',
    statusHistory: [],
    costItems: [
      { id: 'c1', description: 'Display OLED', type: 'ricambio', quantity: 1, unitPrice: 180 },
      { id: 'c2', description: 'Manodopera', type: 'manodopera', quantity: 1, unitPrice: 40 },
    ],
    vatRate: 22,
    pricesIncludeVat: true,
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: '2026-11-20T10:00:00.000Z',
    ...overrides,
  };
}

test('calculateRepairTotals handles prices including VAT accurately', () => {
  const result = calculateRepairTotals(
    [
      { id: '1', description: 'Schermo', type: 'ricambio', quantity: 1, unitPrice: 122 },
      { id: '2', description: 'Pellicola', type: 'ricambio', quantity: 2, unitPrice: 15 },
    ],
    22,
    true
  );
  assert.equal(result.totalGross, 152);
  assert.equal(result.subtotalNet, 124.59);
  assert.equal(result.vatAmount, 27.41);
});

test('calculateRepairTotals handles prices excluding VAT accurately', () => {
  const result = calculateRepairTotals(
    [{ id: '1', description: 'Batteria', type: 'ricambio', quantity: 1, unitPrice: 100 }],
    22,
    false
  );
  assert.equal(result.subtotalNet, 100);
  assert.equal(result.vatAmount, 22);
  assert.equal(result.totalGross, 122);
});

test('generateNextTicketNumber uses N-AAAA starting at 1, ignores legacy RIP codes, respects annual counter and resets Jan 1', () => {
  // Legacy RIP-2026-* codes do not advance new 1-2026 numbering
  const firstNew = generateNextTicketNumber(
    [{ ticketNumber: 'RIP-2026-0001' }, { ticketNumber: 'RIP-2026-0004' }],
    2026
  );
  assert.equal(firstNew, '1-2026');

  // Increments highest sequence for current year (supports both N-YYYY and prior 000N-YYYY)
  const next = generateNextTicketNumber(
    [
      { ticketNumber: '1-2026' },
      { ticketNumber: '14-2026' },
      { ticketNumber: '99-2025' },
    ],
    2026
  );
  assert.equal(next, '15-2026');

  // Respects persisted annual counter even if a ticket was deleted
  const afterDelete = generateNextTicketNumber([{ ticketNumber: '1-2026' }], 2026, 3);
  assert.equal(afterDelete, '4-2026');

  // Resets to 1-<nextYear> on January 1st (Europe/Rome timezone check)
  assert.equal(getItalianCalendarYear(new Date('2026-12-31T22:59:59.000Z')), 2026);
  assert.equal(getItalianCalendarYear(new Date('2026-12-31T23:00:00.000Z')), 2027);
  const newYearFirst = generateNextTicketNumber(
    [{ ticketNumber: '42-2026' }],
    2027,
    0
  );
  assert.equal(newYearFirst, '1-2027');
  assert.equal(parseAnnualTicketSequence('RIP-2026-0001', 2026), null);
  assert.equal(parseAnnualTicketSequence('7-2026', 2026), 7);
  assert.equal(parseAnnualTicketSequence('0007-2026', 2026), 7);
  assert.match(formatAcceptanceDateTime('2026-11-24T07:35:00.000Z'), /^24\/11\/2026, 08:35$/);
});

test('filterAndSortRepairs matches customer, device, IMEI, ticket and sorts newest/oldest', () => {
  const r1 = makeRepair({
    id: '1',
    ticketNumber: 'RIP-2026-0001',
    customerFirstName: 'Giulia',
    customerLastName: 'Bianchi',
    createdAt: '2026-11-20T09:00:00.000Z',
    statusId: 'pronto',
  });
  const r2 = makeRepair({
    id: '2',
    ticketNumber: 'RIP-2026-0002',
    brand: 'Samsung',
    model: 'Galaxy S24',
    imeiOrSerial: '999888777666555',
    createdAt: '2026-11-21T09:00:00.000Z',
    statusId: 'attesa',
  });

  const byImei = filterAndSortRepairs([r1, r2], {
    query: '999888',
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.equal(byImei.length, 1);
  assert.equal(byImei[0].id, '2');

  const newest = filterAndSortRepairs([r1, r2], {
    query: '',
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(newest.map((r) => r.id), ['2', '1']);

  const oldest = filterAndSortRepairs([r1, r2], {
    query: '',
    statusFilter: 'all',
    sortOrder: 'oldest',
  });
  assert.deepEqual(oldest.map((r) => r.id), ['1', '2']);
});

test('appendStatusHistoryIfChanged records transition only when status changes', () => {
  const initial = appendStatusHistoryIfChanged([], 'attesa', 'attesa', 'Luca');
  assert.equal(initial.length, 0);

  const changed = appendStatusHistoryIfChanged([], 'attesa', 'in_lavorazione', 'Luca', '2026-11-23T10:00:00.000Z');
  assert.equal(changed.length, 1);
  assert.equal(changed[0].fromStatusId, 'attesa');
  assert.equal(changed[0].toStatusId, 'in_lavorazione');
  assert.equal(changed[0].operatorName, 'Luca');
});

test('countRepairsByStatus returns accurate totals per configured status', () => {
  const statuses: StatusConfig[] = [
    { id: 'attesa', label: 'In Attesa', color: '#D97706', icon: 'Clock', visible: true, order: 0 },
    { id: 'pronto', label: 'Pronto', color: '#16A34A', icon: 'CheckCircle2', visible: true, order: 1 },
  ];
  const counts = countRepairsByStatus([makeRepair({ statusId: 'attesa' }), makeRepair({ id: '2', statusId: 'pronto' })], statuses);
  assert.equal(counts.attesa, 1);
  assert.equal(counts.pronto, 1);
});

test('WhatsApp phone normalization and URL generation work cleanly', () => {
  assert.equal(normalizeItalianPhoneForWhatsApp('333 123 4567'), '393331234567');
  assert.equal(normalizeItalianPhoneForWhatsApp('+39 347 9876543'), '393479876543');
  const repair = makeRepair();
  const msg = buildWhatsAppMessage(repair, 'Pronto per il ritiro', 'TechLab Milano', 'pronto');
  assert.ok(msg.includes('220,00'));
  const url = buildWhatsAppUrl(repair.customerPhone, msg);
  assert.ok(url?.startsWith('https://wa.me/393331234567?text='));
});

test('buildGoogleCalendarEventPayload formats Rome timezone start and end with RFC3339 offsets', () => {
  const winterAppt: Appointment = {
    id: 'apt_1',
    customerName: 'Elena Neri',
    phone: '3401122334',
    deviceModel: 'iPhone 15',
    reason: 'Cambio batteria express',
    date: '2026-11-25',
    timeSlot: '15:00 - 15:45',
    status: 'confermato',
    createdAt: '2026-11-23T10:00:00.000Z',
    updatedAt: '2026-11-23T10:00:00.000Z',
  };
  const winterPayload = buildGoogleCalendarEventPayload(winterAppt, 'RiparaDesk');
  assert.equal(winterPayload.start.dateTime, '2026-11-25T15:00:00+01:00');
  assert.equal(winterPayload.end.dateTime, '2026-11-25T15:45:00+01:00');
  assert.equal(winterPayload.start.timeZone, 'Europe/Rome');
  assert.ok(winterPayload.summary.includes('Elena Neri'));

  const summerAppt: Appointment = {
    ...winterAppt,
    id: 'apt_2',
    date: '2026-07-15',
    timeSlot: '09:30 - 10:00',
    deviceModel: '',
  };
  const summerPayload = buildGoogleCalendarEventPayload(summerAppt, 'RiparaDesk');
  assert.equal(summerPayload.start.dateTime, '2026-07-15T09:30:00+02:00');
  assert.equal(summerPayload.end.dateTime, '2026-07-15T10:00:00+02:00');
  assert.equal(summerPayload.summary, '[RiparaDesk] Elena Neri');

  const lateAppt: Appointment = {
    ...winterAppt,
    id: 'apt_3',
    date: '2026-11-25',
    timeSlot: '23:45',
  };
  const latePayload = buildGoogleCalendarEventPayload(lateAppt, 'RiparaDesk');
  assert.equal(latePayload.start.dateTime, '2026-11-25T23:45:00+01:00');
  assert.equal(latePayload.end.dateTime, '2026-11-26T00:15:00+01:00');
});

test('resolveWhatsAppKindForStatus selects pronto template for ready statuses', () => {
  assert.equal(resolveWhatsAppKindForStatus({ id: 'pronto', label: 'Pronto' }), 'pronto');
  assert.equal(
    resolveWhatsAppKindForStatus({ id: 'custom_1', label: 'Pronto per il Ritiro' }),
    'pronto'
  );
  assert.equal(
    resolveWhatsAppKindForStatus({ id: 'in_lavorazione', label: 'In Lavorazione' }),
    'aggiornamento'
  );
});

test('getEffectiveAestheticNotes prefers explicit aestheticNotes and formats legacy checklist', () => {
  const legacyTicket = makeRepair();
  const legacyText = getEffectiveAestheticNotes(legacyTicket);
  assert.ok(legacyText.includes('Schermo: Danneggiato (Vetro crepato)'));

  const updatedTicket = makeRepair({ aestheticNotes: 'Graffio laterale su cornice' });
  assert.equal(getEffectiveAestheticNotes(updatedTicket), 'Graffio laterale su cornice');
});

test('hasAestheticDamageOrPhotos detects aesthetic notes, attached photos, and legacy checklist damage', () => {
  const cleanTicket = makeRepair({
    aestheticNotes: '',
    aestheticPhotos: [],
  });
  assert.equal(hasAestheticDamageOrPhotos(cleanTicket), false);

  const whitespaceOnly = makeRepair({
    aestheticNotes: '   ',
    aestheticPhotos: [],
  });
  assert.equal(hasAestheticDamageOrPhotos(whitespaceOnly), false);

  const withNotes = makeRepair({
    aestheticNotes: 'Display crepato in alto a sinistra',
    aestheticPhotos: [],
  });
  assert.equal(hasAestheticDamageOrPhotos(withNotes), true);

  const withPhotoOnly = makeRepair({
    aestheticNotes: '',
    aestheticPhotos: [
      {
        id: 'p1',
        name: 'front.jpg',
        dataUrl: 'data:image/jpeg;base64,abc',
        addedAt: '2026-11-28T10:00:00.000Z',
      },
    ],
  });
  assert.equal(hasAestheticDamageOrPhotos(withPhotoOnly), true);

  const legacyDamaged = makeRepair({
    aestheticNotes: undefined,
    aestheticPhotos: [],
  });
  assert.equal(hasAestheticDamageOrPhotos(legacyDamaged), true);
});

test('normalizeAppTheme falls back cleanly to defaults on invalid inputs', () => {
  assert.deepEqual(normalizeAppTheme(undefined), DEFAULT_APP_THEME);
  assert.deepEqual(
    normalizeAppTheme({ mode: 'scuro', accent: 'smeraldo', sidebarStyle: 'coordinata', fontScale: 115 }),
    { mode: 'scuro', accent: 'smeraldo', sidebarStyle: 'coordinata', fontScale: 115 }
  );
  assert.equal(normalizeAppTheme({ fontScale: 50 }).fontScale, 85);
  assert.equal(normalizeAppTheme({ fontScale: 200 }).fontScale, 125);
  assert.equal(normalizeAppTheme({ fontScale: 103 }).fontScale, 105);
  assert.deepEqual(
    normalizeAppTheme({
      mode: 'unknown' as 'chiaro',
      accent: 'invalid' as 'blu',
      sidebarStyle: 'scura',
      fontScale: Number.NaN,
    }),
    DEFAULT_APP_THEME
  );
});

test('resolveAdaptiveColumnColor brightens dark column ink only in dark mode', () => {
  assert.equal(resolveAdaptiveColumnColor('#0F172A', 'chiaro'), '#0F172A');
  assert.equal(resolveAdaptiveColumnColor('#0F172A', 'scuro'), '#F1F5F9');
  assert.equal(resolveAdaptiveColumnColor('#475569', 'scuro'), '#CBD5E1');
  assert.equal(resolveAdaptiveColumnColor('#10B981', 'scuro'), '#10B981');
});

test('findDuplicateCustomerName suggests incremental (N) suffix and ignores recalled customer', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      firstName: 'Marco',
      lastName: 'Bellini',
      phone: '333 1112233',
      email: '',
      createdAt: '2026-11-20T10:00:00.000Z',
      updatedAt: '2026-11-20T10:00:00.000Z',
    },
    {
      id: 'c2',
      firstName: 'Marco (2)',
      lastName: 'Bellini',
      phone: '333 4445566',
      email: '',
      createdAt: '2026-11-21T10:00:00.000Z',
      updatedAt: '2026-11-21T10:00:00.000Z',
    },
  ];

  assert.equal(stripDuplicateNameSuffix('Marco (2)'), 'Marco');
  assert.equal(findDuplicateCustomerName(customers, 'Rossi', 'Marco'), null);

  // First duplicate against single entry -> (2)
  const firstDup = findDuplicateCustomerName([customers[0]], 'bellini ', ' marco');
  assert.ok(firstDup);
  assert.equal(firstDup.occurrenceNumber, 2);
  assert.equal(firstDup.suggestedFirstName, 'marco (2)');

  // Duplicate when Marco and Marco (2) exist -> (3)
  const secondDup = findDuplicateCustomerName(customers, 'Bellini', 'Marco');
  assert.ok(secondDup);
  assert.equal(secondDup.existingCount, 2);
  assert.equal(secondDup.occurrenceNumber, 3);
  assert.equal(secondDup.suggestedFirstName, 'Marco (3)');

  // Already disambiguated name Marco (3) does not trigger duplicate again
  assert.equal(findDuplicateCustomerName(customers, 'Bellini', 'Marco (3)'), null);

  // Recalled existing customer excluded by ID does not trigger duplicate
  assert.equal(findDuplicateCustomerName([customers[0]], 'Bellini', 'Marco', 'c1'), null);
});

test('normalizeEmailAddress lowercases and isValidEmailFormat enforces nome@dominio.it form', () => {
  assert.equal(normalizeEmailAddress('  Mario.Rossi@Dominio.IT '), 'mario.rossi@dominio.it');
  assert.equal(isValidEmailFormat(''), true);
  assert.equal(isValidEmailFormat('nome@dominio.it'), true);
  assert.equal(isValidEmailFormat('MARIO.ROSSI@GMAIL.COM'), true);
  assert.equal(isValidEmailFormat('info-lab@azienda.co.it'), true);

  assert.equal(isValidEmailFormat('nome'), false);
  assert.equal(isValidEmailFormat('nome@'), false);
  assert.equal(isValidEmailFormat('nome@dominio'), false);
  assert.equal(isValidEmailFormat('@dominio.it'), false);
  assert.equal(isValidEmailFormat('nome @dominio.it'), false);
  assert.equal(isValidEmailFormat('nome@dominio..it'), false);
  assert.equal(isValidEmailFormat('nome@dominio.1'), false);
});

test('device brand normalization, IMEI 15-char cap, and unlock pattern helpers work cleanly', () => {
  assert.deepEqual(normalizeDeviceBrands(undefined), DEFAULT_DEVICE_BRANDS);
  assert.deepEqual(normalizeDeviceBrands([' apple ', 'Samsung', 'APPLE', '', '  one plus ']), [
    'APPLE',
    'SAMSUNG',
    'ONE PLUS',
  ]);
  assert.deepEqual(normalizeDeviceBrands([]), []);

  assert.equal(sanitizeImeiOrSerial('12345678901234567890'), '123456789012345');
  assert.equal(sanitizeImeiOrSerial('ABC123'), 'ABC123');

  assert.deepEqual(sanitizeUnlockPattern([1, 2, 5, 2, 0, 10, 8, 9]), [1, 2, 5, 8, 9]);
  assert.equal(formatUnlockPattern([1, 4, 7, 8, 9]), '1 → 4 → 7 → 8 → 9');
  assert.equal(formatUnlockPattern([]), '');
});

test('hidden device brands filter quick-picks while autocomplete still suggests all saved brands', () => {
  const all = ['APPLE', 'SAMSUNG', 'FAIRPHONE', 'NOTHING'];
  const hidden = normalizeHiddenDeviceBrands(['fairphone', 'UNKNOWN', 'FAIRPHONE'], all);
  assert.deepEqual(hidden, ['FAIRPHONE']);

  assert.deepEqual(getVisibleDeviceBrands(all, hidden), ['APPLE', 'SAMSUNG', 'NOTHING']);

  // Autocomplete still suggests hidden saved brands when typing
  assert.deepEqual(filterBrandSuggestions(all, 'fair'), ['FAIRPHONE']);
  assert.deepEqual(filterBrandSuggestions(all, 'ph'), ['FAIRPHONE']);
  assert.deepEqual(filterBrandSuggestions(all, 'sa'), ['SAMSUNG']);
  assert.deepEqual(filterBrandSuggestions(all, ''), all);
});

test('device types, quick faults toggling/autocomplete, dates, and quote/deposit helpers work cleanly', () => {
  assert.deepEqual(normalizeDeviceTypes(undefined), DEFAULT_DEVICE_TYPES);
  assert.deepEqual(normalizeQuickFaults(undefined), DEFAULT_QUICK_FAULTS);

  const types = normalizeDeviceTypes(['smartphone', 'console', 'drone']);
  const hiddenTypes = normalizeHiddenDeviceTypes(['drone', 'MISSING'], types);
  assert.deepEqual(hiddenTypes, ['DRONE']);
  assert.deepEqual(getVisiblePresets(types, hiddenTypes), ['SMARTPHONE', 'CONSOLE']);
  assert.deepEqual(filterPresetSuggestions(types, 'dro'), ['DRONE']);

  const faults = normalizeQuickFaults(['display rotto', 'batteria esausta', 'danno da liquidi']);
  const hiddenFaults = normalizeHiddenQuickFaults(['danno da liquidi'], faults);
  assert.deepEqual(getVisiblePresets(faults, hiddenFaults), ['DISPLAY ROTTO', 'BATTERIA ESAUSTA']);

  // Toggle quick faults cleanly into manual fault text
  let issue = toggleQuickFaultInIssue('', 'DISPLAY ROTTO');
  assert.equal(issue, 'DISPLAY ROTTO');
  assert.equal(hasQuickFaultSelected(issue, 'DISPLAY ROTTO'), true);
  issue = toggleQuickFaultInIssue(issue, 'BATTERIA ESAUSTA');
  assert.equal(issue, 'DISPLAY ROTTO, BATTERIA ESAUSTA');
  issue = toggleQuickFaultInIssue(issue, 'DISPLAY ROTTO');
  assert.equal(issue, 'BATTERIA ESAUSTA');

  // Comma-segment autocomplete applies hidden fault cleanly
  assert.equal(getLastIssueSegment('BATTERIA ESAUSTA, dan'), 'dan');
  assert.equal(
    applyFaultSuggestionToIssue('BATTERIA ESAUSTA, dan', 'DANNO DA LIQUIDI'),
    'BATTERIA ESAUSTA, DANNO DA LIQUIDI'
  );
  assert.equal(applyFaultSuggestionToIssue('dan', 'DANNO DA LIQUIDI'), 'DANNO DA LIQUIDI');

  // Dates and euro sanitizers
  assert.equal(getItalianDateInputValue('2026-11-24T10:00:00.000Z'), '2026-11-24');
  assert.equal(sanitizeIsoDateInput('2026-12-01'), '2026-12-01');
  assert.equal(sanitizeIsoDateInput('invalid'), '');
  assert.equal(sanitizeEuroAmount('89,50'), 89.5);
  assert.equal(sanitizeEuroAmount('-5'), undefined);
  assert.equal(sanitizeEuroAmount(''), undefined);

  // Effective repair total uses quoteAmount when costItems is empty
  const ticketWithQuote = makeRepair({ costItems: [], quoteAmount: 149.9 });
  assert.equal(getEffectiveRepairTotal(ticketWithQuote), 149.9);
  const ticketWithItems = makeRepair({
    costItems: [{ id: '1', description: 'Display', type: 'ricambio', quantity: 1, unitPrice: 200 }],
    quoteAmount: 149.9,
  });
  assert.equal(getEffectiveRepairTotal(ticketWithItems), 200);
});

test('auto-backup folder sanitization, normalization, cadence intervals, and due checks work cleanly', () => {
  // Sanitization strips traversal, leading slashes, and unsafe chars
  assert.equal(sanitizeBackupFolderPath(''), 'backups');
  assert.equal(sanitizeBackupFolderPath('   '), 'backups');
  assert.equal(sanitizeBackupFolderPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(sanitizeBackupFolderPath('/Archivio\\2026//Salvataggi*'), 'Archivio/2026/Salvataggi');
  assert.equal(sanitizeBackupFolderPath('salvataggi-negozio'), 'salvataggi-negozio');

  // Defaults and normalization
  const defaults = normalizeAutoBackupSettings(undefined);
  assert.equal(defaults.enabled, DEFAULT_AUTO_BACKUP_SETTINGS.enabled);
  assert.equal(defaults.scope, DEFAULT_AUTO_BACKUP_SETTINGS.scope);
  assert.equal(defaults.frequency, DEFAULT_AUTO_BACKUP_SETTINGS.frequency);
  assert.equal(defaults.destinationFolder, DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder);

  const normalized = normalizeAutoBackupSettings({
    enabled: true,
    scope: 'full_app',
    frequency: 'weekly',
    destinationFolder: '../backup-completo/2026',
    lastBackupAt: '2026-11-20T10:00:00.000Z',
  });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.scope, 'full_app');
  assert.equal(normalized.frequency, 'weekly');
  assert.equal(normalized.destinationFolder, 'backup-completo/2026');

  // Intervals
  assert.equal(getAutoBackupIntervalMs('hourly'), 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('daily'), 24 * 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('weekly'), 7 * 24 * 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('monthly'), 30 * 24 * 60 * 60 * 1000);

  // Due calculation
  const now = Date.parse('2026-11-25T12:00:00.000Z');
  assert.equal(isAutoBackupDue({ ...defaults, enabled: false }, now), false);
  assert.equal(isAutoBackupDue({ ...defaults, enabled: true, lastBackupAt: undefined }, now), true);
  assert.equal(
    isAutoBackupDue(
      { ...defaults, enabled: true, frequency: 'hourly', lastBackupAt: '2026-11-25T11:30:00.000Z' },
      now
    ),
    false
  );
  assert.equal(
    isAutoBackupDue(
      { ...defaults, enabled: true, frequency: 'hourly', lastBackupAt: '2026-11-25T10:59:00.000Z' },
      now
    ),
    true
  );
  assert.equal(
    isAutoBackupDue(
      { ...defaults, enabled: true, frequency: 'daily', lastBackupAt: '2026-11-24T11:59:00.000Z' },
      now
    ),
    true
  );
  assert.equal(
    getNextAutoBackupIso({
      ...defaults,
      enabled: true,
      frequency: 'hourly',
      lastBackupAt: '2026-11-25T11:00:00.000Z',
    }),
    '2026-11-25T12:00:00.000Z'
  );
  assert.equal(getNextAutoBackupIso({ ...defaults, enabled: false }), null);
});

test('Code 128B barcode encoder produces valid ISO/IEC 15417 patterns and checksums', () => {
  assert.equal(CODE128_PATTERNS.length, 107);
  const uniquePatterns = new Set(CODE128_PATTERNS);
  assert.equal(uniquePatterns.size, 107);

  for (let i = 0; i < 106; i += 1) {
    const p = CODE128_PATTERNS[i];
    assert.equal(p.length, 6, `Pattern ${i} must have 6 elements`);
    const sum = p.split('').reduce((acc, ch) => acc + Number(ch), 0);
    assert.equal(sum, 11, `Pattern ${i} must sum to 11 modules`);
  }
  const stopSum = CODE128_PATTERNS[106].split('').reduce((acc, ch) => acc + Number(ch), 0);
  assert.equal(stopSum, 13, 'Stop pattern must sum to 13 modules');

  const encoded = encodeCode128B('1-2026');
  assert.equal(encoded.encodedText, '1-2026');
  assert.equal(getTicketBarcodeValue(' 1-2026 '), '1-2026');
  // 10 quiet + 11 start + 6*11 chars + 11 checksum + 13 stop + 10 quiet = 121 modules
  assert.equal(encoded.totalModules, 121);
  // Checksum: (104 + 17*1 + 13*2 + 18*3 + 16*4 + 18*5 + 22*6) % 103 = 487 % 103 = 75
  assert.equal(encoded.checksum, 75);
  assert.ok(encoded.bars.length > 0);
  assert.equal(encoded.bars[0].x, 10);
});

test('filterAndSortRepairs matches scanned ticket barcodes accurately including IT keyboard variants', () => {
  const r1 = makeRepair({ id: '1', ticketNumber: '1-2026' });
  const r11 = makeRepair({ id: '11', ticketNumber: '11-2026' });
  const r21 = makeRepair({ id: '21', ticketNumber: '21-2026' });
  const rLegacy = makeRepair({ id: 'legacy', ticketNumber: 'RIP-2026-0004' });

  assert.equal(normalizeTicketBarcodeQuery("*1'2026*"), '1-2026');
  assert.equal(canonicalAnnualTicketKey("0001'2026"), '1-2026');

  // Scanning "1-2026" returns ONLY 1-2026 (not 11-2026 or 21-2026)
  const exactScan = filterAndSortRepairs([r1, r11, r21, rLegacy], {
    query: '1-2026',
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(exactScan.map((r) => r.id), ['1']);

  // US-HID barcode scanner on Italian keyboard layout types apostrophe instead of hyphen
  const itKeyboardScan = filterAndSortRepairs([r1, r11, r21, rLegacy], {
    query: "1'2026",
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(itKeyboardScan.map((r) => r.id), ['1']);

  // Code 39 wrapped or padded scan also matches cleanly
  const wrappedScan = filterAndSortRepairs([r1, r11, r21, rLegacy], {
    query: '*0001-2026*',
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(wrappedScan.map((r) => r.id), ['1']);

  // Legacy ticket scanned with IT keyboard apostrophe
  const legacyScan = filterAndSortRepairs([r1, r11, r21, rLegacy], {
    query: "RIP'2026'0004",
    statusFilter: 'all',
    sortOrder: 'newest',
  });
  assert.deepEqual(legacyScan.map((r) => r.id), ['legacy']);
});

test('getDeliveryUrgencyInfo and isRepairDeliveryOverdue classify approaching and overdue delivery dates accurately', () => {
  const today = '2026-11-25';

  // Future (> 2 days): ok
  assert.equal(getDeliveryUrgencyInfo('2026-11-29', 'in_lavorazione', today).level, 'ok');
  assert.equal(
    isRepairDeliveryOverdue({ estimatedDeliveryDate: '2026-11-29', statusId: 'in_lavorazione' }, today),
    false
  );

  // Soon (1-2 days): soon
  assert.equal(getDeliveryUrgencyInfo('2026-11-27', 'in_lavorazione', today).level, 'soon');
  assert.equal(getDeliveryUrgencyInfo('2026-11-26', 'attesa', today).level, 'soon');

  // Today (0 days): today (not yet strictly overdue)
  assert.equal(getDeliveryUrgencyInfo('2026-11-25', 'in_lavorazione', today).level, 'today');
  assert.equal(
    isRepairDeliveryOverdue({ estimatedDeliveryDate: '2026-11-25', statusId: 'in_lavorazione' }, today),
    false
  );

  // Overdue (today > estimatedDeliveryDate): overdue + triggers auto-Sollecita
  const overdue = getDeliveryUrgencyInfo('2026-11-24', 'in_lavorazione', today);
  assert.equal(overdue.level, 'overdue');
  assert.equal(overdue.daysRemaining, -1);
  assert.equal(
    isRepairDeliveryOverdue({ estimatedDeliveryDate: '2026-11-24', statusId: 'in_lavorazione' }, today),
    true
  );

  // Delivered ticket ('consegnato'): never overdue or pulsing
  assert.equal(getDeliveryUrgencyInfo('2026-11-20', 'consegnato', today).level, 'none');
  assert.equal(
    isRepairDeliveryOverdue({ estimatedDeliveryDate: '2026-11-20', statusId: 'consegnato' }, today),
    false
  );

  // Missing date: none
  assert.equal(getDeliveryUrgencyInfo(undefined, 'attesa', today).level, 'none');
});

test('getRepairListAmounts calculates preventivo, acconto, and da pagare cleanly', () => {
  // Quote + deposit without cost items
  const quoteOnly = makeRepair({ costItems: [], quoteAmount: 150, depositAmount: 40 });
  assert.deepEqual(getRepairListAmounts(quoteOnly), {
    quoteAmount: 150,
    depositAmount: 40,
    amountDue: 110,
  });

  // Cost items + deposit + explicit quote
  const withItems = makeRepair({
    costItems: [
      { id: '1', description: 'Display', type: 'ricambio', quantity: 1, unitPrice: 180 },
      { id: '2', description: 'Manodopera', type: 'manodopera', quantity: 1, unitPrice: 40 },
    ],
    quoteAmount: 200,
    depositAmount: 50,
  });
  assert.deepEqual(getRepairListAmounts(withItems), {
    quoteAmount: 200,
    depositAmount: 50,
    amountDue: 170,
  });

  // Cost items without explicit quote -> falls back to items total
  const itemsNoQuote = makeRepair({
    costItems: [{ id: '1', description: 'Batteria', type: 'ricambio', quantity: 1, unitPrice: 80 }],
    quoteAmount: undefined,
    depositAmount: 20,
  });
  assert.deepEqual(getRepairListAmounts(itemsNoQuote), {
    quoteAmount: 80,
    depositAmount: 20,
    amountDue: 60,
  });
});

test('getEffectiveOperationLog keeps exclusively status changes and WhatsApp communications', () => {
  const sampleStatuses: StatusConfig[] = [
    { id: 'in_attesa', label: 'In Attesa', color: '#F59E0B', icon: 'clock', order: 0, visible: true },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'wrench', order: 1, visible: true },
  ];
  const sampleTicket = makeRepair({
    id: 'rep_log_only',
    ticketNumber: '12-2026',
    statusId: 'in_lavorazione',
    statusHistory: [
      {
        id: 'h1',
        fromStatusId: null,
        toStatusId: 'in_attesa',
        changedAt: '2026-11-20T09:00:00.000Z',
        operatorName: 'Admin',
      },
      {
        id: 'h2',
        fromStatusId: 'in_attesa',
        toStatusId: 'in_lavorazione',
        changedAt: '2026-11-20T10:00:00.000Z',
        operatorName: 'Admin',
      },
    ],
    operationLog: [
      {
        id: 'op1',
        type: 'creazione',
        title: 'Scheda aperta',
        timestamp: '2026-11-20T09:00:00.000Z',
        operatorName: 'Admin',
      },
      {
        id: 'op2',
        type: 'cliente',
        title: 'Dati cliente aggiornati',
        timestamp: '2026-11-20T09:10:00.000Z',
        operatorName: 'Admin',
      },
      {
        id: 'op3',
        type: 'stampa',
        title: 'Ricevuta accettazione aperta',
        timestamp: '2026-11-20T09:15:00.000Z',
        operatorName: 'Admin',
      },
      {
        id: 'op4',
        type: 'stato',
        title: 'Stato aggiornato: In Lavorazione',
        timestamp: '2026-11-20T10:00:00.000Z',
        operatorName: 'Admin',
      },
      {
        id: 'op5',
        type: 'whatsapp',
        title: 'Comunicazione WhatsApp: Pronto al ritiro',
        timestamp: '2026-11-20T11:00:00.000Z',
        operatorName: 'Admin',
      },
    ],
  });

  const filtered = getEffectiveOperationLog(sampleTicket, sampleStatuses);
  assert.equal(filtered.length, 2);
  assert.deepEqual(
    filtered.map((e) => e.type),
    ['whatsapp', 'stato']
  );

  const legacyTicket = { ...sampleTicket, operationLog: [] };
  const legacyLog = getEffectiveOperationLog(legacyTicket, sampleStatuses);
  assert.equal(legacyLog.length, 1);
  assert.equal(legacyLog[0].type, 'stato');
});

test('isAccessoryOrder, getOrderTotalAmount, getOrderBalanceDue, and accessory WhatsApp message work cleanly', () => {
  assert.equal(isAccessoryOrder({ itemType: 'accessorio', category: 'Altro' }), true);
  assert.equal(isAccessoryOrder({ itemType: 'ricambio', category: 'Accessorio al banco' }), false);
  assert.equal(isAccessoryOrder({ category: 'Accessorio al banco' }), true);
  assert.equal(isAccessoryOrder({ category: 'Custodia / Cover' }), true);
  assert.equal(isAccessoryOrder({ category: 'Schermo' }), false);

  assert.equal(getOrderTotalAmount({ price: 19.9, quantity: 2 }), 39.8);
  assert.equal(getOrderBalanceDue({ price: 19.9, quantity: 2, depositAmount: 10 }), 29.8);
  assert.equal(getOrderBalanceDue({ price: 15, quantity: 1, depositAmount: 50 }), 0);

  const msg = buildAccessoryArrivalWhatsAppMessage(
    {
      category: 'Custodia / Cover',
      brand: 'Apple',
      model: 'iPhone 15 Pro MagSafe',
      quantity: 1,
      price: 25,
      depositAmount: 10,
      customerName: 'Marco Rossi',
    },
    'TechLab Roma'
  );
  assert.match(msg, /Gentile Marco Rossi/);
  assert.match(msg, /Custodia \/ Cover Apple iPhone 15 Pro MagSafe/);
  assert.match(msg, /TechLab Roma/);
  assert.match(msg, /15,00/);
});

test('KO riparazione helpers detect KO status and add/update/remove diagnostic fee cleanly', () => {
  const koStatus = {
    id: KO_REPAIR_STATUS_ID,
    label: 'KO riparazione',
    color: '#DC2626',
    icon: 'XCircle',
    visible: true,
    order: 6,
  };
  const diagnosiStatus = {
    id: 'diagnosi',
    label: 'In Diagnosi',
    color: '#7C3AED',
    icon: 'Stethoscope',
    visible: true,
    order: 1,
  };
  assert.equal(isKoRepairStatus(koStatus), true);
  assert.equal(isKoRepairStatus('ko_riparazione'), true);
  assert.equal(isKoRepairStatus(diagnosiStatus), false);

  const baseRepair = {
    id: 'rep_ko_1',
    ticketNumber: 'RIP-2026-0099',
    customerId: 'c1',
    customerFirstName: 'Mario',
    customerLastName: 'Rossi',
    customerPhone: '3331234567',
    customerEmail: '',
    brand: 'Apple',
    model: 'iPhone 14',
    imeiOrSerial: '',
    unlockCode: '',
    reportedIssue: 'Non si accende',
    internalNotes: '',
    statusId: 'diagnosi',
    statusHistory: [],
    operationLog: [],
    costItems: [
      { id: 'ci_1', description: 'PULIZIA SCHEDA', type: 'manodopera' as const, quantity: 1, unitPrice: 15, discount: 0 },
    ],
    depositAmount: 5,
    vatRate: 22,
    pricesIncludeVat: true,
    repairSectionEnabled: false,
    assignedOperator: 'Tecnico',
    createdAt: '2026-11-27T08:00:00.000Z',
    updatedAt: '2026-11-27T08:00:00.000Z',
  };

  // Add 25,50 € diagnostic fee on top of existing 15 € item (with 5 € deposit => 35,50 € total due)
  const withKoFee = applyKoDiagnosticFeeToRepair(baseRepair, koStatus, true, 25.5, {
    statuses: [diagnosiStatus, koStatus],
    operatorName: 'Luca',
  });
  assert.equal(withKoFee.statusId, KO_REPAIR_STATUS_ID);
  assert.equal(withKoFee.repairSectionEnabled, true);
  assert.equal(getExistingKoDiagnosticFee(withKoFee), 25.5);
  assert.equal(withKoFee.costItems.filter((i) => i.id === KO_DIAGNOSTIC_FEE_ITEM_ID).length, 1);
  assert.equal(calculateRepairBillingSummary(withKoFee.costItems, withKoFee.repairDiscount, withKoFee.depositAmount).totalToPay, 35.5);
  assert.equal(getRepairListAmounts(withKoFee).amountDue, 35.5);
  assert.equal(withKoFee.operationLog?.[0]?.type, 'stato');
  assert.match(withKoFee.operationLog?.[0]?.details || '', /25,50/);

  // Update fee to 30 € without creating duplicate line items
  const updatedFee = applyKoDiagnosticFeeToRepair(withKoFee, koStatus, true, 30, {
    statuses: [diagnosiStatus, koStatus],
    operatorName: 'Luca',
  });
  assert.equal(updatedFee.costItems.filter((i) => i.id === KO_DIAGNOSTIC_FEE_ITEM_ID).length, 1);
  assert.equal(getExistingKoDiagnosticFee(updatedFee), 30);
  assert.equal(getRepairListAmounts(updatedFee).amountDue, 40);

  // Switch to no charge removes diagnostic item cleanly
  const noFee = applyKoDiagnosticFeeToRepair(updatedFee, koStatus, false, 0, {
    statuses: [diagnosiStatus, koStatus],
    operatorName: 'Luca',
  });
  assert.equal(getExistingKoDiagnosticFee(noFee), null);
  assert.equal(getRepairListAmounts(noFee).amountDue, 10);

  // Standard status change helper logs stato entry
  const movedBack = buildStatusChangeRepairUpdate(noFee, diagnosiStatus, [diagnosiStatus, koStatus], 'Luca');
  assert.equal(movedBack.statusId, 'diagnosi');
  assert.equal(movedBack.operationLog?.[0]?.type, 'stato');
});

test('exportCustomersToCsv and parseCustomersCsv round-trip semicolon/comma CSVs and match existing customers cleanly', () => {
  const sampleCustomers = [
    {
      id: 'cust_a',
      firstName: 'Marco',
      lastName: 'Bellini',
      phone: '+39 333 4829104',
      phone2: '06 123456',
      email: 'marco.bellini@email.it',
      notes: 'Cliente VIP; richiede "fattura"',
      createdAt: '2026-11-27T08:00:00.000Z',
      updatedAt: '2026-11-27T08:00:00.000Z',
    },
    {
      id: 'cust_b',
      firstName: 'Sara',
      lastName: 'Moretti',
      phone: '349 7731209',
      email: '',
      notes: '',
      createdAt: '2026-11-27T08:00:00.000Z',
      updatedAt: '2026-11-27T08:00:00.000Z',
    },
  ];

  const csv = exportCustomersToCsv(sampleCustomers);
  assert.ok(csv.startsWith('\uFEFFCognome;Nome;Cellulare;Telefono 2;Email;Note'));

  const roundTrip = parseCustomersCsv(csv);
  assert.equal(roundTrip.delimiter, ';');
  assert.equal(roundTrip.skipped.length, 0);
  assert.equal(roundTrip.rows.length, 2);
  assert.equal(roundTrip.rows[0].lastName, 'Bellini');
  assert.equal(roundTrip.rows[0].firstName, 'Marco');
  assert.equal(roundTrip.rows[0].phone, '+39 333 4829104');
  assert.equal(roundTrip.rows[0].phone2, '06 123456');
  assert.equal(roundTrip.rows[0].notes, 'Cliente VIP; richiede "fattura"');

  // Existing customer match by name + phone digits
  assert.equal(matchExistingCustomerForImport(sampleCustomers, roundTrip.rows[0])?.id, 'cust_a');

  // Comma-separated external CSV with invalid email row skipped cleanly
  const commaCsv = [
    'Cognome,Nome,Cellulare,Email,Note',
    'Verdi,Luca,320 9988776,LUCA.VERDI@TEST.IT,"Note, con virgola"',
    'Errato,Test,333 0000000,email-non-valida,ignora',
  ].join('\n');
  const parsedComma = parseCustomersCsv(commaCsv);
  assert.equal(parsedComma.delimiter, ',');
  assert.equal(parsedComma.rows.length, 1);
  assert.equal(parsedComma.rows[0].firstName, 'Luca');
  assert.equal(parsedComma.rows[0].email, 'luca.verdi@test.it');
  assert.equal(parsedComma.rows[0].notes, 'Note, con virgola');
  assert.equal(parsedComma.skipped.length, 1);
  assert.equal(parsedComma.skipped[0].line, 3);
});

test('resolveImportedCustomerFirstName applies incremental (n) suffix for CSV duplicates with or without surname', () => {
  const working = [
    {
      id: 'c1',
      firstName: 'Antonio',
      lastName: 'Rossi',
      phone: '3331111111',
      email: '',
      notes: '',
      createdAt: '2026-11-27T08:00:00.000Z',
      updatedAt: '2026-11-27T08:00:00.000Z',
    },
  ];

  // Duplicate against existing customer -> Antonio (2)
  const r2 = resolveImportedCustomerFirstName(working, 'Rossi', 'Antonio');
  assert.deepEqual(r2, { firstName: 'Antonio (2)', renamedFromDuplicate: true });
  working.push({ ...working[0], id: 'c2', firstName: r2.firstName });

  // Second duplicate in same CSV -> Antonio (3)
  const r3 = resolveImportedCustomerFirstName(working, 'rossi ', ' antonio');
  assert.deepEqual(r3, { firstName: 'antonio (3)', renamedFromDuplicate: true });
  working.push({ ...working[0], id: 'c3', firstName: r3.firstName });

  // Different surname is NOT a duplicate
  const diffLast = resolveImportedCustomerFirstName(working, 'Bianchi', 'Antonio');
  assert.deepEqual(diffLast, { firstName: 'Antonio', renamedFromDuplicate: false });

  // Surname-less duplicates also get (2), (3)
  const solo1 = resolveImportedCustomerFirstName(working, '', 'Antonio');
  assert.deepEqual(solo1, { firstName: 'Antonio', renamedFromDuplicate: false });
  working.push({ ...working[0], id: 'c4', lastName: '', firstName: solo1.firstName });

  const solo2 = resolveImportedCustomerFirstName(working, '', 'Antonio');
  assert.deepEqual(solo2, { firstName: 'Antonio (2)', renamedFromDuplicate: true });
  working.push({ ...working[0], id: 'c5', lastName: '', firstName: solo2.firstName });

  const solo3 = resolveImportedCustomerFirstName(working, '', 'Antonio');
  assert.deepEqual(solo3, { firstName: 'Antonio (3)', renamedFromDuplicate: true });
});

test('normalizeReceiptConditions and getReceiptConditionsForMode preserve custom order, scope, visibility and empty arrays', () => {
  // Undefined falls back to default Privacy/GDPR/Warranty clauses
  const defaults = normalizeReceiptConditions(undefined);
  assert.equal(defaults.length, DEFAULT_RECEIPT_CONDITIONS.length);
  assert.ok(defaults.some((c) => c.title.toLowerCase().includes('gdpr')));
  assert.ok(defaults.some((c) => c.title.toLowerCase().includes('garanzia')));

  // Explicitly empty array is respected (user removed all clauses)
  assert.deepEqual(normalizeReceiptConditions([]), []);

  // Custom clauses sorted by order and filtered by scope + visibility
  const custom = normalizeReceiptConditions([
    { id: 'b', title: 'Garanzia 6 mesi', text: 'Testo garanzia', scope: 'consegna', visible: true, order: 2 },
    { id: 'a', title: 'Privacy GDPR', text: 'Testo GDPR', scope: 'entrambe', visible: true, order: 0 },
    { id: 'c', title: 'Solo accettazione', text: 'Testo acc.', scope: 'accettazione', visible: true, order: 1 },
    { id: 'd', title: 'Nascosta', text: 'Non stampare', scope: 'entrambe', visible: false, order: 3 },
  ]);
  assert.deepEqual(
    custom.map((c) => c.id),
    ['a', 'c', 'b', 'd']
  );

  const forAcceptance = getReceiptConditionsForMode({ receiptConditions: custom }, 'accettazione');
  assert.deepEqual(
    forAcceptance.map((c) => c.id),
    ['a', 'c']
  );

  const forDelivery = getReceiptConditionsForMode({ receiptConditions: custom }, 'consegna');
  assert.deepEqual(
    forDelivery.map((c) => c.id),
    ['a', 'b']
  );
});

test('isDeliveredRepairStatus and applyCourtesyDeviceReturnToRepair confirm return and log transition cleanly', () => {
  const deliveredStatus = {
    id: 'consegnato',
    label: 'Consegnato',
    color: '#64748B',
    icon: 'CheckCheck',
    visible: true,
    order: 6,
  };
  const readyStatus = {
    id: 'pronto',
    label: 'Pronto',
    color: '#16A34A',
    icon: 'CheckCircle2',
    visible: true,
    order: 5,
  };

  assert.equal(isDeliveredRepairStatus(deliveredStatus), true);
  assert.equal(isDeliveredRepairStatus('consegnato'), true);
  assert.equal(isDeliveredRepairStatus({ id: 'custom', label: 'Consegnato' }), true);
  assert.equal(isDeliveredRepairStatus(readyStatus), false);

  const ticket = makeRepair({
    statusId: 'pronto',
    courtesyDeviceDelivered: true,
    courtesyDeviceDetails: 'SAMSUNG A14',
    courtesyAccessoriesDelivered: true,
    courtesyAccessoriesDetails: 'CAVO USB-C',
  });

  const confirmed = applyCourtesyDeviceReturnToRepair(
    ticket,
    deliveredStatus,
    [readyStatus, deliveredStatus],
    'Marco',
    '2026-11-28T10:00:00.000Z'
  );

  assert.equal(confirmed.statusId, 'consegnato');
  assert.equal(confirmed.courtesyDeviceDelivered, false);
  assert.equal(confirmed.courtesyDeviceDetails, 'SAMSUNG A14');
  assert.equal(confirmed.operationLog?.[0]?.type, 'stato');
  assert.match(
    confirmed.operationLog?.[0]?.details || '',
    /Riconsegna dispositivo di cortesia confermata \(SAMSUNG A14\)/
  );
});

test('normalizeQuoteColumns preserves custom order and visibility, fills missing defaults, and keeps at least one visible', () => {
  const defaults = normalizeQuoteColumns(undefined);
  assert.equal(defaults.length, DEFAULT_QUOTE_COLUMNS.length);
  assert.equal(defaults[0].key, 'category');
  assert.equal(defaults.find((c) => c.key === 'supplier')?.visible, false);

  const custom = normalizeQuoteColumns([
    { key: 'price', visible: true, order: 0 },
    { key: 'brand', visible: false, order: 1 },
    { key: 'supplier', visible: true, order: 2 },
  ]);
  assert.equal(custom[0].key, 'price');
  assert.equal(custom[1].key, 'brand');
  assert.equal(custom[1].visible, false);
  assert.equal(custom[2].key, 'supplier');
  assert.equal(custom[2].visible, true);
  assert.equal(custom.length, DEFAULT_QUOTE_COLUMNS.length);

  const allHidden = normalizeQuoteColumns(
    DEFAULT_QUOTE_COLUMNS.map((c) => ({ ...c, visible: false }))
  );
  assert.equal(allHidden.filter((c) => c.visible).length, 1);
});

test('calculateAutoQuoteCustomerPrice uses 60-120 labor tiers and rounds part+labor to nearest decina - 1', () => {
  assert.deepEqual(
    LABOR_DIFFICULTY_TIERS.map((t) => t.cost),
    [60, 70, 80, 90, 100, 110, 120]
  );

  // User example: ricambio 25 + manodopera 60 = 85 -> arrotonda per eccesso a 89
  const ex1 = calculateAutoQuoteCustomerPrice(25, 60);
  assert.equal(ex1.rawTotal, 85);
  assert.equal(ex1.customerPrice, 89);
  assert.equal(ex1.roundingDelta, 4);

  // Rounding down (per difetto): 22 + 60 = 82 -> 79; 30 + 60 = 90 -> 89
  assert.equal(calculateAutoQuoteCustomerPrice(22, 60).customerPrice, 79);
  assert.equal(calculateAutoQuoteCustomerPrice(22, 60).roundingDelta, -3);
  assert.equal(calculateAutoQuoteCustomerPrice(30, 60).customerPrice, 89);
  assert.equal(calculateAutoQuoteCustomerPrice(30, 60).roundingDelta, -1);

  // Exact ending in 9 stays unchanged: 29 + 60 = 89 -> 89
  assert.equal(calculateAutoQuoteCustomerPrice(29, 60).customerPrice, 89);
  assert.equal(calculateAutoQuoteCustomerPrice(29, 60).roundingDelta, 0);

  // Higher tiers (70, 100, 120) and decimal purchase prices
  assert.equal(calculateAutoQuoteCustomerPrice(35, 70).customerPrice, 109);
  assert.equal(calculateAutoQuoteCustomerPrice(50, 100).customerPrice, 149);
  assert.equal(calculateAutoQuoteCustomerPrice(44.5, 120).customerPrice, 169);

  // Zero totals stay 0
  assert.equal(calculateAutoQuoteCustomerPrice(0, 0).customerPrice, 0);
});

test('findCustomerDuplicateGroups and buildDuplicateSuffixRenames detect duplicates and apply collision-free (N) suffixes', () => {
  const sample = [
    {
      id: 'c1',
      firstName: 'Mario',
      lastName: 'Rossi',
      phone: '333 111 2222',
      email: 'm1@test.it',
      createdAt: '2026-11-01T10:00:00.000Z',
      updatedAt: '2026-11-01T10:00:00.000Z',
    },
    {
      id: 'c2',
      firstName: 'mario ',
      lastName: ' rossi',
      phone: '333 999 8888',
      email: 'm2@test.it',
      createdAt: '2026-11-02T10:00:00.000Z',
      updatedAt: '2026-11-02T10:00:00.000Z',
    },
    {
      id: 'c3',
      firstName: 'Mario (2)',
      lastName: 'Rossi',
      phone: '333 777 6666',
      email: '',
      createdAt: '2026-11-03T10:00:00.000Z',
      updatedAt: '2026-11-03T10:00:00.000Z',
    },
    {
      id: 'c4',
      firstName: 'Mario',
      lastName: 'Rossi',
      phone: '333 555 4444',
      email: '',
      createdAt: '2026-11-04T10:00:00.000Z',
      updatedAt: '2026-11-04T10:00:00.000Z',
    },
    {
      id: 'c5',
      firstName: 'Luigi',
      lastName: 'Verdi',
      phone: '333-111-2222',
      email: '',
      createdAt: '2026-11-05T10:00:00.000Z',
      updatedAt: '2026-11-05T10:00:00.000Z',
    },
  ];

  const groups = findCustomerDuplicateGroups(sample);
  assert.equal(groups.length, 2);
  // First group: exact name duplicates (c1, c2, c4)
  assert.equal(groups[0].reason, 'name');
  assert.deepEqual(
    groups[0].customers.map((c) => c.id),
    ['c1', 'c2', 'c4']
  );
  // Second group: same phone across different names (c1 + c5)
  assert.equal(groups[1].reason, 'phone');
  assert.deepEqual(
    groups[1].customers.map((c) => c.id),
    ['c1', 'c5']
  );

  // Single suffix skips already-taken (2) -> suggests (3)
  assert.deepEqual(getNextDuplicateSuffixName(sample[1], sample), {
    nextFirstName: 'mario (3)',
    occurrenceNumber: 3,
  });

  // Batch plan keeps c1 untouched, renames c2 -> mario (3) and c4 -> Mario (4)
  const plan = buildDuplicateSuffixRenames([groups[0]], sample);
  assert.equal(plan.length, 2);
  assert.equal(plan[0].customer.id, 'c2');
  assert.equal(plan[0].nextFirstName, 'mario (3)');
  assert.equal(plan[1].customer.id, 'c4');
  assert.equal(plan[1].nextFirstName, 'Mario (4)');
});

test('normalizeCustomerFields, createCustomCustomerFieldId, and sanitizeCustomerCustomFields manage custom customer fields cleanly', () => {
  const defaults = normalizeCustomerFields(undefined);
  assert.equal(defaults.length, DEFAULT_CUSTOMER_FIELDS.length);
  assert.equal(defaults[0].id, 'lastName');
  assert.equal(defaults[1].id, 'firstName');

  const id1 = createCustomCustomerFieldId('Codice Fiscale', defaults.map((f) => f.id));
  assert.equal(id1, 'cf_codice_fiscale');
  const id2 = createCustomCustomerFieldId('Codice Fiscale', [...defaults.map((f) => f.id), id1]);
  assert.equal(id2, 'cf_codice_fiscale_2');

  // Supports editing label, hiding, deleting optional fields, adding custom fields, while always keeping firstName visible
  const custom = normalizeCustomerFields([
    { id: 'cf_codice_fiscale', label: 'Codice Fiscale', type: 'text', required: true, visible: true, order: 0 },
    { id: 'phone', label: 'Cellulare Principale', type: 'tel', required: false, visible: false, order: 1 },
    { id: 'firstName', label: 'Nome Cliente', type: 'text', required: false, visible: false, order: 2 },
  ]);
  assert.deepEqual(
    custom.map((f) => f.id),
    ['cf_codice_fiscale', 'phone', 'firstName']
  );
  assert.equal(custom[1].label, 'Cellulare Principale');
  assert.equal(custom[1].visible, false);
  // firstName stays visible & required
  assert.equal(custom[2].label, 'Nome Cliente');
  assert.equal(custom[2].visible, true);
  assert.equal(custom[2].required, true);

  // sanitizeCustomerCustomFields strips prototype pollution keys, built-in keys, and empty values
  const sanitized = sanitizeCustomerCustomFields({
    cf_codice_fiscale: ' RSSMRA80A01H501U ',
    cf_empty: '   ',
    firstName: 'ignored',
    __proto__: 'bad',
    constructor: 'bad',
  });
  assert.deepEqual(sanitized, { cf_codice_fiscale: 'RSSMRA80A01H501U' });
});

test('buildDuplicatedRepairPayload copies all riquadri with fresh loading date and buildCustomerPrefillFromRepair keeps only customer data', () => {
  const source = makeRepair({
    id: 'rep_orig',
    ticketNumber: '12-2026',
    entryDate: '2026-01-10',
    createdAt: '2026-01-10T08:00:00.000Z',
    customerId: 'cust_1',
    customerFirstName: 'Mario',
    customerLastName: 'Rossi',
    customerPhone: '3331234567',
    customerPhone2: '3470001111',
    customerEmail: 'mario@example.it',
    customerNotes: 'Cliente abituale',
    deviceType: 'SMARTPHONE',
    brand: 'APPLE',
    model: 'IPHONE 15',
    imeiOrSerial: '123456789012345',
    unlockCode: '1234',
    unlockCodePrivacy: true,
    unlockPattern: [1, 2, 5, 8],
    deliveredAccessories: 'Cover + SIM',
    aestheticNotes: 'Graffio cornice',
    reportedIssue: 'DISPLAY ROTTO',
    internalNotes: 'Nota interna riservata',
    repairSectionEnabled: true,
    repairNotes: 'Sostituito display OLED',
    deliveryNotesEnabled: true,
    deliveryNotes: 'Consegnare scatola originale',
    quoteAmount: 199,
    quoteConfirmed: true,
    depositAmount: 50,
    repairDiscount: 10,
    warranty90Days: true,
    courtesyDeviceDelivered: true,
    courtesyDeviceDetails: 'Muletto A1',
    attachmentNotes: 'Fattura inclusa',
    costItems: [{ id: 'ci_orig', description: 'Display', type: 'ricambio', quantity: 1, unitPrice: 199 }],
    aestheticPhotos: [{ id: 'ph_orig', name: 'fronte.jpg', dataUrl: 'data:image/jpeg;base64,AAAA', addedAt: '2026-01-10T08:00:00.000Z' }],
    attachments: [{ id: 'att_orig', name: 'doc.pdf', mimeType: 'application/pdf', dataUrl: 'data:application/pdf;base64,BBBB', addedAt: '2026-01-10T08:00:00.000Z' }],
  });

  const loadingDate = new Date('2026-12-02T10:30:00.000Z');
  const dup = buildDuplicatedRepairPayload(source, loadingDate);

  assert.equal(dup.id, undefined);
  assert.equal(dup.ticketNumber, undefined);
  assert.equal(dup.createdAt, undefined);
  assert.equal(dup.entryDate, '2026-12-02');
  assert.equal(dup.customerFirstName, 'Mario');
  assert.equal(dup.customerPhone2, '3470001111');
  assert.equal(dup.customerNotes, 'Cliente abituale');
  assert.equal(dup.brand, 'APPLE');
  assert.equal(dup.model, 'IPHONE 15');
  assert.equal(dup.unlockCodePrivacy, true);
  assert.deepEqual(dup.unlockPattern, [1, 2, 5, 8]);
  assert.equal(dup.internalNotes, 'Nota interna riservata');
  assert.equal(dup.repairNotes, 'Sostituito display OLED');
  assert.equal(dup.deliveryNotesEnabled, true);
  assert.equal(dup.deliveryNotes, 'Consegnare scatola originale');
  assert.equal(dup.attachmentNotes, 'Fattura inclusa');
  assert.equal(dup.costItems?.length, 1);
  assert.notEqual(dup.costItems?.[0].id, 'ci_orig');
  assert.equal(dup.aestheticPhotos?.length, 1);
  assert.notEqual(dup.aestheticPhotos?.[0].id, 'ph_orig');
  assert.equal(dup.attachments?.length, 1);
  assert.notEqual(dup.attachments?.[0].id, 'att_orig');

  const prefill = buildCustomerPrefillFromRepair(source);
  assert.deepEqual(prefill, {
    id: 'cust_1',
    firstName: 'Mario',
    lastName: 'Rossi',
    phone: '3331234567',
    phone2: '3470001111',
    email: 'mario@example.it',
    notes: 'Cliente abituale',
  });
});

test('isValidPngSignatureDataUrl and resolveTechnicianSignatureForReceipt select technician signatures safely', () => {
  const validPngA = `data:image/png;base64,${'A'.repeat(120)}`;
  const validPngB = `data:image/png;base64,${'B'.repeat(120)}`;

  assert.equal(isValidPngSignatureDataUrl(validPngA), true);
  assert.equal(isValidPngSignatureDataUrl(''), false);
  assert.equal(isValidPngSignatureDataUrl('data:image/svg+xml;base64,AAAA'), false);
  assert.equal(isValidPngSignatureDataUrl('javascript:alert(1)'), false);
  assert.equal(isValidPngSignatureDataUrl('data:image/png;base64,short'), false);

  const operators = [
    {
      id: 'op_admin',
      username: 'admin',
      displayName: 'Admin Principale',
      role: 'admin' as const,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'op_tech_1',
      username: 'luca',
      displayName: 'Luca Verdi',
      role: 'tecnico' as const,
      active: true,
      createdAt: '2026-01-02T00:00:00.000Z',
      signatureDataUrl: validPngA,
      signatureSignedAt: '2026-12-01T09:00:00.000Z',
    },
    {
      id: 'op_tech_2',
      username: 'paolo',
      displayName: 'Paolo Bianchi',
      role: 'tecnico' as const,
      active: true,
      createdAt: '2026-01-03T00:00:00.000Z',
      signatureDataUrl: validPngB,
      signatureSignedAt: '2026-12-02T09:00:00.000Z',
    },
  ];

  // Exact match by assignedOperator displayName
  const assignedRepair = makeRepair({ assignedOperator: 'Paolo Bianchi' });
  assert.deepEqual(resolveTechnicianSignatureForReceipt(assignedRepair, operators, operators[0]), {
    signatureDataUrl: validPngB,
    technicianName: 'Paolo Bianchi',
  });

  // Fallback to logged-in technician when repair has no assignedOperator
  const unassignedRepair = makeRepair({ assignedOperator: '' });
  assert.deepEqual(resolveTechnicianSignatureForReceipt(unassignedRepair, operators, operators[2]), {
    signatureDataUrl: validPngB,
    technicianName: 'Paolo Bianchi',
  });

  // Fallback to most recently signed active technician when logged-in user is admin and repair has no assignedOperator
  assert.deepEqual(resolveTechnicianSignatureForReceipt(unassignedRepair, operators, operators[0]), {
    signatureDataUrl: validPngB,
    technicianName: 'Paolo Bianchi',
  });

  // Fallback to deposited signature in settings when no technician operator has a signature
  assert.deepEqual(
    resolveTechnicianSignatureForReceipt(unassignedRepair, [operators[0]], operators[0], {
      shopName: 'Test',
      shopAddress: '',
      shopPhone: '',
      shopEmail: '',
      shopVatNumber: '',
      defaultVatRate: 22,
      nasFolderLabel: 'default',
      technicianSignature: validPngA,
      technicianSignatureName: 'Tecnico Laboratorio',
      statuses: [],
      columns: [],
    }),
    {
      signatureDataUrl: validPngA,
      technicianName: 'Tecnico Laboratorio',
    }
  );

  // Returns null when neither operators nor settings have a valid signature
  assert.equal(
    resolveTechnicianSignatureForReceipt(unassignedRepair, [operators[0]], operators[0]),
    null
  );
});

test('toSentenceCaseText capitalizes first letter and after periods while preserving user uppercase', () => {
  assert.equal(toSentenceCaseText('mario rossi'), 'Mario rossi');
  assert.equal(toSentenceCaseText('mario Rossi'), 'Mario Rossi');
  assert.equal(toSentenceCaseText('MARIO ROSSI'), 'MARIO ROSSI');
  assert.equal(
    toSentenceCaseText('display OLED rotto. batteria KO. vetro crepato'),
    'Display OLED rotto. Batteria KO. Vetro crepato'
  );
  assert.equal(
    toSentenceCaseText('  è rotto.   è da sostituire.\nnuova riga'),
    '  È rotto.   È da sostituire.\nNuova riga'
  );
  assert.equal(
    toSentenceCaseText('prima riga\nSECONDA RIGA'),
    'Prima riga\nSECONDA RIGA'
  );
  assert.equal(
    toSentenceCaseText('costo 12.50 EUR. confermato con PIN'),
    'Costo 12.50 EUR. Confermato con PIN'
  );
  assert.equal(toSentenceCaseText(''), '');
});

test('calculateA4AutoFitScale keeps 100% when content fits and scales cleanly onto 1 A4 sheet when taller', () => {
  assert.equal(A4_PRINTABLE_WIDTH_MM, 194);
  assert.equal(A4_PRINTABLE_HEIGHT_MM, 281);

  const fits = calculateA4AutoFitScale(920, 1062);
  assert.equal(fits.scale, 1);
  assert.equal(fits.fitsWithoutScaling, true);
  assert.equal(fits.scaledHeightPx, 920);

  const taller = calculateA4AutoFitScale(1250, 1062);
  assert.equal(taller.fitsWithoutScaling, false);
  assert.ok(taller.scale < 1 && taller.scale > 0.8);
  assert.ok(taller.scaledHeightPx <= 1062 - 8);

  const extreme = calculateA4AutoFitScale(3000, 1062);
  assert.equal(extreme.scale, 0.55);
  assert.equal(extreme.fitsWithoutScaling, false);
});

test('isCompletedAppointmentExpired and partitionExpiredCompletedAppointments purge completed appointments after 48 hours', () => {
  const nowMs = Date.parse('2026-12-03T12:00:00.000Z');
  const fortyNineHoursAgo = new Date(nowMs - (COMPLETED_APPOINTMENT_RETENTION_MS + 3_600_000)).toISOString();
  const exactly48HoursAgo = new Date(nowMs - COMPLETED_APPOINTMENT_RETENTION_MS).toISOString();
  const fortySevenHoursAgo = new Date(nowMs - (COMPLETED_APPOINTMENT_RETENTION_MS - 3_600_000)).toISOString();

  const makeApt = (overrides: Partial<Appointment>): Appointment => ({
    id: 'apt_1',
    customerName: 'Mario Rossi',
    phone: '3331234567',
    deviceModel: 'iPhone 15',
    reason: 'Cambio batteria',
    date: '2026-12-01',
    timeSlot: '10:00 - 10:30',
    status: 'confermato',
    createdAt: fortyNineHoursAgo,
    updatedAt: fortyNineHoursAgo,
    ...overrides,
  });

  const confirmedOld = makeApt({ id: 'apt_conf', status: 'confermato' });
  const completedRecent = makeApt({
    id: 'apt_comp_recent',
    status: 'completato',
    completedAt: fortySevenHoursAgo,
  });
  const completedExact48h = makeApt({
    id: 'apt_comp_exact',
    status: 'completato',
    completedAt: exactly48HoursAgo,
  });
  const completedLegacyOld = makeApt({
    id: 'apt_comp_legacy',
    status: 'completato',
    completedAt: undefined,
    updatedAt: fortyNineHoursAgo,
  });

  assert.equal(isCompletedAppointmentExpired(confirmedOld, nowMs), false);
  assert.equal(isCompletedAppointmentExpired(completedRecent, nowMs), false);
  assert.equal(isCompletedAppointmentExpired(completedExact48h, nowMs), true);
  assert.equal(isCompletedAppointmentExpired(completedLegacyOld, nowMs), true);

  const { active, expiredIds } = partitionExpiredCompletedAppointments(
    [confirmedOld, completedRecent, completedExact48h, completedLegacyOld],
    nowMs
  );
  assert.deepEqual(
    active.map((a) => a.id),
    ['apt_conf', 'apt_comp_recent']
  );
  assert.deepEqual(expiredIds, ['apt_comp_exact', 'apt_comp_legacy']);
});

test('buildAppointmentReminderWhatsAppMessage builds a clear Italian editable reminder message', () => {
  const msg = buildAppointmentReminderWhatsAppMessage(
    {
      customerName: 'Elena Rinaldi',
      date: '2026-12-10',
      timeSlot: '10:00 - 10:30',
      deviceModel: 'iPhone 15',
      reason: 'Cambio batteria',
    },
    'RiparaDesk Lab'
  );
  assert.ok(msg.includes('Gentile Elena Rinaldi'));
  assert.ok(msg.includes('RiparaDesk Lab'));
  assert.ok(msg.includes('10/12/2026'));
  assert.ok(msg.includes('10:00 - 10:30'));
  assert.ok(msg.includes('iPhone 15'));
  assert.ok(msg.includes('Cambio batteria'));
});

test('rubrica sync and buildRepairPrefillFromAppointment match directory contacts and parse device/issue cleanly', () => {
  assert.deepEqual(splitCustomerFullName('Elena Rinaldi'), {
    firstName: 'Elena',
    lastName: 'Rinaldi',
  });
  assert.deepEqual(splitCustomerFullName('Mario De Rossi'), {
    firstName: 'Mario',
    lastName: 'De Rossi',
  });
  assert.deepEqual(splitCustomerFullName('Luca'), { firstName: 'Luca', lastName: '' });

  const customers: Customer[] = [
    {
      id: 'cust_elena',
      firstName: 'Elena',
      lastName: 'Rinaldi',
      phone: '338 9940123',
      phone2: '',
      email: 'elena@example.it',
      notes: 'Cliente abituale',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
  ];

  assert.equal(formatCustomerDirectoryDisplayName(customers[0]), 'Elena Rinaldi');
  assert.equal(
    findCustomerForAppointment(customers, { customerName: 'rinaldi elena' })?.id,
    'cust_elena'
  );
  assert.equal(
    findCustomerForAppointment(customers, { customerId: 'cust_elena', customerName: 'Altro' })?.id,
    'cust_elena'
  );

  assert.deepEqual(parseDeviceBrandAndModel('iPhone 15 Pro'), {
    brand: 'APPLE',
    model: 'iPhone 15 Pro',
  });
  assert.deepEqual(parseDeviceBrandAndModel('Samsung Galaxy S24 Ultra'), {
    brand: 'SAMSUNG',
    model: 'Galaxy S24 Ultra',
  });
  assert.deepEqual(parseDeviceBrandAndModel('Modello Sconosciuto X'), {
    brand: '',
    model: 'Modello Sconosciuto X',
  });

  const prefill = buildRepairPrefillFromAppointment(
    {
      customerId: 'cust_elena',
      customerName: 'Elena Rinaldi',
      phone: '338 9940123',
      deviceModel: 'iPhone 15 Pro',
      reason: 'Cambio batteria express',
    },
    customers
  );
  assert.equal(prefill.prefillCustomer.id, 'cust_elena');
  assert.equal(prefill.prefillCustomer.email, 'elena@example.it');
  assert.equal(prefill.prefillDevice.brand, 'APPLE');
  assert.equal(prefill.prefillDevice.model, 'iPhone 15 Pro');
  assert.equal(prefill.prefillDevice.reportedIssue, 'Cambio batteria express');

  const newCustomerPrefill = buildRepairPrefillFromAppointment(
    {
      customerName: 'Marco Bianchi',
      phone: '3401112233',
      deviceModel: 'Xiaomi Redmi Note 13',
      reason: 'Vetro rotto',
    },
    customers
  );
  assert.equal(newCustomerPrefill.prefillCustomer.id, undefined);
  assert.equal(newCustomerPrefill.prefillCustomer.firstName, 'Marco');
  assert.equal(newCustomerPrefill.prefillCustomer.lastName, 'Bianchi');
  assert.equal(newCustomerPrefill.prefillDevice.brand, 'XIAOMI');
  assert.equal(newCustomerPrefill.prefillDevice.model, 'Redmi Note 13');
});

test('isDeliveredOrderExpired and partitionExpiredDeliveredOrders auto-purge consegnato orders after 24 hours', () => {
  const nowMs = Date.parse('2026-12-04T12:00:00.000Z');
  const twentyFiveHoursAgo = new Date(nowMs - (DELIVERED_ORDER_RETENTION_MS + 3_600_000)).toISOString();
  const exactly24HoursAgo = new Date(nowMs - DELIVERED_ORDER_RETENTION_MS).toISOString();
  const twentyThreeHoursAgo = new Date(nowMs - (DELIVERED_ORDER_RETENTION_MS - 3_600_000)).toISOString();

  const baseSpare: SparePart = {
    id: 'sp_base',
    itemType: 'accessorio',
    category: 'Accessorio al banco',
    brand: 'Universale',
    model: 'Cover MagSafe',
    quality: 'Originale',
    price: 25,
    quantity: 1,
    status: 'consegnato',
    createdAt: twentyFiveHoursAgo,
    updatedAt: twentyFiveHoursAgo,
  };

  assert.equal(
    isDeliveredOrderExpired({ ...baseSpare, status: 'consegnato', deliveredAt: twentyFiveHoursAgo }, nowMs),
    true
  );
  assert.equal(
    isDeliveredOrderExpired({ ...baseSpare, status: 'consegnato', deliveredAt: exactly24HoursAgo }, nowMs),
    true
  );
  assert.equal(
    isDeliveredOrderExpired({ ...baseSpare, status: 'consegnato', deliveredAt: twentyThreeHoursAgo }, nowMs),
    false
  );
  assert.equal(
    isDeliveredOrderExpired({ ...baseSpare, status: 'disponibile', deliveredAt: twentyFiveHoursAgo }, nowMs),
    false
  );

  const list: SparePart[] = [
    { ...baseSpare, id: 'sp_expired', status: 'consegnato', deliveredAt: twentyFiveHoursAgo },
    { ...baseSpare, id: 'sp_recent', status: 'consegnato', deliveredAt: twentyThreeHoursAgo },
    { ...baseSpare, id: 'sp_ready', status: 'disponibile' },
  ];
  const partitioned = partitionExpiredDeliveredOrders(list, nowMs);
  assert.deepEqual(partitioned.expiredIds, ['sp_expired']);
  assert.deepEqual(
    partitioned.active.map((s) => s.id),
    ['sp_recent', 'sp_ready']
  );
});

test('global auto-comma price entry shifts typed digits into cents and handles decimal paste cleanly', () => {
  assert.equal(formatPriceValueForAutoInput(0), '');
  assert.equal(formatPriceValueForAutoInput(undefined), '');
  assert.equal(formatPriceValueForAutoInput(0.05), '0,05');
  assert.equal(formatPriceValueForAutoInput(12.5), '12,50');
  assert.equal(formatPriceValueForAutoInput(120), '120,00');

  assert.deepEqual(parseAutoDecimalPriceTyping(''), { formatted: '', amount: 0 });
  assert.deepEqual(parseAutoDecimalPriceTyping('0'), { formatted: '', amount: 0 });
  assert.deepEqual(parseAutoDecimalPriceTyping('5'), { formatted: '0,05', amount: 0.05 });
  assert.deepEqual(parseAutoDecimalPriceTyping('0,050'), { formatted: '0,50', amount: 0.5 });
  assert.deepEqual(parseAutoDecimalPriceTyping('0,500'), { formatted: '5,00', amount: 5 });
  assert.deepEqual(parseAutoDecimalPriceTyping('1250'), { formatted: '12,50', amount: 12.5 });
  assert.deepEqual(parseAutoDecimalPriceTyping('12,50'), { formatted: '12,50', amount: 12.5 });
  // Backspace from "12,50" -> "12,5" -> "1,25"
  assert.deepEqual(parseAutoDecimalPriceTyping('12,5'), { formatted: '1,25', amount: 1.25 });

  assert.deepEqual(parsePastedEuroPrice('49,5'), { formatted: '49,50', amount: 49.5 });
  assert.deepEqual(parsePastedEuroPrice('89.90 €'), { formatted: '89,90', amount: 89.9 });
  assert.deepEqual(parsePastedEuroPrice('1.250,50'), { formatted: '1250,50', amount: 1250.5 });
  assert.deepEqual(parsePastedEuroPrice('2500'), { formatted: '25,00', amount: 25 });
});







