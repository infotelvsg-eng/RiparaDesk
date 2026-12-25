import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import type { RepairTicket, StatusConfig } from './types';
import {
  analyzeImportedColumns,
  buildImportedRepairDrafts,
  buildRepairsExportTable,
  filterRepairsByYear,
  generateRepairsGoogleSheetsCsv,
  generateRepairsHtmlExport,
  generateRepairsPdfExport,
  generateRepairsRtfExport,
  generateRepairsXlsExport,
  getRepairCreationYear,
  groupRepairsByYear,
  isSupportedRepairImportFilename,
  parseRepairImportFileBytes,
  type RepairColumnMappingTarget,
} from './repairImportExport';

const STATUSES: StatusConfig[] = [
  { id: 'in_attesa', label: 'In Attesa', color: '#f59e0b', icon: 'clock', visible: true, order: 1 },
  { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563eb', icon: 'wrench', visible: true, order: 2 },
  { id: 'pronto', label: 'Pronto', color: '#10b981', icon: 'check', visible: true, order: 3 },
];

function makeRepair(overrides: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: 'rep_1',
    ticketNumber: '12-2026',
    customerId: 'cust_1',
    customerFirstName: 'Mario',
    customerLastName: 'Rossi',
    customerPhone: '+39 347 1122334',
    customerEmail: 'mario@example.com',
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    imeiOrSerial: '356984102345678',
    unlockCode: '1234',
    reportedIssue: 'Display rotto con righe verdi, già testato',
    estimatedDeliveryDate: '2026-12-15',
    quoteAmount: 240.5,
    quoteConfirmed: true,
    depositAmount: 50,
    internalNotes: 'Cliente urgente <test>',
    statusId: 'in_lavorazione',
    statusHistory: [],
    costItems: [],
    vatRate: 22,
    pricesIncludeVat: true,
    createdAt: '2026-06-10T10:30:00.000Z',
    updatedAt: '2026-06-10T10:30:00.000Z',
    ...overrides,
  };
}

function buildMinimalZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = new TextEncoder().encode(file.name);
    const compressed = zlib.deflateRawSync(file.data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const lhv = new DataView(lh.buffer);
    lhv.setUint32(0, 0x04034b50, true);
    lhv.setUint16(4, 20, true);
    lhv.setUint16(8, 8, true); // deflate
    lhv.setUint32(18, compressed.length, true);
    lhv.setUint32(22, file.data.length, true);
    lhv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cd.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, 8, true);
    cdv.setUint32(20, compressed.length, true);
    cdv.setUint32(24, file.data.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    localParts.push(lh, compressed);
    cdParts.push(cd);
    offset += lh.length + compressed.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const all = [...localParts, ...cdParts, eocd];
  const total = all.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of all) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

test('year grouping and filtering isolate repairs by creation year', () => {
  const r2024 = makeRepair({ id: 'a', createdAt: '2024-03-12T09:00:00.000Z' });
  const r2025a = makeRepair({ id: 'b', createdAt: '2025-07-01T14:00:00.000Z' });
  const r2025b = makeRepair({ id: 'c', createdAt: '2025-11-20T18:00:00.000Z' });
  const r2026 = makeRepair({ id: 'd', createdAt: '2026-01-15T10:00:00.000Z' });

  assert.equal(getRepairCreationYear(r2024), 2024);
  assert.deepEqual(groupRepairsByYear([r2024, r2025a, r2025b, r2026]), [
    { year: 2026, count: 1 },
    { year: 2025, count: 2 },
    { year: 2024, count: 1 },
  ]);
  assert.equal(filterRepairsByYear([r2024, r2025a, r2025b, r2026], 2025).length, 2);
  assert.equal(filterRepairsByYear([r2024, r2025a, r2025b, r2026], 'all').length, 4);
});

test('file extension validation allows only XLS/XLSX, PDF, RTF, HTML, and Google Sheets CSV/TSV', () => {
  for (const ok of ['a.xls', 'a.xlsx', 'a.pdf', 'a.rtf', 'a.html', 'a.htm', 'a.csv', 'a.tsv']) {
    assert.equal(isSupportedRepairImportFilename(ok), true, `${ok} should be accepted`);
  }
  for (const bad of ['a.json', 'a.txt', 'a.exe', 'a.png', 'a.docx', 'noext']) {
    assert.equal(isSupportedRepairImportFilename(bad), false, `${bad} should be rejected`);
  }
  assert.throws(() => parseRepairImportFileBytes('backup.json', new Uint8Array([123, 125])));
});

test('all 5 export formats round-trip back through the importer cleanly', () => {
  const repairs = [
    makeRepair(),
    makeRepair({
      id: 'rep_2',
      ticketNumber: '13-2026',
      customerFirstName: 'Giulia',
      customerLastName: 'Bianchi',
      brand: 'Samsung',
      model: 'Galaxy S24 Ultra',
      reportedIssue: 'Batteria scarica, connettore USB-C ossidato',
      quoteAmount: 120,
      quoteConfirmed: false,
      quoteRejected: true,
    }),
  ];
  const table = buildRepairsExportTable(repairs, STATUSES);
  const helpers = { inflateRawSync: zlib.inflateRawSync, inflateSync: zlib.inflateSync };

  // 1) XLS (Excel)
  const xls = generateRepairsXlsExport(table, 'Schede 2026');
  const parsedXls = parseRepairImportFileBytes('schede.xls', new TextEncoder().encode(xls), helpers);
  assert.equal(parsedXls.format, 'xls');
  assert.equal(parsedXls.headers.length, table.headers.length);
  assert.equal(parsedXls.rows.length, 2);
  assert.equal(parsedXls.rows[0][3], 'Mario');
  assert.equal(parsedXls.rows[0][12], 'Display rotto con righe verdi, già testato');

  // 2) HTML (also verifies XSS escaping)
  const html = generateRepairsHtmlExport(table, 'Schede <script>alert(1)</script>');
  assert.ok(!html.includes('<script>'));
  const parsedHtml = parseRepairImportFileBytes('schede.html', new TextEncoder().encode(html), helpers);
  assert.equal(parsedHtml.format, 'html');
  assert.equal(parsedHtml.rows.length, 2);
  assert.equal(parsedHtml.rows[0][23], 'Cliente urgente <test>');

  // 3) RTF
  const rtf = generateRepairsRtfExport(table, 'Schede 2026');
  assert.ok(rtf.startsWith('{\\rtf1'));
  const parsedRtf = parseRepairImportFileBytes('schede.rtf', new TextEncoder().encode(rtf), helpers);
  assert.equal(parsedRtf.format, 'rtf');
  assert.equal(parsedRtf.rows.length, 2);
  assert.equal(parsedRtf.rows[0][12], 'Display rotto con righe verdi, già testato');
  assert.equal(parsedRtf.rows[1][4], 'Bianchi');

  // 4) Google Fogli CSV
  const csv = generateRepairsGoogleSheetsCsv(table);
  const parsedCsv = parseRepairImportFileBytes('schede.csv', new TextEncoder().encode(csv), helpers);
  assert.equal(parsedCsv.format, 'google_sheets');
  assert.equal(parsedCsv.rows.length, 2);
  assert.equal(parsedCsv.rows[1][12], 'Batteria scarica, connettore USB-C ossidato');

  // 5) PDF
  const pdfBytes = generateRepairsPdfExport(table, 'Schede 2026');
  assert.equal(new TextDecoder().decode(pdfBytes.subarray(0, 5)), '%PDF-');
  const parsedPdf = parseRepairImportFileBytes('schede.pdf', pdfBytes, helpers);
  assert.equal(parsedPdf.format, 'pdf');
  assert.equal(parsedPdf.rows.length, 2);
  assert.equal(parsedPdf.rows[0][0], '12-2026');
  assert.equal(parsedPdf.rows[0][12], 'Display rotto con righe verdi, già testato');
});

test('real binary XLSX (ZIP + sharedStrings + sheet1) parses accurately', () => {
  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <si><t>Nome</t></si>
  <si><t>Marca</t></si>
  <si><t>Difetto</t></si>
  <si><t>Marco Polo</t></si>
  <si><t>Xiaomi</t></si>
  <si><t>Vetro crepato</t></si>
</sst>`;
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
    <row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c></row>
  </sheetData>
</worksheet>`;
  const zip = buildMinimalZip([
    { name: 'xl/sharedStrings.xml', data: new TextEncoder().encode(sharedStringsXml) },
    { name: 'xl/worksheets/sheet1.xml', data: new TextEncoder().encode(sheetXml) },
  ]);

  const parsed = parseRepairImportFileBytes('excel.xlsx', zip, {
    inflateRawSync: zlib.inflateRawSync,
  });
  assert.deepEqual(parsed.headers, ['Nome', 'Marca', 'Difetto']);
  assert.deepEqual(parsed.rows, [['Marco Polo', 'Xiaomi', 'Vetro crepato']]);
});

test('analyzeImportedColumns detects exact matches, prompts for Nome -> Nome e Cognome, and flags unknown columns', () => {
  const analysis = analyzeImportedColumns(['Marca', 'Nome', 'Guasto', 'Colonna Sconosciuta']);

  // Marca: exact match
  assert.equal(analysis[0].matchKind, 'exact');
  assert.equal(analysis[0].autoTarget, 'brand');

  // Nome (without separate Cognome): non-exact, suggests splitting into Nome e Cognome!
  assert.equal(analysis[1].matchKind, 'suggested');
  assert.equal(analysis[1].suggestedTarget, 'customerFullName');

  // Guasto: non-exact fuzzy match -> suggests Difetto
  assert.equal(analysis[2].matchKind, 'suggested');
  assert.equal(analysis[2].suggestedTarget, 'reportedIssue');

  // Colonna Sconosciuta: unknown -> defaults to __ignore__
  assert.equal(analysis[3].matchKind, 'unknown');
  assert.equal(analysis[3].suggestedTarget, '__ignore__');
});

test('buildImportedRepairDrafts respects per-row decisions, apply-all decisions, and ignored columns', () => {
  const rows = [
    ['Apple', 'Marco Polo', 'Display rotto', 'Ignorami'],
    ['Samsung', 'Anna Maria Verdi', 'Batteria gonfia', 'Ignorami 2'],
  ];

  const drafts = buildImportedRepairDrafts(
    rows,
    {
      perColumn: {
        0: 'brand',
        1: 'customerFullName', // e.g., Conferma e applica a tutti -> Nome e Cognome
        2: 'reportedIssue',
        3: '__ignore__', // unknown column excluded
      },
      perCell: {
        '0:2': '__ignore__', // e.g., user clicked Annulla on row 0 col 2
      },
    },
    STATUSES
  );

  assert.equal(drafts.length, 2);
  assert.equal(drafts[0].brand, 'Apple');
  assert.equal(drafts[0].customerFirstName, 'Marco');
  assert.equal(drafts[0].customerLastName, 'Polo');
  assert.equal(drafts[0].reportedIssue, undefined); // skipped on row 0

  assert.equal(drafts[1].brand, 'Samsung');
  assert.equal(drafts[1].customerFirstName, 'Anna');
  assert.equal(drafts[1].customerLastName, 'Maria Verdi');
  assert.equal(drafts[1].reportedIssue, 'Batteria gonfia');
});

test('unlockPattern (1..9) and quoteDescription round-trip without off-by-one corruption', () => {
  const ticket = makeRepair({
    unlockCode: '',
    unlockCodePrivacy: false,
    unlockPattern: [1, 2, 5, 9],
    quoteDescription: 'Display OLED originale + guarnizione impermeabile',
  });
  const table = buildRepairsExportTable([ticket], STATUSES);
  const unlockColIdx = table.headers.indexOf('PIN / Sblocco');
  const quoteDescColIdx = table.headers.indexOf('Descrizione preventivo');
  assert.ok(unlockColIdx >= 0);
  assert.ok(quoteDescColIdx >= 0);
  assert.equal(table.rows[0][unlockColIdx], 'Segno: 1-2-5-9');
  assert.equal(
    table.rows[0][quoteDescColIdx],
    'Display OLED originale + guarnizione impermeabile'
  );

  const analysis = analyzeImportedColumns(table.headers);
  const perColumn: Record<number, RepairColumnMappingTarget> = {};
  analysis.forEach((col, i) => {
    perColumn[i] = col.autoTarget ?? col.suggestedTarget;
  });
  const drafts = buildImportedRepairDrafts(table.rows, { perColumn, perCell: {} }, STATUSES);
  assert.equal(drafts.length, 1);
  assert.deepEqual(drafts[0].unlockPattern, [1, 2, 5, 9]);
  assert.equal(
    drafts[0].quoteDescription,
    'Display OLED originale + guarnizione impermeabile'
  );
});

test('HTML/XLS import ignores out-of-range numeric HTML entities without throwing RangeError', () => {
  const html = `<!doctype html><html><body><table>
    <thead><tr><th>Marca</th><th>Difetto</th></tr></thead>
    <tbody><tr><td>Apple</td><td>Test &#99999999; e &#xFFFFFF; OK &#65;</td></tr></tbody>
  </table></body></html>`;
  const parsed = parseRepairImportFileBytes('malformed.html', new TextEncoder().encode(html));
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0][0], 'Apple');
  assert.equal(parsed.rows[0][1], 'Test  e  OK A');
});

