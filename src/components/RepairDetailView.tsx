import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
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
  PlusCircle,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wrench,
  X,
} from 'lucide-react';
import {
  applyCourtesyDeviceReturnToRepair,
  applyFaultSuggestionToIssue,
  applyKoDiagnosticFeeToRepair,
  buildStatusChangeRepairUpdate,
  calculateCostItemSubtotal,
  calculateRepairBillingSummary,
  DEFAULT_DEVICE_TYPES,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_REPAIR_PART_PRESETS,
  filterBrandSuggestions,
  filterPresetSuggestions,
  findDuplicateCustomerName,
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
  IMEI_MAX_LENGTH,
  isDeliveredRepairStatus,
  isKoRepairStatus,
  isValidEmailFormat,
  normalizeDeviceBrands,
  normalizeDeviceTypes,
  normalizeEmailAddress,
  normalizeHiddenDeviceBrands,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeQuickFaults,
  normalizeRepairPartPresets,
  sanitizeImeiOrSerial,
  toggleQuickFaultInIssue,
  type DuplicateCustomerMatch,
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
import { CourtesyDeviceReturnModal } from './CourtesyDeviceReturnModal';
import { DeliveryNotesModal } from './DeliveryNotesModal';
import { DevicePhotosModal } from './DevicePhotosModal';
import { EuroPriceInput } from './EuroPriceInput';
import { QrPhotoCaptureModal } from './QrPhotoCaptureModal';
import { QrSignatureSection } from './QrSignatureSection';
import { QrUnlockPatternModal } from './QrUnlockPatternModal';
import { KoDiagnosticModal } from './KoDiagnosticModal';
import { ManageBrandsModal } from './ManageBrandsModal';
import { ManagePresetsModal } from './ManagePresetsModal';
import { OperationHistorySection } from './OperationHistorySection';
import { OrderSpareForRepairModal } from './OrderSpareForRepairModal';
import { PrintReceiptOverlay, type ReceiptPrintMode } from './PrintReceiptOverlay';
import { RepairAttachmentsSection } from './RepairAttachmentsSection';
import { TicketBarcodeField } from './TicketBarcodeField';
import { UnlockPatternPad } from './UnlockPatternPad';
import { WhatsAppCommunicationModal, WhatsAppIcon } from './WhatsAppCommunicationModal';

export interface IncompleteAcceptanceInfo {
  repairId: string;
  ticketNumber: string;
  missingFieldLabels: string[];
}

interface RepairDetailViewProps {
  repair: RepairTicket | null;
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
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  onSaveStateChange: (state: 'idle' | 'saving' | 'saved' | 'error', time?: string) => void;
  onRetryReserve: () => void;
  onStartNewAcceptance: () => void;
  onDeleteRepair: (repair: RepairTicket) => void;
  onDuplicateRepair: (repair: RepairTicket) => void;
  onMultiAcceptance: (repair: RepairTicket) => void;
  onSearchByImei?: (imei: string) => void;
  onBack: () => void;
  onIncompleteAcceptanceChange?: (info: IncompleteAcceptanceInfo | null) => void;
  highlightMissingTrigger?: number;
  initialTab?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 'history';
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
    case 2: {
      if (!ticket || !ticket.customerLastName.trim()) return '#rep-lastName';
      if (!ticket.customerFirstName.trim()) return '#rep-firstName';
      if (!ticket.customerPhone.trim()) return '#rep-phone';
      return '#rep-lastName';
    }
    case 3: {
      if (!ticket || !(ticket.deviceType || '').trim()) return '#rep-device-type';
      if (!ticket.brand.trim()) return '#rep-brand';
      if (!ticket.model.trim()) return '#rep-model';
      return '#rep-device-type';
    }
    case 4:
      return '#rep-reported-issue';
    case 5:
      return ticket?.repairSectionEnabled ? '#rep-spare-input' : '#rep-enable-repair-btn';
    case 6:
      return '[data-testid="show-signature-qr-btn"]';
    case 7:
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
  onSaveSettings,
  onSaveStateChange,
  onRetryReserve,
  onStartNewAcceptance,
  onDeleteRepair,
  onDuplicateRepair,
  onMultiAcceptance,
  onSearchByImei,
  onBack,
  onIncompleteAcceptanceChange,
  highlightMissingTrigger = 0,
  initialTab,
}: RepairDetailViewProps) {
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
  const [printMode, setPrintMode] = useState<ReceiptPrintMode | null>(null);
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
  const [showRequiredErrors, setShowRequiredErrors] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Partial<Record<RequiredField, boolean>>>({});
  const [emailTouched, setEmailTouched] = useState(false);
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [showDirectoryList, setShowDirectoryList] = useState(true);
  const [activeNameSuggestField, setActiveNameSuggestField] = useState<
    'customerLastName' | 'customerFirstName' | null
  >(null);
  const [nameSuggestActiveIndex, setNameSuggestActiveIndex] = useState(-1);
  const [duplicatePrompt, setDuplicatePrompt] = useState<DuplicatePromptState | null>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [showOrderSpareModal, setShowOrderSpareModal] = useState(false);
  const directoryListRef = useRef<HTMLDivElement | null>(null);

  type BoxNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
  type RepairSheetTab = BoxNumber | 'history';

  const [activeTab, setActiveTab] = useState<RepairSheetTab>(() =>
    initialTab ?? (isNewAcceptanceMode ? 2 : 1)
  );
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
      ? 2
      : 3;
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
      setShowRequiredErrors(false);
      setTouchedFields({});
      setEmailTouched(false);
      setDirectoryQuery('');
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      setDuplicatePrompt(null);
      setShowWhatsAppModal(false);
      autoFocusedNewAcceptanceIdRef.current = '';
      setActiveTab(isNewAcceptanceMode ? 2 : 1);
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
      setShowRequiredErrors(false);
      setTouchedFields({});
      setEmailTouched(false);
      setDirectoryQuery('');
      setActiveNameSuggestField(null);
      setNameSuggestActiveIndex(-1);
      setDuplicatePrompt(null);
      setShowWhatsAppModal(false);
      setPhotoQrTarget(null);
      setShowPatternQrModal(false);
      setPatternJustReceivedFromQr(false);
      autoFocusedNewAcceptanceIdRef.current = '';
      setActiveTab(initialTab ?? (isNewAcceptanceMode ? 2 : 1));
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

  // When entering "Accetta riparazione", open directly on 02 Dati cliente and focus Cognome
  useEffect(() => {
    if (!isNewAcceptanceMode) {
      autoFocusedNewAcceptanceIdRef.current = '';
      return;
    }
    if (!draft || isReserving || activeTab !== 2) return;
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
    return {
      1: Boolean(draft.ticketNumber),
      2:
        Boolean(draft.customerLastName.trim()) &&
        Boolean(draft.customerFirstName.trim()) &&
        Boolean(draft.customerPhone.trim()) &&
        isValidEmailFormat(draft.customerEmail),
      3:
        Boolean((draft.deviceType || '').trim()) &&
        Boolean(draft.brand.trim()) &&
        Boolean(draft.model.trim()),
      4: Boolean(draft.reportedIssue.trim().length >= 2),
      5:
        Boolean(draft.repairSectionEnabled) &&
        ((draft.costItems ?? []).some((i) => i.quantity > 0) ||
          Boolean((draft.repairNotes || '').trim()) ||
          Boolean(draft.deliveryNotesEnabled && (draft.deliveryNotes || '').trim())),
      6: Boolean(draft.customerSignature),
      7:
        Boolean((draft.attachmentNotes || '').trim()) ||
        (draft.attachments?.length ?? 0) > 0,
    };
  }, [draft, isReserving]);

  const tabHasError = useMemo<Record<BoxNumber, boolean>>(() => {
    if (!showRequiredErrors || !draft) {
      return { 1: false, 2: false, 3: false, 4: false, 5: false, 6: false, 7: false };
    }
    const missing = getMissingRequiredFields(draft);
    const box2Error =
      missing.some((f) => ['customerLastName', 'customerFirstName', 'customerPhone'].includes(f)) ||
      !isValidEmailFormat(draft.customerEmail);
    const box3Error = missing.some((f) => ['deviceType', 'brand', 'model'].includes(f));
    return { 1: false, 2: box2Error, 3: box3Error, 4: false, 5: false, 6: false, 7: false };
  }, [showRequiredErrors, draft]);

  const operationLogEntries = useMemo(
    () => (draft ? getEffectiveOperationLog(draft, settings.statuses) : []),
    [draft, settings.statuses]
  );

  const sortedFilteredCustomers = useMemo(() => {
    const q = directoryQuery.trim().toLowerCase();
    const sorted = [...customers].sort((a, b) => {
      const lastCmp = (a.lastName || '').localeCompare(b.lastName || '', 'it', {
        sensitivity: 'base',
      });
      if (lastCmp !== 0) return lastCmp;
      return (a.firstName || '').localeCompare(b.firstName || '', 'it', {
        sensitivity: 'base',
      });
    });

    if (!q) return sorted;
    return sorted.filter((c) => {
      const haystack = `${c.lastName} ${c.firstName} ${c.firstName} ${c.lastName} ${c.phone} ${
        c.phone2 || ''
      } ${c.email || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [customers, directoryQuery]);

  const linkedCustomer = useMemo(() => {
    if (!draft?.customerId) return null;
    return customers.find((c) => c.id === draft.customerId) || null;
  }, [customers, draft?.customerId]);

  const liveCustomerMatches = useMemo(() => {
    const typedLast = (draft?.customerLastName || '').trim().toLocaleLowerCase('it-IT');
    const typedFirst = (draft?.customerFirstName || '').trim().toLocaleLowerCase('it-IT');
    if (!typedLast && !typedFirst) return [];

    // If the currently recalled customer still matches identically, don't suggest itself as a new match
    const linkedSameAsTyped =
      linkedCustomer &&
      (linkedCustomer.lastName || '').trim().toLocaleLowerCase('it-IT') === typedLast &&
      (linkedCustomer.firstName || '').trim().toLocaleLowerCase('it-IT') === typedFirst;

    const scored: { customer: Customer; rank: number }[] = [];
    for (const c of customers) {
      if (linkedSameAsTyped && c.id === linkedCustomer.id) continue;
      const cLast = (c.lastName || '').trim().toLocaleLowerCase('it-IT');
      const cFirst = (c.firstName || '').trim().toLocaleLowerCase('it-IT');

      if (typedLast && typedFirst) {
        if (cLast.includes(typedLast) && cFirst.includes(typedFirst)) {
          const rank =
            cLast.startsWith(typedLast) && cFirst.startsWith(typedFirst)
              ? 0
              : cLast.startsWith(typedLast) || cFirst.startsWith(typedFirst)
                ? 1
                : 2;
          scored.push({ customer: c, rank });
        }
      } else if (typedLast) {
        if (cLast.includes(typedLast)) {
          scored.push({ customer: c, rank: cLast.startsWith(typedLast) ? 0 : 1 });
        }
      } else if (typedFirst) {
        if (cFirst.includes(typedFirst)) {
          scored.push({ customer: c, rank: cFirst.startsWith(typedFirst) ? 0 : 1 });
        }
      }
    }

    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const lastCmp = (a.customer.lastName || '').localeCompare(b.customer.lastName || '', 'it', {
        sensitivity: 'base',
      });
      if (lastCmp !== 0) return lastCmp;
      return (a.customer.firstName || '').localeCompare(b.customer.firstName || '', 'it', {
        sensitivity: 'base',
      });
    });

    return scored.map((s) => s.customer);
  }, [customers, draft?.customerLastName, draft?.customerFirstName, linkedCustomer]);

  const liveCustomerMatchIds = useMemo(
    () => new Set(liveCustomerMatches.map((c) => c.id)),
    [liveCustomerMatches]
  );

  // Smoothly scroll ONLY the inner customer directory listbox to reveal the first highlighted match
  useEffect(() => {
    if (!showDirectoryList || activeTab !== 2 || liveCustomerMatches.length === 0) return;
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
          ? 2
          : 3;
        setActiveTab(firstMissingBox);
        const labels = missing.map((f) => REQUIRED_FIELD_LABELS[f]).join(', ');
        setValidationError(`Compila i campi obbligatori: ${labels}.`);
        return;
      }
      if (!isValidEmailFormat(current.customerEmail)) {
        setEmailTouched(true);
        setShowRequiredErrors(true);
        setActiveTab(2);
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
      setActiveTab(5);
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
    setSpareDropdownOpen(false);
    setSpareActiveIndex(-1);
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

  const focusNextRequiredField = (currentEl: HTMLElement): boolean => {
    const requiredEls = REQUIRED_FIELD_IDS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement =>
        (el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement) &&
        !el.disabled &&
        !(el instanceof HTMLInputElement && el.readOnly)
    );

    if (requiredEls.length === 0) return false;

    const nextFollowing = requiredEls.find(
      (el) => (currentEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    );

    if (nextFollowing) {
      nextFollowing.focus();
      if (typeof nextFollowing.scrollIntoView === 'function') {
        nextFollowing.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return true;
    }

    const firstEmptyRequired = requiredEls.find((el) => el !== currentEl && !el.value.trim());
    if (firstEmptyRequired) {
      firstEmptyRequired.focus();
      if (typeof firstEmptyRequired.scrollIntoView === 'function') {
        firstEmptyRequired.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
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
  const summaryCustomerName = draft
    ? `${draft.customerLastName} ${draft.customerFirstName}`.trim()
    : '';
  const summaryDeviceName = draft
    ? `${draft.brand} ${draft.model}`.trim()
    : '';
  const liveSummaryParts = [summaryCustomerName, summaryDeviceName].filter(Boolean);
  const actionsDisabled = !draft || isReserving;
  const isRepairSectionEnabled = Boolean(draft?.repairSectionEnabled);
  const canPrintDeliveryReceipt =
    !actionsDisabled && isRepairSectionEnabled && repairBilling.totalQuantity >= 1;

  const orderedStatuses = useMemo(
    () => getSortedVisibleStatuses(settings.statuses),
    [settings.statuses]
  );

  const handleHeaderStatusClick = (nextStatus: StatusConfig) => {
    if (!draft || actionsDisabled) return;
    if (isKoRepairStatus(nextStatus)) {
      setPendingKoStatus(nextStatus);
      return;
    }
    if (nextStatus.id === draft.statusId) return;
    if (isDeliveredRepairStatus(nextStatus) && draft.deliveryNotesEnabled) {
      setPendingDeliveryNotesStatus(nextStatus);
      return;
    }
    if (isDeliveredRepairStatus(nextStatus) && draft.courtesyDeviceDelivered) {
      setPendingCourtesyStatus(nextStatus);
      return;
    }
    updateDraft(
      (prev) =>
        buildStatusChangeRepairUpdate(prev, nextStatus, settings.statuses, operatorName),
      { skipAutoSave: true }
    );
    void performSave(false);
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
      updateDraft(
        (prev) =>
          buildStatusChangeRepairUpdate(prev, nextStatus, settings.statuses, operatorName),
        { skipAutoSave: true }
      );
      await performSave(false);
      setPendingDeliveryNotesStatus(null);
    } finally {
      setDeliveryNotesModalSaving(false);
    }
  };

  const handleConfirmCourtesyReturn = async () => {
    if (!draft || !pendingCourtesyStatus) return;
    setCourtesyModalSaving(true);
    try {
      updateDraft(
        (prev) =>
          applyCourtesyDeviceReturnToRepair(
            prev,
            pendingCourtesyStatus,
            settings.statuses,
            operatorName
          ),
        { skipAutoSave: true }
      );
      await performSave(false);
      setPendingCourtesyStatus(null);
    } finally {
      setCourtesyModalSaving(false);
    }
  };

  const handleConfirmKoDiagnostic = async (
    chargeDiagnosis: boolean,
    diagnosticFeeAmount: number
  ) => {
    if (!draft || !pendingKoStatus) return;
    setKoModalSaving(true);
    try {
      updateDraft(
        (prev) =>
          applyKoDiagnosticFeeToRepair(
            prev,
            pendingKoStatus,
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
    } finally {
      setKoModalSaving(false);
    }
  };

  const sheetTabs: { id: BoxNumber; code: string; label: string; shortLabel: string }[] = [
    { id: 1, code: '01', label: 'Riferimento accettazione', shortLabel: 'Accettazione' },
    { id: 2, code: '02', label: 'Dati cliente', shortLabel: 'Dati cliente' },
    { id: 3, code: '03', label: 'Dati del dispositivo', shortLabel: 'Dispositivo' },
    { id: 4, code: '04', label: 'Descrizione del guasto', shortLabel: 'Guasto' },
    { id: 5, code: '05', label: 'Riparazione e ricambi', shortLabel: 'Riparazione' },
    { id: 6, code: '06', label: 'Firma Cliente', shortLabel: 'Firma cliente' },
    { id: 7, code: '07', label: 'Allegati', shortLabel: 'Allegati' },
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
    if (typeof window !== 'undefined' && window.scrollY > 140) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div data-testid="repair-detail-section" className="mx-auto w-full max-w-7xl space-y-4">
      {/* Always-visible sticky header summary, action bar, and fixed box tabs */}
      <div
        data-testid="repair-summary-bar"
        className="sticky top-16 z-20 space-y-2 bg-slate-50/95 dark:bg-slate-950/95 py-2 backdrop-blur-sm no-print"
      >
        {(() => {
          const summaryTitleLabel = isReserving
            ? 'Prenotazione...'
            : draft
              ? draft.ticketNumber
              : 'Accetta riparazione';
          const summaryTailText = isReserving
            ? 'Assegnazione numero progressivo sul server NAS in corso...'
            : liveSummaryParts.length > 0
              ? liveSummaryParts.join(' · ')
              : isNewAcceptanceMode
                ? 'Nuova accettazione riparazione'
                : 'Scheda riparazione';
          const fullSummaryTooltip = [
            summaryTitleLabel,
            draft ? formattedDateTime : '',
            summaryTailText,
          ]
            .filter(Boolean)
            .join(' · ');

          return (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-2.5 shadow-sm">
              <div className="flex w-full flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Torna alla lista</span>
                </button>

                <span
                  aria-hidden="true"
                  className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5"
                />

                <button
                  type="button"
                  data-testid="repair-delete-btn"
                  disabled={actionsDisabled}
                  onClick={() => {
                    if (draft) onDeleteRepair(draft);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-2.5 text-[13px] font-medium text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-2.5 text-[13px] font-medium text-indigo-700 dark:text-indigo-300 transition-colors hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Duplica scheda</span>
                </button>

                <button
                  type="button"
                  data-testid="repair-multi-accept-btn"
                  disabled={actionsDisabled}
                  title="Crea una nuova scheda mantenendo solo i dati del cliente"
                  onClick={() => {
                    if (draft) onMultiAcceptance(draft);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 text-[13px] font-medium text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Accettazione multipla</span>
                </button>

                <button
                  type="button"
                  disabled={actionsDisabled}
                  onClick={() => {
                    if (draft) {
                      if (debounceRef.current) {
                        clearTimeout(debounceRef.current);
                        debounceRef.current = null;
                      }
                      if (isDirtyRef.current) {
                        void performSave(false);
                      }
                      setPrintMode('accettazione');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ricevuta accettazione</span>
                </button>

                <button
                  id="rep-print-delivery-btn"
                  type="button"
                  disabled={!canPrintDeliveryReceipt}
                  title={
                    !isRepairSectionEnabled
                      ? 'Abilita il riquadro 5 con il tasto Ripara per sbloccare la stampa'
                      : repairBilling.totalQuantity < 1
                        ? 'Inserisci almeno 1 quantità nella lista ricambi per stampare la ricevuta di consegna'
                        : 'Ricevuta di consegna'
                  }
                  onClick={() => {
                    if (canPrintDeliveryReceipt && draft) {
                      if (debounceRef.current) {
                        clearTimeout(debounceRef.current);
                        debounceRef.current = null;
                      }
                      if (isDirtyRef.current) {
                        void performSave(false);
                      }
                      setPrintMode('consegna');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <FileCheck className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Ricevuta di consegna</span>
                </button>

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
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/45 px-2.5 text-[13px] font-semibold text-amber-800 dark:text-amber-300 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <WhatsAppIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Invia comunicazione</span>
                </button>

                <button
                  type="button"
                  disabled={isReserving}
                  onClick={onStartNewAcceptance}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nuova accettazione</span>
                </button>
              </div>

              {/* Riepilogo in un unico rigo centrato sotto i pulsanti azione */}
              <h2
                data-testid="repair-header-summary"
                title={fullSummaryTooltip}
                className="w-full truncate text-center text-base font-bold leading-snug text-slate-900 dark:text-slate-100"
              >
                <span className="font-mono tabular-nums">{summaryTitleLabel}</span>
                {draft && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 text-slate-400 dark:text-slate-500">
                      ·
                    </span>
                    <span className="font-mono tabular-nums">{formattedDateTime}</span>
                  </>
                )}
                <span aria-hidden="true" className="mx-1.5 text-slate-400 dark:text-slate-500">
                  ·
                </span>
                <span>{summaryTailText}</span>
              </h2>

              {/* Tasti cambia stato sotto il riepilogo riparazione con evidenziazione pulsante dello stato attuale */}
              {orderedStatuses.length > 0 && (
                <div
                  data-testid="repair-status-buttons"
                  role="group"
                  aria-label="Cambia stato riparazione"
                  className="flex w-full flex-wrap items-center justify-center gap-2 pt-0.5"
                >
                  {orderedStatuses.map((st) => {
                    const isActive = draft?.statusId === st.id;
                    const isKo = isKoRepairStatus(st);
                    const buttonStyle: CSSProperties = isActive
                      ? ({
                          backgroundColor: st.color,
                          borderColor: st.color,
                          color: '#FFFFFF',
                          '--status-pulse-color': st.color,
                        } as CSSProperties)
                      : {
                          borderColor: `${st.color}45`,
                          backgroundColor: `${st.color}12`,
                          color: st.color,
                        };
                    return (
                      <button
                        key={st.id}
                        type="button"
                        data-testid={`status-btn-${st.id}`}
                        data-status-active={isActive ? 'true' : 'false'}
                        aria-pressed={isActive}
                        disabled={actionsDisabled}
                        onClick={() => handleHeaderStatusClick(st)}
                        title={
                          isKo
                            ? 'Imposta KO riparazione e gestisci eventuale costo di diagnosi'
                            : `Imposta stato: ${st.label}`
                        }
                        style={buttonStyle}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${
                          isActive
                            ? 'status-active-pulse ring-2 ring-white/80 dark:ring-slate-900/70 ring-offset-1 ring-offset-white dark:ring-offset-slate-900'
                            : 'hover:brightness-95 dark:hover:brightness-110'
                        }`}
                      >
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0"
                          />
                        )}
                        <StatusIcon iconName={st.icon || 'Clock'} className="h-3.5 w-3.5 shrink-0" />
                        <span>{st.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* Fixed uniform grid of box tabs ("levette dei riquadri") with zero scrollbars */}
        <div
          role="tablist"
          aria-label="Sezioni scheda riparazione"
          data-testid="repair-folder-tabs"
          className={`grid gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shadow-sm ${
            showHistoryTab
              ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-8'
              : 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'
          }`}
        >
          {sheetTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const isComplete = tabCompletion[tab.id];
            const hasError = tabHasError[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`repair-tab-${tab.id}`}
                data-sheet-tab={tab.id}
                aria-selected={isActive}
                aria-controls={`repair-panel-${tab.id}`}
                title={tab.label}
                onClick={() => handleSelectSheetTab(tab.id)}
                className={`flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  isActive
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                    : hasError
                      ? 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/35 text-slate-800 dark:text-slate-100 hover:border-red-300 dark:hover:border-red-800 hover:bg-red-50 dark:hover:bg-red-950/55'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/55 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/90 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <span className="truncate leading-tight">{tab.shortLabel}</span>
                {hasError ? (
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isActive ? 'bg-red-200 ring-2 ring-white/40' : 'bg-red-500'
                    }`}
                    aria-label="Campi obbligatori mancanti"
                  />
                ) : isComplete ? (
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-white' : 'text-emerald-500 dark:text-emerald-400'
                    }`}
                    aria-label="Completato"
                  />
                ) : null}
              </button>
            );
          })}

          {showHistoryTab && (
            <button
              type="button"
              role="tab"
              id="repair-tab-history"
              data-sheet-tab="history"
              aria-selected={activeTab === 'history'}
              aria-controls="repair-panel-history"
              title={`Cronologia operazioni (${operationLogEntries.length})`}
              onClick={() => handleSelectSheetTab('history')}
              className={`flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                activeTab === 'history'
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                  : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/55 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/90 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <History
                className={`h-3.5 w-3.5 shrink-0 ${
                  activeTab === 'history' ? 'text-white/90' : 'text-[var(--app-accent)]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate leading-tight">Cronologia</span>
            </button>
          )}
        </div>
      </div>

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

      {/* Active single sheet card */}
      <div onKeyDown={handleAcceptanceFormKeyDown} className="flex flex-col no-print">
        <div
          data-testid="repair-active-sheet"
          className={`flex flex-col rounded-xl border p-5 sm:p-6 shadow-xs transition-colors ${
            activeTab === 5 && !isRepairSectionEnabled
              ? 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
        {/* Riquadro 1: Riferimento accettazione */}
        {activeTab === 1 && (
        <section
          id="repair-panel-1"
          role="tabpanel"
          aria-labelledby="repair-tab-1"
          data-box-section="1"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5">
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
                Riferimento accettazione
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Non editabile</span>
              </span>
            </div>
          </div>

          {isReserving || !draft ? (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3 animate-pulse" aria-busy="true">
              <div>
                <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
              <div>
                <div className="h-4 w-52 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
              <div>
                <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-2 h-12 w-full rounded-lg bg-slate-100 dark:bg-slate-800/80" />
              </div>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              {/* Campo 0 (a sinistra del progressivo): Barcode del numero progressivo */}
              <TicketBarcodeField ticketNumber={draft.ticketNumber} />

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
                    className="h-[48px] w-full cursor-not-allowed select-all rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3.5 pr-10 font-mono text-base font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100 focus:border-slate-300 dark:focus:border-slate-600 focus:outline-none"
                  />
                  <Lock
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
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
                    className="h-[48px] w-full cursor-not-allowed select-all rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 pl-3.5 pr-10 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-slate-300 dark:focus:border-slate-600 focus:outline-none"
                  />
                  <Lock
                    className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Inserita automaticamente all’apertura della scheda · Non modificabile.
                </p>
              </div>
            </div>
          )}
        </section>
        )}

        {/* Riquadro 2: Dati cliente */}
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
                Dati cliente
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

          {isReserving || !draft ? (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 animate-pulse" aria-busy="true">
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
            <div className="mt-4 space-y-4">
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
        </section>
        )}

        {/* Riquadro 3: Dati del dispositivo */}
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
                              focusNextRequiredField(e.currentTarget);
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
                          if (draft.brand.trim().length > 0 || visibleSuggestedBrands.length === 0) {
                            setBrandDropdownOpen(true);
                            setBrandActiveIndex(-1);
                          }
                        }}
                        onBlur={() => {
                          markFieldTouched('brand');
                          setBrandDropdownOpen(false);
                          setBrandActiveIndex(-1);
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
                              focusNextRequiredField(e.currentTarget);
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

                  {/* 4. IMEI / Seriale (max 15 caratteri) */}
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="rep-imei"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                      >
                        IMEI / Seriale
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
                        maxLength={IMEI_MAX_LENGTH}
                        value={draft.imeiOrSerial}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            imeiOrSerial: sanitizeImeiOrSerial(e.target.value),
                          }))
                        }
                        placeholder="Max 15 caratteri"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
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
                    rows={3}
                    value={
                      typeof draft.aestheticNotes === 'string'
                        ? draft.aestheticNotes
                        : getEffectiveAestheticNotes(draft)
                    }
                    onChange={(e) =>
                      updateDraft((p) => ({ ...p, aestheticNotes: e.target.value }))
                    }
                    placeholder="Annota graffi, crepe vetro, ammaccature scocca, vetro fotocamera lesionato o altri segni riscontrati..."
                    className="min-h-[80px] w-full flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />

                  <div className="flex flex-row gap-2 sm:w-44 sm:shrink-0 sm:flex-col">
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

        {/* Riquadro 4: Descrizione del guasto */}
        {activeTab === 4 && (
        <section
          id="repair-panel-4"
          role="tabpanel"
          aria-labelledby="repair-tab-4"
          data-box-section="4"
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

              {/* Dates, Economic Details & Warranty Flags on a single rebalanced aligned row */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-100 dark:border-slate-800 pt-4 sm:grid-cols-2 lg:grid-cols-[minmax(130px,1.05fr)_minmax(130px,1.05fr)_minmax(190px,1.55fr)_minmax(102px,0.85fr)_minmax(240px,2.95fr)] items-end">
                {/* 2. Data di ingresso */}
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

                {/* 3. Data prevista consegna */}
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

                {/* 4. Preventivo € + tasto Confermato accanto */}
                <div className="min-w-0">
                  <label
                    htmlFor="rep-quote-amount"
                    className="block truncate text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Preventivo €
                  </label>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <div className="relative min-w-0 flex-1">
                      <Euro
                        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500"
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
                        className="h-[38px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-8 pr-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                      />
                    </div>

                    <button
                      id="rep-quote-confirmed-btn"
                      type="button"
                      aria-pressed={Boolean(draft.quoteConfirmed)}
                      onClick={() =>
                        updateDraft((p) => ({ ...p, quoteConfirmed: !p.quoteConfirmed }))
                      }
                      className={`inline-flex h-[38px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        draft.quoteConfirmed
                          ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600 dark:bg-emerald-600 text-white hover:bg-emerald-700 dark:hover:bg-emerald-500'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Confermato</span>
                    </button>
                  </div>
                </div>

                {/* 5. Acconto versato € */}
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

                {/* 6. Flag Garanzia */}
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
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            warrantyExternalManagement: e.target.checked,
                          }))
                        }
                        className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 dark:border-slate-600 accent-amber-600 dark:accent-amber-500"
                      />
                      <span>Gestione garanzia ext</span>
                    </label>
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
          )}
        </section>
        )}

        {/* Riquadro 5: Riparazione eseguita e ricambi utilizzati */}
        {activeTab === 5 && (
        <section
          ref={box5SectionRef}
          id="repair-panel-5"
          role="tabpanel"
          aria-labelledby="repair-tab-5"
          data-box-section="5"
          data-box-5-section="true"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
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

        {/* Riquadro 6: Firma Cliente */}
        {activeTab === 6 && (
        <section
          id="repair-panel-6"
          role="tabpanel"
          aria-labelledby="repair-tab-6"
          data-box-section="6"
          data-box-6-section="true"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5">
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

        {/* Riquadro 7: Allegati */}
        {activeTab === 7 && (
        <section
          id="repair-panel-7"
          role="tabpanel"
          aria-labelledby="repair-tab-7"
          data-box-section="7"
          className="flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                07
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                /
              </span>
              <h3
                id="box-7-heading"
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

        {/* Cronologia operazioni (solo cambi stato e messaggi WhatsApp) */}
        {activeTab === 'history' && draft && !isReserving && (
          <div id="repair-panel-history" role="tabpanel" aria-labelledby="repair-tab-history">
            <OperationHistorySection entries={operationLogEntries} embeddedInSheet />
          </div>
        )}

        {/* Footer di navigazione rapida tra i fogli 01 -> 07 */}
        {typeof activeTab === 'number' && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div>
              {prevTab && (
                <button
                  type="button"
                  data-testid="sheet-prev-btn"
                  onClick={() => setActiveTab(prevTab.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {prevTab.code} {prevTab.label}
                  </span>
                </button>
              )}
            </div>

            <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
              Riquadro {activeTab} di 7
            </span>

            <div>
              {nextTab && (
                <button
                  type="button"
                  data-testid="sheet-next-btn"
                  onClick={() => {
                    pendingNextTabFocusRef.current = nextTab.id;
                    setActiveTab(nextTab.id);
                  }}
                  className="sheet-next-blink inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
                >
                  <span>
                    Avanti: {nextTab.code} {nextTab.label}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
        </div>
      </div>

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
        description="Scegli quali ricambi mostrare nei suggerimenti rapidi del riquadro 5. Le voci nascoste restano comunque suggerite digitando nel campo Ricambi."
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
          onPatternAcquired={handleQrPatternAcquired}
          onClose={() => setShowPatternQrModal(false)}
        />
      )}

      {/* Print Receipt / Delivery Overlay */}
      {draft && (
        <PrintReceiptOverlay
          open={printMode !== null}
          mode={printMode ?? 'accettazione'}
          repair={draft}
          settings={settings}
          statuses={settings.statuses}
          operators={operators}
          currentOperator={currentOperator}
          onClose={() => setPrintMode(null)}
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
    </div>
  );
}
