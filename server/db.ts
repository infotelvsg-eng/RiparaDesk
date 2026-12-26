import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  AppIntegrityReport,
  AppMaintenanceStatus,
  Appointment,
  AutoBackupRecord,
  AutoBackupTrigger,
  BackupInfo,
  BackupInspectResult,
  BackupRestoreResult,
  ColumnConfig,
  Customer,
  LicenseRecord,
  Operator,
  OperatorRole,
  Reminder,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
  UsedPurchase,
} from '../shared/types';
import { DEFAULT_APP_THEME, normalizeAppTheme } from '../shared/theme';
import { getRepairCreationYear } from '../shared/repairImportExport';
import { LocalMediaStore } from './mediaStore';
import {
  SqliteStore,
  exportSqliteBackupFile,
  hasSqliteMagicHeader,
  readSqliteBackupFile,
} from './sqliteStore';
import {
  DEFAULT_AUTO_BACKUP_SETTINGS,
  DEFAULT_CUSTOMER_FIELDS,
  DEFAULT_DELIVERED_ACCESSORIES,
  DEFAULT_DEVICE_BRANDS,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_PRINT_SETTINGS,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_QUOTE_COLUMNS,
  DEFAULT_RECEIPT_CONDITIONS,
  DEFAULT_REPAIR_PART_PRESETS,
  DEFAULT_SHOP_OPENING_HOURS,
  DEFAULT_SPARE_CATEGORIES,
  DEFAULT_SPARE_QUALITIES,
  DEFAULT_USED_VALUATION_LINKS,
  DEFAULT_WHATSAPP_TEMPLATES,
  MAX_RETAINED_BACKUPS,
  backfillUsedPurchaseProgressiveNumbers,
  findLowestAvailableTicketSequence,
  formatTicketNumber,
  getItalianCalendarYear,
  getItalianDateInputValue,
  isAbsoluteBackupPath,
  isAutoBackupDue,
  isValidSqliteBackupFilename,
  normalizeAutoBackupSettings,
  normalizeCustomerFields,
  normalizeDeviceBrands,
  normalizeDeviceModels,
  normalizeDeviceTypes,
  normalizeHiddenDeviceBrands,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeHiddenSpareCategories,
  normalizeHiddenSpareQualities,
  normalizePrintSettings,
  normalizeQuickFaults,
  normalizeQuoteColumns,
  normalizeReceiptConditions,
  normalizeRepairPartPresets,
  normalizeSpareCategories,
  normalizeSpareQualities,
  normalizeUsedValuationLinks,
  normalizeWhatsAppTemplates,
  partitionExpiredCompletedAppointments,
  partitionExpiredCompletedReminders,
  partitionExpiredDeliveredOrders,
  sanitizeBackupFolderPath,
  sanitizeIsoDateInput,
  sanitizeMediaFolderPath,
  sanitizeSafeDatabaseText,
  sanitizeShopLogoDataUrl,
  sanitizeUnlockPattern,
  selectBackupsToPrune,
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
  reminders: Reminder[];
  usedPurchases: UsedPurchase[];
  settings: ShopSettings;
  ticketCountersByYear?: Record<string, number>;
}

const DEFAULT_STORAGE_DIR_NAME = 'database';
function resolveConfiguredNasBase(): string {
  const rawEnv = (process.env.NAS_DB_DIR || '').trim();
  const normalizedEnv = rawEnv.replace(/^\.[\\/]/, '').replace(/[\\/]+$/, '');
  const effectiveDir =
    !rawEnv || normalizedEnv === '00161100' ? DEFAULT_STORAGE_DIR_NAME : rawEnv;
  return path.resolve(process.cwd(), effectiveDir);
}
const DEFAULT_NAS_BASE = resolveConfiguredNasBase();
const SQLITE_DB_FILENAME = 'gestionale.db';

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
    {
      id: 'attesa_conferma_preventivo',
      label: 'Attesa conferma preventivo',
      color: '#CA8A04',
      icon: 'PauseCircle',
      visible: true,
      order: 2,
    },
    { id: 'attesa_ricambio', label: 'Attesa Ricambio', color: '#EA580C', icon: 'Package', visible: true, order: 3 },
    { id: 'in_lavorazione', label: 'In Lavorazione', color: '#2563EB', icon: 'Wrench', visible: true, order: 4 },
    {
      id: 'spedito_garanzia',
      label: 'Spedito in garanzia',
      color: '#0891B2',
      icon: 'Truck',
      visible: true,
      order: 5,
    },
    { id: 'pronto', label: 'Riparato', color: '#16A34A', icon: 'CheckCircle2', visible: true, order: 6 },
    { id: 'consegnato', label: 'Consegnato', color: '#475569', icon: 'CheckCheck', visible: true, order: 7 },
    { id: 'ko_riparazione', label: 'Non riparato', color: '#DC2626', icon: 'XCircle', visible: true, order: 8 },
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

  const reminders: Reminder[] = [
    {
      id: 'rem_1',
      date: todayStr,
      customerName: 'Marco Bianchi',
      phone: '333 4829104',
      activity: 'Richiamare per conferma preventivo sostituzione batteria e cover',
      status: 'attivo',
      createdAt: hoursAgo(3),
      updatedAt: hoursAgo(3),
    },
    {
      id: 'rem_2',
      date: tomorrowStr,
      customerName: 'Laura Ferretti',
      phone: '347 9102834',
      activity: 'Verificare arrivo display compatibile dal fornitore e avvisare la cliente',
      status: 'attivo',
      createdAt: hoursAgo(1),
      updatedAt: hoursAgo(1),
    },
  ];

  return {
    version: 1,
    operators: [],
    repairs,
    customers,
    spares,
    appointments,
    reminders,
    usedPurchases: [],
    settings: {
      shopName: 'RiparaSoft',
      shopLogo: '',
      shopAddress: 'Via Roma 48, 20121 Milano',
      shopPhone: '02 8940 1122',
      shopEmail: 'assistenza@riparasoft.it',
      shopOpeningHours: DEFAULT_SHOP_OPENING_HOURS,
      shopVatNumber: 'IT09876543210',
      defaultVatRate: 22,
      nasFolderLabel: 'default',
      autoBackup: { ...DEFAULT_AUTO_BACKUP_SETTINGS },
      printSettings: normalizePrintSettings(DEFAULT_PRINT_SETTINGS),
      usedValuationLinks: DEFAULT_USED_VALUATION_LINKS.map((link) => ({ ...link })),
      theme: DEFAULT_APP_THEME,
      deviceTypes: [...DEFAULT_DEVICE_TYPES],
      hiddenDeviceTypes: [],
      deviceBrands: [...DEFAULT_DEVICE_BRANDS],
      hiddenDeviceBrands: [],
      deviceModels: [],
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

export class LocalNasDatabase {
  private activeDir: string;
  private dbFilePath: string;
  private sqlite: SqliteStore;
  private media: LocalMediaStore;
  private data: StoredDatabase;
  private autoBackupInFlight: Promise<AutoBackupRecord | null> | null = null;

  constructor(overrideBaseDir?: string) {
    this.activeDir = overrideBaseDir
      ? (() => {
          const resolved = path.resolve(overrideBaseDir);
          fs.mkdirSync(resolved, { recursive: true });
          return resolved;
        })()
      : resolveConfinedNasDir();
    this.dbFilePath = path.join(this.activeDir, SQLITE_DB_FILENAME);
    this.sqlite = new SqliteStore(this.dbFilePath);
    this.media = new LocalMediaStore(this.activeDir, this.sqlite.getOrCreateMediaHmacKey());
    this.data = this.loadOrInitialize();
  }

  private externalizeAllMediaInSnapshot(snapshot: StoredDatabase): StoredDatabase {
    return {
      ...snapshot,
      operators: snapshot.operators.map((op) => this.media.externalizeOperator(op)),
      repairs: snapshot.repairs.map((r) => this.media.externalizeRepair(r)),
      usedPurchases: Array.isArray(snapshot.usedPurchases)
        ? snapshot.usedPurchases.map((u) => this.media.externalizeUsedPurchase(u))
        : [],
      settings: this.media.externalizeSettings(snapshot.settings),
    };
  }

  public externalizeMediaDataUrl(dataUrl: string): string {
    return this.media.externalizeDataUrl(dataUrl);
  }

  private loadOrInitialize(): StoredDatabase {
    // 1. Load existing structured SQLite database
    if (this.sqlite.isInitialized()) {
      const loaded = this.sqlite.loadAll();
      const normalized = this.normalizeStoredDatabase(loaded);
      // Apply configured persistent media folder before externalizing/reading media
      try {
        const { fullPath: configuredMediaPath } = this.resolveMediaDir(
          normalized.settings.autoBackup?.mediaFolder
        );
        if (configuredMediaPath !== this.media.getMediaDir()) {
          this.media.setMediaDir(configuredMediaPath, { migrateExisting: false });
        }
      } catch (err) {
        console.error(
          '[MediaStore] Impossibile accedere alla cartella media configurata, uso la cartella predefinita:',
          err
        );
      }
      const externalized = this.externalizeAllMediaInSnapshot(normalized);
      let settingsMigrated = false;
      if (this.sqlite.getMeta('migration_repair_acceptance_80mm_v1') !== '1') {
        const currentPrint = normalizePrintSettings(externalized.settings.printSettings);
        externalized.settings = {
          ...externalized.settings,
          printSettings: {
            ...currentPrint,
            repairAcceptance: {
              ...currentPrint.repairAcceptance,
              paperFormat: 'thermal80mm',
              orientation: 'portrait',
              marginMm: 1.5,
              autoCut: true,
            },
          },
        };
        this.sqlite.setMeta('migration_repair_acceptance_80mm_v1', '1');
        settingsMigrated = true;
      }
      const prevSettingsJson = JSON.stringify({
        shopName: loaded.settings?.shopName,
        shopEmail: loaded.settings?.shopEmail,
        statuses: loaded.settings?.statuses,
        autoBackup: loaded.settings?.autoBackup,
      });
      const nextSettingsJson = JSON.stringify({
        shopName: externalized.settings.shopName,
        shopEmail: externalized.settings.shopEmail,
        statuses: externalized.settings.statuses,
        autoBackup: externalized.settings.autoBackup,
      });
      if (settingsMigrated || prevSettingsJson !== nextSettingsJson) {
        this.sqlite.saveSettings(externalized.settings);
      }
      return externalized;
    }

    // 2. Fresh install: initialize SQLite with seed data
    const seeded = this.externalizeAllMediaInSnapshot(createSeedDatabase());
    this.sqlite.replaceAll({
      ...seeded,
      ticketCountersByYear: seeded.ticketCountersByYear ?? {},
    });
    this.sqlite.setMeta('migration_repair_acceptance_80mm_v1', '1');
    return seeded;
  }

  private normalizeStoredDatabase(
    parsed: Partial<StoredDatabase>,
    preservedOperators?: StoredOperator[]
  ): StoredDatabase {
    const normalizedTypes = normalizeDeviceTypes(parsed.settings?.deviceTypes);
    const normalizedBrands = normalizeDeviceBrands(parsed.settings?.deviceBrands);
    const normalizedModels = normalizeDeviceModels(parsed.settings?.deviceModels);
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
    let existingStatuses: StatusConfig[] =
      Array.isArray(parsed.settings?.statuses) && parsed.settings.statuses.length > 0
        ? parsed.settings.statuses.map((s) => {
            const labelLower = (s.label || '').trim().toLowerCase().replace(/\s+/g, ' ');
            if (s.id === 'ko_riparazione' && labelLower === 'ko riparazione') {
              return { ...s, label: 'Non riparato' };
            }
            if (s.id === 'pronto' && labelLower === 'pronto') {
              return { ...s, label: 'Riparato' };
            }
            return { ...s };
          })
        : getDefaultStatuses();

    const sortedStatuses = existingStatuses.slice().sort((a, b) => a.order - b.order);
    let statusesMutated = false;

    const hasAttesaConfermaPreventivo = sortedStatuses.some(
      (s) =>
        s.id === 'attesa_conferma_preventivo' ||
        (s.label || '').trim().toLowerCase().replace(/\s+/g, ' ') === 'attesa conferma preventivo'
    );
    if (!hasAttesaConfermaPreventivo) {
      const diagnosiIdx = sortedStatuses.findIndex((s) => s.id === 'diagnosi');
      const insertIdx = diagnosiIdx >= 0 ? diagnosiIdx + 1 : sortedStatuses.length;
      sortedStatuses.splice(insertIdx, 0, {
        id: 'attesa_conferma_preventivo',
        label: 'Attesa conferma preventivo',
        color: '#CA8A04',
        icon: 'PauseCircle',
        visible: true,
        order: insertIdx,
      });
      statusesMutated = true;
    }

    const hasSpeditoGaranzia = sortedStatuses.some(
      (s) =>
        s.id === 'spedito_garanzia' ||
        (s.label || '').trim().toLowerCase().replace(/\s+/g, ' ') === 'spedito in garanzia'
    );
    if (!hasSpeditoGaranzia) {
      const inLavorazioneIdx = sortedStatuses.findIndex((s) => s.id === 'in_lavorazione');
      const insertIdx = inLavorazioneIdx >= 0 ? inLavorazioneIdx + 1 : sortedStatuses.length;
      sortedStatuses.splice(insertIdx, 0, {
        id: 'spedito_garanzia',
        label: 'Spedito in garanzia',
        color: '#0891B2',
        icon: 'Truck',
        visible: true,
        order: insertIdx,
      });
      statusesMutated = true;
    }

    const hasKoStatus = sortedStatuses.some(
      (s) =>
        s.id === 'ko_riparazione' ||
        (s.label || '').trim().toLowerCase().replace(/\s+/g, ' ') === 'ko riparazione' ||
        (s.label || '').trim().toLowerCase().replace(/\s+/g, ' ') === 'non riparato'
    );
    if (!hasKoStatus) {
      sortedStatuses.push({
        id: 'ko_riparazione',
        label: 'Non riparato',
        color: '#DC2626',
        icon: 'XCircle',
        visible: true,
        order: sortedStatuses.length,
      });
      statusesMutated = true;
    }

    if (statusesMutated) {
      existingStatuses = sortedStatuses.map((s, idx) => ({ ...s, order: idx }));
    }

    const rawShopName = (parsed.settings?.shopName || '').trim();
    const migratedShopName =
      !rawShopName ||
      rawShopName.toLowerCase() === 'riparadesk' ||
      rawShopName.toLowerCase() === 'riparadesk lab'
        ? 'RiparaSoft'
        : parsed.settings!.shopName;
    const rawShopEmail = (parsed.settings?.shopEmail || '').trim();
    const migratedShopEmail =
      rawShopEmail.toLowerCase() === 'assistenza@riparadesk.it'
        ? 'assistenza@riparasoft.it'
        : parsed.settings?.shopEmail ?? 'assistenza@riparasoft.it';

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
      operators: preservedOperators ?? (Array.isArray(parsed.operators) ? parsed.operators : []),
      repairs: Array.isArray(parsed.repairs) ? parsed.repairs : seedDefaults.repairs,
      customers: Array.isArray(parsed.customers) ? parsed.customers : seedDefaults.customers,
      spares: normalizedSpares,
      appointments: Array.isArray(parsed.appointments)
        ? parsed.appointments
        : seedDefaults.appointments,
      reminders: Array.isArray(parsed.reminders)
        ? partitionExpiredCompletedReminders(parsed.reminders).active
        : [],
      usedPurchases: Array.isArray(parsed.usedPurchases)
        ? backfillUsedPurchaseProgressiveNumbers(parsed.usedPurchases)
        : [],
      settings: {
        ...seedDefaults.settings,
        ...parsed.settings,
        shopName: migratedShopName,
        shopEmail: migratedShopEmail,
        statuses: existingStatuses,
        columns: existingColumns,
        quoteColumns: normalizeQuoteColumns(parsed.settings?.quoteColumns),
        customerFields: normalizeCustomerFields(parsed.settings?.customerFields),
        shopLogo: sanitizeShopLogoDataUrl(parsed.settings?.shopLogo),
        shopStamp: sanitizeShopLogoDataUrl(parsed.settings?.shopStamp),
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
        deviceModels: normalizedModels,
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
        printSettings: normalizePrintSettings(parsed.settings?.printSettings),
        usedValuationLinks: normalizeUsedValuationLinks(parsed.settings?.usedValuationLinks),
      },
      ticketCountersByYear:
        parsed.ticketCountersByYear && typeof parsed.ticketCountersByYear === 'object'
          ? { ...parsed.ticketCountersByYear }
          : {},
    };
  }

  public getActiveDir(): string {
    return this.activeDir;
  }

  public resolveMediaFilePath(filename: string): string | null {
    return this.media.resolveMediaFilePath(filename);
  }

  public getMediaStats() {
    return this.media.getStats();
  }

  public close(): void {
    this.sqlite.close();
  }

  public getNasInfo() {
    return {
      activePath: this.activeDir,
      dbFilePath: this.dbFilePath,
      folderLabel: this.data.settings.nasFolderLabel || 'default',
      fileSizeBytes: this.sqlite.getDatabaseSizeBytes(),
    };
  }

  private resolveBackupDir(folder?: string): { folder: string; fullPath: string } {
    const cleanFolder = sanitizeBackupFolderPath(
      folder ?? this.data.settings.autoBackup?.destinationFolder
    );
    if (isAbsoluteBackupPath(cleanFolder)) {
      if (cleanFolder.includes('\0') || cleanFolder.split(/[\\/]/).includes('..')) {
        throw new Error('Cartella di salvataggio non consentita');
      }
      return { folder: cleanFolder, fullPath: path.resolve(cleanFolder) };
    }
    const fullPath = path.resolve(this.activeDir, cleanFolder);
    const boundary = this.activeDir.endsWith(path.sep) ? this.activeDir : this.activeDir + path.sep;
    if (!fullPath.startsWith(boundary)) {
      throw new Error('Cartella di salvataggio non consentita');
    }
    return { folder: cleanFolder, fullPath };
  }

  private resolveMediaDir(folder?: string): { folder: string; fullPath: string } {
    const cleanFolder = sanitizeMediaFolderPath(
      folder ?? this.data?.settings?.autoBackup?.mediaFolder
    );
    if (isAbsoluteBackupPath(cleanFolder)) {
      if (cleanFolder.includes('\0') || cleanFolder.split(/[\\/]/).includes('..')) {
        throw new Error('Cartella di salvataggio media non consentita');
      }
      return { folder: cleanFolder, fullPath: path.resolve(cleanFolder) };
    }
    const fullPath = path.resolve(this.activeDir, cleanFolder);
    const boundary = this.activeDir.endsWith(path.sep) ? this.activeDir : this.activeDir + path.sep;
    if (!fullPath.startsWith(boundary)) {
      throw new Error('Cartella di salvataggio media non consentita');
    }
    return { folder: cleanFolder, fullPath };
  }

  private getAttachmentsSummary() {
    let totalPhotos = 0;
    let totalAttachmentsFiles = 0;
    let totalSignatures = 0;
    for (const r of this.data.repairs) {
      totalPhotos += Array.isArray(r.aestheticPhotos) ? r.aestheticPhotos.length : 0;
      totalAttachmentsFiles += Array.isArray(r.attachments) ? r.attachments.length : 0;
      if (r.customerSignature) totalSignatures += 1;
    }
    const hasShopLogo = Boolean(this.data.settings.shopLogo);
    return {
      totalPhotos,
      totalSignatures,
      hasShopLogo,
      totalAttachments: totalPhotos + totalAttachmentsFiles + totalSignatures + (hasShopLogo ? 1 : 0),
    };
  }

  private listAvailableBackupFolders(): string[] {
    const found = new Set<string>([DEFAULT_AUTO_BACKUP_SETTINGS.destinationFolder]);
    const configured = sanitizeBackupFolderPath(this.data.settings.autoBackup?.destinationFolder);
    found.add(configured);

    try {
      fs.mkdirSync(this.activeDir, { recursive: true });
      const topEntries = fs.readdirSync(this.activeDir, { withFileTypes: true });
      for (const entry of topEntries) {
        if (!entry.isDirectory() || entry.name.startsWith('.') || entry.name === 'media') continue;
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

  private listAllBackupsInFolder(folder?: string): AutoBackupRecord[] {
    const { folder: cleanFolder, fullPath } = this.resolveBackupDir(folder);
    if (!fs.existsSync(fullPath)) return [];
    try {
      const entries = fs.readdirSync(fullPath, { withFileTypes: true });
      const records: AutoBackupRecord[] = [];
      for (const entry of entries) {
        if (!entry.isFile() || !isValidSqliteBackupFilename(entry.name)) continue;
        const filePath = path.join(fullPath, entry.name);
        let stat: fs.Stats;
        try {
          stat = fs.statSync(filePath);
        } catch {
          // Skip files that were deleted or transiently locked during listing
          continue;
        }
        const trigger: AutoBackupTrigger = entry.name.includes('-startup-')
          ? 'startup'
          : entry.name.includes('-scheduled-')
            ? 'scheduled'
            : 'manual';
        records.push({
          filename: entry.name,
          folder: cleanFolder,
          path: filePath,
          scope: 'database',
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
      return records.sort((a, b) => {
        const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
        if (timeDiff !== 0) return timeDiff;
        return b.filename.localeCompare(a.filename);
      });
    } catch {
      return [];
    }
  }

  public async pruneOldBackupsInFolder(
    folder?: string,
    maxKeep: number = MAX_RETAINED_BACKUPS
  ): Promise<string[]> {
    const allBackups = this.listAllBackupsInFolder(folder);
    const toPrune = selectBackupsToPrune(allBackups, maxKeep);
    const deleted: string[] = [];
    for (const item of toPrune) {
      try {
        await fs.promises.unlink(item.path);
        deleted.push(item.filename);
      } catch {
        // ignore deletion error if already removed
      }
    }
    return deleted;
  }

  public getBackupInfo(): BackupInfo {
    const config = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const { folder, fullPath } = this.resolveBackupDir(config.destinationFolder);
    const attachments = this.getAttachmentsSummary();
    const mediaStats = this.media.getStats();
    return {
      destinationFolder: folder,
      resolvedFolderPath: fullPath,
      availableFolders: this.listAvailableBackupFolders(),
      backups: this.listAllBackupsInFolder(folder).slice(0, MAX_RETAINED_BACKUPS),
      maxRetainedBackups: MAX_RETAINED_BACKUPS,
      attachmentsCount: attachments.totalAttachments,
      databaseSizeBytes: this.sqlite.getDatabaseSizeBytes(),
      storageEngine: 'sqlite',
      dbFileName: SQLITE_DB_FILENAME,
      dbFilePath: this.dbFilePath,
      mediaFilesCount: mediaStats.fileCount,
      mediaSizeBytes: mediaStats.totalBytes,
      mediaFolder: sanitizeMediaFolderPath(config.mediaFolder),
      mediaFolderPath: mediaStats.mediaFolderPath,
    };
  }

  public resolveDownloadableBackupPath(filename: string, folder?: string): string | null {
    const safeName = path.basename(filename);
    if (safeName !== filename || !isValidSqliteBackupFilename(safeName)) {
      return null;
    }

    const configuredFolder = sanitizeBackupFolderPath(
      this.data.settings.autoBackup?.destinationFolder
    );
    let requestedFolder: string | undefined;
    if (typeof folder === 'string' && folder.trim()) {
      const cleanRequested = sanitizeBackupFolderPath(folder);
      if (isAbsoluteBackupPath(cleanRequested)) {
        const isConfiguredAbsolute =
          isAbsoluteBackupPath(configuredFolder) &&
          (process.platform === 'win32'
            ? path.resolve(cleanRequested).toLowerCase() ===
              path.resolve(configuredFolder).toLowerCase()
            : path.resolve(cleanRequested) === path.resolve(configuredFolder));
        if (!isConfiguredAbsolute) {
          return null;
        }
        requestedFolder = configuredFolder;
      } else {
        requestedFolder = cleanRequested;
      }
    }

    let fullPath: string;
    try {
      fullPath = this.resolveBackupDir(requestedFolder).fullPath;
    } catch {
      return null;
    }
    const target = path.resolve(fullPath, safeName);
    const boundary = fullPath.endsWith(path.sep) ? fullPath : fullPath + path.sep;
    if (!target.startsWith(boundary)) {
      return null;
    }
    return fs.existsSync(target) ? target : null;
  }

  public async createBackupSnapshot(options?: {
    destinationFolder?: string;
    trigger?: AutoBackupTrigger;
  }): Promise<AutoBackupRecord> {
    const currentConfig = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const scope = 'database' as const;
    const trigger: AutoBackupTrigger = options?.trigger ?? 'manual';
    const { folder, fullPath: backupsDir } = this.resolveBackupDir(
      options?.destinationFolder ?? currentConfig.destinationFolder
    );

    await fs.promises.mkdir(backupsDir, { recursive: true });
    const nowIso = new Date().toISOString();
    const stamp = nowIso.replace(/[:.]/g, '-');
    const uniqueSuffix = crypto.randomBytes(2).toString('hex');
    const filename = `backup-sqlite-${trigger}-${stamp}-${uniqueSuffix}.db`;
    const backupPath = path.join(backupsDir, filename);

    const attachmentsSummary = this.getAttachmentsSummary();
    const mediaBlobs = this.media.readReferencedMediaBlobs(this.data);
    const sizeBytes = exportSqliteBackupFile(
      backupPath,
      {
        ...this.data,
        ticketCountersByYear: this.data.ticketCountersByYear ?? {},
      },
      mediaBlobs,
      {
        createdAt: nowIso,
        trigger,
        attachmentsCount: attachmentsSummary.totalAttachments,
      }
    );

    await this.pruneOldBackupsInFolder(folder, MAX_RETAINED_BACKUPS);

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
        scope,
        destinationFolder: folder,
        lastBackupAt: nowIso,
        lastBackupFilename: filename,
        lastBackupScope: scope,
        lastBackupTrigger: trigger,
        lastBackupSizeBytes: sizeBytes,
        lastBackupAttachmentsCount: attachmentsSummary.totalAttachments,
      },
    };
    this.sqlite.saveSettings(this.data.settings);
    return record;
  }

  private async withTempSqliteBuffer<T>(
    buffer: Buffer,
    fn: (tmpFilePath: string) => Promise<T> | T
  ): Promise<T> {
    if (!Buffer.isBuffer(buffer) || buffer.length < 16 || !hasSqliteMagicHeader(buffer)) {
      throw new Error(
        'Il file selezionato non è un database SQLite valido (.db / .sqlite).'
      );
    }
    const tmpFilePath = path.join(
      os.tmpdir(),
      `riparadesk-sqlite-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.db`
    );
    try {
      await fs.promises.writeFile(tmpFilePath, buffer);
      return await fn(tmpFilePath);
    } finally {
      for (const candidate of [
        tmpFilePath,
        `${tmpFilePath}-wal`,
        `${tmpFilePath}-shm`,
        `${tmpFilePath}-journal`,
      ]) {
        try {
          if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
        } catch {
          // ignore temp cleanup failure
        }
      }
    }
  }

  public async inspectSqliteBackupBuffer(
    buffer: Buffer,
    filename: string
  ): Promise<BackupInspectResult> {
    return this.withTempSqliteBuffer(buffer, (tmpFilePath) => {
      const parsed = readSqliteBackupFile(tmpFilePath, { includeMediaBlobs: false });
      return {
        valid: true,
        filename: path.basename(filename || 'backup.db'),
        format: parsed.format,
        createdAt: parsed.createdAt,
        counts: parsed.counts,
      };
    });
  }

  public async restoreDatabaseFromSqliteBuffer(buffer: Buffer): Promise<BackupRestoreResult> {
    return this.withTempSqliteBuffer(buffer, (tmpFilePath) =>
      this.restoreDatabaseFromSqliteFile(tmpFilePath)
    );
  }

  public async restoreDatabaseFromSqliteFile(sqliteFilePath: string): Promise<BackupRestoreResult> {
    const parsed = readSqliteBackupFile(sqliteFilePath, { includeMediaBlobs: true });

    // Create an automatic pre-restore safety SQLite backup before replacing current data
    let safetyBackupFilename: string | undefined;
    try {
      const safetyBackup = await this.createBackupSnapshot({ trigger: 'manual' });
      safetyBackupFilename = safetyBackup.filename;
    } catch {
      // Proceed even if current backup folder is temporarily inaccessible
    }

    const currentAutoBackup = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const currentNasLabel = this.data.settings.nasFolderLabel;
    const preservedOperators = structuredClone(this.data.operators);

    // Import embedded binary media blobs into the active media/ directory and remap URLs
    const urlMap = this.media.importMediaBlobs(parsed.mediaBlobs);

    const normalized = this.normalizeStoredDatabase(
      {
        version: 2,
        repairs: structuredClone(parsed.database.repairs),
        customers: structuredClone(parsed.database.customers),
        spares: structuredClone(parsed.database.spares),
        appointments: structuredClone(parsed.database.appointments),
        reminders: Array.isArray(parsed.database.reminders)
          ? structuredClone(parsed.database.reminders)
          : [],
        usedPurchases: Array.isArray(parsed.database.usedPurchases)
          ? structuredClone(parsed.database.usedPurchases)
          : [],
        settings: {
          ...structuredClone(parsed.database.settings),
          nasFolderLabel: currentNasLabel,
          autoBackup: currentAutoBackup,
        } as ShopSettings,
        ticketCountersByYear: parsed.database.ticketCountersByYear
          ? { ...parsed.database.ticketCountersByYear }
          : {},
      },
      preservedOperators
    );

    const remapped = this.media.remapMediaUrlsInSnapshot(normalized, urlMap);
    const nextDb = this.externalizeAllMediaInSnapshot(remapped);

    this.data = nextDb;
    this.sqlite.replaceAll({
      ...nextDb,
      ticketCountersByYear: nextDb.ticketCountersByYear ?? {},
    });

    return {
      ok: true,
      restoredAt: new Date().toISOString(),
      safetyBackupFilename,
      counts: {
        repairs: this.data.repairs.length,
        customers: this.data.customers.length,
        spares: this.data.spares.length,
        appointments: this.data.appointments.length,
        reminders: this.data.reminders.length,
        usedPurchases: this.data.usedPurchases.length,
        mediaFiles: this.media.getStats().fileCount,
      },
      backupInfo: this.getBackupInfo(),
    };
  }

  public async runScheduledBackupIfDue(
    trigger: 'startup' | 'scheduled' = 'startup'
  ): Promise<AutoBackupRecord | null> {
    const config = normalizeAutoBackupSettings(this.data.settings.autoBackup);
    const now = new Date();
    const dueByDay = isAutoBackupDue(config, now.getTime());

    let missingTodayBackupFile = false;
    if (!dueByDay && trigger === 'startup') {
      const todayItalianDay = getItalianDateInputValue(now);
      const existingBackups = this.listAllBackupsInFolder(config.destinationFolder);
      const hasBackupForToday = existingBackups.some((b) => {
        const ms = Date.parse(b.createdAt);
        return Number.isFinite(ms) && getItalianDateInputValue(new Date(ms)) === todayItalianDay;
      });
      if (!hasBackupForToday) {
        missingTodayBackupFile = true;
      }
    }

    if (!dueByDay && !missingTodayBackupFile) return null;

    if (!this.autoBackupInFlight) {
      this.autoBackupInFlight = this.createBackupSnapshot({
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
    const currentMediaBlobs = this.media.readReferencedMediaBlobs(this.data);
    const snapshotCopy = structuredClone(this.data);
    snapshotCopy.settings.nasFolderLabel = cleanLabel;

    this.sqlite.close();
    this.activeDir = nextDir;
    this.dbFilePath = path.join(nextDir, SQLITE_DB_FILENAME);
    this.sqlite = new SqliteStore(this.dbFilePath);
    const { fullPath: nextMediaDir } = this.resolveMediaDir(
      snapshotCopy.settings.autoBackup?.mediaFolder
    );
    this.media = new LocalMediaStore(
      this.activeDir,
      this.sqlite.getOrCreateMediaHmacKey(),
      nextMediaDir
    );

    const urlMap = this.media.importMediaBlobs(currentMediaBlobs);
    const remapped = this.media.remapMediaUrlsInSnapshot(snapshotCopy, urlMap);
    const externalized = this.externalizeAllMediaInSnapshot(remapped);
    this.data = externalized;
    this.sqlite.replaceAll({
      ...externalized,
      ticketCountersByYear: externalized.ticketCountersByYear ?? {},
    });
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
    const op: StoredOperator = this.media.externalizeOperator({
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
    });
    this.data.operators.push(op);
    this.sqlite.upsertOperator(op);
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
    const updated: StoredOperator = this.media.externalizeOperator({
      ...current,
      displayName: patch.displayName?.trim() || current.displayName,
      role: patch.role ?? current.role,
      active: patch.active ?? current.active,
      passwordHash: patch.password ? hashPassword(patch.password) : current.passwordHash,
      signatureDataUrl: nextSignatureDataUrl,
      signatureSignedAt: nextSignatureSignedAt,
    });
    this.data.operators[idx] = updated;
    this.sqlite.upsertOperator(updated);
    if (patch.signatureDataUrl !== undefined) {
      this.media.pruneOrphanFiles(this.data);
    }
    const { passwordHash: _ph, ...safe } = updated;
    return safe;
  }

  public async deleteOperator(id: string): Promise<boolean> {
    const prev = this.data.operators.length;
    this.data.operators = this.data.operators.filter((o) => o.id !== id);
    if (this.data.operators.length === prev) return false;
    this.sqlite.deleteOperator(id);
    this.media.pruneOrphanFiles(this.data);
    return true;
  }

  public resetAllOperators(): number {
    const removed = this.sqlite.clearAllOperators();
    this.data.operators = [];
    return removed;
  }

  // Repairs
  private recalculateTicketCountersFromRepairs(): Record<string, number> {
    const nextCounters: Record<string, number> = {};
    for (const r of this.data.repairs) {
      const match = /^(\d+)-(\d{4})$/.exec((r.ticketNumber || '').trim());
      if (!match) continue;
      const seq = Number.parseInt(match[1], 10);
      const yearKey = match[2];
      if (!Number.isFinite(seq) || seq < 1) continue;
      if (seq > (nextCounters[yearKey] ?? 0)) {
        nextCounters[yearKey] = seq;
      }
    }
    return nextCounters;
  }

  public allocateNextTicketNumber(
    date: Date = new Date(),
    extraTicketNumbers?: Iterable<string>
  ): string {
    const year = getItalianCalendarYear(date);
    const yearKey = String(year);
    const nextSeq = findLowestAvailableTicketSequence(this.data.repairs, year, extraTicketNumbers);
    const syncedCounters = this.recalculateTicketCountersFromRepairs();
    this.data.ticketCountersByYear = {
      ...syncedCounters,
      [yearKey]: Math.max(syncedCounters[yearKey] ?? 0, nextSeq),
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
      deliveredAccessories: DEFAULT_DELIVERED_ACCESSORIES,
      aestheticNotes: '',
      aestheticPhotos: [],
      reportedIssue: devicePrefill?.reportedIssue?.trim() || '',
      entryDate: getItalianDateInputValue(nowDate),
      estimatedDeliveryDate: '',
      quoteDescription: '',
      quoteConfirmed: false,
      quoteRejected: false,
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
    this.sqlite.runInTransaction(() => {
      this.sqlite.upsertRepair(ticket, true);
      this.sqlite.saveTicketCounters(this.data.ticketCountersByYear ?? {});
    });
    return ticket;
  }

  public async upsertRepair(repair: RepairTicket): Promise<RepairTicket> {
    const externalized = this.media.externalizeRepair(repair);
    const idx = this.data.repairs.findIndex((r) => r.id === externalized.id);
    const prevRepair = idx >= 0 ? this.data.repairs[idx] : undefined;
    if (idx >= 0) {
      this.data.repairs[idx] = externalized;
    } else {
      this.data.repairs.unshift(externalized);
    }
    this.sqlite.runInTransaction(() => {
      this.sqlite.upsertRepair(externalized, idx < 0);
      this.sqlite.saveTicketCounters(this.data.ticketCountersByYear ?? {});
    });
    // Prune orphaned media if photos, attachments, or signature were removed from an existing ticket
    if (
      prevRepair &&
      ((prevRepair.aestheticPhotos?.length ?? 0) > (externalized.aestheticPhotos?.length ?? 0) ||
        (prevRepair.attachments?.length ?? 0) > (externalized.attachments?.length ?? 0) ||
        (prevRepair.customerSignature && prevRepair.customerSignature !== externalized.customerSignature))
    ) {
      this.media.pruneOrphanFiles(this.data);
    }
    return externalized;
  }

  public async deleteRepair(id: string): Promise<boolean> {
    const prev = this.data.repairs.length;
    this.data.repairs = this.data.repairs.filter((r) => r.id !== id);
    if (this.data.repairs.length === prev) return false;
    this.data.ticketCountersByYear = this.recalculateTicketCountersFromRepairs();
    this.sqlite.runInTransaction(() => {
      this.sqlite.deleteRepair(id);
      this.sqlite.saveTicketCounters(this.data.ticketCountersByYear ?? {});
    });
    this.media.pruneOrphanFiles(this.data);
    return true;
  }

  public async deleteRepairsByYear(
    year: number
  ): Promise<{ deletedCount: number; remainingCount: number }> {
    const removedIds: string[] = [];
    const remaining: RepairTicket[] = [];
    for (const r of this.data.repairs) {
      if (getRepairCreationYear(r) === year) {
        removedIds.push(r.id);
      } else {
        remaining.push(r);
      }
    }
    const deletedCount = removedIds.length;
    if (deletedCount > 0) {
      this.data.repairs = remaining;
      this.data.ticketCountersByYear = this.recalculateTicketCountersFromRepairs();
      this.sqlite.deleteRepairsByIds(removedIds, this.data.ticketCountersByYear ?? {});
      this.media.pruneOrphanFiles(this.data);
    }
    return { deletedCount, remainingCount: this.data.repairs.length };
  }

  public async importRepairsBulk(
    drafts: Partial<RepairTicket>[],
    operatorName: string
  ): Promise<RepairTicket[]> {
    if (!Array.isArray(drafts) || drafts.length === 0) return [];
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    const validStatusIds = new Set(this.data.settings.statuses.map((s) => s.id));
    const defaultStatusId = this.data.settings.statuses[0]?.id || 'attesa';
    const existingTicketNumbers = new Set(
      this.data.repairs.map((r) => (r.ticketNumber || '').trim().toLowerCase()).filter(Boolean)
    );
    const safeStr = (
      val: unknown,
      maxLen = 1000,
      options?: { multiline?: boolean; allowUnlockSymbols?: boolean }
    ): string =>
      typeof val === 'string'
        ? sanitizeSafeDatabaseText(val, {
            multiline: options?.multiline === true,
            strictTicketMode: true,
            allowUnlockSymbols: options?.allowUnlockSymbols === true,
          })
            .trim()
            .slice(0, maxLen)
        : '';
    const safeNum = (val: unknown): number | undefined => {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        return Math.round(val * 100) / 100;
      }
      return undefined;
    };

    const created: RepairTicket[] = [];
    const batchAssignedTicketNumbers: string[] = [];
    for (const raw of drafts) {
      if (!raw || typeof raw !== 'object') continue;
      const candidateCreatedAt = safeStr(raw.createdAt, 64);
      const parsedCreated = candidateCreatedAt ? new Date(candidateCreatedAt) : null;
      const createdDate =
        parsedCreated && !Number.isNaN(parsedCreated.getTime()) ? parsedCreated : nowDate;
      const createdIso = createdDate.toISOString();
      const entryDate =
        sanitizeIsoDateInput(safeStr(raw.entryDate, 16)) || getItalianDateInputValue(createdDate);

      let ticketNumber = safeStr(raw.ticketNumber, 40);
      if (!ticketNumber || existingTicketNumbers.has(ticketNumber.toLowerCase())) {
        ticketNumber = this.allocateNextTicketNumber(createdDate, batchAssignedTicketNumbers);
      }
      existingTicketNumbers.add(ticketNumber.toLowerCase());
      batchAssignedTicketNumbers.push(ticketNumber);

      const rawStatus = safeStr(raw.statusId, 60);
      const statusId = validStatusIds.has(rawStatus) ? rawStatus : defaultStatusId;
      const estimatedDeliveryDate = sanitizeIsoDateInput(safeStr(raw.estimatedDeliveryDate, 16));
      const quoteAmount = safeNum(raw.quoteAmount);
      const depositAmount = safeNum(raw.depositAmount);
      const repairDiscount = safeNum(raw.repairDiscount);
      const unlockPattern = sanitizeUnlockPattern(raw.unlockPattern);

      const ticket: RepairTicket = {
        id: `rep_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        ticketNumber,
        customerId: '',
        customerFirstName: safeStr(raw.customerFirstName, 120),
        customerLastName: safeStr(raw.customerLastName, 120),
        customerPhone: safeStr(raw.customerPhone, 60),
        customerPhone2: safeStr(raw.customerPhone2, 60),
        customerEmail: safeStr(raw.customerEmail, 160),
        customerNotes: safeStr(raw.customerNotes, 1000, { multiline: true }),
        deviceType: safeStr(raw.deviceType, 80),
        brand: safeStr(raw.brand, 100),
        model: safeStr(raw.model, 160),
        imeiOrSerial: safeStr(raw.imeiOrSerial, 120),
        unlockCode: safeStr(raw.unlockCode, 120, { allowUnlockSymbols: true }),
        ...(raw.unlockCodePrivacy === true ? { unlockCodePrivacy: true } : {}),
        ...(unlockPattern && unlockPattern.length >= 2 ? { unlockPattern } : {}),
        deliveredAccessories:
          safeStr(raw.deliveredAccessories, 500) || DEFAULT_DELIVERED_ACCESSORIES,
        aestheticNotes: safeStr(raw.aestheticNotes, 1000, { multiline: true }),
        aestheticPhotos: [],
        reportedIssue: safeStr(raw.reportedIssue, 2000, { multiline: true }),
        entryDate,
        estimatedDeliveryDate,
        ...(safeStr(raw.quoteDescription, 500)
          ? { quoteDescription: safeStr(raw.quoteDescription, 500) }
          : {}),
        ...(quoteAmount !== undefined ? { quoteAmount } : {}),
        quoteConfirmed: raw.quoteConfirmed === true,
        quoteRejected: raw.quoteConfirmed === true ? false : raw.quoteRejected === true,
        ...(depositAmount !== undefined ? { depositAmount } : {}),
        ...(repairDiscount !== undefined ? { repairDiscount } : {}),
        internalNotes: safeStr(raw.internalNotes, 2000, { multiline: true }),
        ...(safeStr(raw.repairNotes, 2000, { multiline: true })
          ? {
              repairSectionEnabled: true,
              repairNotes: safeStr(raw.repairNotes, 2000, { multiline: true }),
            }
          : {}),
        ...(safeStr(raw.deliveryNotes, 2000, { multiline: true })
          ? {
              deliveryNotesEnabled: true,
              deliveryNotes: safeStr(raw.deliveryNotes, 2000, { multiline: true }),
            }
          : {}),
        urgent: raw.urgent === true,
        statusId,
        statusHistory: [
          {
            id: `hist_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
            fromStatusId: null,
            toStatusId: statusId,
            changedAt: createdIso,
            operatorName: safeStr(raw.assignedOperator, 100) || operatorName || 'Operatore',
          },
        ],
        operationLog: [],
        costItems: [],
        vatRate: this.data.settings.defaultVatRate ?? 22,
        pricesIncludeVat: true,
        assignedOperator: safeStr(raw.assignedOperator, 100) || operatorName || 'Operatore',
        createdAt: createdIso,
        updatedAt: nowIso,
      };
      created.push(ticket);
    }

    // Insert newest first while preserving batch order
    this.data.repairs = [...created, ...this.data.repairs];
    this.data.ticketCountersByYear = this.recalculateTicketCountersFromRepairs();
    this.sqlite.insertRepairsBulk(created, this.data.ticketCountersByYear);
    return created;
  }

  // Customers
  public async upsertCustomer(customer: Customer): Promise<Customer> {
    const idx = this.data.customers.findIndex((c) => c.id === customer.id);
    if (idx >= 0) {
      this.data.customers[idx] = customer;
    } else {
      this.data.customers.unshift(customer);
    }
    this.sqlite.upsertCustomer(customer);
    return customer;
  }

  public async deleteCustomer(id: string): Promise<boolean> {
    const prev = this.data.customers.length;
    this.data.customers = this.data.customers.filter((c) => c.id !== id);
    if (this.data.customers.length === prev) return false;
    this.sqlite.deleteCustomer(id);
    return true;
  }

  public async clearAllCustomers(): Promise<number> {
    const deletedCount = this.data.customers.length;
    if (deletedCount === 0) return 0;
    this.data.customers = [];
    this.sqlite.clearAllCustomers();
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
    this.sqlite.upsertSpare(spare);
    return spare;
  }

  public async deleteSpare(id: string): Promise<boolean> {
    const prev = this.data.spares.length;
    this.data.spares = this.data.spares.filter((s) => s.id !== id);
    if (this.data.spares.length === prev) return false;
    this.sqlite.deleteSpare(id);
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
    this.sqlite.upsertAppointment(appointment);
    return appointment;
  }

  public async deleteAppointment(id: string): Promise<boolean> {
    const prev = this.data.appointments.length;
    this.data.appointments = this.data.appointments.filter((a) => a.id !== id);
    if (this.data.appointments.length === prev) return false;
    this.sqlite.deleteAppointment(id);
    return true;
  }

  public async pruneExpiredCompletedAppointments(nowMs = Date.now()): Promise<string[]> {
    const { active, expiredIds } = partitionExpiredCompletedAppointments(
      this.data.appointments,
      nowMs
    );
    if (expiredIds.length === 0) return [];
    this.data.appointments = active;
    this.sqlite.deleteAppointmentsByIds(expiredIds);
    return expiredIds;
  }

  public async pruneExpiredDeliveredOrders(nowMs = Date.now()): Promise<string[]> {
    const { active, expiredIds } = partitionExpiredDeliveredOrders(
      this.data.spares,
      nowMs
    );
    if (expiredIds.length === 0) return [];
    this.data.spares = active;
    this.sqlite.deleteSparesByIds(expiredIds);
    return expiredIds;
  }

  // Reminders
  public async upsertReminder(reminder: Reminder): Promise<Reminder> {
    const idx = this.data.reminders.findIndex((r) => r.id === reminder.id);
    if (idx >= 0) {
      this.data.reminders[idx] = reminder;
    } else {
      this.data.reminders.unshift(reminder);
    }
    this.sqlite.upsertReminder(reminder);
    return reminder;
  }

  public async deleteReminder(id: string): Promise<boolean> {
    const prev = this.data.reminders.length;
    this.data.reminders = this.data.reminders.filter((r) => r.id !== id);
    if (this.data.reminders.length === prev) return false;
    this.sqlite.deleteReminder(id);
    return true;
  }

  public async pruneExpiredCompletedReminders(nowMs = Date.now()): Promise<string[]> {
    const { active, expiredIds } = partitionExpiredCompletedReminders(
      this.data.reminders,
      nowMs
    );
    if (expiredIds.length === 0) return [];
    this.data.reminders = active;
    this.sqlite.deleteRemindersByIds(expiredIds);
    return expiredIds;
  }

  // Used device purchases (Acquisto usato)
  public async upsertUsedPurchase(purchase: UsedPurchase): Promise<UsedPurchase> {
    const externalized = this.media.externalizeUsedPurchase(purchase);
    const idx = this.data.usedPurchases.findIndex((u) => u.id === externalized.id);
    const prev = idx >= 0 ? this.data.usedPurchases[idx] : undefined;
    if (idx >= 0) {
      this.data.usedPurchases[idx] = externalized;
    } else {
      this.data.usedPurchases.unshift(externalized);
    }
    this.sqlite.upsertUsedPurchase(externalized);
    if (
      prev &&
      (prev.sellerSignature !== externalized.sellerSignature ||
        (prev.documentAttachments?.length ?? 0) !== (externalized.documentAttachments?.length ?? 0))
    ) {
      this.media.pruneOrphanFiles(this.data);
    }
    return externalized;
  }

  public async deleteUsedPurchase(id: string): Promise<boolean> {
    const prev = this.data.usedPurchases.length;
    const removed = this.data.usedPurchases.find((u) => u.id === id);
    this.data.usedPurchases = this.data.usedPurchases.filter((u) => u.id !== id);
    if (this.data.usedPurchases.length === prev) return false;
    this.sqlite.deleteUsedPurchase(id);
    if (removed && (removed.sellerSignature || (removed.documentAttachments?.length ?? 0) > 0)) {
      this.media.pruneOrphanFiles(this.data);
    }
    return true;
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

    const { fullPath: backupFullPath } = this.resolveBackupDir(incomingBackup.destinationFolder);
    await fs.promises.mkdir(backupFullPath, { recursive: true });

    const { folder: cleanMediaFolder, fullPath: mediaFullPath } = this.resolveMediaDir(
      incomingBackup.mediaFolder
    );
    this.media.setMediaDir(mediaFullPath, { migrateExisting: true });

    const normalizedBackup = {
      ...incomingBackup,
      mediaFolder: cleanMediaFolder,
    };

    const normalized: ShopSettings = this.media.externalizeSettings({
      ...next,
      theme: normalizeAppTheme(next.theme),
      autoBackup: normalizedBackup,
      printSettings: normalizePrintSettings(
        next.printSettings !== undefined ? next.printSettings : this.data.settings.printSettings
      ),
      usedValuationLinks: normalizeUsedValuationLinks(
        next.usedValuationLinks !== undefined
          ? next.usedValuationLinks
          : this.data.settings.usedValuationLinks
      ),
    });
    const prevLogo = this.data.settings.shopLogo;
    const prevStamp = this.data.settings.shopStamp;
    const prevTechSig = this.data.settings.technicianSignature;
    this.data.settings = normalized;
    this.sqlite.saveSettings(normalized);
    if (
      (prevLogo && prevLogo !== normalized.shopLogo) ||
      (prevStamp && prevStamp !== normalized.shopStamp) ||
      (prevTechSig && prevTechSig !== normalized.technicianSignature)
    ) {
      this.media.pruneOrphanFiles(this.data);
    }
    return normalized;
  }

  public recordLastMaintenanceAt(iso = new Date().toISOString()): string {
    this.sqlite.setMeta('last_maintenance_at', iso);
    return iso;
  }

  public getMaintenanceStatus(tempSessionsCount = 0): AppMaintenanceStatus {
    const database = this.sqlite.getStorageMetrics();
    const media = this.media.inspectMediaHealth(this.data);
    let backupCount = 0;
    let backupBytes = 0;
    try {
      const backups = this.listAllBackupsInFolder(
        this.data.settings.autoBackup?.destinationFolder
      );
      backupCount = backups.length;
      backupBytes = backups.reduce((sum, b) => sum + (Number(b.sizeBytes) || 0), 0);
    } catch {
      backupCount = 0;
      backupBytes = 0;
    }

    const repairs = this.data.repairs.length;
    const customers = this.data.customers.length;
    const spares = this.data.spares.length;
    const appointments = this.data.appointments.length;
    const reminders = this.data.reminders.length;
    const usedPurchases = this.data.usedPurchases.length;
    const operators = this.data.operators.length;
    const lastMaintenanceAt = this.sqlite.getMeta('last_maintenance_at') ?? undefined;

    return {
      database,
      media,
      backups: {
        count: backupCount,
        totalBytes: backupBytes,
      },
      records: {
        repairs,
        customers,
        spares,
        appointments,
        reminders,
        usedPurchases,
        operators,
        total: repairs + customers + spares + appointments + reminders + usedPurchases + operators,
      },
      tempSessionsCount: Math.max(0, Math.floor(tempSessionsCount)),
      lastMaintenanceAt,
      checkedAt: new Date().toISOString(),
    };
  }

  public optimizeDatabase(): {
    bytesBefore: number;
    bytesAfter: number;
    bytesSaved: number;
  } {
    const result = this.sqlite.optimizeDatabase();
    this.recordLastMaintenanceAt();
    return result;
  }

  public cleanOrphanMedia(): { removedCount: number; freedBytes: number } {
    const result = this.media.pruneOrphanFilesWithStats(this.data);
    this.recordLastMaintenanceAt();
    return result;
  }

  public runIntegrityCheck(): AppIntegrityReport {
    const dbCheck = this.sqlite.runIntegrityCheck();
    const mediaHealth = this.media.inspectMediaHealth(this.data);
    const checkedAt = this.recordLastMaintenanceAt();
    return {
      databaseOk: dbCheck.ok,
      databaseMessages: dbCheck.messages,
      missingMediaCount: mediaHealth.missingReferences,
      checkedAt,
    };
  }

  // Software Licenses & Serial Keys
  public getOrCreateInstallationId(): string {
    return this.sqlite.getOrCreateInstallationId();
  }

  public getOrCreateLicenseSigningSecret(): string {
    return this.sqlite.getOrCreateLicenseSigningSecret();
  }

  public getActiveLicenseSerial(): string {
    return this.sqlite.getActiveLicenseSerial();
  }

  public setActiveLicenseSerial(serial: string | null): void {
    this.sqlite.setActiveLicenseSerial(serial);
  }

  public listLicenses(): LicenseRecord[] {
    return this.sqlite.listLicenses();
  }

  public findLicenseById(id: string): LicenseRecord | null {
    return this.sqlite.findLicenseById(id);
  }

  public findLicenseBySerial(serialKey: string): LicenseRecord | null {
    return this.sqlite.findLicenseBySerial(serialKey);
  }

  public upsertLicense(record: LicenseRecord): LicenseRecord {
    return this.sqlite.upsertLicense(record);
  }

  public deleteLicense(id: string): boolean {
    return this.sqlite.deleteLicense(id);
  }

  public getLicenseSuperuserHash(): string {
    return this.sqlite.getLicenseSuperuserHash();
  }

  public setLicenseSuperuserHash(hash: string): void {
    this.sqlite.setLicenseSuperuserHash(hash);
  }

  public getLicenseGateSuspended(): boolean | null {
    return this.sqlite.getLicenseGateSuspended();
  }

  public setLicenseGateSuspended(suspended: boolean): void {
    this.sqlite.setLicenseGateSuspended(suspended);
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
