import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Appointment,
  AutoBackupRecord,
  AutoBackupScope,
  AutoBackupTrigger,
  BackupInfo,
  ColumnConfig,
  Customer,
  Operator,
  OperatorRole,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
} from '../shared/types';
import { DEFAULT_APP_THEME, normalizeAppTheme } from '../shared/theme';
import {
  DEFAULT_AUTO_BACKUP_SETTINGS,
  DEFAULT_CUSTOMER_FIELDS,
  DEFAULT_DEVICE_BRANDS,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_QUOTE_COLUMNS,
  DEFAULT_RECEIPT_CONDITIONS,
  DEFAULT_REPAIR_PART_PRESETS,
  DEFAULT_SHOP_OPENING_HOURS,
  DEFAULT_SPARE_CATEGORIES,
  DEFAULT_SPARE_QUALITIES,
  DEFAULT_WHATSAPP_TEMPLATES,
  formatTicketNumber,
  getItalianCalendarYear,
  getItalianDateInputValue,
  isAutoBackupDue,
  normalizeAutoBackupSettings,
  normalizeCustomerFields,
  normalizeDeviceBrands,
  normalizeDeviceTypes,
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
  parseAnnualTicketSequence,
  partitionExpiredCompletedAppointments,
  partitionExpiredDeliveredOrders,
  sanitizeBackupFolderPath,
  sanitizeShopLogoDataUrl,
} from '../shared/logic';

export interface StoredOperator extends Operator {
  passwordHash: string;
}

export interface StoredDatabase {
  version: number;
  operators: StoredOperator[];
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  settings: ShopSettings;
  ticketCountersByYear?: Record<string, number>;
}

const DEFAULT_NAS_BASE = path.resolve(process.cwd(), process.env.NAS_DB_DIR || 'nas-data');
const DB_FILENAME = 'gestionale-db.json';

function resolveConfinedNasDir(subfolder?: string): string {
  fs.mkdirSync(DEFAULT_NAS_BASE, { recursive: true });
  if (!subfolder || subfolder === 'default' || subfolder === '.') {
    return DEFAULT_NAS_BASE;
  }
  const cleanSub = subfolder.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanSub) {
    return DEFAULT_NAS_BASE;
  }
  const target = path.resolve(DEFAULT_NAS_BASE, cleanSub);
  if (!target.startsWith(DEFAULT_NAS_BASE + path.sep)) {
    throw new Error('Percorso cartella NAS non consentito');
  }
  fs.mkdirSync(target, { recursive: true });
  return target;
}

export function getDefaultStatuses(): StatusConfig[] {
  return [
    { id: 'attesa', label: 'In Attesa', color: '#D97706', icon: 'Clock', visible: true, order: 0 },
    { id: 'diagnosi', label: 'In Diagnosi', color: '#7C3AED', icon: 'Stethoscope', visible: true, order: 1 },
    { id: 'attesa_ricambio', label: 'Attesa Ricambio', color: '#EA580C', icon: 'Package', visible: true, order: 2 },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'Wrench', visible: true, order: 3 },
    { id: 'pronto', label: 'Pronto', color: '#16A34A', icon: 'CheckCircle2', visible: true, order: 4 },
    { id: 'consegnato', label: 'Consegnato', color: '#475569', icon: 'CheckCheck', visible: true, order: 5 },
    { id: 'ko_riparazione', label: 'KO riparazione', color: '#DC2626', icon: 'XCircle', visible: true, order: 6 },
  ];
}

export function getDefaultColumns(): ColumnConfig[] {
  return [
    { key: 'ticketNumber', label: 'N° Scheda', visible: true, order: 0, color: '#0F172A' },
    { key: 'customer', label: 'Cliente', visible: true, order: 1, color: '#0F172A' },
    { key: 'phone', label: 'Telefono', visible: true, order: 2, color: '#334155' },
    { key: 'device', label: 'Dispositivo', visible: true, order: 3, color: '#0F172A' },
    { key: 'reportedIssue', label: 'Difetto', visible: true, order: 4, color: '#475569' },
    { key: 'status', label: 'Stato', visible: true, order: 5, color: '#2563EB' },
    { key: 'total', label: 'Totale IVA incl.', visible: true, order: 6, color: '#0F172A' },
    { key: 'createdAt', label: 'Accettazione', visible: true, order: 7, color: '#64748B' },
    { key: 'estimatedDeliveryDate', label: 'Consegna prevista', visible: true, order: 8, color: '#0F172A' },
    { key: 'imeiOrSerial', label: 'IMEI / Seriale', visible: false, order: 9, color: '#475569' },
    { key: 'updatedAt', label: 'Ultimo Agg.', visible: false, order: 10, color: '#64748B' },
  ];
}

function createSeedDatabase(): StoredDatabase {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const todayStr = now.toISOString().slice(0, 10);
  const tomorrowStr = new Date(now.getTime() + 86400 * 1000).toISOString().slice(0, 10);

  const customers: Customer[] = [
    {
      id: 'cust_1',
      firstName: 'Marco',
      lastName: 'Bellini',
      phone: '333 4829104',
      email: 'marco.bellini@email.it',
      notes: 'Cliente abituale, fattura aziendale',
      createdAt: hoursAgo(72),
      updatedAt: hoursAgo(4),
    },
    {
      id: 'cust_2',
      firstName: 'Giulia',
      lastName: 'Ferretti',
      phone: '347 9102845',
      email: 'giulia.ferretti@email.it',
      notes: '',
      createdAt: hoursAgo(48),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'cust_3',
      firstName: 'Alessandro',
      lastName: 'Conti',
      phone: '320 5541982',
      email: 'a.conti@studiolegaleconti.it',
      notes: 'Urgenza lavorativa',
      createdAt: hoursAgo(24),
      updatedAt: hoursAgo(1),
    },
    {
      id: 'cust_4',
      firstName: 'Sara',
      lastName: 'Moretti',
      phone: '349 7731209',
      email: 'sara.moretti@email.it',
      notes: '',
      createdAt: hoursAgo(10),
      updatedAt: hoursAgo(0.5),
    },
  ];

  const repairs: RepairTicket[] = [
    {
      id: 'rep_101',
      ticketNumber: 'RIP-2026-0001',
      customerId: 'cust_1',
      customerFirstName: 'Marco',
      customerLastName: 'Bellini',
      customerPhone: '333 4829104',
      customerEmail: 'marco.bellini@email.it',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      imeiOrSerial: '358492019482710',
      unlockCode: '258099',
      checklist: {
        schermo: { status: 'danneggiato', note: 'Vetro frantumato angolo superiore' },
        scocca: { status: 'graffiato', note: 'Leggeri segni sul frame titanio' },
        fotocamera: { status: 'integro', note: 'Lenti integre' },
        accensione: { status: 'integro', note: 'Touch reattivo' },
      },
      reportedIssue: 'Sostituzione display OLED originale rotto dopo caduta',
      internalNotes: 'Verificare tenuta guarnizione antipolvere e programmazione True Tone',
      statusId: 'in_lavorazione',
      statusHistory: [
        {
          id: 'h_1',
          fromStatusId: null,
          toStatusId: 'attesa',
          changedAt: hoursAgo(26),
          operatorName: 'Accettazione',
        },
        {
          id: 'h_2',
          fromStatusId: 'attesa',
          toStatusId: 'in_lavorazione',
          changedAt: hoursAgo(4),
          operatorName: 'Tecnico Banco 1',
        },
      ],
      costItems: [
        { id: 'ci_1', description: 'Display OLED Service Pack iPhone 15 Pro', type: 'ricambio', quantity: 1, unitPrice: 285 },
        { id: 'ci_2', description: 'Manodopera e guarnizione IP68', type: 'manodopera', quantity: 1, unitPrice: 45 },
      ],
      vatRate: 22,
      pricesIncludeVat: true,
      assignedOperator: 'Banco 1',
      createdAt: hoursAgo(26),
      updatedAt: hoursAgo(4),
    },
    {
      id: 'rep_102',
      ticketNumber: 'RIP-2026-0002',
      customerId: 'cust_2',
      customerFirstName: 'Giulia',
      customerLastName: 'Ferretti',
      customerPhone: '347 9102845',
      customerEmail: 'giulia.ferretti@email.it',
      brand: 'Samsung',
      model: 'Galaxy S24 Ultra',
      imeiOrSerial: '351904827164509',
      unlockCode: 'Sequenza L-inversa',
      checklist: {
        schermo: { status: 'integro', note: 'Pellicola presente' },
        scocca: { status: 'integro', note: '' },
        fotocamera: { status: 'integro', note: '' },
        accensione: { status: 'non_funzionante', note: 'Non carica da USB-C' },
      },
      reportedIssue: 'Porta di ricarica USB-C lenta e con falsi contatti',
      internalNotes: 'Ordinato connettore sub-board originale GH96',
      statusId: 'attesa_ricambio',
      statusHistory: [
        {
          id: 'h_3',
          fromStatusId: null,
          toStatusId: 'attesa',
          changedAt: hoursAgo(20),
          operatorName: 'Accettazione',
        },
        {
          id: 'h_4',
          fromStatusId: 'attesa',
          toStatusId: 'attesa_ricambio',
          changedAt: hoursAgo(12),
          operatorName: 'Tecnico Banco 2',
        },
      ],
      costItems: [
        { id: 'ci_3', description: 'Sub-board ricarica USB-C Samsung S24 Ultra', type: 'ricambio', quantity: 1, unitPrice: 55 },
        { id: 'ci_4', description: 'Manodopera sostituzione e test', type: 'manodopera', quantity: 1, unitPrice: 35 },
      ],
      vatRate: 22,
      pricesIncludeVat: true,
      assignedOperator: 'Banco 2',
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(12),
    },
    {
      id: 'rep_103',
      ticketNumber: 'RIP-2026-0003',
      customerId: 'cust_3',
      customerFirstName: 'Alessandro',
      customerLastName: 'Conti',
      customerPhone: '320 5541982',
      customerEmail: 'a.conti@studiolegaleconti.it',
      brand: 'Apple',
      model: 'iPhone 13',
      imeiOrSerial: '359028174650112',
      unlockCode: '449100',
      checklist: {
        schermo: { status: 'integro', note: '' },
        scocca: { status: 'integro', note: '' },
        fotocamera: { status: 'integro', note: '' },
        accensione: { status: 'integro', note: 'Stato batteria 71%' },
      },
      reportedIssue: 'Batteria si scarica velocemente e telefono si spegne al 20%',
      internalNotes: 'Batteria sostituita e testata con successo, pronto per consegna',
      statusId: 'pronto',
      statusHistory: [
        {
          id: 'h_5',
          fromStatusId: null,
          toStatusId: 'attesa',
          changedAt: hoursAgo(15),
          operatorName: 'Accettazione',
        },
        {
          id: 'h_6',
          fromStatusId: 'attesa',
          toStatusId: 'pronto',
          changedAt: hoursAgo(2),
          operatorName: 'Tecnico Banco 1',
        },
      ],
      costItems: [
        { id: 'ci_5', description: 'Batteria alta capacità iPhone 13', type: 'ricambio', quantity: 1, unitPrice: 49 },
        { id: 'ci_6', description: 'Manodopera sostituzione batteria', type: 'manodopera', quantity: 1, unitPrice: 30 },
      ],
      vatRate: 22,
      pricesIncludeVat: true,
      assignedOperator: 'Banco 1',
      createdAt: hoursAgo(15),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'rep_104',
      ticketNumber: 'RIP-2026-0004',
      customerId: 'cust_4',
      customerFirstName: 'Sara',
      customerLastName: 'Moretti',
      customerPhone: '349 7731209',
      customerEmail: 'sara.moretti@email.it',
      brand: 'Xiaomi',
      model: 'Redmi Note 13 Pro',
      imeiOrSerial: '864920194857321',
      unlockCode: '0000',
      checklist: {
        schermo: { status: 'integro', note: '' },
        scocca: { status: 'graffiato', note: '' },
        fotocamera: { status: 'danneggiato', note: 'Vetrino fotocamera incrinato' },
        accensione: { status: 'integro', note: '' },
      },
      reportedIssue: 'Foto sfocate e vetrino fotocamera posteriore rotto',
      internalNotes: 'Da verificare modulo ottico principale in fase di diagnosi',
      statusId: 'diagnosi',
      statusHistory: [
        {
          id: 'h_7',
          fromStatusId: null,
          toStatusId: 'attesa',
          changedAt: hoursAgo(5),
          operatorName: 'Accettazione',
        },
        {
          id: 'h_8',
          fromStatusId: 'attesa',
          toStatusId: 'diagnosi',
          changedAt: hoursAgo(1),
          operatorName: 'Tecnico Banco 2',
        },
      ],
      costItems: [
        { id: 'ci_7', description: 'Vetrino lente fotocamera + pulizia sensore', type: 'ricambio', quantity: 1, unitPrice: 25 },
        { id: 'ci_8', description: 'Manodopera', type: 'manodopera', quantity: 1, unitPrice: 25 },
      ],
      vatRate: 22,
      pricesIncludeVat: true,
      assignedOperator: 'Banco 2',
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(1),
    },
  ];

  const spares: SparePart[] = [
    {
      id: 'sp_1',
      category: 'Connettore Ricarica',
      brand: 'Samsung',
      model: 'Galaxy S24 Ultra',
      quality: 'Originale',
      price: 32.5,
      quantity: 1,
      status: 'da_ordinare',
      supplier: 'EuroRicambi Mobile',
      linkedTicketNumber: 'RIP-2026-0002',
      notes: 'Urgente per scheda RIP-2026-0002',
      createdAt: hoursAgo(12),
      updatedAt: hoursAgo(12),
    },
    {
      id: 'sp_2',
      category: 'Schermo',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      quality: 'Originale',
      price: 215.0,
      quantity: 2,
      status: 'disponibile',
      supplier: 'Apple IRP / DistriParts',
      notes: 'Scorta laboratorio',
      createdAt: hoursAgo(48),
      updatedAt: hoursAgo(10),
    },
    {
      id: 'sp_3',
      category: 'Batteria',
      brand: 'Apple',
      model: 'iPhone 14',
      quality: 'OEM',
      price: 28.0,
      quantity: 3,
      status: 'ordinato',
      supplier: 'TechSupply Italia',
      notes: 'In consegna domani mattina',
      createdAt: hoursAgo(24),
      updatedAt: hoursAgo(6),
    },
    {
      id: 'sp_4',
      category: 'Fotocamera',
      brand: 'Xiaomi',
      model: 'Redmi Note 13 Pro',
      quality: 'Originale',
      price: 18.0,
      quantity: 1,
      status: 'da_ordinare',
      supplier: 'MobileParts Srl',
      linkedTicketNumber: 'RIP-2026-0004',
      notes: 'Vetrino + frame',
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
  ];

  const appointments: Appointment[] = [
    {
      id: 'apt_1',
      customerName: 'Alessandro Conti',
      phone: '320 5541982',
      deviceModel: 'iPhone 13',
      reason: 'Ritiro dispositivo riparato (RIP-2026-0003)',
      date: todayStr,
      timeSlot: '16:30 - 17:00',
      status: 'confermato',
      createdAt: hoursAgo(4),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'apt_2',
      customerName: 'Elena Rinaldi',
      phone: '338 9940123',
      deviceModel: 'iPhone 14 Pro Max',
      reason: 'Sostituzione batteria express in 45 min',
      date: tomorrowStr,
      timeSlot: '10:00 - 10:45',
      status: 'confermato',
      createdAt: hoursAgo(8),
      updatedAt: hoursAgo(8),
    },
    {
      id: 'apt_3',
      customerName: 'Davide Pellegrini',
      phone: '345 1120934',
      deviceModel: 'Google Pixel 8',
      reason: 'Valutazione schermo con righe verdi',
      date: tomorrowStr,
      timeSlot: '15:30 - 16:00',
      status: 'in_attesa',
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
  ];

  return {
    version: 1,
    operators: [],
    repairs,
    customers,
    spares,
    appointments,
    settings: {
      shopName: 'RiparaDesk Lab',
      shopLogo: '',
      shopAddress: 'Via Roma 48, 20121 Milano',
      shopPhone: '02 8940 1122',
      shopEmail: 'assistenza@riparadesk.it',
      shopOpeningHours: DEFAULT_SHOP_OPENING_HOURS,
      shopVatNumber: 'IT09876543210',
      defaultVatRate: 22,
      nasFolderLabel: 'default',
      autoBackup: { ...DEFAULT_AUTO_BACKUP_SETTINGS },
      theme: DEFAULT_APP_THEME,
      deviceTypes: [...DEFAULT_DEVICE_TYPES],
      hiddenDeviceTypes: [],
      deviceBrands: [...DEFAULT_DEVICE_BRANDS],
      hiddenDeviceBrands: [],
      quickFaults: [...DEFAULT_QUICK_FAULTS],
      hiddenQuickFaults: [],
      repairPartPresets: [...DEFAULT_REPAIR_PART_PRESETS],
      hiddenRepairPartPresets: [],
      spareCategories: [...DEFAULT_SPARE_CATEGORIES],
      hiddenSpareCategories: [],
      spareQualities: [...DEFAULT_SPARE_QUALITIES],
      hiddenSpareQualities: [],
      whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t })),
      receiptConditions: DEFAULT_RECEIPT_CONDITIONS.map((c) => ({ ...c })),
      statuses: getDefaultStatuses(),
      columns: getDefaultColumns(),
      quoteColumns: DEFAULT_QUOTE_COLUMNS.map((c) => ({ ...c })),
      customerFields: DEFAULT_CUSTOMER_FIELDS.map((f) => ({ ...f })),
    },
    ticketCountersByYear: {},
  };
}

class LocalNasDatabase {
  private activeDir: string;
  private dbFilePath: string;
  private data: StoredDatabase;
  private writeChain: Promise<void> = Promise.resolve();
  private autoBackupInFlight: Promise<AutoBackupRecord | null> | null = null;

  constructor() {
    this.activeDir = resolveConfinedNasDir();
    this.dbFilePath = path.join(this.activeDir, DB_FILENAME);
    this.data = this.loadOrInitialize();
  }

  private loadOrInitialize(): StoredDatabase {
    if (fs.existsSync(this.dbFilePath)) {
      try {
        const raw = fs.readFileSync(this.dbFilePath, 'utf8');
        const parsed = JSON.parse(raw) as StoredDatabase;
        const normalizedTypes = normalizeDeviceTypes(parsed.settings?.deviceTypes);
        const normalizedBrands = normalizeDeviceBrands(parsed.settings?.deviceBrands);
        const normalizedFaults = normalizeQuickFaults(parsed.settings?.quickFaults);
        const normalizedRepairParts = normalizeRepairPartPresets(parsed.settings?.repairPartPresets);
        const normalizedSpareCategories = normalizeSpareCategories(
          parsed.settings?.spareCategories
        );
        const normalizedSpareQualities = normalizeSpareQualities(parsed.settings?.spareQualities);
        const existingColumns = Array.isArray(parsed.settings?.columns)
          ? [...parsed.settings.columns]
          : getDefaultColumns();
        if (!existingColumns.some((c) => c.key === 'estimatedDeliveryDate')) {
          const sortedCols = existingColumns.slice().sort((a, b) => a.order - b.order);
          const createdIdx = sortedCols.findIndex((c) => c.key === 'createdAt');
          const insertIdx = createdIdx >= 0 ? createdIdx + 1 : sortedCols.length;
          sortedCols.splice(insertIdx, 0, {
            key: 'estimatedDeliveryDate',
            label: 'Consegna prevista',
            visible: true,
            order: insertIdx,
            color: '#0F172A',
          });
          existingColumns.splice(
            0,
            existingColumns.length,
            ...sortedCols.map((c, idx) => ({ ...c, order: idx }))
          );
        }
        const existingStatuses: StatusConfig[] =
          Array.isArray(parsed.settings?.statuses) && parsed.settings.statuses.length > 0
            ? [...parsed.settings.statuses]
            : getDefaultStatuses();
        if (
          !existingStatuses.some(
            (s) =>
              s.id === 'ko_riparazione' ||
              (s.label || '').trim().toLowerCase() === 'ko riparazione'
          )
        ) {
          const nextOrder =
            existingStatuses.reduce(
              (max, s) => (typeof s.order === 'number' && s.order > max ? s.order : max),
              -1
            ) + 1;
          existingStatuses.push({
            id: 'ko_riparazione',
            label: 'KO riparazione',
            color: '#DC2626',
            icon: 'XCircle',
            visible: true,
            order: nextOrder,
          });
        }
        const seedDefaults = createSeedDatabase();
        const validSpareStatuses = new Set([
          'da_ordinare',
          'ordinato',
          'disponibile',
          'non_disponibile',
          'consegnato',
        ]);
        const normalizedSpares: SparePart[] = Array.isArray(parsed.spares)
          ? partitionExpiredDeliveredOrders(
              parsed.spares.map((sp) => {
                const rawStatus: string = typeof sp?.status === 'string' ? sp.status : '';
                if (validSpareStatuses.has(rawStatus)) {
                  return sp;
                }
                return {
                  ...sp,
                  status: rawStatus === 'installato' ? 'disponibile' : 'da_ordinare',
                };
              })
            ).active
          : seedDefaults.spares;
        return {
          ...seedDefaults,
          ...parsed,
          spares: normalizedSpares,
          settings: {
            ...seedDefaults.settings,
            ...parsed.settings,
            statuses: existingStatuses,
            columns: existingColumns,
            quoteColumns: normalizeQuoteColumns(parsed.settings?.quoteColumns),
            customerFields: normalizeCustomerFields(parsed.settings?.customerFields),
            shopLogo: sanitizeShopLogoDataUrl(parsed.settings?.shopLogo),
            shopOpeningHours:
              typeof parsed.settings?.shopOpeningHours === 'string'
                ? parsed.settings.shopOpeningHours
                : DEFAULT_SHOP_OPENING_HOURS,
            theme: normalizeAppTheme(parsed.settings?.theme),
            deviceTypes: normalizedTypes,
            hiddenDeviceTypes: normalizeHiddenDeviceTypes(
              parsed.settings?.hiddenDeviceTypes,
              normalizedTypes
            ),
            deviceBrands: normalizedBrands,
            hiddenDeviceBrands: normalizeHiddenDeviceBrands(
              parsed.settings?.hiddenDeviceBrands,
              normalizedBrands
            ),
            quickFaults: normalizedFaults,
            hiddenQuickFaults: normalizeHiddenQuickFaults(
              parsed.settings?.hiddenQuickFaults,
              normalizedFaults
            ),
            repairPartPresets: normalizedRepairParts,
            hiddenRepairPartPresets: normalizeHiddenRepairPartPresets(
              parsed.settings?.hiddenRepairPartPresets,
              normalizedRepairParts
            ),
            spareCategories: normalizedSpareCategories,
            hiddenSpareCategories: normalizeHiddenSpareCategories(
              parsed.settings?.hiddenSpareCategories,
              normalizedSpareCategories
            ),
            spareQualities: normalizedSpareQualities,
            hiddenSpareQualities: normalizeHiddenSpareQualities(
              parsed.settings?.hiddenSpareQualities,
              normalizedSpareQualities
            ),
            receiptConditions: normalizeReceiptConditions(parsed.settings?.receiptConditions),
            whatsappTemplates: normalizeWhatsAppTemplates(parsed.settings?.whatsappTemplates),
            autoBackup: normalizeAutoBackupSettings(parsed.settings?.autoBackup),
          },
          ticketCountersByYear:
            parsed.ticketCountersByYear && typeof parsed.ticketCountersByYear === 'object'
              ? { ...parsed.ticketCountersByYear }
              : {},
        };
      } catch (err) {
        console.error('Errore lettura database NAS, salvo copia del file corrotto e reinizializzo:', err);
        try {
          const corruptStamp = new Date().toISOString().replace(/[:.]/g, '-');
          const corruptBackupPath = path.join(
            this.activeDir,
            `${DB_FILENAME}.corrupt-${corruptStamp}.json`
          );
          fs.copyFileSync(this.dbFilePath, corruptBackupPath);
        } catch (backupErr) {
          console.error('Impossibile salvare copia di sicurezza del file database corrotto:', backupErr);
        }
      }
    }
    const seeded = createSeedDatabase();
    this.writeAtomicSync(seeded);
    return seeded;
  }

  private writeAtomicSync(snapshot: StoredDatabase) {
    fs.mkdirSync(this.activeDir, { recursive: true });
    const tmpPath = path.join(
      this.activeDir,
      `${DB_FILENAME}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
    );
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.dbFilePath);
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore cleanup failure
      }
      throw err;
    }
  }

  private persist(): Promise<void> {
    const snapshot = structuredClone(this.data);
    const nextWrite = this.writeChain
      .catch(() => undefined)
      .then(async () => {
        await fs.promises.mkdir(this.activeDir, { recursive: true });
        const tmpPath = path.join(
          this.activeDir,
          `${DB_FILENAME}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`
        );
        try {
          await fs.promises.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
          await fs.promises.rename(tmpPath, this.dbFilePath);
        } catch (err) {
          await fs.promises.unlink(tmpPath).catch(() => undefined);
          throw err;
        }
      });
    this.writeChain = nextWrite.catch(() => undefined);
    return nextWrite;
  }

  public getNasInfo() {
    return {
      activePath: this.activeDir,
      dbFilePath: this.dbFilePath,
      folderLabel: this.data.settings.nasFolderLabel || 'default',
      fileSizeBytes: fs.existsSync(this.dbFilePath) ? fs.statSync(this.dbFilePath).size : 0,
    };
  }

  private resolveConfinedBackupDir(folder?: string): { folder: string; fullPath: string } {
    const cleanFolder = sanitizeBackupFolderPath(
      folder ?? this.data.settings.autoBackup?.destinationFolder
    );
    const fullPath = path.resolve(this.activeDir, cleanFolder);
    if (!fullPath.startsWith(this.activeDir + path.sep)) {
      throw new Error('Cartella di salvataggio non consentita');
    }
    return { folder: cleanFolder, fullPath };
  }

  private getAttachmentsSummary() {
    let totalPhotos = 0;
    let totalSignatures = 0;
    for (const r of this.data.repairs) {
      totalPhotos += Array.isArray(r.aestheticPhotos) ? r.aestheticPhotos.length : 0;
      if (r.customerSignature) totalSignatures += 1;
    }
    const hasShopLogo = Boolean(this.data.settings.shopLogo);
    return {
      totalPhotos,
      totalSignatures,
      hasShopLogo,
      totalAttachments: totalPhotos + totalSignatures + (hasShopLogo ? 1 : 0),
    };
  }

  private async collectAppSourceBundle(): Promise<{
    generatedAt: string;
    fileCount: number;
    files: { path: string; sizeBytes: number; content: string }[];
  }> {
    const projectRoot = process.cwd();
    const rootFiles = [
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'index.html',
      'metadata.json',
      'server.ts',
    ];
    const sourceDirs = ['src', 'server', 'shared'];
    const files: { path: string; sizeBytes: number; content: string }[] = [];

    const addFileIfReadable = async (absPath: string) => {
      try {
        const stat = await fs.promises.stat(absPath);
        if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return;
        const content = await fs.promises.readFile(absPath, 'utf8');
        const rel = path.relative(projectRoot, absPath).replace(/\\/g, '/');
        files.push({ path: rel, sizeBytes: stat.size, content });
      } catch {
        // skip unreadable files
      }
    };

    const walkDir = async (dirPath: string) => {
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (
          entry.name.startsWith('.') ||
          entry.name === 'node_modules' ||
          entry.name === 'dist' ||
          entry.name === 'nas-data'
        ) {
          continue;
        }
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          await walkDir(full);
        } else if (entry.isFile()) {
          await addFileIfReadable(full);
        }
      }
    };

    for (const rel of rootFiles) {
      await addFileIfReadable(path.join(projectRoot, rel));
    }
    for (const dir of sourceDirs) {
      await walkDir(path.join(projectRoot, dir));
    }

    files.sort((a, b) => a.path.localeCompare(b.path));
    return {
      generatedAt: new Date().toISOString(),
      fileCount: files.length,
      files,
    };
  }

  private listAvailableBackupFolders(): string[] {
    const found = new Set<string>(['backups']);
    const configured = sanitizeBackupFolderPath(this.data.settings.autoBackup?.destinationFolder);
    found.add(configured);

    try {
      fs.mkdirSync(this.activeDir, { recursive: true });
      const topEntries = fs.readdirSync(this.activeDir, { withFileTypes: true });
      for (const entry of topEntries) {
        if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
        const relTop = sanitizeBackupFolderPath(entry.name);
        found.add(relTop);
        try {
          const subEntries = fs.readdirSync(path.join(this.activeDir, entry.name), {
            withFileTypes: true,
          });
          for (const sub of subEntries) {
            if (!sub.isDirectory() || sub.name.startsWith('.')) continue;
            found.add(sanitizeBackupFolderPath(`${entry.name}/${sub.name}`));
          }
        } catch {
          // ignore unreadable subdirectory
        }
      }
    } catch {
      // ignore read errors
    }

    return Array.from(found).sort((a, b) => a.localeCompare(b, 'it'));
  }

  private listBackupsInFolder(folder?: string): AutoBackupRecord[] {
    const { folder: cleanFolder, fullPath } = this.resolveConfinedBackupDir(folder);
    if (!fs.existsSync(fullPath)) return [];
    try {
      const entries = fs.readdirSync(fullPath, { withFileTypes: true });
      const records: AutoBackupRecord[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
        const filePath = path.join(fullPath, entry.name);
        const stat = fs.statSync(filePath);
        const isFullApp = entry.name.includes('full_app');
        const trigger: AutoBackupTrigger = entry.name.includes('-startup-')
          ? 'startup'
          : entry.name.includes('-scheduled-')
            ? 'scheduled'
            : 'manual';
        records.push({
          filename: entry.name,
          folder: cleanFolder,
          path: filePath,
          scope: isFullApp ? 'full_app' : 'database',
          createdAt: stat.mtime.toISOString(),
          sizeBytes: stat.size,
          attachmentsCount:
            this.data.settings.autoBackup?.lastBackupFilename === entry.name
              ? this.data.settings.autoBackup.lastBackupAttachmentsCount ??
                this.getAttachmentsSummary().totalAttachments
              : this.getAttachmentsSummary().totalAttachments,
          trigger,
        });
      }
      return records
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, 20);
    } catch {
      return [];
    }
  }

  public getBackupInfo(): BackupInfo {
    const config = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const { folder, fullPath } = this.resolveConfinedBackupDir(config.destinationFolder);
    const attachments = this.getAttachmentsSummary();
    return {
      destinationFolder: folder,
      resolvedFolderPath: fullPath,
      availableFolders: this.listAvailableBackupFolders(),
      backups: this.listBackupsInFolder(folder),
      attachmentsCount: attachments.totalAttachments,
      databaseSizeBytes: fs.existsSync(this.dbFilePath) ? fs.statSync(this.dbFilePath).size : 0,
    };
  }

  public resolveDownloadableBackupPath(filename: string, folder?: string): string | null {
    const safeName = path.basename(filename);
    if (safeName !== filename || !/^[a-zA-Z0-9._-]+\.json$/.test(safeName)) {
      return null;
    }
    const { fullPath } = this.resolveConfinedBackupDir(folder);
    const target = path.resolve(fullPath, safeName);
    if (!target.startsWith(fullPath + path.sep)) {
      return null;
    }
    return fs.existsSync(target) ? target : null;
  }

  public async createBackupSnapshot(options?: {
    scope?: AutoBackupScope;
    destinationFolder?: string;
    trigger?: AutoBackupTrigger;
  }): Promise<AutoBackupRecord> {
    const currentConfig = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const scope: AutoBackupScope =
      options?.scope === 'full_app' || options?.scope === 'database'
        ? options.scope
        : currentConfig.scope;
    const trigger: AutoBackupTrigger = options?.trigger ?? 'manual';
    const { folder, fullPath: backupsDir } = this.resolveConfinedBackupDir(
      options?.destinationFolder ?? currentConfig.destinationFolder
    );

    await fs.promises.mkdir(backupsDir, { recursive: true });
    const nowIso = new Date().toISOString();
    const stamp = nowIso.replace(/[:.]/g, '-');
    const filename = `backup-${scope}-${trigger}-${stamp}.json`;
    const backupPath = path.join(backupsDir, filename);

    const attachmentsSummary = this.getAttachmentsSummary();
    const safeDatabaseSnapshot = {
      ...structuredClone(this.data),
      operators: this.getOperatorsSafe(),
    };
    const archivePayload: Record<string, unknown> = {
      format: scope === 'full_app' ? 'riparadesk-full-app-backup' : 'riparadesk-database-backup',
      version: 2,
      scope,
      trigger,
      createdAt: nowIso,
      destinationFolder: folder,
      attachmentsSummary,
      database: safeDatabaseSnapshot,
    };

    if (scope === 'full_app') {
      archivePayload.appBundle = await this.collectAppSourceBundle();
    }

    const serialized = JSON.stringify(archivePayload, null, 2);
    const tmpPath = `${backupPath}.tmp-${process.pid}-${Date.now()}`;
    await fs.promises.writeFile(tmpPath, serialized, 'utf8');
    await fs.promises.rename(tmpPath, backupPath);

    const sizeBytes = Buffer.byteLength(serialized, 'utf8');
    const record: AutoBackupRecord = {
      filename,
      folder,
      path: backupPath,
      scope,
      createdAt: nowIso,
      sizeBytes,
      attachmentsCount: attachmentsSummary.totalAttachments,
      trigger,
    };

    this.data.settings = {
      ...this.data.settings,
      autoBackup: {
        ...currentConfig,
        destinationFolder: folder,
        lastBackupAt: nowIso,
        lastBackupFilename: filename,
        lastBackupScope: scope,
        lastBackupTrigger: trigger,
        lastBackupSizeBytes: sizeBytes,
        lastBackupAttachmentsCount: attachmentsSummary.totalAttachments,
      },
    };
    await this.persist();
    return record;
  }

  public async runScheduledBackupIfDue(
    trigger: 'startup' | 'scheduled' = 'startup'
  ): Promise<AutoBackupRecord | null> {
    const config = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    if (!isAutoBackupDue(config)) return null;

    if (!this.autoBackupInFlight) {
      this.autoBackupInFlight = this.createBackupSnapshot({
        scope: config.scope,
        destinationFolder: config.destinationFolder,
        trigger,
      })
        .catch((err) => {
          console.error('Errore salvataggio automatico dati:', err);
          return null;
        })
        .finally(() => {
          this.autoBackupInFlight = null;
        });
    }
    return this.autoBackupInFlight;
  }

  public async switchNasSubfolder(subfolder: string): Promise<void> {
    const nextDir = resolveConfinedNasDir(subfolder);
    const cleanLabel = subfolder.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
    this.activeDir = nextDir;
    this.dbFilePath = path.join(nextDir, DB_FILENAME);
    this.data.settings.nasFolderLabel = cleanLabel;
    await this.persist();
  }

  public getData(): StoredDatabase {
    return this.data;
  }

  public getOperatorsSafe(): Operator[] {
    return this.data.operators.map(({ passwordHash: _ph, ...op }) => op);
  }

  public findOperatorByUsername(username: string): StoredOperator | undefined {
    const norm = username.trim().toLowerCase();
    return this.data.operators.find((o) => o.username.toLowerCase() === norm && o.active);
  }

  public findOperatorById(id: string): StoredOperator | undefined {
    return this.data.operators.find((o) => o.id === id && o.active);
  }

  public async createOperator(input: {
    username: string;
    displayName: string;
    role: OperatorRole;
    password: string;
    signatureDataUrl?: string;
    signatureSignedAt?: string;
  }): Promise<Operator> {
    const norm = input.username.trim().toLowerCase();
    if (this.data.operators.some((o) => o.username.toLowerCase() === norm)) {
      throw new Error('Nome utente operatore già esistente');
    }
    const op: StoredOperator = {
      id: `op_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      username: norm,
      displayName: input.displayName.trim(),
      role: input.role,
      active: true,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(input.password),
      ...(input.role === 'tecnico' && input.signatureDataUrl
        ? {
            signatureDataUrl: input.signatureDataUrl,
            signatureSignedAt: input.signatureSignedAt || new Date().toISOString(),
          }
        : {}),
    };
    this.data.operators.push(op);
    await this.persist();
    const { passwordHash: _ph, ...safe } = op;
    return safe;
  }

  public async updateOperator(
    id: string,
    patch: {
      displayName?: string;
      role?: OperatorRole;
      active?: boolean;
      password?: string;
      signatureDataUrl?: string | null;
      signatureSignedAt?: string | null;
    }
  ): Promise<Operator | null> {
    const idx = this.data.operators.findIndex((o) => o.id === id);
    if (idx === -1) return null;
    const current = this.data.operators[idx];
    const nextSignatureDataUrl =
      patch.signatureDataUrl === undefined
        ? current.signatureDataUrl
        : patch.signatureDataUrl || undefined;
    const nextSignatureSignedAt =
      patch.signatureDataUrl === undefined
        ? current.signatureSignedAt
        : patch.signatureDataUrl
          ? patch.signatureSignedAt || new Date().toISOString()
          : undefined;
    const updated: StoredOperator = {
      ...current,
      displayName: patch.displayName?.trim() || current.displayName,
      role: patch.role ?? current.role,
      active: patch.active ?? current.active,
      passwordHash: patch.password ? hashPassword(patch.password) : current.passwordHash,
      signatureDataUrl: nextSignatureDataUrl,
      signatureSignedAt: nextSignatureSignedAt,
    };
    this.data.operators[idx] = updated;
    await this.persist();
    const { passwordHash: _ph, ...safe } = updated;
    return safe;
  }

  public async deleteOperator(id: string): Promise<boolean> {
    const prev = this.data.operators.length;
    this.data.operators = this.data.operators.filter((o) => o.id !== id);
    if (this.data.operators.length === prev) return false;
    await this.persist();
    return true;
  }

  // Repairs
  public allocateNextTicketNumber(date: Date = new Date()): string {
    const year = getItalianCalendarYear(date);
    const yearKey = String(year);
    const counters = this.data.ticketCountersByYear ?? {};
    let maxSeq = Math.max(0, Number(counters[yearKey]) || 0);
    for (const r of this.data.repairs) {
      const seq = parseAnnualTicketSequence(r.ticketNumber, year);
      if (seq !== null && seq > maxSeq) {
        maxSeq = seq;
      }
    }
    const nextSeq = maxSeq + 1;
    this.data.ticketCountersByYear = {
      ...counters,
      [yearKey]: nextSeq,
    };
    return formatTicketNumber(nextSeq, year);
  }

  public async reserveNextRepair(input: {
    operatorName: string;
    prefillCustomer?: Partial<Customer>;
    prefillDevice?: {
      deviceType?: string;
      brand?: string;
      model?: string;
      reportedIssue?: string;
    };
  }): Promise<RepairTicket> {
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const ticketNumber = this.allocateNextTicketNumber(nowDate);
    const initialStatus = this.data.settings.statuses[0]?.id || 'attesa';
    const prefill = input.prefillCustomer;
    const devicePrefill = input.prefillDevice;

    const ticket: RepairTicket = {
      id: `rep_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ticketNumber,
      customerId: prefill?.id || '',
      customerFirstName: prefill?.firstName?.trim() || '',
      customerLastName: prefill?.lastName?.trim() || '',
      customerPhone: prefill?.phone?.trim() || '',
      customerPhone2: prefill?.phone2?.trim() || '',
      customerEmail: prefill?.email?.trim() || '',
      customerNotes: prefill?.notes?.trim() || '',
      deviceType: devicePrefill?.deviceType?.trim() || '',
      brand: devicePrefill?.brand?.trim() || '',
      model: devicePrefill?.model?.trim() || '',
      imeiOrSerial: '',
      unlockCode: '',
      aestheticNotes: '',
      aestheticPhotos: [],
      reportedIssue: devicePrefill?.reportedIssue?.trim() || '',
      entryDate: getItalianDateInputValue(nowDate),
      estimatedDeliveryDate: '',
      quoteConfirmed: false,
      internalNotes: '',
      statusId: initialStatus,
      statusHistory: [
        {
          id: `hist_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
          fromStatusId: null,
          toStatusId: initialStatus,
          changedAt: nowIso,
          operatorName: input.operatorName || 'Operatore',
        },
      ],
      operationLog: [],
      costItems: [],
      vatRate: this.data.settings.defaultVatRate ?? 22,
      pricesIncludeVat: true,
      assignedOperator: input.operatorName || 'Operatore',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.data.repairs.unshift(ticket);
    await this.persist();
    return ticket;
  }

  public async upsertRepair(repair: RepairTicket): Promise<RepairTicket> {
    const idx = this.data.repairs.findIndex((r) => r.id === repair.id);
    if (idx >= 0) {
      this.data.repairs[idx] = repair;
    } else {
      this.data.repairs.unshift(repair);
    }
    await this.persist();
    return repair;
  }

  public async deleteRepair(id: string): Promise<boolean> {
    const prev = this.data.repairs.length;
    this.data.repairs = this.data.repairs.filter((r) => r.id !== id);
    if (this.data.repairs.length === prev) return false;
    await this.persist();
    return true;
  }

  // Customers
  public async upsertCustomer(customer: Customer): Promise<Customer> {
    const idx = this.data.customers.findIndex((c) => c.id === customer.id);
    if (idx >= 0) {
      this.data.customers[idx] = customer;
    } else {
      this.data.customers.unshift(customer);
    }
    await this.persist();
    return customer;
  }

  public async deleteCustomer(id: string): Promise<boolean> {
    const prev = this.data.customers.length;
    this.data.customers = this.data.customers.filter((c) => c.id !== id);
    if (this.data.customers.length === prev) return false;
    await this.persist();
    return true;
  }

  public async clearAllCustomers(): Promise<number> {
    const deletedCount = this.data.customers.length;
    if (deletedCount === 0) return 0;
    this.data.customers = [];
    await this.persist();
    return deletedCount;
  }

  // Spares
  public async upsertSpare(spare: SparePart): Promise<SparePart> {
    const idx = this.data.spares.findIndex((s) => s.id === spare.id);
    if (idx >= 0) {
      this.data.spares[idx] = spare;
    } else {
      this.data.spares.unshift(spare);
    }
    await this.persist();
    return spare;
  }

  public async deleteSpare(id: string): Promise<boolean> {
    const prev = this.data.spares.length;
    this.data.spares = this.data.spares.filter((s) => s.id !== id);
    if (this.data.spares.length === prev) return false;
    await this.persist();
    return true;
  }

  // Appointments
  public async upsertAppointment(appointment: Appointment): Promise<Appointment> {
    const idx = this.data.appointments.findIndex((a) => a.id === appointment.id);
    if (idx >= 0) {
      this.data.appointments[idx] = appointment;
    } else {
      this.data.appointments.unshift(appointment);
    }
    await this.persist();
    return appointment;
  }

  public async deleteAppointment(id: string): Promise<boolean> {
    const prev = this.data.appointments.length;
    this.data.appointments = this.data.appointments.filter((a) => a.id !== id);
    if (this.data.appointments.length === prev) return false;
    await this.persist();
    return true;
  }

  public async pruneExpiredCompletedAppointments(nowMs = Date.now()): Promise<string[]> {
    const { active, expiredIds } = partitionExpiredCompletedAppointments(
      this.data.appointments,
      nowMs
    );
    if (expiredIds.length === 0) return [];
    this.data.appointments = active;
    await this.persist();
    return expiredIds;
  }

  public async pruneExpiredDeliveredOrders(nowMs = Date.now()): Promise<string[]> {
    const { active, expiredIds } = partitionExpiredDeliveredOrders(
      this.data.spares,
      nowMs
    );
    if (expiredIds.length === 0) return [];
    this.data.spares = active;
    await this.persist();
    return expiredIds;
  }

  // Settings
  public async updateSettings(next: ShopSettings): Promise<ShopSettings> {
    const existingBackup = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const incomingBackup = next.autoBackup
      ? normalizeAutoBackupSettings({
          ...existingBackup,
          ...next.autoBackup,
        })
      : existingBackup;

    const { fullPath } = this.resolveConfinedBackupDir(incomingBackup.destinationFolder);
    await fs.promises.mkdir(fullPath, { recursive: true });

    const normalized: ShopSettings = {
      ...next,
      theme: normalizeAppTheme(next.theme),
      autoBackup: incomingBackup,
    };
    this.data.settings = normalized;
    await this.persist();
    return normalized;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export const db = new LocalNasDatabase();
