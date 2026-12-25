import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CopyPlus,
  ExternalLink,
  Filter,
  MessageCircle,
  PlusCircle,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  applyCourtesyDeviceReturnToRepair,
  applyKoDiagnosticFeeToRepair,
  buildStatusChangeRepairUpdate,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  canTransitionRepairToStatus,
  countRepairsByStatus,
  filterAndSortRepairs,
  formatAcceptanceDateTime,
  formatEuro,
  formatSafeItalianDate,
  getDeliveryUrgencyInfo,
  getEffectiveOperationLog,
  getItalianDateInputValue,
  getRepairCalculatedTotalToPay,
  getRepairInfoIndicators,
  getRepairListAmounts,
  getRepairQuoteDecision,
  getRepairUnlockSummary,
  getSortedVisibleStatuses,
  isDeliveredRepairStatus,
  isKoRepairStatus,
  isRepairDeliveryOverdue,
  isSollecitoClearingStatus,
  resolveWhatsAppKindForStatus,
  shouldClearUrgentOnStatusChange,
  shouldPrintDeliveryReceiptOnHandover,
  shouldSuggestWhatsAppForStatus,
  type RepairInfoIndicator,
} from '../../shared/logic';
import type {
  Customer,
  OperationLogEntry,
  Operator,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
} from '../../shared/types';
import { copyTextToClipboard } from '../utils/clipboard';
import { executeConfiguredReceiptPrint } from '../utils/directPrint';
import { StatusIcon } from '../utils/icons';
import type { ReceiptPaperFormat } from '../utils/printReceipt';
import { CourtesyDeviceReturnModal } from './CourtesyDeviceReturnModal';
import { CustomersView } from './CustomersView';
import { DeliveryNotesModal } from './DeliveryNotesModal';
import { KoDiagnosticModal } from './KoDiagnosticModal';
import { PrintReceiptOverlay } from './PrintReceiptOverlay';
import { QuickRepairView } from './QuickRepairView';
import { QuickStatusBadgeMenu } from './QuickStatusBadgeMenu';
import { QuotesSparesView } from './QuotesSparesView';
import { RepairDetailView, type IncompleteAcceptanceInfo } from './RepairDetailView';

export type RepairsSubTab =
  | 'accetta'
  | 'veloce'
  | 'lista'
  | 'ricambi'
  | 'clienti'
  | 'impostazioni'
  | 'dettaglio';

interface RepairsWorkspaceProps {
  subTab: RepairsSubTab;
  onSelectSubTab: (tab: RepairsSubTab, nextRepairId?: string | null) => void;
  repairs: RepairTicket[];
  selectedRepairId: string | null;
  isReservingRepair: boolean;
  reserveRepairError: string;
  onStartNewAcceptance: (prefillCustomer?: Partial<Customer>) => void;
  onRetryReserve: () => void;
  customers: Customer[];
  spares: SparePart[];
  settings: ShopSettings;
  onSaveRepair: (repair: Partial<RepairTicket>) => Promise<RepairTicket>;
  onDeleteRepair: (repair: RepairTicket) => void;
  onDuplicateRepair: (repair: RepairTicket) => void;
  onSaveCustomer: (customer: Partial<Customer>) => Promise<Customer>;
  onDeleteCustomer: (customer: Customer) => void;
  onClearAllCustomers: (payload: {
    adminPassword: string;
    confirmStep1: boolean;
    confirmStep2: boolean;
  }) => Promise<number>;
  onSaveSpare: (spare: Partial<SparePart>) => Promise<SparePart>;
  onDeleteSpare: (spare: SparePart) => void;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  onSaveStateChange: (state: 'idle' | 'saving' | 'saved' | 'error', time?: string) => void;
  onIncompleteAcceptanceChange?: (info: IncompleteAcceptanceInfo | null) => void;
  highlightMissingTrigger?: number;
  externalSearchQuery?: string;
  externalSearchNonce?: number;
  externalCustomerSearchQuery?: string;
  externalCustomerSearchNonce?: number;
  urgentOnlyFilter?: boolean;
  onClearUrgentOnlyFilter?: () => void;
  operatorName?: string;
  operators?: Operator[];
  currentOperator?: Operator | null;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

export function RepairsWorkspace({
  subTab,
  onSelectSubTab,
  repairs,
  selectedRepairId,
  isReservingRepair,
  reserveRepairError,
  onStartNewAcceptance,
  onRetryReserve,
  customers,
  spares,
  settings,
  onSaveRepair,
  onDeleteRepair,
  onDuplicateRepair,
  onSaveCustomer,
  onDeleteCustomer,
  onClearAllCustomers,
  onSaveSpare,
  onDeleteSpare,
  onSaveSettings,
  onSaveStateChange,
  onIncompleteAcceptanceChange,
  highlightMissingTrigger = 0,
  externalSearchQuery,
  externalSearchNonce = 0,
  externalCustomerSearchQuery,
  externalCustomerSearchNonce = 0,
  urgentOnlyFilter = false,
  onClearUrgentOnlyFilter,
  operatorName,
  operators = [],
  currentOperator = null,
  onGoBack,
  backTargetLabel = '',
}: RepairsWorkspaceProps) {
  const defaultWaitingStatusId = useMemo(() => {
    const byId = settings.statuses.find((s) => s.id === 'attesa');
    if (byId) return byId.id;
    const byLabel = settings.statuses.find((s) => /attesa/i.test(s.label));
    return byLabel?.id || 'attesa';
  }, [settings.statuses]);

  const [searchQuery, setSearchQuery] = useState(externalSearchQuery ?? '');
  const [statusFilter, setStatusFilter] = useState<string>(() =>
    urgentOnlyFilter || externalSearchNonce > 0 ? 'all' : defaultWaitingStatusId
  );
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const prevSubTabRef = useRef<RepairsSubTab>(subTab);
  const lastAppliedExternalSearchNonceRef = useRef<number>(externalSearchNonce);

  useEffect(() => {
    if (externalSearchNonce > 0 && externalSearchNonce !== lastAppliedExternalSearchNonceRef.current) {
      lastAppliedExternalSearchNonceRef.current = externalSearchNonce;
      setSearchQuery(externalSearchQuery ?? '');
      setStatusFilter('all');
    }
  }, [externalSearchQuery, externalSearchNonce]);

  useEffect(() => {
    if (urgentOnlyFilter) {
      setStatusFilter('all');
    }
  }, [urgentOnlyFilter]);

  const [openStatusMenuRepairId, setOpenStatusMenuRepairId] = useState<string | null>(null);
  const [updatingStatusRepairId, setUpdatingStatusRepairId] = useState<string | null>(null);
  const [togglingUrgentRepairId, setTogglingUrgentRepairId] = useState<string | null>(null);
  const [pendingKoPrompt, setPendingKoPrompt] = useState<{
    repairId: string;
    status: StatusConfig;
  } | null>(null);
  const [koModalSaving, setKoModalSaving] = useState(false);
  const [pendingCourtesyPrompt, setPendingCourtesyPrompt] = useState<{
    repairId: string;
    status: StatusConfig;
  } | null>(null);
  const [courtesyModalSaving, setCourtesyModalSaving] = useState(false);
  const [pendingDeliveryNotesPrompt, setPendingDeliveryNotesPrompt] = useState<{
    repairId: string;
    status: StatusConfig;
  } | null>(null);
  const [deliveryNotesModalSaving, setDeliveryNotesModalSaving] = useState(false);
  const [pendingListConsegnaPrint, setPendingListConsegnaPrint] = useState<{
    repairId: string;
    status: StatusConfig;
    paperFormat?: ReceiptPaperFormat;
    fallbackNotice?: string;
  } | null>(null);
  const [todayIso, setTodayIso] = useState<string>(() => getItalianDateInputValue(new Date()));
  const autoOverdueTriggeredRef = useRef<Set<string>>(new Set());
  const manuallyDismissedOverdueRef = useRef<Set<string>>(new Set());
  const [detailOpenNonce, setDetailOpenNonce] = useState(0);
  const [focusImeiNonce, setFocusImeiNonce] = useState(0);
  const [toastHovered, setToastHovered] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [statusToast, setStatusToast] = useState<{
    id: string;
    repair: RepairTicket;
    status: StatusConfig;
    suggestWhatsApp: boolean;
    whatsappMessage: string;
    whatsappUrl: string | null;
    copied: boolean;
    error?: string;
    needsImeiAction?: boolean;
  } | null>(null);

  useEffect(() => {
    const prevSubTab = prevSubTabRef.current;
    prevSubTabRef.current = subTab;
    if (subTab !== 'lista') {
      setOpenStatusMenuRepairId(null);
      setPendingKoPrompt(null);
      setPendingCourtesyPrompt(null);
      setPendingDeliveryNotesPrompt(null);
    } else if (
      prevSubTab !== 'lista' &&
      !urgentOnlyFilter &&
      externalSearchNonce === lastAppliedExternalSearchNonceRef.current
    ) {
      setStatusFilter(defaultWaitingStatusId);
    }
  }, [subTab, urgentOnlyFilter, externalSearchNonce, defaultWaitingStatusId]);

  useEffect(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!statusToast || toastHovered) return;
    const durationMs = !statusToast.error && !statusToast.suggestWhatsApp ? 3500 : 9000;
    toastTimerRef.current = setTimeout(() => {
      setStatusToast(null);
    }, durationMs);
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [statusToast, toastHovered]);

  const showStatusChangeToast = (saved: RepairTicket, nextStatus: StatusConfig) => {
    const suggestWhatsApp = shouldSuggestWhatsAppForStatus(nextStatus);
    const whatsappMessage = suggestWhatsApp
      ? buildWhatsAppMessage(
          saved,
          nextStatus.label,
          settings.shopName,
          resolveWhatsAppKindForStatus(nextStatus)
        )
      : '';
    const whatsappUrl = suggestWhatsApp
      ? buildWhatsAppUrl(saved.customerPhone, whatsappMessage)
      : null;
    setStatusToast({
      id: `${saved.id}_${Date.now()}`,
      repair: saved,
      status: nextStatus,
      suggestWhatsApp,
      whatsappMessage,
      whatsappUrl,
      copied: false,
    });
  };

  const dismissOverdueIfLeavingWaiting = (repair: RepairTicket, nextStatus: StatusConfig) => {
    if (
      shouldClearUrgentOnStatusChange(repair.statusId, nextStatus, settings.statuses) &&
      isRepairDeliveryOverdue(repair, todayIso)
    ) {
      const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
      manuallyDismissedOverdueRef.current.add(key);
    }
  };

  const customersById = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) {
      map.set(c.id, c);
    }
    return map;
  }, [customers]);

  const getSecondaryPhone = (repair: RepairTicket): string => {
    const direct = (repair.customerPhone2 || '').trim();
    if (direct) return direct;
    if (repair.customerId) {
      return (customersById.get(repair.customerId)?.phone2 || '').trim();
    }
    return '';
  };

  const openRepairSummary = (repair: RepairTicket) => {
    setDetailOpenNonce((n) => n + 1);
    onSelectSubTab(repair.quickRepair ? 'veloce' : 'dettaglio', repair.id);
  };

  const commitQuickStatusChange = async (repair: RepairTicket, nextStatus: StatusConfig) => {
    setUpdatingStatusRepairId(repair.id);
    try {
      dismissOverdueIfLeavingWaiting(repair, nextStatus);
      const updatedPayload = buildStatusChangeRepairUpdate(
        repair,
        nextStatus,
        settings.statuses,
        operatorName
      );
      const saved = await onSaveRepair(updatedPayload);
      showStatusChangeToast(saved, nextStatus);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair,
        status: nextStatus,
        suggestWhatsApp: false,
        whatsappMessage: '',
        whatsappUrl: null,
        copied: false,
        error: message,
      });
    } finally {
      setUpdatingStatusRepairId(null);
    }
  };

  const handleQuickStatusChange = async (repair: RepairTicket, nextStatus: StatusConfig) => {
    if (isKoRepairStatus(nextStatus)) {
      setPendingKoPrompt({ repairId: repair.id, status: nextStatus });
      return;
    }
    if (nextStatus.id === repair.statusId) return;
    const statusGuard = canTransitionRepairToStatus(repair, nextStatus);
    if (!statusGuard.allowed) {
      setStatusToast({
        id: `err_imei_${Date.now()}`,
        repair,
        status: nextStatus,
        suggestWhatsApp: false,
        whatsappMessage: '',
        whatsappUrl: null,
        copied: false,
        error: statusGuard.reason,
        needsImeiAction: true,
      });
      return;
    }
    if (isDeliveredRepairStatus(nextStatus) && repair.deliveryNotesEnabled) {
      setPendingDeliveryNotesPrompt({ repairId: repair.id, status: nextStatus });
      return;
    }
    if (isDeliveredRepairStatus(nextStatus) && repair.courtesyDeviceDelivered) {
      setPendingCourtesyPrompt({ repairId: repair.id, status: nextStatus });
      return;
    }
    await commitQuickStatusChange(repair, nextStatus);
  };

  const pendingKoRepair = useMemo(() => {
    if (!pendingKoPrompt) return null;
    return repairs.find((r) => r.id === pendingKoPrompt.repairId) || null;
  }, [pendingKoPrompt, repairs]);

  const pendingCourtesyRepair = useMemo(() => {
    if (!pendingCourtesyPrompt) return null;
    return repairs.find((r) => r.id === pendingCourtesyPrompt.repairId) || null;
  }, [pendingCourtesyPrompt, repairs]);

  const pendingDeliveryNotesRepair = useMemo(() => {
    if (!pendingDeliveryNotesPrompt) return null;
    return repairs.find((r) => r.id === pendingDeliveryNotesPrompt.repairId) || null;
  }, [pendingDeliveryNotesPrompt, repairs]);

  const deliveredStatus = useMemo(
    () =>
      getSortedVisibleStatuses(settings.statuses).find((s) => isDeliveredRepairStatus(s)) ??
      settings.statuses.find((s) => isDeliveredRepairStatus(s)) ??
      null,
    [settings.statuses]
  );

  const pendingListConsegnaRepair = useMemo(() => {
    if (!pendingListConsegnaPrint) return null;
    return repairs.find((r) => r.id === pendingListConsegnaPrint.repairId) || null;
  }, [pendingListConsegnaPrint, repairs]);

  const handleListConsegnaClick = async (repair: RepairTicket) => {
    if (!deliveredStatus || updatingStatusRepairId === repair.id) return;
    const currentStatusObj =
      settings.statuses.find((s) => s.id === repair.statusId) ?? repair.statusId;
    if (isDeliveredRepairStatus(currentStatusObj)) return;

    const statusGuard = canTransitionRepairToStatus(repair, deliveredStatus);
    if (!statusGuard.allowed) {
      setStatusToast({
        id: `err_imei_${Date.now()}`,
        repair,
        status: deliveredStatus,
        suggestWhatsApp: false,
        whatsappMessage: '',
        whatsappUrl: null,
        copied: false,
        error: statusGuard.reason,
        needsImeiAction: true,
      });
      return;
    }

    if (shouldPrintDeliveryReceiptOnHandover(repair)) {
      const outcome = await executeConfiguredReceiptPrint({
        repair,
        settings,
        profileKey: 'repairDelivery',
      });
      if (outcome.status === 'printed_directly') {
        await handleQuickStatusChange(repair, deliveredStatus);
      } else {
        setPendingListConsegnaPrint({
          repairId: repair.id,
          status: deliveredStatus,
          paperFormat: outcome.profile.paperFormat,
          fallbackNotice: outcome.notice,
        });
      }
    } else {
      await handleQuickStatusChange(repair, deliveredStatus);
    }
  };

  const handleListDeliveryPrintCompleted = () => {
    const pending = pendingListConsegnaPrint;
    setPendingListConsegnaPrint(null);
    if (!pending) return;
    const targetRepair = repairs.find((r) => r.id === pending.repairId);
    if (!targetRepair) return;
    void handleQuickStatusChange(targetRepair, pending.status);
  };

  const handleConfirmListDeliveryNotes = async () => {
    if (!pendingDeliveryNotesPrompt || !pendingDeliveryNotesRepair) return;
    const nextStatus = pendingDeliveryNotesPrompt.status;
    if (pendingDeliveryNotesRepair.courtesyDeviceDelivered) {
      setPendingDeliveryNotesPrompt(null);
      setPendingCourtesyPrompt({
        repairId: pendingDeliveryNotesRepair.id,
        status: nextStatus,
      });
      return;
    }
    setDeliveryNotesModalSaving(true);
    try {
      await commitQuickStatusChange(pendingDeliveryNotesRepair, nextStatus);
      setPendingDeliveryNotesPrompt(null);
    } finally {
      setDeliveryNotesModalSaving(false);
    }
  };

  const handleConfirmListCourtesyReturn = async () => {
    if (!pendingCourtesyPrompt || !pendingCourtesyRepair) return;
    const nextStatus = pendingCourtesyPrompt.status;
    setCourtesyModalSaving(true);
    setUpdatingStatusRepairId(pendingCourtesyRepair.id);
    try {
      dismissOverdueIfLeavingWaiting(pendingCourtesyRepair, nextStatus);
      const updatedPayload = applyCourtesyDeviceReturnToRepair(
        pendingCourtesyRepair,
        nextStatus,
        settings.statuses,
        operatorName
      );
      const saved = await onSaveRepair(updatedPayload);
      setPendingCourtesyPrompt(null);
      showStatusChangeToast(saved, nextStatus);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair: pendingCourtesyRepair,
        status: nextStatus,
        suggestWhatsApp: false,
        whatsappMessage: '',
        whatsappUrl: null,
        copied: false,
        error: message,
      });
    } finally {
      setCourtesyModalSaving(false);
      setUpdatingStatusRepairId(null);
    }
  };

  const handleConfirmListKoDiagnostic = async (
    chargeDiagnosis: boolean,
    diagnosticFeeAmount: number
  ) => {
    if (!pendingKoPrompt || !pendingKoRepair) return;
    const nextStatus = pendingKoPrompt.status;
    setKoModalSaving(true);
    setUpdatingStatusRepairId(pendingKoRepair.id);
    try {
      dismissOverdueIfLeavingWaiting(pendingKoRepair, nextStatus);
      const updatedPayload = applyKoDiagnosticFeeToRepair(
        pendingKoRepair,
        nextStatus,
        chargeDiagnosis,
        diagnosticFeeAmount,
        {
          statuses: settings.statuses,
          operatorName,
        }
      );
      const saved = await onSaveRepair(updatedPayload);
      setPendingKoPrompt(null);
      showStatusChangeToast(saved, nextStatus);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato KO';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair: pendingKoRepair,
        status: nextStatus,
        suggestWhatsApp: false,
        whatsappMessage: '',
        whatsappUrl: null,
        copied: false,
        error: message,
      });
    } finally {
      setKoModalSaving(false);
      setUpdatingStatusRepairId(null);
    }
  };

  const handleLogWhatsAppCommunication = async (
    repair: RepairTicket,
    info: {
      templateTitle: string;
      phone: string;
      message: string;
      channel: 'whatsapp' | 'copia';
    }
  ) => {
    const excerpt =
      info.message.length > 140 ? `${info.message.slice(0, 140)}…` : info.message;
    const existingLog = getEffectiveOperationLog(repair, settings.statuses);
    const newEntry: OperationLogEntry = {
      id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'whatsapp',
      title:
        info.channel === 'whatsapp'
          ? `Comunicazione WhatsApp: ${info.templateTitle}`
          : `Messaggio copiato (${info.templateTitle})`,
      details: `Destinatario: ${info.phone} · ${excerpt}`,
      timestamp: new Date().toISOString(),
      operatorName: operatorName || repair.assignedOperator || 'Operatore',
    };
    await onSaveRepair({
      ...repair,
      operationLog: [newEntry, ...existingLog],
    });
  };

  // Refresh Italian calendar date periodically so midnight rollovers immediately update urgency and auto-sollecita
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = getItalianDateInputValue(new Date());
      setTodayIso((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const isAutoOverdueEligible = (repair: RepairTicket): boolean => {
    const statusObj =
      settings.statuses.find((s) => s.id === repair.statusId) ?? repair.statusId;
    return !isSollecitoClearingStatus(statusObj) && isRepairDeliveryOverdue(repair, todayIso);
  };

  // Automatically activate and persist "Sollecita" (urgent: true) when today > estimatedDeliveryDate
  useEffect(() => {
    const overdueToActivate = repairs.filter((repair) => {
      const statusObj =
        settings.statuses.find((s) => s.id === repair.statusId) ?? repair.statusId;
      if (isSollecitoClearingStatus(statusObj)) return false;
      if (!isRepairDeliveryOverdue(repair, todayIso)) return false;
      const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
      if (manuallyDismissedOverdueRef.current.has(key)) return false;
      if (repair.urgent) {
        autoOverdueTriggeredRef.current.add(key);
        return false;
      }
      return !autoOverdueTriggeredRef.current.has(key);
    });

    if (overdueToActivate.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const repair of overdueToActivate) {
        if (cancelled) break;
        const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
        autoOverdueTriggeredRef.current.add(key);
        try {
          await onSaveRepair({
            ...repair,
            urgent: true,
          });
        } catch {
          autoOverdueTriggeredRef.current.delete(key);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [repairs, todayIso, onSaveRepair, settings.statuses]);

  const isEffectiveUrgent = (repair: RepairTicket): boolean => {
    if (repair.urgent) return true;
    const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
    if (manuallyDismissedOverdueRef.current.has(key)) return false;
    return isAutoOverdueEligible(repair);
  };

  const handleToggleUrgent = async (repair: RepairTicket) => {
    const nextUrgent = !isEffectiveUrgent(repair);
    const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
    if (!nextUrgent && isAutoOverdueEligible(repair)) {
      manuallyDismissedOverdueRef.current.add(key);
    } else if (nextUrgent) {
      manuallyDismissedOverdueRef.current.delete(key);
    }

    setTogglingUrgentRepairId(repair.id);
    try {
      await onSaveRepair({
        ...repair,
        urgent: nextUrgent,
      });
    } finally {
      setTogglingUrgentRepairId(null);
    }
  };

  const formatEstimatedDeliveryDate = (isoDate?: string): string => {
    if (!isoDate) return '—';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
    if (!match) return isoDate;
    return `${match[3]}/${match[2]}/${match[1]}`;
  };

  const renderEstimatedDeliveryBadge = (
    repair: RepairTicket,
    fallbackColor?: string,
    compactDesktop = false
  ) => {
    const formatted = formatEstimatedDeliveryDate(repair.estimatedDeliveryDate);
    const sizeCls = compactDesktop
      ? 'px-1 py-0.5 text-[0.625rem] tracking-tight'
      : 'px-2 py-0.5 text-xs';
    if (!repair.estimatedDeliveryDate) {
      return (
        <span
          className={`font-mono tabular-nums ${compactDesktop ? 'text-xs' : 'text-xs'}`}
          style={fallbackColor ? { color: fallbackColor } : undefined}
        >
          —
        </span>
      );
    }

    const urgency = getDeliveryUrgencyInfo(repair.estimatedDeliveryDate, repair.statusId, todayIso);

    if (urgency.level === 'overdue') {
      return (
        <span
          data-delivery-urgency="overdue"
          title={urgency.label}
          className={`delivery-pulse-overdue inline-flex max-w-full items-center whitespace-nowrap rounded-md border font-mono font-bold tabular-nums ${sizeCls}`}
        >
          {formatted}
        </span>
      );
    }
    if (urgency.level === 'today') {
      return (
        <span
          data-delivery-urgency="today"
          title={urgency.label}
          className={`delivery-pulse-today inline-flex max-w-full items-center whitespace-nowrap rounded-md border font-mono font-bold tabular-nums ${sizeCls}`}
        >
          {formatted}
        </span>
      );
    }
    if (urgency.level === 'soon') {
      return (
        <span
          data-delivery-urgency="soon"
          title={urgency.label}
          className={`delivery-pulse-soon inline-flex max-w-full items-center whitespace-nowrap rounded-md border font-mono font-bold tabular-nums ${sizeCls}`}
        >
          {formatted}
        </span>
      );
    }
    if (urgency.level === 'ok') {
      return (
        <span
          data-delivery-urgency="ok"
          title={urgency.label}
          className={`inline-flex max-w-full items-center whitespace-nowrap rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300 ${sizeCls}`}
        >
          {formatted}
        </span>
      );
    }

    return (
      <span
        data-delivery-urgency="none"
        title={urgency.label || undefined}
        className="font-mono text-xs tabular-nums"
        style={fallbackColor ? { color: fallbackColor } : undefined}
      >
        {formatted}
      </span>
    );
  };

  const handleCopyToastMessage = async () => {
    if (!statusToast?.whatsappMessage) return;
    const ok = await copyTextToClipboard(statusToast.whatsappMessage);
    if (!ok) return;
    setStatusToast((prev) => (prev ? { ...prev, copied: true } : null));
    const latestRepair =
      repairs.find((r) => r.id === statusToast.repair.id) || statusToast.repair;
    void handleLogWhatsAppCommunication(latestRepair, {
      templateTitle: statusToast.status.label,
      phone: latestRepair.customerPhone || '—',
      message: statusToast.whatsappMessage,
      channel: 'copia',
    });
  };

  const visibleStatuses = useMemo(
    () => getSortedVisibleStatuses(settings.statuses),
    [settings.statuses]
  );

  const getRepairStatusColor = (statusId: string): string => {
    const statusObj =
      settings.statuses.find((s) => s.id === statusId) ??
      visibleStatuses[0] ??
      settings.statuses[0];
    const raw = (statusObj?.color || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
    }
    return '#2563EB';
  };

  const statusCounts = useMemo(
    () => countRepairsByStatus(repairs, settings.statuses),
    [repairs, settings.statuses]
  );

  const filteredRepairs = useMemo(() => {
    const base = filterAndSortRepairs(repairs, {
      query: searchQuery,
      statusFilter,
      sortOrder,
    });
    if (!urgentOnlyFilter) return base;
    return base.filter((repair) => isEffectiveUrgent(repair));
  }, [repairs, searchQuery, statusFilter, sortOrder, urgentOnlyFilter, todayIso]);

  const selectedRepair = useMemo(() => {
    if (!selectedRepairId) return null;
    return repairs.find((r) => r.id === selectedRepairId) || null;
  }, [selectedRepairId, repairs]);

  const quickButtons: {
    id: Exclude<RepairsSubTab, 'dettaglio'>;
    testId?: string;
    label: string;
    icon: typeof PlusCircle;
    activeClass: string;
    inactiveClass: string;
  }[] = [
    {
      id: 'accetta',
      testId: 'new-repair-btn',
      label: 'Riparazione completa',
      icon: PlusCircle,
      activeClass:
        'border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600',
      inactiveClass:
        'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70',
    },
    {
      id: 'veloce',
      testId: 'quick-repair-btn',
      label: 'Riparazione veloce',
      icon: Zap,
      activeClass:
        'border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600',
      inactiveClass:
        'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70',
    },
    {
      id: 'lista',
      label: 'Lista riparazioni',
      icon: ClipboardList,
      activeClass:
        'border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600',
      inactiveClass:
        'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70',
    },
  ];

  const renderSollecitaButton = (repair: RepairTicket, includeDesktopAttr = false) => {
    const urgentActive = isEffectiveUrgent(repair);
    const overdue = isAutoOverdueEligible(repair);
    const tooltipText = urgentActive
      ? overdue
        ? 'Sollecito attivo automaticamente (consegna prevista scaduta) · Clicca per disattivare'
        : 'Riparazione sollecitata dal cliente · Clicca per disattivare'
      : 'Sollecita riparazione · Clicca per segnalare un sollecito del cliente';
    return (
      <button
        type="button"
        {...(includeDesktopAttr ? { 'data-sollecita-btn': repair.id } : {})}
        aria-pressed={urgentActive}
        aria-label={tooltipText}
        disabled={togglingUrgentRepairId === repair.id}
        title={tooltipText}
        onClick={(e) => {
          e.stopPropagation();
          void handleToggleUrgent(repair);
        }}
        className={`inline-flex w-full shrink-0 items-center justify-start whitespace-nowrap rounded-md border font-semibold leading-none transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
          includeDesktopAttr ? 'gap-1 px-1.5 py-1 text-[0.6875rem]' : 'gap-1.5 px-2 py-1.5 text-xs'
        } ${
          urgentActive
            ? 'sollecita-flash'
            : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100'
        }`}
      >
        <BellRing
          className={includeDesktopAttr ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
          aria-hidden="true"
        />
        <span>Sollecita</span>
      </button>
    );
  };

  const renderConsegnaButton = (repair: RepairTicket, compactDesktop = false) => {
    if (!deliveredStatus) return null;
    const currentStatusObj =
      settings.statuses.find((s) => s.id === repair.statusId) ?? repair.statusId;
    const alreadyDelivered = isDeliveredRepairStatus(currentStatusObj);
    const willPrintReceipt = shouldPrintDeliveryReceiptOnHandover(repair);
    const tooltipText = alreadyDelivered
      ? 'Scheda già in stato Consegnato'
      : willPrintReceipt
        ? 'Consegna · Stampa ricevuta di consegna e imposta lo stato su Consegnato'
        : 'Consegna · Totale 0,00 €: imposta direttamente lo stato su Consegnato';
    return (
      <button
        type="button"
        data-testid={
          compactDesktop
            ? `consegna-repair-btn-${repair.id}`
            : `mobile-consegna-repair-btn-${repair.id}`
        }
        aria-label={tooltipText}
        disabled={alreadyDelivered || updatingStatusRepairId === repair.id}
        title={tooltipText}
        onClick={(e) => {
          e.stopPropagation();
          void handleListConsegnaClick(repair);
        }}
        className={`inline-flex w-full shrink-0 items-center justify-start whitespace-nowrap rounded-md border font-semibold leading-none transition-colors disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          compactDesktop ? 'gap-1 px-1.5 py-1 text-[0.6875rem]' : 'gap-1.5 px-2 py-1.5 text-xs'
        } ${
          alreadyDelivered
            ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-700/75 dark:text-emerald-300/75 opacity-70'
            : 'border-blue-600 dark:border-blue-500 bg-blue-600 dark:bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-500 disabled:opacity-50'
        }`}
      >
        <CheckCircle2
          className={compactDesktop ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
          aria-hidden="true"
        />
        <span>Consegna</span>
      </button>
    );
  };

  const renderDeleteRepairButton = (repair: RepairTicket, compactDesktop = false) => (
    <button
      type="button"
      data-testid={
        compactDesktop ? `delete-repair-btn-${repair.id}` : `mobile-delete-repair-btn-${repair.id}`
      }
      aria-label={`Elimina scheda ${repair.ticketNumber}`}
      title={`Elimina scheda ${repair.ticketNumber}`}
      onClick={(e) => {
        e.stopPropagation();
        onDeleteRepair(repair);
      }}
      className={`inline-flex w-full shrink-0 items-center justify-start whitespace-nowrap rounded-md border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/40 font-semibold leading-none text-red-600 dark:text-red-400 transition-colors hover:border-red-400 dark:hover:border-red-600 hover:bg-red-100 dark:hover:bg-red-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 ${
        compactDesktop ? 'gap-1 px-1.5 py-1 text-[0.6875rem]' : 'gap-1.5 px-2 py-1.5 text-xs'
      }`}
    >
      <Trash2
        className={compactDesktop ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
        aria-hidden="true"
      />
      <span>Elimina</span>
    </button>
  );

  const renderDuplicateRepairButton = (repair: RepairTicket, compactDesktop = false) => (
    <button
      type="button"
      data-testid={
        compactDesktop
          ? `duplicate-repair-btn-${repair.id}`
          : `mobile-duplicate-repair-btn-${repair.id}`
      }
      aria-label={`Duplica scheda ${repair.ticketNumber}`}
      title="Duplica scheda (copia tutti i riquadri con data di accettazione odierna)"
      onClick={(e) => {
        e.stopPropagation();
        onDuplicateRepair(repair);
      }}
      className={`inline-flex w-full shrink-0 items-center justify-start whitespace-nowrap rounded-md border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/80 dark:bg-indigo-950/40 font-semibold leading-none text-indigo-600 dark:text-indigo-400 transition-colors hover:border-indigo-400 dark:hover:border-indigo-600 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
        compactDesktop ? 'gap-1 px-1.5 py-1 text-[0.6875rem]' : 'gap-1.5 px-2 py-1.5 text-xs'
      }`}
    >
      <CopyPlus
        className={compactDesktop ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
        aria-hidden="true"
      />
      <span>Duplica</span>
    </button>
  );

  const getRepairInfoBadgeClass = (indicator: RepairInfoIndicator) => {
    switch (indicator.id) {
      case 'privacy':
        return 'border-violet-300 dark:border-violet-700 bg-violet-100 dark:bg-violet-950/70 text-violet-800 dark:text-violet-200';
      case 'aesthetic':
        return 'border-amber-300 dark:border-amber-700 bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200';
      case 'courtesy':
        return 'border-cyan-300 dark:border-cyan-700 bg-cyan-100 dark:bg-cyan-950/70 text-cyan-800 dark:text-cyan-200';
      case 'warranty':
        return 'border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200';
      case 'deliveryNotes':
        return 'border-rose-300 dark:border-rose-700 bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200';
      case 'signature':
        return 'border-fuchsia-300 dark:border-fuchsia-700 bg-fuchsia-100 dark:bg-fuchsia-950/70 text-fuchsia-800 dark:text-fuchsia-200';
      case 'attachments':
        return 'border-blue-300 dark:border-blue-700 bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200';
    }
  };

  const renderRepairInfoBadges = (repair: RepairTicket, compactDesktop = true) => {
    const indicators = getRepairInfoIndicators(repair);
    if (indicators.length === 0) {
      return (
        <span
          data-testid={
            compactDesktop ? `repair-info-cell-${repair.id}` : `mobile-repair-info-cell-${repair.id}`
          }
          className="text-xs text-slate-400 dark:text-slate-500"
        >
          —
        </span>
      );
    }

    const columns: RepairInfoIndicator[][] = [];
    for (let i = 0; i < indicators.length; i += 3) {
      columns.push(indicators.slice(i, i + 3));
    }

    return (
      <div
        data-testid={
          compactDesktop ? `repair-info-cell-${repair.id}` : `mobile-repair-info-cell-${repair.id}`
        }
        className={`flex items-start gap-1 ${compactDesktop ? 'justify-center' : 'justify-start'}`}
      >
        {columns.map((colItems, colIdx) => (
          <div key={colIdx} data-info-col={colIdx} className="flex min-w-0 flex-col gap-0.5">
            {colItems.map((item) => (
              <span
                key={item.id}
                data-info-flag={item.id}
                title={item.tooltip}
                aria-label={item.tooltip}
                className={`inline-block max-w-full truncate rounded border font-semibold leading-tight ${
                  compactDesktop
                    ? 'px-1.5 py-0.5 text-[0.625rem]'
                    : 'px-2 py-0.5 text-[0.6875rem]'
                } ${getRepairInfoBadgeClass(item)}`}
              >
                {item.label}
              </span>
            ))}
          </div>
        ))}
      </div>
    );
  };

  const renderUnlockIndicator = (repair: RepairTicket, compactDesktop = true) => {
    const unlock = getRepairUnlockSummary(repair);
    return (
      <span
        data-testid={
          compactDesktop ? `repair-unlock-badge-${repair.id}` : `mobile-repair-unlock-badge-${repair.id}`
        }
        data-unlock-used={unlock.used ? 'true' : 'false'}
        title={unlock.tooltip}
        className={`inline-flex max-w-full items-center gap-1 rounded-md border font-semibold leading-tight ${
          compactDesktop ? 'px-1.5 py-0.5 text-[0.6875rem]' : 'px-2 py-0.5 text-xs'
        } ${
          unlock.used
            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
            : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
        }`}
      >
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            unlock.used ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
          }`}
          aria-hidden="true"
        />
        <span className="break-words whitespace-normal text-left">{unlock.label}</span>
      </span>
    );
  };

  const renderQuoteAmountBadge = (repair: RepairTicket, compactDesktop = true) => {
    const amounts = getRepairListAmounts(repair);
    const quoteDecision = getRepairQuoteDecision(repair);
    const amountText =
      amounts.quoteAmount !== null
        ? formatEuro(amounts.quoteAmount)
        : quoteDecision === 'accepted'
          ? 'Accettato'
          : quoteDecision === 'rejected'
            ? 'Rifiutato'
            : '—';

    const decisionTitle =
      quoteDecision === 'accepted'
        ? `Preventivo accettato${amounts.quoteAmount !== null ? `: ${formatEuro(amounts.quoteAmount)}` : ''}`
        : quoteDecision === 'rejected'
          ? `Preventivo rifiutato${amounts.quoteAmount !== null ? `: ${formatEuro(amounts.quoteAmount)}` : ''}`
          : amounts.quoteAmount !== null
            ? `Preventivo: ${formatEuro(amounts.quoteAmount)}`
            : 'Nessun preventivo inserito';

    if (quoteDecision === 'accepted') {
      return (
        <span
          data-testid={
            compactDesktop ? `repair-quote-cell-${repair.id}` : `mobile-repair-quote-cell-${repair.id}`
          }
          data-quote-decision="accepted"
          title={decisionTitle}
          className={`inline-flex max-w-full items-center justify-end rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-100 dark:bg-emerald-950/70 font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300 break-words leading-tight ${
            compactDesktop ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs'
          }`}
        >
          {amountText}
        </span>
      );
    }

    if (quoteDecision === 'rejected') {
      return (
        <span
          data-testid={
            compactDesktop ? `repair-quote-cell-${repair.id}` : `mobile-repair-quote-cell-${repair.id}`
          }
          data-quote-decision="rejected"
          title={decisionTitle}
          className={`inline-flex max-w-full items-center justify-end rounded-md border border-red-300 dark:border-red-700 bg-red-100 dark:bg-red-950/70 font-mono font-bold tabular-nums text-red-700 dark:text-red-300 break-words leading-tight ${
            compactDesktop ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs'
          }`}
        >
          {amountText}
        </span>
      );
    }

    return (
      <span
        data-testid={
          compactDesktop ? `repair-quote-cell-${repair.id}` : `mobile-repair-quote-cell-${repair.id}`
        }
        data-quote-decision="none"
        title={decisionTitle}
        className={`font-mono text-xs tabular-nums break-words leading-tight ${
          amounts.quoteAmount !== null
            ? 'font-semibold text-slate-800 dark:text-slate-200'
            : 'text-slate-400 dark:text-slate-500'
        }`}
      >
        {amountText}
      </span>
    );
  };

  const renderTotalToPayAmount = (repair: RepairTicket, compactDesktop = true) => {
    const totalToPay = getRepairCalculatedTotalToPay(repair);
    if (totalToPay === null) {
      return (
        <span
          data-testid={
            compactDesktop
              ? `repair-total-to-pay-cell-${repair.id}`
              : `mobile-repair-total-to-pay-cell-${repair.id}`
          }
          className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500"
        >
          —
        </span>
      );
    }

    return (
      <span
        data-testid={
          compactDesktop
            ? `repair-total-to-pay-cell-${repair.id}`
            : `mobile-repair-total-to-pay-cell-${repair.id}`
        }
        data-total-to-pay={String(totalToPay)}
        title={`Totale da pagare: ${formatEuro(totalToPay)}`}
        className="font-mono text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap"
      >
        {formatEuro(totalToPay)}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {subTab !== 'accetta' &&
        subTab !== 'veloce' &&
        subTab !== 'dettaglio' &&
        subTab !== 'impostazioni' &&
        subTab !== 'clienti' && (
      <div
        data-testid="repairs-sticky-header"
        className={
          subTab === 'lista'
            ? 'sticky top-[var(--app-topbar-h)] z-20 -mx-3 -mt-3 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-3 pt-3 pb-2.5 backdrop-blur-sm sm:-mx-4 sm:-mt-3.5 sm:px-4 sm:pt-3.5 lg:-mx-5 lg:px-5 no-print'
            : 'no-print'
        }
      >
        {/* Row 1: Rapid Navigation Buttons + inline Search/Filter/Sort between Lista riparazioni and Impostazioni */}
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 no-print"
          aria-label="Navigazione rapida e ricerca riparazioni"
        >
          {subTab === 'lista' && onGoBack && (
            <button
              type="button"
              data-testid="repairs-back-btn"
              onClick={onGoBack}
              title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna allo step precedente'}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-sm font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Indietro</span>
            </button>
          )}
          {quickButtons
            .filter((btn) => !(subTab === 'lista' && btn.id === 'lista'))
            .map((btn) => {
              const Icon = btn.icon;
              const active = subTab === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  data-testid={btn.testId}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (btn.id === 'accetta') {
                      onStartNewAcceptance();
                      return;
                    }
                    if (btn.id === 'veloce') {
                      onSelectSubTab('veloce', null);
                      return;
                    }
                    if (btn.id === 'lista' && urgentOnlyFilter) {
                      onClearUrgentOnlyFilter?.();
                    }
                    onSelectSubTab(btn.id, null);
                  }}
                  className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    subTab === 'lista' ? '' : 'flex-1'
                  } ${active ? btn.activeClass : btn.inactiveClass}`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{btn.label}</span>
                </button>
              );
            })}

          {subTab === 'lista' && (
            <>
              <div className="relative flex-1 min-w-[10rem]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Cerca scheda riparazione per cliente, telefono, numero scheda, barcode, dispositivo o IMEI"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca per cliente, telefono, numero scheda, barcode, marca, modello, IMEI..."
                  className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
                />
              </div>

              <div className="relative flex items-center shrink-0">
                <Filter
                  className="pointer-events-none absolute left-3 h-4 w-4 text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                />
                <select
                  aria-label="Filtro avanzato per stato riparazione"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-8 text-sm font-medium text-slate-700 dark:text-slate-200 focus:border-[var(--app-accent)] focus:outline-none"
                >
                  <option value="all">Tutti gli stati ({repairs.length})</option>
                  {settings.statuses
                    .slice()
                    .sort((a, b) => a.order - b.order)
                    .map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label} ({statusCounts[st.id] ?? 0})
                      </option>
                    ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                }
                aria-label="Ordina schede per data"
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <ArrowDownUp className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <span>{sortOrder === 'newest' ? 'Più recenti' : 'Meno recenti'}</span>
              </button>
            </>
          )}
        </div>

        {subTab === 'lista' && (
          /* Row 2: Customizable rapid status counters that wrap onto additional rows without horizontal scrollbars */
          <div
            data-testid="repair-status-counters"
            className="grid grid-cols-[repeat(auto-fit,minmax(min(170px,100%),1fr))] gap-2 no-print"
          >
            {visibleStatuses.map((st) => {
              const count = statusCounts[st.id] ?? 0;
              const isSelected = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`status-counter-${st.id}`}
                  onClick={() => setStatusFilter(isSelected ? 'all' : st.id)}
                  style={
                    isSelected
                      ? {
                          borderColor: st.color,
                          backgroundColor: `${st.color}18`,
                        }
                      : undefined
                  }
                  className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? ''
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${st.color}1f`,
                        color: st.color,
                      }}
                    >
                      <StatusIcon iconName={st.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 text-xs font-semibold leading-tight text-slate-800 dark:text-slate-200 break-words">
                      {st.label}
                    </span>
                  </div>
                  <span
                    className="shrink-0 font-mono text-base font-bold tabular-nums"
                    style={{ color: st.color }}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Sub-view routing */}
      {subTab === 'veloce' && (
        <QuickRepairView
          repair={selectedRepair}
          focusImeiNonce={focusImeiNonce}
          customers={customers}
          spares={spares}
          settings={settings}
          operators={operators}
          currentOperator={currentOperator}
          onSaveRepair={onSaveRepair}
          onSaveSettings={onSaveSettings}
          onSavedTicketSelect={(saved) => onSelectSubTab('veloce', saved.id)}
          onStatusChanged={showStatusChangeToast}
          onOpenFullSheet={(repairId) => {
            setDetailOpenNonce((n) => n + 1);
            onSelectSubTab('dettaglio', repairId);
          }}
          onStartNewQuickRepair={() => onSelectSubTab('veloce', null)}
          onBackToList={() => {
            if (urgentOnlyFilter) {
              onClearUrgentOnlyFilter?.();
            }
            onSelectSubTab('lista', null);
          }}
        />
      )}

      {(subTab === 'accetta' || subTab === 'dettaglio') && (
        <RepairDetailView
          repair={selectedRepair}
          allRepairs={repairs}
          customers={customers}
          isNewAcceptanceMode={subTab === 'accetta'}
          initialTab={subTab === 'accetta' ? 1 : 7}
          navigationNonce={detailOpenNonce}
          focusImeiNonce={focusImeiNonce}
          isReserving={isReservingRepair}
          reserveError={reserveRepairError}
          settings={settings}
          operatorName={operatorName}
          operators={operators}
          currentOperator={currentOperator}
          spares={spares}
          onSaveSpare={onSaveSpare}
          onSaveRepair={onSaveRepair}
          onStatusChanged={showStatusChangeToast}
          onSaveSettings={onSaveSettings}
          onSaveStateChange={onSaveStateChange}
          onRetryReserve={onRetryReserve}
          onStartNewAcceptance={() => {
            onStartNewAcceptance();
          }}
          onDeleteRepair={onDeleteRepair}
          onDuplicateRepair={onDuplicateRepair}
          onOpenRepair={(targetRepairId) => {
            setDetailOpenNonce((n) => n + 1);
            onSelectSubTab('dettaglio', targetRepairId);
          }}
          onSearchByImei={(imei) => {
            const clean = imei.trim();
            if (!clean) return;
            setSearchQuery(clean);
            setStatusFilter('all');
            onClearUrgentOnlyFilter?.();
            onSelectSubTab('lista', null);
          }}
          onIncompleteAcceptanceChange={onIncompleteAcceptanceChange}
          highlightMissingTrigger={highlightMissingTrigger}
          backTargetLabel={backTargetLabel}
          onOpenRepairList={() => {
            if (urgentOnlyFilter) {
              onClearUrgentOnlyFilter?.();
            }
            onSelectSubTab('lista', null);
          }}
          onBack={() => {
            if (onGoBack) {
              onGoBack();
            } else {
              onSelectSubTab('lista', null);
            }
          }}
        />
      )}

      {subTab === 'ricambi' && (
        <QuotesSparesView
          spares={spares}
          settings={settings}
          onSaveSettings={onSaveSettings}
          initialStatusFilter="da_ordinare"
          onSaveSpare={onSaveSpare}
          onDeleteSpare={onDeleteSpare}
          onGoBack={onGoBack}
          backTargetLabel={backTargetLabel}
        />
      )}

      {subTab === 'clienti' && (
        <CustomersView
          customers={customers}
          repairs={repairs}
          settings={settings}
          onSaveSettings={onSaveSettings}
          onSaveCustomer={onSaveCustomer}
          onDeleteCustomer={onDeleteCustomer}
          onClearAllCustomers={onClearAllCustomers}
          onGoBack={onGoBack}
          backTargetLabel={backTargetLabel}
          externalSearchQuery={externalCustomerSearchQuery}
          externalSearchNonce={externalCustomerSearchNonce}
          onStartRepairForCustomer={(cust) => {
            onStartNewAcceptance(cust);
          }}
        />
      )}

      {subTab === 'lista' && (
        <>
          {urgentOnlyFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 dark:border-red-800/80 bg-red-50/90 dark:bg-red-950/40 px-4 py-2.5 text-xs font-semibold text-red-800 dark:text-red-200 no-print">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                <span>
                  Filtro attivo: solo riparazioni sollecitate ({filteredRepairs.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onClearUrgentOnlyFilter?.()}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 dark:border-red-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mostra tutte</span>
              </button>
            </div>
          )}

          <div data-repairs-list-scope="true">
            {/* Mobile Card List (md:hidden) matching exact 17-column fields & actions */}
            <div className="space-y-3 md:hidden">
              {filteredRepairs.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Nessuna scheda riparazione trovata
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                      onClearUrgentOnlyFilter?.();
                    }}
                    className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Ripristina filtri
                  </button>
                </div>
              ) : (
                filteredRepairs.map((repair) => {
                  const customerFullName =
                    `${repair.customerLastName} ${repair.customerFirstName}`.trim() || '—';
                  const secondaryPhone = getSecondaryPhone(repair);
                  const mobileMenuRepairId = `mobile:${repair.id}`;
                  const statusColor = getRepairStatusColor(repair.statusId);
                  const mobileDividerStyle = { borderColor: `${statusColor}28` };
                  return (
                    <div
                      key={repair.id}
                      role="button"
                      tabIndex={0}
                      data-repair-card={repair.id}
                      data-status-color={statusColor}
                      data-preserve-surface="true"
                      aria-label={`Apri scheda ${repair.ticketNumber} di ${customerFullName}`}
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (
                          target?.closest(
                            'button, a, input, select, textarea, [role="menu"], [role="menuitemradio"]'
                          )
                        ) {
                          return;
                        }
                        openRepairSummary(repair);
                      }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openRepairSummary(repair);
                        }
                      }}
                      style={{
                        borderColor: `${statusColor}55`,
                        backgroundImage: `linear-gradient(${statusColor}24, ${statusColor}24)`,
                      }}
                      className="group/card cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5 transition-colors hover:bg-slate-100/90 dark:hover:bg-slate-800/70 active:bg-slate-200/70 dark:active:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                    >
                      {/* Gruppo 1 impilato: N. scheda, Data accettazione, Consegna prevista */}
                      <div className="flex flex-col gap-1">
                        <div
                          data-repair-text-group="ticket-number"
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {repair.ticketNumber}
                          </span>
                          {repair.quickRepair && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-1 py-0.25 text-[10px] font-bold leading-tight text-amber-700 dark:text-amber-300">
                              <Zap className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              <span>Veloce</span>
                            </span>
                          )}
                        </div>
                        <span
                          data-repair-text-group="acceptance-date"
                          className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400"
                          title={`Accettazione: ${formatAcceptanceDateTime(repair.createdAt)}`}
                        >
                          Acc. {formatSafeItalianDate(repair.createdAt)}
                        </span>
                        <div
                          data-repair-text-group="delivery-date"
                          className="flex flex-wrap items-center gap-1.5 text-xs"
                        >
                          {renderEstimatedDeliveryBadge(repair)}
                          {repair.estimatedDeliveryTime && (
                            <span className="font-mono text-[0.6875rem] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                              ore {repair.estimatedDeliveryTime}
                            </span>
                          )}
                        </div>
                        <div
                          data-repair-text-group="status-badge"
                          className="mt-0.5 max-w-full"
                        >
                          <QuickStatusBadgeMenu
                            repairId={mobileMenuRepairId}
                            ticketNumber={repair.ticketNumber}
                            currentStatusId={repair.statusId}
                            statuses={settings.statuses}
                            isOpen={openStatusMenuRepairId === mobileMenuRepairId}
                            isUpdating={updatingStatusRepairId === repair.id}
                            onToggleOpen={setOpenStatusMenuRepairId}
                            onSelectStatus={(nextStatus) =>
                              void handleQuickStatusChange(repair, nextStatus)
                            }
                          />
                        </div>
                      </div>

                      {/* Gruppi 2 e 3 impilati: Cliente/Cellulare/Tel.2 e Dispositivo/Marca/Modello */}
                      <div
                        style={mobileDividerStyle}
                        className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t pt-2.5 text-xs"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-400">
                            Cliente
                          </span>
                          <p
                            data-repair-text-group="customer-name"
                            className="font-semibold text-slate-900 dark:text-slate-100 leading-tight break-words"
                          >
                            {customerFullName}
                          </p>
                          <p
                            data-repair-text-group="customer-phone"
                            className="font-mono tabular-nums text-slate-700 dark:text-slate-300 leading-tight break-words"
                          >
                            {repair.customerPhone || '—'}
                          </p>
                          {secondaryPhone && (
                            <p
                              data-repair-text-group="customer-phone2"
                              className="font-mono text-[0.6875rem] tabular-nums text-slate-500 dark:text-slate-400 leading-tight break-words"
                              title="Telefono 2"
                            >
                              Tel. 2: {secondaryPhone}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-400">
                            Dispositivo
                          </span>
                          <p
                            data-repair-text-group="device-type"
                            className="text-[0.6875rem] font-semibold uppercase tracking-tight text-[var(--app-accent)] leading-tight break-words"
                          >
                            {repair.deviceType || '—'}
                          </p>
                          <p
                            data-repair-text-group="device-brand"
                            className="font-bold text-slate-900 dark:text-slate-100 leading-tight break-words"
                          >
                            {repair.brand || '—'}
                          </p>
                          <p
                            data-repair-text-group="device-model"
                            className="font-medium text-slate-700 dark:text-slate-300 leading-tight break-words"
                          >
                            {repair.model || '—'}
                          </p>
                        </div>
                      </div>

                      <div
                        style={mobileDividerStyle}
                        className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-400">
                            PIN/Segno:
                          </span>
                          <span data-repair-text-group="unlock-badge">
                            {renderUnlockIndicator(repair, false)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-400">
                              Preventivo:
                            </span>
                            <span data-repair-text-group="quote-amount">
                              {renderQuoteAmountBadge(repair, false)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[0.625rem] font-semibold uppercase tracking-wide text-slate-400">
                              Da pagare:
                            </span>
                            <span data-repair-text-group="total-to-pay">
                              {renderTotalToPayAmount(repair, false)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div
                        style={mobileDividerStyle}
                        className="flex flex-wrap items-center justify-between gap-2 border-t pt-2.5"
                      >
                        <div
                          data-repair-text-group="info-badges"
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          {renderRepairInfoBadges(repair, false)}
                        </div>
                        <div
                          data-repair-text-group="action-buttons"
                          className="inline-flex w-fit flex-col gap-1"
                        >
                          {renderSollecitaButton(repair, false)}
                          {renderConsegnaButton(repair, false)}
                          {renderDuplicateRepairButton(repair, false)}
                          {renderDeleteRepairButton(repair, false)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop 8-Column Repairs Table (font scales with global Dimensione caratteri) */}
            <div
              data-testid="repairs-list-table-wrapper"
              className="hidden md:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
            >
              <table
                data-testid="repairs-list-table"
                className="w-full min-w-[64rem] table-fixed border-collapse text-left text-xs"
              >
                <colgroup>
                  <col className="w-[17.5%]" />
                  <col className="w-[19.0%]" />
                  <col className="w-[18.0%]" />
                  <col className="w-[6.5%]" />
                  <col className="w-[7.5%]" />
                  <col className="w-[7.5%]" />
                  <col className="w-[16.0%]" />
                  <col className="w-[8.0%]" />
                </colgroup>
                <thead>
                  <tr
                    data-repair-text-group="table-header"
                    className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-[0.625rem] font-bold uppercase tracking-tight leading-[1.2] text-slate-600 dark:text-slate-300"
                  >
                    <th className="px-2 py-2 align-bottom">
                      <div>N. scheda</div>
                      <div className="text-[0.5625rem] font-semibold text-slate-400 dark:text-slate-500">
                        Accettazione · Consegna · Stato
                      </div>
                    </th>
                    <th className="px-2 py-2 align-bottom">
                      <div>Cliente</div>
                      <div className="text-[0.5625rem] font-semibold text-slate-400 dark:text-slate-500">
                        Cellulare · Telefono 2
                      </div>
                    </th>
                    <th className="px-2 py-2 align-bottom">
                      <div>Dispositivo</div>
                      <div className="text-[0.5625rem] font-semibold text-slate-400 dark:text-slate-500">
                        Marca · Modello
                      </div>
                    </th>
                    <th className="px-1 py-2 align-bottom text-center">PIN / Segno</th>
                    <th className="px-1.5 py-2 align-bottom text-right">Preventivo</th>
                    <th className="px-1.5 py-2 align-bottom text-right">Da pagare</th>
                    <th className="px-1.5 py-2 align-bottom text-center">Info</th>
                    <th className="px-1 py-2 align-bottom text-center">Azioni</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {filteredRepairs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                          Nessuna scheda riparazione trovata
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Modifica i filtri di ricerca o accetta una nuova riparazione.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('all');
                            onClearUrgentOnlyFilter?.();
                          }}
                          className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Ripristina filtri
                        </button>
                      </td>
                    </tr>
                  ) : (
                    filteredRepairs.map((repair) => {
                      const customerFullName =
                        `${repair.customerLastName} ${repair.customerFirstName}`.trim() || '—';
                      const secondaryPhone = getSecondaryPhone(repair);
                      const desktopMenuRepairId = `desktop:${repair.id}`;
                      const statusColor = getRepairStatusColor(repair.statusId);

                      const handleRowClick = (e: ReactMouseEvent<HTMLElement>) => {
                        const target = e.target as HTMLElement | null;
                        if (
                          target?.closest(
                            'button, a, input, select, textarea, [role="menu"], [role="menuitemradio"]'
                          )
                        ) {
                          return;
                        }
                        openRepairSummary(repair);
                      };

                      return (
                        <tr
                          key={repair.id}
                          tabIndex={0}
                          role="button"
                          data-repair-row={repair.id}
                          data-status-color={statusColor}
                          data-preserve-surface="true"
                          aria-label={`Apri scheda ${repair.ticketNumber} di ${customerFullName}`}
                          onClick={handleRowClick}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openRepairSummary(repair);
                            }
                          }}
                          style={{
                            backgroundImage: `linear-gradient(${statusColor}24, ${statusColor}24)`,
                          }}
                          className="group/row cursor-pointer bg-white dark:bg-slate-900 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/70 focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800/70 focus-visible:outline-none active:bg-slate-200/70 dark:active:bg-slate-800"
                        >
                          {/* 1. Numero scheda + Data accettazione + Consegna prevista + Cambia stato */}
                          <td
                            style={{ borderLeftColor: statusColor }}
                            className="border-l-[3px] px-2 py-2 align-middle transition-colors"
                          >
                            <div className="flex flex-col items-start gap-1">
                              <div
                                data-repair-text-group="ticket-number"
                                className="flex flex-wrap items-center gap-1"
                              >
                                <span className="font-mono text-xs font-bold tabular-nums leading-tight break-words text-slate-900 dark:text-slate-100">
                                  {repair.ticketNumber}
                                </span>
                                {repair.quickRepair && (
                                  <span
                                    data-testid={`repair-quick-badge-${repair.id}`}
                                    className="inline-flex items-center gap-0.5 rounded border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/50 px-1 py-0.25 text-[10px] font-bold leading-tight text-amber-700 dark:text-amber-300"
                                  >
                                    <Zap className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                    <span>Veloce</span>
                                  </span>
                                )}
                              </div>
                              <span
                                data-repair-text-group="acceptance-date"
                                className="font-mono text-[0.6875rem] tabular-nums leading-tight whitespace-nowrap text-slate-600 dark:text-slate-400"
                                title={`Accettazione: ${formatAcceptanceDateTime(repair.createdAt)}`}
                              >
                                Acc. {formatSafeItalianDate(repair.createdAt)}
                              </span>
                              <div
                                data-repair-text-group="delivery-date"
                                className="flex flex-wrap items-center gap-1 leading-tight"
                              >
                                {renderEstimatedDeliveryBadge(repair, undefined, true)}
                                {repair.estimatedDeliveryTime && (
                                  <span className="font-mono text-[0.625rem] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                                    ore {repair.estimatedDeliveryTime}
                                  </span>
                                )}
                              </div>
                              <div
                                data-repair-text-group="status-badge"
                                className="mt-0.5 max-w-full"
                              >
                                <QuickStatusBadgeMenu
                                  repairId={desktopMenuRepairId}
                                  ticketNumber={repair.ticketNumber}
                                  currentStatusId={repair.statusId}
                                  statuses={settings.statuses}
                                  size="xs"
                                  isOpen={openStatusMenuRepairId === desktopMenuRepairId}
                                  isUpdating={updatingStatusRepairId === repair.id}
                                  triggerTestId={`status-menu-btn-${repair.id}`}
                                  onToggleOpen={setOpenStatusMenuRepairId}
                                  onSelectStatus={(nextStatus) =>
                                    void handleQuickStatusChange(repair, nextStatus)
                                  }
                                />
                              </div>
                            </div>
                          </td>

                          {/* 2. Cliente + Cellulare + Telefono 2 */}
                          <td className="px-2 py-2 align-middle">
                            <div className="flex flex-col gap-0.5">
                              <span
                                data-repair-text-group="customer-name"
                                className="text-xs font-semibold leading-tight break-words text-slate-900 dark:text-slate-100"
                                title={customerFullName}
                              >
                                {customerFullName}
                              </span>
                              <span
                                data-repair-text-group="customer-phone"
                                className="font-mono text-xs tabular-nums leading-tight break-words text-slate-700 dark:text-slate-300"
                              >
                                {repair.customerPhone || '—'}
                              </span>
                              {secondaryPhone && (
                                <span
                                  data-repair-text-group="customer-phone2"
                                  className="font-mono text-[0.6875rem] tabular-nums leading-tight break-words text-slate-500 dark:text-slate-400"
                                  title="Telefono 2"
                                >
                                  Tel. 2: {secondaryPhone}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* 4. Dispositivo + Marca + Modello */}
                          <td className="px-2 py-2 align-middle">
                            <div className="flex flex-col gap-0.5 leading-tight">
                              {repair.deviceType ? (
                                <span
                                  data-repair-text-group="device-type"
                                  className="text-[0.6875rem] font-semibold uppercase tracking-tight break-words text-[var(--app-accent)]"
                                >
                                  {repair.deviceType}
                                </span>
                              ) : (
                                <span
                                  data-repair-text-group="device-type"
                                  className="text-slate-400 dark:text-slate-500"
                                >
                                  —
                                </span>
                              )}
                              <span
                                data-repair-text-group="device-brand"
                                className="text-xs font-bold break-words text-slate-900 dark:text-slate-100"
                              >
                                {repair.brand || '—'}
                              </span>
                              <span
                                data-repair-text-group="device-model"
                                className="text-xs font-medium break-words text-slate-700 dark:text-slate-300"
                                title={repair.model || undefined}
                              >
                                {repair.model || '—'}
                              </span>
                            </div>
                          </td>

                          {/* 5. PIN / Segno (verde se usata, grigio se vuota) */}
                          <td
                            data-repair-text-group="unlock-badge"
                            className="px-1 py-2 align-middle text-center"
                          >
                            {renderUnlockIndicator(repair, true)}
                          </td>

                          {/* 6. Preventivo (importo verde se accettato, rosso se rifiutato) */}
                          <td
                            data-repair-text-group="quote-amount"
                            className="px-1.5 py-2 align-middle text-right whitespace-nowrap"
                          >
                            {renderQuoteAmountBadge(repair, true)}
                          </td>

                          {/* 7. Da pagare (solo totale calcolato dal campo Totale da pagare in Riquadro 4, grassetto verde) */}
                          <td
                            data-repair-text-group="total-to-pay"
                            className="px-1.5 py-2 align-middle text-right whitespace-nowrap"
                          >
                            {renderTotalToPayAmount(repair, true)}
                          </td>

                          {/* 8. Info (etichette testuali dei flag attivi impilate max 3 per colonna) */}
                          <td
                            data-repair-text-group="info-badges"
                            className="px-1 py-2 align-middle text-center"
                          >
                            {renderRepairInfoBadges(repair, true)}
                          </td>

                          {/* 14. Azioni (Sollecita, Consegna, Duplica, Elimina impilati in un'unica colonna con testo) */}
                          <td
                            data-repair-text-group="action-buttons"
                            className="px-1 py-1.5 align-middle text-center"
                          >
                            <div className="inline-flex w-fit flex-col gap-1">
                              {renderSollecitaButton(repair, true)}
                              {renderConsegnaButton(repair, true)}
                              {renderDuplicateRepairButton(repair, true)}
                              {renderDeleteRepairButton(repair, true)}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Quick Status Save + WhatsApp Notification Toast */}
      {statusToast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="status-toast"
          onMouseEnter={() => setToastHovered(true)}
          onMouseLeave={() => setToastHovered(false)}
          className={`fixed right-4 bottom-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-xl border bg-white dark:bg-slate-900 p-4 shadow-xl ring-1 ring-slate-900/5 dark:ring-white/10 no-print ${
            statusToast.error
              ? 'border-red-200 dark:border-red-800'
              : 'border-slate-200 dark:border-slate-700'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  statusToast.error
                    ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
                    : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                {statusToast.error ? (
                  <>
                    <p className="text-xs font-bold text-red-700 dark:text-red-300">
                      Aggiornamento stato non riuscito
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      {statusToast.error}
                    </p>
                    {statusToast.needsImeiAction && (
                      <button
                        type="button"
                        data-testid="status-toast-fill-imei-btn"
                        onClick={() => {
                          setDetailOpenNonce((n) => n + 1);
                          setFocusImeiNonce((n) => n + 1);
                          onSelectSubTab(
                            statusToast.repair.quickRepair ? 'veloce' : 'dettaglio',
                            statusToast.repair.id
                          );
                          setStatusToast(null);
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 transition-colors"
                      >
                        <span>Compila IMEI / Seriale</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Stato salvato ·{' '}
                      <span className="font-mono">{statusToast.repair.ticketNumber}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-400">
                      {statusToast.repair.customerFirstName}{' '}
                      {statusToast.repair.customerLastName} · {statusToast.repair.brand}{' '}
                      {statusToast.repair.model}
                    </p>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="text-[0.6875rem] text-slate-500 dark:text-slate-400">
                        Nuovo stato:
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.6875rem] font-semibold"
                        style={{
                          borderColor: `${statusToast.status.color}40`,
                          backgroundColor: `${statusToast.status.color}18`,
                          color: statusToast.status.color,
                        }}
                      >
                        <StatusIcon iconName={statusToast.status.icon} className="h-3 w-3" />
                        <span>{statusToast.status.label}</span>
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              aria-label="Chiudi notifica"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!statusToast.error && statusToast.suggestWhatsApp && (
            <div
              data-testid="status-toast-whatsapp-actions"
              className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5"
            >
              {statusToast.whatsappUrl ? (
                <a
                  href={statusToast.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    const latestRepair =
                      repairs.find((r) => r.id === statusToast.repair.id) || statusToast.repair;
                    void handleLogWhatsAppCommunication(latestRepair, {
                      templateTitle: statusToast.status.label,
                      phone: latestRepair.customerPhone || '—',
                      message: statusToast.whatsappMessage,
                      channel: 'whatsapp',
                    });
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Avvisa su WhatsApp</span>
                  <ExternalLink className="h-3 w-3 opacity-80" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      (subTab !== 'accetta' && subTab !== 'dettaglio') ||
                      selectedRepair?.id !== statusToast.repair.id
                    ) {
                      onSelectSubTab('dettaglio', statusToast.repair.id);
                    }
                    setStatusToast(null);
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950 whitespace-nowrap"
                >
                  <span>Telefono mancante · Apri scheda</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyToastMessage()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                {statusToast.copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-400">Copiato</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                    <span>Copia testo</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* KO riparazione · Popup costo di diagnosi dalla lista */}
      <KoDiagnosticModal
        open={Boolean(pendingKoPrompt && pendingKoRepair)}
        repair={pendingKoRepair}
        koStatus={pendingKoPrompt?.status ?? null}
        saving={koModalSaving}
        onCancel={() => setPendingKoPrompt(null)}
        onSave={handleConfirmListKoDiagnostic}
      />

      {/* Note per la consegna · Popup avviso tecnico su cambio stato in Consegnato dalla lista */}
      <DeliveryNotesModal
        open={Boolean(pendingDeliveryNotesPrompt && pendingDeliveryNotesRepair)}
        repair={pendingDeliveryNotesRepair}
        deliveredStatus={pendingDeliveryNotesPrompt?.status ?? null}
        saving={deliveryNotesModalSaving}
        hasCourtesyDeviceStep={Boolean(pendingDeliveryNotesRepair?.courtesyDeviceDelivered)}
        onCancel={() => setPendingDeliveryNotesPrompt(null)}
        onConfirm={handleConfirmListDeliveryNotes}
      />

      {/* Dispositivo di cortesia · Popup promemoria riconsegna su cambio stato in Consegnato */}
      <CourtesyDeviceReturnModal
        open={Boolean(pendingCourtesyPrompt && pendingCourtesyRepair)}
        repair={pendingCourtesyRepair}
        deliveredStatus={pendingCourtesyPrompt?.status ?? null}
        saving={courtesyModalSaving}
        onCancel={() => setPendingCourtesyPrompt(null)}
        onConfirm={handleConfirmListCourtesyReturn}
      />

      {/* Consegna dalla lista · Stampa ricevuta di consegna prima del cambio stato in Consegnato */}
      {pendingListConsegnaRepair && (
        <PrintReceiptOverlay
          open={Boolean(pendingListConsegnaPrint && pendingListConsegnaRepair)}
          mode="consegna"
          profileKey="repairDelivery"
          paperFormat={pendingListConsegnaPrint?.paperFormat}
          directPrintFallbackNotice={pendingListConsegnaPrint?.fallbackNotice}
          repair={pendingListConsegnaRepair}
          settings={settings}
          statuses={settings.statuses}
          operators={operators}
          currentOperator={currentOperator}
          deliveryHandoverFlow
          onDeliveryPrintCompleted={handleListDeliveryPrintCompleted}
          onClose={() => setPendingListConsegnaPrint(null)}
        />
      )}
    </div>
  );
}
