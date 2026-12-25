import test from 'node:test';
import assert from 'node:assert/strict';
import {
  A4_PRINTABLE_HEIGHT_MM,
  A4_PRINTABLE_WIDTH_MM,
  appendStatusHistoryIfChanged,
  applyCourtesyDeviceReturnToRepair,
  applyExternalWarrantyFeeToRepair,
  applyFaultSuggestionToIssue,
  applyKoDiagnosticFeeToRepair,
  EXTERNAL_WARRANTY_FEE_OPTIONS,
  buildAccessoryArrivalWhatsAppMessage,
  buildAestheticConditionProofWhatsAppMessage,
  calculateA4AutoFitScale,
  buildDuplicateSuffixRenames,
  buildCustomerPrefillFromRepair,
  buildDuplicatedRepairPayload,
  buildGoogleCalendarEventPayload,
  getAppointmentsPendingGoogleSync,
  buildQuickRepairPartSuggestions,
  buildQuickRepairPayload,
  buildStatusChangeRepairUpdate,
  resolveQuickRepairEnterNextFieldId,
  validateQuickRepairRequiredFields,
  buildQuoteWhatsAppMessage,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateAutoQuoteCustomerPrice,
  calculatePurchasePriceWithVat,
  calculateQuotePricingSummary,
  calculateRepairBillingSummary,
  calculateRepairTotals,
  getInitialQuotePurchaseFields,
  resolveQuotePurchaseVatState,
  canonicalAnnualTicketKey,
  countRepairsByStatus,
  createCustomCustomerFieldId,
  DEFAULT_AUTO_BACKUP_SETTINGS,
  DEFAULT_CUSTOMER_FIELDS,
  DEFAULT_DELIVERED_ACCESSORIES,
  DEFAULT_DEVICE_BRANDS,
  isDefaultDeliveredAccessories,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_QUOTE_COLUMNS,
  DEFAULT_RECEIPT_CONDITIONS,
  DEFAULT_USED_VALUATION_LINKS,
  extractDisplayHostFromUrl,
  exportCustomersToCsv,
  filterAndSortRepairs,
  filterBrandSuggestions,
  filterPresetSuggestions,
  findCustomerDuplicateGroups,
  findDuplicateCustomerName,
  findLiveCustomerMatches,
  findRelatedCustomerRepairs,
  findRelatedDeviceRepairsByImei,
  formatAcceptanceDateTime,
  formatPhotoCaptureTimestamp,
  formatQuoteSpareAvailability,
  formatSafeItalianDate,
  formatSafeItalianDateTime,
  formatUnlockPattern,
  generateNextTicketNumber,
  getAutoBackupIntervalMs,
  getDeliveryHandoverTotal,
  getDeliveryUrgencyInfo,
  getEffectiveAestheticNotes,
  getEffectiveOperationLog,
  getEffectiveRepairTotal,
  shouldPrintDeliveryReceiptOnHandover,
  getExistingKoDiagnosticFee,
  getItalianCalendarYear,
  getItalianDateInputValue,
  getLastIssueSegment,
  getNextAutoBackupIso,
  getNextDuplicateSuffixName,
  getOrderBalanceDue,
  getOrdersSidebarCounts,
  getOrderTotalAmount,
  getReceiptConditionsForMode,
  getRepairInfoIndicators,
  getRepairListAmounts,
  getVisibleDeviceBrands,
  getVisiblePresets,
  hasAestheticDamageOrPhotos,
  hasQuickFaultSelected,
  isAccessoryOrder,
  isVisibleInOrdersList,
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
  backfillUsedPurchaseProgressiveNumbers,
  extractCityFromShopAddress,
  findNextUsedPurchaseProgressiveNumber,
  hasDuplicateUsedPurchaseProgressiveNumber,
  isValidUsedPurchaseDocumentDataUrl,
  normalizeUsedPurchasePaymentMethod,
  normalizeUsedValuationLinks,
  sanitizeUsedPurchaseProgressiveNumber,
  sanitizeUsedValuationUrl,
  getItalianTimeInputValue,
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
  resolveAcceptanceEnterAction,
  resolveImportedCustomerFirstName,
  resolveRepairListFieldNavigation,
  resolveTechnicianSignatureForReceipt,
  resolveWhatsAppKindForStatus,
  sanitizeBackupFolderPath,
  sanitizeMediaFolderPath,
  sanitizeCustomerCustomFields,
  searchAllWorkspaceData,
  DAILY_TEAM_QUOTES,
  evaluateRepairStagnation,
  evaluateStagnantRepairs,
  getDailyTeamQuote,
  getRepairCurrentStatusSince,
  shouldClearUrgentOnStatusChange,
  shouldSuggestWhatsAppForStatus,
  getRepairCalculatedTotalToPay,
  isWaitingRepairStatus,
  QUICK_REPAIR_QUOTE_ITEM_ID,
  resolveQuickRepairStatuses,
  sanitizeDeliveryTimeInput,
  sanitizeEuroAmount,
  sanitizeImeiOrSerial,
  sanitizeIsoDateInput,
  sanitizeSafeDatabaseText,
  sanitizeSafeFilename,
  inspectBlockedDatabaseCharacters,
  sanitizeUnlockPattern,
  sortAndFilterCustomersDirectory,
  stripDuplicateNameSuffix,
  buildAppointmentReminderWhatsAppMessage,
  buildRepairPrefillFromAppointment,
  COMPLETED_APPOINTMENT_RETENTION_MS,
  COMPLETED_REMINDER_RETENTION_MINUTES,
  COMPLETED_REMINDER_RETENTION_MS,
  DELIVERED_ORDER_RETENTION_MS,
  findCustomerForAppointment,
  formatCustomerDirectoryDisplayName,
  formatPriceValueForAutoInput,
  getReminderAutoDeleteRemainingMinutes,
  isCompletedReminderExpired,
  partitionExpiredCompletedReminders,
  sortAndFilterReminders,
  canOrderTransitionToDelivered,
  canTransitionRepairToStatus,
  DELIVERED_IMEI_REQUIRED_ERROR,
  hasValidImeiOrSerialForDelivery,
  isCompletedAppointmentExpired,
  isDeliveredOrderExpired,
  sanitizeSpareStatusForItemType,
  isAbsoluteBackupPath,
  getRepairQuoteDecision,
  getRepairUnlockSummary,
  composeCounterOrderCustomerName,
  validateCounterOrderDraft,
  MAX_RETAINED_BACKUPS,
  isSqliteFileHeader,
  isValidSqliteBackupFilename,
  parseAutoDecimalPriceTyping,
  parseDeviceBrandAndModel,
  parsePastedEuroPrice,
  partitionExpiredCompletedAppointments,
  partitionExpiredDeliveredOrders,
  selectBackupsToPrune,
  splitCustomerFullName,
  toSentenceCaseText,
  toggleQuickFaultInIssue,
} from './logic';
import { CODE128_PATTERNS, encodeCode128B, getTicketBarcodeValue } from './barcode';
import {
  buildQuotePdfFilename,
  buildSparesExportFilename,
  generateQuotePdf,
  generateSparesListExcel,
  generateSparesListPdf,
} from './quotePdf';
import type { Appointment, Customer, RepairTicket, SparePart, StatusConfig } from './types';
import {
  DEFAULT_APP_THEME,
  computeAccentPalette,
  computeContrastText,
  computeHeaderPalette,
  countCustomThemeOverrides,
  formatThemeSummary,
  normalizeAppTheme,
  normalizeElementColorOverrides,
  resolveAdaptiveColumnColor,
  sanitizeElementStyleSelector,
  sanitizeHexColor,
} from './theme';
import {
  DASHBOARD_NAV_STEP,
  formatNavStepLabel,
  pushNavHistory,
  resolvePreviousNavStep,
  type AppNavStep,
} from './navigation';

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

test('generateNextTicketNumber uses N-AAAA starting at 1, ignores legacy RIP codes, fills gaps without skipping numbers, and resets Jan 1', () => {
  // Legacy RIP-2026-* codes do not advance new 1-2026 numbering
  const firstNew = generateNextTicketNumber(
    [{ ticketNumber: 'RIP-2026-0001' }, { ticketNumber: 'RIP-2026-0004' }],
    2026
  );
  assert.equal(firstNew, '1-2026');

  // Contiguous sequence increments cleanly (supports both N-YYYY and prior 000N-YYYY)
  const contiguousNext = generateNextTicketNumber(
    [
      { ticketNumber: '1-2026' },
      { ticketNumber: '0002-2026' },
      { ticketNumber: '3-2026' },
      { ticketNumber: '99-2025' },
    ],
    2026
  );
  assert.equal(contiguousNext, '4-2026');

  // Automatically reuses the lowest missing number (no gaps when middle or last ticket is deleted)
  const fillMiddleGap = generateNextTicketNumber(
    [{ ticketNumber: '1-2026' }, { ticketNumber: '3-2026' }, { ticketNumber: '4-2026' }],
    2026,
    4
  );
  assert.equal(fillMiddleGap, '2-2026');

  // Reuses deleted last ticket even if stale counter was higher
  const afterDelete = generateNextTicketNumber([{ ticketNumber: '1-2026' }], 2026, 3);
  assert.equal(afterDelete, '2-2026');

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

test('normalizeAppTheme falls back cleanly to defaults on invalid inputs and sanitizes detailed graphic customizations', () => {
  assert.deepEqual(normalizeAppTheme(undefined), DEFAULT_APP_THEME);
  assert.deepEqual(
    normalizeAppTheme({
      mode: 'scuro',
      accent: 'smeraldo',
      sidebarStyle: 'coordinata',
      fontScale: 115,
      customAccentHex: '#ff5500',
      pageBgHex: '#111',
      surfaceBgHex: '#1a2233',
      headerBgHex: '#0f172a',
      textColorHex: '#f8fafc',
      borderColorHex: '#334155',
      focusFieldBgHex: '#e0f2fe',
      borderRadius: 'arrotondato',
      density: 'compatta',
      cardElevation: 'elevato',
      fontFamily: 'mono',
      contrast: 'alto',
      reducedMotion: true,
    }),
    {
      mode: 'scuro',
      accent: 'smeraldo',
      sidebarStyle: 'coordinata',
      fontScale: 115,
      customAccentHex: '#FF5500',
      pageBgHex: '#111111',
      surfaceBgHex: '#1A2233',
      headerBgHex: '#0F172A',
      textColorHex: '#F8FAFC',
      borderColorHex: '#334155',
      focusFieldBgHex: '#E0F2FE',
      borderRadius: 'arrotondato',
      density: 'compatta',
      cardElevation: 'elevato',
      fontFamily: 'mono',
      contrast: 'alto',
      reducedMotion: true,
    }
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
      customAccentHex: 'not-a-hex',
      pageBgHex: '#12345',
      borderRadius: 'weird' as 'normale',
      density: 'invalid' as 'normale',
      cardElevation: 'invalid' as 'morbido',
      fontFamily: 'comic' as 'jakarta',
      contrast: 'extreme' as 'standard',
    }),
    DEFAULT_APP_THEME
  );
});

test('sanitizeHexColor, computeAccentPalette, computeHeaderPalette, and countCustomThemeOverrides behave deterministically', () => {
  assert.equal(sanitizeHexColor('#abc'), '#AABBCC');
  assert.equal(sanitizeHexColor('2563eb'), '#2563EB');
  assert.equal(sanitizeHexColor('xyz'), '');

  assert.equal(computeContrastText('#0F172A'), '#FFFFFF');
  assert.equal(computeContrastText('#FEF9C3'), '#0F172A');

  const lightAcc = computeAccentPalette('#0D9488', 'chiaro');
  assert.ok(lightAcc);
  assert.equal(lightAcc.accent, '#0D9488');
  assert.equal(lightAcc.accentContrast, '#FFFFFF');
  assert.ok(lightAcc.accentSoft.startsWith('#'));

  const darkAcc = computeAccentPalette('#0D9488', 'scuro');
  assert.ok(darkAcc);
  assert.ok(darkAcc.accentSoft.startsWith('rgba('));

  const darkHeader = computeHeaderPalette('#1E1B4B');
  assert.ok(darkHeader);
  assert.equal(darkHeader.text, '#FFFFFF');

  const lightHeader = computeHeaderPalette('#F8FAFC');
  assert.ok(lightHeader);
  assert.equal(lightHeader.text, '#0F172A');

  assert.equal(countCustomThemeOverrides(DEFAULT_APP_THEME), 0);
  const customized = normalizeAppTheme({
    customAccentHex: '#7C3AED',
    borderRadius: 'squadrato',
    density: 'compatta',
  });
  assert.equal(countCustomThemeOverrides(customized), 3);
  assert.ok(formatThemeSummary(customized).includes('#7C3AED'));
  assert.ok(formatThemeSummary(customized).includes('3 personalizz.'));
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
  // Sanitization strips traversal, unsafe chars, and preserves valid absolute paths
  assert.equal(sanitizeBackupFolderPath(''), 'backups');
  assert.equal(sanitizeBackupFolderPath('   '), 'backups');
  assert.equal(sanitizeBackupFolderPath('../../etc/passwd'), 'etc/passwd');
  assert.equal(sanitizeBackupFolderPath('/Archivio\\2026//Salvataggi*'), 'Archivio/2026/Salvataggi');
  assert.equal(sanitizeBackupFolderPath('salvataggi-negozio'), 'salvataggi-negozio');
  assert.equal(sanitizeBackupFolderPath('C:\\Users\\Negozio\\Backup RiparaDesk'), 'C:\\Users\\Negozio\\Backup RiparaDesk');
  assert.equal(sanitizeBackupFolderPath('\\\\NAS01\\Condivisa\\Backups'), '\\\\NAS01\\Condivisa\\Backups');
  assert.equal(sanitizeBackupFolderPath('/mnt/nas/backups'), '/mnt/nas/backups');
  assert.equal(isAbsoluteBackupPath('C:\\Backups'), true);
  assert.equal(isAbsoluteBackupPath('\\\\NAS\\Share'), true);
  assert.equal(isAbsoluteBackupPath('/mnt/nas/backups'), true);
  assert.equal(isAbsoluteBackupPath('backups/2026'), false);

  assert.equal(sanitizeMediaFolderPath(''), 'media');
  assert.equal(sanitizeMediaFolderPath('../etc/passwd'), 'etc/passwd');
  assert.equal(sanitizeMediaFolderPath('media-archivio/2026'), 'media-archivio/2026');
  assert.equal(sanitizeMediaFolderPath('D:\\RiparaSoft\\Media'), 'D:\\RiparaSoft\\Media');

  // Defaults and normalization (always enabled, strictly daily, supports mediaFolder)
  const defaults = normalizeAutoBackupSettings(undefined);
  assert.equal(defaults.enabled, true);
  assert.equal(defaults.scope, 'database');
  assert.equal(defaults.frequency, 'daily');
  assert.equal(defaults.destinationFolder, DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder);
  assert.equal(defaults.mediaFolder, 'media');

  const normalized = normalizeAutoBackupSettings({
    enabled: false,
    scope: 'database',
    frequency: 'weekly',
    destinationFolder: '../backup-completo/2026',
    mediaFolder: 'archivio-media/allegati',
    lastBackupAt: '2026-11-20T10:00:00.000Z',
    lastBackupFilename: 'backup-sqlite-manual-2026-11-20.db',
  });
  assert.equal(normalized.enabled, true);
  assert.equal(normalized.scope, 'database');
  assert.equal(normalized.frequency, 'daily');
  assert.equal(normalized.destinationFolder, 'backup-completo/2026');
  assert.equal(normalized.mediaFolder, 'archivio-media/allegati');
  assert.equal(normalized.lastBackupFilename, 'backup-sqlite-manual-2026-11-20.db');

  // Legacy .json lastBackupFilename metadata is automatically stripped
  const strippedLegacy = normalizeAutoBackupSettings({
    enabled: true,
    scope: 'database',
    frequency: 'daily',
    destinationFolder: 'backups',
    lastBackupAt: '2026-11-20T10:00:00.000Z',
    lastBackupFilename: 'backup-database-manual-2026-11-20.json',
  });
  assert.equal(strippedLegacy.lastBackupFilename, undefined);
  assert.equal(strippedLegacy.lastBackupAt, undefined);

  // Intervals
  assert.equal(getAutoBackupIntervalMs('hourly'), 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('daily'), 24 * 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('weekly'), 7 * 24 * 60 * 60 * 1000);
  assert.equal(getAutoBackupIntervalMs('monthly'), 30 * 24 * 60 * 60 * 1000);

  // Calendar-day due calculation (Europe/Rome) — triggers at first launch each new day even if < 24h elapsed
  const morningToday = Date.parse('2026-11-25T07:30:00.000Z'); // 08:30 CET
  assert.equal(isAutoBackupDue({ ...defaults, lastBackupAt: undefined }, morningToday), true);
  // Yesterday at 18:00 CET -> today at 08:30 CET (only 14.5h elapsed) MUST be due!
  assert.equal(
    isAutoBackupDue(
      { ...defaults, lastBackupAt: '2026-11-24T17:00:00.000Z' },
      morningToday
    ),
    true
  );
  // Already backed up today at 08:00 CET -> NOT due again today at 08:30 CET
  assert.equal(
    isAutoBackupDue(
      { ...defaults, lastBackupAt: '2026-11-25T07:00:00.000Z' },
      morningToday
    ),
    false
  );
  assert.equal(
    getNextAutoBackupIso(
      { ...defaults, lastBackupAt: '2026-11-25T07:00:00.000Z' },
      morningToday
    ),
    '2026-11-26T00:00:00.000Z'
  );
  assert.equal(getNextAutoBackupIso({ ...defaults, lastBackupAt: undefined }, morningToday), null);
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
  assert.equal(isKoRepairStatus({ id: KO_REPAIR_STATUS_ID, label: 'Non riparato' }), true);
  assert.equal(isKoRepairStatus('Non riparato'), true);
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

  const labSpare: SparePart = {
    ...baseSpare,
    id: 'sp_lab_legacy',
    itemType: 'ricambio',
    category: 'Schermo',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    status: 'consegnato',
    deliveredAt: twentyFiveHoursAgo,
  };

  // Laboratory / quote spare parts cannot transition to consegnato and must never auto-purge
  assert.equal(canOrderTransitionToDelivered(baseSpare), true);
  assert.equal(canOrderTransitionToDelivered(labSpare), false);
  assert.equal(sanitizeSpareStatusForItemType('consegnato', 'ricambio', 'Schermo'), 'disponibile');
  assert.equal(sanitizeSpareStatusForItemType('disponibile', 'ricambio', 'Schermo'), 'disponibile');
  assert.equal(sanitizeSpareStatusForItemType('consegnato', 'accessorio', 'Accessorio al banco'), 'consegnato');
  assert.equal(isDeliveredOrderExpired(labSpare, nowMs), false);

  const list: SparePart[] = [
    { ...baseSpare, id: 'sp_expired', status: 'consegnato', deliveredAt: twentyFiveHoursAgo },
    { ...baseSpare, id: 'sp_recent', status: 'consegnato', deliveredAt: twentyThreeHoursAgo },
    { ...baseSpare, id: 'sp_ready', status: 'disponibile' },
    labSpare,
  ];
  const partitioned = partitionExpiredDeliveredOrders(list, nowMs);
  assert.deepEqual(partitioned.expiredIds, ['sp_expired']);
  assert.deepEqual(
    partitioned.active.map((s) => s.id),
    ['sp_recent', 'sp_ready', 'sp_lab_legacy']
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

test('selectBackupsToPrune keeps the 10 most recent SQLite backups and marks older ones for deletion', () => {
  assert.equal(MAX_RETAINED_BACKUPS, 10);
  const backups = Array.from({ length: 13 }, (_, idx) => ({
    filename: `backup-sqlite-${String(idx + 1).padStart(2, '0')}.db`,
    createdAt: new Date(Date.UTC(2026, 11, 1, idx, 0, 0)).toISOString(),
  }));

  // Under or at limit -> nothing pruned
  assert.deepEqual(selectBackupsToPrune(backups.slice(0, 10)), []);

  // Over limit (13 items) -> oldest 3 (01, 02, 03) pruned
  const pruned = selectBackupsToPrune(backups);
  assert.equal(pruned.length, 3);
  assert.deepEqual(
    pruned.map((b) => b.filename),
    ['backup-sqlite-03.db', 'backup-sqlite-02.db', 'backup-sqlite-01.db']
  );
});

test('isValidSqliteBackupFilename and isSqliteFileHeader strictly validate SQLite backup files', () => {
  assert.equal(isValidSqliteBackupFilename('backup-sqlite-manual-2026.db'), true);
  assert.equal(isValidSqliteBackupFilename('gestionale.sqlite'), true);
  assert.equal(isValidSqliteBackupFilename('archivio.sqlite3'), true);
  assert.equal(isValidSqliteBackupFilename('backup-database.json'), false);
  assert.equal(isValidSqliteBackupFilename('../evil.db'), false);
  assert.equal(isValidSqliteBackupFilename('sub/file.db'), false);
  assert.equal(isValidSqliteBackupFilename(''), false);

  const validHeader = new TextEncoder().encode('SQLite format 3\0extra-bytes');
  const invalidHeader = new TextEncoder().encode('{"format":"legacy-json"}');
  assert.equal(isSqliteFileHeader(validHeader), true);
  assert.equal(isSqliteFileHeader(invalidHeader), false);
  assert.equal(isSqliteFileHeader(new Uint8Array(5)), false);
});

test('getRepairQuoteDecision resolves accepted, rejected, and none states cleanly', () => {
  assert.equal(getRepairQuoteDecision({ quoteConfirmed: true, quoteRejected: false }), 'accepted');
  assert.equal(getRepairQuoteDecision({ quoteConfirmed: true, quoteRejected: true }), 'accepted');
  assert.equal(getRepairQuoteDecision({ quoteConfirmed: false, quoteRejected: true }), 'rejected');
  assert.equal(getRepairQuoteDecision({ quoteConfirmed: false, quoteRejected: false }), 'none');
  assert.equal(getRepairQuoteDecision({}), 'none');
});

test('getRepairUnlockSummary distinguishes empty vs used PIN/Privacy/Segno states', () => {
  const empty = getRepairUnlockSummary({ unlockCode: '   ', unlockCodePrivacy: false, unlockPattern: [] });
  assert.equal(empty.used, false);
  assert.equal(empty.label, 'Vuoto');

  const pinOnly = getRepairUnlockSummary({ unlockCode: '7412', unlockCodePrivacy: false, unlockPattern: [] });
  assert.equal(pinOnly.used, true);
  assert.equal(pinOnly.label, 'PIN: 7412');

  const privacy = getRepairUnlockSummary({ unlockCode: '', unlockCodePrivacy: true, unlockPattern: [] });
  assert.equal(privacy.used, true);
  assert.equal(privacy.label, 'Privacy');

  const patternOnly = getRepairUnlockSummary({ unlockCode: '', unlockCodePrivacy: false, unlockPattern: [1, 2, 5, 8] });
  assert.equal(patternOnly.used, true);
  assert.equal(patternOnly.label, 'Segno');

  const both = getRepairUnlockSummary({ unlockCode: '9988', unlockCodePrivacy: false, unlockPattern: [1, 4, 7] });
  assert.equal(both.used, true);
  assert.equal(both.label, 'PIN + Segno');
});

test('validateCounterOrderDraft enforces mandatory Cliente, Recapito, Descrizione, and Costo tot while keeping Acconto optional', () => {
  const allEmpty = validateCounterOrderDraft({
    customerName: '',
    customerPhone: '   ',
    model: '',
    price: 0,
    depositAmount: 0,
  });
  assert.equal(allEmpty.valid, false);
  assert.deepEqual(allEmpty.missingKeys, [
    'customerName',
    'customerPhone',
    'model',
    'price',
  ]);
  assert.match(allEmpty.errorMessage, /Cliente/);
  assert.match(allEmpty.errorMessage, /Recapito/);
  assert.match(allEmpty.errorMessage, /Costo tot/);
  assert.doesNotMatch(allEmpty.errorMessage, /Acconto/);

  const zeroDeposit = validateCounterOrderDraft({
    customerName: 'Bellini Marco',
    customerPhone: '333 4829104',
    model: 'Cover MagSafe iPhone 15',
    price: 39,
    depositAmount: 0,
  });
  assert.equal(zeroDeposit.valid, true);
  assert.deepEqual(zeroDeposit.missingKeys, []);
  assert.equal(zeroDeposit.errorMessage, '');

  const valid = validateCounterOrderDraft({
    customerName: 'Bellini Marco',
    customerPhone: '333 4829104',
    model: 'Cover MagSafe iPhone 15',
    price: 39,
    depositAmount: 10,
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.missingKeys, []);
  assert.equal(valid.errorMessage, '');
});

test('navigation history stack tracks multi-step back traversal, skips deleted repairs, and falls back to parent step', () => {
  const lista: AppNavStep = { section: 'riparazioni', repairsSubTab: 'lista', selectedRepairId: null };
  const dettaglio: AppNavStep = { section: 'riparazioni', repairsSubTab: 'dettaglio', selectedRepairId: 'rep_1' };
  const ordini: AppNavStep = { section: 'ordini', repairsSubTab: 'lista', selectedRepairId: null };
  const preventivi: AppNavStep = { section: 'preventivi', repairsSubTab: 'lista', selectedRepairId: null };

  let hist: AppNavStep[] = [];
  hist = pushNavHistory(hist, DASHBOARD_NAV_STEP, lista);
  hist = pushNavHistory(hist, lista, dettaglio);
  hist = pushNavHistory(hist, dettaglio, ordini);
  hist = pushNavHistory(hist, ordini, preventivi);
  assert.equal(hist.length, 4);

  const validRepairs = new Set(['rep_1']);
  const step1 = resolvePreviousNavStep(hist, preventivi, validRepairs);
  assert.deepEqual(step1.target, ordini);
  assert.equal(formatNavStepLabel(step1.target), 'Ordini ricambi e accessori');

  const step2 = resolvePreviousNavStep(step1.nextHistory, ordini, validRepairs);
  assert.deepEqual(step2.target, dettaglio);

  // If rep_1 was deleted, skip dettaglio cleanly and return to Lista riparazioni
  const stepSkipDeleted = resolvePreviousNavStep(step1.nextHistory, ordini, new Set());
  assert.deepEqual(stepSkipDeleted.target, lista);

  const step3 = resolvePreviousNavStep(step2.nextHistory, dettaglio, validRepairs);
  assert.deepEqual(step3.target, lista);

  const step4 = resolvePreviousNavStep(step3.nextHistory, lista, validRepairs);
  assert.deepEqual(step4.target, DASHBOARD_NAV_STEP);

  // Empty history fallback: from repair detail goes to Lista; from Preventivi goes to Dashboard; from Dashboard returns null
  assert.deepEqual(resolvePreviousNavStep([], dettaglio).target, lista);
  assert.deepEqual(resolvePreviousNavStep([], preventivi).target, DASHBOARD_NAV_STEP);
  assert.equal(resolvePreviousNavStep([], DASHBOARD_NAV_STEP).target, null);
});

test('shouldSuggestWhatsAppForStatus suggests WhatsApp ONLY for Riparato/Pronto status and suppresses all other statuses', () => {
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'pronto', label: 'Pronto' }), true);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'pronto', label: 'Riparato' }), true);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'custom_repaired', label: 'Riparato' }), true);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'custom_ready', label: 'Pronto' }), true);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'custom_ready_2', label: 'Pronto per il ritiro' }), true);
  assert.equal(shouldSuggestWhatsAppForStatus('pronto'), true);
  assert.equal(shouldSuggestWhatsAppForStatus('Pronto'), true);
  assert.equal(shouldSuggestWhatsAppForStatus('Riparato'), true);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'in_lavorazione', label: 'In Lavorazione' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'attesa', label: 'In Attesa' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'diagnosi', label: 'Diagnosi' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'attesa_conferma_preventivo', label: 'Attesa conferma preventivo' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'attesa_ricambio', label: 'Attesa Ricambio' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'spedito_garanzia', label: 'Spedito in garanzia' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'consegnato', label: 'Consegnato' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'ko_riparazione', label: 'KO Riparazione' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'ko_riparazione', label: 'Non riparato' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus('Non riparato'), false);
  assert.equal(shouldSuggestWhatsAppForStatus({ id: 'preventivo_pronto', label: 'Preventivo pronto' }), false);
  assert.equal(shouldSuggestWhatsAppForStatus('consegnato'), false);
  assert.equal(shouldSuggestWhatsAppForStatus(null), false);
});

test('DEFAULT_DELIVERED_ACCESSORIES defaults to Nessuno and isDefaultDeliveredAccessories matches blank/default values', () => {
  assert.equal(DEFAULT_DELIVERED_ACCESSORIES, 'Nessuno');
  assert.equal(isDefaultDeliveredAccessories(undefined), true);
  assert.equal(isDefaultDeliveredAccessories(''), true);
  assert.equal(isDefaultDeliveredAccessories('   '), true);
  assert.equal(isDefaultDeliveredAccessories('Nessuno'), true);
  assert.equal(isDefaultDeliveredAccessories(' nessuno '), true);
  assert.equal(isDefaultDeliveredAccessories('NESSUNO'), true);
  assert.equal(isDefaultDeliveredAccessories('Cover + SIM'), false);
});

test('completed reminders expire automatically after 120 minutes and sort/filter cleanly', () => {
  assert.equal(COMPLETED_REMINDER_RETENTION_MINUTES, 120);
  assert.equal(COMPLETED_REMINDER_RETENTION_MS, 120 * 60 * 1000);

  const nowMs = Date.parse('2026-12-09T12:00:00.000Z');
  const activeOld = {
    id: 'rem_active_old',
    date: '2026-12-09',
    customerName: 'Rossi Mario',
    phone: '3331112222',
    activity: 'Richiamare per preventivo display',
    status: 'attivo' as const,
    createdAt: '2026-12-08T08:00:00.000Z',
    updatedAt: '2026-12-08T08:00:00.000Z',
  };
  const completed119Min = {
    id: 'rem_done_119',
    date: '2026-12-09',
    customerName: 'Bianchi Anna',
    phone: '3334445555',
    activity: 'Confermare arrivo batteria',
    status: 'completato' as const,
    completedAt: new Date(nowMs - 119 * 60 * 1000).toISOString(),
    createdAt: '2026-12-09T08:00:00.000Z',
    updatedAt: new Date(nowMs - 119 * 60 * 1000).toISOString(),
  };
  const completed120Min = {
    id: 'rem_done_120',
    date: '2026-12-08',
    customerName: 'Verdi Paolo',
    phone: '3478889999',
    activity: 'Spedire fattura',
    status: 'completato' as const,
    completedAt: new Date(nowMs - 120 * 60 * 1000).toISOString(),
    createdAt: '2026-12-08T08:00:00.000Z',
    updatedAt: new Date(nowMs - 120 * 60 * 1000).toISOString(),
  };

  assert.equal(isCompletedReminderExpired(activeOld, nowMs), false);
  assert.equal(isCompletedReminderExpired(completed119Min, nowMs), false);
  assert.equal(isCompletedReminderExpired(completed120Min, nowMs), true);

  assert.equal(getReminderAutoDeleteRemainingMinutes(activeOld, nowMs), null);
  assert.equal(getReminderAutoDeleteRemainingMinutes(completed119Min, nowMs), 1);
  assert.equal(getReminderAutoDeleteRemainingMinutes(completed120Min, nowMs), 0);

  const { active, expiredIds } = partitionExpiredCompletedReminders(
    [activeOld, completed119Min, completed120Min],
    nowMs
  );
  assert.deepEqual(expiredIds, ['rem_done_120']);
  assert.deepEqual(
    active.map((r) => r.id),
    ['rem_active_old', 'rem_done_119']
  );

  // Sorting & filtering: active reminders first, search matches Italian date/customer/phone/activity
  const sorted = sortAndFilterReminders([completed119Min, activeOld]);
  assert.deepEqual(
    sorted.map((r) => r.id),
    ['rem_active_old', 'rem_done_119']
  );
  assert.equal(sortAndFilterReminders([completed119Min, activeOld], { query: 'batteria' }).length, 1);
  assert.equal(sortAndFilterReminders([completed119Min, activeOld], { query: '09/12/2026' }).length, 2);
  assert.equal(sortAndFilterReminders([completed119Min, activeOld], { statusFilter: 'attivo' }).length, 1);
});

test('findRelatedCustomerRepairs and findRelatedDeviceRepairsByImei match customer and cross-customer IMEI history', () => {
  const makeTicket = (overrides: Partial<RepairTicket>): RepairTicket => ({
    id: 'rep_base',
    ticketNumber: '1-2026',
    customerId: '',
    customerLastName: 'Rossi',
    customerFirstName: 'Mario',
    customerPhone: '333 1112222',
    customerEmail: '',
    brand: 'Apple',
    model: 'iPhone 14',
    imeiOrSerial: '356938035643809',
    unlockCode: '',
    deliveredAccessories: 'Nessuno',
    reportedIssue: 'Display rotto',
    internalNotes: '',
    statusId: 'accettato',
    statusHistory: [],
    costItems: [],
    vatRate: 22,
    pricesIncludeVat: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  });

  const current = makeTicket({
    id: 'rep_curr',
    ticketNumber: '10-2026',
    customerId: 'cust_mario',
    createdAt: '2026-12-09T10:00:00.000Z',
  });
  const sameCustOlder = makeTicket({
    id: 'rep_same_cust_1',
    ticketNumber: '2-2026',
    customerId: 'cust_mario',
    imeiOrSerial: '999888777666555',
    brand: 'Samsung',
    model: 'Galaxy S23',
    createdAt: '2026-11-10T09:00:00.000Z',
  });
  const sameCustPhoneMatch = makeTicket({
    id: 'rep_same_cust_2',
    ticketNumber: '5-2026',
    customerId: '',
    customerLastName: 'Rossi',
    customerFirstName: 'M.',
    customerPhone: '3331112222',
    imeiOrSerial: '',
    createdAt: '2026-11-25T15:00:00.000Z',
  });
  const differentCustSameImei = makeTicket({
    id: 'rep_diff_cust_imei',
    ticketNumber: '4-2026',
    customerId: 'cust_sara',
    customerLastName: 'Moretti',
    customerFirstName: 'Sara',
    customerPhone: '347 9998888',
    imeiOrSerial: '3569-3803 5643809',
    createdAt: '2026-11-20T12:00:00.000Z',
  });
  const unrelated = makeTicket({
    id: 'rep_other',
    ticketNumber: '6-2026',
    customerId: 'cust_luca',
    customerLastName: 'Verdi',
    customerFirstName: 'Luca',
    customerPhone: '320 5556666',
    imeiOrSerial: '111222333444555',
    createdAt: '2026-12-05T12:00:00.000Z',
  });

  const all = [current, sameCustOlder, sameCustPhoneMatch, differentCustSameImei, unrelated];

  const byCustomer = findRelatedCustomerRepairs(current, all);
  assert.deepEqual(
    byCustomer.map((r) => r.id),
    ['rep_same_cust_2', 'rep_same_cust_1']
  );

  const byImei = findRelatedDeviceRepairsByImei(current, all);
  assert.deepEqual(
    byImei.map((r) => r.id),
    ['rep_diff_cust_imei']
  );

  // Short or empty IMEI does not produce false matches
  assert.deepEqual(
    findRelatedDeviceRepairsByImei({ id: 'rep_curr', imeiOrSerial: '12' }, all),
    []
  );
});

test('formatPhotoCaptureTimestamp formats dates in Europe/Rome DD/MM/YYYY HH:mm', () => {
  // 2026-07-15T12:30:00Z is 14:30 in Europe/Rome (CEST, UTC+2)
  assert.equal(
    formatPhotoCaptureTimestamp('2026-07-15T12:30:00.000Z'),
    '15/07/2026 14:30'
  );
  // 2026-01-10T08:05:00Z is 09:05 in Europe/Rome (CET, UTC+1)
  assert.equal(
    formatPhotoCaptureTimestamp(Date.UTC(2026, 0, 10, 8, 5, 0)),
    '10/01/2026 09:05'
  );
  // Invalid input falls back cleanly to fallbackNow
  const fallback = new Date('2026-12-09T11:45:00.000Z');
  assert.equal(formatPhotoCaptureTimestamp('not-a-date', fallback), '09/12/2026 12:45');
});

test('buildAestheticConditionProofWhatsAppMessage includes notes, photo count, and live proof URL', () => {
  const ticket = {
    ticketNumber: '12-2026',
    customerFirstName: 'Sara',
    customerLastName: 'Moretti',
    brand: 'Samsung',
    model: 'Galaxy S23',
    deviceType: 'Smartphone',
    imeiOrSerial: '356938035643809',
    aestheticNotes: 'Crepa angolo superiore sinistro e cornice graffiata',
    aestheticPhotos: [
      {
        id: 'ph1',
        name: 'fronte.jpg',
        dataUrl: 'data:image/jpeg;base64,AAAA',
        addedAt: '2026-12-09T11:00:00.000Z',
        capturedAt: '2026-12-09T11:00:00.000Z',
        timestamped: true,
      },
      {
        id: 'ph2',
        name: 'retro.jpg',
        dataUrl: 'data:image/jpeg;base64,BBBB',
        addedAt: '2026-12-09T11:01:00.000Z',
        capturedAt: '2026-12-09T11:01:00.000Z',
        timestamped: true,
      },
    ],
  };

  const msg = buildAestheticConditionProofWhatsAppMessage(ticket, 'RiparaLab', {
    proofUrl: 'https://shop.local/?proofToken=abc123',
    nowDate: new Date('2026-12-09T11:15:00.000Z'),
  });

  assert.match(msg, /Gentile Sara Moretti/);
  assert.match(msg, /RiparaLab/);
  assert.match(msg, /Scheda 12-2026/);
  assert.match(msg, /Samsung Galaxy S23/);
  assert.match(msg, /356938035643809/);
  assert.match(msg, /09\/12\/2026 12:15/);
  assert.match(msg, /Crepa angolo superiore sinistro e cornice graffiata/);
  assert.match(msg, /Foto allegate con data e ora di scatto: 2/);
  assert.match(msg, /https:\/\/shop\.local\/\?proofToken=abc123/);
});

test('searchAllWorkspaceData finds matches across every repair field and all dashboard sections', () => {
  const repair = {
    id: 'rep_u1',
    ticketNumber: '7-2026',
    customerId: 'cust_u1',
    customerFirstName: 'Sara',
    customerLastName: 'Moretti',
    customerPhone: '349 7731209',
    customerEmail: 'sara@example.it',
    deviceType: 'Smartphone',
    brand: 'Xiaomi',
    model: 'Redmi Note 13 Pro',
    imeiOrSerial: '864920194857321',
    unlockCode: '7412',
    deliveredAccessories: 'Cover trasparente',
    reportedIssue: 'Display rotto',
    aestheticNotes: 'Ammaccatura angolo inferiore',
    internalNotes: 'Controllare flat ricarica',
    repairNotes: 'Sostituito connettore FPC originale con microsaldatura',
    deliveryNotes: 'Consegnare con pellicola idrogel omaggio',
    attachmentNotes: 'Fattura fornitore allegata',
    courtesyDeviceDetails: 'Muletto Samsung A12',
    statusId: 'in_lavorazione',
    statusHistory: [],
    operationLog: [],
    costItems: [
      {
        id: 'ci1',
        description: 'Display OLED Service Pack',
        type: 'ricambio' as const,
        quantity: 1,
        unitPrice: 120,
      },
    ],
    vatRate: 22,
    pricesIncludeVat: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
  };

  const customer = {
    id: 'cust_u1',
    firstName: 'Sara',
    lastName: 'Moretti',
    phone: '349 7731209',
    email: 'sara@example.it',
    notes: 'Cliente aziendale VIP',
    customFields: { cf_piva: 'IT01234567890' },
    createdAt: '2026-10-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  };

  const catalogSpare = {
    id: 'sp_cat_1',
    itemType: 'ricambio' as const,
    category: 'Batteria',
    brand: 'Apple',
    model: 'iPhone 14',
    quality: 'Originale',
    price: 79,
    quantity: 3,
    status: 'disponibile' as const,
    supplier: 'EuroParts Milano',
    notes: 'Cella ad alta capacità',
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
  };

  const labOrder = {
    id: 'sp_lab_1',
    itemType: 'ricambio' as const,
    category: 'Schermo',
    brand: 'Xiaomi',
    model: 'Redmi Note 13 Pro',
    quality: 'Service Pack',
    price: 120,
    quantity: 1,
    status: 'da_ordinare' as const,
    supplier: 'TechWholesale',
    linkedTicketNumber: '7-2026',
    customerName: 'Moretti Sara',
    customerPhone: '349 7731209',
    createdAt: '2026-12-02T08:00:00.000Z',
    updatedAt: '2026-12-02T08:00:00.000Z',
  };

  const counterOrder = {
    id: 'sp_acc_1',
    itemType: 'accessorio' as const,
    category: 'Cover MagSafe',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    quality: 'Silicone Blu',
    price: 25,
    quantity: 1,
    status: 'ordinato' as const,
    customerName: 'Luca Bianchi',
    customerPhone: '320 9988776',
    notes: 'Colore blu notte richiesto al banco',
    createdAt: '2026-12-03T08:00:00.000Z',
    updatedAt: '2026-12-03T08:00:00.000Z',
  };

  const appointment = {
    id: 'apt_1',
    customerName: 'Marco Verdi',
    phone: '333 4455667',
    deviceModel: 'Galaxy S24 Ultra',
    reason: 'Calibrazione sensore impronte',
    date: '2026-12-15',
    timeSlot: '10:30 - 11:00',
    status: 'confermato' as const,
    createdAt: '2026-12-04T08:00:00.000Z',
    updatedAt: '2026-12-04T08:00:00.000Z',
  };

  const reminder = {
    id: 'rem_1',
    date: '2026-12-10',
    customerName: 'Moretti Sara',
    phone: '349 7731209',
    activity: 'Richiamare per conferma ritiro pellicola idrogel',
    status: 'attivo' as const,
    createdAt: '2026-12-05T08:00:00.000Z',
    updatedAt: '2026-12-05T08:00:00.000Z',
  };

  const baseInput = {
    repairs: [repair],
    customers: [customer],
    spares: [catalogSpare, labOrder, counterOrder],
    appointments: [appointment],
    reminders: [reminder],
    statuses: [
      { id: 'in_lavorazione', label: 'In lavorazione', color: '#2563EB', icon: 'Wrench', visible: true, order: 1 },
    ],
    customerFields: [
      { id: 'cf_piva', label: 'Partita IVA', type: 'text' as const, required: false, visible: true, order: 10 },
    ],
    nowMs: Date.parse('2026-12-09T12:00:00.000Z'),
  };

  // Deep repair fields: repairNotes, costItems, courtesyDeviceDetails, deliveryNotes
  const byRepairNotes = searchAllWorkspaceData(baseInput, 'microsaldatura');
  assert.equal(byRepairNotes.results.length, 1);
  assert.equal(byRepairNotes.results[0].category, 'riparazioni');
  assert.equal(byRepairNotes.results[0].matchedField, 'Note riparazione');

  const byCostItem = searchAllWorkspaceData(baseInput, 'OLED Service Pack');
  assert.equal(byCostItem.results[0].category, 'riparazioni');
  assert.equal(byCostItem.results[0].matchedField, 'Ricambi / Costi');

  const byCourtesy = searchAllWorkspaceData(baseInput, 'Muletto Samsung A12');
  assert.equal(byCourtesy.results[0].matchedField, 'Dispositivo di cortesia');

  // Cross-section query for "Moretti" hits Riparazioni, Ordini lab, Promemoria, and Rubrica clienti
  const byMoretti = searchAllWorkspaceData(baseInput, 'Moretti');
  assert.equal(byMoretti.countsByCategory.riparazioni, 1);
  assert.equal(byMoretti.countsByCategory.ordini_laboratorio, 1);
  assert.equal(byMoretti.countsByCategory.promemoria, 1);
  assert.equal(byMoretti.countsByCategory.clienti, 1);
  assert.equal(byMoretti.totalCount, 4);

  // Preventivi catalog match by supplier
  const bySupplier = searchAllWorkspaceData(baseInput, 'EuroParts Milano');
  assert.equal(bySupplier.results[0].category, 'preventivi');
  assert.equal(bySupplier.results[0].matchedField, 'Fornitore');

  // Ordini al banco match
  const byAccessory = searchAllWorkspaceData(baseInput, 'blu notte');
  assert.equal(byAccessory.results[0].category, 'ordini_banco');

  // Appuntamenti match by reason
  const byApt = searchAllWorkspaceData(baseInput, 'calibrazione sensore');
  assert.equal(byApt.results[0].category, 'appuntamenti');

  // Promemoria match by activity
  const byRem = searchAllWorkspaceData(baseInput, 'Richiamare per conferma');
  assert.equal(byRem.results[0].category, 'promemoria');

  // Rubrica custom field match (with human-readable custom field label)
  const byCustomField = searchAllWorkspaceData(baseInput, 'IT01234567890');
  assert.equal(byCustomField.results[0].category, 'clienti');
  assert.equal(byCustomField.results[0].matchedField, 'Rubrica · Partita IVA');

  // Phone digits ignoring spaces
  const byDigits = searchAllWorkspaceData(baseInput, '3497731209');
  assert.ok(byDigits.totalCount >= 4);

  // Multi-word AND across different fields of same repair
  const byMultiWord = searchAllWorkspaceData(baseInput, 'Xiaomi microsaldatura');
  assert.equal(byMultiWord.results.length, 1);
  assert.equal(byMultiWord.results[0].category, 'riparazioni');

  // Minimum 3 characters threshold (0, 1, 2 trimmed chars return empty; 3 chars starts searching)
  assert.equal(searchAllWorkspaceData(baseInput, '').totalCount, 0);
  assert.equal(searchAllWorkspaceData(baseInput, 'M').totalCount, 0);
  assert.equal(searchAllWorkspaceData(baseInput, 'Mo').totalCount, 0);
  assert.equal(searchAllWorkspaceData(baseInput, '  Mo  ').totalCount, 0);
  const byThreeChars = searchAllWorkspaceData(baseInput, 'Mor');
  assert.equal(byThreeChars.totalCount, 4);
  assert.equal(byThreeChars.countsByCategory.riparazioni, 1);
});

test('findLiveCustomerMatches and sortAndFilterCustomersDirectory mirror Riquadro 01 directory behavior', () => {
  const customers: Customer[] = [
    {
      id: 'c_z',
      firstName: 'Marco',
      lastName: 'Zanetti',
      phone: '333 1112233',
      phone2: '02 554433',
      email: 'marco@zanetti.it',
      notes: '',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c_b1',
      firstName: 'Sara',
      lastName: 'Bellini',
      phone: '347 8899001',
      phone2: '',
      email: 'sara@bellini.it',
      notes: '',
      customFields: { cf_piva: 'IT99887766554' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c_b2',
      firstName: 'Alberto',
      lastName: 'De Bellini',
      phone: '348 1002003',
      phone2: '',
      email: '',
      notes: '',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  // Live matches rank prefix matches ("Bellini") before substring matches ("De Bellini")
  const liveByLast = findLiveCustomerMatches(customers, 'Bell', '');
  assert.deepEqual(
    liveByLast.map((c) => c.id),
    ['c_b1', 'c_b2']
  );

  // Exclude self when editing/recalled identically
  const liveExcludingSelf = findLiveCustomerMatches(customers, 'Bellini', 'Sara', customers[1]);
  assert.deepEqual(liveExcludingSelf, []);

  // Alphabetical sorting by Cognome then Nome
  const sorted = sortAndFilterCustomersDirectory(customers, '');
  assert.deepEqual(
    sorted.map((c) => c.id),
    ['c_b1', 'c_b2', 'c_z']
  );

  // Search works in both "Cognome Nome" and "Nome Cognome", digit-only phone, and custom fields
  assert.equal(sortAndFilterCustomersDirectory(customers, 'Bellini Sara')[0]?.id, 'c_b1');
  assert.equal(sortAndFilterCustomersDirectory(customers, 'Sara Bellini')[0]?.id, 'c_b1');
  assert.equal(sortAndFilterCustomersDirectory(customers, '3331112233')[0]?.id, 'c_z');
  assert.equal(sortAndFilterCustomersDirectory(customers, 'IT99887766554')[0]?.id, 'c_b1');
});

test('applyExternalWarrantyFeeToRepair sets 19 € or 29 € quote, enables external warranty and accepted flag, and clears rejected', () => {
  assert.deepEqual([...EXTERNAL_WARRANTY_FEE_OPTIONS], [19, 29]);

  const base = makeRepair({
    warrantyExternalManagement: false,
    quoteAmount: 85,
    quoteConfirmed: false,
    quoteRejected: true,
    customerLastName: 'Bianchi',
  });

  const with19 = applyExternalWarrantyFeeToRepair(base, 19);
  assert.equal(with19.warrantyExternalManagement, true);
  assert.equal(with19.quoteAmount, 19);
  assert.equal(with19.quoteConfirmed, true);
  assert.equal(with19.quoteRejected, false);
  assert.equal(with19.customerLastName, 'Bianchi');
  // Original object stays immutable
  assert.equal(base.warrantyExternalManagement, false);
  assert.equal(base.quoteAmount, 85);

  const with29 = applyExternalWarrantyFeeToRepair(base, 29);
  assert.equal(with29.warrantyExternalManagement, true);
  assert.equal(with29.quoteAmount, 29);
  assert.equal(with29.quoteConfirmed, true);
  assert.equal(with29.quoteRejected, false);
});

test('resolveAcceptanceEnterAction steps through empty required fields then advances to the next riquadro when all required fields are complete', () => {
  // Box 1: Cognome filled, Nome & Cellulare empty -> focus Nome
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-lastName',
      followingRequiredIds: ['rep-firstName', 'rep-phone'],
      requiredFieldValues: { 'rep-lastName': 'Rossi', 'rep-firstName': '', 'rep-phone': '' },
    }),
    { type: 'focus_field', fieldId: 'rep-firstName' }
  );

  // Box 1: Cognome & Nome filled, Cellulare empty -> focus Cellulare
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-firstName',
      followingRequiredIds: ['rep-phone'],
      requiredFieldValues: { 'rep-lastName': 'Rossi', 'rep-firstName': 'Mario', 'rep-phone': '' },
    }),
    { type: 'focus_field', fieldId: 'rep-phone' }
  );

  // Box 1: Cellulare empty and focused -> stays on Cellulare (does not advance)
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-phone',
      followingRequiredIds: [],
      requiredFieldValues: { 'rep-lastName': 'Rossi', 'rep-firstName': 'Mario', 'rep-phone': '   ' },
    }),
    { type: 'none' }
  );

  // Box 1: Cellulare filled, but earlier Cognome empty -> wraps back to Cognome
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-phone',
      followingRequiredIds: [],
      requiredFieldValues: { 'rep-lastName': '', 'rep-firstName': 'Mario', 'rep-phone': '3331234567' },
    }),
    { type: 'focus_field', fieldId: 'rep-lastName' }
  );

  // Box 1: All required fields complete -> advances to Box 2
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-phone',
      followingRequiredIds: [],
      requiredFieldValues: { 'rep-lastName': 'Rossi', 'rep-firstName': 'Mario', 'rep-phone': '3331234567' },
    }),
    { type: 'advance_tab', nextTab: 2 }
  );

  // Box 1: Recalled customer (all required complete) while focused on Cognome -> advances directly to Box 2
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 1,
      currentFieldId: 'rep-lastName',
      followingRequiredIds: ['rep-firstName', 'rep-phone'],
      requiredFieldValues: { 'rep-lastName': 'Rossi', 'rep-firstName': 'Mario', 'rep-phone': '3331234567' },
    }),
    { type: 'advance_tab', nextTab: 2 }
  );

  // Box 2: Tipologia & Marca filled, Modello empty -> focus Modello
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 2,
      currentFieldId: 'rep-brand',
      followingRequiredIds: ['rep-model'],
      requiredFieldValues: { 'rep-device-type': 'SMARTPHONE', 'rep-brand': 'APPLE', 'rep-model': '' },
    }),
    { type: 'focus_field', fieldId: 'rep-model' }
  );

  // Box 2: All required fields complete -> advances to Box 3
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 2,
      currentFieldId: 'rep-model',
      followingRequiredIds: [],
      requiredFieldValues: { 'rep-device-type': 'SMARTPHONE', 'rep-brand': 'APPLE', 'rep-model': 'iPhone 15' },
    }),
    { type: 'advance_tab', nextTab: 3 }
  );

  // Box 3: No mandatory fields -> advances to Box 4
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 3,
      currentFieldId: 'rep-reported-issue',
      followingRequiredIds: [],
      requiredFieldValues: {},
    }),
    { type: 'advance_tab', nextTab: 4 }
  );

  // Box 6 & history -> none
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 6,
      currentFieldId: 'rep-attachment-notes',
      followingRequiredIds: [],
      requiredFieldValues: {},
    }),
    { type: 'none' }
  );
  assert.deepEqual(
    resolveAcceptanceEnterAction({
      activeTab: 'history',
      currentFieldId: '',
      followingRequiredIds: [],
      requiredFieldValues: {},
    }),
    { type: 'none' }
  );
});

test('getRepairInfoIndicators returns active icons for all 7 repair info flags and omits inactive ones', () => {
  const emptyRepair = makeRepair({
    unlockCodePrivacy: false,
    aestheticNotes: '',
    aestheticPhotos: [],
    checklist: {
      schermo: { status: 'integro', note: '' },
      scocca: { status: 'integro', note: '' },
      fotocamera: { status: 'integro', note: '' },
      accensione: { status: 'integro', note: '' },
    },
    courtesyDeviceDelivered: false,
    warranty90Days: false,
    warrantyPurchase: false,
    warrantyExternalManagement: false,
    deliveryNotesEnabled: false,
    deliveryNotes: '',
    customerSignature: '',
    attachments: [],
    attachmentNotes: '',
  });
  assert.deepEqual(getRepairInfoIndicators(emptyRepair), []);

  const fullRepair = makeRepair({
    unlockCodePrivacy: true,
    aestheticNotes: 'Graffio cornice superiore',
    aestheticPhotos: [
      {
        id: 'ph_1',
        name: 'graffio.jpg',
        dataUrl: 'data:image/jpeg;base64,abc',
        addedAt: '2026-12-10T10:00:00.000Z',
        capturedAt: '2026-12-10T10:00:00.000Z',
      },
    ],
    courtesyDeviceDelivered: true,
    courtesyDeviceDetails: 'Samsung A14 Muletto',
    warranty90Days: true,
    warrantyExternalManagement: true,
    deliveryNotesEnabled: true,
    deliveryNotes: 'Restituire SIM cliente',
    customerSignature: 'data:image/png;base64,sig',
    attachments: [
      {
        id: 'att_1',
        name: 'scontrino.pdf',
        mimeType: 'application/pdf',
        dataUrl: 'data:application/pdf;base64,pdf',
        addedAt: '2026-12-10T10:00:00.000Z',
      },
    ],
  });

  const indicators = getRepairInfoIndicators(fullRepair);
  assert.deepEqual(
    indicators.map((i) => i.id),
    ['privacy', 'aesthetic', 'courtesy', 'warranty', 'deliveryNotes', 'signature', 'attachments']
  );
  assert.match(indicators.find((i) => i.id === 'warranty')!.tooltip, /Garanzia 90gg/);
  assert.match(indicators.find((i) => i.id === 'warranty')!.tooltip, /Gestione garanzia ext/);
  assert.match(indicators.find((i) => i.id === 'courtesy')!.tooltip, /Samsung A14 Muletto/);
  assert.match(indicators.find((i) => i.id === 'deliveryNotes')!.tooltip, /Restituire SIM cliente/);
  assert.match(indicators.find((i) => i.id === 'attachments')!.tooltip, /1 file/);
});

test('changing status to In lavorazione, Riparato, Non riparato, Consegnato or out of In Attesa clears active urgent sollecito alert', () => {
  const statuses: StatusConfig[] = [
    { id: 'in_attesa', label: 'In Attesa', color: '#D97706', icon: 'clock', order: 0, visible: true },
    { id: 'in_diagnosi', label: 'In Diagnosi', color: '#7C3AED', icon: 'stethoscope', order: 1, visible: true },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'wrench', order: 2, visible: true },
    { id: 'attesa_ricambio', label: 'Attesa Ricambio', color: '#EA580C', icon: 'package', order: 3, visible: true },
    { id: 'pronto', label: 'Riparato', color: '#16A34A', icon: 'check', order: 4, visible: true },
    { id: 'ko', label: 'Non riparato', color: '#DC2626', icon: 'x-circle', order: 5, visible: true },
    { id: 'consegnato', label: 'Consegnato', color: '#475569', icon: 'check-circle', order: 6, visible: true },
  ];

  assert.equal(isWaitingRepairStatus('in_attesa'), true);
  assert.equal(isWaitingRepairStatus('attesa'), true);
  assert.equal(isWaitingRepairStatus({ id: 'custom', label: 'In Attesa' }), true);
  assert.equal(isWaitingRepairStatus({ id: 'attesa_ricambio', label: 'Attesa Ricambio' }), false);

  assert.equal(shouldClearUrgentOnStatusChange('in_attesa', statuses[1], statuses), true);
  assert.equal(shouldClearUrgentOnStatusChange('in_attesa', statuses[0], statuses), false);
  assert.equal(shouldClearUrgentOnStatusChange('in_diagnosi', statuses[2], statuses), true);
  assert.equal(shouldClearUrgentOnStatusChange('in_diagnosi', statuses[4], statuses), true);
  assert.equal(shouldClearUrgentOnStatusChange('in_diagnosi', statuses[5], statuses), true);
  assert.equal(shouldClearUrgentOnStatusChange('in_diagnosi', statuses[6], statuses), true);
  assert.equal(shouldClearUrgentOnStatusChange('in_diagnosi', statuses[3], statuses), false);

  const urgentWaiting = makeRepair({ statusId: 'in_attesa', urgent: true });
  const movedToDiagnosi = buildStatusChangeRepairUpdate(urgentWaiting, statuses[1], statuses, 'Admin');
  assert.equal(movedToDiagnosi.statusId, 'in_diagnosi');
  assert.equal(movedToDiagnosi.urgent, false);

  const movedToKo = applyKoDiagnosticFeeToRepair(urgentWaiting, statuses[5], false, 0, {
    statuses,
    operatorName: 'Admin',
  });
  assert.equal(movedToKo.statusId, 'ko');
  assert.equal(movedToKo.urgent, false);

  // Moving from In Diagnosi to In Lavorazione / Riparato / Consegnato clears urgent
  const urgentDiagnosi = makeRepair({ statusId: 'in_diagnosi', urgent: true });
  const movedToWork = buildStatusChangeRepairUpdate(urgentDiagnosi, statuses[2], statuses, 'Admin');
  assert.equal(movedToWork.urgent, false);
  const movedToReady = buildStatusChangeRepairUpdate(urgentDiagnosi, statuses[4], statuses, 'Admin');
  assert.equal(movedToReady.urgent, false);
  const movedToDelivered = buildStatusChangeRepairUpdate(urgentDiagnosi, statuses[6], statuses, 'Admin');
  assert.equal(movedToDelivered.urgent, false);

  // Moving from In Diagnosi to Attesa Ricambio keeps urgent untouched
  const movedToWaitingPart = buildStatusChangeRepairUpdate(urgentDiagnosi, statuses[3], statuses, 'Admin');
  assert.equal(movedToWaitingPart.urgent, true);
});

test('getRepairCalculatedTotalToPay returns ONLY Riquadro 4 calculated totalToPay when costItems exist', () => {
  // Quote alone without Riquadro 4 items -> null (do not show preventivo in Da pagare)
  assert.equal(
    getRepairCalculatedTotalToPay(makeRepair({ costItems: [], quoteAmount: 120, depositAmount: 20 })),
    null
  );

  // With Riquadro 4 items, discount, and deposit -> exact totalToPay
  assert.equal(
    getRepairCalculatedTotalToPay(
      makeRepair({
        quoteAmount: 200,
        costItems: [
          { id: '1', description: 'Display OLED', type: 'ricambio', quantity: 1, unitPrice: 150 },
          { id: '2', description: 'Manodopera', type: 'manodopera', quantity: 1, unitPrice: 50 },
        ],
        repairDiscount: 15,
        depositAmount: 40,
      })
    ),
    145
  );

  // Fully covered by deposit -> 0 (still calculated because items exist)
  assert.equal(
    getRepairCalculatedTotalToPay(
      makeRepair({
        costItems: [{ id: '1', description: 'Batteria', type: 'ricambio', quantity: 1, unitPrice: 50 }],
        depositAmount: 50,
      })
    ),
    0
  );
});

test('resolveRepairListFieldNavigation routes each repair list field directly to its exact Riquadro and input ID', () => {
  assert.deepEqual(resolveRepairListFieldNavigation('ticketNumber'), { tab: 1, elementId: 'rep-ticket-number' });
  assert.deepEqual(resolveRepairListFieldNavigation('acceptanceDate'), { tab: 1, elementId: 'rep-acceptance-datetime' });
  assert.deepEqual(resolveRepairListFieldNavigation('customer'), { tab: 1, elementId: 'rep-lastName' });
  assert.deepEqual(resolveRepairListFieldNavigation('phone'), { tab: 1, elementId: 'rep-phone' });
  assert.deepEqual(resolveRepairListFieldNavigation('deviceType'), { tab: 2, elementId: 'rep-device-type' });
  assert.deepEqual(resolveRepairListFieldNavigation('brand'), { tab: 2, elementId: 'rep-brand' });
  assert.deepEqual(resolveRepairListFieldNavigation('model'), { tab: 2, elementId: 'rep-model' });
  assert.deepEqual(resolveRepairListFieldNavigation('unlock'), { tab: 2, elementId: 'rep-unlock-code' });
  assert.deepEqual(resolveRepairListFieldNavigation('unlock', { unlockCodePrivacy: true }), {
    tab: 2,
    elementId: 'rep-unlock-privacy',
  });
  assert.deepEqual(resolveRepairListFieldNavigation('estimatedDeliveryDate'), {
    tab: 3,
    elementId: 'rep-estimated-delivery-date',
  });
  assert.deepEqual(resolveRepairListFieldNavigation('quote'), { tab: 3, elementId: 'rep-quote-amount' });
  assert.deepEqual(resolveRepairListFieldNavigation('totalToPay'), { tab: 4, elementId: 'rep-total-to-pay' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-privacy'), { tab: 2, elementId: 'rep-unlock-privacy' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-aesthetic'), { tab: 2, elementId: 'rep-aesthetic-notes' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-courtesy'), { tab: 3, elementId: 'rep-courtesy-device-flag' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-warranty'), { tab: 3, elementId: 'rep-warranty-90-days' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-deliveryNotes'), { tab: 4, elementId: 'rep-delivery-notes-flag' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-signature'), { tab: 5, elementId: 'repair-panel-5' });
  assert.deepEqual(resolveRepairListFieldNavigation('info-attachments'), { tab: 6, elementId: 'repair-panel-6' });
});

test('getDailyTeamQuote returns a consistent quote per Italian day and rotates daily across all 4 themes', () => {
  const morning = getDailyTeamQuote(new Date('2026-12-11T08:00:00+01:00'));
  const evening = getDailyTeamQuote(new Date('2026-12-11T22:30:00+01:00'));
  const nextDay = getDailyTeamQuote(new Date('2026-12-12T08:00:00+01:00'));

  assert.equal(morning.dateKey, '2026-12-11');
  assert.equal(evening.dateKey, '2026-12-11');
  assert.equal(morning.text, evening.text);
  assert.equal(morning.theme, evening.theme);

  assert.equal(nextDay.dateKey, '2026-12-12');
  assert.notEqual(nextDay.text, morning.text);
  assert.notEqual(nextDay.theme, morning.theme);

  // 4 consecutive days cover all 4 themes: Simpatico, Motivazionale, Empatico, Emotivo
  const themes = new Set(
    [11, 12, 13, 14].map((d) => getDailyTeamQuote(new Date(`2026-12-${d}T12:00:00+01:00`)).theme)
  );
  assert.deepEqual(themes, new Set(['Simpatico', 'Motivazionale', 'Empatico', 'Emotivo']));
  assert.ok(DAILY_TEAM_QUOTES.length >= 28);
});

test('evaluateRepairStagnation follows exact 5-day (+auto-sollecito), 8-day repeat, and 9+ day daily schedule until status change', () => {
  const statuses = [
    { id: 'attesa', label: 'In Attesa', color: '#D97706', icon: 'Clock', visible: true, order: 1 },
    { id: 'in_diagnosi', label: 'In Diagnosi', color: '#7C3AED', icon: 'Search', visible: true, order: 2 },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'Wrench', visible: true, order: 3 },
    { id: 'consegnato', label: 'Consegnato', color: '#64748B', icon: 'CheckCheck', visible: true, order: 4 },
  ];

  const makeStagnantRepair = (overrides: Record<string, unknown> = {}) => ({
    id: 'rep_stag_1',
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
    reportedIssue: 'Display rotto',
    internalNotes: '',
    urgent: false,
    statusId: 'in_diagnosi',
    statusHistory: [
      {
        id: 'h1',
        fromStatusId: null,
        toStatusId: 'attesa',
        changedAt: '2026-11-28T09:00:00+01:00',
        operatorName: 'Admin',
      },
      {
        id: 'h2',
        fromStatusId: 'attesa',
        toStatusId: 'in_diagnosi',
        changedAt: '2026-12-01T14:30:00+01:00',
        operatorName: 'Admin',
      },
    ],
    costItems: [],
    vatRate: 22,
    pricesIncludeVat: true,
    createdAt: '2026-11-28T09:00:00+01:00',
    updatedAt: '2026-12-01T14:30:00+01:00',
    ...overrides,
  });

  const baseRepair = makeStagnantRepair();
  assert.equal(getRepairCurrentStatusSince(baseRepair), '2026-12-01T14:30:00+01:00');

  // Day 4 (Dec 5): no reminder, no auto-sollecito
  const day4 = evaluateRepairStagnation(baseRepair, statuses, '2026-12-05');
  assert.equal(day4.daysInStatus, 4);
  assert.equal(day4.stage, null);
  assert.equal(day4.shouldAutoEnableSollecito, false);
  assert.equal(day4.shouldShowReminderPopup, false);

  // Day 5 (Dec 6): 1st popup + auto-enable sollecito
  const day5 = evaluateRepairStagnation(baseRepair, statuses, '2026-12-06');
  assert.equal(day5.daysInStatus, 5);
  assert.equal(day5.stage, 'day_5');
  assert.equal(day5.shouldAutoEnableSollecito, true);
  assert.equal(day5.shouldShowReminderPopup, true);
  assert.equal(day5.reminderKey, 'in_diagnosi:2026-12-01:day_5');

  // After acknowledging day 5 and enabling sollecito -> silent on day 5, day 6, day 7
  const ackedDay5 = makeStagnantRepair({
    urgent: true,
    stagnationSollecitoKey: day5.episodeKey,
    stagnationReminderAckKey: day5.reminderKey,
  });
  assert.equal(evaluateRepairStagnation(ackedDay5, statuses, '2026-12-06').shouldShowReminderPopup, false);
  assert.equal(evaluateRepairStagnation(ackedDay5, statuses, '2026-12-07').shouldShowReminderPopup, false);
  assert.equal(evaluateRepairStagnation(ackedDay5, statuses, '2026-12-08').shouldShowReminderPopup, false);
  assert.equal(evaluateRepairStagnation(ackedDay5, statuses, '2026-12-08').shouldAutoEnableSollecito, false);

  // Day 8 (Dec 9): 2nd popup fires automatically!
  const day8 = evaluateRepairStagnation(ackedDay5, statuses, '2026-12-09');
  assert.equal(day8.daysInStatus, 8);
  assert.equal(day8.stage, 'day_8');
  assert.equal(day8.shouldShowReminderPopup, true);
  assert.equal(day8.reminderKey, 'in_diagnosi:2026-12-01:day_8');

  const ackedDay8 = makeStagnantRepair({
    urgent: true,
    stagnationSollecitoKey: day8.episodeKey,
    stagnationReminderAckKey: day8.reminderKey,
  });
  assert.equal(evaluateRepairStagnation(ackedDay8, statuses, '2026-12-09').shouldShowReminderPopup, false);

  // Day 9 (Dec 10): daily popup starts!
  const day9 = evaluateRepairStagnation(ackedDay8, statuses, '2026-12-10');
  assert.equal(day9.daysInStatus, 9);
  assert.equal(day9.stage, 'daily');
  assert.equal(day9.shouldShowReminderPopup, true);
  assert.equal(day9.reminderKey, 'in_diagnosi:2026-12-01:day_9');

  const ackedDay9 = makeStagnantRepair({
    urgent: true,
    stagnationSollecitoKey: day9.episodeKey,
    stagnationReminderAckKey: day9.reminderKey,
  });
  assert.equal(evaluateRepairStagnation(ackedDay9, statuses, '2026-12-10').shouldShowReminderPopup, false);

  // Day 10 (Dec 11): fires again daily!
  const day10 = evaluateRepairStagnation(ackedDay9, statuses, '2026-12-11');
  assert.equal(day10.daysInStatus, 10);
  assert.equal(day10.stage, 'daily');
  assert.equal(day10.shouldShowReminderPopup, true);
  assert.equal(day10.reminderKey, 'in_diagnosi:2026-12-01:day_10');

  // Changing status on Day 10 resets stagnation immediately!
  const moved = buildStatusChangeRepairUpdate(
    ackedDay9,
    statuses[2],
    statuses,
    'Admin',
    '2026-12-11T10:00:00+01:00'
  );
  const movedWithHistory = {
    ...moved,
    statusHistory: [
      ...ackedDay9.statusHistory,
      {
        id: 'h3',
        fromStatusId: 'in_diagnosi',
        toStatusId: 'in_lavorazione',
        changedAt: '2026-12-11T10:00:00+01:00',
        operatorName: 'Admin',
      },
    ],
  };
  assert.equal(movedWithHistory.stagnationSollecitoKey, undefined);
  assert.equal(movedWithHistory.stagnationReminderAckKey, undefined);
  const afterChange = evaluateRepairStagnation(movedWithHistory, statuses, '2026-12-11');
  assert.equal(afterChange.daysInStatus, 0);
  assert.equal(afterChange.stage, null);
  assert.equal(afterChange.shouldShowReminderPopup, false);

  // Delivered repairs never trigger stagnation reminders
  const delivered = makeStagnantRepair({
    statusId: 'consegnato',
    statusHistory: [
      {
        id: 'hd1',
        fromStatusId: 'in_diagnosi',
        toStatusId: 'consegnato',
        changedAt: '2026-12-01T10:00:00+01:00',
        operatorName: 'Admin',
      },
    ],
  });
  assert.equal(evaluateRepairStagnation(delivered, statuses, '2026-12-20').stage, null);

  // evaluateStagnantRepairs sorts most stagnant first
  const list = evaluateStagnantRepairs(
    [
      makeStagnantRepair({ id: 'r5', ticketNumber: 'RIP-5', statusHistory: [{ id: 'a', fromStatusId: null, toStatusId: 'in_diagnosi', changedAt: '2026-12-06T09:00:00+01:00', operatorName: 'Admin' }] }),
      makeStagnantRepair({ id: 'r10', ticketNumber: 'RIP-10', statusHistory: [{ id: 'b', fromStatusId: null, toStatusId: 'in_diagnosi', changedAt: '2026-12-01T09:00:00+01:00', operatorName: 'Admin' }] }),
      delivered,
    ],
    statuses,
    '2026-12-11'
  );
  assert.deepEqual(list.map((e) => e.repairId), ['r10', 'r5']);
});

test('quote purchase VAT helpers add +22% for Acquisto IVA esclusa and enforce mutual exclusion with Acquisto IVA inclusa', () => {
  // Pure +22% calculation
  assert.equal(calculatePurchasePriceWithVat(0), 0);
  assert.equal(calculatePurchasePriceWithVat(-10), 0);
  assert.equal(calculatePurchasePriceWithVat(100), 122);
  assert.equal(calculatePurchasePriceWithVat(25), 30.5);
  assert.equal(calculatePurchasePriceWithVat(41.5), 50.63);

  // Both empty -> both fields usable
  const empty = resolveQuotePurchaseVatState(0, 0);
  assert.equal(empty.activeField, null);
  assert.equal(empty.exclDisabled, false);
  assert.equal(empty.inclDisabled, false);
  assert.equal(empty.effectivePurchasePrice, 0);

  // Entering Acquisto IVA esclusa -> computes +22% and disables Acquisto IVA inclusa
  const excl = resolveQuotePurchaseVatState(100, 0);
  assert.equal(excl.activeField, 'excl');
  assert.equal(excl.exclDisabled, false);
  assert.equal(excl.inclDisabled, true);
  assert.equal(excl.effectivePurchasePrice, 122);
  assert.equal(excl.addedVatAmount, 22);
  assert.equal(calculateAutoQuoteCustomerPrice(excl.effectivePurchasePrice, 60).customerPrice, 179);

  // Entering Acquisto IVA inclusa -> uses value directly and disables Acquisto IVA esclusa
  const incl = resolveQuotePurchaseVatState(0, 85);
  assert.equal(incl.activeField, 'incl');
  assert.equal(incl.exclDisabled, true);
  assert.equal(incl.inclDisabled, false);
  assert.equal(incl.effectivePurchasePrice, 85);
  assert.equal(incl.addedVatAmount, 0);
  assert.equal(calculateAutoQuoteCustomerPrice(incl.effectivePurchasePrice, 60).customerPrice, 149);

  // Initial field restoration when reopening saved quotes
  assert.deepEqual(
    getInitialQuotePurchaseFields({
      purchasePrice: 122,
      purchasePriceVatMode: 'excl',
      purchasePriceExclVat: 100,
    }),
    { exclAmount: 100, inclAmount: 0 }
  );
  assert.deepEqual(
    getInitialQuotePurchaseFields({
      purchasePrice: 85,
      purchasePriceVatMode: 'incl',
    }),
    { exclAmount: 0, inclAmount: 85 }
  );
  assert.deepEqual(
    getInitialQuotePurchaseFields({
      purchasePrice: 55,
    }),
    { exclAmount: 0, inclAmount: 55 }
  );
  assert.deepEqual(getInitialQuotePurchaseFields({ purchasePrice: 0 }), {
    exclAmount: 0,
    inclAmount: 0,
  });
});

test('buildQuoteWhatsAppMessage and generateQuotePdf compose customizable WhatsApp quote messages and valid A4 PDF bytes', () => {
  const msg = buildQuoteWhatsAppMessage({
    shopName: 'RiparaSoft Milano',
    shopPhone: '02 1234567',
    customerName: 'Marco Bellini',
    category: 'SCHERMO',
    brand: 'APPLE',
    model: 'iPhone 15 Pro',
    quality: 'ORIGINALE',
    customerPrice: 179,
    validityDays: 15,
    notes: 'Ricambio disponibile in 24h.',
  });

  assert.ok(msg.includes('Gentile Marco Bellini,'));
  assert.ok(msg.includes('RiparaSoft Milano'));
  assert.ok(msg.includes('APPLE iPhone 15 Pro'));
  assert.ok(msg.includes('SCHERMO'));
  assert.ok(msg.includes('ORIGINALE'));
  assert.ok(msg.includes('179,00'));
  assert.ok(msg.includes('15 giorni'));
  assert.ok(msg.includes('Ricambio disponibile in 24h.'));
  assert.ok(msg.includes('PDF riepilogativo'));

  const filename = buildQuotePdfFilename({
    brand: 'APPLE',
    model: 'iPhone 15 Pro',
    issuedAtIso: '2026-12-11T10:00:00Z',
  });
  assert.equal(filename, 'Preventivo_APPLE_iPhone_15_Pro_2026-12-11.pdf');

  const pdfBytes = generateQuotePdf({
    category: 'SCHERMO',
    brand: 'APPLE',
    model: 'iPhone 15 Pro',
    quality: 'ORIGINALE',
    customerPrice: 179,
    customerName: 'Marco Bellini',
    customerPhone: '333 4829104',
    validityDays: 15,
    notes: 'Garanzia 90 giorni inclusa.',
    issuedAtIso: '2026-12-11T10:00:00Z',
    shop: {
      shopName: 'RiparaSoft Milano',
      shopAddress: 'Via Roma 10, Milano',
      shopPhone: '02 1234567',
      shopEmail: 'info@riparasoft.it',
      shopVatNumber: 'IT01234567890',
      shopOpeningHours: 'Lun-Ven 9-19',
    },
  });

  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.byteLength > 1000);
  const pdfText = new TextDecoder('latin1').decode(pdfBytes);
  assert.ok(pdfText.startsWith('%PDF-1.4\n'));
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'));
  assert.ok(pdfText.includes('PREVENTIVO'));
  assert.ok(pdfText.includes('RiparaSoft Milano'));
  assert.ok(pdfText.includes('APPLE iPhone 15 Pro'));
  assert.ok(pdfText.includes('Marco Bellini'));
  assert.ok(pdfText.includes('179,00'));
});

test('isVisibleInOrdersList removes available laboratory spares from Orders while keeping counter accessories and routing search to Preventivi', () => {
  // Laboratory spare parts: visible while pending/ordered/unavailable, removed once disponibile
  assert.equal(isVisibleInOrdersList({ itemType: 'ricambio', category: 'Schermo', status: 'da_ordinare' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'ricambio', category: 'Schermo', status: 'ordinato' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'ricambio', category: 'Schermo', status: 'non_disponibile' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'ricambio', category: 'Schermo', status: 'disponibile' }), false);

  // Counter accessories: remain visible across all statuses including disponibile and consegnato
  assert.equal(isVisibleInOrdersList({ itemType: 'accessorio', category: 'Accessorio al banco', status: 'da_ordinare' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'accessorio', category: 'Accessorio al banco', status: 'ordinato' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'accessorio', category: 'Accessorio al banco', status: 'disponibile' }), true);
  assert.equal(isVisibleInOrdersList({ itemType: 'accessorio', category: 'Accessorio al banco', status: 'consegnato' }), true);

  // Global search routes a lab spare with linkedTicketNumber to preventivi once it becomes disponibile
  const arrivedLabSpare: SparePart = {
    id: 'sp_arrived_lab',
    itemType: 'ricambio',
    category: 'Batteria',
    brand: 'Apple',
    model: 'iPhone 14 Pro',
    quality: 'Originale',
    price: 79,
    quantity: 1,
    status: 'disponibile',
    linkedTicketNumber: '15-2026',
    customerName: 'Bianchi Giulia',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-12T10:00:00.000Z',
  };
  const searchRes = searchAllWorkspaceData(
    {
      repairs: [],
      customers: [],
      spares: [arrivedLabSpare],
      appointments: [],
      reminders: [],
      statuses: [],
    },
    'iPhone 14 Pro'
  );
  assert.equal(searchRes.totalCount, 1);
  assert.equal(searchRes.results[0].category, 'preventivi');
  assert.equal(searchRes.countsByCategory.ordini_laboratorio, 0);
  assert.equal(searchRes.countsByCategory.preventivi, 1);
});

test('multi-item quote pricing, discounts, multi-item PDF/WhatsApp, and Preventivi PDF/Excel list export', () => {
  const items = [
    {
      category: 'Schermo',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      quality: 'Originale',
      unitPrice: 180,
      quantity: 1,
    },
    {
      category: 'Batteria',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      quality: 'Compatibile',
      unitPrice: 60,
      quantity: 2,
    },
  ];

  // Percentage discount: subtotal = 180 + 120 = 300 -> 10% = 30 -> final 270
  const pctSummary = calculateQuotePricingSummary(items, { type: 'percent', value: 10 });
  assert.equal(pctSummary.subtotal, 300);
  assert.equal(pctSummary.discountAmount, 30);
  assert.equal(pctSummary.finalTotal, 270);
  assert.equal(pctSummary.discountLabel, 'Sconto 10%');

  // Fixed discount capped at subtotal
  const fixedSummary = calculateQuotePricingSummary(items, { type: 'fixed', value: 45 });
  assert.equal(fixedSummary.subtotal, 300);
  assert.equal(fixedSummary.discountAmount, 45);
  assert.equal(fixedSummary.finalTotal, 255);
  const cappedSummary = calculateQuotePricingSummary(items, { type: 'fixed', value: 999 });
  assert.equal(cappedSummary.discountAmount, 300);
  assert.equal(cappedSummary.finalTotal, 0);

  // Multi-item WhatsApp message includes unit prices, subtotal, discount, and final total
  const waMsg = buildQuoteWhatsAppMessage({
    shopName: 'RiparaSoft Lab',
    customerName: 'Luca Verdi',
    items,
    discount: { type: 'percent', value: 10 },
    validityDays: 10,
  });
  assert.ok(waMsg.includes('1× Schermo Apple iPhone 15 Pro'));
  assert.ok(waMsg.includes('2× Batteria Apple iPhone 15 Pro'));
  assert.ok(waMsg.includes('60,00'));
  assert.ok(waMsg.includes('120,00'));
  assert.ok(waMsg.includes('300,00'));
  assert.ok(waMsg.includes('Sconto 10%'));
  assert.ok(waMsg.includes('270,00'));

  // Multi-item PDF filename & binary content
  assert.equal(
    buildQuotePdfFilename({ itemCount: 2, issuedAtIso: '2026-12-12T10:00:00Z' }),
    'Preventivo_2_Ricambi_2026-12-12.pdf'
  );
  const multiPdfBytes = generateQuotePdf({
    items,
    discount: { type: 'percent', value: 10 },
    customerName: 'Luca Verdi',
    issuedAtIso: '2026-12-12T10:00:00Z',
    shop: {
      shopName: 'RiparaSoft Lab',
      shopAddress: 'Via Torino 20, Milano',
      shopPhone: '02 7654321',
      shopEmail: 'info@riparasoft.it',
      shopVatNumber: 'IT09876543210',
      shopOpeningHours: 'Lun-Ven 9-19',
    },
  });
  const multiPdfText = new TextDecoder('latin1').decode(multiPdfBytes);
  assert.ok(multiPdfText.startsWith('%PDF-1.4\n'));
  assert.ok(multiPdfText.trimEnd().endsWith('%%EOF'));
  assert.ok(multiPdfText.includes('RIEPILOGO RICAMBI E INTERVENTI'));
  assert.ok(multiPdfText.includes('Sconto 10%'));
  assert.ok(multiPdfText.includes('270,00'));

  // Spares list export filenames
  assert.equal(
    buildSparesExportFilename('pdf', 'all', '2026-12-12T10:00:00Z'),
    'Listino_Preventivi_Intera_Lista_2026-12-12.pdf'
  );
  assert.equal(
    buildSparesExportFilename('excel', 'selected', '2026-12-12T10:00:00Z'),
    'Listino_Preventivi_Selezionati_2026-12-12.xls'
  );

  const sampleSpares: SparePart[] = [
    {
      id: 'sp_exp_1',
      itemType: 'ricambio',
      category: 'Schermo',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      quality: 'Originale',
      supplier: 'Fornitore A',
      purchasePrice: 95,
      laborCost: 45,
      price: 180,
      quantity: 1,
      status: 'disponibile',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
    {
      id: 'sp_exp_2',
      itemType: 'ricambio',
      category: 'Batteria',
      brand: 'Samsung',
      model: 'Galaxy S24',
      quality: 'Service Pack',
      supplier: 'Fornitore B',
      purchasePrice: 28,
      laborCost: 25,
      price: 69,
      quantity: 1,
      status: 'da_ordinare',
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  ];

  // Spares list PDF export
  const listPdfBytes = generateSparesListPdf({
    spares: sampleSpares,
    scopeLabel: 'Ricambi selezionati (2)',
    issuedAtIso: '2026-12-12T10:00:00Z',
    shop: {
      shopName: 'RiparaSoft Lab',
      shopAddress: 'Via Torino 20, Milano',
      shopPhone: '02 7654321',
      shopEmail: 'info@riparasoft.it',
      shopVatNumber: 'IT09876543210',
      shopOpeningHours: 'Lun-Ven 9-19',
    },
  });
  const listPdfText = new TextDecoder('latin1').decode(listPdfBytes);
  assert.ok(listPdfText.startsWith('%PDF-1.4\n'));
  assert.ok(listPdfText.trimEnd().endsWith('%%EOF'));
  assert.ok(listPdfText.includes('iPhone 15 Pro'));
  assert.ok(listPdfText.includes('Galaxy S24'));
  assert.ok(listPdfText.includes('249,00'));

  // Spares list Excel SpreadsheetML export
  const excelXml = generateSparesListExcel(sampleSpares, 'Selezionati');
  assert.ok(excelXml.includes('<Workbook'));
  assert.ok(excelXml.includes('ss:Name="Selezionati"'));
  assert.ok(excelXml.includes('iPhone 15 Pro'));
  assert.ok(excelXml.includes('Galaxy S24'));
  assert.ok(excelXml.includes('TOTALE (2 articoli)'));
  assert.ok(excelXml.includes('249.00'));
});

test('description-only Calcola prezzo multi-item quote renders full-width description column in PDF and clean WhatsApp message', () => {
  const calcItems = [
    {
      category: 'Sostituzione schermo OLED iPhone 15 Pro',
      brand: '',
      model: '',
      quality: '',
      unitPrice: 189,
      quantity: 1,
    },
    {
      category: 'Cambio batteria originale iPhone 15 Pro',
      brand: '',
      model: '',
      quality: '',
      unitPrice: 79,
      quantity: 1,
    },
  ];

  const waMsg = buildQuoteWhatsAppMessage({
    shopName: 'RiparaSoft',
    customerName: 'Giulia Neri',
    items: calcItems,
    discount: { type: 'fixed', value: 18 },
    validityDays: 15,
  });
  assert.ok(waMsg.includes('1× Sostituzione schermo OLED iPhone 15 Pro — 189,00'));
  assert.ok(waMsg.includes('1× Cambio batteria originale iPhone 15 Pro — 79,00'));
  assert.ok(waMsg.includes('268,00'));
  assert.ok(waMsg.includes('250,00'));
  assert.ok(!waMsg.includes('Dispositivo'));

  const pdfBytes = generateQuotePdf({
    items: calcItems,
    discount: { type: 'fixed', value: 18 },
    customerName: 'Giulia Neri',
    issuedAtIso: '2026-12-12T10:00:00Z',
    shop: {
      shopName: 'RiparaSoft',
      shopAddress: 'Via Roma 48, Milano',
      shopPhone: '02 89401122',
      shopEmail: 'info@riparasoft.it',
      shopVatNumber: 'IT09876543210',
      shopOpeningHours: 'Lun-Ven 9-19',
    },
  });
  const pdfText = new TextDecoder('latin1').decode(pdfBytes);
  assert.ok(pdfText.startsWith('%PDF-1.4\n'));
  assert.ok(pdfText.trimEnd().endsWith('%%EOF'));
  assert.ok(pdfText.includes('DESCRIZIONE RICAMBIO / INTERVENTO'));
  assert.ok(pdfText.includes('Sostituzione schermo OLED iPhone 15 Pro'));
  assert.ok(pdfText.includes('Cambio batteria originale iPhone 15 Pro'));
  assert.ok(pdfText.includes('250,00'));
  assert.ok(!pdfText.includes('(Dispositivo)'));
});

test('quick repair helpers sanitize delivery time, resolve 3 statuses (In attesa/Riparato/Consegnato), and build synced payload', () => {
  assert.equal(sanitizeDeliveryTimeInput('9:30'), '09:30');
  assert.equal(sanitizeDeliveryTimeInput('18:45'), '18:45');
  assert.equal(sanitizeDeliveryTimeInput('25:00'), '');
  assert.equal(sanitizeDeliveryTimeInput('invalid'), '');

  const resolved = resolveQuickRepairStatuses([
    { id: 'attesa', label: 'In Attesa', color: '#D97706', icon: 'Clock', visible: true, order: 0 },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'Wrench', visible: true, order: 4 },
    { id: 'pronto', label: 'Riparato', color: '#16A34A', icon: 'CheckCircle2', visible: true, order: 6 },
    { id: 'consegnato', label: 'Consegnato', color: '#475569', icon: 'CheckCheck', visible: true, order: 7 },
  ]);
  assert.deepEqual(
    resolved.map((s) => ({ key: s.key, statusId: s.statusId, label: s.label })),
    [
      { key: 'attesa', statusId: 'attesa', label: 'In attesa' },
      { key: 'pronto', statusId: 'pronto', label: 'Riparato' },
      { key: 'consegnato', statusId: 'consegnato', label: 'Consegnato' },
    ]
  );

  // Accepted quote syncs quick repair cost item, alternative phone, and unlock credentials
  const acceptedPayload = buildQuickRepairPayload(
    {
      customerFirstName: 'Luca',
      customerLastName: 'Bianchi',
      customerPhone: '333 1112223',
      customerPhone2: ' 06 99887766 ',
      brand: 'Apple',
      model: 'iPhone 14',
      unlockCode: ' 2580 ',
      unlockPattern: [1, 2, 5, 8],
      reportedIssue: 'Batteria scarica',
      quoteAmount: 79,
      quoteDecision: 'accepted',
      estimatedDeliveryDate: '2026-12-13',
      estimatedDeliveryTime: '17:30',
      repairNotes: 'Sostituita batteria originale',
      statusId: 'pronto',
    },
    {
      id: 'existing-qr-1',
      customerEmail: 'luca.bianchi@example.it',
    } as RepairTicket
  );
  assert.equal(acceptedPayload.quickRepair, true);
  assert.equal(acceptedPayload.customerPhone2, '06 99887766');
  assert.equal(acceptedPayload.customerEmail, 'luca.bianchi@example.it');
  assert.equal(acceptedPayload.unlockCode, '2580');
  assert.deepEqual(acceptedPayload.unlockPattern, [1, 2, 5, 8]);
  assert.equal(acceptedPayload.unlockCodePrivacy, false);
  assert.equal(acceptedPayload.estimatedDeliveryTime, '17:30');
  assert.equal(acceptedPayload.quoteConfirmed, true);
  assert.equal(acceptedPayload.quoteRejected, false);
  assert.equal(acceptedPayload.costItems?.length, 1);
  assert.equal(acceptedPayload.costItems?.[0].id, QUICK_REPAIR_QUOTE_ITEM_ID);
  assert.equal(acceptedPayload.costItems?.[0].unitPrice, 79);

  // Rejected quote clears quick repair cost item
  const rejectedPayload = buildQuickRepairPayload({
    customerFirstName: 'Luca',
    customerLastName: 'Bianchi',
    customerPhone: '333 1112223',
    brand: 'Apple',
    model: 'iPhone 14',
    reportedIssue: 'Batteria scarica',
    quoteAmount: 79,
    quoteDecision: 'rejected',
    estimatedDeliveryTime: '18:00',
    repairNotes: '',
    statusId: 'attesa',
  });
  assert.equal(rejectedPayload.quoteConfirmed, false);
  assert.equal(rejectedPayload.quoteRejected, true);
  assert.deepEqual(rejectedPayload.costItems, []);
});

test('quick repair required-field validation, Enter-key progression, and spare-parts autocomplete pool', () => {
  const emptyValues = {
    'qr-lastname': '',
    'qr-firstname': '',
    'qr-phone': '',
    'qr-brand': '',
    'qr-model': '',
    'qr-issue': '',
  };
  assert.deepEqual(
    validateQuickRepairRequiredFields(emptyValues).map((m) => m.id),
    ['qr-lastname', 'qr-firstname', 'qr-phone', 'qr-brand', 'qr-model', 'qr-issue']
  );

  // Enter advances sequentially across all 6 required fields
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-lastname', emptyValues), 'qr-firstname');
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-firstname', emptyValues), 'qr-phone');
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-phone', emptyValues), 'qr-brand');
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-brand', emptyValues), 'qr-model');
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-model', emptyValues), 'qr-issue');

  // If customer fields are already populated (e.g. from rubrica), Enter jumps to next empty required field (Marca)
  const customerFilled = {
    'qr-lastname': 'Rossi',
    'qr-firstname': 'Marco',
    'qr-phone': '3331234567',
    'qr-brand': '',
    'qr-model': '',
    'qr-issue': '',
  };
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-lastname', customerFilled), 'qr-brand');

  // If on last field (guasto) and an earlier field is empty, wraps back to first empty required field
  const missingBrand = {
    'qr-lastname': 'Rossi',
    'qr-firstname': 'Marco',
    'qr-phone': '3331234567',
    'qr-brand': '',
    'qr-model': 'iPhone 15',
    'qr-issue': 'Schermo rotto',
  };
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-issue', missingBrand), 'qr-brand');

  // When all 6 are filled, validation passes and Enter advances sequentially through fields
  const allFilled = { ...missingBrand, 'qr-brand': 'Apple' };
  assert.deepEqual(validateQuickRepairRequiredFields(allFilled), []);
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-lastname', allFilled), 'qr-firstname');
  assert.equal(resolveQuickRepairEnterNextFieldId('qr-issue', allFilled), null);

  // Spare parts suggestion pool merges saved repair part presets + existing catalog spares cleanly
  const suggestions = buildQuickRepairPartSuggestions(undefined, [
    { category: 'Batteria', brand: 'Apple', model: 'iPhone 15 Pro' },
    { category: 'DISPLAY OLED', brand: '', model: '' },
  ]);
  assert.ok(suggestions.includes('DISPLAY OLED'));
  assert.ok(suggestions.includes('BATTERIA'));
  assert.ok(suggestions.includes('BATTERIA APPLE IPHONE 15 PRO'));
  assert.equal(suggestions.filter((s) => s === 'DISPLAY OLED').length, 1);
});

test('formatSafeItalianDate and formatSafeItalianDateTime safely handle invalid or missing timestamps', () => {
  assert.equal(formatSafeItalianDate('2026-06-15T10:30:00.000Z'), '15/06/2026');
  assert.equal(formatSafeItalianDate(''), '—');
  assert.equal(formatSafeItalianDate(null), '—');
  assert.equal(formatSafeItalianDate(undefined), '—');
  assert.equal(formatSafeItalianDate('not-a-date'), '—');

  const formattedDt = formatSafeItalianDateTime('2026-06-15T10:30:00.000Z');
  assert.match(formattedDt, /15\/06\/2026/);
  assert.equal(formatSafeItalianDateTime(''), '—');
  assert.equal(formatSafeItalianDateTime(null), '—');
  assert.equal(formatSafeItalianDateTime('invalid-timestamp'), '—');
});

test('inspectBlockedDatabaseCharacters, sanitizeSafeDatabaseText, and sanitizeSafeFilename strip crash/corruption chars while keeping Italian text intact', () => {
  // Normal Italian text with accents, apostrophes, inches quote, slash, dash, euro stays untouched
  const normal = 'L’iPhone 15 Pro 6.7" — Display rotto (€199,00) / Cliente: Niccolò D\'Amico';
  const cleanCheck = inspectBlockedDatabaseCharacters(normal);
  assert.equal(cleanCheck.hadBlockedChars, false);
  assert.equal(cleanCheck.sanitized, normal);

  // NULL bytes, control chars, BOM, Bidi override, lone surrogate, and < > \ ` { } | are stripped
  const malicious = 'Mario\u0000Rossi <script>alert(`x`)</script> C:\\temp|{a}\u202E\uFEFF\uD800ok\u0007';
  const inspected = inspectBlockedDatabaseCharacters(malicious);
  assert.equal(inspected.hadBlockedChars, true);
  assert.equal(inspected.sanitized, 'MarioRossi scriptalert(x)/script C:tempaok');
  assert.ok(inspected.blockedChars.includes('carattere NULL'));
  assert.ok(inspected.blockedChars.includes('<'));
  assert.ok(inspected.blockedChars.includes('>'));
  assert.ok(inspected.blockedChars.includes('\\'));
  assert.ok(inspected.blockedChars.includes('{'));
  assert.ok(inspected.blockedChars.includes('}'));
  assert.ok(inspected.blockedChars.includes('|'));
  assert.ok(inspected.blockedChars.includes('carattere Unicode non valido'));

  // Valid surrogate pairs (emoji) are preserved while lone surrogates are removed
  const withValidEmoji = 'Test 📱 ok \uD800broken';
  assert.equal(sanitizeSafeDatabaseText(withValidEmoji), 'Test 📱 ok broken');

  // Multiline notes preserve \n (normalizing \r\n) while single-line replaces line breaks with spaces
  assert.equal(
    sanitizeSafeDatabaseText('Riga 1\r\nRiga 2\u0000', { multiline: true }),
    'Riga 1\nRiga 2'
  );
  assert.equal(sanitizeSafeDatabaseText('Riga 1\nRiga 2', { multiline: false }), 'Riga 1 Riga 2');

  // Unlock symbol mode keeps normal password punctuation like { } | while blocking control chars and < > \ `
  assert.equal(
    sanitizeSafeDatabaseText('Pass!{123}|<bad>\\\u0000', { allowUnlockSymbols: true }),
    'Pass!{123}|bad'
  );

  // Preset message template mode allows { } placeholders while still blocking |, <, >, \, `, and control chars
  assert.equal(
    sanitizeSafeDatabaseText('Gentile {cliente}, scheda {scheda} |<x>`\\\u0000', {
      multiline: true,
      strictTicketMode: true,
      allowBraces: true,
    }),
    'Gentile {cliente}, scheda {scheda} x'
  );

  // Safe filename strips path traversal and OS-forbidden symbols
  assert.equal(
    sanitizeSafeFilename('../../foto:<test>*?.jpg\u0000', 'foto.jpg'),
    '. . foto test .jpg'
  );
});

test('sanitizeElementStyleSelector and normalizeElementColorOverrides allow safe element overrides and block CSS injection', () => {
  // Valid deterministic element selectors
  assert.equal(
    sanitizeElementStyleSelector('[data-testid="quick-repair-btn"]'),
    '[data-testid="quick-repair-btn"]'
  );
  assert.equal(sanitizeElementStyleSelector('#main-header'), '#main-header');
  assert.equal(
    sanitizeElementStyleSelector('aside > nav:nth-of-type(1) > button:nth-of-type(2)'),
    'aside > nav:nth-of-type(1) > button:nth-of-type(2)'
  );

  // Rejects CSS injection attempts, invalid characters, and empty/huge selectors
  assert.equal(sanitizeElementStyleSelector('body { background: red }'), '');
  assert.equal(sanitizeElementStyleSelector('div; @import url(evil.css)'), '');
  assert.equal(sanitizeElementStyleSelector('button /* comment */'), '');
  assert.equal(sanitizeElementStyleSelector('a[href="javascript:alert(1)"]'), '');
  assert.equal(sanitizeElementStyleSelector('div\\3c script'), '');
  assert.equal(sanitizeElementStyleSelector(''), '');

  const normalized = normalizeElementColorOverrides({
    '[data-testid="btn-save"]': {
      bgHex: '#2563eb',
      textHex: '#ffffff',
      borderHex: '#1e40af',
      borderForceSolid: true,
      label: 'Pulsante «Salva»',
    },
    'aside > nav > button:nth-of-type(2)': {
      bgHex: '#FEF3C7',
      textHex: 'not-a-color',
      borderHex: 'invalid-border',
      borderForceSolid: true,
      label: 'Voce menu',
    },
    '#border-only': {
      borderHex: '#dc2626',
    },
    'body { color: red }': {
      bgHex: '#000000',
      textHex: '#FFFFFF',
    },
    '#empty-colors': {
      bgHex: 'invalid',
      textHex: '',
      borderHex: '',
    },
    __proto__: {
      bgHex: '#FF0000',
    },
  });

  assert.deepEqual(normalized, {
    '[data-testid="btn-save"]': {
      bgHex: '#2563EB',
      textHex: '#FFFFFF',
      borderHex: '#1E40AF',
      borderForceSolid: true,
      label: 'Pulsante «Salva»',
    },
    'aside > nav > button:nth-of-type(2)': {
      bgHex: '#FEF3C7',
      label: 'Voce menu',
    },
    '#border-only': {
      borderHex: '#DC2626',
    },
  });

  // Integrates cleanly with normalizeAppTheme and countCustomThemeOverrides
  const theme = normalizeAppTheme({
    ...DEFAULT_APP_THEME,
    elementOverrides: normalized,
  });
  assert.equal(Object.keys(theme.elementOverrides || {}).length, 3);
  assert.equal(countCustomThemeOverrides(theme), 3);
});

test('composeCounterOrderCustomerName and validateCounterOrderDraft support split Cognome and Nome', () => {
  assert.equal(composeCounterOrderCustomerName('Mario', 'Rossi'), 'Mario Rossi');
  assert.equal(composeCounterOrderCustomerName('', 'Rossi'), 'Rossi');
  assert.equal(composeCounterOrderCustomerName('Mario', ''), 'Mario');
  assert.equal(composeCounterOrderCustomerName('', '', 'Cliente Legacy'), 'Cliente Legacy');

  const bothMissing = validateCounterOrderDraft({
    customerLastName: '',
    customerFirstName: '',
    customerPhone: '3331234567',
    model: 'Custodia MagSafe',
    price: 29.9,
    depositAmount: 10,
  });
  assert.equal(bothMissing.valid, false);
  assert.deepEqual(bothMissing.missingKeys, ['customerLastName', 'customerFirstName']);
  assert.ok(bothMissing.errorMessage.includes('Cognome'));
  assert.ok(bothMissing.errorMessage.includes('Nome'));

  const onlyFirstMissing = validateCounterOrderDraft({
    customerLastName: 'Rossi',
    customerFirstName: '   ',
    customerPhone: '3331234567',
    model: 'Custodia MagSafe',
    price: 29.9,
    depositAmount: 10,
  });
  assert.equal(onlyFirstMissing.valid, false);
  assert.deepEqual(onlyFirstMissing.missingKeys, ['customerFirstName']);

  const validSplit = validateCounterOrderDraft({
    customerLastName: 'Rossi',
    customerFirstName: 'Mario',
    customerPhone: '3331234567',
    model: 'Custodia MagSafe',
    price: 29.9,
    depositAmount: 10,
  });
  assert.equal(validSplit.valid, true);
  assert.deepEqual(validSplit.missingKeys, []);
});

test('canTransitionRepairToStatus blocks Consegnato when IMEI/Seriale has zero characters and allows it with >= 1 char', () => {
  assert.equal(hasValidImeiOrSerialForDelivery(''), false);
  assert.equal(hasValidImeiOrSerialForDelivery('   '), false);
  assert.equal(hasValidImeiOrSerialForDelivery('A'), true);
  assert.equal(hasValidImeiOrSerialForDelivery('356789012345678'), true);

  // Blocked on Consegnato when empty or whitespace-only
  const blockedEmpty = canTransitionRepairToStatus({ imeiOrSerial: '' }, 'consegnato');
  assert.equal(blockedEmpty.allowed, false);
  if (!blockedEmpty.allowed) {
    assert.equal(blockedEmpty.reason, DELIVERED_IMEI_REQUIRED_ERROR);
  }

  const blockedSpaces = canTransitionRepairToStatus(
    { imeiOrSerial: '   ' },
    { id: 'custom_deliv', label: 'Consegnato' }
  );
  assert.equal(blockedSpaces.allowed, false);

  // Allowed on non-delivered statuses even if IMEI is empty
  assert.deepEqual(canTransitionRepairToStatus({ imeiOrSerial: '' }, 'attesa'), { allowed: true });
  assert.deepEqual(canTransitionRepairToStatus({ imeiOrSerial: '' }, 'pronto'), { allowed: true });

  // Allowed on Consegnato once at least 1 character is entered
  assert.deepEqual(canTransitionRepairToStatus({ imeiOrSerial: '1' }, 'consegnato'), {
    allowed: true,
  });
  assert.deepEqual(
    canTransitionRepairToStatus(
      { imeiOrSerial: '356789012345678' },
      { id: 'consegnato', label: 'Consegnato' }
    ),
    { allowed: true }
  );

  // Quick repair payload preserves sanitized imeiOrSerial
  const qrPayload = buildQuickRepairPayload({
    customerFirstName: 'Luca',
    customerLastName: 'Bianchi',
    customerPhone: '3339998887',
    brand: 'Apple',
    model: 'iPhone 15',
    imeiOrSerial: ' 35678901234567899 ',
    reportedIssue: 'Schermo rotto',
    quoteAmount: 120,
    quoteDecision: 'accepted',
    estimatedDeliveryTime: '18:00',
    repairNotes: 'Display sostituito',
    statusId: 'consegnato',
  });
  assert.equal(qrPayload.imeiOrSerial, '356789012345678');
});

test('getAppointmentsPendingGoogleSync identifies unsynced active and modified synced appointments', () => {
  const base = {
    customerName: 'Mario Rossi',
    phone: '3331234567',
    deviceModel: 'iPhone 15',
    reason: 'Cambio batteria',
    date: '2026-06-15',
    timeSlot: '10:00 - 10:30',
    createdAt: '2026-06-10T09:00:00.000Z',
  };

  const pending = getAppointmentsPendingGoogleSync([
    {
      ...base,
      id: 'apt_unsynced',
      status: 'confermato',
      updatedAt: '2026-06-10T09:00:00.000Z',
    },
    {
      ...base,
      id: 'apt_cancelled_unsynced',
      status: 'annullato',
      updatedAt: '2026-06-10T09:00:00.000Z',
    },
    {
      ...base,
      id: 'apt_synced_fresh',
      status: 'confermato',
      googleEventId: 'gcal_1',
      googleSyncedAt: '2026-06-10T09:00:00.000Z',
      updatedAt: '2026-06-10T09:00:02.000Z',
    },
    {
      ...base,
      id: 'apt_synced_modified',
      status: 'completato',
      googleEventId: 'gcal_2',
      googleSyncedAt: '2026-06-10T09:00:00.000Z',
      updatedAt: '2026-06-10T09:05:00.000Z',
    },
    {
      ...base,
      id: 'apt_synced_missing_ts',
      status: 'confermato',
      googleEventId: 'gcal_3',
      updatedAt: '2026-06-10T09:00:00.000Z',
    },
  ]);

  assert.deepEqual(
    pending.map((a) => a.id),
    ['apt_unsynced', 'apt_synced_modified', 'apt_synced_missing_ts']
  );
});

test('shouldPrintDeliveryReceiptOnHandover skips printing when delivery total is zero and prints when positive', () => {
  const emptyRepair = makeRepair({ costItems: [] });
  assert.equal(getDeliveryHandoverTotal(emptyRepair), 0);
  assert.equal(shouldPrintDeliveryReceiptOnHandover(emptyRepair), false);

  const freeWarrantyRepair = makeRepair({
    costItems: [{ id: 'ci_free', description: 'Garanzia', type: 'manodopera', quantity: 1, unitPrice: 0 }],
  });
  assert.equal(getDeliveryHandoverTotal(freeWarrantyRepair), 0);
  assert.equal(shouldPrintDeliveryReceiptOnHandover(freeWarrantyRepair), false);

  const fullyDiscountedRepair = makeRepair({
    costItems: [{ id: 'ci_disc', description: 'Display', type: 'ricambio', quantity: 1, unitPrice: 80 }],
    repairDiscount: 80,
  });
  assert.equal(getDeliveryHandoverTotal(fullyDiscountedRepair), 0);
  assert.equal(shouldPrintDeliveryReceiptOnHandover(fullyDiscountedRepair), false);

  const fullyPrepaidRepair = makeRepair({
    costItems: [{ id: 'ci_dep', description: 'Batteria', type: 'ricambio', quantity: 1, unitPrice: 50 }],
    depositAmount: 50,
  });
  assert.equal(getDeliveryHandoverTotal(fullyPrepaidRepair), 0);
  assert.equal(shouldPrintDeliveryReceiptOnHandover(fullyPrepaidRepair), false);

  const payableRepair = makeRepair({
    costItems: [{ id: 'ci_pay', description: 'Display OLED', type: 'ricambio', quantity: 1, unitPrice: 120 }],
    repairDiscount: 10,
    depositAmount: 30,
  });
  assert.equal(getDeliveryHandoverTotal(payableRepair), 80);
  assert.equal(shouldPrintDeliveryReceiptOnHandover(payableRepair), true);
});

test('getOrdersSidebarCounts counts da_ordinare, ordinato, and visible arrivati while ignoring Preventivi catalog spares', () => {
  const counts = getOrdersSidebarCounts([
    { itemType: 'ricambio', category: 'Schermo', status: 'da_ordinare' },
    { itemType: 'accessorio', category: 'Accessorio al banco', status: 'da_ordinare' },
    { itemType: 'ricambio', category: 'Batteria', status: 'ordinato' },
    { itemType: 'accessorio', category: 'Accessorio al banco', status: 'ordinato' },
    { itemType: 'accessorio', category: 'Accessorio al banco', status: 'disponibile' },
    // Laboratory catalog spare already available in Preventivi (not in Ordini list)
    { itemType: 'ricambio', category: 'Schermo', status: 'disponibile' },
    // Delivered or unavailable orders do not belong to any of the 3 active buckets
    { itemType: 'accessorio', category: 'Accessorio al banco', status: 'consegnato' },
    { itemType: 'ricambio', category: 'Connettore', status: 'non_disponibile' },
  ]);

  assert.deepEqual(counts, {
    daOrdinare: 2,
    ordinati: 2,
    arrivati: 1,
  });
});

test('findCustomerForAppointment and buildRepairPrefillFromAppointment support split Cognome and Nome fields', () => {
  const customers: Customer[] = [
    {
      id: 'cust_deluca',
      firstName: 'Marco',
      lastName: 'De Luca',
      phone: '333 1112233',
      phone2: '',
      email: 'marco@example.com',
      notes: '',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    },
  ];

  // Matches multi-word surname directly via split fields even without customerName
  const matched = findCustomerForAppointment(customers, {
    customerLastName: 'De Luca',
    customerFirstName: 'Marco',
  });
  assert.equal(matched?.id, 'cust_deluca');

  // Prefill preserves multi-word lastName when customer is not yet in rubrica
  const prefill = buildRepairPrefillFromAppointment(
    {
      customerName: 'Marco De Luca',
      customerFirstName: 'Marco',
      customerLastName: 'De Luca',
      phone: '333 9998877',
      deviceModel: 'iPhone 15 Pro',
      reason: 'Cambio vetro',
    },
    []
  );
  assert.equal(prefill.prefillCustomer.firstName, 'Marco');
  assert.equal(prefill.prefillCustomer.lastName, 'De Luca');
  assert.equal(prefill.prefillCustomer.phone, '333 9998877');
});

test('DEFAULT_USED_VALUATION_LINKS exposes the 3 configured valuation portals and sanitizeUsedValuationUrl blocks unsafe schemes', () => {
  assert.equal(DEFAULT_USED_VALUATION_LINKS.length, 3);
  assert.equal(DEFAULT_USED_VALUATION_LINKS[0].label, 'Valutazione 1');
  assert.equal(
    DEFAULT_USED_VALUATION_LINKS[0].url,
    'https://ireplace.valutaora.it/gds/valuate'
  );
  assert.equal(DEFAULT_USED_VALUATION_LINKS[1].label, 'Valutazione 2');
  assert.equal(DEFAULT_USED_VALUATION_LINKS[1].url, 'https://trovausati.it/valuta');
  assert.equal(DEFAULT_USED_VALUATION_LINKS[2].label, 'Valutazione 3');
  assert.equal(DEFAULT_USED_VALUATION_LINKS[2].url, 'https://www.rebuy.it/vendere');

  // Auto-prefixes https:// for bare domains and allows http/https
  assert.equal(
    sanitizeUsedValuationUrl('trovausati.it/valuta'),
    'https://trovausati.it/valuta'
  );
  assert.equal(
    sanitizeUsedValuationUrl('https://www.rebuy.it/vendere'),
    'https://www.rebuy.it/vendere'
  );
  assert.equal(
    extractDisplayHostFromUrl('https://www.rebuy.it/vendere'),
    'rebuy.it'
  );

  // Rejects dangerous schemes and malformed inputs
  assert.equal(sanitizeUsedValuationUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeUsedValuationUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeUsedValuationUrl('file:///etc/passwd'), '');
  assert.equal(sanitizeUsedValuationUrl(''), '');
});

test('normalizeUsedValuationLinks supports custom additions, removals, empty list, and defaults', () => {
  // Undefined/null returns default 3 links
  const defaults = normalizeUsedValuationLinks(undefined);
  assert.equal(defaults.length, 3);

  // Explicit empty array is preserved (user removed all buttons)
  assert.deepEqual(normalizeUsedValuationLinks([]), []);

  // Custom links are sanitized and unsafe entries are dropped
  const custom = normalizeUsedValuationLinks([
    { id: 'c1', label: 'Portale A', url: 'https://example.com/a' },
    { id: 'c2', label: 'Malicious', url: 'javascript:void(0)' },
    { id: 'c3', label: 'Portale B', url: 'valuta.example.it/usato' },
  ]);
  assert.equal(custom.length, 2);
  assert.equal(custom[0].label, 'Portale A');
  assert.equal(custom[1].url, 'https://valuta.example.it/usato');

  // Payment method normalization & Italian time formatting
  assert.equal(normalizeUsedPurchasePaymentMethod('bonifico'), 'bonifico');
  assert.equal(normalizeUsedPurchasePaymentMethod('contanti'), 'contanti');
  assert.equal(normalizeUsedPurchasePaymentMethod('altro'), 'contanti');
  assert.match(getItalianTimeInputValue(new Date('2026-06-15T10:05:00Z')), /^\d{2}:\d{2}$/);
});

test('isValidUsedPurchaseDocumentDataUrl validates safe document attachments and extractCityFromShopAddress parses Italian addresses', () => {
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD='),
    true
  );
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    ),
    true
  );
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl('data:application/pdf;base64,JVBERi0xLjQK'),
    true
  );
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl('/api/media/0123456789abcdef0123456789abcdef.pdf'),
    true
  );
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl('/api/media/0123456789abcdef0123456789abcdef.jpg'),
    true
  );

  // Rejects SVG, HTML, path traversal, javascript, and empty values
  assert.equal(
    isValidUsedPurchaseDocumentDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    false
  );
  assert.equal(isValidUsedPurchaseDocumentDataUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isValidUsedPurchaseDocumentDataUrl('/api/media/../../etc/passwd.pdf'), false);
  assert.equal(isValidUsedPurchaseDocumentDataUrl('javascript:alert(1)'), false);
  assert.equal(isValidUsedPurchaseDocumentDataUrl(''), false);

  // City extraction for A4 purchase form footer
  assert.equal(extractCityFromShopAddress('Via Roma 12, 20121 Milano (MI)'), 'Milano (MI)');
  assert.equal(extractCityFromShopAddress('Corso Italia 45 - 00198 Roma RM'), 'Roma RM');
  assert.equal(extractCityFromShopAddress('Via Garibaldi 8, Torino'), 'Torino');
  assert.equal(extractCityFromShopAddress(''), '');
});

test('used purchase progressive numbering generates gap-free numbers, enforces uniqueness, and backfills legacy records', () => {
  assert.equal(sanitizeUsedPurchaseProgressiveNumber('  007  '), '007');
  assert.equal(sanitizeUsedPurchaseProgressiveNumber('  '), '');

  // Empty list starts at 1
  assert.equal(findNextUsedPurchaseProgressiveNumber([]), '1');

  // Sequential list advances to 4
  assert.equal(
    findNextUsedPurchaseProgressiveNumber([
      { progressiveNumber: '1' },
      { progressiveNumber: '2' },
      { progressiveNumber: '3' },
    ]),
    '4'
  );

  // Gap filling: if #2 was deleted or renumbered, next generated number fills 2 without creating holes
  assert.equal(
    findNextUsedPurchaseProgressiveNumber([
      { progressiveNumber: '1' },
      { progressiveNumber: '3' },
      { progressiveNumber: '4' },
    ]),
    '2'
  );

  // Custom alphanumeric entries do not break gap detection; leading-zero numeric forms are respected
  assert.equal(
    findNextUsedPurchaseProgressiveNumber([
      { progressiveNumber: '01' },
      { progressiveNumber: '2-bis' },
      { progressiveNumber: '3' },
    ]),
    '2'
  );

  // Duplicate detection normalizes whitespace, casing, and leading zeros, while allowing self edits
  const existing = [
    { id: 'u1', progressiveNumber: '1' },
    { id: 'u2', progressiveNumber: '02' },
    { id: 'u3', progressiveNumber: 'A-10' },
  ];
  assert.equal(hasDuplicateUsedPurchaseProgressiveNumber(existing, '2'), true);
  assert.equal(hasDuplicateUsedPurchaseProgressiveNumber(existing, ' 002 '), true);
  assert.equal(hasDuplicateUsedPurchaseProgressiveNumber(existing, 'a-10'), true);
  assert.equal(hasDuplicateUsedPurchaseProgressiveNumber(existing, '2', 'u2'), false);
  assert.equal(hasDuplicateUsedPurchaseProgressiveNumber(existing, '3'), false);

  // Backfill fills missing progressive numbers chronologically without touching already-numbered records
  const backfilled = backfillUsedPurchaseProgressiveNumbers([
    { id: 'b', createdAt: '2026-02-01T10:00:00.000Z', purchaseDate: '2026-02-01', purchaseTime: '10:00' },
    {
      id: 'c',
      progressiveNumber: '2',
      createdAt: '2026-03-01T10:00:00.000Z',
      purchaseDate: '2026-03-01',
      purchaseTime: '10:00',
    },
    { id: 'a', createdAt: '2026-01-01T10:00:00.000Z', purchaseDate: '2026-01-01', purchaseTime: '10:00' },
  ]);
  const byId = Object.fromEntries(backfilled.map((item) => [item.id, item.progressiveNumber]));
  assert.equal(byId.a, '1');
  assert.equal(byId.c, '2');
  assert.equal(byId.b, '3');
});

test('formatQuoteSpareAvailability and buildQuoteWhatsAppMessage include spare availability and expected arrival timing', () => {
  assert.equal(formatQuoteSpareAvailability('disponibile', '', '2026-12-25'), 'Ricambio disponibile in sede');
  assert.equal(formatQuoteSpareAvailability('da_ordinare', '', '2026-12-25'), 'Ricambio da ordinare');
  assert.equal(
    formatQuoteSpareAvailability('da_ordinare', '2026-12-25', '2026-12-25'),
    'Ricambio da ordinare — arrivo previsto oggi (25/12/2026)'
  );
  assert.equal(
    formatQuoteSpareAvailability('da_ordinare', '2026-12-26', '2026-12-25'),
    'Ricambio da ordinare — arrivo previsto in 1 giorno (26/12/2026)'
  );
  assert.equal(
    formatQuoteSpareAvailability('da_ordinare', '2026-12-28', '2026-12-25'),
    'Ricambio da ordinare — arrivo previsto in 3 giorni (28/12/2026)'
  );

  const singleMsg = buildQuoteWhatsAppMessage({
    shopName: 'RiparaLab',
    todayIso: '2026-12-25',
    items: [
      {
        category: 'SCHERMO',
        brand: 'APPLE',
        model: 'iPhone 15 Pro',
        quality: 'ORIGINALE',
        quantity: 1,
        unitPrice: 289,
        availability: 'da_ordinare',
        expectedArrivalDate: '2026-12-28',
      },
    ],
  });
  assert.match(singleMsg, /Disponibilità: Ricambio da ordinare — arrivo previsto in 3 giorni \(28\/12\/2026\)/);

  const multiMsg = buildQuoteWhatsAppMessage({
    shopName: 'RiparaLab',
    todayIso: '2026-12-25',
    items: [
      {
        category: 'SCHERMO',
        brand: 'APPLE',
        model: 'iPhone 15 Pro',
        quality: 'ORIGINALE',
        quantity: 1,
        unitPrice: 289,
        availability: 'disponibile',
      },
      {
        category: 'BATTERIA',
        brand: 'APPLE',
        model: 'iPhone 15 Pro',
        quality: 'OEM',
        quantity: 1,
        unitPrice: 89,
        availability: 'da_ordinare',
        expectedArrivalDate: '2026-12-27',
      },
    ],
  });
  assert.match(multiMsg, /Ricambio disponibile in sede/);
  assert.match(multiMsg, /Ricambio da ordinare — arrivo previsto in 2 giorni \(27\/12\/2026\)/);
});
