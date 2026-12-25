import { sanitizeUnlockPattern } from './logic';
import type { RepairTicket, StatusConfig } from './types';

export type RepairExportFormat = 'xls' | 'pdf' | 'rtf' | 'html' | 'google_sheets';

export const ALLOWED_REPAIR_IMPORT_EXTENSIONS = [
  '.xls',
  '.xlsx',
  '.pdf',
  '.rtf',
  '.html',
  '.htm',
  '.csv',
  '.tsv',
] as const;

export type RepairImportFieldKey =
  | 'ticketNumber'
  | 'createdAt'
  | 'estimatedDeliveryDate'
  | 'customerFirstName'
  | 'customerLastName'
  | 'customerFullName'
  | 'customerPhone'
  | 'customerPhone2'
  | 'customerEmail'
  | 'customerNotes'
  | 'deviceType'
  | 'brand'
  | 'model'
  | 'imeiOrSerial'
  | 'reportedIssue'
  | 'unlockCode'
  | 'deliveredAccessories'
  | 'aestheticNotes'
  | 'quoteDescription'
  | 'quoteAmount'
  | 'quoteStatus'
  | 'depositAmount'
  | 'repairDiscount'
  | 'statusId'
  | 'repairNotes'
  | 'deliveryNotes'
  | 'internalNotes'
  | 'assignedOperator'
  | 'urgent';

export type RepairColumnMappingTarget = RepairImportFieldKey | '__ignore__';

export interface RepairImportFieldSpec {
  key: RepairImportFieldKey;
  label: string;
  exportHeader: string;
  exactAliases: string[];
  fuzzyAliases: string[];
  isCompositeFullName?: boolean;
}

export const REPAIR_IMPORT_FIELDS: RepairImportFieldSpec[] = [
  {
    key: 'ticketNumber',
    label: 'Numero scheda',
    exportHeader: 'Numero scheda',
    exactAliases: ['numero scheda', 'n. scheda', 'n scheda', 'ticket', 'ticketnumber', 'codice scheda'],
    fuzzyAliases: ['scheda', 'numero', 'num', 'id scheda', 'pratica', 'numero pratica', 'codice'],
  },
  {
    key: 'createdAt',
    label: 'Data accettazione',
    exportHeader: 'Data accettazione',
    exactAliases: ['data accettazione', 'data ingresso', 'data caricamento', 'createdat', 'entrydate'],
    fuzzyAliases: ['data', 'accettazione', 'data apertura', 'data creazione', 'ingresso'],
  },
  {
    key: 'estimatedDeliveryDate',
    label: 'Consegna prevista',
    exportHeader: 'Consegna prevista',
    exactAliases: ['consegna prevista', 'data consegna prevista', 'estimateddeliverydate'],
    fuzzyAliases: ['consegna', 'data consegna', 'scadenza', 'ritiro previsto', 'prevista'],
  },
  {
    key: 'customerFirstName',
    label: 'Nome cliente',
    exportHeader: 'Nome cliente',
    exactAliases: ['nome cliente', 'customerfirstname', 'first name', 'firstname'],
    fuzzyAliases: ['first', 'nome proprio'],
  },
  {
    key: 'customerLastName',
    label: 'Cognome cliente',
    exportHeader: 'Cognome cliente',
    exactAliases: ['cognome cliente', 'cognome', 'customerlastname', 'last name', 'lastname'],
    fuzzyAliases: ['surname', 'family name'],
  },
  {
    key: 'customerFullName',
    label: 'Nome e Cognome (inserisci nei campi Nome e Cognome)',
    exportHeader: 'Cliente',
    exactAliases: ['nome e cognome', 'cognome e nome'],
    fuzzyAliases: [
      'nome',
      'cliente',
      'nominativo',
      'intestatario',
      'nome completo',
      'anagrafica',
      'utente',
      'ragione sociale',
      'name',
      'full name',
      'customer',
    ],
    isCompositeFullName: true,
  },
  {
    key: 'customerPhone',
    label: 'Cellulare',
    exportHeader: 'Cellulare',
    exactAliases: ['cellulare', 'telefono', 'recapito', 'customerphone', 'cell'],
    fuzzyAliases: ['tel', 'tel 1', 'telefono 1', 'numero telefono', 'mobile', 'phone', 'contatto', 'whatsapp'],
  },
  {
    key: 'customerPhone2',
    label: 'Telefono 2',
    exportHeader: 'Telefono 2',
    exactAliases: ['telefono 2', 'tel 2', 'customerphone2', 'cellulare 2'],
    fuzzyAliases: ['secondo telefono', 'altro telefono', 'phone 2', 'fisso'],
  },
  {
    key: 'customerEmail',
    label: 'Email cliente',
    exportHeader: 'Email',
    exactAliases: ['email', 'email cliente', 'e-mail', 'mail', 'customeremail'],
    fuzzyAliases: ['posta', 'indirizzo email', 'pec'],
  },
  {
    key: 'customerNotes',
    label: 'Note cliente',
    exportHeader: 'Note cliente',
    exactAliases: ['note cliente', 'customernotes'],
    fuzzyAliases: ['annotazioni cliente'],
  },
  {
    key: 'deviceType',
    label: 'Dispositivo',
    exportHeader: 'Dispositivo',
    exactAliases: ['dispositivo', 'tipologia dispositivo', 'tipo dispositivo', 'devicetype'],
    fuzzyAliases: ['tipo', 'tipologia', 'categoria dispositivo', 'apparato', 'device'],
  },
  {
    key: 'brand',
    label: 'Marca',
    exportHeader: 'Marca',
    exactAliases: ['marca', 'brand'],
    fuzzyAliases: ['produttore', 'costruttore', 'casa'],
  },
  {
    key: 'model',
    label: 'Modello',
    exportHeader: 'Modello',
    exactAliases: ['modello', 'model'],
    fuzzyAliases: ['modello dispositivo', 'articolo', 'prodotto'],
  },
  {
    key: 'imeiOrSerial',
    label: 'IMEI / Seriale',
    exportHeader: 'IMEI / Seriale',
    exactAliases: ['imei', 'imei / seriale', 'imei/seriale', 'seriale', 'imeiorserial'],
    fuzzyAliases: ['sn', 's/n', 'serial', 'serial number', 'codice imei', 'numero seriale'],
  },
  {
    key: 'reportedIssue',
    label: 'Difetto',
    exportHeader: 'Difetto',
    exactAliases: ['difetto', 'difetto riscontrato', 'problema', 'problema riscontrato', 'reportedissue'],
    fuzzyAliases: ['guasto', 'anomalia', 'descrizione difetto', 'descrizione problema', 'sintomo', 'issue', 'fault'],
  },
  {
    key: 'unlockCode',
    label: 'PIN / Codice sblocco',
    exportHeader: 'PIN / Sblocco',
    exactAliases: ['pin / sblocco', 'pin / segno', 'pin/segno', 'codice sblocco', 'unlockcode', 'pin'],
    fuzzyAliases: ['sblocco', 'passcode', 'password telefono', 'segno', 'codice'],
  },
  {
    key: 'deliveredAccessories',
    label: 'Accessori consegnati',
    exportHeader: 'Accessori consegnati',
    exactAliases: ['accessori consegnati', 'accessori', 'deliveredaccessories'],
    fuzzyAliases: ['dotazione', 'cavi', 'alimentatore'],
  },
  {
    key: 'aestheticNotes',
    label: 'Segni o rotture',
    exportHeader: 'Segni o rotture',
    exactAliases: ['segni o rotture', 'condizioni estetiche', 'aestheticnotes'],
    fuzzyAliases: ['stato estetico', 'graffi', 'rotture', 'condizioni'],
  },
  {
    key: 'quoteDescription',
    label: 'Descrizione preventivo',
    exportHeader: 'Descrizione preventivo',
    exactAliases: ['descrizione preventivo', 'quotedescription', 'ricambi preventivo'],
    fuzzyAliases: ['dettaglio preventivo', 'oggetto preventivo'],
  },
  {
    key: 'quoteAmount',
    label: 'Preventivo (€)',
    exportHeader: 'Preventivo (€)',
    exactAliases: ['preventivo (€)', 'preventivo', 'importo preventivo', 'quoteamount'],
    fuzzyAliases: ['importo', 'prezzo', 'costo', 'totale', 'prezzo stimato', 'costo stimato', 'stima'],
  },
  {
    key: 'quoteStatus',
    label: 'Esito preventivo',
    exportHeader: 'Esito preventivo',
    exactAliases: ['esito preventivo', 'stato preventivo'],
    fuzzyAliases: ['accettazione preventivo', 'preventivo accettato'],
  },
  {
    key: 'depositAmount',
    label: 'Acconto (€)',
    exportHeader: 'Acconto (€)',
    exactAliases: ['acconto (€)', 'acconto', 'depositamount'],
    fuzzyAliases: ['caparra', 'anticipo', 'versato'],
  },
  {
    key: 'repairDiscount',
    label: 'Sconto (€)',
    exportHeader: 'Sconto (€)',
    exactAliases: ['sconto (€)', 'sconto', 'repairdiscount'],
    fuzzyAliases: ['riduzione', 'abbuono'],
  },
  {
    key: 'statusId',
    label: 'Stato riparazione',
    exportHeader: 'Stato',
    exactAliases: ['stato', 'stato riparazione', 'status', 'statusid'],
    fuzzyAliases: ['avanzamento', 'stato scheda', 'lavorazione'],
  },
  {
    key: 'repairNotes',
    label: 'Note riparazione',
    exportHeader: 'Note riparazione',
    exactAliases: ['note riparazione', 'intervento eseguito', 'repairnotes'],
    fuzzyAliases: ['lavoro eseguito', 'intervento', 'diagnosi', 'note tecniche'],
  },
  {
    key: 'deliveryNotes',
    label: 'Note consegna',
    exportHeader: 'Note consegna',
    exactAliases: ['note consegna', 'deliverynotes'],
    fuzzyAliases: ['note ritiro'],
  },
  {
    key: 'internalNotes',
    label: 'Note interne',
    exportHeader: 'Note interne',
    exactAliases: ['note interne', 'internalnotes'],
    fuzzyAliases: ['note', 'annotazioni', 'osservazioni', 'commenti'],
  },
  {
    key: 'assignedOperator',
    label: 'Operatore assegnato',
    exportHeader: 'Operatore',
    exactAliases: ['operatore', 'operatore assegnato', 'tecnico', 'assignedoperator'],
    fuzzyAliases: ['addetto', 'tecnico assegnato'],
  },
  {
    key: 'urgent',
    label: 'Sollecito / Urgente',
    exportHeader: 'Sollecito',
    exactAliases: ['sollecito', 'urgente', 'urgent'],
    fuzzyAliases: ['priorita', 'priorità'],
  },
];

export const EXPORT_FIELD_ORDER: RepairImportFieldKey[] = [
  'ticketNumber',
  'createdAt',
  'estimatedDeliveryDate',
  'customerFirstName',
  'customerLastName',
  'customerPhone',
  'customerPhone2',
  'customerEmail',
  'deviceType',
  'brand',
  'model',
  'imeiOrSerial',
  'reportedIssue',
  'unlockCode',
  'deliveredAccessories',
  'aestheticNotes',
  'quoteAmount',
  'quoteStatus',
  'depositAmount',
  'repairDiscount',
  'statusId',
  'repairNotes',
  'deliveryNotes',
  'internalNotes',
  'assignedOperator',
  'urgent',
  'quoteDescription',
];

export function normalizeColumnKey(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function getRepairCreationYear(repair: Pick<RepairTicket, 'createdAt' | 'entryDate'>): number {
  const rawDate = (repair.createdAt || repair.entryDate || '').trim();
  if (rawDate) {
    // Check explicit YYYY-MM-DD prefix first to avoid timezone drift
    const isoMatch = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const d = new Date(rawDate);
      if (!Number.isNaN(d.getTime()) && rawDate.includes('T')) {
        try {
          const romeYear = Number(
            new Intl.DateTimeFormat('en-US', {
              timeZone: 'Europe/Rome',
              year: 'numeric',
            }).format(d)
          );
          if (Number.isFinite(romeYear) && romeYear >= 1990 && romeYear <= 2100) {
            return romeYear;
          }
        } catch {
          // fallback below
        }
      }
      return Number(isoMatch[1]);
    }
    const parsed = new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.getUTCFullYear();
    }
  }
  return new Date().getFullYear();
}

export interface RepairYearBucket {
  year: number;
  count: number;
}

export function groupRepairsByYear(repairs: RepairTicket[]): RepairYearBucket[] {
  const counts = new Map<number, number>();
  for (const repair of repairs) {
    const year = getRepairCreationYear(repair);
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => b.year - a.year);
}

export function filterRepairsByYear(repairs: RepairTicket[], year: number | 'all'): RepairTicket[] {
  if (year === 'all') return repairs;
  return repairs.filter((r) => getRepairCreationYear(r) === year);
}

export function getFileExtension(filename: string): string {
  const clean = (filename || '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return '';
  return clean.slice(dot);
}

export function isSupportedRepairImportFilename(filename: string): boolean {
  const ext = getFileExtension(filename);
  return (ALLOWED_REPAIR_IMPORT_EXTENSIONS as readonly string[]).includes(ext);
}

export function splitFullNameIntoFirstAndLast(raw: string): {
  firstName: string;
  lastName: string;
} {
  const cleaned = (raw || '').trim().replace(/\s+/g, ' ');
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

function formatDateIt(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m && !iso.includes('T')) {
    return `${m[3]}/${m[2]}/${m[1]}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' });
  } catch {
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }
}

export function parseFlexibleDateToIsoDate(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  // YYYY-MM-DD
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const it = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/);
  if (it) {
    const year = it[3].length === 2 ? `20${it[3]}` : it[3];
    const month = it[2].padStart(2, '0');
    const day = it[1].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

export function parseFlexibleAmount(raw: string): number | undefined {
  const cleaned = (raw || '')
    .trim()
    .replace(/[€$£\s]/g, '');
  if (!cleaned) return undefined;
  // Handle European format like 1.250,50 or 240,00
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n * 100) / 100;
}

export interface TabularExportData {
  headers: string[];
  rows: string[][];
}

export function buildRepairsExportTable(
  repairs: RepairTicket[],
  statuses: StatusConfig[]
): TabularExportData {
  const statusMap = new Map(statuses.map((s) => [s.id, s.label]));
  const fieldByKey = new Map(REPAIR_IMPORT_FIELDS.map((f) => [f.key, f]));
  const headers = EXPORT_FIELD_ORDER.map((k) => fieldByKey.get(k)?.exportHeader || k);

  const rows = repairs.map((r) => {
    const quoteStatus = r.quoteConfirmed
      ? 'Accettato'
      : r.quoteRejected
        ? 'Rifiutato'
        : r.quoteAmount && r.quoteAmount > 0
          ? 'In attesa'
          : '';
    const formatNum = (v?: number) =>
      typeof v === 'number' && Number.isFinite(v) && v > 0
        ? v.toFixed(2).replace('.', ',')
        : '';

    const values: Record<RepairImportFieldKey, string> = {
      ticketNumber: r.ticketNumber || '',
      createdAt: formatDateIt(r.createdAt || r.entryDate),
      estimatedDeliveryDate: formatDateIt(r.estimatedDeliveryDate),
      customerFirstName: r.customerFirstName || '',
      customerLastName: r.customerLastName || '',
      customerFullName: `${r.customerFirstName || ''} ${r.customerLastName || ''}`.trim(),
      customerPhone: r.customerPhone || '',
      customerPhone2: r.customerPhone2 || '',
      customerEmail: r.customerEmail || '',
      customerNotes: r.customerNotes || '',
      deviceType: r.deviceType || '',
      brand: r.brand || '',
      model: r.model || '',
      imeiOrSerial: r.imeiOrSerial || '',
      reportedIssue: r.reportedIssue || '',
      unlockCode: (() => {
        if (r.unlockCodePrivacy) return 'Privacy';
        if (r.unlockCode) return r.unlockCode;
        const cleanPattern = sanitizeUnlockPattern(r.unlockPattern);
        return cleanPattern.length >= 2 ? `Segno: ${cleanPattern.join('-')}` : '';
      })(),
      deliveredAccessories: r.deliveredAccessories || '',
      aestheticNotes: r.aestheticNotes || '',
      quoteDescription: r.quoteDescription || '',
      quoteAmount: formatNum(r.quoteAmount),
      quoteStatus,
      depositAmount: formatNum(r.depositAmount),
      repairDiscount: formatNum(r.repairDiscount),
      statusId: statusMap.get(r.statusId) || r.statusId || '',
      repairNotes: r.repairNotes || '',
      deliveryNotes: r.deliveryNotes || '',
      internalNotes: r.internalNotes || '',
      assignedOperator: r.assignedOperator || '',
      urgent: r.urgent ? 'Sì' : 'No',
    };

    return EXPORT_FIELD_ORDER.map((k) => values[k] ?? '');
  });

  return { headers, rows };
}

function escapeHtml(input: string): string {
  return (input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeHtmlEntities(input: string): string {
  return (input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function neutralizeSpreadsheetCell(value: string): string {
  const s = value || '';
  if (/^[=@\t\r]/.test(s) || /^[+-][A-Za-z=(]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

// ---------------------------------------------------------------------------
// EXPORTERS (5 requested formats: XLS, PDF, RTF, HTML, Google Fogli)
// ---------------------------------------------------------------------------

export function generateRepairsHtmlExport(
  table: TabularExportData,
  title: string
): string {
  const thCells = table.headers
    .map((h) => `<th>${escapeHtml(h)}</th>`)
    .join('');
  const bodyRows = table.rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 24px; color: #0f172a; background: #fff; }
  h1 { font-size: 18px; margin: 0 0 6px; }
  p.meta { font-size: 12px; color: #475569; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; white-space: nowrap; }
  tr:nth-child(even) td { background: #f8fafc; }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">Totale schede esportate: ${table.rows.length}</p>
<table data-riparadesk-export="repairs">
<thead><tr>${thCells}</tr></thead>
<tbody>
${bodyRows}
</tbody>
</table>
</body>
</html>`;
}

export function generateRepairsXlsExport(
  table: TabularExportData,
  title: string
): string {
  const thCells = table.headers
    .map(
      (h) =>
        `<th style="background:#e2e8f0;font-weight:bold;border:1px solid #94a3b8;padding:4px 6px;">${escapeHtml(h)}</th>`
    )
    .join('');
  const bodyRows = table.rows
    .map(
      (row) =>
        `<tr>${row
          .map(
            (cell) =>
              `<td style="border:1px solid #cbd5e1;padding:4px 6px;mso-number-format:'\\@';">${escapeHtml(neutralizeSpreadsheetCell(cell))}</td>`
          )
          .join('')}</tr>`
    )
    .join('\n');

  // UTF-8 BOM + Excel-compatible HTML spreadsheet (.xls)
  return `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
<title>${escapeHtml(title)}</title>
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Schede Riparazione</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<table data-riparadesk-export="repairs">
<thead><tr>${thCells}</tr></thead>
<tbody>
${bodyRows}
</tbody>
</table>
</body>
</html>`;
}

function escapeCsvField(value: string): string {
  const safe = neutralizeSpreadsheetCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateRepairsGoogleSheetsCsv(table: TabularExportData): string {
  const lines = [
    table.headers.map(escapeCsvField).join(','),
    ...table.rows.map((row) => row.map(escapeCsvField).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function generateRepairsGoogleSheetsTsv(table: TabularExportData): string {
  const cleanCell = (v: string) =>
    neutralizeSpreadsheetCell(v).replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
  const lines = [
    table.headers.map(cleanCell).join('\t'),
    ...table.rows.map((row) => row.map(cleanCell).join('\t')),
  ];
  return lines.join('\r\n');
}

function encodeRtfText(input: string): string {
  let out = '';
  for (const ch of input || '') {
    const code = ch.codePointAt(0) ?? 32;
    if (ch === '\\') {
      out += '\\\\';
    } else if (ch === '{') {
      out += '\\{';
    } else if (ch === '}') {
      out += '\\}';
    } else if (ch === '\n') {
      out += '\\line ';
    } else if (ch === '\r') {
      // skip
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code <= 0xffff) {
      // Signed 16-bit for RTF \uN?
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    } else {
      out += '?';
    }
  }
  return out;
}

export function generateRepairsRtfExport(
  table: TabularExportData,
  title: string
): string {
  const colCount = Math.max(1, table.headers.length);
  const colWidthTwips = Math.max(600, Math.floor(15000 / colCount));
  const cellDefs = Array.from({ length: colCount }, (_, i) => `\\cellx${(i + 1) * colWidthTwips}`).join('');

  const buildRow = (cells: string[], isHeader: boolean) => {
    const rowCells = cells
      .map((cell) => `\\intbl ${isHeader ? '\\b ' : ''}${encodeRtfText(cell)}${isHeader ? '\\b0 ' : ''}\\cell`)
      .join('');
    return `\\trowd\\trgaph70${cellDefs} ${rowCells} \\row`;
  };

  const parts: string[] = [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss Helvetica;}}',
    '\\landscape\\paperw16838\\paperh11906\\margl567\\margr567\\margt567\\margb567',
    `\\f0\\fs22\\b ${encodeRtfText(title)}\\b0\\par`,
    `\\fs16 Totale schede esportate: ${table.rows.length}\\par\\par`,
    '\\fs14',
    buildRow(table.headers, true),
    ...table.rows.map((r) => buildRow(r, false)),
    '}',
  ];

  return parts.join('\n');
}

function escapePdfLiteral(input: string): string {
  // Encode to Latin-1 / WinAnsi safe ASCII for Helvetica base font
  let out = '';
  for (const ch of input || '') {
    const code = ch.codePointAt(0) ?? 32;
    let mapped = ch;
    if (code === 0x20ac) {
      // Euro symbol -> EUR for maximum PDF viewer compatibility in Type1 Helvetica
      out += 'EUR';
      continue;
    } else if (code > 255) {
      mapped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || '?';
    }
    for (const c of mapped) {
      const cc = c.codePointAt(0) ?? 32;
      if (c === '\\' || c === '(' || c === ')') {
        out += `\\${c}`;
      } else if (cc >= 32 && cc <= 126) {
        out += c;
      } else if (cc >= 160 && cc <= 255) {
        out += `\\${cc.toString(8).padStart(3, '0')}`;
      } else {
        out += ' ';
      }
    }
  }
  return out;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

function base64ToUtf8(b64: string): string {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf-8');
}

const PDF_EMBED_START = '%RIPARADESK_JSON_START:';
const PDF_EMBED_END = ':RIPARADESK_JSON_END';

export function generateRepairsPdfExport(
  table: TabularExportData,
  title: string
): Uint8Array {
  // Landscape A4: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 28;
  const marginTop = 36;
  const marginBottom = 34;

  // Compact printable subset of columns for clean landscape visual layout
  const visualCols = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 16, 20].filter(
    (idx) => idx < table.headers.length
  );
  const colWeights = [6.5, 7, 7, 8, 8, 8, 6.5, 6.5, 9, 10, 13.5, 5, 5];
  const totalWeight = colWeights.slice(0, visualCols.length).reduce((s, n) => s + n, 0);
  const usableWidth = pageWidth - marginX * 2;
  const colWidths = visualCols.map((_, i) => (usableWidth * colWeights[i]) / totalWeight);

  const truncateForWidth = (text: string, widthPt: number, fontSize: number) => {
    const clean = (text || '').replace(/\r?\n/g, ' ').trim();
    const maxChars = Math.max(4, Math.floor((widthPt - 4) / (fontSize * 0.52)));
    if (clean.length <= maxChars) return clean;
    return `${clean.slice(0, Math.max(1, maxChars - 1))}.`;
  };

  const rowsPerPage = 24;
  const totalPages = Math.max(1, Math.ceil(Math.max(1, table.rows.length) / rowsPerPage));
  const pageStreams: string[] = [];

  for (let p = 0; p < totalPages; p += 1) {
    const startIdx = p * rowsPerPage;
    const slice = table.rows.slice(startIdx, startIdx + rowsPerPage);
    const ops: string[] = [];

    // Title
    ops.push('BT');
    ops.push('/F2 13 Tf');
    ops.push(`1 0 0 1 ${marginX} ${pageHeight - marginTop} Tm`);
    ops.push(`(${escapePdfLiteral(title)}) Tj`);
    ops.push('/F1 8 Tf');
    ops.push(`1 0 0 1 ${marginX} ${pageHeight - marginTop - 14} Tm`);
    ops.push(
      `(${escapePdfLiteral(`Totale schede: ${table.rows.length}  |  Pagina ${p + 1} di ${totalPages}`)}) Tj`
    );
    ops.push('ET');

    // Table header background
    const headerY = pageHeight - marginTop - 36;
    const rowHeight = 18;
    ops.push('0.93 0.95 0.98 rg');
    ops.push(`${marginX} ${headerY - 4} ${usableWidth} ${rowHeight} re f`);
    ops.push('0.1 0.15 0.25 rg');

    // Header text
    let x = marginX;
    ops.push('BT');
    ops.push('/F2 7 Tf');
    for (let c = 0; c < visualCols.length; c += 1) {
      const hLabel = truncateForWidth(table.headers[visualCols[c]] || '', colWidths[c], 7);
      ops.push(`1 0 0 1 ${(x + 2).toFixed(1)} ${(headerY + 2).toFixed(1)} Tm`);
      ops.push(`(${escapePdfLiteral(hLabel)}) Tj`);
      x += colWidths[c];
    }
    ops.push('ET');

    // Header bottom rule
    ops.push('0.65 0.72 0.80 RG 0.5 w');
    ops.push(`${marginX} ${headerY - 4} m ${marginX + usableWidth} ${headerY - 4} l S`);

    // Data rows
    slice.forEach((row, rIdx) => {
      const y = headerY - (rIdx + 1) * rowHeight;
      if (y < marginBottom) return;
      if (rIdx % 2 === 1) {
        ops.push('0.98 0.99 1.0 rg');
        ops.push(`${marginX} ${y - 4} ${usableWidth} ${rowHeight} re f`);
      }
      ops.push('0.12 0.16 0.24 rg');
      let rx = marginX;
      ops.push('BT');
      ops.push('/F1 7 Tf');
      for (let c = 0; c < visualCols.length; c += 1) {
        const val = truncateForWidth(row[visualCols[c]] || '-', colWidths[c], 7);
        ops.push(`1 0 0 1 ${(rx + 2).toFixed(1)} ${(y + 2).toFixed(1)} Tm`);
        ops.push(`(${escapePdfLiteral(val)}) Tj`);
        rx += colWidths[c];
      }
      ops.push('ET');
      ops.push('0.88 0.91 0.94 RG 0.3 w');
      ops.push(`${marginX} ${y - 4} m ${marginX + usableWidth} ${y - 4} l S`);
    });

    pageStreams.push(ops.join('\n'));
  }

  // Embed full structured table as a safe PDF comment on the last line before %%EOF so re-importing is 100% lossless
  const embeddedPayload = utf8ToBase64(JSON.stringify({ headers: table.headers, rows: table.rows }));

  // Build valid PDF 1.4 objects
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font F1 Helvetica, 4: Font F2 Helvetica-Bold
  const pageObjectIds: number[] = [];
  let nextObjId = 5;
  const pageEntries: { pageId: number; contentId: number; stream: string }[] = [];
  for (const stream of pageStreams) {
    const pageId = nextObjId++;
    const contentId = nextObjId++;
    pageObjectIds.push(pageId);
    pageEntries.push({ pageId, contentId, stream });
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`
  );
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`);

  for (const entry of pageEntries) {
    objects.push(
      `${entry.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${entry.contentId} 0 R >>\nendobj\n`
    );
    const streamLen = new TextEncoder().encode(entry.stream).length;
    objects.push(
      `${entry.contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${entry.stream}\nendstream\nendobj\n`
    );
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteOffset = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteOffset += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  for (const obj of objects) {
    offsets.push(byteOffset);
    pushStr(obj);
  }

  const xrefOffset = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n${PDF_EMBED_START}${embeddedPayload}${PDF_EMBED_END}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// IMPORTERS / PARSERS (XLS/XLSX, PDF, RTF, HTML, CSV/TSV Google Fogli)
// ---------------------------------------------------------------------------

export interface ParsedTabularFile {
  format: RepairExportFormat;
  headers: string[];
  rows: string[][];
}

export interface InflateHelpers {
  inflateRawSync?: (data: Uint8Array) => Uint8Array;
  inflateSync?: (data: Uint8Array) => Uint8Array;
}

export function parseDelimitedText(text: string): { headers: string[]; rows: string[][] } {
  const cleaned = (text || '').replace(/^\uFEFF/, '');
  const firstLine = cleaned.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter =
    tabCount >= semiCount && tabCount >= commaCount && tabCount > 0
      ? '\t'
      : semiCount > commaCount
        ? ';'
        : ',';

  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      // handle with \n
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        matrix.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    matrix.push(row);
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return normalizeMatrixWidth(headers, rows);
}

function normalizeMatrixWidth(
  headers: string[],
  rows: string[][]
): { headers: string[]; rows: string[][] } {
  const cleanHeaders = headers.map((h, i) => h.trim() || `Colonna ${i + 1}`);
  const width = cleanHeaders.length;
  const normalizedRows = rows
    .map((r) => {
      const padded = r.slice(0, width).map((c) => (c || '').trim());
      while (padded.length < width) padded.push('');
      return padded;
    })
    .filter((r) => r.some((c) => c.length > 0));
  return { headers: cleanHeaders, rows: normalizedRows };
}

export function parseHtmlTableText(html: string): { headers: string[]; rows: string[][] } {
  // Strip scripts & styles before extracting table cells safely
  const safe = (html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const tableMatches = safe.match(/<table\b[^>]*>[\s\S]*?<\/table>/gi) || [safe];
  // Prefer table marked with data-riparadesk-export or the table with most rows
  let bestTable = tableMatches[0] || '';
  let bestRowCount = 0;
  for (const tbl of tableMatches) {
    if (/data-riparadesk-export/i.test(tbl)) {
      bestTable = tbl;
      break;
    }
    const cnt = (tbl.match(/<tr\b/gi) || []).length;
    if (cnt > bestRowCount) {
      bestRowCount = cnt;
      bestTable = tbl;
    }
  }

  const rowMatches = bestTable.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const matrix: string[][] = [];
  for (const tr of rowMatches) {
    const cellMatches = tr.match(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/gi) || [];
    if (cellMatches.length === 0) continue;
    const cells = cellMatches.map((cell) => {
      const inner = cell
        .replace(/^<t[hd]\b[^>]*>/i, '')
        .replace(/<\/t[hd]>$/i, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '');
      return decodeHtmlEntities(inner).trim();
    });
    if (cells.some((c) => c.length > 0)) {
      matrix.push(cells);
    }
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return normalizeMatrixWidth(headers, rows);
}

export function parseSpreadsheetMlXml(xml: string): { headers: string[]; rows: string[][] } {
  const rowMatches = (xml || '').match(/<Row\b[^>]*>[\s\S]*?<\/Row>/gi) || [];
  const matrix: string[][] = [];
  for (const rowXml of rowMatches) {
    const cells: string[] = [];
    const cellRegex = /<Cell\b([^>]*)>([\s\S]*?)<\/Cell>/gi;
    let m: RegExpExecArray | null;
    while ((m = cellRegex.exec(rowXml)) !== null) {
      const attrs = m[1] || '';
      const idxMatch = attrs.match(/Index="(\d+)"/i);
      if (idxMatch) {
        const targetIdx = Math.max(0, Number(idxMatch[1]) - 1);
        while (cells.length < targetIdx) cells.push('');
      }
      const dataMatch = m[2].match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i);
      const val = dataMatch ? decodeHtmlEntities(dataMatch[1]).trim() : '';
      cells.push(val);
    }
    if (cells.some((c) => c.length > 0)) {
      matrix.push(cells);
    }
  }
  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return normalizeMatrixWidth(headers, rows);
}

function decodeRtfString(rtfSegment: string): string {
  // Remove ignored destination groups like {\fonttbl...}, {\colortbl...}, {\stylesheet...}, {\*\...}
  let s = rtfSegment || '';
  s = s.replace(/\\line\b ?/g, '\n');
  s = s.replace(/\\tab\b ?/g, '\t');

  let out = '';
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '{' || ch === '}') {
      i += 1;
      continue;
    }
    if (ch === '\\') {
      const next = s[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        out += next;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = s.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
          continue;
        }
      }
      // Unicode \uN followed by replacement char
      const uMatch = s.slice(i).match(/^\\u(-?\d+)(?: ?(.))?/);
      if (uMatch) {
        let code = Number(uMatch[1]);
        if (code < 0) code += 65536;
        out += String.fromCodePoint(code);
        i += uMatch[0].length;
        continue;
      }
      // Generic control word \word123 ?
      const cwMatch = s.slice(i).match(/^\\[a-zA-Z]+-?\d* ?/);
      if (cwMatch) {
        i += cwMatch[0].length;
        continue;
      }
      i += 2;
      continue;
    }
    if (ch !== '\r' && ch !== '\n') {
      out += ch;
    }
    i += 1;
  }
  return out.trim();
}

function stripRtfHeaderGroups(rtf: string): string {
  // Strip top-level header groups such as {\fonttbl...}, {\colortbl...}, {\info...}, {\*\...}
  let out = '';
  let i = 0;
  while (i < rtf.length) {
    if (
      rtf[i] === '{' &&
      /^\{(?:\\fonttbl|\\colortbl|\\stylesheet|\\info|\\pict|\\\*)/.test(rtf.slice(i))
    ) {
      let depth = 1;
      i += 1;
      while (i < rtf.length && depth > 0) {
        if (rtf[i] === '\\') {
          i += 2;
          continue;
        }
        if (rtf[i] === '{') depth += 1;
        else if (rtf[i] === '}') depth -= 1;
        i += 1;
      }
      continue;
    }
    out += rtf[i];
    i += 1;
  }
  return out;
}

export function parseRtfTableText(rtf: string): { headers: string[]; rows: string[][] } {
  const cleaned = stripRtfHeaderGroups(rtf || '');
  if (/\\cell\b/.test(cleaned) && /\\row\b/.test(cleaned)) {
    const rawRows = cleaned.split(/\\row\b/);
    const matrix: string[][] = [];
    for (const rawRow of rawRows) {
      if (!/\\cell\b/.test(rawRow)) continue;
      // Start after \trowd if present so header title text before the first table row is excluded
      const trowdIdx = rawRow.lastIndexOf('\\trowd');
      const rowBody = trowdIdx >= 0 ? rawRow.slice(trowdIdx) : rawRow;
      const cellParts = rowBody.split(/\\cell\b/);
      cellParts.pop(); // trailing text after last \cell
      const cells = cellParts.map((c) => decodeRtfString(c));
      if (cells.some((c) => c.length > 0)) {
        matrix.push(cells);
      }
    }
    if (matrix.length > 0) {
      const [headers, ...rows] = matrix;
      return normalizeMatrixWidth(headers, rows);
    }
  }

  // Fallback: paragraph-separated delimited text inside RTF
  const paragraphs = cleaned
    .split(/\\par\b/)
    .map((p) => decodeRtfString(p))
    .filter((p) => p.length > 0);
  if (paragraphs.length >= 2) {
    return parseDelimitedText(paragraphs.join('\n'));
  }
  return { headers: [], rows: [] };
}

function unescapePdfStringLiteral(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '\\') {
      const next = raw[i + 1];
      if (!next) break;
      if (next === 'n') {
        out += '\n';
        i += 1;
      } else if (next === 'r') {
        out += '\r';
        i += 1;
      } else if (next === 't') {
        out += '\t';
        i += 1;
      } else if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
        out += String.fromCharCode(parseInt(oct, 8));
        i += oct.length;
      } else {
        out += next;
        i += 1;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

export function parsePdfBytes(
  bytes: Uint8Array,
  helpers?: InflateHelpers
): { headers: string[]; rows: string[][] } {
  // Decode as latin1 so binary stream offsets are preserved 1:1
  let rawText = '';
  for (let i = 0; i < bytes.length; i += 1) {
    rawText += String.fromCharCode(bytes[i]);
  }

  // 1) Fast lossless path for RiparaDesk exported PDFs
  const startIdx = rawText.lastIndexOf(PDF_EMBED_START);
  if (startIdx >= 0) {
    const payloadStart = startIdx + PDF_EMBED_START.length;
    const endIdx = rawText.indexOf(PDF_EMBED_END, payloadStart);
    if (endIdx > payloadStart) {
      try {
        const b64 = rawText.slice(payloadStart, endIdx).trim();
        const parsed = JSON.parse(base64ToUtf8(b64)) as {
          headers?: unknown;
          rows?: unknown;
        };
        if (Array.isArray(parsed.headers) && Array.isArray(parsed.rows)) {
          const headers = parsed.headers.map((h) => String(h ?? ''));
          const rows = parsed.rows.map((r) =>
            Array.isArray(r) ? r.map((c) => String(c ?? '')) : []
          );
          return normalizeMatrixWidth(headers, rows);
        }
      } catch {
        // Fall through to generic PDF content-stream parser
      }
    }
  }

  // 2) Generic PDF content-stream text extraction (supports FlateDecode + plain streams)
  const MAX_PDF_TOTAL_INFLATED_BYTES = 25 * 1024 * 1024; // 25 MB decompression cap
  const MAX_PDF_STREAMS = 500;
  const latin1Decoder = new TextDecoder('latin1');
  const contentChunks: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let totalInflatedBytes = 0;
  let streamCount = 0;
  let m: RegExpExecArray | null;
  while ((m = streamRegex.exec(rawText)) !== null) {
    streamCount += 1;
    if (streamCount > MAX_PDF_STREAMS) {
      throw new Error('File PDF troppo complesso o non valido.');
    }
    const streamBody = m[1];
    const headerContext = rawText.slice(Math.max(0, m.index - 220), m.index);
    if (/\/FlateDecode/i.test(headerContext) && helpers?.inflateSync) {
      let inflated: Uint8Array;
      try {
        const buf = new Uint8Array(streamBody.length);
        for (let k = 0; k < streamBody.length; k += 1) {
          buf[k] = streamBody.charCodeAt(k) & 0xff;
        }
        inflated = helpers.inflateSync(buf);
      } catch (err) {
        if (err && typeof err === 'object' && (err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
          throw new Error('File PDF troppo grande o non valido.');
        }
        // Ignore non-deflate or corrupted streams
        contentChunks.push(streamBody);
        continue;
      }
      totalInflatedBytes += inflated.length;
      if (totalInflatedBytes > MAX_PDF_TOTAL_INFLATED_BYTES) {
        throw new Error('File PDF troppo grande o non valido.');
      }
      contentChunks.push(latin1Decoder.decode(inflated));
      continue;
    }
    totalInflatedBytes += streamBody.length;
    if (totalInflatedBytes > MAX_PDF_TOTAL_INFLATED_BYTES) {
      throw new Error('File PDF troppo grande o non valido.');
    }
    contentChunks.push(streamBody);
  }

  // Extract positioned text items grouped by Y coordinate
  const lineBuckets = new Map<number, { x: number; text: string }[]>();
  const allContent = contentChunks.join('\n');
  const btRegex = /BT([\s\S]*?)ET/g;
  let bt: RegExpExecArray | null;
  while ((bt = btRegex.exec(allContent)) !== null) {
    const block = bt[1];
    let curX = 0;
    let curY = 0;
    const tokenRegex =
      /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:Td|TD)|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|\(([^)\\]*(?:\\.[^)\\]*)*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ/g;
    let tok: RegExpExecArray | null;
    while ((tok = tokenRegex.exec(block)) !== null) {
      if (tok[1] !== undefined && tok[2] !== undefined) {
        curX += Number(tok[1]);
        curY += Number(tok[2]);
      } else if (tok[7] !== undefined && tok[8] !== undefined) {
        curX = Number(tok[7]);
        curY = Number(tok[8]);
      } else if (tok[9] !== undefined) {
        const text = unescapePdfStringLiteral(tok[9]).trim();
        if (text) {
          const yKey = Math.round(curY / 4) * 4;
          const bucket = lineBuckets.get(yKey) || [];
          bucket.push({ x: curX, text });
          lineBuckets.set(yKey, bucket);
        }
      } else if (tok[10] !== undefined) {
        const pieces: string[] = [];
        const inner = tok[10];
        const litRegex = /\(([^)\\]*(?:\\.[^)\\]*)*)\)/g;
        let lm: RegExpExecArray | null;
        while ((lm = litRegex.exec(inner)) !== null) {
          pieces.push(unescapePdfStringLiteral(lm[1]));
        }
        const joined = pieces.join('').trim();
        if (joined) {
          const yKey = Math.round(curY / 4) * 4;
          const bucket = lineBuckets.get(yKey) || [];
          bucket.push({ x: curX, text: joined });
          lineBuckets.set(yKey, bucket);
        }
      }
    }
  }

  const sortedLines = Array.from(lineBuckets.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([, items]) => items.sort((a, b) => a.x - b.x).map((it) => it.text));

  // Filter out single-cell title/footer lines when multi-column rows exist
  const multiColLines = sortedLines.filter((cells) => cells.length >= 2);
  if (multiColLines.length >= 2) {
    const [headers, ...rows] = multiColLines;
    return normalizeMatrixWidth(headers, rows);
  }
  // Fallback: delimited lines inside PDF text
  const flatLines = sortedLines.map((cells) => cells.join('\t')).filter((l) => l.length > 0);
  if (flatLines.length >= 2) {
    return parseDelimitedText(flatLines.join('\n'));
  }
  return { headers: [], rows: [] };
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function extractZipEntries(
  zipBytes: Uint8Array,
  inflateRawSync?: (data: Uint8Array) => Uint8Array
): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();
  // Locate End of Central Directory (PK\x05\x06)
  let eocdPos = -1;
  const minPos = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minPos; i -= 1) {
    if (
      zipBytes[i] === 0x50 &&
      zipBytes[i + 1] === 0x4b &&
      zipBytes[i + 2] === 0x05 &&
      zipBytes[i + 3] === 0x06
    ) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) return entries;

  const cdCount = readUint16LE(zipBytes, eocdPos + 10);
  const cdOffset = readUint32LE(zipBytes, eocdPos + 16);
  const decoder = new TextDecoder('utf-8');
  let pos = cdOffset;
  let totalUncompressed = 0;
  const MAX_TOTAL_UNCOMPRESSED = 25 * 1024 * 1024; // 25 MB zip-bomb cap

  for (let idx = 0; idx < cdCount && pos + 46 <= zipBytes.length; idx += 1) {
    if (readUint32LE(zipBytes, pos) !== 0x02014b50) break;
    const method = readUint16LE(zipBytes, pos + 10);
    const compSize = readUint32LE(zipBytes, pos + 20);
    const uncompSize = readUint32LE(zipBytes, pos + 24);
    const nameLen = readUint16LE(zipBytes, pos + 28);
    const extraLen = readUint16LE(zipBytes, pos + 30);
    const commentLen = readUint16LE(zipBytes, pos + 32);
    const localHeaderOffset = readUint32LE(zipBytes, pos + 42);
    const name = decoder.decode(zipBytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (uncompSize > MAX_TOTAL_UNCOMPRESSED || totalUncompressed + uncompSize > MAX_TOTAL_UNCOMPRESSED) {
      throw new Error('File XLSX troppo grande o non valido');
    }
    if (localHeaderOffset + 30 > zipBytes.length) continue;
    const lhNameLen = readUint16LE(zipBytes, localHeaderOffset + 26);
    const lhExtraLen = readUint16LE(zipBytes, localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compSlice = zipBytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(name, compSlice);
      totalUncompressed += compSlice.length;
    } else if (method === 8 && inflateRawSync) {
      let inflated: Uint8Array;
      try {
        inflated = inflateRawSync(compSlice);
      } catch (err) {
        if (err && typeof err === 'object' && (err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
          throw new Error('File XLSX troppo grande o non valido');
        }
        throw err;
      }
      totalUncompressed += inflated.length;
      if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) {
        throw new Error('File XLSX troppo grande o non valido');
      }
      entries.set(name, inflated);
    }
  }
  return entries;
}

function excelColRefToIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

export function parseXlsxBytes(
  bytes: Uint8Array,
  helpers?: InflateHelpers
): { headers: string[]; rows: string[][] } {
  const entries = extractZipEntries(bytes, helpers?.inflateRawSync);
  const decoder = new TextDecoder('utf-8');

  // Shared strings table
  const sharedStrings: string[] = [];
  const ssBytes = entries.get('xl/sharedStrings.xml');
  if (ssBytes) {
    const ssXml = decoder.decode(ssBytes);
    const siMatches = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/gi) || [];
    for (const si of siMatches) {
      const tPieces: string[] = [];
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
      let tm: RegExpExecArray | null;
      while ((tm = tRegex.exec(si)) !== null) {
        tPieces.push(decodeHtmlEntities(tm[1]));
      }
      sharedStrings.push(tPieces.join(''));
    }
  }

  // First worksheet
  let sheetBytes = entries.get('xl/worksheets/sheet1.xml');
  if (!sheetBytes) {
    for (const [name, data] of entries.entries()) {
      if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) {
        sheetBytes = data;
        break;
      }
    }
  }
  if (!sheetBytes) return { headers: [], rows: [] };

  const sheetXml = decoder.decode(sheetBytes);
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/gi) || [];
  const matrix: string[][] = [];

  for (const rowXml of rowMatches) {
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = cellRegex.exec(rowXml)) !== null) {
      const attrs = cm[1] || '';
      const body = cm[2] || '';
      const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
      const colIdx = refMatch ? excelColRefToIndex(refMatch[1]) : rowCells.length;
      while (rowCells.length < colIdx) rowCells.push('');

      const typeMatch = attrs.match(/\bt="([^"]+)"/i);
      const cellType = typeMatch ? typeMatch[1] : '';
      let value = '';
      if (cellType === 'inlineStr') {
        const tMatches = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/gi) || [];
        value = tMatches
          .map((t) => decodeHtmlEntities(t.replace(/^<t\b[^>]*>|<\/t>$/gi, '')))
          .join('');
      } else {
        const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i);
        const rawVal = vMatch ? decodeHtmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number(rawVal);
          value = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
        } else {
          value = rawVal;
        }
      }
      rowCells[colIdx] = value.trim();
    }
    if (rowCells.some((c) => c.length > 0)) {
      matrix.push(rowCells);
    }
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return normalizeMatrixWidth(headers, rows);
}

export function parseRepairImportFileBytes(
  filename: string,
  bytes: Uint8Array,
  helpers?: InflateHelpers
): ParsedTabularFile {
  if (!isSupportedRepairImportFilename(filename)) {
    throw new Error(
      'Formato file non supportato. Sono consentiti solo file XLS/XLSX (Excel), PDF, RTF, HTML o CSV/TSV (Google Fogli).'
    );
  }
  const ext = getFileExtension(filename);

  if (ext === '.pdf') {
    const parsed = parsePdfBytes(bytes, helpers);
    return { format: 'pdf', ...parsed };
  }

  if (ext === '.xlsx' || (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04)) {
    const parsed = parseXlsxBytes(bytes, helpers);
    return { format: 'xls', ...parsed };
  }

  const text = new TextDecoder('utf-8').decode(bytes);

  if (ext === '.rtf' || text.trimStart().startsWith('{\\rtf')) {
    const parsed = parseRtfTableText(text);
    return { format: 'rtf', ...parsed };
  }

  if (ext === '.html' || ext === '.htm') {
    const parsed = parseHtmlTableText(text);
    return { format: 'html', ...parsed };
  }

  if (ext === '.csv' || ext === '.tsv') {
    const parsed = parseDelimitedText(text);
    return { format: 'google_sheets', ...parsed };
  }

  // .xls can be HTML table, Excel 2003 SpreadsheetML XML, or TSV/CSV saved with .xls extension
  if (/<table\b/i.test(text)) {
    return { format: 'xls', ...parseHtmlTableText(text) };
  }
  if (/<Workbook\b/i.test(text) && /<Row\b/i.test(text)) {
    return { format: 'xls', ...parseSpreadsheetMlXml(text) };
  }
  return { format: 'xls', ...parseDelimitedText(text) };
}

// ---------------------------------------------------------------------------
// AUTOMATIC COLUMN MATCHING & INTERACTIVE MAPPING PLAN
// ---------------------------------------------------------------------------

export type ColumnMatchKind = 'exact' | 'suggested' | 'unknown';

export interface ColumnMatchAnalysis {
  columnIndex: number;
  sourceHeader: string;
  matchKind: ColumnMatchKind;
  autoTarget: RepairColumnMappingTarget;
  suggestedTarget: RepairColumnMappingTarget;
  reason: string;
}

export function analyzeImportedColumns(headers: string[]): ColumnMatchAnalysis[] {
  const normalizedHeaders = headers.map((h) => normalizeColumnKey(h));
  const hasSeparateLastName = normalizedHeaders.some((nh) =>
    ['cognome', 'cognome cliente', 'last name', 'lastname', 'customerlastname'].includes(nh)
  );

  return headers.map((sourceHeader, columnIndex) => {
    const norm = normalizedHeaders[columnIndex];

    // Special case highlighted by user: imported header is "Nome" while DB has Nome + Cognome
    if (norm === 'nome') {
      if (hasSeparateLastName) {
        return {
          columnIndex,
          sourceHeader,
          matchKind: 'exact',
          autoTarget: 'customerFirstName',
          suggestedTarget: 'customerFirstName',
          reason: 'Corrispondenza diretta con il campo Nome cliente (colonna Cognome presente).',
        };
      }
      return {
        columnIndex,
        sourceHeader,
        matchKind: 'suggested',
        autoTarget: '__ignore__',
        suggestedTarget: 'customerFullName',
        reason:
          'Il database interno prevede i campi «Nome» e «Cognome» mentre il file importato contiene la colonna «Nome». Confermi di inserire questi dati nei campi Nome e Cognome?',
      };
    }

    // 1) Exact match against internal database fields
    for (const field of REPAIR_IMPORT_FIELDS) {
      if (field.exactAliases.some((a) => normalizeColumnKey(a) === norm)) {
        return {
          columnIndex,
          sourceHeader,
          matchKind: 'exact',
          autoTarget: field.key,
          suggestedTarget: field.key,
          reason: `Corrispondenza esatta con «${field.label}».`,
        };
      }
    }

    // 2) Fuzzy / similar match (name differs from DB -> MUST ask user via popup!)
    for (const field of REPAIR_IMPORT_FIELDS) {
      if (field.fuzzyAliases.some((a) => normalizeColumnKey(a) === norm)) {
        return {
          columnIndex,
          sourceHeader,
          matchKind: 'suggested',
          autoTarget: '__ignore__',
          suggestedTarget: field.key,
          reason: field.isCompositeFullName
            ? `La colonna «${sourceHeader}» non coincide esattamente con i campi del database interno (Nome e Cognome). Vuoi inserire i dati nei campi Nome e Cognome?`
            : `La colonna «${sourceHeader}» ha un nome diverso dal database interno. Vuoi associarla al campo «${field.label}»?`,
        };
      }
    }

    // 3) Substring similarity hint (still non-exact -> asks user)
    for (const field of REPAIR_IMPORT_FIELDS) {
      const allAliases = [...field.exactAliases, ...field.fuzzyAliases];
      if (
        norm.length >= 3 &&
        allAliases.some((a) => {
          const na = normalizeColumnKey(a);
          return na.length >= 4 && (norm.includes(na) || na.includes(norm));
        })
      ) {
        return {
          columnIndex,
          sourceHeader,
          matchKind: 'suggested',
          autoTarget: '__ignore__',
          suggestedTarget: field.key,
          reason: `La colonna «${sourceHeader}» non ha lo stesso nome nel database interno. Vuoi associarla a «${field.label}»?`,
        };
      }
    }

    // 4) Unknown column not present in internal database -> ask user (default: do not import!)
    return {
      columnIndex,
      sourceHeader,
      matchKind: 'unknown',
      autoTarget: '__ignore__',
      suggestedTarget: '__ignore__',
      reason: `La colonna «${sourceHeader}» non è presente nel database interno. Scegli a quale campo associarla oppure lasciala esclusa per non caricarla.`,
    };
  });
}

export interface RowCellMappingDecision {
  // key: `${rowIndex}:${colIndex}` -> target field or '__ignore__'
  perCell?: Record<string, RepairColumnMappingTarget>;
  // key: colIndex -> target field or '__ignore__' (applied to all rows unless overridden)
  perColumn: Record<number, RepairColumnMappingTarget>;
}

export function buildImportedRepairDrafts(
  rows: string[][],
  decisions: RowCellMappingDecision,
  statuses: StatusConfig[]
): Partial<RepairTicket>[] {
  const statusByNormLabel = new Map<string, string>();
  const statusById = new Set<string>();
  for (const s of statuses) {
    statusById.add(s.id);
    statusByNormLabel.set(normalizeColumnKey(s.label), s.id);
    statusByNormLabel.set(normalizeColumnKey(s.id), s.id);
  }
  const defaultStatusId = statuses[0]?.id || 'in_attesa';

  const drafts: Partial<RepairTicket>[] = [];

  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    const draft: Partial<RepairTicket> = {};
    let hasAnyMappedValue = false;

    for (let colIndex = 0; colIndex < row.length; colIndex += 1) {
      const rawVal = (row[colIndex] || '').trim();
      if (!rawVal) continue;
      const cellKey = `${rowIndex}:${colIndex}`;
      const target =
        decisions.perCell && cellKey in decisions.perCell
          ? decisions.perCell[cellKey]
          : decisions.perColumn[colIndex] ?? '__ignore__';

      if (!target || target === '__ignore__') continue;
      hasAnyMappedValue = true;

      switch (target) {
        case 'ticketNumber':
          draft.ticketNumber = rawVal;
          break;
        case 'createdAt': {
          const isoDate = parseFlexibleDateToIsoDate(rawVal);
          if (isoDate) {
            draft.entryDate = isoDate;
            draft.createdAt = `${isoDate}T10:00:00.000Z`;
          }
          break;
        }
        case 'estimatedDeliveryDate': {
          const isoDate = parseFlexibleDateToIsoDate(rawVal);
          if (isoDate) draft.estimatedDeliveryDate = isoDate;
          break;
        }
        case 'customerFirstName':
          draft.customerFirstName = rawVal;
          break;
        case 'customerLastName':
          draft.customerLastName = rawVal;
          break;
        case 'customerFullName': {
          const { firstName, lastName } = splitFullNameIntoFirstAndLast(rawVal);
          if (firstName && !draft.customerFirstName) draft.customerFirstName = firstName;
          if (lastName && !draft.customerLastName) draft.customerLastName = lastName;
          break;
        }
        case 'customerPhone':
          draft.customerPhone = rawVal;
          break;
        case 'customerPhone2':
          draft.customerPhone2 = rawVal;
          break;
        case 'customerEmail':
          draft.customerEmail = rawVal;
          break;
        case 'customerNotes':
          draft.customerNotes = rawVal;
          break;
        case 'deviceType':
          draft.deviceType = rawVal;
          break;
        case 'brand':
          draft.brand = rawVal;
          break;
        case 'model':
          draft.model = rawVal;
          break;
        case 'imeiOrSerial':
          draft.imeiOrSerial = rawVal;
          break;
        case 'reportedIssue':
          draft.reportedIssue = rawVal;
          break;
        case 'unlockCode': {
          const low = rawVal.toLowerCase();
          if (low === 'privacy') {
            draft.unlockCodePrivacy = true;
          } else if (low.startsWith('segno:')) {
            const rawNodes = rawVal
              .slice(6)
              .split(/[^0-9]+/)
              .filter(Boolean)
              .map((n) => Number(n));
            const cleanNodes = sanitizeUnlockPattern(rawNodes);
            if (cleanNodes.length >= 2) draft.unlockPattern = cleanNodes;
          } else if (low !== 'vuoto' && low !== '-') {
            draft.unlockCode = rawVal;
          }
          break;
        }
        case 'deliveredAccessories':
          draft.deliveredAccessories = rawVal;
          break;
        case 'aestheticNotes':
          draft.aestheticNotes = rawVal;
          break;
        case 'quoteDescription':
          draft.quoteDescription = rawVal;
          break;
        case 'quoteAmount': {
          const num = parseFlexibleAmount(rawVal);
          if (num !== undefined) draft.quoteAmount = num;
          break;
        }
        case 'quoteStatus': {
          const normQ = normalizeColumnKey(rawVal);
          if (normQ.includes('accett') || normQ.includes('conferm') || normQ === 'si') {
            draft.quoteConfirmed = true;
            draft.quoteRejected = false;
          } else if (normQ.includes('rifiut') || normQ.includes('ko')) {
            draft.quoteRejected = true;
            draft.quoteConfirmed = false;
          }
          break;
        }
        case 'depositAmount': {
          const num = parseFlexibleAmount(rawVal);
          if (num !== undefined) draft.depositAmount = num;
          break;
        }
        case 'repairDiscount': {
          const num = parseFlexibleAmount(rawVal);
          if (num !== undefined) draft.repairDiscount = num;
          break;
        }
        case 'statusId': {
          const normS = normalizeColumnKey(rawVal);
          draft.statusId =
            statusByNormLabel.get(normS) ||
            (statusById.has(rawVal) ? rawVal : defaultStatusId);
          break;
        }
        case 'repairNotes':
          draft.repairNotes = rawVal;
          draft.repairSectionEnabled = true;
          break;
        case 'deliveryNotes':
          draft.deliveryNotes = rawVal;
          draft.deliveryNotesEnabled = true;
          break;
        case 'internalNotes':
          draft.internalNotes = rawVal;
          break;
        case 'assignedOperator':
          draft.assignedOperator = rawVal;
          break;
        case 'urgent': {
          const normU = normalizeColumnKey(rawVal);
          draft.urgent = normU === 'si' || normU === 'true' || normU === '1' || normU === 'urgente';
          break;
        }
      }
    }

    if (hasAnyMappedValue) {
      drafts.push(draft);
    }
  }

  return drafts;
}
