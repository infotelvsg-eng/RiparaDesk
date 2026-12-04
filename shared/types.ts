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
  quoteAmount?: number;
  quoteConfirmed?: boolean;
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

export interface SparePart {
  id: string;
  itemType?: SparePartItemType;
  category: string; // Tipologia ricambio o accessorio (Schermo, Batteria, Custodia / Cover, ...)
  brand: string;
  model: string;
  quality: SparePartQuality;
  purchasePrice?: number;
  laborCost?: number;
  price: number;
  quantity: number;
  status: SparePartStatus;
  supplier?: string;
  linkedTicketNumber?: string;
  customerId?: string;
  customerName?: string;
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

export type AppThemeMode = 'chiaro' | 'scuro';
export type AppThemeAccent = 'blu' | 'smeraldo' | 'indaco' | 'ambra' | 'rubino' | 'grafite';
export type AppSidebarStyle = 'scura' | 'chiara' | 'coordinata';

export interface AppThemeConfig {
  mode: AppThemeMode;
  accent: AppThemeAccent;
  sidebarStyle: AppSidebarStyle;
  fontScale: number;
}

export type AutoBackupScope = 'database' | 'full_app';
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

export interface ShopSettings {
  shopName: string;
  shopLogo?: string;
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
  theme?: AppThemeConfig;
  deviceTypes?: string[];
  hiddenDeviceTypes?: string[];
  deviceBrands?: string[];
  hiddenDeviceBrands?: string[];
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
  | { type: 'settings:updated'; settings: ShopSettings; actorId?: string }
  | { type: 'operators:updated'; operators: Operator[]; actorId?: string };
