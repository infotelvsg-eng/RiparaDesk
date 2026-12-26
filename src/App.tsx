import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildDuplicatedRepairPayload,
  buildRepairPrefillFromAppointment,
  buildStatusChangeRepairUpdate,
  evaluateStagnantRepairs,
  getItalianDateInputValue,
  getOrdersSidebarCounts,
  isAccessoryOrder,
  isDefaultDeliveredAccessories,
  type RepairDevicePrefill,
  type StagnantRepairEntry,
  type UniversalSearchResult,
} from '../shared/logic';
import {
  DEFAULT_FOCUS_FIELD_BG_HEX,
  computeAccentPalette,
  computeContrastText,
  computeHeaderPalette,
  normalizeAppTheme,
  resolveFontFamilyStack,
} from '../shared/theme';
import {
  DASHBOARD_NAV_STEP,
  formatNavStepLabel,
  isSameNavStep,
  normalizeNavStep,
  pushNavHistory,
  resolvePreviousNavStep,
  type AppNavStep,
} from '../shared/navigation';
import type {
  AppThemeConfig,
  Appointment,
  AutoBackupRecord,
  AutoBackupScope,
  BackupInfo,
  ConnectedStation,
  Customer,
  ElementColorOverride,
  LicenseGateStatus,
  Operator,
  OperatorRole,
  Reminder,
  RepairTicket,
  ShopSettings,
  SparePart,
  SparePartItemType,
  UsedPurchase,
  WSServerEvent,
} from '../shared/types';
import { AppointmentsView } from './components/AppointmentsView';
import { AppSidebar, type SidebarNavItemId } from './components/AppSidebar';
import { AuthScreen } from './components/AuthScreen';
import { BlockedCharacterToast } from './components/BlockedCharacterToast';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView, type DashboardTargetSection } from './components/DashboardView';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { ElementColorInspector } from './components/ElementColorInspector';
import { HiddenLicenseConsoleModal } from './components/HiddenLicenseConsoleModal';
import { IncompleteAcceptanceDialog } from './components/IncompleteAcceptanceDialog';
import { LicenseActivationScreen } from './components/LicenseActivationScreen';
import { MobilePhotoCapturePage } from './components/MobilePhotoCapturePage';
import { PresetSuggestionPromptProvider } from './components/PresetSuggestionPromptProvider';
import { MobileSignaturePage } from './components/MobileSignaturePage';
import { MobileUnlockPatternPage } from './components/MobileUnlockPatternPage';
import { OrdersSparesAccessoriesView } from './components/OrdersSparesAccessoriesView';
import { PrintReceiptStandalonePage } from './components/PrintReceiptStandalonePage';
import { PublicAestheticProofPage } from './components/PublicAestheticProofPage';
import { QuotesSparesView } from './components/QuotesSparesView';
import { RemindersView } from './components/RemindersView';
import type { IncompleteAcceptanceInfo } from './components/RepairDetailView';
import { RepairsListTextSizeInspector } from './components/RepairsListTextSizeInspector';
import { RepairsWorkspace, type RepairsSubTab } from './components/RepairsWorkspace';
import { StagnantRepairsReminderModal } from './components/StagnantRepairsReminderModal';
import {
  StartupReminderModal,
  hasStartupReminderItems,
} from './components/StartupReminderModal';
import { AppSettingsModal } from './components/AppSettingsModal';
import { UsedDevicesView, type UsedDevicesSubTab } from './components/UsedDevicesView';
import {
  TopBar,
  type SaveIndicatorState,
} from './components/TopBar';
import {
  api,
  connectRealtimeSync,
  getClientId,
  setSessionToken,
  subscribeLicenseBlocked,
  subscribeUnauthorized,
} from './utils/api';
import { installGlobalEnterToNextFieldRule } from './utils/enterKeyNavigation';
import {
  deleteGoogleCalendarEvent,
  ensureGoogleCalendarAuthInitialized,
  getGoogleCalendarToken,
  triggerAutoReconnectIfNeeded,
} from './utils/googleCalendar';
import { installGlobalSentenceCaseRule } from './utils/uppercaseInput';

const INACTIVITY_DASHBOARD_TIMEOUT_MS = 5 * 60 * 1000;

function isCompletelyBlankTicket(ticket: RepairTicket): boolean {
  return (
    !ticket.customerLastName.trim() &&
    !ticket.customerFirstName.trim() &&
    !ticket.customerPhone.trim() &&
    !(ticket.customerPhone2 || '').trim() &&
    !ticket.customerEmail.trim() &&
    !(ticket.customerNotes || '').trim() &&
    !(ticket.deviceType || '').trim() &&
    !ticket.brand.trim() &&
    !ticket.model.trim() &&
    !ticket.imeiOrSerial.trim() &&
    !ticket.unlockCode.trim() &&
    !ticket.unlockCodePrivacy &&
    (ticket.unlockPattern?.length ?? 0) === 0 &&
    isDefaultDeliveredAccessories(ticket.deliveredAccessories) &&
    !ticket.reportedIssue.trim() &&
    !(ticket.aestheticNotes || '').trim() &&
    !ticket.internalNotes.trim() &&
    !(ticket.repairNotes || '').trim() &&
    !ticket.deliveryNotesEnabled &&
    !(ticket.deliveryNotes || '').trim() &&
    !ticket.customerSignature &&
    (ticket.costItems?.length ?? 0) === 0 &&
    (ticket.aestheticPhotos?.length ?? 0) === 0 &&
    !(ticket.attachmentNotes || '').trim() &&
    (ticket.attachments?.length ?? 0) === 0 &&
    !ticket.warranty90Days &&
    !ticket.warrantyPurchase &&
    !ticket.warrantyExternalManagement &&
    !ticket.courtesyDeviceDelivered &&
    !(ticket.courtesyDeviceDetails || '').trim() &&
    !ticket.courtesyAccessoriesDelivered &&
    !(ticket.courtesyAccessoriesDetails || '').trim() &&
    !(ticket.estimatedDeliveryDate || '').trim() &&
    !(ticket.quoteDescription || '').trim() &&
    !(ticket.quoteAmount && ticket.quoteAmount > 0) &&
    !(ticket.depositAmount && ticket.depositAmount > 0) &&
    !(ticket.repairDiscount && ticket.repairDiscount > 0)
  );
}

function upsertById<T extends { id: string }>(list: T[], item: T, prepend = true): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    const next = [...list];
    next[idx] = item;
    return next;
  }
  return prepend ? [item, ...list] : [...list, item];
}

export default function App() {
  const { signToken, photoToken, patternToken, printToken, proofToken } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { signToken: '', photoToken: '', patternToken: '', printToken: '', proofToken: '' };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      signToken: (params.get('signToken') || '').trim(),
      photoToken: (params.get('photoToken') || '').trim(),
      patternToken: (params.get('patternToken') || '').trim(),
      printToken: (params.get('printToken') || '').trim(),
      proofToken: (params.get('proofToken') || '').trim(),
    };
  }, []);

  if (printToken) {
    return <PrintReceiptStandalonePage token={printToken} />;
  }

  if (proofToken) {
    return <PublicAestheticProofPage token={proofToken} />;
  }

  if (signToken) {
    return <MobileSignaturePage token={signToken} />;
  }

  if (photoToken) {
    return <MobilePhotoCapturePage token={photoToken} />;
  }

  if (patternToken) {
    return <MobileUnlockPatternPage token={patternToken} />;
  }

  return <AuthenticatedApp />;
}

function AuthenticatedApp() {
  const [bootLoading, setBootLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [shopTitle, setShopTitle] = useState('RiparaSoft');
  const [licenseStatus, setLicenseStatus] = useState<LicenseGateStatus | null>(null);
  const [operator, setOperator] = useState<Operator | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState('');

  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [spares, setSpares] = useState<SparePart[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [usedPurchases, setUsedPurchases] = useState<UsedPurchase[]>([]);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [stations, setStations] = useState<ConnectedStation[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const [activeSection, setActiveSection] = useState<
    'dashboard' | 'riparazioni' | 'preventivi' | 'appuntamenti' | 'promemoria' | 'ordini' | 'usato'
  >('dashboard');
  const [usedSubTabIntent, setUsedSubTabIntent] = useState<{
    tab: UsedDevicesSubTab;
    nonce: number;
  }>({ tab: 'valutazione', nonce: 0 });
  const [repairsSubTab, setRepairsSubTab] = useState<RepairsSubTab>('lista');
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [urgentOnlyFilter, setUrgentOnlyFilter] = useState(false);
  const [repairsSearchPrefill, setRepairsSearchPrefill] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });
  const [customersSearchPrefill, setCustomersSearchPrefill] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });
  const [quotesSearchPrefill, setQuotesSearchPrefill] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });
  const [ordersSearchPrefill, setOrdersSearchPrefill] = useState<{
    query: string;
    scope: 'all' | 'ricambio' | 'accessorio';
    nonce: number;
  }>({ query: '', scope: 'all', nonce: 0 });
  const [appointmentsFocusPrefill, setAppointmentsFocusPrefill] = useState<{
    date: string;
    nonce: number;
  }>({ date: '', nonce: 0 });
  const [remindersSearchPrefill, setRemindersSearchPrefill] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });
  const [ordersLaunchIntent, setOrdersLaunchIntent] = useState<{
    itemType: SparePartItemType | null;
    nonce: number;
  }>({ itemType: null, nonce: 0 });
  const [navHistory, setNavHistory] = useState<AppNavStep[]>([]);
  const prevNavStepRef = useRef<AppNavStep>(DASHBOARD_NAV_STEP);
  const isNavigatingBackRef = useRef(false);

  const [saveState, setSaveState] = useState<SaveIndicatorState>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | undefined>(undefined);
  const [preAuthTheme, setPreAuthTheme] = useState<AppThemeConfig>(() => normalizeAppTheme());
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('riparadesk_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isReservingRepair, setIsReservingRepair] = useState(false);
  const [reserveRepairError, setReserveRepairError] = useState('');
  const reservingLockRef = useRef(false);
  const duplicatingLockRef = useRef(false);
  const lastReservePrefillRef = useRef<Partial<Customer> | undefined>(undefined);
  const lastReserveDevicePrefillRef = useRef<RepairDevicePrefill | undefined>(undefined);
  const [italianTodayIso, setItalianTodayIso] = useState<string>(() =>
    getItalianDateInputValue(new Date())
  );
  const [startupReminderReady, setStartupReminderReady] = useState(false);
  const [startupReminderDismissed, setStartupReminderDismissed] = useState(false);
  const [sessionAckedStagnationKeys, setSessionAckedStagnationKeys] = useState<Set<string>>(
    () => new Set()
  );
  const [snoozedStagnationKeys, setSnoozedStagnationKeys] = useState<Set<string>>(
    () => new Set()
  );
  const stagnationSollecitoInFlightRef = useRef<Set<string>>(new Set());

  const [deleteDialog, setDeleteDialog] = useState<{
    title: string;
    description: string;
    requireDoubleConfirm?: boolean;
    firstConfirmLabel?: string;
    secondStepTitle?: string;
    secondStepDescription?: string;
    secondConfirmLabel?: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const incompleteAcceptanceRef = useRef<IncompleteAcceptanceInfo | null>(null);
  const deletingRepairIdsRef = useRef<Set<string>>(new Set());
  const repairsRef = useRef<RepairTicket[]>(repairs);
  const selectedRepairIdRef = useRef<string | null>(selectedRepairId);
  const operatorRef = useRef<Operator | null>(operator);
  const [highlightMissingTrigger, setHighlightMissingTrigger] = useState(0);
  const [isDeletingIncomplete, setIsDeletingIncomplete] = useState(false);
  const [incompleteExitPrompt, setIncompleteExitPrompt] = useState<
    (IncompleteAcceptanceInfo & { pendingAction: () => void }) | null
  >(null);

  useEffect(() => {
    repairsRef.current = repairs;
  }, [repairs]);

  useEffect(() => {
    selectedRepairIdRef.current = selectedRepairId;
  }, [selectedRepairId]);

  useEffect(() => {
    operatorRef.current = operator;
  }, [operator]);

  useEffect(() => installGlobalSentenceCaseRule(), []);
  useEffect(() => installGlobalEnterToNextFieldRule(), []);

  // Track previous navigation steps automatically so the Indietro button always returns to the exact previous step
  useEffect(() => {
    const currentStep = normalizeNavStep({
      section: activeSection,
      repairsSubTab,
      selectedRepairId,
    });
    const previousStep = prevNavStepRef.current;

    if (isNavigatingBackRef.current) {
      isNavigatingBackRef.current = false;
      prevNavStepRef.current = currentStep;
      return;
    }

    if (!isSameNavStep(previousStep, currentStep)) {
      setNavHistory((prev) => pushNavHistory(prev, previousStep, currentStep));
      prevNavStepRef.current = currentStep;
    }
  }, [activeSection, repairsSubTab, selectedRepairId]);

  // Automatically return to Dashboard after 5 minutes of inactivity (no data entered / no interaction)
  useEffect(() => {
    if (!operator || !token || activeSection === 'dashboard') return;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const handleInactivityTimeout = () => {
      // If left idle on a completely untouched empty acceptance stub, clean it up so no empty row remains
      if (activeSection === 'riparazioni' && repairsSubTab === 'accetta' && selectedRepairId) {
        const currentTicket = repairsRef.current.find((r) => r.id === selectedRepairId);
        if (currentTicket && isCompletelyBlankTicket(currentTicket)) {
          deletingRepairIdsRef.current.add(currentTicket.id);
          setRepairs((prev) => prev.filter((r) => r.id !== currentTicket.id));
          void api.deleteRepair(currentTicket.id).catch(() => {
            deletingRepairIdsRef.current.delete(currentTicket.id);
          });
        }
      }

      incompleteAcceptanceRef.current = null;
      setIncompleteExitPrompt(null);
      setDeleteDialog(null);
      setThemeModalOpen(false);
      setSelectedRepairId(null);
      setRepairsSubTab('lista');
      setActiveSection('dashboard');
    };

    const resetTimer = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      timeoutId = setTimeout(handleInactivityTimeout, INACTIVITY_DASHBOARD_TIMEOUT_MS);
    };

    const activityEvents: (keyof DocumentEventMap)[] = [
      'input',
      'change',
      'keydown',
      'pointerdown',
      'mousedown',
      'touchstart',
      'click',
      'wheel',
    ];

    resetTimer();
    for (const evt of activityEvents) {
      document.addEventListener(evt, resetTimer, { capture: true, passive: true });
    }

    return () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      for (const evt of activityEvents) {
        document.removeEventListener(evt, resetTimer, { capture: true });
      }
    };
  }, [operator, token, activeSection, repairsSubTab, selectedRepairId]);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setNeedsSetup(res.needsSetup);
        setShopTitle(res.shopName || 'RiparaSoft');
        if (res.theme) {
          setPreAuthTheme(normalizeAppTheme(res.theme));
        }
        if (res.license) {
          setLicenseStatus(res.license);
        }
      })
      .catch(() => {
        // fallback handled on auth screen
      })
      .finally(() => setBootLoading(false));
  }, []);

  const activeTheme = useMemo(
    () => normalizeAppTheme(settings?.theme ?? preAuthTheme),
    [settings?.theme, preAuthTheme]
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', activeTheme.mode === 'scuro');
    root.dataset.accent = activeTheme.accent;
    root.dataset.sidebar = activeTheme.sidebarStyle;
    root.dataset.fontScale = String(activeTheme.fontScale);
    root.dataset.radius = activeTheme.borderRadius;
    root.dataset.density = activeTheme.density;
    root.dataset.elevation = activeTheme.cardElevation;
    root.dataset.contrast = activeTheme.contrast;
    root.dataset.reducedMotion = activeTheme.reducedMotion ? 'true' : 'false';
    root.style.fontSize = `${activeTheme.fontScale}%`;
    root.style.setProperty('--app-font-sans', resolveFontFamilyStack(activeTheme.fontFamily));

    // Custom accent color palette (overrides preset data-accent when provided)
    const customAccent = activeTheme.customAccentHex
      ? computeAccentPalette(activeTheme.customAccentHex, activeTheme.mode)
      : null;
    if (customAccent) {
      root.dataset.customAccent = 'true';
      root.style.setProperty('--app-accent', customAccent.accent);
      root.style.setProperty('--app-accent-hover', customAccent.accentHover);
      root.style.setProperty('--app-accent-soft', customAccent.accentSoft);
      root.style.setProperty('--app-accent-soft-border', customAccent.accentSoftBorder);
      root.style.setProperty('--app-accent-soft-text', customAccent.accentSoftText);
    } else {
      delete root.dataset.customAccent;
      root.style.removeProperty('--app-accent');
      root.style.removeProperty('--app-accent-hover');
      root.style.removeProperty('--app-accent-soft');
      root.style.removeProperty('--app-accent-soft-border');
      root.style.removeProperty('--app-accent-soft-text');
    }

    // Page canvas background
    if (activeTheme.pageBgHex) {
      root.dataset.customPageBg = 'true';
      root.style.setProperty('--app-page-bg', activeTheme.pageBgHex);
    } else {
      delete root.dataset.customPageBg;
      root.style.removeProperty('--app-page-bg');
    }

    // Surface / card / modal background
    if (activeTheme.surfaceBgHex) {
      root.dataset.customSurfaceBg = 'true';
      root.style.setProperty('--app-surface-bg', activeTheme.surfaceBgHex);
    } else {
      delete root.dataset.customSurfaceBg;
      root.style.removeProperty('--app-surface-bg');
    }

    // Top header bar background & automatic contrast text
    const headerPalette = activeTheme.headerBgHex
      ? computeHeaderPalette(activeTheme.headerBgHex)
      : null;
    if (headerPalette) {
      root.dataset.customHeaderBg = 'true';
      root.style.setProperty('--app-header-bg', headerPalette.bg);
      root.style.setProperty('--app-header-text', headerPalette.text);
      root.style.setProperty('--app-header-muted', headerPalette.muted);
      root.style.setProperty('--app-header-border', headerPalette.border);
      root.style.setProperty('--app-header-hover', headerPalette.hoverBg);
    } else {
      delete root.dataset.customHeaderBg;
      root.style.removeProperty('--app-header-bg');
      root.style.removeProperty('--app-header-text');
      root.style.removeProperty('--app-header-muted');
      root.style.removeProperty('--app-header-border');
      root.style.removeProperty('--app-header-hover');
    }

    // Primary text color
    if (activeTheme.textColorHex) {
      root.dataset.customTextColor = 'true';
      root.style.setProperty('--app-text-primary', activeTheme.textColorHex);
    } else {
      delete root.dataset.customTextColor;
      root.style.removeProperty('--app-text-primary');
    }

    // Borders and dividers color
    if (activeTheme.borderColorHex) {
      root.dataset.customBorderColor = 'true';
      root.style.setProperty('--app-border-color', activeTheme.borderColorHex);
    } else {
      delete root.dataset.customBorderColor;
      root.style.removeProperty('--app-border-color');
    }

    // Focused editable field highlight color
    const focusBg = activeTheme.focusFieldBgHex || DEFAULT_FOCUS_FIELD_BG_HEX;
    const focusText = computeContrastText(focusBg);
    root.style.setProperty('--app-focus-bg', focusBg);
    root.style.setProperty('--app-focus-text', focusText);
    root.style.setProperty(
      '--app-focus-placeholder',
      focusText === '#FFFFFF' ? '#CBD5E1' : '#64748B'
    );
  }, [activeTheme]);

  const loadWorkspaceData = useCallback(async () => {
    const snap = await api.fetchBootstrap();
    setRepairs(snap.repairs);
    setCustomers(snap.customers);
    setSpares(snap.spares);
    setAppointments(snap.appointments);
    const loadedReminders = snap.reminders || [];
    const todayIso = getItalianDateInputValue();
    setReminders(loadedReminders);
    setUsedPurchases(snap.usedPurchases || []);
    setSettings(snap.settings);
    setOperators(snap.operators);
    setBackupInfo(snap.backupInfo);
    setStations(snap.stations);
    setShopTitle(snap.settings.shopName);
    if (!hasStartupReminderItems(snap.appointments, loadedReminders, todayIso)) {
      setStartupReminderDismissed(true);
    }
    setStartupReminderReady(true);
  }, []);

  const handleAuthenticated = async (authOperator: Operator, authToken: string) => {
    setSessionNotice('');
    setSessionToken(authToken);
    setToken(authToken);
    setOperator(authOperator);
    setNeedsSetup(false);
    try {
      await loadWorkspaceData();
    } catch (err) {
      setSessionToken(null);
      setToken(null);
      setOperator(null);
      throw err;
    }
  };

  const resetSession = useCallback((notice = '') => {
    setSessionToken(null);
    setToken(null);
    setOperator(null);
    setSessionNotice(notice);
    setWsConnected(false);
    setRepairs([]);
    setCustomers([]);
    setSpares([]);
    setAppointments([]);
    setReminders([]);
    setUsedPurchases([]);
    setSettings(null);
    setOperators([]);
    setBackupInfo(null);
    setStations([]);
    setSelectedRepairId(null);
    setActiveSection('dashboard');
    setRepairsSubTab('lista');
    setNavHistory([]);
    prevNavStepRef.current = DASHBOARD_NAV_STEP;
    isNavigatingBackRef.current = false;
    setThemeModalOpen(false);
    setDeleteDialog(null);
    setIncompleteExitPrompt(null);
    incompleteAcceptanceRef.current = null;
    setStartupReminderReady(false);
    setStartupReminderDismissed(false);
    deletingRepairIdsRef.current.clear();
    setSaveState('idle');
    setLastSavedAt(undefined);
  }, []);

  const handleLogout = useCallback(() => {
    resetSession('');
  }, [resetSession]);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      resetSession('Sessione scaduta o non più valida. Effettua nuovamente l’accesso.');
    });
  }, [resetSession]);

  useEffect(() => {
    return subscribeLicenseBlocked((blockedStatus) => {
      resetSession('');
      if (blockedStatus) {
        setLicenseStatus(blockedStatus);
      } else {
        api
          .getLicenseStatus(true)
          .then((fresh) => setLicenseStatus(fresh))
          .catch(() => {
            setLicenseStatus((prev) =>
              prev
                ? { ...prev, valid: false, reason: 'missing' }
                : null
            );
          });
      }
    });
  }, [resetSession]);

  const handleLicenseStatusChanged = useCallback(
    (nextStatus: LicenseGateStatus) => {
      setLicenseStatus(nextStatus);
      if (!nextStatus.valid) {
        resetSession('');
      }
    },
    [resetSession]
  );

  // Real-time WebSocket synchronization
  useEffect(() => {
    if (!token) return;
    const localClientId = getClientId();

    const disconnect = connectRealtimeSync(
      token,
      (event: WSServerEvent) => {
        switch (event.type) {
          case 'presence:update':
            setStations(event.stations);
            break;
          case 'repair:upserted':
            if (event.actorId !== localClientId) {
              setRepairs((prev) => upsertById(prev, event.repair));
            }
            break;
          case 'repair:deleted':
            setRepairs((prev) => prev.filter((r) => r.id !== event.id));
            if (incompleteAcceptanceRef.current?.repairId === event.id) {
              incompleteAcceptanceRef.current = null;
            }
            if (selectedRepairIdRef.current === event.id) {
              setSelectedRepairId(null);
              setRepairsSubTab('lista');
            }
            break;
          case 'customer:upserted':
            if (event.actorId !== localClientId) {
              setCustomers((prev) => upsertById(prev, event.customer));
            }
            break;
          case 'customer:deleted':
            setCustomers((prev) => prev.filter((c) => c.id !== event.id));
            break;
          case 'customers:cleared':
            setCustomers([]);
            break;
          case 'spare:upserted':
            if (event.actorId !== localClientId) {
              setSpares((prev) => upsertById(prev, event.spare));
            }
            break;
          case 'spare:deleted':
            setSpares((prev) => prev.filter((s) => s.id !== event.id));
            break;
          case 'appointment:upserted':
            if (event.actorId !== localClientId) {
              setAppointments((prev) => upsertById(prev, event.appointment));
            }
            break;
          case 'appointment:deleted':
            setAppointments((prev) => prev.filter((a) => a.id !== event.id));
            break;
          case 'reminder:upserted':
            if (event.actorId !== localClientId) {
              setReminders((prev) => upsertById(prev, event.reminder));
            }
            break;
          case 'reminder:deleted':
            setReminders((prev) => prev.filter((r) => r.id !== event.id));
            break;
          case 'usedPurchase:upserted':
            if (event.actorId !== localClientId) {
              setUsedPurchases((prev) => upsertById(prev, event.usedPurchase));
            }
            break;
          case 'usedPurchase:deleted':
            setUsedPurchases((prev) => prev.filter((u) => u.id !== event.id));
            break;
          case 'settings:updated':
            if (event.actorId !== localClientId) {
              setSettings(event.settings);
              setShopTitle(event.settings.shopName);
            }
            break;
          case 'operators:updated': {
            setOperators(event.operators);
            const currentOp = operatorRef.current;
            if (currentOp && currentOp.id !== 'op_env_admin') {
              const updatedSelf = event.operators.find((o) => o.id === currentOp.id);
              if (!updatedSelf || !updatedSelf.active) {
                resetSession(
                  'Account operatore disattivato o rimosso. Effettua nuovamente l’accesso.'
                );
                break;
              }
              setOperator(updatedSelf);
            }
            break;
          }
          case 'database:restored':
            void loadWorkspaceData().catch(() => {
              // ignore transient reload error
            });
            break;
        }
      },
      (connected) => setWsConnected(connected)
    );

    return () => disconnect();
  }, [token, loadWorkspaceData, resetSession]);

  const markSavedNow = useCallback(() => {
    setSaveState('saved');
    setLastSavedAt(
      new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
    );
  }, []);

  const handleStartNewAcceptance = useCallback(
    async (
      prefillCustomer?: Partial<Customer>,
      prefillDevice?: RepairDevicePrefill
    ): Promise<RepairTicket | null> => {
      if (reservingLockRef.current) return null;
      reservingLockRef.current = true;
      lastReservePrefillRef.current = prefillCustomer;
      lastReserveDevicePrefillRef.current = prefillDevice;

      setActiveSection('riparazioni');
      setRepairsSubTab('accetta');
      setSelectedRepairId(null);
      setIsReservingRepair(true);
      setReserveRepairError('');
      setSaveState('saving');

      try {
        const reserved = await api.reserveRepair(prefillCustomer, prefillDevice);
        setRepairs((prev) => upsertById(prev, reserved));
        setSelectedRepairId(reserved.id);
        markSavedNow();
        return reserved;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossibile prenotare il numero progressivo dal server';
        setReserveRepairError(msg);
        setSaveState('error');
        return null;
      } finally {
        reservingLockRef.current = false;
        setIsReservingRepair(false);
      }
    },
    [markSavedNow]
  );

  const handleIncompleteAcceptanceChange = useCallback(
    (info: IncompleteAcceptanceInfo | null) => {
      incompleteAcceptanceRef.current = info;
    },
    []
  );

  const guardIncompleteAcceptance = useCallback(
    (proceed: () => void) => {
      const incomplete = incompleteAcceptanceRef.current;
      if (activeSection === 'riparazioni' && repairsSubTab === 'accetta' && incomplete) {
        setIncompleteExitPrompt({
          ...incomplete,
          pendingAction: proceed,
        });
        return;
      }
      proceed();
    },
    [activeSection, repairsSubTab]
  );

  const handleContinueIncompleteAcceptance = useCallback(() => {
    setIncompleteExitPrompt(null);
    setHighlightMissingTrigger((n) => n + 1);
  }, []);

  const handleDeleteIncompleteAcceptance = useCallback(async () => {
    const prompt = incompleteExitPrompt;
    if (!prompt || isDeletingIncomplete) return;
    deletingRepairIdsRef.current.add(prompt.repairId);
    setIsDeletingIncomplete(true);
    try {
      await api.deleteRepair(prompt.repairId);
      setRepairs((prev) => prev.filter((r) => r.id !== prompt.repairId));
      incompleteAcceptanceRef.current = null;
      setIncompleteExitPrompt(null);
      prompt.pendingAction();
    } catch {
      deletingRepairIdsRef.current.delete(prompt.repairId);
    } finally {
      setIsDeletingIncomplete(false);
    }
  }, [incompleteExitPrompt, isDeletingIncomplete]);

  const handleSelectRepairsSubTab = useCallback(
    (nextTab: RepairsSubTab, nextRepairId?: string | null) => {
      guardIncompleteAcceptance(() => {
        if (nextRepairId !== undefined) {
          setSelectedRepairId(nextRepairId);
        } else if (nextTab !== 'dettaglio' && nextTab !== 'accetta' && nextTab !== 'veloce') {
          setSelectedRepairId(null);
        }
        setRepairsSubTab(nextTab);
      });
    },
    [guardIncompleteAcceptance]
  );

  const handleRequestNewAcceptance = useCallback(
    (prefillCustomer?: Partial<Customer>) => {
      guardIncompleteAcceptance(() => {
        void handleStartNewAcceptance(prefillCustomer);
      });
    },
    [guardIncompleteAcceptance, handleStartNewAcceptance]
  );

  const handleDuplicateRepair = useCallback(
    (source: RepairTicket) => {
      guardIncompleteAcceptance(() => {
        if (duplicatingLockRef.current) return;
        duplicatingLockRef.current = true;
        setSaveState('saving');
        const payload = buildDuplicatedRepairPayload(source, new Date());
        void (async () => {
          try {
            const duplicated = await api.saveRepair(payload);
            setRepairs((prev) => upsertById(prev, duplicated));
            setActiveSection('riparazioni');
            setSelectedRepairId(duplicated.id);
            setRepairsSubTab('dettaglio');
            markSavedNow();
          } catch {
            setSaveState('error');
          } finally {
            duplicatingLockRef.current = false;
          }
        })();
      });
    },
    [guardIncompleteAcceptance, markSavedNow]
  );

  const handleRetryReserve = useCallback(() => {
    void handleStartNewAcceptance(
      lastReservePrefillRef.current,
      lastReserveDevicePrefillRef.current
    );
  }, [handleStartNewAcceptance]);

  const handleSaveRepair = useCallback(
    async (repair: Partial<RepairTicket>): Promise<RepairTicket> => {
      if (repair.id && deletingRepairIdsRef.current.has(repair.id)) {
        return repair as RepairTicket;
      }
      setSaveState('saving');
      try {
        const saved = await api.saveRepair(repair);
        if (deletingRepairIdsRef.current.has(saved.id)) {
          return saved;
        }
        setRepairs((prev) => upsertById(prev, saved));
        if (saved.customerId) {
          try {
            const freshCustomers = await api.fetchCustomers();
            setCustomers(freshCustomers);
          } catch {
            // Keep current customers list if lightweight refresh temporarily fails
          }
        }
        markSavedNow();
        return saved;
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    [markSavedNow]
  );

  const handleDeleteRepair = (repair: RepairTicket) => {
    const customerLabel = `${repair.customerFirstName} ${repair.customerLastName}`.trim();
    const deviceLabel = `${repair.brand} ${repair.model}`.trim();
    const detailSuffix =
      customerLabel || deviceLabel
        ? ` di ${customerLabel || 'cliente non indicato'}${deviceLabel ? ` (${deviceLabel})` : ''}`
        : '';
    setDeleteDialog({
      title: `Eliminare la scheda ${repair.ticketNumber}?`,
      description: `Stai per eliminare la scheda riparazione ${repair.ticketNumber}${detailSuffix}. Prima dell’eliminazione definitiva ti verrà richiesta una seconda conferma.`,
      requireDoubleConfirm: true,
      firstConfirmLabel: 'Conferma (1/2)',
      secondStepTitle: `Conferma definitiva · Scheda ${repair.ticketNumber}`,
      secondStepDescription: `Seconda e ultima conferma: la scheda riparazione ${repair.ticketNumber}${detailSuffix} verrà rimossa definitivamente dal database NAS.`,
      secondConfirmLabel: 'Elimina definitivamente',
      onConfirm: async () => {
        deletingRepairIdsRef.current.add(repair.id);
        try {
          await api.deleteRepair(repair.id);
        } catch (err) {
          deletingRepairIdsRef.current.delete(repair.id);
          throw err;
        }
        setRepairs((prev) => prev.filter((r) => r.id !== repair.id));
        if (incompleteAcceptanceRef.current?.repairId === repair.id) {
          incompleteAcceptanceRef.current = null;
        }
        if (selectedRepairIdRef.current === repair.id) {
          setSelectedRepairId(null);
          setRepairsSubTab('lista');
        }
      },
    });
  };

  const handleSaveCustomer = async (customer: Partial<Customer>): Promise<Customer> => {
    setSaveState('saving');
    try {
      const saved = await api.saveCustomer(customer);
      setCustomers((prev) => upsertById(prev, saved));
      markSavedNow();
      return saved;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleDeleteCustomer = (customer: Customer) => {
    setDeleteDialog({
      title: `Eliminare ${customer.firstName} ${customer.lastName}?`,
      description: 'Il contatto sarà rimosso dalla rubrica clienti.',
      onConfirm: async () => {
        await api.deleteCustomer(customer.id);
        setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
      },
    });
  };

  const handleClearAllCustomers = async (payload: {
    adminPassword: string;
    confirmStep1: boolean;
    confirmStep2: boolean;
  }): Promise<number> => {
    setSaveState('saving');
    try {
      const res = await api.clearAllCustomers(payload);
      setCustomers([]);
      markSavedNow();
      return res.deletedCount;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleSaveSpare = async (spare: Partial<SparePart>): Promise<SparePart> => {
    setSaveState('saving');
    try {
      const saved = await api.saveSpare(spare);
      setSpares((prev) => upsertById(prev, saved));
      if (saved.customerId) {
        try {
          const freshCustomers = await api.fetchCustomers();
          setCustomers(freshCustomers);
        } catch {
          // Keep current customers list if lightweight refresh temporarily fails
        }
      }
      markSavedNow();
      return saved;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleDeleteSpare = (spare: SparePart) => {
    const accessory = isAccessoryOrder(spare);
    const label = `${spare.brand && spare.brand.toLowerCase() !== 'universale' ? `${spare.brand} ` : ''}${spare.model}`.trim();
    setDeleteDialog({
      title: accessory
        ? `Eliminare ordine accessorio ${label}?`
        : `Eliminare ricambio ${label}?`,
      description: accessory
        ? `L’ordine "${spare.category}" verrà eliminato dall’elenco ordini accessori al banco.`
        : `La voce "${spare.category}" verrà eliminata dall’elenco ricambi e preventivi.`,
      onConfirm: async () => {
        await api.deleteSpare(spare.id);
        setSpares((prev) => prev.filter((s) => s.id !== spare.id));
      },
    });
  };

  const handleSaveAppointment = async (
    appointment: Partial<Appointment>
  ): Promise<Appointment> => {
    setSaveState('saving');
    try {
      const saved = await api.saveAppointment(appointment);
      setAppointments((prev) => upsertById(prev, saved));
      if (saved.customerId) {
        try {
          const freshCustomers = await api.fetchCustomers();
          setCustomers(freshCustomers);
        } catch {
          // Keep current customers list if lightweight refresh temporarily fails
        }
      }
      markSavedNow();
      return saved;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleAcceptRepairFromAppointment = useCallback(
    async (appointment: Appointment) => {
      const { prefillCustomer, prefillDevice } = buildRepairPrefillFromAppointment(
        appointment,
        customers,
        settings?.deviceBrands
      );
      const reserved = await handleStartNewAcceptance(prefillCustomer, prefillDevice);
      if (reserved) {
        try {
          const updatedApt = await api.saveAppointment({
            ...appointment,
            linkedRepairId: reserved.id,
          });
          setAppointments((prev) => upsertById(prev, updatedApt));
        } catch {
          // Non-blocking: repair acceptance is already open and reserved
        }
      }
    },
    [customers, settings?.deviceBrands, handleStartNewAcceptance]
  );

  const handleDeleteAppointment = (appointment: Appointment) => {
    const canDeleteGoogleEvent = Boolean(
      appointment.googleEventId?.trim() && getGoogleCalendarToken()
    );
    setDeleteDialog({
      title: `Eliminare appuntamento di ${appointment.customerName}?`,
      description: canDeleteGoogleEvent
        ? `L’appuntamento del ${appointment.date} (${appointment.timeSlot}) verrà rimosso dall’app e anche dal tuo Google Calendar.`
        : `L’appuntamento del ${appointment.date} (${appointment.timeSlot}) verrà rimosso.`,
      onConfirm: async () => {
        if (canDeleteGoogleEvent && appointment.googleEventId) {
          try {
            await deleteGoogleCalendarEvent(appointment.googleEventId);
          } catch {
            // Non-blocking: local appointment deletion should still succeed if Google event was already removed
          }
        }
        await api.deleteAppointment(appointment.id);
        setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
      },
    });
  };

  const handleSaveReminder = async (reminder: Partial<Reminder>): Promise<Reminder> => {
    setSaveState('saving');
    try {
      const saved = await api.saveReminder(reminder);
      setReminders((prev) => upsertById(prev, saved));
      markSavedNow();
      return saved;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleDeleteReminder = (reminder: Reminder) => {
    setDeleteDialog({
      title: `Eliminare promemoria di ${reminder.customerName}?`,
      description: `Il promemoria del ${reminder.date} («${reminder.activity}») verrà rimosso.`,
      onConfirm: async () => {
        await api.deleteReminder(reminder.id);
        setReminders((prev) => prev.filter((r) => r.id !== reminder.id));
      },
    });
  };

  const handleSaveUsedPurchase = async (purchase: Partial<UsedPurchase>) => {
    setSaveState('saving');
    try {
      const saved = await api.saveUsedPurchase(purchase);
      setUsedPurchases((prev) => upsertById(prev, saved));
      markSavedNow();
      return saved;
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleDeleteUsedPurchase = (purchase: UsedPurchase) => {
    setDeleteDialog({
      title: `Eliminare acquisto di ${purchase.brand} ${purchase.model}?`,
      description: `La registrazione dell'acquisto da ${purchase.sellerLastName} ${purchase.sellerFirstName} (IMEI/Seriale: ${purchase.imeiOrSerial}) verrà rimossa.`,
      onConfirm: async () => {
        await api.deleteUsedPurchase(purchase.id);
        setUsedPurchases((prev) => prev.filter((u) => u.id !== purchase.id));
      },
    });
  };

  const handleRefreshBackupInfo = useCallback(async () => {
    const info = await api.getBackupInfo();
    setBackupInfo(info);
  }, []);

  const handleSaveSettings = async (next: ShopSettings) => {
    setSaveState('saving');
    try {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      setShopTitle(saved.shopName);
      try {
        const info = await api.getBackupInfo();
        setBackupInfo(info);
      } catch {
        // keep existing backupInfo if refresh temporarily fails
      }
      markSavedNow();
    } catch (err) {
      setSaveState('error');
      throw err;
    }
  };

  const handleToggleQuickTheme = useCallback(() => {
    const nextMode = activeTheme.mode === 'scuro' ? 'chiaro' : 'scuro';
    const nextTheme = normalizeAppTheme({ ...activeTheme, mode: nextMode });
    if (!settings) {
      setPreAuthTheme(nextTheme);
      return;
    }
    const nextSettings: ShopSettings = {
      ...settings,
      theme: nextTheme,
    };
    setSettings(nextSettings);
    void handleSaveSettings(nextSettings).catch(() => {
      // error state handled inside handleSaveSettings
    });
  }, [activeTheme, settings]);

  const handleSaveElementColorOverrides = useCallback(
    async (nextOverrides: Record<string, ElementColorOverride>) => {
      if (!settings) return;
      const nextTheme = normalizeAppTheme({
        ...activeTheme,
        elementOverrides: nextOverrides,
      });
      const nextSettings: ShopSettings = {
        ...settings,
        theme: nextTheme,
      };
      setSettings(nextSettings);
      await handleSaveSettings(nextSettings);
    },
    [activeTheme, settings]
  );

  const handleSaveRepairsListTextSizes = useCallback(
    async (nextSizes: Record<string, number>) => {
      if (!settings) return;
      const nextTheme = normalizeAppTheme({
        ...activeTheme,
        repairsListTextSizes: nextSizes,
      });
      const nextSettings: ShopSettings = {
        ...settings,
        theme: nextTheme,
      };
      setSettings(nextSettings);
      await handleSaveSettings(nextSettings);
    },
    [activeTheme, settings]
  );

  const handleToggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('riparadesk_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleRunBackupNow = useCallback(
    async (payload: {
      scope: AutoBackupScope;
      destinationFolder: string;
    }): Promise<AutoBackupRecord> => {
      setSaveState('saving');
      try {
        const res = await api.runBackupNow(payload);
        setBackupInfo(res.backupInfo);
        setSettings(res.settings);
        markSavedNow();
        return res.backup;
      } catch (err) {
        setSaveState('error');
        throw err;
      }
    },
    [markSavedNow]
  );

  const handleCreateOperator = async (payload: {
    username: string;
    displayName: string;
    role: OperatorRole;
    password: string;
    signatureDataUrl?: string;
    signatureSignedAt?: string;
  }) => {
    const res = await api.createOperator(payload);
    setOperators(res.operators);
  };

  const handleUpdateOperatorSignature = async (id: string, signatureDataUrl: string | null) => {
    const res = await api.updateOperatorSignature(id, { signatureDataUrl });
    setOperators(res.operators);
    setOperator((prev) => {
      if (!prev || prev.id !== id) return prev;
      return res.operators.find((o) => o.id === id) ?? prev;
    });
  };

  const handleOperatorsUpdated = useCallback((nextOperators: Operator[]) => {
    setOperators(nextOperators);
    setOperator((prev) => {
      if (!prev) return prev;
      return nextOperators.find((o) => o.id === prev.id) ?? prev;
    });
  }, []);

  const handleDeleteOperator = async (id: string) => {
    const res = await api.deleteOperator(id);
    setOperators(res.operators);
  };

  const sidebarCounts = useMemo(() => {
    const sparesToOrder = spares.filter(
      (s) => !isAccessoryOrder(s) && s.status === 'da_ordinare'
    ).length;
    const accessoriesToOrder = spares.filter(
      (s) => isAccessoryOrder(s) && s.status === 'da_ordinare'
    ).length;
    const orderCounts = getOrdersSidebarCounts(spares);
    return {
      activeRepairs: repairs.filter((r) => r.statusId !== 'consegnato').length,
      sparesToOrder,
      accessoriesToOrder,
      totalOrdersToPlace: sparesToOrder + accessoriesToOrder,
      ordersToOrder: orderCounts.daOrdinare,
      ordersOrdered: orderCounts.ordinati,
      ordersArrived: orderCounts.arrivati,
      upcomingAppointments: appointments.filter(
        (a) => a.status !== 'annullato' && a.status !== 'completato'
      ).length,
      pendingReminders: reminders.filter((r) => r.status !== 'completato').length,
      usedPurchases: usedPurchases.length,
    };
  }, [repairs, spares, appointments, reminders, usedPurchases]);

  const backTargetStep = useMemo(() => {
    const currentStep: AppNavStep = {
      section: activeSection,
      repairsSubTab,
      selectedRepairId,
    };
    const validIds = new Set(repairs.map((r) => r.id));
    return resolvePreviousNavStep(navHistory, currentStep, validIds).target;
  }, [navHistory, activeSection, repairsSubTab, selectedRepairId, repairs]);

  const backTargetLabel = useMemo(
    () => (backTargetStep ? formatNavStepLabel(backTargetStep) : ''),
    [backTargetStep]
  );

  const handleGoBack = useCallback(() => {
    guardIncompleteAcceptance(() => {
      const currentStep: AppNavStep = {
        section: activeSection,
        repairsSubTab,
        selectedRepairId,
      };
      const validIds = new Set(repairsRef.current.map((r) => r.id));
      const { target, nextHistory } = resolvePreviousNavStep(navHistory, currentStep, validIds);
      if (!target) return;
      isNavigatingBackRef.current = true;
      setNavHistory(nextHistory);
      setUrgentOnlyFilter(false);
      setSelectedRepairId(target.selectedRepairId);
      setRepairsSubTab(target.repairsSubTab);
      setActiveSection(target.section);
    });
  }, [guardIncompleteAcceptance, activeSection, repairsSubTab, selectedRepairId, navHistory]);

  const handleNavigateTargetSection = useCallback(
    (section: DashboardTargetSection) => {
      guardIncompleteAcceptance(() => {
        if (section === 'ordini_laboratorio') {
          setOrdersLaunchIntent({ itemType: null, nonce: 0 });
          setOrdersSearchPrefill((prev) => ({ query: '', scope: 'ricambio', nonce: prev.nonce + 1 }));
          setActiveSection('ordini');
          return;
        }
        if (section === 'ordini_banco') {
          setOrdersLaunchIntent({ itemType: null, nonce: 0 });
          setOrdersSearchPrefill((prev) => ({ query: '', scope: 'accessorio', nonce: prev.nonce + 1 }));
          setActiveSection('ordini');
          return;
        }
        if (section === 'ordini') {
          setOrdersSearchPrefill((prev) => ({ query: '', scope: 'all', nonce: prev.nonce + 1 }));
          setOrdersLaunchIntent({ itemType: null, nonce: 0 });
        }
        if (section === 'preventivi') {
          setQuotesSearchPrefill({ query: '', nonce: 0 });
        }
        if (section === 'appuntamenti') {
          setAppointmentsFocusPrefill({ date: '', nonce: 0 });
          triggerAutoReconnectIfNeeded();
        }
        if (section === 'promemoria') {
          setRemindersSearchPrefill({ query: '', nonce: 0 });
        }
        if (section === 'usato_valutazione') {
          setUsedSubTabIntent((prev) => ({ tab: 'valutazione', nonce: prev.nonce + 1 }));
          setActiveSection('usato');
          return;
        }
        if (section === 'usato_acquisto') {
          setUsedSubTabIntent((prev) => ({ tab: 'acquisto', nonce: prev.nonce + 1 }));
          setActiveSection('usato');
          return;
        }
        if (section === 'usato') {
          setUsedSubTabIntent((prev) => ({ tab: 'valutazione', nonce: prev.nonce + 1 }));
          setActiveSection('usato');
          return;
        }
        setActiveSection(section);
        if (section === 'riparazioni') {
          setSelectedRepairId(null);
          setRepairsSubTab('lista');
          setRepairsSearchPrefill((prev) => ({ query: '', nonce: prev.nonce + 1 }));
        }
      });
    },
    [guardIncompleteAcceptance]
  );

  const handleSelectSidebarItem = useCallback(
    (item: SidebarNavItemId) => {
      if (item === 'dashboard') {
        guardIncompleteAcceptance(() => {
          setSelectedRepairId(null);
          setActiveSection('dashboard');
        });
        return;
      }
      handleNavigateTargetSection(item);
    },
    [guardIncompleteAcceptance, handleNavigateTargetSection]
  );

  const handleSelectGlobalSearchResult = useCallback(
    (result: UniversalSearchResult) => {
      guardIncompleteAcceptance(() => {
        switch (result.category) {
          case 'riparazioni':
            setRepairsSearchPrefill((prev) => ({
              query: result.targetQuery,
              nonce: prev.nonce + 1,
            }));
            setSelectedRepairId(null);
            setUrgentOnlyFilter(false);
            setRepairsSubTab('lista');
            setActiveSection('riparazioni');
            break;
          case 'clienti':
            setCustomersSearchPrefill((prev) => ({
              query: result.targetQuery,
              nonce: prev.nonce + 1,
            }));
            setSelectedRepairId(null);
            setUrgentOnlyFilter(false);
            setRepairsSubTab('clienti');
            setActiveSection('riparazioni');
            break;
          case 'preventivi':
            setQuotesSearchPrefill((prev) => ({
              query: result.targetQuery,
              nonce: prev.nonce + 1,
            }));
            setActiveSection('preventivi');
            break;
          case 'ordini_laboratorio':
            setOrdersLaunchIntent({ itemType: null, nonce: 0 });
            setOrdersSearchPrefill((prev) => ({
              query: result.targetQuery,
              scope: 'ricambio',
              nonce: prev.nonce + 1,
            }));
            setActiveSection('ordini');
            break;
          case 'ordini_banco':
            setOrdersLaunchIntent({ itemType: null, nonce: 0 });
            setOrdersSearchPrefill((prev) => ({
              query: result.targetQuery,
              scope: 'accessorio',
              nonce: prev.nonce + 1,
            }));
            setActiveSection('ordini');
            break;
          case 'appuntamenti':
            setAppointmentsFocusPrefill((prev) => ({
              date: result.targetDate || '',
              nonce: prev.nonce + 1,
            }));
            triggerAutoReconnectIfNeeded();
            setActiveSection('appuntamenti');
            break;
          case 'promemoria':
            setRemindersSearchPrefill((prev) => ({
              query: result.targetQuery,
              nonce: prev.nonce + 1,
            }));
            setActiveSection('promemoria');
            break;
        }
      });
    },
    [guardIncompleteAcceptance]
  );

  const handleSearchRepairsInList = useCallback(
    (query: string) => {
      guardIncompleteAcceptance(() => {
        setRepairsSearchPrefill((prev) => ({ query, nonce: prev.nonce + 1 }));
        setSelectedRepairId(null);
        setRepairsSubTab('lista');
        setActiveSection('riparazioni');
      });
    },
    [guardIncompleteAcceptance]
  );

  // Initialize Firebase Google Calendar listener early so persisted Google email is ready before opening Appuntamenti
  useEffect(() => {
    ensureGoogleCalendarAuthInitialized();
  }, []);

  // Keep Europe/Rome calendar day live so midnight rollovers immediately trigger stagnation reminders
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextIso = getItalianDateInputValue(new Date());
      setItalianTodayIso((prev) => (prev === nextIso ? prev : nextIso));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const stagnantRepairEntries = useMemo(() => {
    if (!operator || !token || !settings || bootLoading) return [];
    return evaluateStagnantRepairs(repairs, settings.statuses, italianTodayIso);
  }, [operator, token, settings, bootLoading, repairs, italianTodayIso]);

  // Auto-enable Sollecito (urgent: true) when a repair has remained in the same status for 5+ days
  useEffect(() => {
    if (!operator || !token || !settings || bootLoading) return;
    const toAutoSollecito = stagnantRepairEntries.filter((entry) => {
      if (!entry.shouldAutoEnableSollecito) return false;
      const inflightKey = `${entry.repairId}:${entry.episodeKey}`;
      return !stagnationSollecitoInFlightRef.current.has(inflightKey);
    });
    if (toAutoSollecito.length === 0) return;

    let cancelled = false;
    (async () => {
      for (const entry of toAutoSollecito) {
        if (cancelled) break;
        const inflightKey = `${entry.repairId}:${entry.episodeKey}`;
        stagnationSollecitoInFlightRef.current.add(inflightKey);
        try {
          await handleSaveRepair({
            ...entry.repair,
            urgent: true,
            stagnationSollecitoKey: entry.episodeKey,
          });
        } catch {
          stagnationSollecitoInFlightRef.current.delete(inflightKey);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [operator, token, settings, bootLoading, stagnantRepairEntries, handleSaveRepair]);

  const visibleStagnantPopupEntries = useMemo(() => {
    return stagnantRepairEntries.filter((entry) => {
      if (!entry.shouldShowReminderPopup || !entry.reminderKey) return false;
      const key = `${entry.repairId}:${entry.reminderKey}`;
      return !sessionAckedStagnationKeys.has(key) && !snoozedStagnationKeys.has(key);
    });
  }, [stagnantRepairEntries, sessionAckedStagnationKeys, snoozedStagnationKeys]);

  const handleAcknowledgeStagnantEntries = useCallback(
    (entriesToAck: StagnantRepairEntry[]) => {
      if (entriesToAck.length === 0) return;
      setSessionAckedStagnationKeys((prev) => {
        const next = new Set(prev);
        for (const e of entriesToAck) {
          if (e.reminderKey) next.add(`${e.repairId}:${e.reminderKey}`);
        }
        return next;
      });
      void (async () => {
        for (const entry of entriesToAck) {
          if (!entry.reminderKey) continue;
          const inflightKey = `${entry.repairId}:${entry.episodeKey}`;
          const ensureSollecito =
            entry.shouldAutoEnableSollecito ||
            stagnationSollecitoInFlightRef.current.has(inflightKey);
          try {
            await handleSaveRepair({
              ...entry.repair,
              ...(ensureSollecito
                ? { urgent: true, stagnationSollecitoKey: entry.episodeKey }
                : {}),
              stagnationReminderAckKey: entry.reminderKey,
            });
          } catch {
            // Keep locally acknowledged for this session even if save fails transiently
          }
        }
      })();
    },
    [handleSaveRepair]
  );

  const handleOpenRepairFromStagnant = useCallback(
    (entry: StagnantRepairEntry) => {
      const targetKey = entry.reminderKey ? `${entry.repairId}:${entry.reminderKey}` : '';
      if (targetKey) {
        setSessionAckedStagnationKeys((prev) => {
          const next = new Set(prev);
          next.add(targetKey);
          return next;
        });
      }
      setSnoozedStagnationKeys((prev) => {
        const next = new Set(prev);
        for (const other of visibleStagnantPopupEntries) {
          if (other.reminderKey) next.add(`${other.repairId}:${other.reminderKey}`);
        }
        return next;
      });
      if (entry.reminderKey) {
        const inflightKey = `${entry.repairId}:${entry.episodeKey}`;
        const ensureSollecito =
          entry.shouldAutoEnableSollecito ||
          stagnationSollecitoInFlightRef.current.has(inflightKey);
        void handleSaveRepair({
          ...entry.repair,
          ...(ensureSollecito
            ? { urgent: true, stagnationSollecitoKey: entry.episodeKey }
            : {}),
          stagnationReminderAckKey: entry.reminderKey,
        }).catch(() => {});
      }
      guardIncompleteAcceptance(() => {
        setSelectedRepairId(entry.repairId);
        setRepairsSubTab(entry.repair.quickRepair ? 'veloce' : 'dettaglio');
        setActiveSection('riparazioni');
      });
    },
    [visibleStagnantPopupEntries, handleSaveRepair, guardIncompleteAcceptance]
  );

  const handleQuickStatusChangeFromStagnant = useCallback(
    async (entry: StagnantRepairEntry, nextStatus: { id: string; label: string }) => {
      if (!settings || !operator) return;
      const updated = buildStatusChangeRepairUpdate(
        entry.repair,
        nextStatus,
        settings.statuses,
        operator.displayName
      );
      await handleSaveRepair(updated);
    },
    [settings, operator, handleSaveRepair]
  );

  if (bootLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-500 dark:text-slate-400">
        Caricamento gestionale...
      </div>
    );
  }

  const hiddenLicenseConsole = (
    <HiddenLicenseConsoleModal
      shopName={shopTitle}
      licenseStatus={licenseStatus}
      onLicenseStatusChanged={(nextStatus) => {
        handleLicenseStatusChanged(nextStatus);
        if (nextStatus.valid) {
          api
            .getAuthStatus()
            .then((res) => {
              setNeedsSetup(res.needsSetup);
              setShopTitle(res.shopName || 'RiparaSoft');
            })
            .catch(() => {
              // keep existing pre-auth state
            });
        }
      }}
    />
  );

  if (licenseStatus && !licenseStatus.valid) {
    return (
      <>
        <LicenseActivationScreen
          shopName={shopTitle}
          licenseStatus={licenseStatus}
          onActivated={(nextStatus) => {
            setLicenseStatus(nextStatus);
            api
              .getAuthStatus()
              .then((res) => {
                setNeedsSetup(res.needsSetup);
                setShopTitle(res.shopName || 'RiparaSoft');
              })
              .catch(() => {
                // keep existing pre-auth state
              });
          }}
        />
        {hiddenLicenseConsole}
      </>
    );
  }

  if (!operator || !token || !settings) {
    return (
      <>
        <AuthScreen
          needsSetup={needsSetup}
          shopName={shopTitle}
          sessionNotice={sessionNotice}
          onAuthenticated={handleAuthenticated}
        />
        {hiddenLicenseConsole}
      </>
    );
  }

  const activeSidebarItem: SidebarNavItemId = activeSection;
  const hasActiveStartupReminderItems = hasStartupReminderItems(
    appointments,
    reminders,
    italianTodayIso
  );
  const startupReminderOpen =
    startupReminderReady &&
    !startupReminderDismissed &&
    hasActiveStartupReminderItems &&
    !themeModalOpen &&
    !deleteDialog &&
    !incompleteExitPrompt;

  return (
    <PresetSuggestionPromptProvider settings={settings} onSaveSettings={handleSaveSettings}>
      <div
        data-app-shell="true"
        className="flex min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
      >
      <AppSidebar
        shopName={settings.shopName}
        shopLogo={settings.shopLogo}
        activeItem={activeSidebarItem}
        counts={sidebarCounts}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectItem={handleSelectSidebarItem}
        themeMode={activeTheme.mode}
        onToggleQuickTheme={handleToggleQuickTheme}
        operator={operator}
        activeLicense={licenseStatus?.license ?? null}
        licenseGateSuspended={Boolean(licenseStatus?.gateSuspended)}
        onLogout={() => {
          guardIncompleteAcceptance(() => {
            handleLogout();
          });
        }}
        stations={stations}
        wsConnected={wsConnected}
        saveState={saveState}
        lastSavedAt={lastSavedAt}
        onOpenThemeSettings={() => setThemeModalOpen(true)}
        onOpenCustomers={() => {
          guardIncompleteAcceptance(() => {
            setCustomersSearchPrefill({ query: '', nonce: 0 });
            setSelectedRepairId(null);
            setUrgentOnlyFilter(false);
            setActiveSection('riparazioni');
            setRepairsSubTab('clienti');
          });
        }}
        isCustomersActive={activeSection === 'riparazioni' && repairsSubTab === 'clienti'}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          shopName={settings.shopName}
          shopLogo={settings.shopLogo}
          onGoDashboard={() => handleSelectSidebarItem('dashboard')}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          themeMode={activeTheme.mode}
          onToggleQuickTheme={handleToggleQuickTheme}
        />

        <DesktopUpdateBanner />

        <main className="w-full flex-1 px-3 py-3 sm:px-4 sm:py-3.5 lg:px-5">
          {activeSection === 'dashboard' && (
            <DashboardView
              shopName={settings.shopName}
              operatorName={operator.displayName}
              counts={sidebarCounts}
              usedValuationLinksCount={
                Array.isArray(settings.usedValuationLinks)
                  ? settings.usedValuationLinks.length
                  : 3
              }
              repairs={repairs}
              customers={customers}
              spares={spares}
              appointments={appointments}
              reminders={reminders}
              statuses={settings.statuses}
              customerFields={settings.customerFields}
              onNavigate={handleNavigateTargetSection}
              onOpenRepair={(repairId) => {
                const target = repairs.find((r) => r.id === repairId);
                setSelectedRepairId(repairId);
                setRepairsSubTab(target?.quickRepair ? 'veloce' : 'dettaglio');
                setActiveSection('riparazioni');
              }}
              onStartNewAcceptance={() => {
                setActiveSection('riparazioni');
                void handleRequestNewAcceptance();
              }}
              onStartQuickRepair={() => {
                setActiveSection('riparazioni');
                handleSelectRepairsSubTab('veloce', null);
              }}
              onSelectSearchResult={handleSelectGlobalSearchResult}
              onSearchRepairsInList={handleSearchRepairsInList}
            />
          )}

          {activeSection === 'riparazioni' && (
            <RepairsWorkspace
              subTab={repairsSubTab}
              onSelectSubTab={handleSelectRepairsSubTab}
              repairs={repairs}
              selectedRepairId={selectedRepairId}
              isReservingRepair={isReservingRepair}
              reserveRepairError={reserveRepairError}
              onStartNewAcceptance={handleRequestNewAcceptance}
              onRetryReserve={handleRetryReserve}
              customers={customers}
              spares={spares}
              settings={settings}
              onSaveRepair={handleSaveRepair}
              onDeleteRepair={handleDeleteRepair}
              onDuplicateRepair={handleDuplicateRepair}
              onSaveCustomer={handleSaveCustomer}
              onDeleteCustomer={handleDeleteCustomer}
              onClearAllCustomers={handleClearAllCustomers}
              onSaveSpare={handleSaveSpare}
              onDeleteSpare={handleDeleteSpare}
              onSaveSettings={handleSaveSettings}
              onIncompleteAcceptanceChange={handleIncompleteAcceptanceChange}
              highlightMissingTrigger={highlightMissingTrigger}
              externalSearchQuery={repairsSearchPrefill.query}
              externalSearchNonce={repairsSearchPrefill.nonce}
              externalCustomerSearchQuery={customersSearchPrefill.query}
              externalCustomerSearchNonce={customersSearchPrefill.nonce}
              urgentOnlyFilter={urgentOnlyFilter}
              onClearUrgentOnlyFilter={() => setUrgentOnlyFilter(false)}
              operatorName={operator.displayName}
              operators={operators}
              currentOperator={operator}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
              onSaveStateChange={(state, time) => {
                setSaveState(state);
                if (time) setLastSavedAt(time);
              }}
            />
          )}

          {activeSection === 'preventivi' && (
            <QuotesSparesView
              spares={spares}
              settings={settings}
              onSaveSettings={handleSaveSettings}
              onSaveSpare={handleSaveSpare}
              onDeleteSpare={handleDeleteSpare}
              externalSearchQuery={quotesSearchPrefill.query}
              externalSearchNonce={quotesSearchPrefill.nonce}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
              onOpenOrders={() => {
                setOrdersLaunchIntent({ itemType: null, nonce: 0 });
                setOrdersSearchPrefill((prev) => ({ query: '', scope: 'ricambio', nonce: prev.nonce + 1 }));
                setActiveSection('ordini');
              }}
            />
          )}

          {activeSection === 'ordini' && (
            <OrdersSparesAccessoriesView
              spares={spares}
              repairs={repairs}
              customers={customers}
              settings={settings}
              shopName={settings.shopName}
              onSaveSpare={handleSaveSpare}
              onDeleteSpare={handleDeleteSpare}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
              onOpenRepair={(repairId) => {
                setSelectedRepairId(repairId);
                setRepairsSubTab('dettaglio');
                setActiveSection('riparazioni');
              }}
              onOpenPreventivi={() => setActiveSection('preventivi')}
              initialNewOrderType={ordersLaunchIntent.itemType}
              initialActionNonce={ordersLaunchIntent.nonce}
              externalSearchQuery={ordersSearchPrefill.query}
              externalSearchScope={ordersSearchPrefill.scope}
              externalSearchNonce={ordersSearchPrefill.nonce}
            />
          )}

          {activeSection === 'appuntamenti' && (
            <AppointmentsView
              appointments={appointments}
              customers={customers}
              repairs={repairs}
              shopName={settings.shopName}
              onSaveAppointment={handleSaveAppointment}
              onDeleteAppointment={handleDeleteAppointment}
              onAcceptRepairFromAppointment={handleAcceptRepairFromAppointment}
              externalSelectedDate={appointmentsFocusPrefill.date}
              externalFocusNonce={appointmentsFocusPrefill.nonce}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
              onOpenRepair={(repairId) => {
                setSelectedRepairId(repairId);
                setRepairsSubTab('dettaglio');
                setActiveSection('riparazioni');
              }}
            />
          )}

          {activeSection === 'promemoria' && (
            <RemindersView
              reminders={reminders}
              customers={customers}
              onSaveReminder={handleSaveReminder}
              onDeleteReminder={handleDeleteReminder}
              externalSearchQuery={remindersSearchPrefill.query}
              externalSearchNonce={remindersSearchPrefill.nonce}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
            />
          )}

          {activeSection === 'usato' && (
            <UsedDevicesView
              usedPurchases={usedPurchases}
              customers={customers}
              settings={settings}
              initialSubTab={usedSubTabIntent.tab}
              initialSubTabNonce={usedSubTabIntent.nonce}
              onSaveUsedPurchase={handleSaveUsedPurchase}
              onDeleteUsedPurchase={handleDeleteUsedPurchase}
              onSaveSettings={handleSaveSettings}
              onGoBack={handleGoBack}
              backTargetLabel={backTargetLabel}
            />
          )}
        </main>
      </div>

      <AppSettingsModal
        open={themeModalOpen}
        settings={settings}
        repairs={repairs}
        backupInfo={backupInfo}
        operators={operators}
        currentOperator={operator}
        onSaveSettings={handleSaveSettings}
        onRunBackupNow={handleRunBackupNow}
        onRefreshBackupInfo={handleRefreshBackupInfo}
        onCreateOperator={handleCreateOperator}
        onUpdateOperatorSignature={handleUpdateOperatorSignature}
        onOperatorsUpdated={handleOperatorsUpdated}
        onSettingsUpdated={(nextSettings) => {
          setSettings(nextSettings);
          setShopTitle(nextSettings.shopName);
        }}
        onDatabaseRestored={loadWorkspaceData}
        onDeleteOperator={handleDeleteOperator}
        onClose={() => setThemeModalOpen(false)}
      />

      {hiddenLicenseConsole}

      <ConfirmDialog
        open={Boolean(deleteDialog)}
        title={deleteDialog?.title || ''}
        description={deleteDialog?.description || ''}
        confirmLabel="Elimina"
        variant="danger"
        requireDoubleConfirm={deleteDialog?.requireDoubleConfirm}
        firstConfirmLabel={deleteDialog?.firstConfirmLabel}
        secondStepTitle={deleteDialog?.secondStepTitle}
        secondStepDescription={deleteDialog?.secondStepDescription}
        secondConfirmLabel={deleteDialog?.secondConfirmLabel}
        onCancel={() => setDeleteDialog(null)}
        onConfirm={() => {
          const fn = deleteDialog?.onConfirm;
          setDeleteDialog(null);
          if (fn) {
            void fn().catch(() => {
              setSaveState('error');
            });
          }
        }}
      />

      <IncompleteAcceptanceDialog
        open={Boolean(incompleteExitPrompt)}
        ticketNumber={incompleteExitPrompt?.ticketNumber || ''}
        missingFieldLabels={incompleteExitPrompt?.missingFieldLabels || []}
        isDeleting={isDeletingIncomplete}
        onContinue={handleContinueIncompleteAcceptance}
        onDelete={() => {
          void handleDeleteIncompleteAcceptance();
        }}
      />

      <StartupReminderModal
        open={startupReminderOpen}
        todayIso={italianTodayIso}
        appointments={appointments}
        reminders={reminders}
        onClose={() => setStartupReminderDismissed(true)}
        onOpenAppointments={() => {
          setStartupReminderDismissed(true);
          setAppointmentsFocusPrefill((prev) => ({
            date: italianTodayIso,
            nonce: prev.nonce + 1,
          }));
          setActiveSection('appuntamenti');
        }}
        onOpenReminders={() => {
          setStartupReminderDismissed(true);
          setRemindersSearchPrefill((prev) => ({
            query: '',
            nonce: prev.nonce + 1,
          }));
          setActiveSection('promemoria');
        }}
        onSaveAppointment={handleSaveAppointment}
        onSaveReminder={handleSaveReminder}
      />

      <StagnantRepairsReminderModal
        open={
          visibleStagnantPopupEntries.length > 0 &&
          !startupReminderOpen &&
          !themeModalOpen &&
          !deleteDialog &&
          !incompleteExitPrompt
        }
        entries={visibleStagnantPopupEntries}
        statuses={settings.statuses}
        onAcknowledgeAll={handleAcknowledgeStagnantEntries}
        onOpenRepair={handleOpenRepairFromStagnant}
        onChangeStatus={handleQuickStatusChangeFromStagnant}
      />
      <BlockedCharacterToast />
      <ElementColorInspector
        overrides={activeTheme.elementOverrides || {}}
        onSaveOverrides={handleSaveElementColorOverrides}
      />
      <RepairsListTextSizeInspector
        sizes={activeTheme.repairsListTextSizes || {}}
        onSaveSizes={handleSaveRepairsListTextSizes}
      />
      </div>
    </PresetSuggestionPromptProvider>
  );
}
