import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Smartphone,
  User,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  applyFaultSuggestionToIssue,
  buildQuickRepairPartSuggestions,
  buildQuickRepairPayload,
  buildStatusChangeRepairUpdate,
  canTransitionRepairToStatus,
  DEFAULT_QUICK_FAULTS,
  DEFAULT_REPAIR_PART_PRESETS,
  DELIVERED_IMEI_REQUIRED_ERROR,
  filterBrandSuggestions,
  filterPresetSuggestions,
  findLiveCustomerMatches,
  formatEuro,
  getItalianDateInputValue,
  getLastIssueSegment,
  getVisibleDeviceBrands,
  getVisiblePresets,
  hasQuickFaultSelected,
  hasValidImeiOrSerialForDelivery,
  IMEI_MAX_LENGTH,
  isDeliveredRepairStatus,
  normalizeDeviceBrands,
  normalizeHiddenDeviceBrands,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeQuickFaults,
  normalizeRepairPartPresets,
  resolveQuickRepairEnterNextFieldId,
  resolveQuickRepairStatuses,
  sanitizeImeiOrSerial,
  sanitizeUnlockPattern,
  shouldPrintDeliveryReceiptOnHandover,
  toggleQuickFaultInIssue,
  validateQuickRepairRequiredFields,
  type QuickRepairRequiredFieldId,
  type QuickRepairStatusOption,
} from '../../shared/logic';
import type {
  Customer,
  Operator,
  PrintProfileKey,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
} from '../../shared/types';
import { executeConfiguredReceiptPrint } from '../utils/directPrint';
import { CourtesyDeviceReturnModal } from './CourtesyDeviceReturnModal';
import { DeliveryNotesModal } from './DeliveryNotesModal';
import { EuroPriceInput } from './EuroPriceInput';
import { ManageBrandsModal } from './ManageBrandsModal';
import { ManagePresetsModal } from './ManagePresetsModal';
import { usePresetSuggestionPrompt } from './PresetSuggestionPromptProvider';
import { PrintReceiptOverlay, type ReceiptPrintMode } from './PrintReceiptOverlay';
import { UnlockPatternPad } from './UnlockPatternPad';
import type { ReceiptPaperFormat } from '../utils/printReceipt';

interface QuickRepairViewProps {
  repair: RepairTicket | null;
  focusImeiNonce?: number;
  customers: Customer[];
  spares?: SparePart[];
  settings: ShopSettings;
  operators: Operator[];
  currentOperator: Operator | null;
  onSaveRepair: (payload: Partial<RepairTicket>) => Promise<RepairTicket>;
  onSaveSettings?: (settings: ShopSettings) => Promise<void>;
  onSavedTicketSelect: (saved: RepairTicket) => void;
  onStatusChanged?: (repair: RepairTicket, nextStatus: StatusConfig) => void;
  onOpenFullSheet: (repairId: string) => void;
  onStartNewQuickRepair: () => void;
  onBackToList: () => void;
}

export function QuickRepairView({
  repair,
  focusImeiNonce = 0,
  customers,
  spares = [],
  settings,
  operators,
  currentOperator,
  onSaveRepair,
  onSaveSettings,
  onSavedTicketSelect,
  onStatusChanged,
  onOpenFullSheet,
  onStartNewQuickRepair,
  onBackToList,
}: QuickRepairViewProps) {
  const { promptAddPresetIfMissing, promptAddPresetSegmentsIfMissing } =
    usePresetSuggestionPrompt();
  const brandFocusRef = useRef('');
  const issueFocusRef = useRef('');
  const notesFocusRef = useRef('');
  const quickStatuses = useMemo(
    () => resolveQuickRepairStatuses(settings.statuses),
    [settings.statuses]
  );

  const defaultStatusId = quickStatuses[0]?.statusId || 'attesa';

  const [customerId, setCustomerId] = useState(repair?.customerId || '');
  const [customerLastName, setCustomerLastName] = useState(repair?.customerLastName || '');
  const [customerFirstName, setCustomerFirstName] = useState(repair?.customerFirstName || '');
  const [customerPhone, setCustomerPhone] = useState(repair?.customerPhone || '');
  const [customerPhone2, setCustomerPhone2] = useState(repair?.customerPhone2 || '');
  const [brand, setBrand] = useState(repair?.brand || '');
  const [model, setModel] = useState(repair?.model || '');
  const [imeiOrSerial, setImeiOrSerial] = useState(repair?.imeiOrSerial || '');
  const [unlockCode, setUnlockCode] = useState(repair?.unlockCode || '');
  const [unlockPattern, setUnlockPattern] = useState<number[]>(
    sanitizeUnlockPattern(repair?.unlockPattern)
  );
  const [reportedIssue, setReportedIssue] = useState(repair?.reportedIssue || '');
  const [quoteAmount, setQuoteAmount] = useState<number>(
    typeof repair?.quoteAmount === 'number' && Number.isFinite(repair.quoteAmount)
      ? repair.quoteAmount
      : 0
  );
  const [quoteDecision, setQuoteDecision] = useState<'none' | 'accepted' | 'rejected'>(
    repair?.quoteConfirmed ? 'accepted' : repair?.quoteRejected ? 'rejected' : 'none'
  );
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState(
    repair?.estimatedDeliveryDate || getItalianDateInputValue(new Date())
  );
  const [estimatedDeliveryTime, setEstimatedDeliveryTime] = useState(
    repair?.estimatedDeliveryTime || ''
  );
  const [repairNotes, setRepairNotes] = useState(repair?.repairNotes || '');
  const [statusId, setStatusId] = useState(repair?.statusId || defaultStatusId);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [imeiDeliveryError, setImeiDeliveryError] = useState(false);
  const [missingFieldIds, setMissingFieldIds] = useState<QuickRepairRequiredFieldId[]>([]);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [showCustomerMatches, setShowCustomerMatches] = useState(false);
  const [brandDropdownOpen, setBrandDropdownOpen] = useState(false);
  const [brandActiveIndex, setBrandActiveIndex] = useState(-1);
  const [showManageBrands, setShowManageBrands] = useState(false);
  const [faultDropdownOpen, setFaultDropdownOpen] = useState(false);
  const [faultActiveIndex, setFaultActiveIndex] = useState(-1);
  const [showManageQuickFaults, setShowManageQuickFaults] = useState(false);
  const [repairNotesDropdownOpen, setRepairNotesDropdownOpen] = useState(false);
  const [repairNotesActiveIndex, setRepairNotesActiveIndex] = useState(-1);
  const [showManageRepairParts, setShowManageRepairParts] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printMode, setPrintMode] = useState<ReceiptPrintMode>('consegna');
  const [printPaperFormat, setPrintPaperFormat] = useState<ReceiptPaperFormat>('a4');
  const [printProfileKey, setPrintProfileKey] = useState<PrintProfileKey>('quickDelivery');
  const [printFallbackNotice, setPrintFallbackNotice] = useState<string>('');
  const [printableRepair, setPrintableRepair] = useState<RepairTicket | null>(repair);
  const [deliveringHandover, setDeliveringHandover] = useState(false);
  const [pendingDeliveryHandoverStatus, setPendingDeliveryHandoverStatus] =
    useState<StatusConfig | null>(null);
  const [pendingDeliveryNotesStatus, setPendingDeliveryNotesStatus] =
    useState<StatusConfig | null>(null);
  const [deliveryNotesModalSaving, setDeliveryNotesModalSaving] = useState(false);
  const [pendingCourtesyStatus, setPendingCourtesyStatus] = useState<StatusConfig | null>(null);
  const [courtesyModalSaving, setCourtesyModalSaving] = useState(false);
  const [handoverTargetRepair, setHandoverTargetRepair] = useState<RepairTicket | null>(null);

  // Sync local form state when switching between tickets or starting a fresh quick repair
  useEffect(() => {
    setCustomerId(repair?.customerId || '');
    setCustomerLastName(repair?.customerLastName || '');
    setCustomerFirstName(repair?.customerFirstName || '');
    setCustomerPhone(repair?.customerPhone || '');
    setCustomerPhone2(repair?.customerPhone2 || '');
    setBrand(repair?.brand || '');
    setModel(repair?.model || '');
    setImeiOrSerial(repair?.imeiOrSerial || '');
    setUnlockCode(repair?.unlockCode || '');
    setUnlockPattern(sanitizeUnlockPattern(repair?.unlockPattern));
    setReportedIssue(repair?.reportedIssue || '');
    setQuoteAmount(
      typeof repair?.quoteAmount === 'number' && Number.isFinite(repair.quoteAmount)
        ? repair.quoteAmount
        : 0
    );
    setQuoteDecision(
      repair?.quoteConfirmed ? 'accepted' : repair?.quoteRejected ? 'rejected' : 'none'
    );
    setEstimatedDeliveryDate(repair?.estimatedDeliveryDate || getItalianDateInputValue(new Date()));
    setEstimatedDeliveryTime(repair?.estimatedDeliveryTime || '');
    setRepairNotes(repair?.repairNotes || '');
    setStatusId(repair?.statusId || defaultStatusId);
    setPrintableRepair(repair);
    setError('');
    setImeiDeliveryError(false);
    setMissingFieldIds([]);
    setSaveFeedback('');
    setShowCustomerMatches(false);
    setBrandDropdownOpen(false);
    setBrandActiveIndex(-1);
    setFaultDropdownOpen(false);
    setFaultActiveIndex(-1);
    setRepairNotesDropdownOpen(false);
    setRepairNotesActiveIndex(-1);
    setPendingDeliveryHandoverStatus(null);
    setPendingDeliveryNotesStatus(null);
    setPendingCourtesyStatus(null);
    setHandoverTargetRepair(null);
  }, [repair?.id, defaultStatusId]);

  useEffect(() => {
    if (!focusImeiNonce) return;
    if (!hasValidImeiOrSerialForDelivery(imeiOrSerial)) {
      setImeiDeliveryError(true);
      setError(DELIVERED_IMEI_REQUIRED_ERROR);
    }
    const timer = window.setTimeout(() => {
      const el = document.getElementById('qr-imei');
      if (el instanceof HTMLInputElement && !el.disabled) {
        el.focus();
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 45);
    return () => window.clearTimeout(timer);
  }, [focusImeiNonce]);

  const allSavedBrands = useMemo(
    () => normalizeDeviceBrands(settings.deviceBrands),
    [settings.deviceBrands]
  );

  const hiddenDeviceBrands = useMemo(
    () => normalizeHiddenDeviceBrands(settings.hiddenDeviceBrands, allSavedBrands),
    [settings.hiddenDeviceBrands, allSavedBrands]
  );

  const hiddenBrandSet = useMemo(() => new Set(hiddenDeviceBrands), [hiddenDeviceBrands]);

  const visibleSuggestedBrands = useMemo(
    () => getVisibleDeviceBrands(allSavedBrands, hiddenDeviceBrands),
    [allSavedBrands, hiddenDeviceBrands]
  );

  const brandAutocompleteMatches = useMemo(
    () => filterBrandSuggestions(allSavedBrands, brand),
    [allSavedBrands, brand]
  );

  const showBrandAutocomplete = useMemo(() => {
    if (!brandDropdownOpen) return false;
    if (brandAutocompleteMatches.length === 0) return false;
    const normalizedInput = brand.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    if (
      normalizedInput.length > 0 &&
      brandAutocompleteMatches.length === 1 &&
      brandAutocompleteMatches[0] === normalizedInput
    ) {
      return false;
    }
    return true;
  }, [brandDropdownOpen, brand, brandAutocompleteMatches]);

  const handleSaveDeviceBrands = async (nextBrands: string[], nextHiddenBrands: string[]) => {
    if (!onSaveSettings) return;
    await onSaveSettings({
      ...settings,
      deviceBrands: nextBrands,
      hiddenDeviceBrands: nextHiddenBrands,
    });
  };

  const handleSelectBrandSuggestion = (brandValue: string) => {
    setBrand(brandValue);
    clearMissingField('qr-brand');
    setError('');
    setBrandDropdownOpen(false);
    setBrandActiveIndex(-1);
  };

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
    () => getLastIssueSegment(reportedIssue),
    [reportedIssue]
  );

  const faultAutocompleteMatches = useMemo(
    () => filterPresetSuggestions(allSavedQuickFaults, activeFaultQuery),
    [allSavedQuickFaults, activeFaultQuery]
  );

  const showFaultAutocomplete = useMemo(() => {
    if (!faultDropdownOpen) return false;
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
  }, [faultDropdownOpen, faultAutocompleteMatches, activeFaultQuery]);

  const handleSaveQuickFaults = async (nextFaults: string[], nextHiddenFaults: string[]) => {
    if (!onSaveSettings) return;
    await onSaveSettings({
      ...settings,
      quickFaults: nextFaults,
      hiddenQuickFaults: nextHiddenFaults,
    });
  };

  const handleToggleQuickFault = (faultValue: string) => {
    setReportedIssue((prev) => {
      const next = toggleQuickFaultInIssue(prev, faultValue);
      if (next.trim()) {
        clearMissingField('qr-issue');
      }
      return next;
    });
    setError('');
  };

  const handleSelectFaultSuggestion = (faultValue: string) => {
    setReportedIssue((prev) => applyFaultSuggestionToIssue(prev, faultValue));
    clearMissingField('qr-issue');
    setError('');
    setFaultDropdownOpen(false);
    setFaultActiveIndex(-1);
  };

  const customerMatches = useMemo(() => {
    const linked = customerId ? customers.find((c) => c.id === customerId) || null : null;
    const byName = findLiveCustomerMatches(
      customers,
      customerLastName,
      customerFirstName,
      linked
    );
    if (byName.length > 0) return byName.slice(0, 5);
    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (phoneDigits.length < 3) return [];
    return customers
      .filter(
        (c) =>
          c.id !== customerId &&
          ((c.phone || '').replace(/\D/g, '').includes(phoneDigits) ||
            (c.phone2 || '').replace(/\D/g, '').includes(phoneDigits))
      )
      .slice(0, 5);
  }, [customers, customerId, customerLastName, customerFirstName, customerPhone]);

  const activeQuickStatus = useMemo<QuickRepairStatusOption>(() => {
    return (
      quickStatuses.find((opt) => opt.statusId === statusId) ||
      quickStatuses[0]
    );
  }, [quickStatuses, statusId]);

  const deliveredStatus = useMemo(
    () =>
      settings.statuses.find((s) => isDeliveredRepairStatus(s)) ??
      quickStatuses.find((opt) => opt.key === 'consegnato')?.statusConfig ??
      null,
    [settings.statuses, quickStatuses]
  );

  const isAlreadyDelivered = useMemo(() => {
    const activeStatusConfig = settings.statuses.find((s) => s.id === statusId) ?? statusId;
    return isDeliveredRepairStatus(activeStatusConfig);
  }, [settings.statuses, statusId]);

  const willPrintDeliveryReceiptOnHandover = useMemo(() => {
    const previewPayload = buildQuickRepairPayload(
      {
        id: repair?.id,
        customerId,
        customerFirstName,
        customerLastName,
        customerPhone,
        customerPhone2,
        brand,
        model,
        imeiOrSerial,
        unlockCode,
        unlockPattern,
        reportedIssue,
        quoteAmount,
        quoteDecision,
        estimatedDeliveryDate,
        estimatedDeliveryTime,
        repairNotes,
        statusId,
      },
      repair
    );
    return shouldPrintDeliveryReceiptOnHandover({
      costItems: previewPayload.costItems ?? [],
      repairDiscount: repair?.repairDiscount,
      depositAmount: repair?.depositAmount,
    });
  }, [
    repair,
    customerId,
    customerFirstName,
    customerLastName,
    customerPhone,
    customerPhone2,
    brand,
    model,
    imeiOrSerial,
    unlockCode,
    unlockPattern,
    reportedIssue,
    quoteAmount,
    quoteDecision,
    estimatedDeliveryDate,
    estimatedDeliveryTime,
    repairNotes,
    statusId,
  ]);

  const allSavedRepairParts = useMemo(
    () => normalizeRepairPartPresets(settings.repairPartPresets),
    [settings.repairPartPresets]
  );

  const hiddenRepairParts = useMemo(
    () => normalizeHiddenRepairPartPresets(settings.hiddenRepairPartPresets, allSavedRepairParts),
    [settings.hiddenRepairPartPresets, allSavedRepairParts]
  );

  const allRepairPartSuggestions = useMemo(
    () => buildQuickRepairPartSuggestions(settings.repairPartPresets, spares),
    [settings.repairPartPresets, spares]
  );

  const activeRepairNotesQuery = useMemo(
    () => getLastIssueSegment(repairNotes),
    [repairNotes]
  );

  const repairNotesAutocompleteMatches = useMemo(
    () => filterPresetSuggestions(allRepairPartSuggestions, activeRepairNotesQuery),
    [allRepairPartSuggestions, activeRepairNotesQuery]
  );

  const showRepairNotesAutocomplete = useMemo(() => {
    if (!repairNotesDropdownOpen) return false;
    if (repairNotesAutocompleteMatches.length === 0) return false;
    const normalizedSegment = activeRepairNotesQuery
      .trim()
      .replace(/\s+/g, ' ')
      .toLocaleUpperCase('it-IT');
    if (
      normalizedSegment.length > 0 &&
      repairNotesAutocompleteMatches.length === 1 &&
      repairNotesAutocompleteMatches[0] === normalizedSegment
    ) {
      return false;
    }
    return true;
  }, [repairNotesDropdownOpen, repairNotesAutocompleteMatches, activeRepairNotesQuery]);

  const handleSaveRepairPartPresets = async (nextParts: string[], nextHiddenParts: string[]) => {
    if (!onSaveSettings) return;
    await onSaveSettings({
      ...settings,
      repairPartPresets: nextParts,
      hiddenRepairPartPresets: nextHiddenParts,
    });
  };

  const applyRepairPartSuggestion = (suggestion: string) => {
    setRepairNotes((prev) => applyFaultSuggestionToIssue(prev, suggestion));
    setRepairNotesDropdownOpen(false);
    setRepairNotesActiveIndex(-1);
  };

  const clearMissingField = (fieldId: QuickRepairRequiredFieldId) => {
    setMissingFieldIds((prev) => (prev.includes(fieldId) ? prev.filter((id) => id !== fieldId) : prev));
  };

  const getRequiredFieldValues = (
    overrides?: Partial<Record<QuickRepairRequiredFieldId, string>>
  ): Record<QuickRepairRequiredFieldId, string> => ({
    'qr-lastname': customerLastName,
    'qr-firstname': customerFirstName,
    'qr-phone': customerPhone,
    'qr-brand': brand,
    'qr-model': model,
    'qr-issue': reportedIssue,
    ...overrides,
  });

  const focusFieldById = (fieldId: QuickRepairRequiredFieldId) => {
    const el = document.getElementById(fieldId);
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      el.focus();
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const handleRequiredFieldEnterKeyDown = (
    e: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    fieldId: QuickRepairRequiredFieldId
  ) => {
    if (e.key !== 'Enter') return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const nextFieldId = resolveQuickRepairEnterNextFieldId(
      fieldId,
      getRequiredFieldValues({ [fieldId]: e.currentTarget.value })
    );
    if (nextFieldId) {
      focusFieldById(nextFieldId);
    }
  };

  const applyCustomerMatch = (cust: Customer) => {
    setCustomerId(cust.id);
    setCustomerLastName(cust.lastName || '');
    setCustomerFirstName(cust.firstName || '');
    setCustomerPhone(cust.phone || '');
    setCustomerPhone2(cust.phone2 || '');
    setMissingFieldIds((prev) =>
      prev.filter(
        (id) =>
          !(id === 'qr-lastname' && (cust.lastName || '').trim()) &&
          !(id === 'qr-firstname' && (cust.firstName || '').trim()) &&
          !(id === 'qr-phone' && (cust.phone || '').trim())
      )
    );
    setShowCustomerMatches(false);
    setError('');
  };

  const validateRequiredDraft = (): string | null => {
    const missing = validateQuickRepairRequiredFields(getRequiredFieldValues());
    if (missing.length > 0) {
      setMissingFieldIds(missing.map((m) => m.id));
      focusFieldById(missing[0].id);
      return `Compila i campi obbligatori: ${missing.map((m) => m.label).join(', ')}.`;
    }
    setMissingFieldIds([]);
    return null;
  };

  const focusImeiInput = () => {
    const el = document.getElementById('qr-imei');
    if (el instanceof HTMLInputElement && !el.disabled) {
      el.focus();
      if (typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const persistQuickRepair = async (overrideStatusId?: string): Promise<RepairTicket | null> => {
    const targetStatusId = overrideStatusId || statusId;
    const targetStatusConfig =
      settings.statuses.find((s) => s.id === targetStatusId) ?? targetStatusId;
    const statusGuard = canTransitionRepairToStatus({ imeiOrSerial }, targetStatusConfig);
    if (!statusGuard.allowed) {
      setImeiDeliveryError(true);
      setError(statusGuard.reason);
      focusImeiInput();
      return null;
    }

    const validationError = validateRequiredDraft();
    if (validationError) {
      setError(validationError);
      return null;
    }

    setSaving(true);
    setError('');
    setImeiDeliveryError(false);
    try {
      const payload = buildQuickRepairPayload(
        {
          id: repair?.id,
          customerId,
          customerFirstName,
          customerLastName,
          customerPhone,
          customerPhone2,
          brand,
          model,
          imeiOrSerial,
          unlockCode,
          unlockPattern,
          reportedIssue,
          quoteAmount,
          quoteDecision,
          estimatedDeliveryDate,
          estimatedDeliveryTime,
          repairNotes,
          statusId: targetStatusId,
        },
        repair
      );
      const saved = await onSaveRepair(payload);
      setPrintableRepair(saved);
      onSavedTicketSelect(saved);
      setStatusId(saved.statusId);
      setSaveFeedback(`Scheda ${saved.ticketNumber} salvata`);
      return saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante il salvataggio della riparazione veloce.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSelectStatus = async (option: QuickRepairStatusOption) => {
    if (saving) return;
    const statusGuard = canTransitionRepairToStatus({ imeiOrSerial }, option.statusConfig);
    if (!statusGuard.allowed) {
      setImeiDeliveryError(true);
      setError(statusGuard.reason);
      focusImeiInput();
      return;
    }
    setImeiDeliveryError(false);
    const previousStatusId = statusId;
    setStatusId(option.statusId);
    setError('');

    // Persist immediately if the ticket already exists or all required fields are filled
    const missing = validateQuickRepairRequiredFields(getRequiredFieldValues());
    if (!repair?.id && missing.length > 0) return;

    const saved = await persistQuickRepair(option.statusId);
    if (!saved) {
      setStatusId(previousStatusId);
      return;
    }
    if (previousStatusId !== option.statusId) {
      onStatusChanged?.(saved, option.statusConfig);
    }
  };

  const handleCycleNextStatus = () => {
    const currentIndex = quickStatuses.findIndex((s) => s.statusId === statusId);
    const nextOption = quickStatuses[(currentIndex + 1) % quickStatuses.length];
    if (nextOption) {
      void handleSelectStatus(nextOption);
    }
  };

  const operatorDisplayName =
    currentOperator?.displayName || currentOperator?.username || 'Operatore';

  const commitDeliveredStatus = async (
    targetRepair: RepairTicket,
    targetDeliveredStatus: StatusConfig,
    clearCourtesyDevice = false
  ) => {
    setSaving(true);
    setError('');
    setImeiDeliveryError(false);
    try {
      const updated = buildStatusChangeRepairUpdate(
        targetRepair,
        targetDeliveredStatus,
        settings.statuses,
        operatorDisplayName
      );
      const nextPayload: Partial<RepairTicket> = clearCourtesyDevice
        ? { ...updated, courtesyDeviceDelivered: false }
        : updated;
      const saved = await onSaveRepair(nextPayload);
      setPrintableRepair(saved);
      onSavedTicketSelect(saved);
      setStatusId(saved.statusId);
      setSaveFeedback(`Scheda ${saved.ticketNumber} consegnata`);
      onStatusChanged?.(saved, targetDeliveredStatus);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Errore durante l’aggiornamento dello stato su Consegnato.'
      );
    } finally {
      setSaving(false);
    }
  };

  const startDeliveryStatusTransition = async (
    targetRepair: RepairTicket,
    targetDeliveredStatus: StatusConfig
  ) => {
    const statusGuard = canTransitionRepairToStatus(targetRepair, targetDeliveredStatus);
    if (!statusGuard.allowed) {
      setImeiDeliveryError(true);
      setError(statusGuard.reason);
      focusImeiInput();
      return;
    }
    if (targetRepair.deliveryNotes?.trim()) {
      setHandoverTargetRepair(targetRepair);
      setPendingDeliveryNotesStatus(targetDeliveredStatus);
      return;
    }
    if (targetRepair.courtesyDeviceDelivered) {
      setHandoverTargetRepair(targetRepair);
      setPendingCourtesyStatus(targetDeliveredStatus);
      return;
    }
    await commitDeliveredStatus(targetRepair, targetDeliveredStatus, false);
  };

  const handleConsegnaClick = async () => {
    if (!deliveredStatus || saving || deliveringHandover || isAlreadyDelivered) {
      return;
    }
    const statusGuard = canTransitionRepairToStatus({ imeiOrSerial }, deliveredStatus);
    if (!statusGuard.allowed) {
      setImeiDeliveryError(true);
      setError(statusGuard.reason);
      focusImeiInput();
      return;
    }
    setDeliveringHandover(true);
    try {
      const saved = await persistQuickRepair();
      if (!saved) return;
      setPrintableRepair(saved);
      if (shouldPrintDeliveryReceiptOnHandover(saved)) {
        const outcome = await executeConfiguredReceiptPrint({
          repair: saved,
          settings,
          profileKey: 'quickDelivery',
        });
        if (outcome.status === 'printed_directly') {
          setSaveFeedback(outcome.message);
          await startDeliveryStatusTransition(saved, deliveredStatus);
        } else {
          setHandoverTargetRepair(saved);
          setPendingDeliveryHandoverStatus(deliveredStatus);
          setPrintMode('consegna');
          setPrintProfileKey('quickDelivery');
          setPrintPaperFormat(outcome.profile.paperFormat);
          setPrintFallbackNotice(outcome.notice ?? '');
          setPrintOpen(true);
        }
      } else {
        await startDeliveryStatusTransition(saved, deliveredStatus);
      }
    } finally {
      setDeliveringHandover(false);
    }
  };

  const handleDeliveryPrintCompleted = () => {
    const targetStatus = pendingDeliveryHandoverStatus;
    const targetRepair = handoverTargetRepair || printableRepair || repair;
    setPendingDeliveryHandoverStatus(null);
    setPrintOpen(false);
    if (targetStatus && targetRepair) {
      void startDeliveryStatusTransition(targetRepair, targetStatus);
    }
  };

  const handleConfirmDeliveryNotes = async () => {
    const targetStatus = pendingDeliveryNotesStatus;
    const targetRepair = handoverTargetRepair || printableRepair || repair;
    if (!targetStatus || !targetRepair) return;
    if (targetRepair.courtesyDeviceDelivered) {
      setPendingDeliveryNotesStatus(null);
      setPendingCourtesyStatus(targetStatus);
      return;
    }
    setDeliveryNotesModalSaving(true);
    try {
      await commitDeliveredStatus(targetRepair, targetStatus, false);
      setPendingDeliveryNotesStatus(null);
      setHandoverTargetRepair(null);
    } finally {
      setDeliveryNotesModalSaving(false);
    }
  };

  const handleConfirmCourtesyReturn = async () => {
    const targetStatus = pendingCourtesyStatus;
    const targetRepair = handoverTargetRepair || printableRepair || repair;
    if (!targetStatus || !targetRepair) return;
    setCourtesyModalSaving(true);
    try {
      await commitDeliveredStatus(targetRepair, targetStatus, true);
      setPendingCourtesyStatus(null);
      setHandoverTargetRepair(null);
    } finally {
      setCourtesyModalSaving(false);
    }
  };

  const handleOpenPrintAcceptanceReceipt = async () => {
    const saved = await persistQuickRepair();
    if (!saved) return;
    setPrintableRepair(saved);
    setPendingDeliveryHandoverStatus(null);
    const outcome = await executeConfiguredReceiptPrint({
      repair: saved,
      settings,
      profileKey: 'quickAcceptance',
    });
    if (outcome.status === 'printed_directly') {
      setSaveFeedback(outcome.message);
      return;
    }
    setPrintMode('accettazione');
    setPrintProfileKey('quickAcceptance');
    setPrintPaperFormat(outcome.profile.paperFormat);
    setPrintFallbackNotice(outcome.notice ?? '');
    setPrintOpen(true);
  };

  const handleOpenPrintDeliveryReceipt = async () => {
    const saved = await persistQuickRepair();
    if (!saved) return;
    setPrintableRepair(saved);
    setPendingDeliveryHandoverStatus(null);
    const outcome = await executeConfiguredReceiptPrint({
      repair: saved,
      settings,
      profileKey: 'quickDelivery',
    });
    if (outcome.status === 'printed_directly') {
      setSaveFeedback(outcome.message);
      return;
    }
    setPrintMode('consegna');
    setPrintProfileKey('quickDelivery');
    setPrintPaperFormat(outcome.profile.paperFormat);
    setPrintFallbackNotice(outcome.notice ?? '');
    setPrintOpen(true);
  };

  const renderStatusIcon = (key: QuickRepairStatusOption['key']) => {
    if (key === 'attesa') return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    if (key === 'pronto') return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    return <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  };

  return (
    <div
      data-testid="quick-repair-view"
      data-repair-form="true"
      className="mx-auto max-w-5xl space-y-4"
    >
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="quick-repair-back-btn"
            onClick={onBackToList}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Lista riparazioni</span>
          </button>

          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Riparazione veloce
                </h1>
                {repair?.ticketNumber ? (
                  <span
                    data-testid="quick-repair-ticket-badge"
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-slate-800 dark:text-slate-200"
                  >
                    #{repair.ticketNumber}
                  </span>
                ) : (
                  <span className="rounded-md border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    Scheda rapida
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Registra rapidamente cliente, dispositivo, guasto, preventivo, consegna e stampa ricevuta.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {repair?.id && (
            <>
              <button
                type="button"
                data-testid="quick-repair-new-btn"
                onClick={onStartNewQuickRepair}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Nuova veloce</span>
              </button>
              <button
                type="button"
                data-testid="quick-repair-open-full-btn"
                onClick={() => onOpenFullSheet(repair.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                <span>Scheda completa</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="quick-repair-print-acceptance-btn"
            disabled={saving}
            onClick={() => void handleOpenPrintAcceptanceReceipt()}
            title="Stampa ricevuta di accettazione su carta a rotolo 80mm con margini minimi"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
          >
            <Receipt className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Ricevuta accettazione</span>
          </button>

          <button
            type="button"
            data-testid="quick-repair-print-delivery-btn"
            disabled={saving || deliveringHandover}
            onClick={() => void handleOpenPrintDeliveryReceipt()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
          >
            <Printer className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Ricevuta di consegna</span>
          </button>

          {deliveredStatus && (
            <button
              type="button"
              data-testid="quick-repair-consegna-btn"
              disabled={saving || deliveringHandover || isAlreadyDelivered}
              title={
                isAlreadyDelivered
                  ? 'Scheda già in stato Consegnato'
                  : willPrintDeliveryReceiptOnHandover
                    ? 'Stampa ricevuta di consegna e imposta lo stato su Consegnato'
                    : 'Totale 0,00 €: imposta direttamente lo stato su Consegnato'
              }
              onClick={() => void handleConsegnaClick()}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold tracking-tight transition-colors disabled:cursor-not-allowed whitespace-nowrap shrink-0 ${
                isAlreadyDelivered
                  ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-700/75 dark:text-emerald-300/75 opacity-70'
                  : 'border-blue-600 dark:border-blue-500 bg-blue-600 dark:bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-500 disabled:opacity-50'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{deliveringHandover ? 'Consegna...' : 'Consegna'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="quick-repair-save-btn"
            disabled={saving || deliveringHandover}
            onClick={() => void persistQuickRepair()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] transition-colors disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{saving ? 'Salvataggio...' : 'Salva'}</span>
          </button>
        </div>
      </div>

      {/* Status Switcher Bar (In attesa / Riparato / Consegnato) */}
      <div
        data-testid="quick-repair-status-group"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 no-print"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Stato lavorazione:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {quickStatuses.map((opt) => {
              const isActive = opt.statusId === statusId;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={`quick-repair-status-${opt.key}`}
                  aria-pressed={isActive}
                  disabled={saving}
                  onClick={() => void handleSelectStatus(opt)}
                  style={
                    isActive
                      ? {
                          backgroundColor: opt.color,
                          borderColor: opt.color,
                          color: '#FFFFFF',
                        }
                      : {
                          borderColor: `${opt.color}55`,
                          color: opt.color,
                          backgroundColor: `${opt.color}12`,
                        }
                  }
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-bold transition-all disabled:opacity-60 ${
                    isActive ? 'shadow-xs ring-2 ring-offset-1 ring-slate-300 dark:ring-slate-600' : 'hover:opacity-90'
                  }`}
                >
                  {renderStatusIcon(opt.key)}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          data-testid="quick-repair-cycle-status-btn"
          disabled={saving}
          onClick={handleCycleNextStatus}
          title="Avanza rapidamente allo stato successivo (In attesa → Riparato → Consegnato)"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
          <span>Cambia stato ({activeQuickStatus.label})</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="quick-repair-error"
          className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300 no-print"
        >
          {error}
        </div>
      )}

      {saveFeedback && !error && (
        <div
          role="status"
          data-testid="quick-repair-feedback"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 no-print"
        >
          <span className="inline-flex items-center gap-1.5">
            <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{saveFeedback}</span>
          </span>
          <span className="font-mono text-[11px] opacity-80">
            Stato attuale: {activeQuickStatus.label}
          </span>
        </div>
      )}

      {/* Main Compact 2-Column Form */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 no-print">
        {/* Left Column: Cliente + Dispositivo & Guasto */}
        <div className="space-y-4 lg:col-span-7">
          {/* Dati del cliente */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Dati del cliente
                </h2>
              </div>
              {customerId && (
                <span className="rounded bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Collegato a rubrica
                </span>
              )}
            </div>

            <div className="relative grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="qr-lastname"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cognome <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="qr-lastname"
                  data-testid="quick-repair-lastname"
                  data-required-field="true"
                  required
                  type="text"
                  value={customerLastName}
                  onFocus={() => setShowCustomerMatches(true)}
                  onKeyDown={(e) => handleRequiredFieldEnterKeyDown(e, 'qr-lastname')}
                  onChange={(e) => {
                    setCustomerLastName(e.target.value);
                    setCustomerId('');
                    setShowCustomerMatches(true);
                    clearMissingField('qr-lastname');
                    setError('');
                  }}
                  placeholder="Es. Rossi"
                  className={`mt-1 h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                    missingFieldIds.includes('qr-lastname')
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="qr-firstname"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Nome <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="qr-firstname"
                  data-testid="quick-repair-firstname"
                  data-required-field="true"
                  required
                  type="text"
                  value={customerFirstName}
                  onFocus={() => setShowCustomerMatches(true)}
                  onKeyDown={(e) => handleRequiredFieldEnterKeyDown(e, 'qr-firstname')}
                  onChange={(e) => {
                    setCustomerFirstName(e.target.value);
                    setCustomerId('');
                    setShowCustomerMatches(true);
                    clearMissingField('qr-firstname');
                    setError('');
                  }}
                  placeholder="Es. Marco"
                  className={`mt-1 h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                    missingFieldIds.includes('qr-firstname')
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="qr-phone"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cellulare / Recapito <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="qr-phone"
                  data-testid="quick-repair-phone"
                  data-required-field="true"
                  required
                  type="tel"
                  value={customerPhone}
                  onFocus={() => setShowCustomerMatches(true)}
                  onKeyDown={(e) => handleRequiredFieldEnterKeyDown(e, 'qr-phone')}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    setCustomerId('');
                    setShowCustomerMatches(true);
                    clearMissingField('qr-phone');
                    setError('');
                  }}
                  placeholder="Es. 333 1234567"
                  className={`mt-1 h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                    missingFieldIds.includes('qr-phone')
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="qr-phone2"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Recapito alternativo
                </label>
                <input
                  id="qr-phone2"
                  data-testid="quick-repair-phone2"
                  type="tel"
                  value={customerPhone2}
                  onChange={(e) => {
                    setCustomerPhone2(e.target.value);
                    setError('');
                  }}
                  placeholder="Recapito alternativo (opzionale)"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>

              {/* Live customer directory suggestions */}
              {showCustomerMatches && !customerId && customerMatches.length > 0 && (
                <div
                  data-testid="quick-repair-customer-matches"
                  className="sm:col-span-2 rounded-lg border border-blue-200 dark:border-blue-800/80 bg-blue-50/70 dark:bg-blue-950/30 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold text-blue-800 dark:text-blue-300">
                      Clienti trovati in rubrica:
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCustomerMatches(false)}
                      className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Chiudi
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {customerMatches.map((cust) => (
                      <button
                        key={cust.id}
                        type="button"
                        onClick={() => applyCustomerMatch(cust)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-slate-800"
                      >
                        <span>
                          {cust.lastName} {cust.firstName}
                        </span>
                        {cust.phone && (
                          <span className="font-mono text-[11px] text-slate-500">{cust.phone}</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Dispositivo e descrizione del guasto */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <Smartphone className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Dispositivo e descrizione del guasto
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="qr-brand"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Marca <span className="text-red-500" aria-hidden="true">*</span>
                  </label>
                  {onSaveSettings && (
                    <button
                      type="button"
                      onClick={() => setShowManageBrands(true)}
                      className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                    >
                      Modifica elenco suggerimenti
                    </button>
                  )}
                </div>

                <div className="relative mt-1">
                  <input
                    id="qr-brand"
                    data-testid="quick-repair-brand"
                    data-required-field="true"
                    required
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={showBrandAutocomplete}
                    aria-controls="qr-brand-suggestions-listbox"
                    type="text"
                    value={brand}
                    onFocus={() => {
                      brandFocusRef.current = brand;
                      if (brand.trim().length > 0 || visibleSuggestedBrands.length === 0) {
                        setBrandDropdownOpen(true);
                        setBrandActiveIndex(-1);
                      }
                    }}
                    onBlur={() => {
                      setBrandDropdownOpen(false);
                      setBrandActiveIndex(-1);
                      const currentVal = brand.trim();
                      if (currentVal && currentVal !== brandFocusRef.current.trim()) {
                        promptAddPresetIfMissing({
                          key: 'deviceBrands',
                          value: currentVal,
                        });
                      }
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
                        return;
                      }
                      if (e.key === 'ArrowUp' && showBrandAutocomplete) {
                        e.preventDefault();
                        setBrandActiveIndex((prev) =>
                          prev > 0 ? prev - 1 : brandAutocompleteMatches.length - 1
                        );
                        return;
                      }
                      if (e.key === 'Enter' && showBrandAutocomplete) {
                        const targetIndex = brandActiveIndex >= 0 ? brandActiveIndex : 0;
                        const chosen = brandAutocompleteMatches[targetIndex];
                        if (chosen) {
                          e.preventDefault();
                          handleSelectBrandSuggestion(chosen);
                          const nextFieldId = resolveQuickRepairEnterNextFieldId(
                            'qr-brand',
                            getRequiredFieldValues({ 'qr-brand': chosen })
                          );
                          if (nextFieldId) {
                            focusFieldById(nextFieldId);
                          }
                          return;
                        }
                      }
                      if (e.key === 'Escape' && brandDropdownOpen) {
                        e.preventDefault();
                        setBrandDropdownOpen(false);
                        setBrandActiveIndex(-1);
                        return;
                      }
                      handleRequiredFieldEnterKeyDown(e, 'qr-brand');
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setBrand(nextValue);
                      clearMissingField('qr-brand');
                      setError('');
                      setBrandDropdownOpen(nextValue.trim().length > 0);
                      setBrandActiveIndex(-1);
                    }}
                    placeholder="es. APPLE, SAMSUNG..."
                    className={`h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                      missingFieldIds.includes('qr-brand')
                        ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />

                  {showBrandAutocomplete && (
                    <ul
                      id="qr-brand-suggestions-listbox"
                      role="listbox"
                      aria-label="Suggerimenti marche salvate"
                      className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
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

                {visibleSuggestedBrands.length > 0 ? (
                  <div
                    role="group"
                    aria-label="Marche suggerite"
                    data-testid="quick-repair-brand-suggestions"
                    className="mt-2 flex flex-wrap gap-1.5"
                  >
                    {visibleSuggestedBrands.map((brandOption) => {
                      const isActive =
                        brand.trim().toLocaleUpperCase('it-IT') === brandOption;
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

              <div>
                <label
                  htmlFor="qr-model"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Modello <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                <input
                  id="qr-model"
                  data-testid="quick-repair-model"
                  data-required-field="true"
                  required
                  type="text"
                  value={model}
                  onKeyDown={(e) => handleRequiredFieldEnterKeyDown(e, 'qr-model')}
                  onChange={(e) => {
                    setModel(e.target.value);
                    clearMissingField('qr-model');
                    setError('');
                  }}
                  placeholder="Es. iPhone 15 Pro, Galaxy S24..."
                  className={`mt-1 h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                    missingFieldIds.includes('qr-model')
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="qr-imei"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    IMEI / Seriale <span className="text-red-500" aria-hidden="true">*</span>
                  </label>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      imeiOrSerial.length >= IMEI_MAX_LENGTH
                        ? 'font-semibold text-[var(--app-accent)]'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {imeiOrSerial.length}/{IMEI_MAX_LENGTH}
                  </span>
                </div>
                <input
                  id="qr-imei"
                  data-testid="quick-repair-imei"
                  type="text"
                  aria-required="true"
                  aria-invalid={
                    imeiDeliveryError && !hasValidImeiOrSerialForDelivery(imeiOrSerial)
                  }
                  maxLength={IMEI_MAX_LENGTH}
                  value={imeiOrSerial}
                  onChange={(e) => {
                    const nextImei = sanitizeImeiOrSerial(e.target.value);
                    setImeiOrSerial(nextImei);
                    if (hasValidImeiOrSerialForDelivery(nextImei)) {
                      setImeiDeliveryError(false);
                      setError((prev) => (prev === DELIVERED_IMEI_REQUIRED_ERROR ? '' : prev));
                    }
                  }}
                  placeholder="Obbligatorio per stato Consegnato (max 15 caratteri)"
                  className={`mt-1 h-10 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    imeiDeliveryError && !hasValidImeiOrSerialForDelivery(imeiOrSerial)
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15 focus:border-red-500 focus:ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                  }`}
                />
                {imeiDeliveryError && !hasValidImeiOrSerialForDelivery(imeiOrSerial) && (
                  <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                    Inserisci almeno 1 carattere per impostare lo stato su Consegnato
                  </p>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="qr-issue"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Descrizione del guasto <span className="text-red-500" aria-hidden="true">*</span>
                </label>
                {onSaveSettings && (
                  <button
                    type="button"
                    data-testid="quick-repair-manage-faults-btn"
                    onClick={() => setShowManageQuickFaults(true)}
                    className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                  >
                    Modifica elenco suggerimenti
                  </button>
                )}
              </div>

              {visibleSuggestedQuickFaults.length > 0 ? (
                <div
                  role="group"
                  aria-label="Guasti rapidi suggeriti"
                  data-testid="quick-repair-fault-suggestions"
                  className="mt-2 flex flex-wrap gap-1.5"
                >
                  {visibleSuggestedQuickFaults.map((faultOption) => {
                    const isActive = hasQuickFaultSelected(reportedIssue, faultOption);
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
                  id="qr-issue"
                  data-testid="quick-repair-issue"
                  data-required-field="true"
                  required
                  rows={3}
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showFaultAutocomplete}
                  aria-controls="qr-fault-suggestions-listbox"
                  value={reportedIssue}
                  onFocus={() => {
                    issueFocusRef.current = reportedIssue;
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
                      reportedIssue.trim() &&
                      reportedIssue.trim() !== issueFocusRef.current.trim()
                    ) {
                      promptAddPresetSegmentsIfMissing({
                        key: 'quickFaults',
                        text: reportedIssue,
                      });
                    }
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
                      return;
                    }
                    if (e.key === 'ArrowUp' && showFaultAutocomplete) {
                      e.preventDefault();
                      setFaultActiveIndex((prev) =>
                        prev > 0 ? prev - 1 : faultAutocompleteMatches.length - 1
                      );
                      return;
                    }
                    if (e.key === 'Enter' && !e.shiftKey && showFaultAutocomplete) {
                      const targetIndex = faultActiveIndex >= 0 ? faultActiveIndex : 0;
                      const chosen = faultAutocompleteMatches[targetIndex];
                      if (chosen) {
                        e.preventDefault();
                        handleSelectFaultSuggestion(chosen);
                        return;
                      }
                    }
                    if (e.key === 'Escape' && faultDropdownOpen) {
                      e.preventDefault();
                      setFaultDropdownOpen(false);
                      setFaultActiveIndex(-1);
                      return;
                    }
                    handleRequiredFieldEnterKeyDown(e, 'qr-issue');
                  }}
                  onChange={(e) => {
                    const nextValue = e.target.value;
                    setReportedIssue(nextValue);
                    clearMissingField('qr-issue');
                    setError('');
                    setFaultDropdownOpen(getLastIssueSegment(nextValue).length > 0);
                    setFaultActiveIndex(-1);
                  }}
                  placeholder="Seleziona uno o più guasti rapidi oppure descrivi manualmente il problema riscontrato..."
                  className={`w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 ${
                    missingFieldIds.includes('qr-issue')
                      ? 'border-red-400 dark:border-red-500 ring-2 ring-red-500/15'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />

                {showFaultAutocomplete && (
                  <ul
                    id="qr-fault-suggestions-listbox"
                    data-testid="quick-repair-fault-autocomplete"
                    role="listbox"
                    aria-label="Suggerimenti guasti salvati"
                    className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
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
            </div>

            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
              <div>
                <label
                  htmlFor="qr-unlock-code"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Codice di sblocco (PIN / Password)
                </label>
                <input
                  id="qr-unlock-code"
                  data-testid="quick-repair-unlock-code"
                  data-allow-unlock-symbols="true"
                  type="text"
                  value={unlockCode}
                  onChange={(e) => setUnlockCode(e.target.value)}
                  placeholder="es. 123456"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>

              <div data-testid="quick-repair-unlock-pattern">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Segno di sblocco
                </span>
                <UnlockPatternPad
                  value={unlockPattern}
                  onChange={setUnlockPattern}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Preventivo di spesa, Orario di consegna, Riparazione eseguita */}
        <div className="space-y-4 lg:col-span-5">
          {/* Preventivo di spesa (Accettato / Rifiutato) */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Preventivo di spesa
              </h2>
              {quoteAmount > 0 && (
                <span className="font-mono text-sm font-bold tabular-nums text-[var(--app-accent)]">
                  {formatEuro(quoteAmount)}
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="qr-quote-amount"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Importo preventivo (€)
              </label>
              <EuroPriceInput
                id="qr-quote-amount"
                data-testid="quick-repair-quote-amount"
                value={quoteAmount}
                onValueChange={setQuoteAmount}
                placeholder="0,00"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Esito preventivo
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="quick-repair-quote-accepted-btn"
                  aria-pressed={quoteDecision === 'accepted'}
                  onClick={() =>
                    setQuoteDecision((prev) => (prev === 'accepted' ? 'none' : 'accepted'))
                  }
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                    quoteDecision === 'accepted'
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                      : 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Accettato</span>
                </button>

                <button
                  type="button"
                  data-testid="quick-repair-quote-rejected-btn"
                  aria-pressed={quoteDecision === 'rejected'}
                  onClick={() =>
                    setQuoteDecision((prev) => (prev === 'rejected' ? 'none' : 'rejected'))
                  }
                  className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors ${
                    quoteDecision === 'rejected'
                      ? 'border-red-600 bg-red-600 text-white shadow-xs'
                      : 'border-red-200 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60'
                  }`}
                >
                  <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Rifiutato</span>
                </button>
              </div>
            </div>
          </section>

          {/* Orario di consegna */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <Clock className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Orario di consegna
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qr-delivery-time"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Orario previsto
                </label>
                <input
                  id="qr-delivery-time"
                  data-testid="quick-repair-delivery-time"
                  type="time"
                  value={estimatedDeliveryTime}
                  onChange={(e) => setEstimatedDeliveryTime(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="qr-delivery-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Data consegna
                </label>
                <input
                  id="qr-delivery-date"
                  data-testid="quick-repair-delivery-date"
                  type="date"
                  value={estimatedDeliveryDate}
                  onChange={(e) => setEstimatedDeliveryDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>
            </div>
          </section>

          {/* Riparazione eseguita */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Riparazione eseguita
                </h2>
              </div>
              {onSaveSettings && (
                <button
                  type="button"
                  data-testid="quick-repair-manage-parts-btn"
                  onClick={() => setShowManageRepairParts(true)}
                  className="text-[11px] font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
                >
                  Modifica elenco suggerimenti
                </button>
              )}
            </div>

            <div className="relative">
              <textarea
                id="qr-notes"
                data-testid="quick-repair-notes"
                rows={4}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showRepairNotesAutocomplete}
                aria-controls="qr-notes-suggestions-listbox"
                value={repairNotes}
                onFocus={() => {
                  notesFocusRef.current = repairNotes;
                  if (activeRepairNotesQuery.trim().length > 0) {
                    setRepairNotesDropdownOpen(true);
                    setRepairNotesActiveIndex(-1);
                  }
                }}
                onBlur={() => {
                  setRepairNotesDropdownOpen(false);
                  setRepairNotesActiveIndex(-1);
                  if (
                    repairNotes.trim() &&
                    repairNotes.trim() !== notesFocusRef.current.trim()
                  ) {
                    promptAddPresetSegmentsIfMissing({
                      key: 'repairPartPresets',
                      text: repairNotes,
                    });
                  }
                }}
                onChange={(e) => {
                  const nextValue = e.target.value;
                  setRepairNotes(nextValue);
                  setRepairNotesDropdownOpen(getLastIssueSegment(nextValue).trim().length > 0);
                  setRepairNotesActiveIndex(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    if (!repairNotesDropdownOpen && repairNotesAutocompleteMatches.length > 0) {
                      e.preventDefault();
                      setRepairNotesDropdownOpen(true);
                      setRepairNotesActiveIndex(0);
                    } else if (showRepairNotesAutocomplete && repairNotesAutocompleteMatches.length > 0) {
                      e.preventDefault();
                      setRepairNotesActiveIndex((prev) =>
                        prev < repairNotesAutocompleteMatches.length - 1 ? prev + 1 : 0
                      );
                    }
                  } else if (e.key === 'ArrowUp' && showRepairNotesAutocomplete) {
                    e.preventDefault();
                    setRepairNotesActiveIndex((prev) =>
                      prev > 0 ? prev - 1 : repairNotesAutocompleteMatches.length - 1
                    );
                  } else if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    showRepairNotesAutocomplete &&
                    repairNotesActiveIndex >= 0
                  ) {
                    const chosen = repairNotesAutocompleteMatches[repairNotesActiveIndex];
                    if (chosen) {
                      e.preventDefault();
                      applyRepairPartSuggestion(chosen);
                    }
                  } else if (e.key === 'Escape' && repairNotesDropdownOpen) {
                    e.preventDefault();
                    setRepairNotesDropdownOpen(false);
                    setRepairNotesActiveIndex(-1);
                  }
                }}
                placeholder="Digita ricambi o intervento eseguito (es. DISPLAY OLED, BATTERIA...)"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              />

              {showRepairNotesAutocomplete && (
                <ul
                  id="qr-notes-suggestions-listbox"
                  data-testid="quick-repair-notes-suggestions"
                  role="listbox"
                  aria-label="Suggerimenti ricambi esistenti"
                  className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                >
                  {repairNotesAutocompleteMatches.map((partOption, idx) => {
                    const isHighlighted = idx === repairNotesActiveIndex;
                    return (
                      <li key={partOption} role="option" aria-selected={isHighlighted}>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => applyRepairPartSuggestion(partOption)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                            isHighlighted
                              ? 'bg-sky-50 dark:bg-sky-950/50 text-[var(--app-accent)]'
                              : 'text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span className="font-semibold">{partOption}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Editable device brands modal (shared with Riquadro 2) */}
      {onSaveSettings && (
        <ManageBrandsModal
          open={showManageBrands}
          brands={allSavedBrands}
          hiddenBrands={hiddenDeviceBrands}
          onSaveBrands={handleSaveDeviceBrands}
          onClose={() => setShowManageBrands(false)}
        />
      )}

      {/* Editable quick faults modal (shared with Riquadro 3) */}
      {onSaveSettings && (
        <ManagePresetsModal
          open={showManageQuickFaults}
          title="Gestisci guasti rapidi"
          description="Scegli quali guasti mostrare nei tasti rapidi della scheda. Le voci nascoste restano comunque suggerite digitando nella descrizione del guasto."
          itemLabelSingular="guasto"
          listHeading="Elenco guasti salvati"
          inputPlaceholder="Nuovo guasto rapido (es. TOUCH NON RISPONDE)"
          inputId="quick-repair-fault-manager-new-input"
          items={allSavedQuickFaults}
          hiddenItems={hiddenQuickFaults}
          defaultItems={DEFAULT_QUICK_FAULTS}
          onSave={handleSaveQuickFaults}
          onClose={() => setShowManageQuickFaults(false)}
        />
      )}

      {/* Editable repair spare parts presets modal (shared with Riquadro 4) */}
      {onSaveSettings && (
        <ManagePresetsModal
          open={showManageRepairParts}
          title="Gestisci elenco ricambi"
          description="Modifica i ricambi suggeriti durante la compilazione di Riparazione eseguita (condiviso con la scheda riparazione completa)."
          itemLabelSingular="ricambio"
          listHeading="Elenco ricambi salvati"
          inputPlaceholder="Nuovo ricambio (es. DISPLAY ORIGINALE)"
          inputId="quick-repair-part-manager-new-input"
          items={allSavedRepairParts}
          hiddenItems={hiddenRepairParts}
          defaultItems={DEFAULT_REPAIR_PART_PRESETS}
          onSave={handleSaveRepairPartPresets}
          onClose={() => setShowManageRepairParts(false)}
        />
      )}

      {/* Print Receipt Overlay (configured format from Impostazioni di stampa) */}
      {printableRepair && (
        <PrintReceiptOverlay
          open={printOpen}
          mode={printMode}
          paperFormat={printPaperFormat}
          profileKey={printProfileKey}
          directPrintFallbackNotice={printFallbackNotice || undefined}
          repair={printableRepair}
          settings={settings}
          statuses={settings.statuses}
          operators={operators}
          currentOperator={currentOperator}
          deliveryHandoverFlow={pendingDeliveryHandoverStatus !== null}
          onDeliveryPrintCompleted={handleDeliveryPrintCompleted}
          onClose={() => {
            setPrintOpen(false);
            setPendingDeliveryHandoverStatus(null);
            setPrintFallbackNotice('');
          }}
        />
      )}

      {/* Note per la consegna · Popup avviso tecnico su cambio stato in Consegnato */}
      <DeliveryNotesModal
        open={Boolean(pendingDeliveryNotesStatus && (handoverTargetRepair || printableRepair || repair))}
        repair={handoverTargetRepair || printableRepair || repair}
        deliveredStatus={pendingDeliveryNotesStatus}
        saving={deliveryNotesModalSaving}
        hasCourtesyDeviceStep={Boolean((handoverTargetRepair || printableRepair || repair)?.courtesyDeviceDelivered)}
        onCancel={() => {
          setPendingDeliveryNotesStatus(null);
          setHandoverTargetRepair(null);
        }}
        onConfirm={handleConfirmDeliveryNotes}
      />

      {/* Dispositivo di cortesia · Popup promemoria riconsegna su cambio stato in Consegnato */}
      <CourtesyDeviceReturnModal
        open={Boolean(pendingCourtesyStatus && (handoverTargetRepair || printableRepair || repair))}
        repair={handoverTargetRepair || printableRepair || repair}
        deliveredStatus={pendingCourtesyStatus}
        saving={courtesyModalSaving}
        onCancel={() => {
          setPendingCourtesyStatus(null);
          setHandoverTargetRepair(null);
        }}
        onConfirm={handleConfirmCourtesyReturn}
      />
    </div>
  );
}
