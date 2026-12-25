export type OperatorRole = 'admin' | 'tecnico' | 'accettazione';

export interface Operator {
  id: string;
  username: string;
  displayName: string;
  role: OperatorRole;
  active: boolean;
  createdAt: string;
  signatureDataUrl?: string;
  signatureSignedAt?: string;
}

export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  phone2?: string;
  email: string;
  notes?: string;
  customFields?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export type CustomerFieldInputType = 'text' | 'tel' | 'email' | 'number' | 'date' | 'textarea';

export interface CustomerFieldConfig {
  id: string;
  label: string;
  type: CustomerFieldInputType;
  placeholder?: string;
  required: boolean;
  visible: boolean;
  order: number;
  builtIn?: boolean;
}

export type AestheticCondition = 'integro' | 'graffiato' | 'danneggiato' | 'non_funzionante' | 'non_testabile';

export interface DeviceChecklist {
  schermo: { status: AestheticCondition; note: string };
  scocca: { status: AestheticCondition; note: string };
  fotocamera: { status: AestheticCondition; note: string };
  accensione: { status: AestheticCondition; note: string };
}

export interface DevicePhoto {
  id: string;
  name: string;
  dataUrl: string;
  addedAt: string;
  capturedAt?: string;
  timestamped?: boolean;
}

export interface RepairAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes?: number;
  addedAt: string;
}

export interface RepairCostItem {
  id: string;
  description: string;
  type: 'ricambio' | 'manodopera';
  quantity: number;
  unitPrice: number;
  discount?: number;
}

export interface StatusHistoryEntry {
  id: string;
  fromStatusId: string | null;
  toStatusId: string;
  changedAt: string;
  operatorName: string;
  note?: string;
}

export type OperationLogType =
  | 'creazione'
  | 'stato'
  | 'whatsapp'
  | 'stampa'
  | 'riparazione'
  | 'ricambi'
  | 'firma'
  | 'sollecito'
  | 'cliente'
  | 'preventivo'
  | 'modifica';

export interface OperationLogEntry {
  id: string;
  type: OperationLogType;
  title: string;
  details?: string;
  timestamp: string;
  operatorName: string;
}

export interface WhatsAppTemplate {
  id: string;
  title: string;
  body: string;
}

export interface RepairTicket {
  id: string;
  ticketNumber: string;
  customerId: string;
  customerFirstName: string;
  customerLastName: string;
  customerPhone: string;
  customerPhone2?: string;
  customerEmail: string;
  customerNotes?: string;
  deviceType?: string;
  brand: string;
  model: string;
  imeiOrSerial: string;
  unlockCode: string;
  unlockCodePrivacy?: boolean;
  unlockPattern?: number[];
  deliveredAccessories?: string;
  checklist?: DeviceChecklist;
  aestheticNotes?: string;
  aestheticPhotos?: DevicePhoto[];
  reportedIssue: string;
  entryDate?: string; // YYYY-MM-DD
  estimatedDeliveryDate?: string; // YYYY-MM-DD
  estimatedDeliveryTime?: string; // HH:mm
  quickRepair?: boolean;
  quoteDescription?: string;
  quoteAmount?: number;
  quoteConfirmed?: boolean;
  quoteRejected?: boolean;
  depositAmount?: number;
  warranty90Days?: boolean;
  warrantyPurchase?: boolean;
  warrantyExternalManagement?: boolean;
  courtesyDeviceDelivered?: boolean;
  courtesyDeviceDetails?: string;
  courtesyAccessoriesDelivered?: boolean;
  courtesyAccessoriesDetails?: string;
  internalNotes: string;
  repairSectionEnabled?: boolean;
  repairNotes?: string;
  deliveryNotesEnabled?: boolean;
  deliveryNotes?: string;
  repairDiscount?: number;
  urgent?: boolean;
  stagnationSollecitoKey?: string;
  stagnationReminderAckKey?: string;
  customerSignature?: string; // PNG data URL (data:image/png;base64,...)
  customerSignatureSignedAt?: string;
  attachmentNotes?: string;
  attachments?: RepairAttachment[];
  statusId: string;
  statusHistory: StatusHistoryEntry[];
  operationLog?: OperationLogEntry[];
  costItems: RepairCostItem[];
  vatRate: number;
  pricesIncludeVat: boolean;
  assignedOperator?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatusConfig {
  id: string;
  label: string;
  color: string; // hex color e.g. '#2563EB'
  icon: string; // lucide icon key
  visible: boolean;
  order: number;
}

export type RepairColumnKey =
  | 'ticketNumber'
  | 'customer'
  | 'phone'
  | 'device'
  | 'imeiOrSerial'
  | 'reportedIssue'
  | 'status'
  | 'total'
  | 'createdAt'
  | 'estimatedDeliveryDate'
  | 'updatedAt';

export interface ColumnConfig {
  key: RepairColumnKey;
  label: string;
  visible: boolean;
  order: number;
  color: string; // accent/text color hex
}

export type QuoteColumnKey =
  | 'category'
  | 'brand'
  | 'model'
  | 'quality'
  | 'supplier'
  | 'purchasePrice'
  | 'laborCost'
  | 'price'
  | 'status';

export interface QuoteColumnConfig {
  key: QuoteColumnKey;
  label: string;
  visible: boolean;
  order: number;
}

export type SparePartStatus =
  | 'da_ordinare'
  | 'ordinato'
  | 'disponibile'
  | 'non_disponibile'
  | 'consegnato';
export type SparePartQuality = string;
export type SparePartItemType = 'ricambio' | 'accessorio';
export type QuotePurchaseVatMode = 'excl' | 'incl';

export interface SparePart {
  id: string;
  itemType?: SparePartItemType;
  category: string; // Tipologia ricambio o accessorio (Schermo, Batteria, Custodia / Cover, ...)
  brand: string;
  model: string;
  quality: SparePartQuality;
  purchasePrice?: number;
  purchasePriceVatMode?: QuotePurchaseVatMode;
  purchasePriceExclVat?: number;
  laborCost?: number;
  price: number;
  quantity: number;
  status: SparePartStatus;
  supplier?: string;
  linkedTicketNumber?: string;
  customerId?: string;
  customerName?: string;
  customerFirstName?: string;
  customerLastName?: string;
  customerPhone?: string;
  requestDate?: string; // YYYY-MM-DD
  deliveryDate?: string; // YYYY-MM-DD
  depositAmount?: number;
  orderedAt?: string;
  arrivedAt?: string;
  deliveredAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type AppointmentStatus = 'confermato' | 'in_attesa' | 'completato' | 'annullato';

export interface Appointment {
  id: string;
  customerId?: string;
  customerName: string;
  customerFirstName?: string;
  customerLastName?: string;
  phone: string;
  deviceModel: string;
  reason: string;
  date: string; // YYYY-MM-DD
  timeSlot: string; // e.g. "10:00 - 10:30"
  status: AppointmentStatus;
  completedAt?: string;
  linkedRepairId?: string;
  googleEventId?: string;
  googleSyncedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type ReminderStatus = 'attivo' | 'completato';

export interface Reminder {
  id: string;
  date: string; // YYYY-MM-DD
  customerId?: string;
  customerName: string;
  phone: string;
  activity: string;
  status: ReminderStatus;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UsedValuationLink {
  id: string;
  label: string;
  url: string;
}

export type UsedPurchasePaymentMethod = 'contanti' | 'bonifico';

export interface UsedPurchaseDocumentAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  addedAt: string;
}

export interface UsedPurchase {
  id: string;
  progressiveNumber?: string;
  sellerLastName: string;
  sellerFirstName: string;
  sellerPhone: string;
  documentType: string;
  documentNumber: string;
  documentIssueDate: string; // YYYY-MM-DD
  documentExpiryDate: string; // YYYY-MM-DD
  brand: string;
  model: string;
  imeiOrSerial: string;
  purchasePrice: number;
  paymentMethod: UsedPurchasePaymentMethod;
  purchaseDate: string; // YYYY-MM-DD
  purchaseTime: string; // HH:mm
  purchasePlace?: string;
  sellerSignature?: string;
  sellerSignedAt?: string;
  documentAttachments?: UsedPurchaseDocumentAttachment[];
  operatorName?: string;
  createdAt: string;
  updatedAt: string;
}

export type AppThemeMode = 'chiaro' | 'scuro';
export type AppThemeAccent = 'blu' | 'smeraldo' | 'indaco' | 'ambra' | 'rubino' | 'grafite';
export type AppSidebarStyle = 'scura' | 'chiara' | 'coordinata';
export type AppThemeBorderRadius = 'squadrato' | 'normale' | 'arrotondato' | 'pillola';
export type AppThemeDensity = 'compatta' | 'normale' | 'ampia';
export type AppThemeCardElevation = 'piatto' | 'morbido' | 'elevato' | 'contorno';
export type AppThemeFontFamily = 'jakarta' | 'sistema' | 'inter' | 'mono';
export type AppThemeContrast = 'standard' | 'alto';

export interface ElementColorOverride {
  bgHex?: string;
  textHex?: string;
  borderHex?: string;
  borderForceSolid?: boolean;
  label?: string;
}

export interface AppThemeConfig {
  mode: AppThemeMode;
  accent: AppThemeAccent;
  sidebarStyle: AppSidebarStyle;
  fontScale: number;
  customAccentHex: string;
  pageBgHex: string;
  surfaceBgHex: string;
  headerBgHex: string;
  textColorHex: string;
  borderColorHex: string;
  focusFieldBgHex: string;
  borderRadius: AppThemeBorderRadius;
  density: AppThemeDensity;
  cardElevation: AppThemeCardElevation;
  fontFamily: AppThemeFontFamily;
  contrast: AppThemeContrast;
  reducedMotion: boolean;
  elementOverrides?: Record<string, ElementColorOverride>;
  repairsListTextSizes?: Record<string, number>;
}

export type AutoBackupScope = 'database';
export type AutoBackupFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';
export type AutoBackupTrigger = 'manual' | 'startup' | 'scheduled';

export interface AutoBackupRecord {
  filename: string;
  folder: string;
  path: string;
  scope: AutoBackupScope;
  createdAt: string;
  sizeBytes: number;
  attachmentsCount: number;
  trigger: AutoBackupTrigger;
}

export interface AutoBackupSettings {
  enabled: boolean;
  scope: AutoBackupScope;
  frequency: AutoBackupFrequency;
  destinationFolder: string;
  mediaFolder?: string;
  lastBackupAt?: string;
  lastBackupFilename?: string;
  lastBackupScope?: AutoBackupScope;
  lastBackupTrigger?: AutoBackupTrigger;
  lastBackupSizeBytes?: number;
  lastBackupAttachmentsCount?: number;
}

export interface BackupInfo {
  destinationFolder: string;
  resolvedFolderPath: string;
  availableFolders: string[];
  backups: AutoBackupRecord[];
  attachmentsCount: number;
  databaseSizeBytes: number;
  maxRetainedBackups: number;
  storageEngine: 'sqlite';
  dbFileName: string;
  dbFilePath: string;
  mediaFilesCount: number;
  mediaSizeBytes: number;
  mediaFolder: string;
  mediaFolderPath: string;
}

export interface BackupInspectResult {
  valid: true;
  filename: string;
  format: string;
  createdAt?: string;
  counts: {
    repairs: number;
    customers: number;
    spares: number;
    appointments: number;
    reminders: number;
    usedPurchases?: number;
    mediaFiles: number;
  };
}

export interface BrowseFolderEntry {
  name: string;
  path: string;
}

export interface BrowseFoldersResult {
  currentPath: string;
  parentPath: string | null;
  roots: { label: string; path: string }[];
  folders: BrowseFolderEntry[];
  nativePickerAvailable: boolean;
}

export interface BackupRestoreResult {
  ok: boolean;
  restoredAt: string;
  safetyBackupFilename?: string;
  counts: {
    repairs: number;
    customers: number;
    spares: number;
    appointments: number;
    reminders?: number;
    usedPurchases?: number;
    mediaFiles?: number;
  };
  backupInfo: BackupInfo;
}

export type ReceiptConditionScope = 'entrambe' | 'accettazione' | 'consegna';

export interface ReceiptConditionItem {
  id: string;
  title: string;
  text: string;
  scope: ReceiptConditionScope;
  visible: boolean;
  order: number;
}

export type PrintProfileKey =
  | 'quickAcceptance'
  | 'quickDelivery'
  | 'repairAcceptance'
  | 'repairDelivery';

export type PrintPaperFormat = 'a4' | 'thermal80mm';
export type PrintOrientation = 'portrait' | 'landscape';

export interface PrintProfileConfig {
  printerName: string;
  directPrintEnabled: boolean;
  paperFormat: PrintPaperFormat;
  copies: number;
  orientation: PrintOrientation;
  marginMm: number;
  autoFitSinglePage: boolean;
  includeConditions: boolean;
  autoCut: boolean;
}

export interface PrintSettingsConfig {
  quickAcceptance: PrintProfileConfig;
  quickDelivery: PrintProfileConfig;
  repairAcceptance: PrintProfileConfig;
  repairDelivery: PrintProfileConfig;
}

export interface SystemPrinterInfo {
  name: string;
  isDefault: boolean;
  status: string;
  portOrUri?: string;
}

export interface SystemPrintersResponse {
  printers: SystemPrinterInfo[];
  defaultPrinter: string | null;
  platform: string;
  directPrintAvailable: boolean;
  note?: string;
}

export interface DirectPrintReceiptResponse {
  ok: boolean;
  printedDirectly: boolean;
  printerName: string;
  copies: number;
  paperFormat: PrintPaperFormat;
  jobId?: string;
  message: string;
  fallbackReason?: string;
}

export interface ShopSettings {
  shopName: string;
  shopLogo?: string;
  shopStamp?: string;
  shopAddress: string;
  shopPhone: string;
  shopEmail: string;
  shopOpeningHours?: string;
  shopVatNumber: string;
  defaultVatRate: number;
  nasFolderLabel: string;
  technicianSignature?: string;
  technicianSignatureSignedAt?: string;
  technicianSignatureName?: string;
  autoBackup?: AutoBackupSettings;
  printSettings?: PrintSettingsConfig;
  theme?: AppThemeConfig;
  deviceTypes?: string[];
  hiddenDeviceTypes?: string[];
  deviceBrands?: string[];
  hiddenDeviceBrands?: string[];
  deviceModels?: string[];
  quickFaults?: string[];
  hiddenQuickFaults?: string[];
  repairPartPresets?: string[];
  hiddenRepairPartPresets?: string[];
  spareCategories?: string[];
  hiddenSpareCategories?: string[];
  spareQualities?: string[];
  hiddenSpareQualities?: string[];
  whatsappTemplates?: WhatsAppTemplate[];
  receiptConditions?: ReceiptConditionItem[];
  usedValuationLinks?: UsedValuationLink[];
  statuses: StatusConfig[];
  columns: ColumnConfig[];
  quoteColumns?: QuoteColumnConfig[];
  customerFields?: CustomerFieldConfig[];
}

export interface DatabaseSnapshot {
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  reminders: Reminder[];
  usedPurchases?: UsedPurchase[];
  settings: ShopSettings;
}

export interface ConnectedStation {
  clientId: string;
  operatorName: string;
  role: OperatorRole;
  connectedAt: string;
}

export type WSServerEvent =
  | { type: 'presence:update'; stations: ConnectedStation[] }
  | { type: 'repair:upserted'; repair: RepairTicket; actorId?: string }
  | { type: 'repair:deleted'; id: string; actorId?: string }
  | { type: 'customer:upserted'; customer: Customer; actorId?: string }
  | { type: 'customer:deleted'; id: string; actorId?: string }
  | { type: 'customers:cleared'; actorId?: string }
  | { type: 'spare:upserted'; spare: SparePart; actorId?: string }
  | { type: 'spare:deleted'; id: string; actorId?: string }
  | { type: 'appointment:upserted'; appointment: Appointment; actorId?: string }
  | { type: 'appointment:deleted'; id: string; actorId?: string }
  | { type: 'reminder:upserted'; reminder: Reminder; actorId?: string }
  | { type: 'reminder:deleted'; id: string; actorId?: string }
  | { type: 'usedPurchase:upserted'; usedPurchase: UsedPurchase; actorId?: string }
  | { type: 'usedPurchase:deleted'; id: string; actorId?: string }
  | { type: 'settings:updated'; settings: ShopSettings; actorId?: string }
  | { type: 'operators:updated'; operators: Operator[]; actorId?: string }
  | { type: 'database:restored'; actorId?: string };

export interface AppIntegrityReport {
  databaseOk: boolean;
  databaseMessages: string[];
  missingMediaCount: number;
  checkedAt: string;
}

export interface AppMaintenanceStatus {
  database: {
    dbFileBytes: number;
    walFileBytes: number;
    shmFileBytes: number;
    totalBytes: number;
    pageSize: number;
    pageCount: number;
    freelistCount: number;
    reclaimableBytes: number;
  };
  media: {
    totalFiles: number;
    totalBytes: number;
    referencedFiles: number;
    orphanFiles: number;
    orphanBytes: number;
    missingReferences: number;
  };
  backups: {
    count: number;
    totalBytes: number;
  };
  records: {
    repairs: number;
    customers: number;
    spares: number;
    appointments: number;
    reminders: number;
    usedPurchases?: number;
    operators: number;
    total: number;
  };
  tempSessionsCount: number;
  lastMaintenanceAt?: string;
  checkedAt: string;
}

export interface AppMaintenanceActionResult {
  ok: boolean;
  action: 'clear-cache' | 'optimize-db' | 'clean-orphans' | 'integrity-check' | 'full-health-check';
  summary: string;
  details: {
    clearedTempSessions?: number;
    bytesBefore?: number;
    bytesAfter?: number;
    bytesSaved?: number;
    orphanFilesRemoved?: number;
    orphanBytesFreed?: number;
    expiredAppointmentsRemoved?: number;
    expiredOrdersRemoved?: number;
    expiredRemindersRemoved?: number;
    integrity?: AppIntegrityReport;
  };
  status: AppMaintenanceStatus;
}

export type LicensePlan = 'trial' | 'standard' | 'pro' | 'enterprise';

export type LicenseStatus = 'attivo' | 'sospeso' | 'revocato' | 'scaduto';

export interface LicenseInstallationBinding {
  installationId: string;
  label?: string;
  activatedAt: string;
  lastSeenAt: string;
}

export interface LicenseRecord {
  id: string;
  serialKey: string;
  customerName: string;
  customerCompany?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerVat?: string;
  plan: LicensePlan;
  status: LicenseStatus;
  maxActivations: number;
  boundInstallations: LicenseInstallationBinding[];
  issuedAt: string;
  activatedAt?: string;
  expiresAt?: string; // ISO YYYY-MM-DD or undefined for lifetime
  notes?: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveLicenseSummary {
  serialKey: string;
  customerName: string;
  customerCompany?: string;
  plan: LicensePlan;
  status: LicenseStatus;
  expiresAt?: string;
  activatedAt?: string;
  maxActivations: number;
  activeInstallations: number;
}

export interface LicenseGateStatus {
  valid: boolean;
  reason?: 'missing' | 'not_found' | 'invalid_format' | 'suspended' | 'revoked' | 'expired' | 'limit_reached' | 'remote_error';
  message?: string;
  installationId: string;
  hasActiveSerial: boolean;
  activeSerialMasked?: string;
  license?: ActiveLicenseSummary | null;
  remoteServerConfigured: boolean;
  vendorPasscodeConfigured: boolean;
  hasOperators: boolean;
  checkedAt: string;
}


