import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCustomerPrefillFromRepair,
  buildDuplicatedRepairPayload,
  buildRepairPrefillFromAppointment,
  isAccessoryOrder,
  type RepairDevicePrefill,
} from '../shared/logic';
import { normalizeAppTheme } from '../shared/theme';
import type {
  AppThemeConfig,
  Appointment,
  AutoBackupRecord,
  AutoBackupScope,
  BackupInfo,
  ConnectedStation,
  Customer,
  Operator,
  OperatorRole,
  RepairTicket,
  ShopSettings,
  SparePart,
  SparePartItemType,
  WSServerEvent,
} from '../shared/types';
import { AppointmentsView } from './components/AppointmentsView';
import { AuthScreen } from './components/AuthScreen';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { IncompleteAcceptanceDialog } from './components/IncompleteAcceptanceDialog';
import { MobilePhotoCapturePage } from './components/MobilePhotoCapturePage';
import { MobileSignaturePage } from './components/MobileSignaturePage';
import { MobileUnlockPatternPage } from './components/MobileUnlockPatternPage';
import { OrdersSparesAccessoriesView } from './components/OrdersSparesAccessoriesView';
import { PrintReceiptStandalonePage } from './components/PrintReceiptStandalonePage';
import { QuotesSparesView } from './components/QuotesSparesView';
import type { IncompleteAcceptanceInfo } from './components/RepairDetailView';
import { RepairsWorkspace, type RepairsSubTab } from './components/RepairsWorkspace';
import { AppSettingsModal } from './components/AppSettingsModal';
import {
  TopBar,
  type SaveIndicatorState,
  type TopBarBreadcrumbItem,
} from './components/TopBar';
import {
  api,
  connectRealtimeSync,
  getClientId,
  setSessionToken,
} from './utils/api';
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
    !(ticket.deliveredAccessories || '').trim() &&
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
    !(ticket.estimatedDeliveryDate || '').trim()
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
  const { signToken, photoToken, patternToken, printToken } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { signToken: '', photoToken: '', patternToken: '', printToken: '' };
    }
    const params = new URLSearchParams(window.location.search);
    return {
      signToken: (params.get('signToken') || '').trim(),
      photoToken: (params.get('photoToken') || '').trim(),
      patternToken: (params.get('patternToken') || '').trim(),
      printToken: (params.get('printToken') || '').trim(),
    };
  }, []);

  if (printToken) {
    return <PrintReceiptStandalonePage token={printToken} />;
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
  const [shopTitle, setShopTitle] = useState('RiparaDesk');
  const [operator, setOperator] = useState<Operator | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [spares, setSpares] = useState<SparePart[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [backupInfo, setBackupInfo] = useState<BackupInfo | null>(null);
  const [stations, setStations] = useState<ConnectedStation[]>([]);
  const [wsConnected, setWsConnected] = useState(false);

  const [activeSection, setActiveSection] = useState<
    'dashboard' | 'riparazioni' | 'preventivi' | 'appuntamenti' | 'ordini'
  >('dashboard');
  const [repairsSubTab, setRepairsSubTab] = useState<RepairsSubTab>('lista');
  const [selectedRepairId, setSelectedRepairId] = useState<string | null>(null);
  const [urgentOnlyFilter, setUrgentOnlyFilter] = useState(false);
  const [repairsSearchPrefill, setRepairsSearchPrefill] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });
  const [ordersLaunchIntent, setOrdersLaunchIntent] = useState<{
    itemType: SparePartItemType | null;
    nonce: number;
  }>({ itemType: null, nonce: 0 });

  const [saveState, setSaveState] = useState<SaveIndicatorState>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | undefined>(undefined);
  const [preAuthTheme, setPreAuthTheme] = useState<AppThemeConfig>(() => normalizeAppTheme());
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [isReservingRepair, setIsReservingRepair] = useState(false);
  const [reserveRepairError, setReserveRepairError] = useState('');
  const reservingLockRef = useRef(false);
  const duplicatingLockRef = useRef(false);
  const lastReservePrefillRef = useRef<Partial<Customer> | undefined>(undefined);
  const lastReserveDevicePrefillRef = useRef<RepairDevicePrefill | undefined>(undefined);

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

  useEffect(() => installGlobalSentenceCaseRule(), []);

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
        setShopTitle(res.shopName || 'RiparaDesk');
        if (res.theme) {
          setPreAuthTheme(normalizeAppTheme(res.theme));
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
    root.style.fontSize = `${activeTheme.fontScale}%`;
  }, [activeTheme]);

  const loadWorkspaceData = useCallback(async () => {
    const snap = await api.fetchBootstrap();
    setRepairs(snap.repairs);
    setCustomers(snap.customers);
    setSpares(snap.spares);
    setAppointments(snap.appointments);
    setSettings(snap.settings);
    setOperators(snap.operators);
    setBackupInfo(snap.backupInfo);
    setStations(snap.stations);
    setShopTitle(snap.settings.shopName);
  }, []);

  const handleAuthenticated = async (authOperator: Operator, authToken: string) => {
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

  const handleLogout = () => {
    setSessionToken(null);
    setToken(null);
    setOperator(null);
    setWsConnected(false);
    setRepairs([]);
    setCustomers([]);
    setSpares([]);
    setAppointments([]);
    setSettings(null);
    setOperators([]);
    setBackupInfo(null);
    setStations([]);
    setSelectedRepairId(null);
    setActiveSection('dashboard');
    setRepairsSubTab('lista');
    setThemeModalOpen(false);
    setDeleteDialog(null);
    setIncompleteExitPrompt(null);
    incompleteAcceptanceRef.current = null;
    deletingRepairIdsRef.current.clear();
    setSaveState('idle');
    setLastSavedAt(undefined);
  };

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
          case 'settings:updated':
            if (event.actorId !== localClientId) {
              setSettings(event.settings);
              setShopTitle(event.settings.shopName);
            }
            break;
          case 'operators:updated':
            setOperators(event.operators);
            setOperator((prev) => {
              if (!prev) return prev;
              const updatedSelf = event.operators.find((o) => o.id === prev.id);
              return updatedSelf ?? prev;
            });
            break;
        }
      },
      (connected) => setWsConnected(connected)
    );

    return () => disconnect();
  }, [token]);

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
        } else if (nextTab !== 'dettaglio' && nextTab !== 'accetta') {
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

  const handleMultiAcceptance = useCallback(
    (source: RepairTicket) => {
      handleRequestNewAcceptance(buildCustomerPrefillFromRepair(source));
    },
    [handleRequestNewAcceptance]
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
    setDeleteDialog({
      title: `Eliminare appuntamento di ${appointment.customerName}?`,
      description: `L’appuntamento del ${appointment.date} (${appointment.timeSlot}) verrà rimosso.`,
      onConfirm: async () => {
        await api.deleteAppointment(appointment.id);
        setAppointments((prev) => prev.filter((a) => a.id !== appointment.id));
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
    []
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
    return {
      activeRepairs: repairs.filter((r) => r.statusId !== 'consegnato').length,
      sparesToOrder,
      accessoriesToOrder,
      totalOrdersToPlace: sparesToOrder + accessoriesToOrder,
      upcomingAppointments: appointments.filter(
        (a) => a.status !== 'annullato' && a.status !== 'completato'
      ).length,
    };
  }, [repairs, spares, appointments]);

  const breadcrumbs = useMemo<TopBarBreadcrumbItem[]>(() => {
    if (activeSection === 'dashboard') {
      return [{ label: 'Dashboard' }];
    }
    if (activeSection === 'riparazioni') {
      const labels: Record<RepairsSubTab, string> = {
        accetta: 'Accetta riparazione',
        lista: 'Lista riparazioni',
        ricambi: 'Ricambi da ordinare',
        clienti: 'Rubrica clienti',
        impostazioni: 'Impostazioni',
        dettaglio: 'Scheda riparazione',
      };
      return [
        {
          label: 'Riparazioni',
          onClick: () => {
            guardIncompleteAcceptance(() => {
              setSelectedRepairId(null);
              setRepairsSubTab('lista');
            });
          },
        },
        { label: labels[repairsSubTab] },
      ];
    }
    if (activeSection === 'preventivi') {
      return [{ label: 'Preventivi' }];
    }
    if (activeSection === 'ordini') {
      return [{ label: 'Ordini ricambi e accessori' }];
    }
    return [{ label: 'Appuntamenti' }];
  }, [activeSection, repairsSubTab, guardIncompleteAcceptance]);

  if (bootLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-500 dark:text-slate-400">
        Caricamento gestionale...
      </div>
    );
  }

  if (!operator || !token || !settings) {
    return (
      <AuthScreen
        needsSetup={needsSetup}
        shopName={shopTitle}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <TopBar
        shopName={settings.shopName}
        shopLogo={settings.shopLogo}
        breadcrumbs={breadcrumbs}
        onGoDashboard={() => {
          guardIncompleteAcceptance(() => {
            setSelectedRepairId(null);
            setActiveSection('dashboard');
          });
        }}
        operator={operator}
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
        onOpenAcceptRepair={() => {
          setUrgentOnlyFilter(false);
          handleRequestNewAcceptance();
        }}
        isAcceptRepairActive={activeSection === 'riparazioni' && repairsSubTab === 'accetta'}
        onOpenCustomers={() => {
          guardIncompleteAcceptance(() => {
            setSelectedRepairId(null);
            setUrgentOnlyFilter(false);
            setActiveSection('riparazioni');
            setRepairsSubTab('clienti');
          });
        }}
        isCustomersActive={activeSection === 'riparazioni' && repairsSubTab === 'clienti'}
      />

      <main className="w-full flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
          {activeSection === 'dashboard' && (
            <DashboardView
              shopName={settings.shopName}
              operatorName={operator.displayName}
              counts={sidebarCounts}
              repairs={repairs}
              statuses={settings.statuses}
              onNavigate={(section) => {
                if (section === 'ordini_laboratorio') {
                  setOrdersLaunchIntent((prev) => ({ itemType: 'ricambio', nonce: prev.nonce + 1 }));
                  setActiveSection('ordini');
                  return;
                }
                if (section === 'ordini_banco') {
                  setOrdersLaunchIntent((prev) => ({ itemType: 'accessorio', nonce: prev.nonce + 1 }));
                  setActiveSection('ordini');
                  return;
                }
                if (section === 'ordini') {
                  setOrdersLaunchIntent((prev) => ({ itemType: null, nonce: prev.nonce + 1 }));
                }
                setActiveSection(section);
                if (section === 'riparazioni') {
                  setSelectedRepairId(null);
                  setRepairsSubTab('lista');
                  setRepairsSearchPrefill((prev) => ({ query: '', nonce: prev.nonce + 1 }));
                }
              }}
              onOpenRepair={(repairId) => {
                setSelectedRepairId(repairId);
                setRepairsSubTab('dettaglio');
                setActiveSection('riparazioni');
              }}
              onSearchRepairsInList={(query) => {
                setRepairsSearchPrefill((prev) => ({ query, nonce: prev.nonce + 1 }));
                setSelectedRepairId(null);
                setRepairsSubTab('lista');
                setActiveSection('riparazioni');
              }}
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
              onMultiAcceptance={handleMultiAcceptance}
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
              urgentOnlyFilter={urgentOnlyFilter}
              onClearUrgentOnlyFilter={() => setUrgentOnlyFilter(false)}
              operatorName={operator.displayName}
              operators={operators}
              currentOperator={operator}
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
              onOpenOrders={() => {
                setOrdersLaunchIntent((prev) => ({ itemType: null, nonce: prev.nonce + 1 }));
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
              onOpenRepair={(repairId) => {
                setSelectedRepairId(repairId);
                setRepairsSubTab('dettaglio');
                setActiveSection('riparazioni');
              }}
              onOpenPreventivi={() => setActiveSection('preventivi')}
              initialNewOrderType={ordersLaunchIntent.itemType}
              initialActionNonce={ordersLaunchIntent.nonce}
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
              onOpenRepair={(repairId) => {
                setSelectedRepairId(repairId);
                setRepairsSubTab('dettaglio');
                setActiveSection('riparazioni');
              }}
            />
          )}
      </main>

      <AppSettingsModal
        open={themeModalOpen}
        settings={settings}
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
        onDeleteOperator={handleDeleteOperator}
        onClose={() => setThemeModalOpen(false)}
      />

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
    </div>
  );
}
