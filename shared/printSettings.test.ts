import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PRINT_SETTINGS,
  getPrintProfileForDocument,
  isValidPrintProfileKey,
  normalizePrintProfileConfig,
  normalizePrintSettings,
  sanitizePrinterName,
} from './logic';
import { generatePrinterTestPagePdf, generateReceiptPdf } from './receiptPdf';
import type { RepairTicket, ShopSettings, StatusConfig } from './types';

const SAMPLE_STATUSES: StatusConfig[] = [
  { id: 'in_attesa', label: 'In attesa', color: '#f59e0b', icon: 'Clock', order: 0, visible: true },
  { id: 'pronto', label: 'Riparato', color: '#10b981', icon: 'CheckCircle2', order: 1, visible: true },
  { id: 'consegnato', label: 'Consegnato', color: '#3b82f6', icon: 'PackageCheck', order: 2, visible: true },
];

function createSampleSettings(): ShopSettings {
  return {
    shopName: 'RiparaSoft Lab',
    shopAddress: 'Via Roma 10, Milano',
    shopPhone: '02 1234567',
    shopEmail: 'info@riparasoft.it',
    shopVatNumber: 'IT12345678901',
    shopOpeningHours: 'Lun-Sab 09:00-19:00',
    defaultVatRate: 22,
    nasFolderLabel: 'default',
    statuses: SAMPLE_STATUSES,
    columns: [],
    printSettings: DEFAULT_PRINT_SETTINGS,
  };
}

function createSampleRepair(): RepairTicket {
  return {
    id: 'rep_test_print_1',
    ticketNumber: '42-2026',
    entryDate: '2026-05-10',
    createdAt: '2026-05-10T09:15:00.000Z',
    updatedAt: '2026-05-10T09:30:00.000Z',
    customerId: 'cust_test_1',
    customerFirstName: 'Mario',
    customerLastName: 'Rossi',
    customerPhone: '3331234567',
    customerEmail: 'mario.rossi@example.it',
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    imeiOrSerial: '356789012345678',
    unlockCode: '1234',
    reportedIssue: 'Display rotto',
    internalNotes: '',
    quoteDescription: 'Sostituzione schermo OLED originale',
    quoteAmount: 220,
    quoteConfirmed: true,
    depositAmount: 50,
    repairDiscount: 10,
    repairNotes: 'Display sostituito e testato',
    statusId: 'pronto',
    statusHistory: [],
    vatRate: 22,
    pricesIncludeVat: true,
    costItems: [
      {
        id: 'ci_1',
        description: 'Display OLED iPhone 15 Pro',
        type: 'ricambio',
        quantity: 1,
        unitPrice: 220,
      },
    ],
  };
}

test('sanitizePrinterName allows valid printer names and blocks unsafe inputs', () => {
  assert.equal(sanitizePrinterName('EPSON TM-T20III'), 'EPSON TM-T20III');
  assert.equal(sanitizePrinterName('HP_LaserJet_Pro (Front Desk)'), 'HP_LaserJet_Pro (Front Desk)');
  assert.equal(sanitizePrinterName('  Brother QL-800  '), 'Brother QL-800');

  // Blocks option-injection leading hyphens and shell/control characters
  assert.equal(sanitizePrinterName('-o media=A4'), '');
  assert.equal(sanitizePrinterName('--delete'), '');
  assert.equal(sanitizePrinterName('EPSON; rm -rf /'), '');
  assert.equal(sanitizePrinterName('Printer`whoami`'), '');
  assert.equal(sanitizePrinterName('Printer$HOME'), '');
  assert.equal(sanitizePrinterName('Line1\nLine2'), '');
  assert.equal(sanitizePrinterName('A'.repeat(200)), '');
  assert.equal(sanitizePrinterName(null), '');
});

test('normalizePrintSettings preserves all 4 document profiles with safe clamped values', () => {
  assert.equal(isValidPrintProfileKey('quickAcceptance'), true);
  assert.equal(isValidPrintProfileKey('quickDelivery'), true);
  assert.equal(isValidPrintProfileKey('repairAcceptance'), true);
  assert.equal(isValidPrintProfileKey('repairDelivery'), true);
  assert.equal(isValidPrintProfileKey('unknownProfile'), false);

  const defaults = normalizePrintSettings(undefined);
  assert.equal(defaults.quickAcceptance.paperFormat, 'thermal80mm');
  assert.equal(defaults.quickAcceptance.marginMm, 1.5);
  assert.equal(defaults.quickAcceptance.autoCut, true);
  assert.equal(defaults.quickDelivery.paperFormat, 'a4');
  assert.equal(defaults.repairAcceptance.paperFormat, 'thermal80mm');
  assert.equal(defaults.repairAcceptance.marginMm, 1.5);
  assert.equal(defaults.repairAcceptance.autoCut, true);
  assert.equal(defaults.repairDelivery.paperFormat, 'a4');

  const custom = normalizePrintSettings({
    quickAcceptance: {
      printerName: 'EPSON TM-T20III',
      directPrintEnabled: true,
      paperFormat: 'thermal80mm',
      copies: 99,
      marginMm: -5,
      orientation: 'landscape',
      autoFitSinglePage: true,
      autoCut: true,
      includeConditions: false,
    },
    repairDelivery: {
      printerName: '-malicious-flag',
      directPrintEnabled: true,
      paperFormat: 'a4',
      copies: 0,
      marginMm: 40,
      orientation: 'landscape',
      autoFitSinglePage: true,
      autoCut: false,
      includeConditions: true,
    },
  });

  assert.equal(custom.quickAcceptance.printerName, 'EPSON TM-T20III');
  assert.equal(custom.quickAcceptance.directPrintEnabled, true);
  assert.equal(custom.quickAcceptance.copies, 10);
  assert.equal(custom.quickAcceptance.marginMm, 0);
  // Thermal receipts force portrait orientation
  assert.equal(custom.quickAcceptance.orientation, 'portrait');
  assert.equal(custom.quickAcceptance.includeConditions, false);

  assert.equal(custom.repairDelivery.printerName, '');
  assert.equal(custom.repairDelivery.copies, 1);
  assert.equal(custom.repairDelivery.marginMm, 25);
  assert.equal(custom.repairDelivery.orientation, 'landscape');

  const settings = createSampleSettings();
  settings.printSettings = custom;
  assert.equal(getPrintProfileForDocument(settings, 'quickAcceptance').printerName, 'EPSON TM-T20III');
});

test('generateReceiptPdf and generatePrinterTestPagePdf emit valid PDF 1.4 documents for A4 and 80mm thermal', () => {
  const settings = createSampleSettings();
  const repair = createSampleRepair();

  const thermalProfile = normalizePrintProfileConfig(
    { paperFormat: 'thermal80mm', marginMm: 1.5, includeConditions: true },
    DEFAULT_PRINT_SETTINGS.quickAcceptance
  );
  const a4Profile = normalizePrintProfileConfig(
    { paperFormat: 'a4', marginMm: 8, orientation: 'portrait', includeConditions: true },
    DEFAULT_PRINT_SETTINGS.repairAcceptance
  );
  const a4Landscape = normalizePrintProfileConfig(
    { paperFormat: 'a4', marginMm: 10, orientation: 'landscape', includeConditions: true },
    DEFAULT_PRINT_SETTINGS.repairDelivery
  );

  for (const [mode, profile] of [
    ['accettazione', thermalProfile],
    ['consegna', thermalProfile],
    ['accettazione', a4Profile],
    ['consegna', a4Landscape],
  ] as const) {
    const bytes = generateReceiptPdf({
      mode,
      repair,
      settings,
      statuses: SAMPLE_STATUSES,
      profile,
      technicianName: 'Tecnico Test',
    });
    assert.ok(bytes.byteLength > 500);
    const text = Buffer.from(bytes).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4\n'));
    assert.ok(text.includes('%%EOF'));
    assert.ok(text.includes('42-2026'));
  }

  const testPageThermal = generatePrinterTestPagePdf({
    profileKey: 'quickAcceptance',
    profileLabel: 'Ricevuta accettazione',
    groupLabel: 'Riparazione veloce',
    profile: thermalProfile,
    shop: {
      shopName: settings.shopName,
      shopAddress: settings.shopAddress,
      shopPhone: settings.shopPhone,
    },
  });
  const testPageA4 = generatePrinterTestPagePdf({
    profileKey: 'repairDelivery',
    profileLabel: 'Ricevuta di consegna',
    groupLabel: 'Scheda di riparazione',
    profile: a4Profile,
    shop: {
      shopName: settings.shopName,
      shopAddress: settings.shopAddress,
      shopPhone: settings.shopPhone,
    },
  });

  assert.ok(Buffer.from(testPageThermal).toString('latin1').startsWith('%PDF-1.4\n'));
  assert.ok(Buffer.from(testPageA4).toString('latin1').startsWith('%PDF-1.4\n'));
});
