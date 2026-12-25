import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyPlus,
  Euro,
  FileCheck,
  Hash,
  History,
  Images,
  Lock,
  Paperclip,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyCourtesyDeviceReturnToRepair,
  applyExternalWarrantyFeeToRepair,
  applyFaultSuggestionToIssue,
  applyKoDiagnosticFeeToRepair,
  buildStatusChangeRepairUpdate,
  calculateCostItemSubtotal,
  calculateRepairBillingSummary,
  canTransitionRepairToStatus,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_REPAIR_PART_PRESETS,
  DELIVERED_IMEI_REQUIRED_ERROR,
  filterBrandSuggestions,
  filterPresetSuggestions,
  findDuplicateCustomerName,
  findLiveCustomerMatches,
  findRelatedCustomerRepairs,
  findRelatedDeviceRepairsByImei,
  formatAcceptanceDateTime,
  formatEuro,
  getEffectiveAestheticNotes,
  getEffectiveOperationLog,
  getItalianCalendarYear,
  getItalianDateInputValue,
  getLastIssueSegment,
  getSortedVisibleStatuses,
  getVisibleDeviceBrands,
  getVisiblePresets,
  hasQuickFaultSelected,
  hasValidImeiOrSerialForDelivery,
  IMEI_MAX_LENGTH,
  isDeliveredRepairStatus,
  isKoRepairStatus,
  isRepairDeliveryOverdue,
  isSollecitoClearingStatus,
  isValidEmailFormat,
  normalizeDeviceBrands,
  normalizeDeviceTypes,
  shouldPrintDeliveryReceiptOnHandover,
  normalizeEmailAddress,
  normalizeHiddenDeviceBrands,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeQuickFaults,
  normalizeRepairPartPresets,
  resolveAcceptanceEnterAction,
  sanitizeImeiOrSerial,
  shouldClearUrgentOnStatusChange,
  sortAndFilterCustomersDirectory,
  toggleQuickFaultInIssue,
  type DuplicateCustomerMatch,
  type ExternalWarrantyFeeOption,
} from '../../shared/logic';
import type {
  Customer,
  DevicePhoto,
  OperationLogEntry,
  OperationLogType,
  Operator,
  RepairAttachment,
  RepairCostItem,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
} from '../../shared/types';
import { StatusIcon } from '../utils/icons';
import { executeConfiguredReceiptPrint } from '../utils/directPrint';
import type { ReceiptPaperFormat } from '../utils/printReceipt';
import { AestheticProofWhatsAppModal } from './AestheticProofWhatsAppModal';
import { CourtesyDeviceReturnModal } from './CourtesyDeviceReturnModal';
import { DeliveryNotesModal } from './DeliveryNotesModal';
import { DevicePhotosModal } from './DevicePhotosModal';
import { EuroPriceInput } from './EuroPriceInput';
import { ExternalWarrantyFeeModal } from './ExternalWarrantyFeeModal';
import { QrPhotoCaptureModal } from './QrPhotoCaptureModal';
import { QrSignatureSection } from './QrSignatureSection';
import { QrUnlockPatternModal } from './QrUnlockPatternModal';
import { KoDiagnosticModal } from './KoDiagnosticModal';
import { ManageBrandsModal } from './ManageBrandsModal';
import { ManagePresetsModal } from './ManagePresetsModal';
import { OperationHistorySection } from './OperationHistorySection';
import { OrderSpareForRepairModal } from './OrderSpareForRepairModal';
import { usePresetSuggestionPrompt } from './PresetSuggestionPromptProvider';
import { PrintReceiptOverlay, type ReceiptPrintMode } from './PrintReceiptOverlay';
import { QuickStatusBadgeMenu } from './QuickStatusBadgeMenu';
import { RepairAttachmentsSection } from './RepairAttachmentsSection';
import { RepairSummaryBox } from './RepairSummaryBox';
import { UnlockPatternPad } from './UnlockPatternPad';
import { WhatsAppCommunicationModal, WhatsAppIcon } from './WhatsAppCommunicationModal';

export interface IncompleteAcceptanceInfo {
  repairId: string;
  ticketNumber: string;
  missingFieldLabels: string[];
}

interface RepairDetailViewProps {
  repair: RepairTicket | null;
  allRepairs?: RepairTicket[];
  customers: Customer[];
  isNewAcceptanceMode: boolean;
  isReserving: boolean;
  reserveError: string;
  settings: ShopSettings;
  operatorName?: string;
  operators?: Operator[];
  currentOperator?: Operator | null;
  spares?: SparePart[];
  onSaveSpare?: (spare: Partial<SparePart>) => Promise<SparePart>;
  onSaveRepair: (repair: Partial<RepairTicket>) => Promise<RepairTicket>;
  onStatusChanged?: (repair: RepairTicket, nextStatus: StatusConfig) => void;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  onSaveStateChange: (state: 'idle' | 'saving' | 'saved' | 'error', time?: string) => void;
  onRetryReserve: () => void;
  onStartNewAcceptance: () => void;
  onDeleteRepair: (repair: RepairTicket) => void;
  onDuplicateRepair: (repair: RepairTicket) => void;
  onOpenRepair?: (repairId: string) => void;
  onSearchByImei?: (imei: string) => void;
  onBack: () => void;
  backTargetLabel?: string;
  onOpenRepairList?: () => void;
  onIncompleteAcceptanceChange?: (info: IncompleteAcceptanceInfo | null) => void;
  highlightMissingTrigger?: number;
  initialTab?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 'history';
  navigationNonce?: number;
  focusImeiNonce?: number;
}

type RequiredField =
  | 'customerLastName'
  | 'customerFirstName'
  | 'customerPhone'
  | 'deviceType'
  | 'brand'
  | 'model';

interface DuplicatePromptState {
  match: DuplicateCustomerMatch;
  lastName: string;
  pendingExplicitSave: boolean;
}

const REQUIRED_FIELD_LABELS: Record<RequiredField, string> = {
  customerLastName: 'Cognome',
  customerFirstName: 'Nome',
  customerPhone: 'Cellulare',
  deviceType: 'Tipologia dispositivo',
  brand: 'Marca',
  model: 'Modello',
};

const REQUIRED_FIELD_ELEMENT_IDS: Record<RequiredField, string> = {
  customerLastName: 'rep-lastName',
  customerFirstName: 'rep-firstName',
  customerPhone: 'rep-phone',
  deviceType: 'rep-device-type',
  brand: 'rep-brand',
  model: 'rep-model',
};

const REQUIRED_FIELD_IDS = [
  'rep-lastName',
  'rep-firstName',
  'rep-phone',
  'rep-device-type',
  'rep-brand',
  'rep-model',
] as const;

function getMissingRequiredFields(ticket: RepairTicket): RequiredField[] {
  const missing: RequiredField[] = [];
  if (!ticket.customerLastName.trim()) missing.push('customerLastName');
  if (!ticket.customerFirstName.trim()) missing.push('customerFirstName');
  if (!ticket.customerPhone.trim()) missing.push('customerPhone');
  if (!(ticket.deviceType || '').trim()) missing.push('deviceType');
  if (!ticket.brand.trim()) missing.push('brand');
  if (!ticket.model.trim()) missing.push('model');
  return missing;
}

function resolveFirstTargetSelectorForTab(
  tabId: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  ticket: RepairTicket | null
): string | null {
  switch (tabId) {
    case 1: {
      if (!ticket || !ticket.customerLastName.trim()) return '#rep-lastName';
      if (!ticket.customerFirstName.trim()) return '#rep-firstName';
      if (!ticket.customerPhone.trim()) return '#rep-phone';
      return '#rep-lastName';
    }
    case 2: {
      if (!ticket || !(ticket.deviceType || '').trim()) return '#rep-device-type';
      if (!ticket.brand.trim()) return '#rep-brand';
      if (!ticket.model.trim()) return '#rep-model';
      return '#rep-device-type';
    }
    case 3:
      return '#rep-reported-issue';
    case 4:
      return ticket?.repairSectionEnabled ? '#rep-spare-input' : '#rep-enable-repair-btn';
    case 5:
      return '[data-testid="show-signature-qr-btn"]';
    case 6:
      return '#rep-attachment-notes';
    default:
      return null;
  }
}

function buildNamePairKey(lastName: string, firstName: string): string {
  return `${lastName.trim().replace(/\s+/g, ' ').toLowerCase()}|${firstName
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()}`;
}

function renderHighlightedMatch(text: string, query: string) {
  const cleanQuery = query.trim();
  if (!cleanQuery || !text) return text;
  const idx = text.toLocaleLowerCase('it-IT').indexOf(cleanQuery.toLocaleLowerCase('it-IT'));
  if (idx < 0) return text;
  const before = text.slice(0, idx);
  const matched = text.slice(idx, idx + cleanQuery.length);
  const after = text.slice(idx + cleanQuery.length);
  return (
    <>
      {before}
      <mark className="rounded-sm bg-amber-200/90 dark:bg-amber-600/50 px-0.5 text-slate-950 dark:text-amber-50 font-bold">
        {matched}
      </mark>
      {after}
    </>
  );
}

export function RepairDetailView({
  repair,
  allRepairs = [],
  customers,
  isNewAcceptanceMode,
  isReserving,
  reserveError,
  settings,
  operatorName,
  operators = [],
  currentOperator = null,
  spares = [],
  onSaveSpare,
  onSaveRepair,
  onStatusChanged,
  onSaveSettings,
  onSaveStateChange,
  onRetryReserve,
  onDeleteRepair,
  onDuplicateRepair,
  onOpenRepair,
  onSearchByImei,
  onBack,
  backTargetLabel = '',
  onIncompleteAcceptanceChange,
  highlightMissingTrigger = 0,
  initialTab,
  navigationNonce,
  focusImeiNonce = 0,
}: RepairDetailViewProps) {
  const { promptAddPresetIfMissing, promptAddPresetSegmentsIfMissing } =
    usePresetSuggestionPrompt();
  const deviceTypeFocusRef = useRef('');
  const brandFocusRef = useRef('');
  const issueFocusRef = useRef('');
  const spareInputFocusRef = useRef('');
  const [draft, setDraft] = useState<RepairTicket | null>(() =>
    repair ? structuredClone(repair) : null
  );
  const [pendingKoStatus, setPendingKoStatus] = useState<StatusConfig | null>(null);
  const [koModalSaving, setKoModalSaving] = useState(false);
  const [pendingCourtesyStatus, setPendingCourtesyStatus] = useState<StatusConfig | null>(null);
  const [courtesyModalSaving, setCourtesyModalSaving] = useState(false);
  const [pendingDeliveryNotesStatus, setPendingDeliveryNotesStatus] = useState<StatusConfig | null>(
    null
  );
  const [deliveryNotesModalSaving, setDeliveryNotesModalSaving] = useState(false);
  const [showExternalWarrantyFeeModal, setShowExternalWarrantyFeeModal] = useState(false);
  const [togglingUrgent, setTogglingUrgent] = useState(false);
  const [deliveringHandover, setDeliveringHandover] = useState(false);
  const [pendingDeliveryHandoverStatus, setPendingDeliveryHandoverStatus] =
    useState<StatusConfig | null>(null);
  const manuallyDismissedOverdueRef = useRef<Set<string>>(new Set());
  const todayIso = getItalianDateInputValue(new Date());
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [printMode, setPrintMode] = useState<ReceiptPrintMode | null>(null);
  const [printPaperFormat, setPrintPaperFormat] = useState<ReceiptPaperFormat>('thermal80mm');
  const [printFallbackNotice, setPrintFallbackNotice] = useState('');
  const [directPrintToast, setDirectPrintToast] = useState('');
  const [directPrintingMode, setDirectPrintingMode] = useState<ReceiptPrintMode | null>(null);
  const [showManageDeviceTypes, setShowManageDeviceTypes] = useState(false);
  const [deviceTypeDropdownOpen, setDeviceTypeDropdownOpen] = useState(false);
  const [deviceTypeActiveIndex, setDeviceTypeActiveIndex] = useState(-1);
  const [showManageBrands, setShowManageBrands] = useState(false);
  const [brandDropdownOpen, setBrandDropdownOpen] = useState(false);
  const [brandActiveIndex, setBrandActiveIndex] = useState(-1);
  const [showManageQuickFaults, setShowManageQuickFaults] = useState(false);
  const [faultDropdownOpen, setFaultDropdownOpen] = useState(false);
  const [faultActiveIndex, setFaultActiveIndex] = useState(-1);
  const [showManageRepairParts, setShowManageRepairParts] = useState(false);
  const [spareInput, setSpareInput] = useState('');
  const [spareDropdownOpen, setSpareDropdownOpen] = useState(false);
  const [spareActiveIndex, setSpareActiveIndex] = useState(-1);
  const [showPhotosModal, setShowPhotosModal] = useState(false);
  const [photoQrTarget, setPhotoQrTarget] = useState<'aestheticPhotos' | 'attachments' | null>(null);
  const [showPatternQrModal, setShowPatternQrModal] = useState(false);
  const [patternJustReceivedFromQr, setPatternJustReceivedFromQr] = useState(false);
  const showPatternQrModalRef = useRef(false);
  showPatternQrModalRef.current = showPatternQrModal;
  const [validationError, setValidationError] = useState('');
  const [imeiDeliveryError, setImeiDeliveryError] = useState(false);
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Partial<Record<RequiredField, boolean>>>({});
  const [emailTouched, setEmailTouched] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [showDirectoryList, setShowDirectoryList] = useState(false);
  const [activeNameSuggestField, setActiveNameSuggestField] = useState<
    'customerLastName' | 'customerFirstName' | null
  >(null);
  const [nameSuggestActiveIndex, setNameSuggestActiveIndex] = useState(-1);
  const [duplicatePrompt, setDuplicatePrompt] = useState<DuplicatePromptState | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showAestheticProofModal, setShowAestheticProofModal] = useState(false);
  const [showOrderSpareModal, setShowOrderSpareModal] = useState(false);
  const directoryListRef = useRef<HTMLDivElement | null>(null);

  type BoxNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
  type RepairSheetTab = BoxNumber | 'history';

  const [activeTab, setActiveTab] = useState<RepairSheetTab>(() => initialTab ?? 1);
  const lastAppliedNavNonceRef = useRef<number>(navigationNonce ?? 0);
  const lastFocusImeiNonceRef = useRef<number>(0);
  const autoFocusedNewAcceptanceIdRef = useRef<string>('');
  const pendingNextTabFocusRef = useRef<BoxNumber | null>(null);

  const box5SectionRef = useRef<HTMLElement | null>(null);

  const draftRef = useRef<RepairTicket | null>(draft);
  const customersRef = useRef<Customer[]>(customers);
  const lastRepairIdRef = useRef<string>(repair?.id || '');
  const isDirtyRef = useRef(false);
  const isSavingRef = useRef(false);
  const editVersionRef = useRef(0);
  const pendingSaveRef = useRef(false);
  const pendingExplicitRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismissedDuplicateKeyRef = useRef<string>('');
  const isMountedRef = useRef(true);

  const onSaveRepairRef = useRef(onSaveRepair);
  const onIncompleteChangeRef = useRef(onIncompleteAcceptanceChange);

  useEffect(() => {
    customersRef.current = customers;
  }, [customers]);

  useEffect(() => {
    onSaveRepairRef.current = onSaveRepair;
  }, [onSaveRepair]);

  useEffect(() => {
    onIncompleteChangeRef.current = onIncompleteAcceptanceChange;
  }, [onIncompleteAcceptanceChange]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      const hadPendingDebounce = Boolean(debounceRef.current);
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      onIncompleteChangeRef.current?.(null);

      // If exiting immediately after completing all required fields within the debounce window, flush save
      const current = draftRef.current;
      if (hadPendingDebounce && isDirtyRef.current && current) {
        const missing = getMissingRequiredFields(current);
        const unresolvedDuplicate = findDuplicateCustomerName(
          customersRef.current,
          current.customerLastName,
          current.customerFirstName,
          current.customerId || undefined
        );
        if (
          missing.length === 0 &&
          isValidEmailFormat(current.customerEmail) &&
          !unresolvedDuplicate
        ) {
          void onSaveRepairRef.current(structuredClone(current)).catch(() => {});
        }
      }
    };
  }, []);

  // Report live incomplete status while in "Accetta riparazione" mode so parent can guard navigation exits
  useEffect(() => {
    if (!isNewAcceptanceMode || !draft) {
      onIncompleteChangeRef.current?.(null);
      return;
    }
    const missing = getMissingRequiredFields(draft);
    if (missing.length > 0) {
      onIncompleteChangeRef.current?.({
        repairId: draft.id,
        ticketNumber: draft.ticketNumber,
        missingFieldLabels: missing.map((f) => REQUIRED_FIELD_LABELS[f]),
      });
    } else {
      onIncompleteChangeRef.current?.(null);
    }
  }, [
    isNewAcceptanceMode,
    draft?.id,
    draft?.ticketNumber,
    draft?.customerLastName,
    draft?.customerFirstName,
    draft?.customerPhone,
    draft?.deviceType,
    draft?.brand,
    draft?.model,
  ]);

  // When operator chooses "Continua inserimento" from the incomplete-exit popup, reveal & focus first missing field
  useEffect(() => {
    if (!highlightMissingTrigger) return;
    const current = draftRef.current;
    if (!current) return;
    const missing = getMissingRequiredFields(current);
    if (missing.length === 0) return;

    setShowRequiredErrors(true);
    const firstMissingBox: BoxNumber = missing.some((f) =>
      ['customerLastName', 'customerFirstName', 'customerPhone'].includes(f)
    )
      ? 1
      : 2;
    setActiveTab(firstMissingBox);
    const labels = missing.map((f) => REQUIRED_FIELD_LABELS[f]).join(', ');
    setValidationError(`Compila i campi obbligatori: ${labels}.`);

    const firstId = REQUIRED_FIELD_ELEMENT_IDS[missing[0]];
    const timer = setTimeout(() => {
      const el = document.getElementById(firstId);
      if (el instanceof HTMLElement) {
        el.focus();
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [highlightMissingTrigger]);

  // Close duplicate modal on Escape
  useEffect(() => {
    if (!duplicatePrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const current = draftRef.current;
        if (current) {
          dismissedDuplicateKeyRef.current = buildNamePairKey(
            current.customerLastName,
            current.customerFirstName
          );
        }
        setDuplicatePrompt(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [duplicatePrompt]);

  // Synchronize incoming repair selection or WebSocket updates without overwriting active local edits
  useEffect(() => {
    if (!repair) {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      lastRepairIdRef.current = '';
      draftRef.current = null;
      isDirtyRef.current = false;
      pendingSaveRef.current = false;
      pendingExplicitRef.current = false;
      dismissedDuplicateKeyRef.current = '';
      setDraft(null);
      setSpareInput('');
      setSpareDropdownOpen(false);
      setSpareActiveIndex(-1);
      setValidationError('');
      setImeiDeliveryError(false);
      setShowRequiredErrors(false);
      setTouchedFields({});
      setEmailTouched(false);
      setDirectoryQuery('');
      setShowDirectoryList(false);
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      setDuplicatePrompt(null);
      setShowWhatsAppModal(false);
      autoFocusedNewAcceptanceIdRef.current = '';
      setActiveTab(initialTab ?? 1);
      return;
    }

    if (repair.id !== lastRepairIdRef.current) {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      const cloned = structuredClone(repair);
      lastRepairIdRef.current = repair.id;
      draftRef.current = cloned;
      isDirtyRef.current = false;
      pendingSaveRef.current = false;
      pendingExplicitRef.current = false;
      dismissedDuplicateKeyRef.current = '';
      editVersionRef.current += 1;
      setDraft(cloned);
      setSpareInput('');
      setSpareDropdownOpen(false);
      setSpareActiveIndex(-1);
      setValidationError('');
      setImeiDeliveryError(false);
      setShowRequiredErrors(false);
      setTouchedFields({});
      setEmailTouched(false);
      setDirectoryQuery('');
      setShowDirectoryList(false);
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      setDuplicatePrompt(null);
      setShowWhatsAppModal(false);
      setPhotoQrTarget(null);
      setShowPatternQrModal(false);
      setPatternJustReceivedFromQr(false);
      autoFocusedNewAcceptanceIdRef.current = '';
      setActiveTab(initialTab ?? 1);
      return;
    }

    // Same ticket received remote update: only apply full overwrite if no unsaved local edits are in progress,
    // while always adopting newly captured mobile QR signatures, photos, attachments, and unlock patterns immediately.
    const localPatternKey = JSON.stringify(draftRef.current?.unlockPattern ?? []);
    const remotePattern = repair.unlockPattern ?? [];
    const remotePatternKey = JSON.stringify(remotePattern);
    const hasNewRemotePattern = remotePattern.length >= 2 && remotePatternKey !== localPatternKey;

    if (!isDirtyRef.current && !isSavingRef.current) {
      const cloned = structuredClone(repair);
      draftRef.current = cloned;
      setDraft(cloned);
      if (hasNewRemotePattern && showPatternQrModalRef.current) {
        setShowPatternQrModal(false);
        setPatternJustReceivedFromQr(true);
      }
    } else {
      const hasNewSignature = Boolean(
        repair.customerSignature &&
          repair.customerSignature !== draftRef.current?.customerSignature &&
          repair.customerSignatureSignedAt !== draftRef.current?.customerSignatureSignedAt
      );
      const localPhotos = draftRef.current?.aestheticPhotos ?? [];
      const localPhotoIds = new Set(localPhotos.map((p) => p.id));
      const newRemotePhotos = (repair.aestheticPhotos ?? []).filter((p) => !localPhotoIds.has(p.id));
      const localAttachments = draftRef.current?.attachments ?? [];
      const localAttachmentIds = new Set(localAttachments.map((a) => a.id));
      const newRemoteAttachments = (repair.attachments ?? []).filter(
        (a) => !localAttachmentIds.has(a.id)
      );
      if (
        hasNewSignature ||
        newRemotePhotos.length > 0 ||
        newRemoteAttachments.length > 0 ||
        hasNewRemotePattern
      ) {
        setDraft((prev) => {
          if (!prev) return prev;
          const prevPhotos = prev.aestheticPhotos ?? [];
          const prevIds = new Set(prevPhotos.map((p) => p.id));
          const toAppendPhotos = newRemotePhotos.filter((p) => !prevIds.has(p.id));
          const prevAtts = prev.attachments ?? [];
          const prevAttIds = new Set(prevAtts.map((a) => a.id));
          const toAppendAtts = newRemoteAttachments.filter((a) => !prevAttIds.has(a.id));
          const merged: RepairTicket = {
            ...prev,
            ...(hasNewSignature
              ? {
                  customerSignature: repair.customerSignature,
                  customerSignatureSignedAt: repair.customerSignatureSignedAt,
                }
              : {}),
            ...(toAppendPhotos.length > 0
              ? { aestheticPhotos: [...prevPhotos, ...toAppendPhotos] }
              : {}),
            ...(toAppendAtts.length > 0
              ? { attachments: [...prevAtts, ...toAppendAtts] }
              : {}),
            ...(hasNewRemotePattern ? { unlockPattern: [...remotePattern] } : {}),
          };
          draftRef.current = merged;
          return merged;
        });
        if (hasNewRemotePattern && showPatternQrModalRef.current) {
          setShowPatternQrModal(false);
          setPatternJustReceivedFromQr(true);
        }
      }
    }
  }, [repair, isNewAcceptanceMode, initialTab]);

  // When opened from Lista riparazioni, land directly on initialTab (07 Sintesi scheda)
  useEffect(() => {
    if (isNewAcceptanceMode || !draft || isReserving) return;
    if (initialTab && navigationNonce && navigationNonce !== lastAppliedNavNonceRef.current) {
      lastAppliedNavNonceRef.current = navigationNonce;
      setActiveTab(initialTab);
    }
  }, [draft?.id, isNewAcceptanceMode, isReserving, initialTab, navigationNonce]);

  // Jump directly to Riquadro 2 IMEI / Seriale when redirected from a blocked Consegnato action
  useEffect(() => {
    if (!focusImeiNonce || focusImeiNonce === lastFocusImeiNonceRef.current) return;
    if (!draft || isReserving) return;
    lastFocusImeiNonceRef.current = focusImeiNonce;
    const missingImei = !hasValidImeiOrSerialForDelivery(draft.imeiOrSerial);
    setImeiDeliveryError(missingImei);
    if (missingImei) {
      setValidationError(DELIVERED_IMEI_REQUIRED_ERROR);
    }
    setActiveTab(2);
    const rafId = window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        const el = document.getElementById('rep-imei');
        if (el instanceof HTMLInputElement && !el.disabled) {
          el.focus();
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 45);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [focusImeiNonce, draft?.id, isReserving]);

  // When entering "Accetta riparazione", open directly on 01 Accettazione e dati cliente and focus Cognome
  useEffect(() => {
    if (!isNewAcceptanceMode) {
      autoFocusedNewAcceptanceIdRef.current = '';
      return;
    }
    if (!draft || isReserving || activeTab !== 1) return;
    if (autoFocusedNewAcceptanceIdRef.current === draft.id) return;

    autoFocusedNewAcceptanceIdRef.current = draft.id;
    const timer = window.setTimeout(() => {
      const el = document.getElementById('rep-lastName');
      if (el instanceof HTMLInputElement && !el.disabled) {
        el.focus();
      }
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isNewAcceptanceMode, draft?.id, isReserving, activeTab]);

  // When clicking "Avanti", focus the first required field to fill on the destination tab
  useEffect(() => {
    if (typeof activeTab !== 'number' || !draft || isReserving) return;
    if (pendingNextTabFocusRef.current !== activeTab) return;

    const targetTab = activeTab;
    pendingNextTabFocusRef.current = null;
    const selector = resolveFirstTargetSelectorForTab(targetTab, draftRef.current ?? draft);
    if (!selector) return;

    let innerTimer: number | null = null;
    const rafId = window.requestAnimationFrame(() => {
      innerTimer = window.setTimeout(() => {
        const el = document.querySelector(selector);
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLButtonElement
        ) {
          if (!el.disabled) {
            el.focus();
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }, 20);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      if (innerTimer !== null) {
        window.clearTimeout(innerTimer);
      }
    };
  }, [activeTab, draft?.id, isReserving]);

  // Compute completion & validation status per numbered sheet tab
  const tabCompletion = useMemo<Record<BoxNumber, boolean>>(() => {
    if (!draft || isReserving) {
      return { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false };
    }
    const box1Complete =
      Boolean(draft.ticketNumber) &&
      Boolean(draft.customerLastName.trim()) &&
      Boolean(draft.customerFirstName.trim()) &&
      Boolean(draft.customerPhone.trim()) &&
      isValidEmailFormat(draft.customerEmail);
    const box2Complete =
      Boolean((draft.deviceType || '').trim()) &&
      Boolean(draft.brand.trim()) &&
      Boolean(draft.model.trim());
    return {
      1: box1Complete,
      2: box2Complete,
      3: Boolean(draft.reportedIssue.trim().length >= 2),
      4:
        Boolean(draft.repairSectionEnabled) &&
        ((draft.costItems ?? []).some((i) => i.quantity > 0) ||
          Boolean((draft.repairNotes || '').trim()) ||
          Boolean(draft.deliveryNotesEnabled && (draft.deliveryNotes || '').trim())),
      5: Boolean(draft.customerSignature),
      6:
        Boolean((draft.attachmentNotes || '').trim()) ||
        (draft.attachments?.length ?? 0) > 0,
      7: box1Complete && box2Complete,
    };
  }, [draft, isReserving]);

  const tabHasError = useMemo<Record<BoxNumber, boolean>>(() => {
    if (!draft) {
      return { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false };
    }
    const missingImeiError =
      imeiDeliveryError && !hasValidImeiOrSerialForDelivery(draft.imeiOrSerial);
    if (!showRequiredErrors) {
      return { 1: false, 2: missingImeiError, 3: false, 4: false, 5: false, 6: false, 7: false };
    }
    const missing = getMissingRequiredFields(draft);
    const box1Error =
      missing.some((f) => ['customerLastName', 'customerFirstName', 'customerPhone'].includes(f)) ||
      !isValidEmailFormat(draft.customerEmail);
    const box2Error =
      missing.some((f) => ['deviceType', 'brand', 'model'].includes(f)) || missingImeiError;
    return { 1: box1Error, 2: box2Error, 3: false, 4: false, 5: false, 6: false, 7: false };
  }, [showRequiredErrors, imeiDeliveryError, draft]);

  const operationLogEntries = useMemo(
    () => (draft ? getEffectiveOperationLog(draft, settings.statuses) : []),
    [draft, settings.statuses]
  );

  const sortedFilteredCustomers = useMemo(
    () => sortAndFilterCustomersDirectory(customers, directoryQuery),
    [customers, directoryQuery]
  );

  const linkedCustomer = useMemo(() => {
    if (!draft?.customerId) return null;
    return customers.find((c) => c.id === draft.customerId) || null;
  }, [customers, draft?.customerId]);

  const liveCustomerMatches = useMemo(
    () =>
      findLiveCustomerMatches(
        customers,
        draft?.customerLastName || '',
        draft?.customerFirstName || '',
        linkedCustomer
      ),
    [customers, draft?.customerLastName, draft?.customerFirstName, linkedCustomer]
  );

  const liveCustomerMatchIds = useMemo(
    () => new Set(liveCustomerMatches.map((c) => c.id)),
    [liveCustomerMatches]
  );

  // Smoothly scroll ONLY the inner customer directory listbox to reveal the first highlighted match
  useEffect(() => {
    if (!showDirectoryList || activeTab !== 1 || liveCustomerMatches.length === 0) return;
    const container = directoryListRef.current;
    if (!container) return;
    const firstMatchEl = container.querySelector<HTMLElement>('[data-customer-match="true"]');
    if (!firstMatchEl) return;
    const top = Math.max(0, firstMatchEl.offsetTop - 6);
    container.scrollTo({ top, behavior: 'smooth' });
  }, [liveCustomerMatches, showDirectoryList, activeTab]);

  const allSavedDeviceTypes = useMemo(
    () => normalizeDeviceTypes(settings.deviceTypes),
    [settings.deviceTypes]
  );

  const hiddenDeviceTypes = useMemo(
    () => normalizeHiddenDeviceTypes(settings.hiddenDeviceTypes, allSavedDeviceTypes),
    [settings.hiddenDeviceTypes, allSavedDeviceTypes]
  );

  const hiddenDeviceTypeSet = useMemo(
    () => new Set(hiddenDeviceTypes),
    [hiddenDeviceTypes]
  );

  const visibleSuggestedDeviceTypes = useMemo(
    () => getVisiblePresets(allSavedDeviceTypes, hiddenDeviceTypes),
    [allSavedDeviceTypes, hiddenDeviceTypes]
  );

  const deviceTypeAutocompleteMatches = useMemo(() => {
    const query = draft?.deviceType ?? '';
    return filterPresetSuggestions(allSavedDeviceTypes, query);
  }, [allSavedDeviceTypes, draft?.deviceType]);

  const showDeviceTypeAutocomplete = useMemo(() => {
    if (!deviceTypeDropdownOpen || !draft) return false;
    if (deviceTypeAutocompleteMatches.length === 0) return false;
    const normalizedInput = (draft.deviceType || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('it-IT');
    if (
      normalizedInput.length > 0 &&
      deviceTypeAutocompleteMatches.length === 1 &&
      deviceTypeAutocompleteMatches[0] === normalizedInput
    ) {
      return false;
    }
    return true;
  }, [deviceTypeDropdownOpen, draft, deviceTypeAutocompleteMatches]);

  const allSavedBrands = useMemo(
    () => normalizeDeviceBrands(settings.deviceBrands),
    [settings.deviceBrands]
  );

  const hiddenDeviceBrands = useMemo(
    () => normalizeHiddenDeviceBrands(settings.hiddenDeviceBrands, allSavedBrands),
    [settings.hiddenDeviceBrands, allSavedBrands]
  );

  const hiddenBrandSet = useMemo(
    () => new Set(hiddenDeviceBrands),
    [hiddenDeviceBrands]
  );

  const visibleSuggestedBrands = useMemo(
    () => getVisibleDeviceBrands(allSavedBrands, hiddenDeviceBrands),
    [allSavedBrands, hiddenDeviceBrands]
  );

  const brandAutocompleteMatches = useMemo(() => {
    const query = draft?.brand ?? '';
    return filterBrandSuggestions(allSavedBrands, query);
  }, [allSavedBrands, draft?.brand]);

  const showBrandAutocomplete = useMemo(() => {
    if (!brandDropdownOpen || !draft) return false;
    if (brandAutocompleteMatches.length === 0) return false;
    const normalizedInput = draft.brand.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    // Hide dropdown if the typed value already matches the sole suggestion exactly
    if (
      normalizedInput.length > 0 &&
      brandAutocompleteMatches.length === 1 &&
      brandAutocompleteMatches[0] === normalizedInput
    ) {
      return false;
    }
    return true;
  }, [brandDropdownOpen, draft, brandAutocompleteMatches]);

  const allSavedQuickFaults = useMemo(
    () => normalizeQuickFaults(settings.quickFaults),
    [settings.quickFaults]
  );

  const hiddenQuickFaults = useMemo(
    () => normalizeHiddenQuickFaults(settings.hiddenQuickFaults, allSavedQuickFaults),
    [settings.hiddenQuickFaults, allSavedQuickFaults]
  );

  const hiddenQuickFaultSet = useMemo(
    () => new Set(hiddenQuickFaults),
    [hiddenQuickFaults]
  );

  const visibleSuggestedQuickFaults = useMemo(
    () => getVisiblePresets(allSavedQuickFaults, hiddenQuickFaults),
    [allSavedQuickFaults, hiddenQuickFaults]
  );

  const activeFaultQuery = useMemo(
    () => getLastIssueSegment(draft?.reportedIssue ?? ''),
    [draft?.reportedIssue]
  );

  const faultAutocompleteMatches = useMemo(
    () => filterPresetSuggestions(allSavedQuickFaults, activeFaultQuery),
    [allSavedQuickFaults, activeFaultQuery]
  );

  const showFaultAutocomplete = useMemo(() => {
    if (!faultDropdownOpen || !draft) return false;
    if (faultAutocompleteMatches.length === 0) return false;
    const normalizedSegment = activeFaultQuery
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('it-IT');
    if (
      normalizedSegment.length > 0 &&
      faultAutocompleteMatches.length === 1 &&
      faultAutocompleteMatches[0] === normalizedSegment
    ) {
      return false;
    }
    return true;
  }, [faultDropdownOpen, draft, faultAutocompleteMatches, activeFaultQuery]);

  const allSavedRepairParts = useMemo(
    () => normalizeRepairPartPresets(settings.repairPartPresets),
    [settings.repairPartPresets]
  );

  const hiddenRepairParts = useMemo(
    () => normalizeHiddenRepairPartPresets(settings.hiddenRepairPartPresets, allSavedRepairParts),
    [settings.hiddenRepairPartPresets, allSavedRepairParts]
  );

  const hiddenRepairPartSet = useMemo(
    () => new Set(hiddenRepairParts),
    [hiddenRepairParts]
  );

  const visibleSuggestedRepairParts = useMemo(
    () => getVisiblePresets(allSavedRepairParts, hiddenRepairParts),
    [allSavedRepairParts, hiddenRepairParts]
  );

  const spareAutocompleteMatches = useMemo(
    () => filterPresetSuggestions(allSavedRepairParts, spareInput),
    [allSavedRepairParts, spareInput]
  );

  const showSpareAutocomplete = useMemo(() => {
    if (!spareDropdownOpen || !draft?.repairSectionEnabled) return false;
    if (spareAutocompleteMatches.length === 0) return false;
    const normalizedInput = spareInput
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('it-IT');
    if (
      normalizedInput.length > 0 &&
      spareAutocompleteMatches.length === 1 &&
      spareAutocompleteMatches[0] === normalizedInput
    ) {
      return false;
    }
    return true;
  }, [spareDropdownOpen, draft?.repairSectionEnabled, spareAutocompleteMatches, spareInput]);

  const repairBilling = useMemo(
    () =>
      calculateRepairBillingSummary(
        draft?.costItems ?? [],
        draft?.repairDiscount,
        draft?.depositAmount
      ),
    [draft?.costItems, draft?.repairDiscount, draft?.depositAmount]
  );

  const checkDuplicateCustomerName = (
    ticket: RepairTicket,
    fromExplicitSave: boolean
  ): boolean => {
    const match = findDuplicateCustomerName(
      customersRef.current,
      ticket.customerLastName,
      ticket.customerFirstName,
      ticket.customerId || undefined
    );
    if (!match) return false;

    const key = buildNamePairKey(ticket.customerLastName, ticket.customerFirstName);
    if (!fromExplicitSave && dismissedDuplicateKeyRef.current === key) {
      return false;
    }

    setDuplicatePrompt({
      match,
      lastName: ticket.customerLastName.trim().replace(/\s+/g, ' '),
      pendingExplicitSave: fromExplicitSave,
    });
    return true;
  };

  const performSave = async (explicit = false): Promise<void> => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const current = draftRef.current;
    if (!current) return;

    if (explicit) {
      const missing = getMissingRequiredFields(current);
      if (missing.length > 0) {
        setShowRequiredErrors(true);
        const firstMissingBox: BoxNumber = missing.some((f) =>
          ['customerLastName', 'customerFirstName', 'customerPhone'].includes(f)
        )
          ? 1
          : 2;
        setActiveTab(firstMissingBox);
        const labels = missing.map((f) => REQUIRED_FIELD_LABELS[f]).join(', ');
        setValidationError(`Compila i campi obbligatori: ${labels}.`);
        return;
      }
      if (!isValidEmailFormat(current.customerEmail)) {
        setEmailTouched(true);
        setShowRequiredErrors(true);
        setActiveTab(1);
        setValidationError(
          'Inserisci un indirizzo e-mail valido nella forma nome@dominio.it.'
        );
        return;
      }
      setValidationError('');
      setShowRequiredErrors(false);

      if (checkDuplicateCustomerName(current, true)) {
        return;
      }
    } else {
      // Do not auto-persist while email format is invalid
      if (!isValidEmailFormat(current.customerEmail)) {
        onSaveStateChange('idle');
        return;
      }
      // Do not silently auto-persist an unresolved duplicate Cognome+Nome before operator confirmation
      const unresolvedDuplicate = findDuplicateCustomerName(
        customersRef.current,
        current.customerLastName,
        current.customerFirstName,
        current.customerId || undefined
      );
      if (unresolvedDuplicate) {
        onSaveStateChange('idle');
        return;
      }
    }

    if (isSavingRef.current) {
      pendingSaveRef.current = true;
      if (explicit) pendingExplicitRef.current = true;
      return;
    }

    const snapshot = structuredClone(current);
    const targetVersion = editVersionRef.current;

    isSavingRef.current = true;
    onSaveStateChange('saving');

    try {
      const saved = await onSaveRepair(snapshot);
      if (!isMountedRef.current) return;

      if (editVersionRef.current === targetVersion) {
        isDirtyRef.current = false;
        const cloned = structuredClone(saved);
        draftRef.current = cloned;
        setDraft(cloned);
        const timeLabel = new Date().toLocaleTimeString('it-IT', {
          hour: '2-digit',
          minute: '2-digit',
        });
        onSaveStateChange('saved', timeLabel);
      } else {
        pendingSaveRef.current = true;
      }
    } catch {
      if (isMountedRef.current) {
        onSaveStateChange('error');
      }
    } finally {
      isSavingRef.current = false;
      if (isMountedRef.current && pendingSaveRef.current) {
        const nextExplicit = pendingExplicitRef.current;
        pendingSaveRef.current = false;
        pendingExplicitRef.current = false;
        void performSave(nextExplicit);
      }
    }
  };

  const scheduleAutoSave = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    onSaveStateChange('saving');
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      void performSave(false);
    }, 550);
  };

  const updateDraft = (
    updater: (prev: RepairTicket) => RepairTicket,
    options?: { skipAutoSave?: boolean }
  ) => {
    const current = draftRef.current;
    if (!current) return;
    const next = updater(current);
    draftRef.current = next;
    editVersionRef.current += 1;
    isDirtyRef.current = true;
    setDraft(next);

    if (
      validationError &&
      getMissingRequiredFields(next).length === 0 &&
      isValidEmailFormat(next.customerEmail)
    ) {
      setValidationError('');
      setShowRequiredErrors(false);
    }
    if (!options?.skipAutoSave) {
      scheduleAutoSave();
    }
  };

  const handleSelectCustomerFromDirectory = (customerId: string) => {
    if (!customerId) {
      updateDraft((prev) => ({ ...prev, customerId: '' }));
      return;
    }
    const found = customers.find((c) => c.id === customerId);
    if (!found) return;
    dismissedDuplicateKeyRef.current = '';
    setDuplicatePrompt(null);
    setActiveNameSuggestField(null);
    setNameSuggestActiveIndex(-1);
    setValidationError('');
    setShowRequiredErrors(false);
    setEmailTouched(false);
    updateDraft((prev) => ({
      ...prev,
      customerId: found.id,
      customerLastName: found.lastName || '',
      customerFirstName: found.firstName || '',
      customerPhone: found.phone || '',
      customerPhone2: found.phone2 || '',
      customerEmail: normalizeEmailAddress(found.email || ''),
      customerNotes: found.notes || '',
    }));
  };

  const handleUnlinkAndResetCustomer = () => {
    dismissedDuplicateKeyRef.current = '';
    setDuplicatePrompt(null);
    setActiveNameSuggestField(null);
    setNameSuggestActiveIndex(-1);
    setValidationError('');
    setShowRequiredErrors(false);
    setTouchedFields({});
    setEmailTouched(false);
    updateDraft((prev) => ({
      ...prev,
      customerId: '',
      customerLastName: '',
      customerFirstName: '',
      customerPhone: '',
      customerPhone2: '',
      customerEmail: '',
      customerNotes: '',
    }));
  };

  const handleNameFieldChange = (
    field: 'customerLastName' | 'customerFirstName',
    value: string
  ) => {
    dismissedDuplicateKeyRef.current = '';
    setActiveNameSuggestField(field);
    setNameSuggestActiveIndex(-1);
    updateDraft((prev) => ({ ...prev, [field]: value }));
  };

  const handleNameFieldBlur = (field: 'customerLastName' | 'customerFirstName') => {
    markFieldTouched(field);
    setActiveNameSuggestField((curr) => (curr === field ? null : curr));
    setNameSuggestActiveIndex(-1);
    const current = draftRef.current;
    if (!current) return;
    checkDuplicateCustomerName(current, false);
  };

  const handleNameFieldKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    field: 'customerLastName' | 'customerFirstName'
  ) => {
    const isDropdownVisible = activeNameSuggestField === field && liveCustomerMatches.length > 0;
    if (!isDropdownVisible) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setNameSuggestActiveIndex((prev) =>
        prev < liveCustomerMatches.length - 1 ? prev + 1 : 0
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setNameSuggestActiveIndex((prev) =>
        prev > 0 ? prev - 1 : liveCustomerMatches.length - 1
      );
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      return;
    }
    if (e.key === 'Enter' && nameSuggestActiveIndex >= 0) {
      const chosen = liveCustomerMatches[nameSuggestActiveIndex];
      if (chosen) {
        e.preventDefault();
        handleSelectCustomerFromDirectory(chosen.id);
      }
    }
  };

  const handleConfirmDuplicateSuffix = () => {
    if (!duplicatePrompt) return;
    const { match, pendingExplicitSave } = duplicatePrompt;
    dismissedDuplicateKeyRef.current = '';
    setDuplicatePrompt(null);

    updateDraft(
      (prev) => ({
        ...prev,
        customerId: '',
        customerFirstName: match.suggestedFirstName,
      }),
      { skipAutoSave: true }
    );

    void performSave(pendingExplicitSave);
  };

  const handleRecallFromDuplicatePrompt = (customer: Customer) => {
    const shouldExplicitSave = Boolean(duplicatePrompt?.pendingExplicitSave);
    dismissedDuplicateKeyRef.current = '';
    setDuplicatePrompt(null);
    setValidationError('');
    setShowRequiredErrors(false);

    updateDraft(
      (prev) => ({
        ...prev,
        customerId: customer.id,
        customerLastName: customer.lastName || '',
        customerFirstName: customer.firstName || '',
        customerPhone: customer.phone || '',
        customerPhone2: customer.phone2 || '',
        customerEmail: customer.email || '',
        customerNotes: customer.notes || '',
      }),
      { skipAutoSave: true }
    );

    void performSave(shouldExplicitSave);
  };

  const handleCancelDuplicatePrompt = () => {
    const current = draftRef.current;
    if (current) {
      dismissedDuplicateKeyRef.current = buildNamePairKey(
        current.customerLastName,
        current.customerFirstName
      );
    }
    setDuplicatePrompt(null);
  };

  const markFieldTouched = (field: RequiredField) => {
    setTouchedFields((prev) => ({ ...prev, [field]: true }));
  };

  const isFieldInvalid = (field: RequiredField): boolean => {
    if (!draft) return false;
    const isEmpty = !(draft[field] || '').trim();
    return isEmpty && (showRequiredErrors || Boolean(touchedFields[field]));
  };

  const handleSaveDeviceTypes = async (nextTypes: string[], nextHiddenTypes: string[]) => {
    await onSaveSettings({
      ...settings,
      deviceTypes: nextTypes,
      hiddenDeviceTypes: nextHiddenTypes,
    });
  };

  const handleSelectDeviceTypeSuggestion = (typeValue: string) => {
    markFieldTouched('deviceType');
    updateDraft((p) => ({ ...p, deviceType: typeValue }));
    setDeviceTypeDropdownOpen(false);
    setDeviceTypeActiveIndex(-1);
  };

  const handleSaveDeviceBrands = async (nextBrands: string[], nextHiddenBrands: string[]) => {
    await onSaveSettings({
      ...settings,
      deviceBrands: nextBrands,
      hiddenDeviceBrands: nextHiddenBrands,
    });
  };

  const handleSelectBrandSuggestion = (brandValue: string) => {
    markFieldTouched('brand');
    updateDraft((p) => ({ ...p, brand: brandValue }));
    setBrandDropdownOpen(false);
    setBrandActiveIndex(-1);
  };

  const handleSaveQuickFaults = async (nextFaults: string[], nextHiddenFaults: string[]) => {
    await onSaveSettings({
      ...settings,
      quickFaults: nextFaults,
      hiddenQuickFaults: nextHiddenFaults,
    });
  };

  const handleToggleQuickFault = (faultValue: string) => {
    updateDraft((p) => ({
      ...p,
      reportedIssue: toggleQuickFaultInIssue(p.reportedIssue || '', faultValue),
    }));
    setFaultDropdownOpen(false);
    setFaultActiveIndex(-1);
  };

  const handleSelectFaultSuggestion = (faultValue: string) => {
    updateDraft((p) => ({
      ...p,
      reportedIssue: applyFaultSuggestionToIssue(p.reportedIssue || '', faultValue),
    }));
    setFaultDropdownOpen(false);
    setFaultActiveIndex(-1);
  };

  const handleSaveRepairPartPresets = async (nextParts: string[], nextHiddenParts: string[]) => {
    await onSaveSettings({
      ...settings,
      repairPartPresets: nextParts,
      hiddenRepairPartPresets: nextHiddenParts,
    });
  };

  const appendOperationLogEntry = (
    type: OperationLogType,
    title: string,
    details?: string
  ) => {
    if (type !== 'stato' && type !== 'whatsapp') return;
    const current = draftRef.current;
    if (!current) return;
    const entry: OperationLogEntry = {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      details,
      timestamp: new Date().toISOString(),
      operatorName: current.assignedOperator || 'Operatore',
    };
    updateDraft(
      (p) => ({
        ...p,
        operationLog: [entry, ...(p.operationLog ?? [])],
      }),
      { skipAutoSave: true }
    );
    void performSave(false);
  };

  const handleToggleRepairSection = () => {
    const current = draftRef.current;
    if (!current) return;
    const nextEnabled = !current.repairSectionEnabled;
    updateDraft((p) => ({ ...p, repairSectionEnabled: nextEnabled }));
    if (nextEnabled) {
      setActiveTab(4);
    }
  };

  const handleAddRepairPart = (rawDescription: string) => {
    const cleanDesc = rawDescription.trim().replace(/\s+/g, ' ');
    if (!cleanDesc || !draftRef.current?.repairSectionEnabled) return;
    const newItem: RepairCostItem = {
      id: `ci_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      description: cleanDesc,
      type: cleanDesc.toLocaleUpperCase('it-IT').includes('MANODOPERA')
        ? 'manodopera'
        : 'ricambio',
      quantity: 1,
      unitPrice: 0,
      discount: 0,
    };
    updateDraft((p) => ({
      ...p,
      costItems: [...(p.costItems ?? []), newItem],
    }));
    setSpareInput('');
    spareInputFocusRef.current = '';
    setSpareDropdownOpen(false);
    setSpareActiveIndex(-1);
    promptAddPresetIfMissing({
      key: 'repairPartPresets',
      value: cleanDesc,
    });
  };

  const handleUpdateCostItem = (itemId: string, patch: Partial<RepairCostItem>) => {
    updateDraft((p) => ({
      ...p,
      costItems: (p.costItems ?? []).map((item) =>
        item.id === itemId ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveCostItem = (itemId: string) => {
    updateDraft((p) => ({
      ...p,
      costItems: (p.costItems ?? []).filter((item) => item.id !== itemId),
    }));
  };

  const handleQrPatternAcquired = (pattern: number[]) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const merged: RepairTicket = {
        ...prev,
        unlockPattern: [...pattern],
      };
      draftRef.current = merged;
      return merged;
    });
    setPatternJustReceivedFromQr(true);
  };

  const handleQrPhotosSynced = (remotePhotos: DevicePhoto[]) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const prevPhotos = prev.aestheticPhotos ?? [];
      const sameIds =
        prevPhotos.length === remotePhotos.length &&
        prevPhotos.every((p, idx) => p.id === remotePhotos[idx]?.id);
      if (sameIds) return prev;
      const merged: RepairTicket = {
        ...prev,
        aestheticPhotos: remotePhotos,
      };
      draftRef.current = merged;
      return merged;
    });
  };

  const handleQrAttachmentsSynced = (remoteAttachments: RepairAttachment[]) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const prevAtts = prev.attachments ?? [];
      const sameIds =
        prevAtts.length === remoteAttachments.length &&
        prevAtts.every((a, idx) => a.id === remoteAttachments[idx]?.id);
      if (sameIds) return prev;
      const merged: RepairTicket = {
        ...prev,
        attachments: remoteAttachments,
      };
      draftRef.current = merged;
      return merged;
    });
  };

  const handleRemoveDevicePhoto = (photoId: string) => {
    updateDraft((prev) => ({
      ...prev,
      aestheticPhotos: (prev.aestheticPhotos ?? []).filter((p) => p.id !== photoId),
    }));
  };

  const isEmailInvalid = Boolean(
    draft &&
      draft.customerEmail.trim().length > 0 &&
      !isValidEmailFormat(draft.customerEmail) &&
      (showRequiredErrors || emailTouched)
  );

  const focusNextRequiredField = (
    currentEl: HTMLElement,
    overrideValues?: Record<string, string>
  ): boolean => {
    const requiredEls = REQUIRED_FIELD_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement) &&
        !el.disabled &&
        !(el instanceof HTMLInputElement && el.readOnly)
    );

    const followingRequiredIds = requiredEls
      .filter(
        (el) => (currentEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
      )
      .map((el) => el.id);

    const currentDraft = draftRef.current ?? draft;
    const requiredFieldValues: Record<string, string> = {
      'rep-lastName': currentDraft?.customerLastName ?? '',
      'rep-firstName': currentDraft?.customerFirstName ?? '',
      'rep-phone': currentDraft?.customerPhone ?? '',
      'rep-device-type': currentDraft?.deviceType ?? '',
      'rep-brand': currentDraft?.brand ?? '',
      'rep-model': currentDraft?.model ?? '',
    };
    for (const el of requiredEls) {
      requiredFieldValues[el.id] = el.value;
    }
    if (overrideValues) {
      Object.assign(requiredFieldValues, overrideValues);
    }

    if (activeTab === 7) return false;

    const action = resolveAcceptanceEnterAction({
      activeTab,
      currentFieldId: currentEl.id || '',
      followingRequiredIds,
      requiredFieldValues,
    });

    if (action.type === 'focus_field') {
      const nextEl = document.getElementById(action.fieldId);
      if (
        nextEl instanceof HTMLInputElement ||
        nextEl instanceof HTMLTextAreaElement ||
        nextEl instanceof HTMLSelectElement
      ) {
        nextEl.focus();
        if (typeof nextEl.scrollIntoView === 'function') {
          nextEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return true;
      }
      return false;
    }

    if (action.type === 'advance_tab') {
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      setDeviceTypeDropdownOpen(false);
      setDeviceTypeActiveIndex(-1);
      setBrandDropdownOpen(false);
      setBrandActiveIndex(-1);
      setFaultDropdownOpen(false);
      setFaultActiveIndex(-1);
      pendingNextTabFocusRef.current = action.nextTab;
      setActiveTab(action.nextTab);
      return true;
    }

    return false;
  };

  const handleAcceptanceFormKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    if (e.defaultPrevented) return;

    const target = e.target;
    if (
      !(
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      )
    ) {
      return;
    }

    if (target.id === 'rep-customer-directory-search') return;
    if (target.closest('[data-box-5-section="true"]')) return;
    if (
      target instanceof HTMLInputElement &&
      (target.type === 'file' ||
        target.type === 'button' ||
        target.type === 'submit' ||
        target.type === 'checkbox' ||
        target.type === 'radio')
    ) {
      return;
    }

    if (focusNextRequiredField(target)) {
      e.preventDefault();
    }
  };

  const currentYear = getItalianCalendarYear();
  const formattedDateTime = draft ? formatAcceptanceDateTime(draft.createdAt) : '';
  const actionsDisabled = !draft || isReserving;
  const isRepairSectionEnabled = Boolean(draft?.repairSectionEnabled);
  const canPrintDeliveryReceipt =
    !actionsDisabled && isRepairSectionEnabled && repairBilling.totalQuantity >= 1;

  const orderedStatuses = useMemo(
    () => getSortedVisibleStatuses(settings.statuses),
    [settings.statuses]
  );

  const deliveredStatus = useMemo(
    () =>
      orderedStatuses.find((s) => isDeliveredRepairStatus(s)) ??
      settings.statuses.find((s) => isDeliveredRepairStatus(s)) ??
      null,
    [orderedStatuses, settings.statuses]
  );

  const isAlreadyDelivered = useMemo(() => {
    if (!draft) return false;
    const currentStatusObj =
      settings.statuses.find((s) => s.id === draft.statusId) ?? draft.statusId;
    return isDeliveredRepairStatus(currentStatusObj);
  }, [draft, settings.statuses]);

  const activeSummaryStatusColor = useMemo(() => {
    const statusObj =
      (draft && settings.statuses.find((s) => s.id === draft.statusId)) ??
      orderedStatuses[0] ??
      settings.statuses[0];
    const raw = (statusObj?.color || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
    }
    return '#2563EB';
  }, [draft, orderedStatuses, settings.statuses]);

  const validateTransitionOrFocusImei = (
    targetDraft: RepairTicket,
    nextStatus: StatusConfig
  ): boolean => {
    const statusGuard = canTransitionRepairToStatus(targetDraft, nextStatus);
    if (!statusGuard.allowed) {
      setImeiDeliveryError(true);
      setValidationError(statusGuard.reason);
      setActiveTab(2);
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const el = document.getElementById('rep-imei');
          if (el instanceof HTMLInputElement && !el.disabled) {
            el.focus();
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 40);
      });
      return false;
    }
    setImeiDeliveryError(false);
    setValidationError((prev) => (prev === DELIVERED_IMEI_REQUIRED_ERROR ? '' : prev));
    return true;
  };

  const handleHeaderStatusClick = async (nextStatus: StatusConfig) => {
    const activeDraft = draftRef.current ?? draft;
    if (!activeDraft || actionsDisabled) return;
    if (isKoRepairStatus(nextStatus)) {
      setPendingKoStatus(nextStatus);
      return;
    }
    if (nextStatus.id === activeDraft.statusId) return;
    if (!validateTransitionOrFocusImei(activeDraft, nextStatus)) {
      return;
    }
    if (isDeliveredRepairStatus(nextStatus) && activeDraft.deliveryNotesEnabled) {
      setPendingDeliveryNotesStatus(nextStatus);
      return;
    }
    if (isDeliveredRepairStatus(nextStatus) && activeDraft.courtesyDeviceDelivered) {
      setPendingCourtesyStatus(nextStatus);
      return;
    }
    if (
      shouldClearUrgentOnStatusChange(activeDraft.statusId, nextStatus, settings.statuses) &&
      isRepairDeliveryOverdue(activeDraft, todayIso)
    ) {
      manuallyDismissedOverdueRef.current.add(activeDraft.id);
    }
    updateDraft(
      (prev) =>
        buildStatusChangeRepairUpdate(prev, nextStatus, settings.statuses, operatorName),
      { skipAutoSave: true }
    );
    await performSave(false);
    if (draftRef.current) {
      onStatusChanged?.(draftRef.current, nextStatus);
    }
  };

  useEffect(() => {
    if (!directPrintToast) return;
    const timer = window.setTimeout(() => setDirectPrintToast(''), 4500);
    return () => window.clearTimeout(timer);
  }, [directPrintToast]);

  const handleTriggerConfiguredPrint = async (
    mode: ReceiptPrintMode,
    handoverStatus?: StatusConfig
  ) => {
    const activeDraft = draftRef.current ?? draft;
    if (!activeDraft || directPrintingMode) return;
    setDirectPrintingMode(mode);
    setPrintFallbackNotice('');
    try {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (isDirtyRef.current) {
        await performSave(false);
      }
      const latestDraft = draftRef.current ?? activeDraft;
      const profileKey = mode === 'consegna' ? 'repairDelivery' : 'repairAcceptance';
      const outcome = await executeConfiguredReceiptPrint({
        repair: latestDraft,
        settings,
        profileKey,
      });
      if (outcome.status === 'printed_directly') {
        setDirectPrintToast(outcome.message);
        if (handoverStatus) {
          await handleHeaderStatusClick(handoverStatus);
        }
        return;
      }
      setPrintPaperFormat(outcome.profile.paperFormat);
      setPrintFallbackNotice(outcome.notice ?? '');
      setPendingDeliveryHandoverStatus(handoverStatus ?? null);
      setPrintMode(mode);
    } finally {
      setDirectPrintingMode(null);
    }
  };

  const handleConsegnaClick = async () => {
    const activeDraft = draftRef.current ?? draft;
    if (
      !activeDraft ||
      actionsDisabled ||
      deliveringHandover ||
      !deliveredStatus ||
      isAlreadyDelivered
    ) {
      return;
    }
    if (!validateTransitionOrFocusImei(activeDraft, deliveredStatus)) {
      return;
    }
    setDeliveringHandover(true);
    try {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (isDirtyRef.current) {
        await performSave(false);
      }
      const latestDraft = draftRef.current ?? activeDraft;
      if (shouldPrintDeliveryReceiptOnHandover(latestDraft)) {
        await handleTriggerConfiguredPrint('consegna', deliveredStatus);
      } else {
        await handleHeaderStatusClick(deliveredStatus);
      }
    } finally {
      setDeliveringHandover(false);
    }
  };

  const handleDeliveryPrintCompleted = () => {
    const targetStatus = pendingDeliveryHandoverStatus;
    setPendingDeliveryHandoverStatus(null);
    setPrintMode(null);
    setPrintFallbackNotice('');
    if (targetStatus) {
      void handleHeaderStatusClick(targetStatus);
    }
  };

  const handleToggleDetailUrgent = async () => {
    if (!draft || actionsDisabled || togglingUrgent) return;
    const currentStatusObj =
      settings.statuses.find((s) => s.id === draft.statusId) ?? draft.statusId;
    const overdue =
      !isSollecitoClearingStatus(currentStatusObj) &&
      isRepairDeliveryOverdue(draft, todayIso);
    const effectiveUrgent =
      Boolean(draft.urgent) ||
      (overdue && !manuallyDismissedOverdueRef.current.has(draft.id));
    const nextUrgent = !effectiveUrgent;
    if (nextUrgent) {
      manuallyDismissedOverdueRef.current.delete(draft.id);
    } else if (overdue) {
      manuallyDismissedOverdueRef.current.add(draft.id);
    }
    setTogglingUrgent(true);
    try {
      updateDraft((prev) => ({ ...prev, urgent: nextUrgent }), { skipAutoSave: true });
      await performSave(false);
    } finally {
      setTogglingUrgent(false);
    }
  };

  const handleSelectExternalWarrantyFee = (fee: ExternalWarrantyFeeOption) => {
    updateDraft((prev) => applyExternalWarrantyFeeToRepair(prev, fee));
    setShowExternalWarrantyFeeModal(false);
  };

  const handleEnableExternalWarrantyWithoutFee = () => {
    updateDraft((prev) => ({ ...prev, warrantyExternalManagement: true }));
    setShowExternalWarrantyFeeModal(false);
  };

  const handleConfirmDeliveryNotes = async () => {
    if (!draft || !pendingDeliveryNotesStatus) return;
    const nextStatus = pendingDeliveryNotesStatus;
    if (draft.courtesyDeviceDelivered) {
      setPendingDeliveryNotesStatus(null);
      setPendingCourtesyStatus(nextStatus);
      return;
    }
    setDeliveryNotesModalSaving(true);
    try {
      if (
        shouldClearUrgentOnStatusChange(draft.statusId, nextStatus, settings.statuses) &&
        isRepairDeliveryOverdue(draft, todayIso)
      ) {
        manuallyDismissedOverdueRef.current.add(draft.id);
      }
      updateDraft(
        (prev) =>
          buildStatusChangeRepairUpdate(prev, nextStatus, settings.statuses, operatorName),
        { skipAutoSave: true }
      );
      await performSave(false);
      setPendingDeliveryNotesStatus(null);
      if (draftRef.current) {
        onStatusChanged?.(draftRef.current, nextStatus);
      }
    } finally {
      setDeliveryNotesModalSaving(false);
    }
  };

  const handleConfirmCourtesyReturn = async () => {
    if (!draft || !pendingCourtesyStatus) return;
    const nextStatus = pendingCourtesyStatus;
    setCourtesyModalSaving(true);
    try {
      if (
        shouldClearUrgentOnStatusChange(draft.statusId, nextStatus, settings.statuses) &&
        isRepairDeliveryOverdue(draft, todayIso)
      ) {
        manuallyDismissedOverdueRef.current.add(draft.id);
      }
      updateDraft(
        (prev) =>
          applyCourtesyDeviceReturnToRepair(
            prev,
            nextStatus,
            settings.statuses,
            operatorName
          ),
        { skipAutoSave: true }
      );
      await performSave(false);
      setPendingCourtesyStatus(null);
      if (draftRef.current) {
        onStatusChanged?.(draftRef.current, nextStatus);
      }
    } finally {
      setCourtesyModalSaving(false);
    }
  };

  const handleConfirmKoDiagnostic = async (
    chargeDiagnosis: boolean,
    diagnosticFeeAmount: number
  ) => {
    if (!draft || !pendingKoStatus) return;
    const nextStatus = pendingKoStatus;
    setKoModalSaving(true);
    try {
      if (
        shouldClearUrgentOnStatusChange(draft.statusId, nextStatus, settings.statuses) &&
        isRepairDeliveryOverdue(draft, todayIso)
      ) {
        manuallyDismissedOverdueRef.current.add(draft.id);
      }
      updateDraft(
        (prev) =>
          applyKoDiagnosticFeeToRepair(
            prev,
            nextStatus,
            chargeDiagnosis,
            diagnosticFeeAmount,
            {
              statuses: settings.statuses,
              operatorName,
            }
          ),
        { skipAutoSave: true }
      );
      await performSave(false);
      setPendingKoStatus(null);
      if (draftRef.current) {
        onStatusChanged?.(draftRef.current, nextStatus);
      }
    } finally {
      setKoModalSaving(false);
    }
  };

  const sheetTabs: { id: BoxNumber; code: string; label: string; shortLabel: string }[] = [
    { id: 1, code: '01', label: 'Accettazione e dati cliente', shortLabel: 'Accett. e cliente' },
    { id: 2, code: '02', label: 'Dati del dispositivo', shortLabel: 'Dispositivo' },
    { id: 3, code: '03', label: 'Descrizione del guasto', shortLabel: 'Guasto' },
    { id: 4, code: '04', label: 'Riparazione e ricambi', shortLabel: 'Riparazione' },
    { id: 5, code: '05', label: 'Firma Cliente', shortLabel: 'Firma cliente' },
    { id: 6, code: '06', label: 'Allegati', shortLabel: 'Allegati' },
    { id: 7, code: '07', label: 'Scheda sintetica', shortLabel: 'Sintetica' },
  ];
  const showHistoryTab = Boolean(draft && !isReserving);
  const currentNumericIdx =
    typeof activeTab === 'number'
      ? sheetTabs.findIndex((t) => t.id === activeTab)
      : -1;
  const prevTab = currentNumericIdx > 0 ? sheetTabs[currentNumericIdx - 1] : null;
  const nextTab =
    currentNumericIdx >= 0 && currentNumericIdx < sheetTabs.length - 1
      ? sheetTabs[currentNumericIdx + 1]
      : null;

  const handleSelectSheetTab = (next: RepairSheetTab) => {
    setActiveTab(next);
  };

  return (
    <div
      data-testid="repair-detail-section"
      data-repair-form="true"
      className="w-full space-y-4"
    >
      {/* Always-visible sticky header summary, action bar, and fixed box tabs */}
      <div
        data-testid="repair-summary-bar"
        className="sticky top-[var(--app-topbar-h)] z-20 -mx-3 space-y-2 bg-slate-50/95 dark:bg-slate-950/95 px-3 py-2 backdrop-blur-sm sm:-mx-4 sm:px-4 lg:-mx-5 lg:px-5 no-print"
      >
        <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-2.5 shadow-sm">
              <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  data-testid="repair-detail-back-btn"
                  onClick={onBack}
                  title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna allo step precedente'}
                  className="inline-flex h-9 w-fit items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-2 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Indietro</span>
                </button>

                <span
                  aria-hidden="true"
                  className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700"
                />

                <button
                  type="button"
                  data-testid="repair-delete-btn"
                  disabled={actionsDisabled}
                  onClick={() => {
                    if (draft) onDeleteRepair(draft);
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-2 text-xs font-medium text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Elimina</span>
                </button>

                <button
                  type="button"
                  data-testid="repair-duplicate-btn"
                  disabled={actionsDisabled}
                  title="Crea una copia completa di tutti i riquadri con data di accettazione odierna"
                  onClick={() => {
                    if (draft) onDuplicateRepair(draft);
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 transition-colors hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Duplica scheda</span>
                </button>

                <button
                  type="button"
                  disabled={actionsDisabled || directPrintingMode !== null}
                  onClick={() => {
                    if (draft) {
                      void handleTriggerConfiguredPrint('accettazione');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {directPrintingMode === 'accettazione'
                      ? 'Stampa in corso...'
                      : 'Ricevuta accettazione'}
                  </span>
                </button>

                <button
                  id="rep-print-delivery-btn"
                  type="button"
                  disabled={!canPrintDeliveryReceipt || directPrintingMode !== null}
                  title={
                    !isRepairSectionEnabled
                      ? 'Abilita il riquadro 4 con il tasto Ripara per sbloccare la stampa'
                      : repairBilling.totalQuantity < 1
                        ? 'Inserisci almeno 1 quantità nella lista ricambi per stampare la ricevuta di consegna'
                        : 'Ricevuta di consegna'
                  }
                  onClick={() => {
                    if (canPrintDeliveryReceipt && draft) {
                      void handleTriggerConfiguredPrint('consegna');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <FileCheck className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>
                    {directPrintingMode === 'consegna'
                      ? 'Stampa in corso...'
                      : 'Ricevuta di consegna'}
                  </span>
                </button>
              </div>

              {/* Stato riparazione (tendina) + Sollecita + Ordina ricambio + Invia comunicazione */}
              <div
                data-testid="repair-status-buttons"
                className="flex w-full flex-wrap items-center justify-center gap-2 pt-0.5"
              >
                {orderedStatuses.length > 0 && (
                  <>
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Stato riparazione:
                    </span>
                    <QuickStatusBadgeMenu
                      repairId={draft?.id || 'draft-status'}
                      ticketNumber={draft?.ticketNumber || 'Nuova scheda'}
                      currentStatusId={draft?.statusId || orderedStatuses[0].id}
                      statuses={orderedStatuses}
                      isOpen={statusMenuOpen}
                      isUpdating={false}
                      disabled={actionsDisabled}
                      size="md"
                      allowReselect
                      triggerTestId="repair-status-dropdown-btn"
                      onToggleOpen={(id) => setStatusMenuOpen(Boolean(id))}
                      onSelectStatus={(st) => handleHeaderStatusClick(st)}
                    />
                  </>
                )}

                {draft && (() => {
                  const currentStatusObj =
                    settings.statuses.find((s) => s.id === draft.statusId) ?? draft.statusId;
                  const overdue =
                    !isSollecitoClearingStatus(currentStatusObj) &&
                    isRepairDeliveryOverdue(draft, todayIso);
                  const urgentActive =
                    Boolean(draft.urgent) ||
                    (overdue && !manuallyDismissedOverdueRef.current.has(draft.id));
                  return (
                    <button
                      type="button"
                      data-testid="repair-detail-sollecita-btn"
                      aria-pressed={urgentActive}
                      disabled={actionsDisabled || togglingUrgent}
                      title={
                        urgentActive
                          ? overdue
                            ? 'Sollecito attivo automaticamente (consegna prevista scaduta) · Clicca per disattivare'
                            : 'Riparazione sollecitata dal cliente · Clicca per disattivare'
                          : 'Clicca per segnalare un sollecito del cliente'
                      }
                      onClick={() => void handleToggleDetailUrgent()}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold tracking-tight transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                        urgentActive
                          ? 'sollecita-flash'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100'
                      }`}
                    >
                      <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Sollecita</span>
                    </button>
                  );
                })()}

                {draft && deliveredStatus && (
                  <button
                    type="button"
                    data-testid="repair-detail-consegna-btn"
                    disabled={actionsDisabled || deliveringHandover || isAlreadyDelivered}
                    title={
                      isAlreadyDelivered
                        ? 'Scheda già in stato Consegnato'
                        : shouldPrintDeliveryReceiptOnHandover(draft)
                          ? 'Stampa ricevuta di consegna e imposta lo stato su Consegnato'
                          : 'Totale 0,00 €: imposta direttamente lo stato su Consegnato'
                    }
                    onClick={() => void handleConsegnaClick()}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold tracking-tight transition-colors disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                      isAlreadyDelivered
                        ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-700/75 dark:text-emerald-300/75 opacity-70'
                        : 'border-blue-600 dark:border-blue-500 bg-blue-600 dark:bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-500 disabled:opacity-50'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{deliveringHandover ? 'Consegna...' : 'Consegna'}</span>
                  </button>
                )}

                {onSaveSpare && (() => {
                  const linkedSparesCount = draft
                    ? spares.filter(
                        (s) =>
                          (s.linkedTicketNumber || '').trim().toLowerCase() ===
                          draft.ticketNumber.trim().toLowerCase()
                      ).length
                    : 0;
                  return (
                    <button
                      type="button"
                      data-testid="repair-order-spare-btn"
                      disabled={actionsDisabled}
                      title="Inserisci un ricambio in Ordini ricambi e accessori collegato a questa scheda"
                      onClick={() => setShowOrderSpareModal(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/45 px-3 text-xs font-semibold text-amber-800 dark:text-amber-300 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <ShoppingCart
                        className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <span>Ordina ricambio</span>
                      {linkedSparesCount > 0 && (
                        <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-amber-600 px-1 font-mono text-[10px] font-bold text-white">
                          {linkedSparesCount}
                        </span>
                      )}
                    </button>
                  );
                })()}

                <button
                  type="button"
                  data-testid="open-whatsapp-btn"
                  disabled={actionsDisabled}
                  onClick={() => setShowWhatsAppModal(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <WhatsAppIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Invia comunicazione</span>
                </button>
              </div>
            </div>
      </div>

      {directPrintToast && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/55 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-200 no-print"
        >
          <span className="inline-flex items-center gap-2">
            <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{directPrintToast}</span>
          </span>
          <button
            type="button"
            onClick={() => setDirectPrintToast('')}
            aria-label="Chiudi avviso stampa"
            className="rounded-md p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {reserveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-5 py-4 text-sm text-red-700 dark:text-red-300 no-print"
        >
          <span className="font-medium">{reserveError}</span>
          <button
            type="button"
            onClick={onRetryReserve}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-300 dark:border-red-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Riprova prenotazione</span>
          </button>
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-5 py-3.5 text-sm font-medium text-red-700 dark:text-red-300 no-print"
        >
          {validationError}
        </div>
      )}

      {/* Layout verticale: riquadri compatti (solo primo rigo) a sinistra + contenuto riquadro selezionato a destra */}
      <div
        data-testid="repair-split-workspace"
        className="flex flex-col gap-4 lg:flex-row lg:items-start no-print"
      >
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Riquadri scheda di riparazione"
          data-testid="repair-boxes-overview"
          className="flex w-full shrink-0 flex-col gap-1.5 lg:sticky lg:top-[calc(var(--app-topbar-h)+118px)] lg:w-[228px] xl:w-[244px]"
        >
          {sheetTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const isComplete = tabCompletion[tab.id];
            const hasError = tabHasError[tab.id];
            return (
              <button
                key={tab.id}
                id={`repair-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`repair-panel-${tab.id}`}
                data-testid={`repair-box-card-${tab.id}`}
                data-box-complete={isComplete ? 'true' : 'false'}
                onClick={() => handleSelectSheetTab(tab.id)}
                className={`group flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  isActive
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                    : hasError
                      ? 'border-red-300 dark:border-red-800 bg-red-50/80 dark:bg-red-950/35 text-slate-900 dark:text-slate-100 hover:border-red-400'
                      : isComplete
                        ? 'border-sky-300 dark:border-sky-700 bg-sky-100/90 dark:bg-sky-950/50 text-slate-900 dark:text-slate-100 hover:border-sky-400 dark:hover:border-sky-600 hover:bg-sky-200/75 dark:hover:bg-sky-950/70'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-200/80 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex min-w-0 items-baseline gap-2">
                  <span
                    className={`shrink-0 font-mono text-xs font-bold tabular-nums ${
                      isActive ? 'text-white/95' : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tab.code}
                  </span>
                  <span
                    className={`truncate text-xs font-semibold leading-tight ${
                      isActive ? 'text-white' : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </span>
                </div>
                {hasError ? (
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isActive ? 'bg-red-200' : 'bg-red-500'
                    }`}
                    aria-label="Campi obbligatori mancanti"
                  />
                ) : isComplete ? (
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}

          {showHistoryTab && (
            <button
              id="repair-tab-history"
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              aria-controls="repair-panel-history"
              data-testid="repair-box-card-history"
              onClick={() => handleSelectSheetTab('history')}
              className={`group flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                activeTab === 'history'
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-200/80 dark:hover:bg-slate-800'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <History
                  className={`h-3.5 w-3.5 shrink-0 ${
                    activeTab === 'history' ? 'text-white' : 'text-slate-800 dark:text-slate-100'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`truncate text-xs font-semibold leading-tight ${
                    activeTab === 'history' ? 'text-white' : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  Cronologia operazioni
                </span>
              </div>
            </button>
          )}
        </div>

        {/* Contenuto del riquadro selezionato (tutto lo spazio alla destra dei riquadri) */}
        <div
          data-testid="repair-active-box-container"
          onKeyDown={handleAcceptanceFormKeyDown}
          className="min-w-0 flex-1 space-y-3"
        >

              <div
                data-testid="repair-active-sheet"
                data-preserve-surface={activeTab === 7 && draft && !isReserving ? 'true' : undefined}
                style={
                  activeTab === 7 && draft && !isReserving
                    ? {
                        borderColor: `${activeSummaryStatusColor}55`,
                        backgroundImage: `linear-gradient(${activeSummaryStatusColor}24, ${activeSummaryStatusColor}24)`,
                      }
                    : undefined
                }
                className={`flex flex-col rounded-xl border p-5 sm:p-7 shadow-xs transition-colors ${
                  activeTab === 4 && !isRepairSectionEnabled
                    ? 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
        {/* Riquadro 1: Accettazione e dati cliente (Dati cliente in alto + Riferimento accettazione sotto) */}
        {activeTab === 1 && (
        <section
          id="repair-panel-1"
          role="tabpanel"
          aria-labelledby="repair-tab-1"
          data-box-section="1"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                01
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-1-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Accettazione e dati cliente
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {draft && !isReserving && (
                <button
                  type="button"
                  aria-expanded={showDirectoryList}
                  aria-controls="rep-customer-directory-panel"
                  onClick={() => setShowDirectoryList((prev) => !prev)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Rubrica clienti ({customers.length})</span>
                  {liveCustomerMatches.length > 0 && (
                    <span className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-200">
                      {liveCustomerMatches.length} {liveCustomerMatches.length === 1 ? 'trovato' : 'trovati'}
                    </span>
                  )}
                  {showDirectoryList ? (
                    <ChevronUp className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Parte superiore: Dati cliente */}
          <div className="mt-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Dati cliente
            </h4>
          </div>

          {isReserving || !draft ? (
            <div className="mt-3.5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-pulse" aria-busy="true">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx}>
                  <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
              ))}
              <div className="sm:col-span-2">
                <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
              <div className="sm:col-span-2">
                <div className="h-4 w-16 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-16 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
            </div>
          ) : (
            <div className="mt-3.5 space-y-4">
              {/* Selectable customer list from Rubrica */}
              {showDirectoryList && (
                <div
                  id="rep-customer-directory-panel"
                  className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/40 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor="rep-customer-directory-search"
                        className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Seleziona un cliente già presente in rubrica
                      </label>
                      {liveCustomerMatches.length > 0 && (
                        <span
                          data-testid="directory-live-match-badge"
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-100/90 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200"
                        >
                          <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {liveCustomerMatches.length === 1
                              ? '1 cliente esistente evidenziato'
                              : `${liveCustomerMatches.length} clienti esistenti evidenziati`}
                          </span>
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {sortedFilteredCustomers.length} di {customers.length}
                    </span>
                  </div>

                  {customers.length === 0 ? (
                    <p className="rounded-md border border-dashed border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                      Nessun cliente ancora presente in rubrica. Compila i campi qui sotto per crearne uno nuovo.
                    </p>
                  ) : (
                    <>
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                          aria-hidden="true"
                        />
                        <input
                          id="rep-customer-directory-search"
                          type="search"
                          value={directoryQuery}
                          onChange={(e) => setDirectoryQuery(e.target.value)}
                          placeholder="Cerca per cognome, nome, cellulare o e-mail..."
                          className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 pl-8 pr-8 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                        />
                        {directoryQuery && (
                          <button
                            type="button"
                            aria-label="Cancella ricerca rubrica"
                            onClick={() => setDirectoryQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <div
                        ref={directoryListRef}
                        role="listbox"
                        aria-label="Lista clienti in rubrica"
                        className="relative max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        {sortedFilteredCustomers.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                            Nessun cliente trovato per «{directoryQuery.trim()}».
                          </div>
                        ) : (
                          sortedFilteredCustomers.map((customer) => {
                            const isSelected = draft.customerId === customer.id;
                            const isLiveMatch = !isSelected && liveCustomerMatchIds.has(customer.id);
                            const hasName = Boolean(customer.lastName || customer.firstName);
                            return (
                              <button
                                key={customer.id}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                data-customer-id={customer.id}
                                data-customer-match={isLiveMatch ? 'true' : undefined}
                                onClick={() => handleSelectCustomerFromDirectory(customer.id)}
                                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                                  isSelected
                                    ? 'bg-sky-50/90 dark:bg-sky-950/40'
                                    : isLiveMatch
                                      ? 'border-l-4 border-l-amber-500 bg-amber-50/95 dark:bg-amber-950/45 ring-1 ring-inset ring-amber-300/70 dark:ring-amber-700/60 hover:bg-amber-100/80 dark:hover:bg-amber-900/50'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`truncate text-[13px] font-semibold ${
                                        isSelected
                                          ? 'text-[var(--app-accent)]'
                                          : isLiveMatch
                                            ? 'text-amber-950 dark:text-amber-100'
                                            : 'text-slate-900 dark:text-slate-100'
                                      }`}
                                    >
                                      {!hasName ? (
                                        'Cliente senza nome'
                                      ) : isLiveMatch ? (
                                        <>
                                          {customer.lastName &&
                                            renderHighlightedMatch(
                                              customer.lastName,
                                              draft.customerLastName
                                            )}
                                          {customer.lastName && customer.firstName ? ' ' : ''}
                                          {customer.firstName &&
                                            renderHighlightedMatch(
                                              customer.firstName,
                                              draft.customerFirstName
                                            )}
                                        </>
                                      ) : (
                                        `${customer.lastName || ''} ${customer.firstName || ''}`.trim()
                                      )}
                                    </span>
                                    {isLiveMatch && (
                                      <span className="inline-flex items-center rounded bg-amber-200/90 dark:bg-amber-800/70 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-100">
                                        Già presente
                                      </span>
                                    )}
                                  </div>
                                  {customer.email && (
                                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                      {customer.email}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                    {customer.phone || '—'}
                                  </span>
                                  {isSelected ? (
                                    <Check
                                      className="h-4 w-4 text-[var(--app-accent)] shrink-0"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        isLiveMatch
                                          ? 'text-amber-800 dark:text-amber-300'
                                          : 'text-[var(--app-accent)]'
                                      }`}
                                    >
                                      Richiama
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Active recalled customer indicator */}
              {linkedCustomer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-200">
                    <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Cliente richiamato dalla rubrica:{' '}
                      <strong className="font-semibold">
                        {linkedCustomer.lastName} {linkedCustomer.firstName}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleUnlinkAndResetCustomer}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 transition-colors hover:bg-emerald-50 dark:hover:bg-emerald-950 whitespace-nowrap"
                  >
                    <UserX className="h-3 w-3" aria-hidden="true" />
                    <span>Nuovo cliente</span>
                  </button>
                </div>
              )}

              {/* 6 customer form fields: 4-col identity/phone row + 2-col email/notes row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. Cognome (obbligatorio) */}
                <div>
                  <label
                    htmlFor="rep-lastName"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Cognome <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="rep-lastName"
                      type="text"
                      required
                      autoComplete="off"
                      role="combobox"
                      aria-autocomplete="list"
                      aria-expanded={
                        activeNameSuggestField === 'customerLastName' &&
                        liveCustomerMatches.length > 0
                      }
                      aria-controls="rep-lastName-suggestions"
                      aria-required="true"
                      aria-invalid={isFieldInvalid('customerLastName')}
                      value={draft.customerLastName}
                      onFocus={() => {
                        if (liveCustomerMatches.length > 0) {
                          setActiveNameSuggestField('customerLastName');
                          setNameSuggestActiveIndex(-1);
                        }
                      }}
                      onBlur={() => handleNameFieldBlur('customerLastName')}
                      onKeyDown={(e) => handleNameFieldKeyDown(e, 'customerLastName')}
                      onChange={(e) => handleNameFieldChange('customerLastName', e.target.value)}
                      placeholder="es. Bellini"
                      className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                        isFieldInvalid('customerLastName')
                          ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                      }`}
                    />
                    {activeNameSuggestField === 'customerLastName' &&
                      liveCustomerMatches.length > 0 && (
                        <div
                          id="rep-lastName-suggestions"
                          data-testid="customer-name-suggestions"
                          role="listbox"
                          aria-label="Clienti esistenti suggeriti per cognome"
                          className="absolute left-0 right-0 sm:min-w-[300px] top-full z-30 mt-1 overflow-hidden rounded-lg border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-900 shadow-lg"
                        >
                          <div className="flex items-center justify-between border-b border-amber-100 dark:border-amber-900/50 bg-amber-50/90 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                            <span className="inline-flex items-center gap-1">
                              <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>
                                {liveCustomerMatches.length === 1
                                  ? 'Cliente già presente in rubrica'
                                  : `${liveCustomerMatches.length} clienti già presenti in rubrica`}
                              </span>
                            </span>
                          </div>
                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                            {liveCustomerMatches.map((cust, idx) => (
                              <button
                                key={cust.id}
                                type="button"
                                role="option"
                                aria-selected={idx === nameSuggestActiveIndex}
                                data-suggestion-customer-id={cust.id}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSelectCustomerFromDirectory(cust.id)}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                  idx === nameSuggestActiveIndex
                                    ? 'bg-amber-50 dark:bg-amber-950/60'
                                    : 'hover:bg-amber-50/70 dark:hover:bg-amber-950/40'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                    {renderHighlightedMatch(
                                      cust.lastName || '',
                                      draft.customerLastName
                                    )}{' '}
                                    {renderHighlightedMatch(
                                      cust.firstName || '',
                                      draft.customerFirstName
                                    )}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {cust.phone || 'Nessun cellulare'}
                                    {cust.email ? ` · ${cust.email}` : ''}
                                  </p>
                                </div>
                                <span className="shrink-0 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Richiama
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                  {isFieldInvalid('customerLastName') && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      Campo obbligatorio
                    </p>
                  )}
                </div>

                {/* 2. Nome (obbligatorio) */}
                <div>
                  <label
                    htmlFor="rep-firstName"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nome <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="rep-firstName"
                      type="text"
                      required
                      autoComplete="off"
                      role="combobox"
                      aria-autocomplete="list"
                      aria-expanded={
                        activeNameSuggestField === 'customerFirstName' &&
                        liveCustomerMatches.length > 0
                      }
                      aria-controls="rep-firstName-suggestions"
                      aria-required="true"
                      aria-invalid={isFieldInvalid('customerFirstName')}
                      value={draft.customerFirstName}
                      onFocus={() => {
                        if (liveCustomerMatches.length > 0) {
                          setActiveNameSuggestField('customerFirstName');
                          setNameSuggestActiveIndex(-1);
                        }
                      }}
                      onBlur={() => handleNameFieldBlur('customerFirstName')}
                      onKeyDown={(e) => handleNameFieldKeyDown(e, 'customerFirstName')}
                      onChange={(e) => handleNameFieldChange('customerFirstName', e.target.value)}
                      placeholder="es. Marco"
                      className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                        isFieldInvalid('customerFirstName')
                          ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                      }`}
                    />
                    {activeNameSuggestField === 'customerFirstName' &&
                      liveCustomerMatches.length > 0 && (
                        <div
                          id="rep-firstName-suggestions"
                          data-testid="customer-name-suggestions"
                          role="listbox"
                          aria-label="Clienti esistenti suggeriti per nome"
                          className="absolute left-0 right-0 sm:min-w-[300px] top-full z-30 mt-1 overflow-hidden rounded-lg border border-amber-300 dark:border-amber-700/80 bg-white dark:bg-slate-900 shadow-lg"
                        >
                          <div className="flex items-center justify-between border-b border-amber-100 dark:border-amber-900/50 bg-amber-50/90 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                            <span className="inline-flex items-center gap-1">
                              <UserCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>
                                {liveCustomerMatches.length === 1
                                  ? 'Cliente già presente in rubrica'
                                  : `${liveCustomerMatches.length} clienti già presenti in rubrica`}
                              </span>
                            </span>
                          </div>
                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                            {liveCustomerMatches.map((cust, idx) => (
                              <button
                                key={cust.id}
                                type="button"
                                role="option"
                                aria-selected={idx === nameSuggestActiveIndex}
                                data-suggestion-customer-id={cust.id}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => handleSelectCustomerFromDirectory(cust.id)}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                  idx === nameSuggestActiveIndex
                                    ? 'bg-amber-50 dark:bg-amber-950/60'
                                    : 'hover:bg-amber-50/70 dark:hover:bg-amber-950/40'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                                    {renderHighlightedMatch(
                                      cust.lastName || '',
                                      draft.customerLastName
                                    )}{' '}
                                    {renderHighlightedMatch(
                                      cust.firstName || '',
                                      draft.customerFirstName
                                    )}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {cust.phone || 'Nessun cellulare'}
                                    {cust.email ? ` · ${cust.email}` : ''}
                                  </p>
                                </div>
                                <span className="shrink-0 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  Richiama
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                  {isFieldInvalid('customerFirstName') && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      Campo obbligatorio
                    </p>
                  )}
                </div>

                {/* 3. Cellulare (obbligatorio) */}
                <div>
                  <label
                    htmlFor="rep-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Cellulare <span className="text-red-600 dark:text-red-400">*</span>
                  </label>
                  <input
                    id="rep-phone"
                    type="tel"
                    required
                    aria-required="true"
                    aria-invalid={isFieldInvalid('customerPhone')}
                    value={draft.customerPhone}
                    onBlur={() => markFieldTouched('customerPhone')}
                    onChange={(e) => updateDraft((p) => ({ ...p, customerPhone: e.target.value }))}
                    placeholder="es. 333 1234567"
                    className={`mt-1.5 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                      isFieldInvalid('customerPhone')
                        ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                    }`}
                  />
                  {isFieldInvalid('customerPhone') && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      Campo obbligatorio
                    </p>
                  )}
                </div>

                {/* 4. Telefono 2 */}
                <div>
                  <label
                    htmlFor="rep-phone2"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Telefono 2
                  </label>
                  <input
                    id="rep-phone2"
                    type="tel"
                    value={draft.customerPhone2 || ''}
                    onChange={(e) => updateDraft((p) => ({ ...p, customerPhone2: e.target.value }))}
                    placeholder="Recapito alternativo (opzionale)"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />
                </div>

                {/* 5. e-mail */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="rep-email"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    e-mail
                  </label>
                  <input
                    id="rep-email"
                    type="email"
                    aria-invalid={isEmailInvalid}
                    value={draft.customerEmail}
                    onBlur={() => setEmailTouched(true)}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        customerEmail: e.target.value.toLocaleLowerCase('it-IT'),
                      }))
                    }
                    placeholder="es. nome@dominio.it"
                    className={`mt-1.5 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                      isEmailInvalid
                        ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                    }`}
                  />
                  {isEmailInvalid && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      Formato e-mail non valido: usa la forma nome@dominio.it
                    </p>
                  )}
                </div>

                {/* 6. note */}
                <div className="sm:col-span-2">
                  <label
                    htmlFor="rep-customer-notes"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Note
                  </label>
                  <textarea
                    id="rep-customer-notes"
                    rows={2}
                    value={draft.customerNotes || ''}
                    onChange={(e) => updateDraft((p) => ({ ...p, customerNotes: e.target.value }))}
                    placeholder="Preferenze di contatto, orari di reperibilità, fatturazione o altre note sul cliente..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Parte inferiore: Riferimento accettazione (senza barcode, mantenuto in stampa) */}
          <div
            data-testid="acceptance-reference-subpanel"
            className="mt-5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/35 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-700/70">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Riferimento accettazione
              </h4>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Non editabile</span>
              </span>
            </div>

            {isReserving || !draft ? (
              <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2 animate-pulse" aria-busy="true">
                <div>
                  <div className="h-4 w-52 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-11 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
                <div>
                  <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-11 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
              </div>
            ) : (
              <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Campo 1: Numero progressivo di riparazione */}
                <div>
                  <label
                    htmlFor="rep-ticket-number"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <Hash className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                    <span>Numero progressivo di riparazione</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="rep-ticket-number"
                      type="text"
                      value={draft.ticketNumber}
                      readOnly
                      aria-readonly="true"
                      className="h-[44px] w-full cursor-not-allowed select-all rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 pl-3.5 pr-10 font-mono text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100 focus:border-slate-300 dark:focus:border-slate-600 focus:outline-none"
                    />
                    <Lock
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Progressivo annuale automatico (formato 1-{currentYear}), valido fino al 31 dicembre · Riparte da 1 il 1° gennaio.
                  </p>
                </div>

                {/* Campo 2: Data e ora accettazione */}
                <div>
                  <label
                    htmlFor="rep-acceptance-datetime"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <CalendarClock
                      className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <span>Data e ora accettazione</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="rep-acceptance-datetime"
                      type="text"
                      value={formattedDateTime}
                      readOnly
                      aria-readonly="true"
                      className="h-[44px] w-full cursor-not-allowed select-all rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 pl-3.5 pr-10 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-slate-300 dark:focus:border-slate-600 focus:outline-none"
                    />
                    <Lock
                      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Inserita automaticamente all’apertura della scheda · Non modificabile.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
        )}

        {/* Riquadro 2: Dati del dispositivo */}
        {activeTab === 2 && (
        <section
          id="repair-panel-2"
          role="tabpanel"
          aria-labelledby="repair-tab-2"
          data-box-section="2"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                02
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-2-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Dati del dispositivo
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {draft && !isReserving && (
                <button
                  type="button"
                  onClick={() => setShowManageBrands(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Gestisci marche</span>
                </button>
              )}
            </div>
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 space-y-5 animate-pulse" aria-busy="true">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch">
                <div className="flex flex-col justify-between gap-4">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx}>
                      <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-4">
                  <div>
                    <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                  </div>
                  <div>
                    <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                  </div>
                  <div className="lg:mt-auto">
                    <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="mt-2 h-52 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                  </div>
                </div>
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-24 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {/* Two bottom-aligned columns on desktop:
                  Left: Tipologia dispositivo, Marca, Modello, IMEI/Seriale
                  Right: Accessori consegnati, PIN/Password, Segno di sblocco */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch">
                {/* Colonna sinistra: Tipologia, Marca, Modello, IMEI */}
                <div className="flex flex-col justify-between gap-4">
                  {/* 1. Tipologia dispositivo (obbligatorio) */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rep-device-type"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Tipologia dispositivo <span className="text-red-600 dark:text-red-400">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowManageDeviceTypes(true)}
                        className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                      >
                        Modifica elenco suggerimenti
                      </button>
                    </div>

                    <div className="relative mt-1.5">
                      <input
                        id="rep-device-type"
                        type="text"
                        required
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={showDeviceTypeAutocomplete}
                        aria-controls="rep-device-type-suggestions-listbox"
                        aria-required="true"
                        aria-invalid={isFieldInvalid('deviceType')}
                        value={draft.deviceType || ''}
                        onFocus={() => {
                          deviceTypeFocusRef.current = draft.deviceType || '';
                          if (
                            (draft.deviceType || '').trim().length > 0 ||
                            visibleSuggestedDeviceTypes.length === 0
                          ) {
                            setDeviceTypeDropdownOpen(true);
                            setDeviceTypeActiveIndex(-1);
                          }
                        }}
                        onBlur={() => {
                          markFieldTouched('deviceType');
                          setDeviceTypeDropdownOpen(false);
                          setDeviceTypeActiveIndex(-1);
                          const currentVal = (draft.deviceType || '').trim();
                          if (currentVal && currentVal !== deviceTypeFocusRef.current.trim()) {
                            promptAddPresetIfMissing({
                              key: 'deviceTypes',
                              value: currentVal,
                            });
                          }
                        }}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          updateDraft((p) => ({ ...p, deviceType: nextValue }));
                          setDeviceTypeDropdownOpen(nextValue.trim().length > 0);
                          setDeviceTypeActiveIndex(-1);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (!deviceTypeDropdownOpen) {
                              setDeviceTypeDropdownOpen(true);
                              setDeviceTypeActiveIndex(
                                deviceTypeAutocompleteMatches.length > 0 ? 0 : -1
                              );
                            } else if (deviceTypeAutocompleteMatches.length > 0) {
                              setDeviceTypeActiveIndex((prev) =>
                                prev < deviceTypeAutocompleteMatches.length - 1 ? prev + 1 : 0
                              );
                            }
                          } else if (e.key === 'ArrowUp' && showDeviceTypeAutocomplete) {
                            e.preventDefault();
                            setDeviceTypeActiveIndex((prev) =>
                              prev > 0 ? prev - 1 : deviceTypeAutocompleteMatches.length - 1
                            );
                          } else if (e.key === 'Enter' && showDeviceTypeAutocomplete) {
                            const targetIndex = deviceTypeActiveIndex >= 0 ? deviceTypeActiveIndex : 0;
                            const chosen = deviceTypeAutocompleteMatches[targetIndex];
                            if (chosen) {
                              e.preventDefault();
                              handleSelectDeviceTypeSuggestion(chosen);
                              focusNextRequiredField(e.currentTarget, {
                                'rep-device-type': chosen,
                              });
                            }
                          } else if (e.key === 'Escape' && deviceTypeDropdownOpen) {
                            e.preventDefault();
                            setDeviceTypeDropdownOpen(false);
                            setDeviceTypeActiveIndex(-1);
                          }
                        }}
                        placeholder="es. SMARTPHONE, TABLET..."
                        className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                          isFieldInvalid('deviceType')
                            ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                            : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                        }`}
                      />

                      {showDeviceTypeAutocomplete && (
                        <ul
                          id="rep-device-type-suggestions-listbox"
                          role="listbox"
                          aria-label="Suggerimenti tipologie salvate"
                          className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                        >
                          {deviceTypeAutocompleteMatches.map((typeOption, idx) => {
                            const isHighlighted = idx === deviceTypeActiveIndex;
                            const isHiddenInCard = hiddenDeviceTypeSet.has(typeOption);
                            return (
                              <li key={typeOption} role="option" aria-selected={isHighlighted}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleSelectDeviceTypeSuggestion(typeOption)}
                                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                    isHighlighted
                                      ? 'bg-sky-50 dark:bg-sky-950/50 text-[var(--app-accent)]'
                                      : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                                  }`}
                                >
                                  <span className="font-semibold">{typeOption}</span>
                                  {isHiddenInCard && (
                                    <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                      Nascosta in scheda
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    {isFieldInvalid('deviceType') && (
                      <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                        Campo obbligatorio
                      </p>
                    )}

                    {visibleSuggestedDeviceTypes.length > 0 ? (
                      <div
                        role="group"
                        aria-label="Tipologie suggerite"
                        className="mt-2 flex flex-wrap gap-1.5"
                      >
                        {visibleSuggestedDeviceTypes.map((typeOption) => {
                          const isActive =
                            (draft.deviceType || '').trim().toLocaleUpperCase('it-IT') === typeOption;
                          return (
                            <button
                              key={typeOption}
                              type="button"
                              onClick={() => handleSelectDeviceTypeSuggestion(typeOption)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                isActive
                                  ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              {typeOption}
                            </button>
                          );
                        })}
                      </div>
                    ) : allSavedDeviceTypes.length > 0 ? (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Tutte le tipologie salvate sono nascoste dai suggerimenti rapidi · Digita nel campo sopra per richiamarle.
                      </p>
                    ) : null}
                  </div>

                  {/* 2. Marca (obbligatorio) */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rep-brand"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        Marca <span className="text-red-600 dark:text-red-400">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowManageBrands(true)}
                        className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                      >
                        Modifica elenco suggerimenti
                      </button>
                    </div>

                    <div className="relative mt-1.5">
                      <input
                        id="rep-brand"
                        type="text"
                        required
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={showBrandAutocomplete}
                        aria-controls="rep-brand-suggestions-listbox"
                        aria-required="true"
                        aria-invalid={isFieldInvalid('brand')}
                        value={draft.brand}
                        onFocus={() => {
                          brandFocusRef.current = draft.brand;
                          if (draft.brand.trim().length > 0 || visibleSuggestedBrands.length === 0) {
                            setBrandDropdownOpen(true);
                            setBrandActiveIndex(-1);
                          }
                        }}
                        onBlur={() => {
                          markFieldTouched('brand');
                          setBrandDropdownOpen(false);
                          setBrandActiveIndex(-1);
                          const currentVal = draft.brand.trim();
                          if (currentVal && currentVal !== brandFocusRef.current.trim()) {
                            promptAddPresetIfMissing({
                              key: 'deviceBrands',
                              value: currentVal,
                            });
                          }
                        }}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          updateDraft((p) => ({ ...p, brand: nextValue }));
                          setBrandDropdownOpen(nextValue.trim().length > 0);
                          setBrandActiveIndex(-1);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (!brandDropdownOpen) {
                              setBrandDropdownOpen(true);
                              setBrandActiveIndex(brandAutocompleteMatches.length > 0 ? 0 : -1);
                            } else if (brandAutocompleteMatches.length > 0) {
                              setBrandActiveIndex((prev) =>
                                prev < brandAutocompleteMatches.length - 1 ? prev + 1 : 0
                              );
                            }
                          } else if (e.key === 'ArrowUp' && showBrandAutocomplete) {
                            e.preventDefault();
                            setBrandActiveIndex((prev) =>
                              prev > 0 ? prev - 1 : brandAutocompleteMatches.length - 1
                            );
                          } else if (e.key === 'Enter' && showBrandAutocomplete) {
                            const targetIndex = brandActiveIndex >= 0 ? brandActiveIndex : 0;
                            const chosen = brandAutocompleteMatches[targetIndex];
                            if (chosen) {
                              e.preventDefault();
                              handleSelectBrandSuggestion(chosen);
                              focusNextRequiredField(e.currentTarget, { 'rep-brand': chosen });
                            }
                          } else if (e.key === 'Escape' && brandDropdownOpen) {
                            e.preventDefault();
                            setBrandDropdownOpen(false);
                            setBrandActiveIndex(-1);
                          }
                        }}
                        placeholder="es. APPLE, SAMSUNG..."
                        className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                          isFieldInvalid('brand')
                            ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                            : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                        }`}
                      />

                      {showBrandAutocomplete && (
                        <ul
                          id="rep-brand-suggestions-listbox"
                          role="listbox"
                          aria-label="Suggerimenti marche salvate"
                          className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                        >
                          {brandAutocompleteMatches.map((brandOption, idx) => {
                            const isHighlighted = idx === brandActiveIndex;
                            const isHiddenInCard = hiddenBrandSet.has(brandOption);
                            return (
                              <li key={brandOption} role="option" aria-selected={isHighlighted}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleSelectBrandSuggestion(brandOption)}
                                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                    isHighlighted
                                      ? 'bg-sky-50 dark:bg-sky-950/50 text-[var(--app-accent)]'
                                      : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                                  }`}
                                >
                                  <span className="font-semibold">{brandOption}</span>
                                  {isHiddenInCard && (
                                    <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                      Nascosta in scheda
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    {isFieldInvalid('brand') && (
                      <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                        Campo obbligatorio
                      </p>
                    )}

                    {visibleSuggestedBrands.length > 0 ? (
                      <div
                        role="group"
                        aria-label="Marche suggerite"
                        className="mt-2 flex flex-wrap gap-1.5"
                      >
                        {visibleSuggestedBrands.map((brandOption) => {
                          const isActive =
                            draft.brand.trim().toLocaleUpperCase('it-IT') === brandOption;
                          return (
                            <button
                              key={brandOption}
                              type="button"
                              onClick={() => handleSelectBrandSuggestion(brandOption)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                isActive
                                  ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              {brandOption}
                            </button>
                          );
                        })}
                      </div>
                    ) : allSavedBrands.length > 0 ? (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Tutte le marche salvate sono nascoste dai suggerimenti rapidi · Digita nel campo sopra per richiamarle.
                      </p>
                    ) : null}
                  </div>

                  {/* 3. Modello (obbligatorio) */}
                  <div>
                    <label
                      htmlFor="rep-model"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Modello <span className="text-red-600 dark:text-red-400">*</span>
                    </label>
                    <input
                      id="rep-model"
                      type="text"
                      required
                      aria-required="true"
                      aria-invalid={isFieldInvalid('model')}
                      value={draft.model}
                      onBlur={() => markFieldTouched('model')}
                      onChange={(e) => updateDraft((p) => ({ ...p, model: e.target.value }))}
                      placeholder="es. IPHONE 15 PRO..."
                      className={`mt-1.5 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                        isFieldInvalid('model')
                          ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                      }`}
                    />
                    {isFieldInvalid('model') && (
                      <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                        Campo obbligatorio
                      </p>
                    )}
                  </div>

                  {/* 4. IMEI / Seriale (max 15 caratteri, obbligatorio per stato Consegnato) */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rep-imei"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        IMEI / Seriale <span className="text-red-500">*</span>
                      </label>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          draft.imeiOrSerial.length >= IMEI_MAX_LENGTH
                            ? 'font-semibold text-[var(--app-accent)]'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {draft.imeiOrSerial.length}/{IMEI_MAX_LENGTH}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id="rep-imei"
                        type="text"
                        aria-required="true"
                        aria-invalid={
                          imeiDeliveryError && !hasValidImeiOrSerialForDelivery(draft.imeiOrSerial)
                        }
                        maxLength={IMEI_MAX_LENGTH}
                        value={draft.imeiOrSerial}
                        onChange={(e) => {
                          const nextImei = sanitizeImeiOrSerial(e.target.value);
                          if (hasValidImeiOrSerialForDelivery(nextImei)) {
                            setImeiDeliveryError(false);
                            setValidationError((prev) =>
                              prev === DELIVERED_IMEI_REQUIRED_ERROR ? '' : prev
                            );
                          }
                          updateDraft((p) => ({
                            ...p,
                            imeiOrSerial: nextImei,
                          }));
                        }}
                        placeholder="Obbligatorio per consegna (max 15 caratteri)"
                        className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                          imeiDeliveryError && !hasValidImeiOrSerialForDelivery(draft.imeiOrSerial)
                            ? 'border-red-400 dark:border-red-500 focus:border-red-500 focus:ring-red-500/15'
                            : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                        }`}
                      />
                      {onSearchByImei && (
                        <button
                          type="button"
                          data-testid="detail-search-imei-btn"
                          disabled={!draft.imeiOrSerial.trim()}
                          aria-label="Cerca tutte le schede collegate a questo IMEI o Seriale"
                          title={
                            draft.imeiOrSerial.trim()
                              ? `Cerca tutte le schede collegate a ${draft.imeiOrSerial.trim()}`
                              : 'Inserisci un IMEI o Seriale per cercare le schede collegate'
                          }
                          onClick={() => {
                            const value = draft.imeiOrSerial.trim();
                            if (value) onSearchByImei(value);
                          }}
                          className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] hover:text-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                        >
                          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {imeiDeliveryError && !hasValidImeiOrSerialForDelivery(draft.imeiOrSerial) && (
                      <p
                        data-testid="rep-imei-required-error"
                        className="mt-1 text-xs font-medium text-red-600 dark:text-red-400"
                      >
                        Inserisci almeno 1 carattere per impostare lo stato su Consegnato
                      </p>
                    )}
                  </div>
                </div>

                {/* Colonna destra: Accessori consegnati, PIN/Password, Segno di sblocco */}
                <div className="flex flex-col gap-4">
                  {/* 5. Accessori consegnati */}
                  <div>
                    <label
                      htmlFor="rep-accessories"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Accessori consegnati
                    </label>
                    <input
                      id="rep-accessories"
                      type="text"
                      value={draft.deliveredAccessories || ''}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, deliveredAccessories: e.target.value }))
                      }
                      placeholder="es. COVER, SIM, CAVO..."
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>

                  {/* Flag Privacy codice di sblocco */}
                  <div>
                    <label
                      htmlFor="rep-unlock-privacy"
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors select-none ${
                        draft.unlockCodePrivacy
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 font-semibold text-amber-900 dark:text-amber-200'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <input
                        id="rep-unlock-privacy"
                        data-testid="flag-unlock-privacy"
                        type="checkbox"
                        checked={Boolean(draft.unlockCodePrivacy)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateDraft((p) => ({
                            ...p,
                            unlockCodePrivacy: checked,
                            ...(checked ? { unlockCode: '', unlockPattern: [] } : {}),
                          }));
                        }}
                        className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500"
                      />
                      <div className="min-w-0 leading-tight">
                        <span className="block font-semibold">Privacy</span>
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          Il cliente non fornisce il codice di sblocco per motivi di privacy
                        </span>
                      </div>
                    </label>
                  </div>

                  {/* 6. PIN / Password */}
                  <div>
                    <label
                      htmlFor="rep-unlock-code"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      PIN / Password
                    </label>
                    <input
                      id="rep-unlock-code"
                      data-allow-unlock-symbols="true"
                      type="text"
                      disabled={Boolean(draft.unlockCodePrivacy)}
                      value={draft.unlockCodePrivacy ? '' : draft.unlockCode}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          unlockCode: e.target.value,
                          unlockCodePrivacy: false,
                        }))
                      }
                      placeholder={
                        draft.unlockCodePrivacy
                          ? 'Codice non fornito per privacy'
                          : 'es. 123456'
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-400"
                    />
                  </div>

                  {/* 7. Segno di sblocco (allineato in basso con IMEI) */}
                  <div className="lg:mt-auto">
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Segno di sblocco
                    </span>
                    <UnlockPatternPad
                      value={draft.unlockPattern ?? []}
                      onOpenQrClick={() => setShowPatternQrModal(true)}
                      qrDisabled={isReserving || !draft.id}
                      onChange={(nextPattern) => {
                        setPatternJustReceivedFromQr(false);
                        updateDraft((p) => ({
                          ...p,
                          unlockPattern: nextPattern,
                          ...(nextPattern.length > 0 ? { unlockCodePrivacy: false } : {}),
                        }));
                      }}
                    />
                    {patternJustReceivedFromQr && (draft.unlockPattern?.length ?? 0) >= 2 && (
                      <p
                        data-testid="pattern-qr-acquired-badge"
                        className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Segno di sblocco acquisito dallo smartphone del cliente</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Segni o rotture riscontrate + Allega foto / Visualizza foto a destra */}
              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                <label
                  htmlFor="rep-aesthetic-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Segni o rotture riscontrate
                </label>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
                  <textarea
                    id="rep-aesthetic-notes"
                    rows={4}
                    value={
                      typeof draft.aestheticNotes === 'string'
                        ? draft.aestheticNotes
                        : getEffectiveAestheticNotes(draft)
                    }
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, aestheticNotes: e.target.value }))
                    }
                    placeholder="Annota graffi, crepe vetro, ammaccature scocca, vetro fotocamera lesionato o altri segni riscontrati..."
                    className="min-h-[124px] w-full flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />

                  <div className="flex flex-row flex-wrap gap-2 sm:w-48 sm:shrink-0 sm:flex-col sm:flex-nowrap">
                    <button
                      type="button"
                      data-testid="attach-photo-qr-btn"
                      disabled={isReserving || !draft.id}
                      onClick={() => setPhotoQrTarget('aestheticPhotos')}
                      className="inline-flex h-9 flex-1 sm:flex-none sm:w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-60 whitespace-nowrap"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Allega foto</span>
                    </button>

                    <button
                      type="button"
                      data-testid="view-device-photos-btn"
                      onClick={() => setShowPhotosModal(true)}
                      className="inline-flex h-9 flex-1 sm:flex-none sm:w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                    >
                      <Images className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                      <span>
                        Visualizza foto
                        {(draft.aestheticPhotos?.length ?? 0) > 0
                          ? ` (${draft.aestheticPhotos?.length})`
                          : ''}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="send-aesthetic-proof-whatsapp-btn"
                      disabled={isReserving || !draft.id}
                      title="Invia in tempo reale al cliente la prova delle condizioni del dispositivo su WhatsApp"
                      onClick={() => {
                        if (debounceRef.current) {
                          clearTimeout(debounceRef.current);
                          debounceRef.current = null;
                        }
                        if (isDirtyRef.current) {
                          void performSave(false);
                        }
                        setShowAestheticProofModal(true);
                      }}
                      className="inline-flex h-9 flex-1 sm:flex-none sm:w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>Invia su WhatsApp</span>
                    </button>
                  </div>
                </div>

                {draft.aestheticPhotos && draft.aestheticPhotos.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pt-1">
                    {draft.aestheticPhotos.map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setShowPhotosModal(true)}
                        aria-label={`Apri foto allegata ${idx + 1}: ${photo.name}`}
                        className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 transition-opacity hover:opacity-90"
                      >
                        {photo.dataUrl ? (
                          <img
                            src={photo.dataUrl}
                            alt={photo.name || `Foto dispositivo ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
        )}

        {/* Riquadro 3: Descrizione del guasto */}
        {activeTab === 3 && (
        <section
          id="repair-panel-3"
          role="tabpanel"
          aria-labelledby="repair-tab-3"
          data-box-section="3"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                03
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-3-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Descrizione del guasto
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {draft && !isReserving && (
                <button
                  type="button"
                  onClick={() => setShowManageQuickFaults(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Gestisci guasti</span>
                </button>
              )}
            </div>
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 space-y-5 animate-pulse" aria-busy="true">
              <div>
                <div className="h-4 w-48 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-24 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-6 lg:col-span-3">
                  <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
                <div className="md:col-span-6 lg:col-span-3">
                  <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
                <div className="md:col-span-7 lg:col-span-4">
                  <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
                <div className="md:col-span-5 lg:col-span-2">
                  <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {/* 1. Tasti rapidi dei guasti + campo inserimento manuale con suggerimento automatico */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rep-reported-issue"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Tasti rapidi dei guasti e descrizione manuale
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowManageQuickFaults(true)}
                    className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                  >
                    Modifica elenco suggerimenti
                  </button>
                </div>

                {visibleSuggestedQuickFaults.length > 0 ? (
                  <div
                    role="group"
                    aria-label="Guasti rapidi suggeriti"
                    className="mt-2 flex flex-wrap gap-1.5"
                  >
                    {visibleSuggestedQuickFaults.map((faultOption) => {
                      const isActive = hasQuickFaultSelected(draft.reportedIssue || '', faultOption);
                      return (
                        <button
                          key={faultOption}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => handleToggleQuickFault(faultOption)}
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            isActive
                              ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {faultOption}
                        </button>
                      );
                    })}
                  </div>
                ) : allSavedQuickFaults.length > 0 ? (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Tutti i guasti salvati sono nascosti dai tasti rapidi · Digita nel campo qui sotto per richiamarli.
                  </p>
                ) : null}

                <div className="relative mt-2.5">
                  <textarea
                    id="rep-reported-issue"
                    rows={3}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={showFaultAutocomplete}
                    aria-controls="rep-fault-suggestions-listbox"
                    value={draft.reportedIssue}
                    onFocus={() => {
                      issueFocusRef.current = draft.reportedIssue;
                      if (
                        activeFaultQuery.length > 0 ||
                        visibleSuggestedQuickFaults.length === 0
                      ) {
                        setFaultDropdownOpen(true);
                        setFaultActiveIndex(-1);
                      }
                    }}
                    onBlur={() => {
                      setFaultDropdownOpen(false);
                      setFaultActiveIndex(-1);
                      if (
                        draft.reportedIssue.trim() &&
                        draft.reportedIssue.trim() !== issueFocusRef.current.trim()
                      ) {
                        promptAddPresetSegmentsIfMissing({
                          key: 'quickFaults',
                          text: draft.reportedIssue,
                        });
                      }
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      updateDraft((p) => ({ ...p, reportedIssue: nextValue }));
                      setFaultDropdownOpen(getLastIssueSegment(nextValue).length > 0);
                      setFaultActiveIndex(-1);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        if (showFaultAutocomplete || !faultDropdownOpen) {
                          e.preventDefault();
                          if (!faultDropdownOpen) {
                            setFaultDropdownOpen(true);
                            setFaultActiveIndex(faultAutocompleteMatches.length > 0 ? 0 : -1);
                          } else if (faultAutocompleteMatches.length > 0) {
                            setFaultActiveIndex((prev) =>
                              prev < faultAutocompleteMatches.length - 1 ? prev + 1 : 0
                            );
                          }
                        }
                      } else if (e.key === 'ArrowUp' && showFaultAutocomplete) {
                        e.preventDefault();
                        setFaultActiveIndex((prev) =>
                          prev > 0 ? prev - 1 : faultAutocompleteMatches.length - 1
                        );
                      } else if (e.key === 'Enter' && !e.shiftKey && showFaultAutocomplete) {
                        const targetIndex = faultActiveIndex >= 0 ? faultActiveIndex : 0;
                        const chosen = faultAutocompleteMatches[targetIndex];
                        if (chosen) {
                          e.preventDefault();
                          handleSelectFaultSuggestion(chosen);
                        }
                      } else if (e.key === 'Escape' && faultDropdownOpen) {
                        e.preventDefault();
                        setFaultDropdownOpen(false);
                        setFaultActiveIndex(-1);
                      }
                    }}
                    placeholder="Seleziona uno o più guasti rapidi oppure descrivi manualmente il problema riscontrato..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />

                  {showFaultAutocomplete && (
                    <ul
                      id="rep-fault-suggestions-listbox"
                      role="listbox"
                      aria-label="Suggerimenti guasti salvati"
                      className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                    >
                      {faultAutocompleteMatches.map((faultOption, idx) => {
                        const isHighlighted = idx === faultActiveIndex;
                        const isHiddenInCard = hiddenQuickFaultSet.has(faultOption);
                        return (
                          <li key={faultOption} role="option" aria-selected={isHighlighted}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleSelectFaultSuggestion(faultOption)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                isHighlighted
                                  ? 'bg-sky-50 dark:bg-sky-950/50 text-[var(--app-accent)]'
                                  : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                              }`}
                            >
                              <span className="font-semibold">{faultOption}</span>
                              {isHiddenInCard && (
                                <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                  Nascosta in scheda
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                {/* Note interne (non visualizzate su stampa) */}
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="rep-internal-notes"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Note interne
                    </label>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Solo uso interno · non visualizzate su stampa
                    </span>
                  </div>
                  <textarea
                    id="rep-internal-notes"
                    data-testid="input-internal-notes"
                    rows={2}
                    value={draft.internalNotes || ''}
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, internalNotes: e.target.value }))
                    }
                    placeholder="Annotazioni interne per il laboratorio (non vengono stampate sulle ricevute)..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />
                </div>

                {/* Dispositivo di cortesia & Accessori consegnati sullo stesso rigo */}
                <div
                  data-testid="courtesy-device-row"
                  className="mt-3 flex flex-col gap-2.5 md:flex-row md:items-center md:gap-2.5"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
                    <label
                      htmlFor="rep-courtesy-device-flag"
                      className={`inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none whitespace-nowrap ${
                        draft.courtesyDeviceDelivered
                          ? 'border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/50 font-semibold text-red-700 dark:text-red-300'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <input
                        id="rep-courtesy-device-flag"
                        data-testid="flag-courtesy-device"
                        type="checkbox"
                        checked={Boolean(draft.courtesyDeviceDelivered)}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            courtesyDeviceDelivered: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-red-600 dark:accent-red-500"
                      />
                      <span>Consegnato un dispositivo di cortesia</span>
                    </label>
                    <input
                      id="rep-courtesy-device-details"
                      data-testid="input-courtesy-device-details"
                      type="text"
                      value={draft.courtesyDeviceDetails || ''}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          courtesyDeviceDetails: e.target.value,
                        }))
                      }
                      aria-label="Dettagli dispositivo di cortesia"
                      placeholder="Modello / IMEI dispositivo di cortesia..."
                      className="h-[38px] min-w-[140px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
                    <label
                      htmlFor="rep-courtesy-accessories-flag"
                      className={`inline-flex h-[38px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none whitespace-nowrap ${
                        draft.courtesyAccessoriesDelivered
                          ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] font-semibold text-[var(--app-accent-soft-text)]'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <input
                        id="rep-courtesy-accessories-flag"
                        data-testid="flag-courtesy-accessories"
                        type="checkbox"
                        checked={Boolean(draft.courtesyAccessoriesDelivered)}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            courtesyAccessoriesDelivered: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-[var(--app-accent)]"
                      />
                      <span>Accessori consegnati</span>
                    </label>
                    <input
                      id="rep-courtesy-accessories-details"
                      data-testid="input-courtesy-accessories-details"
                      type="text"
                      value={draft.courtesyAccessoriesDetails || ''}
                      onChange={(e) =>
                        updateDraft((p) => ({
                          ...p,
                          courtesyAccessoriesDetails: e.target.value,
                        }))
                      }
                      aria-label="Dettagli accessori consegnati"
                      placeholder="es. CARICABATTERIE, CAVO, COVER..."
                      className="h-[38px] min-w-[140px] flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>
                </div>
              </div>

              {/* Riga 1: Data di ingresso, Data prevista consegna, Garanzia · Riga 2: Campi preventivo */}
              <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-4">
                {/* Riga 1: Data di ingresso, Data prevista consegna e Garanzia */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(150px,0.85fr)_minmax(170px,0.95fr)_minmax(340px,2.2fr)] items-end">
                  {/* 1. Data di ingresso */}
                  <div className="min-w-0">
                    <label
                      htmlFor="rep-entry-date"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                      <span className="truncate">Data di ingresso</span>
                    </label>
                    <input
                      id="rep-entry-date"
                      type="date"
                      value={draft.entryDate ?? getItalianDateInputValue(draft.createdAt)}
                      onChange={(e) => updateDraft((p) => ({ ...p, entryDate: e.target.value }))}
                      className="mt-1.5 h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>

                  {/* 2. Data prevista consegna */}
                  <div className="min-w-0">
                    <label
                      htmlFor="rep-estimated-delivery-date"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <CalendarClock
                        className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <span className="truncate">Data prevista consegna</span>
                    </label>
                    <input
                      id="rep-estimated-delivery-date"
                      type="date"
                      value={draft.estimatedDeliveryDate || ''}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, estimatedDeliveryDate: e.target.value }))
                      }
                      className="mt-1.5 h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>

                  {/* 3. Flag Garanzia */}
                  <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <span>Garanzia</span>
                    </span>
                    <div
                      className="mt-1.5 flex flex-wrap items-center gap-1.5"
                      role="group"
                      aria-label="Flag garanzia"
                    >
                      <label
                        htmlFor="rep-warranty-90-days"
                        className={`inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none whitespace-nowrap ${
                          draft.warranty90Days
                            ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 font-semibold text-amber-800 dark:text-amber-200'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <input
                          id="rep-warranty-90-days"
                          data-testid="flag-warranty-90-days"
                          type="checkbox"
                          checked={Boolean(draft.warranty90Days)}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, warranty90Days: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500"
                        />
                        <span>Garanzia 90gg</span>
                      </label>

                      <label
                        htmlFor="rep-warranty-purchase"
                        className={`inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none whitespace-nowrap ${
                          draft.warrantyPurchase
                            ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 font-semibold text-amber-800 dark:text-amber-200'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <input
                          id="rep-warranty-purchase"
                          data-testid="flag-warranty-purchase"
                          type="checkbox"
                          checked={Boolean(draft.warrantyPurchase)}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, warrantyPurchase: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500"
                        />
                        <span>Garanzia acquisto</span>
                      </label>

                      <label
                        htmlFor="rep-warranty-ext"
                        className={`inline-flex h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors select-none whitespace-nowrap ${
                          draft.warrantyExternalManagement
                            ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/50 font-semibold text-amber-800 dark:text-amber-200'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <input
                          id="rep-warranty-ext"
                          data-testid="flag-warranty-ext"
                          type="checkbox"
                          checked={Boolean(draft.warrantyExternalManagement)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setShowExternalWarrantyFeeModal(true);
                            } else {
                              updateDraft((p) => ({
                                ...p,
                                warrantyExternalManagement: false,
                              }));
                            }
                          }}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500"
                        />
                        <span>Gestione garanzia ext</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Riga 2: Descrizione preventivo, Preventivo € (Accettato/Rifiutato) e Acconto versato € */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(240px,2.2fr)_minmax(285px,1.55fr)_minmax(130px,0.75fr)] items-end">
                  {/* 4. Descrizione preventivo (ricambi o tipo di riparazione necessaria) */}
                  <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                    <label
                      htmlFor="rep-quote-description"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <Wrench
                        className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <span className="truncate">Descrizione preventivo</span>
                    </label>
                    <input
                      id="rep-quote-description"
                      data-testid="rep-quote-description"
                      type="text"
                      maxLength={500}
                      value={draft.quoteDescription || ''}
                      onChange={(e) =>
                        updateDraft((p) => ({ ...p, quoteDescription: e.target.value }))
                      }
                      placeholder="Ricambi o tipo di riparazione necessaria..."
                      className="mt-1.5 h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                    />
                  </div>

                  {/* 5. Preventivo € + tasti Accettato (verde) e Rifiutato (rosso) */}
                  <div className="min-w-0">
                    <label
                      htmlFor="rep-quote-amount"
                      className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Preventivo €
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <div className="relative min-w-[78px] flex-1">
                        <Euro
                          className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                          aria-hidden="true"
                        />
                        <EuroPriceInput
                          id="rep-quote-amount"
                          value={draft.quoteAmount}
                          onValueChange={(amount) => {
                            updateDraft((p) => ({
                              ...p,
                              quoteAmount: amount > 0 ? amount : undefined,
                            }));
                          }}
                          placeholder="0,00"
                          className="h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-7 pr-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                        />
                      </div>

                      <button
                        id="rep-quote-confirmed-btn"
                        data-testid="rep-quote-accepted-btn"
                        type="button"
                        aria-pressed={Boolean(draft.quoteConfirmed)}
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            quoteConfirmed: !p.quoteConfirmed,
                            quoteRejected: false,
                          }))
                        }
                        className={`inline-flex h-[38px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          draft.quoteConfirmed
                            ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700 dark:hover:bg-emerald-500'
                            : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:border-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Accettato</span>
                      </button>

                      <button
                        id="rep-quote-rejected-btn"
                        data-testid="rep-quote-rejected-btn"
                        type="button"
                        aria-pressed={Boolean(draft.quoteRejected && !draft.quoteConfirmed)}
                        onClick={() =>
                          updateDraft((p) => ({
                            ...p,
                            quoteRejected: !p.quoteRejected,
                            quoteConfirmed: false,
                          }))
                        }
                        className={`inline-flex h-[38px] items-center gap-1 rounded-lg border px-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          draft.quoteRejected && !draft.quoteConfirmed
                            ? 'border-red-600 dark:border-red-500 bg-red-600 text-white hover:bg-red-700 dark:hover:bg-red-500'
                            : 'border-red-300 dark:border-red-700 bg-red-50/70 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:border-red-400 hover:bg-red-100 dark:hover:bg-red-900/60'
                        }`}
                      >
                        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Rifiutato</span>
                      </button>
                    </div>
                  </div>

                  {/* 6. Acconto versato € */}
                  <div className="min-w-0">
                    <label
                      htmlFor="rep-deposit-amount"
                      className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Acconto versato €
                    </label>
                    <div className="relative mt-1.5">
                      <Euro
                        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                        aria-hidden="true"
                      />
                      <EuroPriceInput
                        id="rep-deposit-amount"
                        value={draft.depositAmount}
                        onValueChange={(amount) => {
                          updateDraft((p) => ({
                            ...p,
                            depositAmount: amount > 0 ? amount : undefined,
                          }));
                        }}
                        placeholder="0,00"
                        className="h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-8 pr-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                      />
                    </div>
                  </div>

                  {typeof draft.quoteAmount === 'number' &&
                    draft.quoteAmount > 0 &&
                    typeof draft.depositAmount === 'number' &&
                    draft.depositAmount > 0 && (
                      <div className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2 text-xs">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Residuo da saldare
                        </span>
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatEuro(Math.max(0, draft.quoteAmount - draft.depositAmount))}
                        </span>
                      </div>
                    )}
                </div>
              </div>
            </div>
          )}
        </section>
        )}

        {/* Riquadro 4: Riparazione eseguita e ricambi utilizzati */}
        {activeTab === 4 && (
        <section
          ref={box5SectionRef}
          id="repair-panel-4"
          role="tabpanel"
          aria-labelledby="repair-tab-4"
          data-box-section="4"
          data-box-5-section="true"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                04
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-4-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Riparazione eseguita e ricambi utilizzati
              </h3>
            </div>

            {draft && !isReserving && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isRepairSectionEnabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Disabilitato</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowManageRepairParts(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 text-[var(--app-accent)]"
                      aria-hidden="true"
                    />
                    <span>Gestisci ricambi</span>
                  </button>
                )}

                <button
                  id="rep-enable-repair-btn"
                  type="button"
                  disabled={actionsDisabled}
                  aria-pressed={isRepairSectionEnabled}
                  onClick={() => handleToggleRepairSection()}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
                    isRepairSectionEnabled
                      ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600 dark:bg-emerald-600 text-white hover:bg-emerald-700 dark:hover:bg-emerald-500'
                      : 'border-[var(--app-accent)]/40 bg-sky-50/70 dark:bg-slate-800 text-[var(--app-accent)] hover:bg-sky-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isRepairSectionEnabled ? 'Riparazione attiva' : 'Ripara'}</span>
                </button>
              </div>
            )}
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 space-y-4 animate-pulse" aria-busy="true">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div>
                  <div className="h-4 w-28 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-10 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
                <div>
                  <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="mt-2 h-24 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
                </div>
              </div>
              <div className="h-24 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
            </div>
          ) : (
            <fieldset
              disabled={!isRepairSectionEnabled}
              aria-disabled={!isRepairSectionEnabled}
              className={`mt-4 space-y-5 border-0 p-0 m-0 transition-opacity ${
                isRepairSectionEnabled ? 'opacity-100' : 'opacity-50 select-none'
              }`}
            >
              {/* Top row: Riquadro Ricambi (stile Marca) + Campo Note manuale */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
                {/* Riquadro Ricambi (stesse caratteristiche del campo Marca) */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="rep-spare-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Ricambi
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowManageRepairParts(true)}
                      className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap disabled:no-underline"
                    >
                      Modifica elenco suggerimenti
                    </button>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        id="rep-spare-input"
                        type="text"
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={showSpareAutocomplete}
                        aria-controls="rep-spare-suggestions-listbox"
                        value={spareInput}
                        onFocus={() => {
                          spareInputFocusRef.current = spareInput;
                          if (
                            spareInput.trim().length > 0 ||
                            visibleSuggestedRepairParts.length === 0
                          ) {
                            setSpareDropdownOpen(true);
                            setSpareActiveIndex(-1);
                          }
                        }}
                        onBlur={() => {
                          setSpareDropdownOpen(false);
                          setSpareActiveIndex(-1);
                          const currentVal = spareInput.trim();
                          if (currentVal && currentVal !== spareInputFocusRef.current.trim()) {
                            promptAddPresetIfMissing({
                              key: 'repairPartPresets',
                              value: currentVal,
                            });
                          }
                        }}
                        onChange={(e) => {
                          const nextValue = e.target.value;
                          setSpareInput(nextValue);
                          setSpareDropdownOpen(nextValue.trim().length > 0);
                          setSpareActiveIndex(-1);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            if (!spareDropdownOpen) {
                              setSpareDropdownOpen(true);
                              setSpareActiveIndex(spareAutocompleteMatches.length > 0 ? 0 : -1);
                            } else if (spareAutocompleteMatches.length > 0) {
                              setSpareActiveIndex((prev) =>
                                prev < spareAutocompleteMatches.length - 1 ? prev + 1 : 0
                              );
                            }
                          } else if (e.key === 'ArrowUp' && showSpareAutocomplete) {
                            e.preventDefault();
                            setSpareActiveIndex((prev) =>
                              prev > 0 ? prev - 1 : spareAutocompleteMatches.length - 1
                            );
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            if (showSpareAutocomplete && spareActiveIndex >= 0) {
                              const chosen = spareAutocompleteMatches[spareActiveIndex];
                              if (chosen) {
                                handleAddRepairPart(chosen);
                                return;
                              }
                            }
                            if (spareInput.trim()) {
                              handleAddRepairPart(spareInput);
                            }
                          } else if (e.key === 'Escape' && spareDropdownOpen) {
                            e.preventDefault();
                            setSpareDropdownOpen(false);
                            setSpareActiveIndex(-1);
                          }
                        }}
                        placeholder="es. DISPLAY OLED, BATTERIA, CONNETTORE..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                      />

                      {showSpareAutocomplete && (
                        <ul
                          id="rep-spare-suggestions-listbox"
                          role="listbox"
                          aria-label="Suggerimenti ricambi salvati"
                          className="absolute left-0 right-0 top-full z-10 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                        >
                          {spareAutocompleteMatches.map((partOption, idx) => {
                            const isHighlighted = idx === spareActiveIndex;
                            const isHiddenInCard = hiddenRepairPartSet.has(partOption);
                            return (
                              <li key={partOption} role="option" aria-selected={isHighlighted}>
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleAddRepairPart(partOption)}
                                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                                    isHighlighted
                                      ? 'bg-sky-50 dark:bg-sky-950/50 text-[var(--app-accent)]'
                                      : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                                  }`}
                                >
                                  <span className="font-semibold">{partOption}</span>
                                  {isHiddenInCard && (
                                    <span className="text-[11px] font-normal text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                      Nascosto in scheda
                                    </span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <button
                      id="rep-add-spare-btn"
                      type="button"
                      disabled={!isRepairSectionEnabled || !spareInput.trim()}
                      onClick={() => handleAddRepairPart(spareInput)}
                      className="inline-flex h-[38px] items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Aggiungi</span>
                    </button>
                  </div>

                  {visibleSuggestedRepairParts.length > 0 ? (
                    <div
                      role="group"
                      aria-label="Ricambi suggeriti"
                      className="mt-2.5 flex flex-wrap gap-1.5"
                    >
                      {visibleSuggestedRepairParts.map((partOption) => {
                        const isUsed = (draft.costItems ?? []).some(
                          (item) =>
                            item.description.trim().toLocaleUpperCase('it-IT') === partOption
                        );
                        return (
                          <button
                            key={partOption}
                            type="button"
                            onClick={() => handleAddRepairPart(partOption)}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed ${
                              isUsed
                                ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            + {partOption}
                          </button>
                        );
                      })}
                    </div>
                  ) : allSavedRepairParts.length > 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Tutti i ricambi salvati sono nascosti dai suggerimenti rapidi · Digita nel campo sopra per richiamarli.
                    </p>
                  ) : null}
                </div>

                {/* Campo Note con inserimento manuale + Flag Note per la consegna */}
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="rep-repair-notes"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Note riparazione
                    </label>
                    <textarea
                      id="rep-repair-notes"
                      rows={5}
                      value={draft.repairNotes || ''}
                      onChange={(e) => updateDraft((p) => ({ ...p, repairNotes: e.target.value }))}
                      placeholder="Descrivi manualmente l'intervento eseguito, i test di collaudo effettuati ed eventuali note per la consegna..."
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                    />
                  </div>

                  {/* Flag Note per la consegna */}
                  <div className="space-y-2">
                    <label
                      htmlFor="rep-delivery-notes-flag"
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors select-none ${
                        draft.deliveryNotesEnabled
                          ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 font-semibold text-amber-900 dark:text-amber-200'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                      }`}
                    >
                      <input
                        id="rep-delivery-notes-flag"
                        data-testid="flag-delivery-notes"
                        type="checkbox"
                        checked={Boolean(draft.deliveryNotesEnabled)}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            deliveryNotesEnabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500 disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0 leading-tight">
                        <span className="block font-semibold">Note per la consegna</span>
                        <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          Mostra un avviso popup all’operatore al cambio stato in Consegnato
                        </span>
                      </div>
                    </label>

                    {draft.deliveryNotesEnabled && (
                      <textarea
                        id="rep-delivery-notes"
                        data-testid="input-delivery-notes"
                        rows={3}
                        value={draft.deliveryNotes || ''}
                        onChange={(e) =>
                          updateDraft((p) => ({ ...p, deliveryNotes: e.target.value }))
                        }
                        placeholder="Inserisci dettagli utili alla consegna del dispositivo (es. consegnare vecchia batteria, verificare funzioni con il cliente, ritiro accessori)..."
                        className="w-full rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/25 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-amber-500 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20 disabled:cursor-not-allowed"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Elenco dei ricambi utilizzati con quantità, prezzo, sconto e subtotale */}
              <div className="space-y-2.5 border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Elenco ricambi utilizzati
                  </h4>
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    Quantità totale: <strong className="text-slate-900 dark:text-slate-100">{repairBilling.totalQuantity}</strong>
                  </span>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="px-3 py-2.5">Ricambio / Descrizione</th>
                        <th className="w-24 px-3 py-2.5 text-right">Quantità</th>
                        <th className="w-32 px-3 py-2.5 text-right">Prezzo €</th>
                        <th className="w-32 px-3 py-2.5 text-right">Sconto €</th>
                        <th className="w-32 px-3 py-2.5 text-right">Subtotale</th>
                        <th className="w-12 px-2 py-2.5 text-center">
                          <span className="sr-only">Rimuovi</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(draft.costItems ?? []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            Nessun ricambio inserito. Seleziona un ricambio dai suggerimenti sopra o digitalo nel campo «Ricambi» e premi Aggiungi.
                          </td>
                        </tr>
                      ) : (
                        draft.costItems.map((item) => {
                          const rowSubtotal = calculateCostItemSubtotal(item);
                          return (
                            <tr
                              key={item.id}
                              data-repair-part-row={item.id}
                              className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30"
                            >
                              <td className="px-3 py-2">
                                <input
                                  type="text"
                                  aria-label="Descrizione ricambio"
                                  value={item.description}
                                  onChange={(e) =>
                                    handleUpdateCostItem(item.id, {
                                      description: e.target.value,
                                    })
                                  }
                                  placeholder="Descrizione ricambio..."
                                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  inputMode="numeric"
                                  aria-label={`Quantità ${item.description || 'ricambio'}`}
                                  value={item.quantity}
                                  onChange={(e) => {
                                    const parsed = Number.parseInt(e.target.value, 10);
                                    handleUpdateCostItem(item.id, {
                                      quantity: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
                                    });
                                  }}
                                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <EuroPriceInput
                                  aria-label={`Prezzo ${item.description || 'ricambio'}`}
                                  value={item.unitPrice}
                                  placeholder="0,00"
                                  onValueChange={(amount) => {
                                    handleUpdateCostItem(item.id, {
                                      unitPrice: amount,
                                    });
                                  }}
                                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <EuroPriceInput
                                  aria-label={`Sconto ${item.description || 'ricambio'}`}
                                  value={item.discount}
                                  placeholder="0,00"
                                  onValueChange={(amount) => {
                                    handleUpdateCostItem(item.id, {
                                      discount: amount,
                                    });
                                  }}
                                  className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatEuro(rowSubtotal)}
                              </td>
                              <td className="px-2 py-2 text-center">
                                <button
                                  type="button"
                                  aria-label={`Rimuovi ${item.description || 'ricambio'}`}
                                  onClick={() => handleRemoveCostItem(item.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 disabled:cursor-not-allowed"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Riepilogo: Sconto, Acconto e Totale da pagare */}
              <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="flex flex-col items-stretch justify-end lg:flex-row">
                  <div className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 p-4 lg:max-w-md space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-medium">Subtotale ricambi</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatEuro(repairBilling.itemsSubtotal)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="rep-repair-discount"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Sconto €
                        </label>
                        <div className="relative mt-1">
                          <Euro
                            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                            aria-hidden="true"
                          />
                          <EuroPriceInput
                            id="rep-repair-discount"
                            value={draft.repairDiscount}
                            onValueChange={(amount) => {
                              updateDraft((p) => ({
                                ...p,
                                repairDiscount: amount > 0 ? amount : undefined,
                              }));
                            }}
                            placeholder="0,00"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 pl-8 pr-2.5 text-right font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="rep-repair-deposit"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Acconto €
                        </label>
                        <div className="relative mt-1">
                          <Euro
                            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                            aria-hidden="true"
                          />
                          <EuroPriceInput
                            id="rep-repair-deposit"
                            value={draft.depositAmount}
                            onValueChange={(amount) => {
                              updateDraft((p) => ({
                                ...p,
                                depositAmount: amount > 0 ? amount : undefined,
                              }));
                            }}
                            placeholder="0,00"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-1.5 pl-8 pr-2.5 text-right font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between border-t border-slate-200 dark:border-slate-700 pt-3">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Totale da pagare
                      </span>
                      <span
                        id="rep-total-to-pay"
                        data-testid="repair-total-to-pay"
                        className="font-mono text-xl font-bold tabular-nums text-[var(--app-accent)]"
                      >
                        {formatEuro(repairBilling.totalToPay)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </fieldset>
          )}
        </section>
        )}

        {/* Riquadro 5: Firma Cliente */}
        {activeTab === 5 && (
        <section
          id="repair-panel-5"
          role="tabpanel"
          aria-labelledby="repair-tab-5"
          data-box-section="5"
          data-box-6-section="true"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                05
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-5-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Firma Cliente
              </h3>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {draft && !isReserving && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                    draft.customerSignature
                      ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {draft.customerSignature ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Firma acquisita (PNG)</span>
                    </>
                  ) : (
                    <>
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Acquisizione via QR Code</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 animate-pulse" aria-busy="true">
              <div className="h-44 w-full rounded-xl bg-slate-100 dark:bg-slate-800/80" />
            </div>
          ) : (
            <div className="mt-5">
              <QrSignatureSection
                repairId={draft.id}
                ticketNumber={draft.ticketNumber}
                signatureDataUrl={draft.customerSignature}
                signedAt={draft.customerSignatureSignedAt}
                disabled={actionsDisabled}
                onSignatureAcquired={(pngDataUrl, signedAt) => {
                  setDraft((prev) => {
                    if (!prev) return prev;
                    const updated: RepairTicket = {
                      ...prev,
                      customerSignature: pngDataUrl,
                      customerSignatureSignedAt: signedAt,
                    };
                    draftRef.current = updated;
                    return updated;
                  });
                }}
                onClearSignature={() => {
                  updateDraft(
                    (p) => ({
                      ...p,
                      customerSignature: '',
                      customerSignatureSignedAt: undefined,
                    }),
                    { skipAutoSave: true }
                  );
                  void performSave(false);
                }}
              />
            </div>
          )}
        </section>
        )}

        {/* Riquadro 6: Allegati */}
        {activeTab === 6 && (
        <section
          id="repair-panel-6"
          role="tabpanel"
          aria-labelledby="repair-tab-6"
          data-box-section="6"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                06
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-6-heading"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Allegati
              </h3>
            </div>

            {draft && !isReserving && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                <Paperclip className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                <span>
                  {(draft.attachments?.length ?? 0) > 0
                    ? `${draft.attachments?.length} ${(draft.attachments?.length ?? 0) === 1 ? 'allegato' : 'allegati'}`
                    : (draft.attachmentNotes || '').trim()
                      ? 'Note presenti'
                      : 'Scontrini, fatture e note'}
                </span>
              </span>
            )}
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 animate-pulse" aria-busy="true">
              <div className="h-44 w-full rounded-xl bg-slate-100 dark:bg-slate-800/80" />
            </div>
          ) : (
            <RepairAttachmentsSection
              notes={draft.attachmentNotes ?? ''}
              attachments={draft.attachments ?? []}
              disabled={actionsDisabled}
              onNotesChange={(nextNotes) =>
                updateDraft((p) => ({ ...p, attachmentNotes: nextNotes }))
              }
              onAddAttachments={(newItems) =>
                updateDraft((p) => ({
                  ...p,
                  attachments: [...(p.attachments ?? []), ...newItems].slice(0, 20),
                }))
              }
              onRemoveAttachment={(attId) =>
                updateDraft((p) => ({
                  ...p,
                  attachments: (p.attachments ?? []).filter((a) => a.id !== attId),
                }))
              }
              onOpenQrClick={() => setPhotoQrTarget('attachments')}
            />
          )}
        </section>
        )}

        {/* Riquadro 7: Sintesi scheda (sola consultazione, aggiornata in tempo reale) */}
        {activeTab === 7 && (
          isReserving || !draft ? (
            <section
              id="repair-panel-7"
              role="tabpanel"
              aria-labelledby="repair-tab-7"
              data-box-section="7"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
            >
              <div className="h-6 w-48 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                <div className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
                <div className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
              </div>
            </section>
          ) : (
            <RepairSummaryBox
              draft={draft}
              settings={settings}
              repairBilling={repairBilling}
              linkedSpares={spares.filter(
                (s) =>
                  (s.linkedTicketNumber || '').trim().toLowerCase() ===
                  draft.ticketNumber.trim().toLowerCase()
              )}
              onJumpToBox={(box) => setActiveTab(box)}
            />
          )
        )}

        {/* Cronologia operazioni (solo cambi stato e messaggi WhatsApp) */}
        {activeTab === 'history' && draft && !isReserving && (
          <div id="repair-panel-history" role="tabpanel" aria-labelledby="repair-tab-history">
            <OperationHistorySection entries={operationLogEntries} embeddedInSheet />
          </div>
        )}

              </div>

          {/* Barra di navigazione tra riquadri */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-xs">
            <div>
              {typeof activeTab === 'number' && prevTab ? (
                <button
                  type="button"
                  data-testid="sheet-prev-btn"
                  onClick={() => setActiveTab(prevTab.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Indietro: {prevTab.code} {prevTab.label}
                  </span>
                </button>
              ) : activeTab === 'history' ? (
                <button
                  type="button"
                  data-testid="sheet-prev-btn"
                  onClick={() => setActiveTab(7)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Indietro: 07 Scheda sintetica</span>
                </button>
              ) : null}
            </div>

            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {typeof activeTab === 'number'
                ? `Riquadro ${activeTab} di 7`
                : 'Cronologia operazioni'}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 3 && (
                <button
                  type="button"
                  data-testid="popup-print-acceptance-btn"
                  disabled={actionsDisabled || directPrintingMode !== null}
                  onClick={() => {
                    if (draft) {
                      void handleTriggerConfiguredPrint('accettazione');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {directPrintingMode === 'accettazione'
                      ? 'Stampa in corso...'
                      : 'Stampa ricevuta di accettazione'}
                  </span>
                </button>
              )}
              {activeTab === 4 && (
                <button
                  type="button"
                  data-testid="popup-print-delivery-btn"
                  disabled={!canPrintDeliveryReceipt || directPrintingMode !== null}
                  title={
                    !isRepairSectionEnabled
                      ? 'Abilita il riquadro 4 con il tasto Ripara per sbloccare la stampa'
                      : repairBilling.totalQuantity < 1
                        ? 'Inserisci almeno 1 quantità nella lista ricambi per stampare la ricevuta di consegna'
                        : 'Stampa ricevuta di consegna'
                  }
                  onClick={() => {
                    if (canPrintDeliveryReceipt && draft) {
                      void handleTriggerConfiguredPrint('consegna');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <FileCheck className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>
                    {directPrintingMode === 'consegna'
                      ? 'Stampa in corso...'
                      : 'Stampa ricevuta di consegna'}
                  </span>
                </button>
              )}
              {typeof activeTab === 'number' && nextTab && (
                <button
                  type="button"
                  data-testid="sheet-next-btn"
                  onClick={() => {
                    pendingNextTabFocusRef.current = nextTab.id;
                    setActiveTab(nextTab.id);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <span>
                    Avanti: {nextTab.code} {nextTab.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Riepilogo riparazioni eseguite dal cliente o dal device */}
      {(() => {
        const customerRelatedRepairs = findRelatedCustomerRepairs(draft, allRepairs);
        const deviceRelatedRepairs = findRelatedDeviceRepairsByImei(draft, allRepairs);
        const statusById = new Map(settings.statuses.map((st) => [st.id, st]));
        const currentCustomerDisplay = draft
          ? `${draft.customerLastName} ${draft.customerFirstName}`.trim()
          : '';
        const currentImeiDisplay = (draft?.imeiOrSerial || '').trim();

        const handleOpenRelatedRepair = (targetId: string) => {
          if (!onOpenRepair) return;
          if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
          }
          if (isDirtyRef.current && draft) {
            void performSave(false);
          }
          onOpenRepair(targetId);
        };

        const renderRelatedRepairCard = (
          item: RepairTicket,
          testIdPrefix: string,
          showCustomerOwner: boolean
        ) => {
          const st = statusById.get(item.statusId);
          const ownerName =
            `${item.customerLastName} ${item.customerFirstName}`.trim() || 'Cliente non indicato';
          const deviceTitle =
            [item.brand, item.model].filter(Boolean).join(' ') || 'Dispositivo non indicato';
          const dateLabel = formatAcceptanceDateTime(item.createdAt);

          return (
            <button
              key={item.id}
              type="button"
              data-testid={`${testIdPrefix}-${item.id}`}
              onClick={() => handleOpenRelatedRepair(item.id)}
              className="group flex w-full flex-col gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 p-3 text-left transition-all hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-bold tabular-nums text-[var(--app-accent)]">
                    {item.ticketNumber}
                  </span>
                  {dateLabel && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {dateLabel}
                    </span>
                  )}
                </div>
                {st && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
                    style={{
                      borderColor: `${st.color}40`,
                      backgroundColor: `${st.color}18`,
                      color: st.color,
                    }}
                  >
                    <StatusIcon iconName={st.icon} className="h-3 w-3 shrink-0" />
                    <span>{st.label}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[var(--app-accent)] transition-colors">
                  {deviceTitle}
                </span>
                {showCustomerOwner && (
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Cliente: <span className="font-semibold">{ownerName}</span>
                  </span>
                )}
              </div>

              {item.reportedIssue?.trim() && (
                <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                  {item.reportedIssue.trim()}
                </p>
              )}

              {!showCustomerOwner && item.imeiOrSerial?.trim() && (
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  IMEI/Seriale: {item.imeiOrSerial.trim()}
                </p>
              )}
            </button>
          );
        };

        return (
          <section
            data-testid="repair-related-summary"
            aria-labelledby="repair-related-summary-title"
            className="mx-auto mt-5 w-full max-w-5xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs no-print"
          >
            <div className="text-center">
              <h2
                id="repair-related-summary-title"
                className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-slate-100"
              >
                Riepilogo riparazioni eseguite dal cliente o dal device
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Clicca su una riparazione per aprirla subito
              </p>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Colonna 1: Riparazioni del cliente */}
              <div
                data-testid="related-customer-repairs-col"
                className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                      <Users className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                        Riparazioni del cliente
                      </h3>
                      {currentCustomerDisplay && (
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {currentCustomerDisplay}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-blue-100/80 dark:bg-blue-950/70 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-blue-800 dark:text-blue-300">
                    {customerRelatedRepairs.length}
                  </span>
                </div>

                <div className="mt-3 flex-1 space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {customerRelatedRepairs.length === 0 ? (
                    <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      {currentCustomerDisplay || draft?.customerPhone?.trim()
                        ? 'Nessuna altra riparazione trovata per questo cliente.'
                        : 'Inserisci i dati del cliente nel riquadro 01 per visualizzare lo storico.'}
                    </p>
                  ) : (
                    customerRelatedRepairs.map((item) =>
                      renderRelatedRepairCard(item, 'related-customer-repair', false)
                    )
                  )}
                </div>
              </div>

              {/* Colonna 2: Riparazioni per IMEI / Seriale */}
              <div
                data-testid="related-device-repairs-col"
                className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400">
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                        Riparazioni per IMEI / Seriale
                      </h3>
                      {currentImeiDisplay && (
                        <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {currentImeiDisplay}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-md bg-violet-100/80 dark:bg-violet-950/70 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-violet-800 dark:text-violet-300">
                    {deviceRelatedRepairs.length}
                  </span>
                </div>

                <div className="mt-3 flex-1 space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {deviceRelatedRepairs.length === 0 ? (
                    <p className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      {currentImeiDisplay
                        ? 'Nessuna altra riparazione trovata per questo codice IMEI/Seriale.'
                        : 'Inserisci il codice IMEI/Seriale nel riquadro 02 per risalire alle riparazioni del device.'}
                    </p>
                  ) : (
                    deviceRelatedRepairs.map((item) =>
                      renderRelatedRepairCard(item, 'related-device-repair', true)
                    )
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Duplicate Cognome + Nome Warning Popup Modal */}
      {duplicatePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-customer-title"
          aria-describedby="duplicate-customer-desc"
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3
                    id="duplicate-customer-title"
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Cliente già presente in rubrica
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Rilevata omonimia su Cognome e Nome
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Chiudi avviso"
                onClick={handleCancelDuplicatePrompt}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <p
                id="duplicate-customer-desc"
                className="text-sm leading-relaxed text-slate-700 dark:text-slate-300"
              >
                {duplicatePrompt.match.existingCount === 1 ? (
                  <>
                    Esiste già un cliente registrato come{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {duplicatePrompt.lastName} {duplicatePrompt.match.baseFirstName}
                    </strong>
                    .
                  </>
                ) : (
                  <>
                    Esistono già{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {duplicatePrompt.match.existingCount} clienti
                    </strong>{' '}
                    registrati con cognome{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {duplicatePrompt.lastName}
                    </strong>{' '}
                    e nome{' '}
                    <strong className="font-semibold text-slate-900 dark:text-slate-100">
                      {duplicatePrompt.match.baseFirstName}
                    </strong>
                    .
                  </>
                )}{' '}
                Per registrarlo come nuovo cliente, al campo <strong>Nome</strong> verrà aggiunto{' '}
                <strong className="font-mono font-bold text-amber-700 dark:text-amber-300">
                  ({duplicatePrompt.match.occurrenceNumber})
                </strong>
                .
              </p>

              <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                  Nuovo nominativo proposto
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                  {duplicatePrompt.lastName}{' '}
                  <span className="text-amber-700 dark:text-amber-300">
                    {duplicatePrompt.match.suggestedFirstName}
                  </span>
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Oppure richiama il cliente già esistente dalla rubrica:
                </p>
                <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                  {duplicatePrompt.match.matchedCustomers.map((existing) => (
                    <div
                      key={existing.id}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {existing.lastName} {existing.firstName}
                        </p>
                        <p className="truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {existing.phone || 'Nessun cellulare'}
                          {existing.email ? ` · ${existing.email}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRecallFromDuplicatePrompt(existing)}
                        className="inline-flex h-7 items-center rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] whitespace-nowrap shrink-0"
                      >
                        Richiama questo cliente
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-3.5">
              <button
                type="button"
                onClick={handleCancelDuplicatePrompt}
                className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                Annulla
              </button>
              <button
                type="button"
                onClick={handleConfirmDuplicateSuffix}
                className="inline-flex h-9 items-center rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
              >
                Conferma e usa «{duplicatePrompt.match.suggestedFirstName}»
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Editable suggested device types modal */}
      <ManagePresetsModal
        open={showManageDeviceTypes}
        title="Gestisci tipologie dispositivo"
        description="Scegli quali tipologie mostrare nei suggerimenti rapidi della scheda. Le tipologie nascoste restano comunque suggerite digitando nel campo Tipologia dispositivo."
        itemLabelSingular="tipologia"
        listHeading="Elenco tipologie salvate"
        inputPlaceholder="Nuova tipologia (es. DRONE)"
        inputId="device-type-manager-new-input"
        items={allSavedDeviceTypes}
        hiddenItems={hiddenDeviceTypes}
        defaultItems={DEFAULT_DEVICE_TYPES}
        onSave={handleSaveDeviceTypes}
        onClose={() => setShowManageDeviceTypes(false)}
      />

      {/* Editable suggested brands modal */}
      <ManageBrandsModal
        open={showManageBrands}
        brands={allSavedBrands}
        hiddenBrands={hiddenDeviceBrands}
        onSaveBrands={handleSaveDeviceBrands}
        onClose={() => setShowManageBrands(false)}
      />

      {/* Editable quick faults modal */}
      <ManagePresetsModal
        open={showManageQuickFaults}
        title="Gestisci guasti rapidi"
        description="Scegli quali guasti mostrare nei tasti rapidi della scheda. Le voci nascoste restano comunque suggerite digitando nella descrizione del guasto."
        itemLabelSingular="guasto"
        listHeading="Elenco guasti salvati"
        inputPlaceholder="Nuovo guasto rapido (es. TOUCH NON RISPONDE)"
        inputId="quick-fault-manager-new-input"
        items={allSavedQuickFaults}
        hiddenItems={hiddenQuickFaults}
        defaultItems={DEFAULT_QUICK_FAULTS}
        onSave={handleSaveQuickFaults}
        onClose={() => setShowManageQuickFaults(false)}
      />

      {/* Editable repair spare parts presets modal */}
      <ManagePresetsModal
        open={showManageRepairParts}
        title="Gestisci elenco ricambi"
        description="Scegli quali ricambi mostrare nei suggerimenti rapidi del riquadro 4. Le voci nascoste restano comunque suggerite digitando nel campo Ricambi."
        itemLabelSingular="ricambio"
        listHeading="Elenco ricambi salvati"
        inputPlaceholder="Nuovo ricambio (es. DISPLAY ORIGINALE)"
        inputId="repair-part-manager-new-input"
        items={allSavedRepairParts}
        hiddenItems={hiddenRepairParts}
        defaultItems={DEFAULT_REPAIR_PART_PRESETS}
        onSave={handleSaveRepairPartPresets}
        onClose={() => setShowManageRepairParts(false)}
      />

      {/* Device aesthetic photos gallery modal */}
      {draft && (
        <DevicePhotosModal
          open={showPhotosModal}
          photos={draft.aestheticPhotos ?? []}
          onAttachClick={() => setPhotoQrTarget('aestheticPhotos')}
          onRemovePhoto={handleRemoveDevicePhoto}
          onClose={() => setShowPhotosModal(false)}
        />
      )}

      {/* QR Code mobile multi-photo capture modal (used by Tab 03 Segni o rotture and Tab 07 Allegati) */}
      {draft && (
        <QrPhotoCaptureModal
          open={photoQrTarget !== null}
          repairId={draft.id}
          ticketNumber={draft.ticketNumber}
          target={photoQrTarget ?? 'aestheticPhotos'}
          currentPhotos={
            photoQrTarget === 'attachments'
              ? (draft.attachments ?? []).map((a) => ({
                  id: a.id,
                  name: a.name,
                  dataUrl: a.dataUrl,
                  addedAt: a.addedAt,
                }))
              : draft.aestheticPhotos ?? []
          }
          onPhotosSynced={handleQrPhotosSynced}
          onAttachmentsSynced={handleQrAttachmentsSynced}
          onClose={() => setPhotoQrTarget(null)}
        />
      )}

      {/* QR Code mobile unlock pattern capture modal */}
      {draft && (
        <QrUnlockPatternModal
          open={showPatternQrModal}
          repairId={draft.id}
          ticketNumber={draft.ticketNumber}
          customerPhone={draft.customerPhone}
          customerName={`${draft.customerFirstName} ${draft.customerLastName}`.trim()}
          onPatternAcquired={handleQrPatternAcquired}
          onClose={() => setShowPatternQrModal(false)}
        />
      )}

      {/* Print Receipt / Delivery Overlay */}
      {draft && (
        <PrintReceiptOverlay
          open={printMode !== null}
          mode={printMode ?? 'accettazione'}
          paperFormat={printPaperFormat}
          profileKey={printMode === 'consegna' ? 'repairDelivery' : 'repairAcceptance'}
          directPrintFallbackNotice={printFallbackNotice || undefined}
          repair={draft}
          settings={settings}
          statuses={settings.statuses}
          operators={operators}
          currentOperator={currentOperator}
          deliveryHandoverFlow={pendingDeliveryHandoverStatus !== null}
          onDeliveryPrintCompleted={handleDeliveryPrintCompleted}
          onClose={() => {
            setPrintMode(null);
            setPendingDeliveryHandoverStatus(null);
            setPrintFallbackNotice('');
          }}
        />
      )}

      {/* Order Spare Part Modal linked to current repair ticket */}
      {draft && onSaveSpare && (
        <OrderSpareForRepairModal
          open={showOrderSpareModal}
          repair={draft}
          settings={settings}
          linkedSpares={spares.filter(
            (s) =>
              (s.linkedTicketNumber || '').trim().toLowerCase() ===
              draft.ticketNumber.trim().toLowerCase()
          )}
          onSaveSpare={onSaveSpare}
          onClose={() => setShowOrderSpareModal(false)}
        />
      )}

      {/* WhatsApp Communication Modal */}
      {draft && (
        <WhatsAppCommunicationModal
          open={showWhatsAppModal}
          repair={draft}
          settings={settings}
          onClose={() => setShowWhatsAppModal(false)}
          onSaveSettings={onSaveSettings}
          onLogCommunication={({ templateTitle, phone, message, channel }) => {
            const excerpt = message.length > 140 ? `${message.slice(0, 140)}…` : message;
            appendOperationLogEntry(
              'whatsapp',
              channel === 'whatsapp'
                ? `Comunicazione WhatsApp: ${templateTitle}`
                : `Messaggio copiato (${templateTitle})`,
              `Destinatario: ${phone} · ${excerpt}`
            );
          }}
        />
      )}

      {/* Real-time Aesthetic Condition Proof WhatsApp Modal */}
      {draft && (
        <AestheticProofWhatsAppModal
          open={showAestheticProofModal}
          repair={draft}
          settings={settings}
          onClose={() => setShowAestheticProofModal(false)}
          onLogCommunication={({ phone, message, photoCount, channel }) => {
            const excerpt = message.length > 140 ? `${message.slice(0, 140)}…` : message;
            const actionLabel =
              channel === 'whatsapp'
                ? 'Prova stato dispositivo inviata su WhatsApp'
                : channel === 'condivisione'
                  ? 'Prova stato dispositivo condivisa con foto'
                  : 'Testo prova stato dispositivo copiato';
            appendOperationLogEntry(
              'whatsapp',
              actionLabel,
              `Destinatario: ${phone} · Foto allegate: ${photoCount} · ${excerpt}`
            );
          }}
        />
      )}
      {/* KO riparazione · Popup costo di diagnosi */}
      <KoDiagnosticModal
        open={Boolean(pendingKoStatus && draft)}
        repair={draft}
        koStatus={pendingKoStatus}
        saving={koModalSaving}
        onCancel={() => setPendingKoStatus(null)}
        onSave={handleConfirmKoDiagnostic}
      />

      {/* Note per la consegna · Popup avviso tecnico su cambio stato in Consegnato */}
      <DeliveryNotesModal
        open={Boolean(pendingDeliveryNotesStatus && draft)}
        repair={draft}
        deliveredStatus={pendingDeliveryNotesStatus}
        saving={deliveryNotesModalSaving}
        hasCourtesyDeviceStep={Boolean(draft?.courtesyDeviceDelivered)}
        onCancel={() => setPendingDeliveryNotesStatus(null)}
        onConfirm={handleConfirmDeliveryNotes}
      />

      {/* Dispositivo di cortesia · Popup promemoria riconsegna su cambio stato in Consegnato */}
      <CourtesyDeviceReturnModal
        open={Boolean(pendingCourtesyStatus && draft)}
        repair={draft}
        deliveredStatus={pendingCourtesyStatus}
        saving={courtesyModalSaving}
        onCancel={() => setPendingCourtesyStatus(null)}
        onConfirm={handleConfirmCourtesyReturn}
      />

      {/* Gestione garanzia esterna · Popup scelta importo 19 € / 29 € */}
      <ExternalWarrantyFeeModal
        open={showExternalWarrantyFeeModal && Boolean(draft)}
        repair={draft}
        onSelectFee={handleSelectExternalWarrantyFee}
        onEnableWithoutFee={handleEnableExternalWarrantyWithoutFee}
        onCancel={() => setShowExternalWarrantyFeeModal(false)}
      />
    </div>
  );
}
