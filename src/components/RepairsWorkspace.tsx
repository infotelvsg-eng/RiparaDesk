import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  ArrowDownUp,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CopyPlus,
  ExternalLink,
  FileCheck,
  Filter,
  History,
  MessageCircle,
  Paperclip,
  PlusCircle,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Signature,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  applyCourtesyDeviceReturnToRepair,
  applyKoDiagnosticFeeToRepair,
  buildStatusChangeRepairUpdate,
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateRepairBillingSummary,
  countRepairsByStatus,
  filterAndSortRepairs,
  formatAcceptanceDateTime,
  formatEuro,
  getDeliveryUrgencyInfo,
  getEffectiveAestheticNotes,
  getEffectiveOperationLog,
  getItalianDateInputValue,
  getRepairListAmounts,
  getSortedVisibleStatuses,
  hasAestheticDamageOrPhotos,
  isDeliveredRepairStatus,
  isKoRepairStatus,
  isRepairDeliveryOverdue,
  resolveWhatsAppKindForStatus,
  sanitizeUnlockPattern,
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
import { StatusIcon } from '../utils/icons';
import { CourtesyDeviceReturnModal } from './CourtesyDeviceReturnModal';
import { CustomersView } from './CustomersView';
import { DeliveryNotesModal } from './DeliveryNotesModal';
import { KoDiagnosticModal } from './KoDiagnosticModal';
import { OperationHistorySection } from './OperationHistorySection';
import { PrintReceiptOverlay, type ReceiptPrintMode } from './PrintReceiptOverlay';
import { QuickStatusBadgeMenu } from './QuickStatusBadgeMenu';
import { QuotesSparesView } from './QuotesSparesView';
import { RepairDetailView, type IncompleteAcceptanceInfo } from './RepairDetailView';
import { SettingsView } from './SettingsView';
import { UnlockPatternThumbnail } from './UnlockPatternPad';
import { WhatsAppCommunicationModal, WhatsAppIcon } from './WhatsAppCommunicationModal';

export type RepairsSubTab =
  | 'accetta'
  | 'lista'
  | 'ricambi'
  | 'clienti'
  | 'impostazioni'
  | 'dettaglio';

function CrackedDisplayIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <path d="M13.5 2 L10.5 8 L14.5 11 L9.5 17 L11 22" />
      <path d="M10.5 8 L4 10" />
      <path d="M14.5 11 L20 13" />
    </svg>
  );
}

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
  onMultiAcceptance: (repair: RepairTicket) => void;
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
  urgentOnlyFilter?: boolean;
  onClearUrgentOnlyFilter?: () => void;
  operatorName?: string;
  operators?: Operator[];
  currentOperator?: Operator | null;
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
  onMultiAcceptance,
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
  urgentOnlyFilter = false,
  onClearUrgentOnlyFilter,
  operatorName,
  operators = [],
  currentOperator = null,
}: RepairsWorkspaceProps) {
  const [searchQuery, setSearchQuery] = useState(externalSearchQuery ?? '');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  useEffect(() => {
    if (externalSearchNonce > 0) {
      setSearchQuery(externalSearchQuery ?? '');
      setStatusFilter('all');
    }
  }, [externalSearchQuery, externalSearchNonce]);
  const [openStatusMenuRepairId, setOpenStatusMenuRepairId] = useState<string | null>(null);
  const [updatingStatusRepairId, setUpdatingStatusRepairId] = useState<string | null>(null);
  const [togglingUrgentRepairId, setTogglingUrgentRepairId] = useState<string | null>(null);
  const [whatsAppModalRepairId, setWhatsAppModalRepairId] = useState<string | null>(null);
  const [historyModalRepairId, setHistoryModalRepairId] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{
    repairId: string;
    mode: ReceiptPrintMode;
  } | null>(null);
  const [detailInitialTab, setDetailInitialTab] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7 | undefined>(
    undefined
  );
  useEffect(() => {
    if (subTab !== 'dettaglio') {
      setDetailInitialTab(undefined);
    }
  }, [subTab]);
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
  const [todayIso, setTodayIso] = useState<string>(() => getItalianDateInputValue(new Date()));
  const autoOverdueTriggeredRef = useRef<Set<string>>(new Set());
  const manuallyDismissedOverdueRef = useRef<Set<string>>(new Set());
  const [toastHovered, setToastHovered] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [statusToast, setStatusToast] = useState<{
    id: string;
    repair: RepairTicket;
    status: StatusConfig;
    whatsappMessage: string;
    whatsappUrl: string | null;
    copied: boolean;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (subTab !== 'lista') {
      setOpenStatusMenuRepairId(null);
      setHistoryModalRepairId(null);
      setWhatsAppModalRepairId(null);
      setReceiptPreview(null);
      setPendingKoPrompt(null);
      setPendingCourtesyPrompt(null);
      setPendingDeliveryNotesPrompt(null);
    }
  }, [subTab]);

  useEffect(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    if (!statusToast || toastHovered) return;
    toastTimerRef.current = setTimeout(() => {
      setStatusToast(null);
    }, 9000);
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, [statusToast, toastHovered]);

  const commitQuickStatusChange = async (repair: RepairTicket, nextStatus: StatusConfig) => {
    setUpdatingStatusRepairId(repair.id);
    try {
      const updatedPayload = buildStatusChangeRepairUpdate(
        repair,
        nextStatus,
        settings.statuses,
        operatorName
      );
      const saved = await onSaveRepair(updatedPayload);
      const kind = resolveWhatsAppKindForStatus(nextStatus);
      const whatsappMessage = buildWhatsAppMessage(
        saved,
        nextStatus.label,
        settings.shopName,
        kind
      );
      const whatsappUrl = buildWhatsAppUrl(saved.customerPhone, whatsappMessage);
      setStatusToast({
        id: `${saved.id}_${Date.now()}`,
        repair: saved,
        status: nextStatus,
        whatsappMessage,
        whatsappUrl,
        copied: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair,
        status: nextStatus,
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
      const updatedPayload = applyCourtesyDeviceReturnToRepair(
        pendingCourtesyRepair,
        nextStatus,
        settings.statuses,
        operatorName
      );
      const saved = await onSaveRepair(updatedPayload);
      setPendingCourtesyPrompt(null);
      const kind = resolveWhatsAppKindForStatus(nextStatus);
      const whatsappMessage = buildWhatsAppMessage(
        saved,
        nextStatus.label,
        settings.shopName,
        kind
      );
      const whatsappUrl = buildWhatsAppUrl(saved.customerPhone, whatsappMessage);
      setStatusToast({
        id: `${saved.id}_${Date.now()}`,
        repair: saved,
        status: nextStatus,
        whatsappMessage,
        whatsappUrl,
        copied: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair: pendingCourtesyRepair,
        status: nextStatus,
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
      const kind = resolveWhatsAppKindForStatus(nextStatus);
      const whatsappMessage = buildWhatsAppMessage(
        saved,
        nextStatus.label,
        settings.shopName,
        kind
      );
      const whatsappUrl = buildWhatsAppUrl(saved.customerPhone, whatsappMessage);
      setStatusToast({
        id: `${saved.id}_${Date.now()}`,
        repair: saved,
        status: nextStatus,
        whatsappMessage,
        whatsappUrl,
        copied: false,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Errore durante il salvataggio dello stato KO';
      setStatusToast({
        id: `err_${Date.now()}`,
        repair: pendingKoRepair,
        status: nextStatus,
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

  // Automatically activate and persist "Sollecita" (urgent: true) when today > estimatedDeliveryDate
  useEffect(() => {
    const overdueToActivate = repairs.filter((repair) => {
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
  }, [repairs, todayIso, onSaveRepair]);

  const isEffectiveUrgent = (repair: RepairTicket): boolean => {
    if (repair.urgent) return true;
    const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
    if (manuallyDismissedOverdueRef.current.has(key)) return false;
    return isRepairDeliveryOverdue(repair, todayIso);
  };

  const handleToggleUrgent = async (repair: RepairTicket) => {
    const nextUrgent = !isEffectiveUrgent(repair);
    const key = `${repair.id}:${repair.estimatedDeliveryDate ?? ''}`;
    if (!nextUrgent && isRepairDeliveryOverdue(repair, todayIso)) {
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

  const renderEstimatedDeliveryBadge = (repair: RepairTicket, fallbackColor?: string) => {
    const formatted = formatEstimatedDeliveryDate(repair.estimatedDeliveryDate);
    if (!repair.estimatedDeliveryDate) {
      return (
        <span className="font-mono text-xs tabular-nums" style={fallbackColor ? { color: fallbackColor } : undefined}>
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
          className="delivery-pulse-overdue inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums"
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
          className="delivery-pulse-today inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums"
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
          className="delivery-pulse-soon inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums"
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
          className="inline-flex items-center rounded-md border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-300"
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
    try {
      await navigator.clipboard.writeText(statusToast.whatsappMessage);
      setStatusToast((prev) => (prev ? { ...prev, copied: true } : null));
      const latestRepair =
        repairs.find((r) => r.id === statusToast.repair.id) || statusToast.repair;
      void handleLogWhatsAppCommunication(latestRepair, {
        templateTitle: statusToast.status.label,
        phone: latestRepair.customerPhone || '—',
        message: statusToast.whatsappMessage,
        channel: 'copia',
      });
    } catch {
      // Fallback ignored if clipboard permissions are blocked
    }
  };

  const formatShortLogTimestamp = (isoString: string): string => {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('it-IT', {
      timeZone: 'Europe/Rome',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  };

  const getStatusAndCommunicationHistory = (repair: RepairTicket): OperationLogEntry[] => {
    return getEffectiveOperationLog(repair, settings.statuses).filter(
      (entry) => entry.type === 'stato' || entry.type === 'whatsapp'
    );
  };

  const getAestheticDamageTooltip = (repair: RepairTicket): string => {
    const notes = getEffectiveAestheticNotes(repair).trim();
    const photosCount = repair.aestheticPhotos?.length ?? 0;
    const parts: string[] = [];
    if (notes) {
      const excerpt = notes.length > 90 ? `${notes.slice(0, 90)}…` : notes;
      parts.push(`Segni o rotture: ${excerpt}`);
    }
    if (photosCount > 0) {
      parts.push(`${photosCount} ${photosCount === 1 ? 'foto allegata' : 'foto allegate'}`);
    }
    return `${parts.join(' · ') || 'Segni o rotture riscontrate'} — apri riquadro 03`;
  };

  const getSignatureTooltip = (repair: RepairTicket): string => {
    if (repair.customerSignatureSignedAt) {
      const formatted = formatShortLogTimestamp(repair.customerSignatureSignedAt);
      if (formatted) {
        return `Firma cliente acquisita (${formatted}) — apri riquadro 06`;
      }
    }
    return 'Firma cliente acquisita — apri riquadro 06';
  };

  const visibleStatuses = useMemo(
    () => getSortedVisibleStatuses(settings.statuses),
    [settings.statuses]
  );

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

  const whatsAppModalRepair = useMemo(() => {
    if (!whatsAppModalRepairId) return null;
    return repairs.find((r) => r.id === whatsAppModalRepairId) || null;
  }, [whatsAppModalRepairId, repairs]);

  const historyModalRepair = useMemo(() => {
    if (!historyModalRepairId) return null;
    return repairs.find((r) => r.id === historyModalRepairId) || null;
  }, [historyModalRepairId, repairs]);

  const receiptPreviewRepair = useMemo(() => {
    if (!receiptPreview) return null;
    return repairs.find((r) => r.id === receiptPreview.repairId) || null;
  }, [receiptPreview, repairs]);

  useEffect(() => {
    if (!historyModalRepairId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHistoryModalRepairId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [historyModalRepairId]);

  const quickButtons: {
    id: Exclude<RepairsSubTab, 'dettaglio'>;
    label: string;
    icon: typeof PlusCircle;
    activeClass: string;
    inactiveClass: string;
  }[] = [
    {
      id: 'accetta',
      label: 'Accetta riparazione',
      icon: PlusCircle,
      activeClass: 'border-emerald-600 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700',
      inactiveClass:
        'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60',
    },
    {
      id: 'lista',
      label: 'Lista riparazioni',
      icon: ClipboardList,
      activeClass: 'border-blue-600 bg-blue-600 text-white shadow-sm hover:bg-blue-700',
      inactiveClass:
        'border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60',
    },
    {
      id: 'impostazioni',
      label: 'Impostazioni',
      icon: Settings,
      activeClass: 'border-rose-600 bg-rose-600 text-white shadow-sm hover:bg-rose-700',
      inactiveClass:
        'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60',
    },
  ];

  const renderSollecitaButton = (repair: RepairTicket, includeDesktopAttr = false) => {
    const urgentActive = isEffectiveUrgent(repair);
    const overdue = isRepairDeliveryOverdue(repair, todayIso);
    return (
      <button
        type="button"
        {...(includeDesktopAttr ? { 'data-sollecita-btn': repair.id } : {})}
        aria-pressed={urgentActive}
        disabled={togglingUrgentRepairId === repair.id}
        title={
          urgentActive
            ? overdue
              ? 'Sollecito attivo automaticamente (consegna prevista scaduta) · Clicca per disattivare'
              : 'Riparazione sollecitata dal cliente · Clicca per disattivare'
            : 'Clicca per segnalare un sollecito del cliente'
        }
        onClick={(e) => {
          e.stopPropagation();
          void handleToggleUrgent(repair);
        }}
        className={`inline-flex h-7 w-fit items-center gap-1 rounded-md border px-2 text-[11px] font-bold uppercase tracking-wide transition-colors disabled:opacity-60 whitespace-nowrap ${
          urgentActive
            ? 'sollecita-flash'
            : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-slate-100'
        }`}
      >
        <BellRing className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Sollecita</span>
      </button>
    );
  };

  const renderWhatsAppIconButton = (repair: RepairTicket) => (
    <button
      type="button"
      data-whatsapp-btn={repair.id}
      aria-label={`Invia comunicazione WhatsApp per scheda ${repair.ticketNumber}`}
      title="Invia comunicazione WhatsApp"
      onClick={(e) => {
        e.stopPropagation();
        setWhatsAppModalRepairId(repair.id);
      }}
      className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 transition-colors hover:border-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap"
    >
      <WhatsAppIcon className="h-3.5 w-3.5 shrink-0" />
      <span>WhatsApp</span>
    </button>
  );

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
      className="inline-flex h-7 w-fit items-center gap-1 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/40 px-2 text-[11px] font-semibold text-red-600 dark:text-red-400 transition-colors hover:border-red-400 dark:hover:border-red-600 hover:bg-red-100 dark:hover:bg-red-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap"
    >
      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
      className="inline-flex h-7 w-fit items-center gap-1 rounded-md border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/80 dark:bg-indigo-950/40 px-2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 transition-colors hover:border-indigo-400 dark:hover:border-indigo-600 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 whitespace-nowrap"
    >
      <CopyPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Duplica</span>
    </button>
  );

  const renderMultiAcceptanceButton = (repair: RepairTicket, compactDesktop = false) => (
    <button
      type="button"
      data-testid={
        compactDesktop
          ? `multi-accept-repair-btn-${repair.id}`
          : `mobile-multi-accept-repair-btn-${repair.id}`
      }
      aria-label={`Accettazione multipla per cliente scheda ${repair.ticketNumber}`}
      title="Accettazione multipla (nuova scheda con stessi dati cliente)"
      onClick={(e) => {
        e.stopPropagation();
        onMultiAcceptance(repair);
      }}
      className="inline-flex h-7 w-fit items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/80 dark:bg-emerald-950/40 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 transition-colors hover:border-emerald-400 dark:hover:border-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap"
    >
      <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Acc. multipla</span>
    </button>
  );

  const renderImeiSearchButton = (repair: RepairTicket, compactDesktop = false) => {
    const trimmedImei = (repair.imeiOrSerial || '').trim();
    if (!trimmedImei) return null;
    const isActive = searchQuery.trim().toLowerCase() === trimmedImei.toLowerCase();
    return (
      <button
        type="button"
        data-testid={
          compactDesktop
            ? `search-imei-btn-${repair.id}`
            : `mobile-search-imei-btn-${repair.id}`
        }
        aria-pressed={isActive}
        aria-label={`Cerca tutte le schede con IMEI o Seriale ${trimmedImei}`}
        title={
          isActive
            ? `Filtro attivo su IMEI/Seriale ${trimmedImei} · Clicca per rimuovere`
            : `Cerca tutte le schede collegate a IMEI/Seriale ${trimmedImei}`
        }
        onClick={(e) => {
          e.stopPropagation();
          if (isActive) {
            setSearchQuery('');
          } else {
            setSearchQuery(trimmedImei);
            setStatusFilter('all');
            onClearUrgentOnlyFilter?.();
          }
        }}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
          isActive
            ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
            : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] hover:text-[var(--app-accent)]'
        }`}
      >
        <Search className="h-3 w-3 shrink-0" aria-hidden="true" />
      </button>
    );
  };

  const renderStatusAndCommunicationsBar = (
    repair: RepairTicket,
    historyEntries: OperationLogEntry[],
    variant: 'desktop' | 'mobile'
  ) => {
    const isDesktop = variant === 'desktop';
    const prefix = isDesktop ? '' : 'mobile-';
    const menuRepairId = `${variant}:${repair.id}`;
    const activeWarrantyLabels: string[] = [];
    if (repair.warranty90Days) activeWarrantyLabels.push('Garanzia 90gg');
    if (repair.warrantyPurchase) activeWarrantyLabels.push('Garanzia acquisto');
    if (repair.warrantyExternalManagement)
      activeWarrantyLabels.push('Gestione garanzia ext');
    const hasAestheticDamage = hasAestheticDamageOrPhotos(repair);
    const hasCustomerSignature = Boolean((repair.customerSignature || '').trim());
    const hasAttachments =
      Boolean((repair.attachmentNotes || '').trim()) || (repair.attachments?.length ?? 0) > 0;
    const historyTooltip =
      historyEntries.length > 0
        ? `Cronologia (${historyEntries.length}) · ${historyEntries[0].title} (${formatShortLogTimestamp(historyEntries[0].timestamp)})`
        : 'Apri la cronologia completa di cambi stato e messaggi WhatsApp';

    const courtesyTooltipParts: string[] = ['Dispositivo di cortesia consegnato'];
    if ((repair.courtesyDeviceDetails || '').trim()) {
      courtesyTooltipParts.push((repair.courtesyDeviceDetails || '').trim());
    }
    if (repair.courtesyAccessoriesDelivered && (repair.courtesyAccessoriesDetails || '').trim()) {
      courtesyTooltipParts.push(`Accessori: ${(repair.courtesyAccessoriesDetails || '').trim()}`);
    } else if (repair.courtesyAccessoriesDelivered) {
      courtesyTooltipParts.push('Accessori consegnati');
    }
    const courtesyTooltip = `${courtesyTooltipParts.join(' · ')} — apri riquadro 04`;
    const isRepairSectionEnabled = Boolean(repair.repairSectionEnabled);
    const repairBilling = calculateRepairBillingSummary(
      repair.costItems || [],
      repair.repairDiscount,
      repair.depositAmount
    );
    const canPrintDeliveryReceipt = isRepairSectionEnabled && repairBilling.totalQuantity >= 1;

    return (
      <div
        data-testid={`${prefix}status-actions-row-${repair.id}`}
        className="flex w-full flex-wrap items-center justify-center gap-1.5"
      >
        <QuickStatusBadgeMenu
          repairId={menuRepairId}
          ticketNumber={repair.ticketNumber}
          currentStatusId={repair.statusId}
          statuses={settings.statuses}
          isOpen={openStatusMenuRepairId === menuRepairId}
          isUpdating={updatingStatusRepairId === repair.id}
          onToggleOpen={setOpenStatusMenuRepairId}
          onSelectStatus={(nextStatus) => void handleQuickStatusChange(repair, nextStatus)}
        />

        <button
          type="button"
          data-testid={`${prefix}acceptance-receipt-btn-${repair.id}`}
          aria-label={`Ricevuta accettazione scheda ${repair.ticketNumber}`}
          title="Stampa o visualizza anteprima Ricevuta accettazione"
          onClick={(e) => {
            e.stopPropagation();
            setReceiptPreview({ repairId: repair.id, mode: 'accettazione' });
          }}
          className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] whitespace-nowrap"
        >
          <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ricevuta accettazione</span>
        </button>

        <button
          type="button"
          data-testid={`${prefix}delivery-receipt-btn-${repair.id}`}
          disabled={!canPrintDeliveryReceipt}
          aria-label={`Ricevuta di consegna scheda ${repair.ticketNumber}`}
          title={
            !isRepairSectionEnabled
              ? 'Abilita il riquadro 5 con il tasto Ripara per sbloccare la stampa'
              : repairBilling.totalQuantity < 1
                ? 'Inserisci almeno 1 quantità nella lista ricambi per stampare la ricevuta di consegna'
                : 'Stampa o visualizza anteprima Ricevuta di consegna'
          }
          onClick={(e) => {
            e.stopPropagation();
            if (canPrintDeliveryReceipt) {
              setReceiptPreview({ repairId: repair.id, mode: 'consegna' });
            }
          }}
          className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] whitespace-nowrap"
        >
          <FileCheck className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]" aria-hidden="true" />
          <span>Ricevuta di consegna</span>
        </button>

        {renderSollecitaButton(repair, isDesktop)}
        {renderDuplicateRepairButton(repair, isDesktop)}
        {renderMultiAcceptanceButton(repair, isDesktop)}
        {renderDeleteRepairButton(repair, isDesktop)}

        <span
          className="mx-0.5 hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:inline-block"
          aria-hidden="true"
        />

        {renderWhatsAppIconButton(repair)}

        <button
          type="button"
          {...(isDesktop ? { 'data-testid': `open-history-btn-${repair.id}` } : {})}
          onClick={(e) => {
            e.stopPropagation();
            setHistoryModalRepairId(repair.id);
          }}
          aria-label={`Cronologia scheda ${repair.ticketNumber}`}
          title={historyTooltip}
          className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/60 px-2 text-[11px] font-semibold text-[var(--app-accent)] transition-colors hover:border-[var(--app-accent-soft-border)] hover:bg-[var(--app-accent-soft)] hover:text-[var(--app-accent-soft-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] whitespace-nowrap"
        >
          <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Cronologia</span>
        </button>

        {hasCustomerSignature && (
          <button
            type="button"
            data-testid={`${prefix}signature-indicator-${repair.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setDetailInitialTab(6);
              onSelectSubTab('dettaglio', repair.id);
            }}
            aria-label={`Firma cliente acquisita nella scheda ${repair.ticketNumber}`}
            title={getSignatureTooltip(repair)}
            className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap"
          >
            <Signature className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Firma</span>
          </button>
        )}

        {hasAestheticDamage && (
          <button
            type="button"
            data-testid={`${prefix}aesthetic-damage-indicator-${repair.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setDetailInitialTab(3);
              onSelectSubTab('dettaglio', repair.id);
            }}
            aria-label={`Segni o rotture riscontrate nella scheda ${repair.ticketNumber}`}
            title={getAestheticDamageTooltip(repair)}
            className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/50 px-2 text-[11px] font-semibold text-orange-600 dark:text-orange-400 transition-colors hover:bg-orange-100 dark:hover:bg-orange-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 whitespace-nowrap"
          >
            <CrackedDisplayIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Segni/Rotture</span>
          </button>
        )}

        {repair.courtesyDeviceDelivered && (
          <button
            type="button"
            data-testid={`${prefix}courtesy-device-indicator-${repair.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setDetailInitialTab(4);
              onSelectSubTab('dettaglio', repair.id);
            }}
            aria-label={`Dispositivo di cortesia consegnato nella scheda ${repair.ticketNumber}`}
            title={courtesyTooltip}
            className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/50 px-2 text-[11px] font-semibold text-red-600 dark:text-red-400 transition-colors hover:bg-red-100 dark:hover:bg-red-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 whitespace-nowrap"
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Cortesia</span>
          </button>
        )}

        {hasAttachments && (
          <button
            type="button"
            data-testid={`${prefix}attachments-indicator-${repair.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setDetailInitialTab(7);
              onSelectSubTab('dettaglio', repair.id);
            }}
            aria-label={`Allegati presenti nella scheda ${repair.ticketNumber}`}
            title={
              (repair.attachments?.length ?? 0) > 0 &&
              Boolean((repair.attachmentNotes || '').trim())
                ? `Allegati (${repair.attachments?.length}) e note presenti — apri riquadro 07`
                : (repair.attachments?.length ?? 0) > 0
                  ? `${repair.attachments?.length} ${(repair.attachments?.length ?? 0) === 1 ? 'allegato presente' : 'allegati presenti'} — apri riquadro 07`
                  : 'Note allegati presenti — apri riquadro 07'
            }
            className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2 text-[11px] font-semibold text-[var(--app-accent-soft-text)] transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] whitespace-nowrap"
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Allegati</span>
            {(repair.attachments?.length ?? 0) > 0 && (
              <span className="font-mono text-[10px] font-bold leading-none tabular-nums">
                ({repair.attachments?.length})
              </span>
            )}
          </button>
        )}

        {activeWarrantyLabels.length > 0 && (
          <button
            type="button"
            data-testid={`${prefix}warranty-indicator-${repair.id}`}
            onClick={(e) => {
              e.stopPropagation();
              setDetailInitialTab(4);
              onSelectSubTab('dettaglio', repair.id);
            }}
            aria-label={`Garanzia attiva nella scheda ${repair.ticketNumber}: ${activeWarrantyLabels.join(', ')}`}
            title={`Garanzia attiva: ${activeWarrantyLabels.join(', ')} — apri riquadro 04`}
            className="inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Garanzia</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div
        data-testid="repairs-sticky-header"
        className={
          subTab === 'lista'
            ? 'sticky top-16 z-20 -mx-4 -mt-4 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-4 pt-4 pb-3 backdrop-blur-sm sm:-mx-6 sm:-mt-5 sm:px-6 sm:pt-5 lg:-mx-8 lg:px-8 no-print'
            : 'no-print'
        }
      >
        {/* Row 1: Rapid Navigation Buttons + inline Search/Filter/Sort between Lista riparazioni and Impostazioni */}
        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 lg:flex-nowrap no-print"
          aria-label="Navigazione rapida e ricerca riparazioni"
        >
          {quickButtons
            .filter((btn) => btn.id !== 'impostazioni')
            .map((btn) => {
              const Icon = btn.icon;
              const active =
                subTab === btn.id || (subTab === 'dettaglio' && btn.id === 'lista');
              return (
                <button
                  key={btn.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (btn.id === 'accetta') {
                      if (subTab !== 'accetta' || !selectedRepairId) {
                        onStartNewAcceptance();
                      }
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
              <div className="relative flex-1 min-w-[200px]">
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

          {quickButtons
            .filter((btn) => btn.id === 'impostazioni')
            .map((btn) => {
              const Icon = btn.icon;
              const active = subTab === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={btn.label}
                  title={btn.label}
                  onClick={() => onSelectSubTab(btn.id, null)}
                  className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold transition-colors ${
                    active ? btn.activeClass : btn.inactiveClass
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              );
            })}
        </div>

        {subTab === 'lista' && (
          /* Row 2: Customizable rapid status counters on the same horizontal row */
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-print">
            {visibleStatuses.map((st) => {
              const count = statusCounts[st.id] ?? 0;
              const isSelected = statusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(isSelected ? 'all' : st.id)}
                  style={
                    isSelected
                      ? {
                          borderColor: st.color,
                          backgroundColor: `${st.color}18`,
                        }
                      : undefined
                  }
                  className={`flex min-w-fit flex-1 items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors shrink-0 ${
                    isSelected
                      ? ''
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: `${st.color}1f`,
                        color: st.color,
                      }}
                    >
                      <StatusIcon iconName={st.icon} className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {st.label}
                    </span>
                  </div>
                  <span
                    className="font-mono text-base font-bold tabular-nums"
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

      {/* Sub-view routing */}
      {(subTab === 'accetta' || subTab === 'dettaglio') && (
        <RepairDetailView
          repair={selectedRepair}
          customers={customers}
          isNewAcceptanceMode={subTab === 'accetta'}
          isReserving={isReservingRepair}
          reserveError={reserveRepairError}
          settings={settings}
          operatorName={operatorName}
          operators={operators}
          currentOperator={currentOperator}
          spares={spares}
          onSaveSpare={onSaveSpare}
          initialTab={subTab === 'dettaglio' ? detailInitialTab : undefined}
          onSaveRepair={onSaveRepair}
          onSaveSettings={onSaveSettings}
          onSaveStateChange={onSaveStateChange}
          onRetryReserve={onRetryReserve}
          onStartNewAcceptance={() => {
            setDetailInitialTab(undefined);
            onStartNewAcceptance();
          }}
          onDeleteRepair={onDeleteRepair}
          onDuplicateRepair={onDuplicateRepair}
          onMultiAcceptance={onMultiAcceptance}
          onSearchByImei={(imei) => {
            const clean = imei.trim();
            if (!clean) return;
            setDetailInitialTab(undefined);
            setSearchQuery(clean);
            setStatusFilter('all');
            onClearUrgentOnlyFilter?.();
            onSelectSubTab('lista', null);
          }}
          onIncompleteAcceptanceChange={onIncompleteAcceptanceChange}
          highlightMissingTrigger={highlightMissingTrigger}
          onBack={() => {
            setDetailInitialTab(undefined);
            onSelectSubTab('lista', null);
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
          onStartRepairForCustomer={(cust) => {
            onStartNewAcceptance(cust);
          }}
        />
      )}

      {subTab === 'impostazioni' && (
        <SettingsView settings={settings} onSaveSettings={onSaveSettings} />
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

          {/* Mobile Card List (md:hidden) */}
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
                const amounts = getRepairListAmounts(repair);
                const customerFullName =
                  `${repair.customerLastName} ${repair.customerFirstName}`.trim() || '—';
                const pattern = sanitizeUnlockPattern(repair.unlockPattern);
                const recentHistory = getStatusAndCommunicationHistory(repair);
                return (
                  <div
                    key={repair.id}
                    role="button"
                    tabIndex={0}
                    data-repair-card={repair.id}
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
                      onSelectSubTab('dettaglio', repair.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectSubTab('dettaglio', repair.id);
                      }
                    }}
                    className="group/card cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 transition-colors hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/70 active:bg-[var(--app-accent-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col items-start gap-0.5">
                        <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 transition-colors group-hover/card:text-[var(--app-accent)]">
                          {repair.ticketNumber}
                        </span>
                        <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Data accettazione
                        </span>
                        <span className="font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {new Date(repair.createdAt).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' })}
                        </span>
                        <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Consegna prevista
                        </span>
                        <div>{renderEstimatedDeliveryBadge(repair)}</div>
                      </div>
                    </div>

                    <div className="space-y-1 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {customerFullName}
                      </p>
                      <p className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                        {repair.customerPhone || '—'}
                      </p>
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {[repair.deviceType, repair.brand, repair.model].filter(Boolean).join(' · ') || '—'}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <p className="font-mono text-xs font-bold text-black dark:text-white break-all">
                          IMEI/Seriale: {repair.imeiOrSerial || '—'}
                        </p>
                        {renderImeiSearchButton(repair, false)}
                      </div>
                      {repair.reportedIssue && (
                        <p className="line-clamp-2 text-xs text-red-600 dark:text-red-400">
                          {repair.reportedIssue}
                        </p>
                      )}
                    </div>

                    {(repair.unlockCodePrivacy || repair.unlockCode || pattern.length > 0) && (
                      <div className="flex items-center gap-3 border-t border-slate-100 dark:border-slate-800 pt-2.5 text-xs">
                        <div>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">PIN: </span>
                          {repair.unlockCodePrivacy ? (
                            <span className="rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                              Privacy
                            </span>
                          ) : (
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              {repair.unlockCode || '—'}
                            </span>
                          )}
                        </div>
                        {pattern.length > 0 && <UnlockPatternThumbnail value={pattern} size={46} />}
                      </div>
                    )}

                    <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      {renderStatusAndCommunicationsBar(repair, recentHistory, 'mobile')}
                    </div>

                    <div className="flex items-end justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
                      <div className="space-y-0.5 font-mono text-xs tabular-nums">
                        <div className="text-slate-500 dark:text-slate-400">
                          Prev: {amounts.quoteAmount !== null ? formatEuro(amounts.quoteAmount) : '—'} · Acc:{' '}
                          {formatEuro(amounts.depositAmount)}
                        </div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          Da pagare: {formatEuro(amounts.amountDue)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop 5-Column Repairs Table with Centered Full-Width Status & Communications Row Below */}
          <div className="hidden md:block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table
                data-testid="repairs-stacked-table"
                className="w-full border-collapse text-left text-[13px]"
              >
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="px-3 py-2.5 whitespace-nowrap">Scheda e Date</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Cliente</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Dispositivo e Guasto</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">PIN / Segno</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Importi</th>
                  </tr>
                </thead>
                {filteredRepairs.length === 0 ? (
                  <tbody>
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center">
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
                  </tbody>
                ) : (
                  filteredRepairs.map((repair) => {
                    const customerFullName =
                      `${repair.customerLastName} ${repair.customerFirstName}`.trim() || '—';
                    const pattern = sanitizeUnlockPattern(repair.unlockPattern);
                    const amounts = getRepairListAmounts(repair);
                    const historyEntries = getStatusAndCommunicationHistory(repair);

                    const handleRowClick = (e: ReactMouseEvent<HTMLElement>) => {
                      const target = e.target as HTMLElement | null;
                      if (
                        target?.closest(
                          'button, a, input, select, textarea, [role="menu"], [role="menuitemradio"]'
                        )
                      ) {
                        return;
                      }
                      onSelectSubTab('dettaglio', repair.id);
                    };

                    return (
                      <tbody
                        key={repair.id}
                        className="group/row border-b border-slate-200 dark:border-slate-800 last:border-b-0 transition-colors hover:bg-[var(--app-accent-soft)] focus-within:bg-[var(--app-accent-soft)]/60"
                      >
                        <tr
                          tabIndex={0}
                          role="button"
                          data-repair-row={repair.id}
                          aria-label={`Apri scheda ${repair.ticketNumber} di ${customerFullName}`}
                          onClick={handleRowClick}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectSubTab('dettaglio', repair.id);
                            }
                          }}
                          className="cursor-pointer focus-visible:outline-none active:bg-[var(--app-accent)]/15"
                        >
                          {/* Colonna 1: 5 righe chiare - numero riparazione, etichetta/valore data accettazione, etichetta/valore consegna prevista */}
                          <td className="align-top border-l-[3px] border-l-transparent px-3 pt-3 pb-2 min-w-[155px] transition-colors group-hover/row:border-l-[var(--app-accent)] group-focus-within/row:border-l-[var(--app-accent)]">
                            <div
                              data-testid={`scheda-date-col-${repair.id}`}
                              className="flex flex-col items-start leading-tight"
                            >
                              <span
                                data-scheda-row="1"
                                className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 transition-colors group-hover/row:text-[var(--app-accent)]"
                              >
                                {repair.ticketNumber}
                              </span>
                              <span
                                data-scheda-row="2"
                                className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                              >
                                Data accettazione
                              </span>
                              <span
                                data-scheda-row="3"
                                className="mt-0.5 font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200"
                                title={`Accettazione: ${formatAcceptanceDateTime(repair.createdAt)}`}
                              >
                                {new Date(repair.createdAt).toLocaleDateString('it-IT', {
                                  timeZone: 'Europe/Rome',
                                })}
                              </span>
                              <span
                                data-scheda-row="4"
                                className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                              >
                                Consegna prevista
                              </span>
                              <div data-scheda-row="5" className="mt-0.5">
                                {renderEstimatedDeliveryBadge(repair)}
                              </div>
                            </div>
                          </td>

                          {/* Colonna 2: cognome e nome cliente, numero di cellulare */}
                          <td className="align-top px-3 pt-3 pb-2 min-w-[160px]">
                            <div className="flex flex-col items-start gap-1">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words">
                                {customerFullName}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                                {repair.customerPhone || '—'}
                              </span>
                              {repair.customerPhone2 && (
                                <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                                  {repair.customerPhone2}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Colonna 3: dispositivo, marca, modello, IMEI/seriale, guasto */}
                          <td className="align-top px-3 pt-3 pb-2 min-w-[220px]">
                            <div className="flex flex-col items-start gap-0.5">
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--app-accent)]">
                                {repair.deviceType || 'Dispositivo n.d.'}
                              </span>
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {repair.brand || '—'}
                              </span>
                              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                                {repair.model || '—'}
                              </span>
                              <div className="mt-0.5 flex items-center gap-1.5">
                                <span
                                  title={
                                    repair.imeiOrSerial
                                      ? `IMEI / Seriale: ${repair.imeiOrSerial}`
                                      : 'IMEI / Seriale non inserito'
                                  }
                                  className="font-mono text-[11px] font-bold text-black dark:text-white break-all"
                                >
                                  IMEI/Seriale: {repair.imeiOrSerial || '—'}
                                </span>
                                {renderImeiSearchButton(repair, true)}
                              </div>
                              <span
                                title={repair.reportedIssue || undefined}
                                className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-red-600 dark:text-red-400"
                              >
                                {repair.reportedIssue || '—'}
                              </span>
                            </div>
                          </td>

                          {/* Colonna 4: PIN e segno di sblocco (immagine) */}
                          <td className="align-top px-3 pt-3 pb-2 min-w-[115px]">
                            <div className="flex flex-col items-start gap-1.5">
                              <div className="text-xs">
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                                  PIN:{' '}
                                </span>
                                {repair.unlockCodePrivacy ? (
                                  <span
                                    title="Il cliente non ha fornito il codice di sblocco per privacy"
                                    className="inline-flex rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                                  >
                                    Privacy
                                  </span>
                                ) : (
                                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 break-all">
                                    {repair.unlockCode || '—'}
                                  </span>
                                )}
                              </div>
                              {pattern.length > 0 ? (
                                <UnlockPatternThumbnail value={pattern} size={56} />
                              ) : (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                  Segno: —
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Colonna 5: importo preventivo, importo acconto, importo da pagare */}
                          <td className="align-top px-3 pt-3 pb-2 min-w-[165px]">
                            <div className="flex flex-col gap-1 text-xs">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Preventivo:
                                </span>
                                <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                                  {amounts.quoteAmount !== null
                                    ? formatEuro(amounts.quoteAmount)
                                    : '—'}
                                </span>
                              </div>
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Acconto:
                                </span>
                                <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                                  {formatEuro(amounts.depositAmount)}
                                </span>
                              </div>
                              <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-1">
                                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                                  Da pagare:
                                </span>
                                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                                  {formatEuro(amounts.amountDue)}
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>

                        {/* Rigo unico centrato sotto al guasto: Stato e Comunicazioni */}
                        <tr onClick={handleRowClick} className="cursor-pointer">
                          <td
                            colSpan={5}
                            className="border-l-[3px] border-l-transparent px-3 pt-1 pb-2.5 transition-colors group-hover/row:border-l-[var(--app-accent)] group-focus-within/row:border-l-[var(--app-accent)]"
                          >
                            <div className="border-t border-slate-100 dark:border-slate-800/80 pt-2">
                              {renderStatusAndCommunicationsBar(repair, historyEntries, 'desktop')}
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    );
                  })
                )}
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
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Nuovo stato:
                      </span>
                      <span
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold"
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

          {!statusToast.error && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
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
                    onSelectSubTab('dettaglio', statusToast.repair.id);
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

      {/* WhatsApp Communication Modal launched from Lista riparazioni */}
      {whatsAppModalRepair && (
        <WhatsAppCommunicationModal
          open={Boolean(whatsAppModalRepair)}
          repair={whatsAppModalRepair}
          settings={settings}
          onClose={() => setWhatsAppModalRepairId(null)}
          onSaveSettings={onSaveSettings}
          onLogCommunication={(info) => {
            void handleLogWhatsAppCommunication(whatsAppModalRepair, info);
          }}
        />
      )}

      {/* Operation History Modal launched from Cronologia button in Lista riparazioni */}
      {historyModalRepair && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="list-history-modal-title"
          data-testid="repair-history-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setHistoryModalRepairId(null);
            }
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                  <History className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="list-history-modal-title"
                    className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
                  >
                    Cronologia scheda {historyModalRepair.ticketNumber}
                  </h2>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {`${historyModalRepair.customerLastName} ${historyModalRepair.customerFirstName}`.trim() || 'Cliente'}
                    {historyModalRepair.brand || historyModalRepair.model
                      ? ` · ${[historyModalRepair.brand, historyModalRepair.model].filter(Boolean).join(' ')}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const targetId = historyModalRepair.id;
                    setHistoryModalRepairId(null);
                    onSelectSubTab('dettaglio', targetId);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Apri scheda
                </button>
                <button
                  type="button"
                  aria-label="Chiudi cronologia"
                  onClick={() => setHistoryModalRepairId(null)}
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto p-5">
              <OperationHistorySection
                entries={getStatusAndCommunicationHistory(historyModalRepair)}
                embeddedInSheet
              />
            </div>
          </div>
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

      {/* Anteprima e stampa ricevuta accettazione / consegna dalla lista riparazioni */}
      {receiptPreview && receiptPreviewRepair && (
        <PrintReceiptOverlay
          open={true}
          mode={receiptPreview.mode}
          repair={receiptPreviewRepair}
          settings={settings}
          statuses={settings.statuses}
          operators={operators}
          currentOperator={currentOperator}
          onClose={() => setReceiptPreview(null)}
        />
      )}
    </div>
  );
}
