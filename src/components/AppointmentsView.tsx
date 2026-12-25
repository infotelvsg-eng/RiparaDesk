import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookUser,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit2,
  ExternalLink,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildAppointmentReminderWhatsAppMessage,
  buildWhatsAppUrl,
  COMPLETED_APPOINTMENT_RETENTION_HOURS,
  composeCounterOrderCustomerName,
  findCustomerForAppointment,
  formatCustomerDirectoryDisplayName,
  getAppointmentsPendingGoogleSync,
  getItalianDateInputValue,
  splitCustomerFullName,
} from '../../shared/logic';
import type { Appointment, AppointmentStatus, Customer, RepairTicket } from '../../shared/types';
import {
  deleteGoogleCalendarEvent,
  getCachedGoogleCalendarEvents,
  getGoogleCalendarState,
  getGoogleCalendarToken,
  listGoogleCalendarEvents,
  setGoogleCalendarAutoSyncEnabled,
  setSessionAutoSyncAuthorized,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
  subscribeGoogleCalendarState,
  upsertGoogleCalendarEvent,
  type GoogleCalendarEventSummary,
  type GoogleCalendarSessionState,
} from '../utils/googleCalendar';
import { copyTextToClipboard } from '../utils/clipboard';
import { ConfirmDialog } from './ConfirmDialog';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

interface AppointmentsViewProps {
  appointments: Appointment[];
  customers: Customer[];
  repairs: RepairTicket[];
  shopName: string;
  onSaveAppointment: (appointment: Partial<Appointment>) => Promise<Appointment>;
  onDeleteAppointment: (appointment: Appointment) => void;
  onAcceptRepairFromAppointment: (appointment: Appointment) => Promise<void>;
  onOpenRepair: (repairId: string) => void;
  externalSelectedDate?: string;
  externalFocusNonce?: number;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

const TIME_SLOTS = [
  '09:00 - 09:30',
  '09:30 - 10:00',
  '10:00 - 10:30',
  '10:30 - 11:00',
  '11:00 - 11:30',
  '11:30 - 12:00',
  '12:00 - 12:30',
  '12:30 - 13:00',
  '16:00 - 16:30',
  '16:30 - 17:00',
  '17:00 - 17:30',
  '17:30 - 18:00',
  '18:00 - 18:30',
  '18:30 - 19:00',
];

const APT_STATUS_META: Record<AppointmentStatus, { label: string; badgeClass: string }> = {
  confermato: {
    label: 'Confermato',
    badgeClass:
      'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  },
  in_attesa: {
    label: 'In attesa',
    badgeClass:
      'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
  },
  completato: {
    label: 'Completato',
    badgeClass:
      'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300',
  },
  annullato: {
    label: 'Annullato',
    badgeClass:
      'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
  },
};

const WEEKDAYS_IT = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function AppointmentsView({
  appointments,
  customers,
  repairs,
  shopName,
  onSaveAppointment,
  onDeleteAppointment,
  onAcceptRepairFromAppointment,
  onOpenRepair,
  externalSelectedDate,
  externalFocusNonce = 0,
  onGoBack,
  backTargetLabel = '',
}: AppointmentsViewProps) {
  const todayIso = getItalianDateInputValue(new Date());
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    externalFocusNonce > 0 && externalSelectedDate ? externalSelectedDate : ''
  );
  const [calendarMonth, setCalendarMonth] = useState(() => {
    if (externalFocusNonce > 0 && externalSelectedDate) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(externalSelectedDate.trim());
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, 1);
    }
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  useEffect(() => {
    if (externalFocusNonce > 0 && externalSelectedDate) {
      setSelectedDate(externalSelectedDate);
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(externalSelectedDate.trim());
      if (m) {
        setCalendarMonth(new Date(Number(m[1]), Number(m[2]) - 1, 1));
      }
    }
  }, [externalSelectedDate, externalFocusNonce]);
  const [editing, setEditing] = useState<Partial<Appointment> | null>(null);
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [activeCustomerOptionIndex, setActiveCustomerOptionIndex] = useState(-1);
  const customerFieldRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [formError, setFormError] = useState('');
  const [waReminderPopup, setWaReminderPopup] = useState<{
    appointment: Appointment;
    phone: string;
    message: string;
  } | null>(null);
  const [copiedWaText, setCopiedWaText] = useState(false);

  const calendarMonthKey = `${calendarMonth.getFullYear()}-${String(
    calendarMonth.getMonth() + 1
  ).padStart(2, '0')}`;

  // Google Calendar state (shared in-memory session across tab navigation)
  const [googleState, setGoogleState] = useState<GoogleCalendarSessionState>(() =>
    getGoogleCalendarState()
  );
  const googleConnected = googleState.connected;
  const googleEmail = googleState.email;
  const persistedGoogleEmail = googleState.persistedEmail;
  const autoSyncEnabled = googleState.autoSyncEnabled;
  const sessionAutoSyncAuthorized = googleState.sessionAutoSyncAuthorized;

  const [googleEvents, setGoogleEvents] = useState<GoogleCalendarEventSummary[]>(() =>
    getCachedGoogleCalendarEvents(calendarMonthKey)
  );
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleSyncMessage, setGoogleSyncMessage] = useState('');
  const [googleError, setGoogleError] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'primary' | 'danger';
    action: () => Promise<void>;
    onCancelExtra?: () => void;
  } | null>(null);

  const syncingIdsRef = useRef<Set<string>>(new Set());
  const failedSyncIdsRef = useRef<Set<string>>(new Set());
  const promptedAutoSyncRef = useRef<boolean>(false);
  const lastAutoRefreshMsRef = useRef<number>(0);
  const eventsFetchInFlightKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeGoogleCalendarState((nextState) => {
      setGoogleState(nextState);
    });
  }, []);

  useEffect(() => {
    if (!waReminderPopup) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setWaReminderPopup(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [waReminderPopup]);

  useEffect(() => {
    if (!customerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        customerFieldRef.current &&
        !customerFieldRef.current.contains(event.target as Node)
      ) {
        setCustomerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [customerMenuOpen]);

  const repairsById = useMemo(() => {
    const map = new Map<string, RepairTicket>();
    for (const r of repairs) {
      map.set(r.id, r);
    }
    return map;
  }, [repairs]);

  const editingMatchedCustomer = useMemo(() => {
    if (!editing) return undefined;
    const composedName = composeCounterOrderCustomerName(
      editing.customerFirstName,
      editing.customerLastName,
      editing.customerName
    );
    return findCustomerForAppointment(customers, {
      customerId: editing.customerId,
      customerName: composedName,
      customerFirstName: editing.customerFirstName,
      customerLastName: editing.customerLastName,
      phone: editing.phone,
    });
  }, [customers, editing]);

  const filteredDirectoryCustomers = useMemo(() => {
    const lastQ = (editing?.customerLastName || '').trim().toLowerCase();
    const firstQ = (editing?.customerFirstName || '').trim().toLowerCase();
    const fallbackQ =
      !lastQ && !firstQ ? (editing?.customerName || '').trim().toLowerCase() : '';
    const list = customers.filter((c) => {
      const cLast = (c.lastName || '').toLowerCase();
      const cFirst = (c.firstName || '').toLowerCase();
      const fullFirstLast = `${cFirst} ${cLast}`.trim();
      const fullLastFirst = `${cLast} ${cFirst}`.trim();
      const phone = `${c.phone || ''} ${c.phone2 || ''}`.toLowerCase();
      const email = (c.email || '').toLowerCase();

      if (lastQ && firstQ) {
        const directMatch = cLast.includes(lastQ) && cFirst.includes(firstQ);
        if (directMatch) return true;
        const combined = `${fullFirstLast} ${fullLastFirst} ${phone} ${email}`;
        return combined.includes(lastQ) && combined.includes(firstQ);
      }

      const q = lastQ || firstQ || fallbackQ;
      if (!q) return true;
      return (
        fullFirstLast.includes(q) ||
        fullLastFirst.includes(q) ||
        phone.includes(q) ||
        email.includes(q)
      );
    });
    return list.slice(0, 8);
  }, [customers, editing?.customerLastName, editing?.customerFirstName, editing?.customerName]);

  const pendingSyncAppointments = useMemo(
    () => getAppointmentsPendingGoogleSync(appointments),
    [appointments]
  );

  const loadGoogleEvents = useCallback(async () => {
    if (!getGoogleCalendarToken()) return;
    if (eventsFetchInFlightKeyRef.current === calendarMonthKey) return;
    eventsFetchInFlightKeyRef.current = calendarMonthKey;
    setGoogleBusy(true);
    setGoogleError('');
    try {
      const start = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      const end = new Date(
        calendarMonth.getFullYear(),
        calendarMonth.getMonth() + 1,
        0,
        23,
        59,
        59
      );
      const items = await listGoogleCalendarEvents(
        start.toISOString(),
        end.toISOString(),
        calendarMonthKey
      );
      setGoogleEvents(items);
      lastAutoRefreshMsRef.current = Date.now();
    } catch (err) {
      setGoogleError(err instanceof Error ? err.message : 'Errore caricamento Google Calendar');
    } finally {
      if (eventsFetchInFlightKeyRef.current === calendarMonthKey) {
        eventsFetchInFlightKeyRef.current = null;
      }
      setGoogleBusy(false);
    }
  }, [calendarMonth, calendarMonthKey]);

  const syncAppointmentsBatch = useCallback(
    async (targets: Appointment[]) => {
      if (!getGoogleCalendarToken() || targets.length === 0) return;
      const queue = targets.filter((apt) => !syncingIdsRef.current.has(apt.id));
      if (queue.length === 0) return;

      for (const apt of queue) {
        syncingIdsRef.current.add(apt.id);
      }

      setGoogleBusy(true);
      setGoogleError('');
      let syncedCount = 0;

      try {
        for (const apt of queue) {
          if (!getGoogleCalendarToken()) break;
          setGoogleSyncMessage(
            queue.length > 1
              ? `Sincronizzazione automatica ${syncedCount + 1}/${queue.length}...`
              : 'Sincronizzazione su Google Calendar...'
          );
          try {
            const created = await upsertGoogleCalendarEvent(apt, shopName);
            await onSaveAppointment({
              ...apt,
              googleEventId: created.id,
              googleSyncedAt: new Date().toISOString(),
            });
            failedSyncIdsRef.current.delete(apt.id);
            syncedCount += 1;
          } catch (err) {
            failedSyncIdsRef.current.add(apt.id);
            setGoogleError(
              err instanceof Error ? err.message : 'Errore sincronizzazione Google Calendar'
            );
            if (!getGoogleCalendarToken()) break;
          }
        }
        if (getGoogleCalendarToken()) {
          await loadGoogleEvents();
        }
      } finally {
        for (const apt of queue) {
          syncingIdsRef.current.delete(apt.id);
        }
        setGoogleSyncMessage('');
        setGoogleBusy(false);
      }
    },
    [loadGoogleEvents, onSaveAppointment, shopName]
  );

  const requestEnableAutoSync = useCallback(
    (targets: Appointment[]) => {
      const count = targets.length;
      setPendingConfirm({
        title: 'Sincronizzazione automatica Google Calendar',
        description:
          count > 0
            ? `Vuoi sincronizzare subito ${count} appuntament${
                count === 1 ? 'o' : 'i'
              } in sospeso e mantenere aggiornati in automatico tutti i nuovi appuntamenti e le modifiche sul tuo Google Calendar principale per questa sessione?`
            : 'Vuoi mantenere sincronizzati in automatico tutti i nuovi appuntamenti e le modifiche sul tuo Google Calendar principale per questa sessione?',
        confirmLabel: count > 0 ? 'Sincronizza e attiva auto-sync' : 'Attiva auto-sync',
        variant: 'primary',
        action: async () => {
          failedSyncIdsRef.current.clear();
          setSessionAutoSyncAuthorized(true);
          if (targets.length > 0) {
            await syncAppointmentsBatch(targets);
          } else {
            await loadGoogleEvents();
          }
        },
        onCancelExtra: () => {
          setGoogleCalendarAutoSyncEnabled(false);
        },
      });
    },
    [loadGoogleEvents, syncAppointmentsBatch]
  );

  // Immediately restore cached month events and auto-load from Google Calendar on connect or month switch
  useEffect(() => {
    setGoogleEvents(getCachedGoogleCalendarEvents(calendarMonthKey));
    if (googleConnected) {
      void loadGoogleEvents();
    }
  }, [calendarMonthKey, googleConnected, loadGoogleEvents]);

  // Keep Google Calendar events automatically refreshed on window focus and every 2 minutes
  useEffect(() => {
    if (!googleConnected) return;

    const refreshIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastAutoRefreshMsRef.current < 30_000) return;
      void loadGoogleEvents();
    };

    window.addEventListener('focus', refreshIfStale);
    document.addEventListener('visibilitychange', refreshIfStale);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadGoogleEvents();
      }
    }, 120_000);

    return () => {
      window.removeEventListener('focus', refreshIfStale);
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.clearInterval(intervalId);
    };
  }, [googleConnected, loadGoogleEvents]);

  // Upon connecting in a new session, prompt once to authorize automatic synchronization
  useEffect(() => {
    if (!googleConnected) {
      promptedAutoSyncRef.current = false;
      failedSyncIdsRef.current.clear();
      return;
    }
    if (
      autoSyncEnabled &&
      !sessionAutoSyncAuthorized &&
      !promptedAutoSyncRef.current &&
      !pendingConfirm
    ) {
      promptedAutoSyncRef.current = true;
      requestEnableAutoSync(pendingSyncAppointments);
    }
  }, [
    autoSyncEnabled,
    googleConnected,
    pendingConfirm,
    pendingSyncAppointments,
    requestEnableAutoSync,
    sessionAutoSyncAuthorized,
  ]);

  // Once session auto-sync is authorized, automatically push any pending/modified appointments
  useEffect(() => {
    if (!googleConnected || !autoSyncEnabled || !sessionAutoSyncAuthorized) return;
    const toSync = pendingSyncAppointments.filter(
      (apt) => !syncingIdsRef.current.has(apt.id) && !failedSyncIdsRef.current.has(apt.id)
    );
    if (toSync.length === 0) return;
    void syncAppointmentsBatch(toSync);
  }, [
    autoSyncEnabled,
    googleConnected,
    pendingSyncAppointments,
    sessionAutoSyncAuthorized,
    syncAppointmentsBatch,
  ]);

  const handleGoogleSignIn = async () => {
    setGoogleError('');
    try {
      const res = await signInWithGoogleCalendar();
      if (res) {
        failedSyncIdsRef.current.clear();
        await loadGoogleEvents();
      }
    } catch (err) {
      setGoogleError(
        err instanceof Error ? err.message : 'Accesso a Google Calendar annullato o non riuscito'
      );
    }
  };

  const requestSyncAppointmentToGoogle = (apt: Appointment) => {
    setPendingConfirm({
      title: apt.googleEventId
        ? 'Aggiornare evento su Google Calendar?'
        : 'Creare evento su Google Calendar?',
      description: `Verrà ${
        apt.googleEventId ? 'aggiornato' : 'creato'
      } l’evento "${apt.customerName} - ${apt.deviceModel}" per il ${apt.date} (${apt.timeSlot}) sul tuo Google Calendar principale.`,
      confirmLabel: apt.googleEventId ? 'Aggiorna su Google Calendar' : 'Sincronizza su Google Calendar',
      variant: 'primary',
      action: async () => {
        failedSyncIdsRef.current.delete(apt.id);
        await syncAppointmentsBatch([apt]);
      },
    });
  };

  const requestRemoveFromGoogle = (apt: Appointment) => {
    if (!apt.googleEventId) return;
    setPendingConfirm({
      title: 'Rimuovere evento da Google Calendar?',
      description: `L’evento collegato a "${apt.customerName} (${apt.date})" sarà eliminato dal tuo Google Calendar.`,
      confirmLabel: 'Elimina da Google Calendar',
      variant: 'danger',
      action: async () => {
        setGoogleBusy(true);
        setGoogleError('');
        try {
          await deleteGoogleCalendarEvent(apt.googleEventId!);
          await onSaveAppointment({
            ...apt,
            googleEventId: '',
            googleSyncedAt: '',
          });
          await loadGoogleEvents();
        } catch (err) {
          setGoogleError(
            err instanceof Error ? err.message : 'Errore rimozione evento Google Calendar'
          );
        } finally {
          setGoogleBusy(false);
        }
      },
    });
  };

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getDay() + 6) % 7;
    const cells: { dateStr: string; dayNum: number; inMonth: boolean }[] = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateStr: '', dayNum: 0, inMonth: false });
    }
    for (let d = 1; d <= lastDay.getDate(); d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d, inMonth: true });
    }
    return cells;
  }, [calendarMonth]);

  const countByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const apt of appointments) {
      map[apt.date] = (map[apt.date] || 0) + 1;
    }
    return map;
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    const list = selectedDate
      ? appointments.filter((a) => a.date === selectedDate)
      : appointments;
    return [...list].sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`));
  }, [appointments, selectedDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const nextFirstName = (editing.customerFirstName || '').trim();
    const nextLastName = (editing.customerLastName || '').trim();
    const composedName = composeCounterOrderCustomerName(
      nextFirstName,
      nextLastName,
      editing.customerName
    );
    if (!composedName) {
      setFormError('Inserisci almeno il cognome o il nome del cliente.');
      return;
    }
    if (!editing.date) {
      setFormError('Seleziona la data dell’appuntamento.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const normalizedEditing: Partial<Appointment> = {
        ...editing,
        customerFirstName: nextFirstName,
        customerLastName: nextLastName,
        customerName: composedName,
      };
      const payload: Partial<Appointment> = editing.id
        ? normalizedEditing
        : { ...normalizedEditing, status: 'confermato' };
      const saved = await onSaveAppointment(payload);
      setEditing(null);
      setCopiedWaText(false);
      setWaReminderPopup({
        appointment: saved,
        phone: saved.phone || '',
        message: buildAppointmentReminderWhatsAppMessage(saved, shopName),
      });
      if (
        googleConnected &&
        autoSyncEnabled &&
        sessionAutoSyncAuthorized &&
        saved.status !== 'annullato'
      ) {
        failedSyncIdsRef.current.delete(saved.id);
        void syncAppointmentsBatch([saved]);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Impossibile salvare l’appuntamento'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCompleteAppointment = async (apt: Appointment) => {
    if (completingId) return;
    setActionError('');
    setCompletingId(apt.id);
    try {
      const saved = await onSaveAppointment({ ...apt, status: 'completato' });
      if (googleConnected && autoSyncEnabled && sessionAutoSyncAuthorized) {
        failedSyncIdsRef.current.delete(saved.id);
        void syncAppointmentsBatch([saved]);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Impossibile completare l’appuntamento'
      );
    } finally {
      setCompletingId(null);
    }
  };

  const handleAcceptRepair = async (apt: Appointment) => {
    if (acceptingId) return;
    setActionError('');
    setAcceptingId(apt.id);
    try {
      await onAcceptRepairFromAppointment(apt);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Impossibile avviare l’accettazione riparazione dall’appuntamento'
      );
    } finally {
      setAcceptingId(null);
    }
  };

  const handleSelectDirectoryCustomer = (customer: Customer) => {
    const nextFirstName = (customer.firstName || '').trim();
    const nextLastName = (customer.lastName || '').trim();
    const displayName =
      composeCounterOrderCustomerName(
        nextFirstName,
        nextLastName,
        formatCustomerDirectoryDisplayName(customer)
      ) || formatCustomerDirectoryDisplayName(customer);
    setEditing((prev) => ({
      ...prev,
      customerId: customer.id,
      customerLastName: nextLastName,
      customerFirstName: nextFirstName,
      customerName: displayName,
      phone: customer.phone || customer.phone2 || prev?.phone || '',
    }));
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
  };

  const handleCustomerNamePartChange = (
    part: 'customerLastName' | 'customerFirstName',
    value: string
  ) => {
    setEditing((p) => {
      const nextLastName = part === 'customerLastName' ? value : p?.customerLastName || '';
      const nextFirstName = part === 'customerFirstName' ? value : p?.customerFirstName || '';
      const nextFullName = composeCounterOrderCustomerName(nextFirstName, nextLastName);
      const matched = findCustomerForAppointment(customers, {
        customerName: nextFullName,
        customerFirstName: nextFirstName,
        customerLastName: nextLastName,
        phone: p?.phone,
      });
      return {
        ...p,
        customerLastName: nextLastName,
        customerFirstName: nextFirstName,
        customerName: nextFullName,
        customerId: matched?.id,
        phone:
          matched && !p?.phone?.trim()
            ? matched.phone || matched.phone2 || ''
            : p?.phone || '',
      };
    });
    setCustomerMenuOpen(true);
    setActiveCustomerOptionIndex(-1);
  };

  const handleCustomerFieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (filteredDirectoryCustomers.length === 0) return;
      e.preventDefault();
      if (!customerMenuOpen) {
        setCustomerMenuOpen(true);
        setActiveCustomerOptionIndex(0);
      } else {
        setActiveCustomerOptionIndex((prev) =>
          prev + 1 >= filteredDirectoryCustomers.length ? 0 : prev + 1
        );
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (!customerMenuOpen || filteredDirectoryCustomers.length === 0) return;
      e.preventDefault();
      setActiveCustomerOptionIndex((prev) =>
        prev <= 0 ? filteredDirectoryCustomers.length - 1 : prev - 1
      );
      return;
    }
    if (e.key === 'Enter' && customerMenuOpen && activeCustomerOptionIndex >= 0) {
      const selected = filteredDirectoryCustomers[activeCustomerOptionIndex];
      if (selected) {
        e.preventDefault();
        handleSelectDirectoryCustomer(selected);
      }
      return;
    }
    if (e.key === 'Escape' && customerMenuOpen) {
      e.preventDefault();
      setCustomerMenuOpen(false);
      setActiveCustomerOptionIndex(-1);
    }
  };

  const openEditAppointment = (apt: Appointment) => {
    setFormError('');
    setCustomerMenuOpen(false);
    setActiveCustomerOptionIndex(-1);
    const matched = findCustomerForAppointment(customers, apt);
    const hasExplicitSplit = Boolean(
      apt.customerFirstName?.trim() || apt.customerLastName?.trim()
    );
    const fallbackSplit = splitCustomerFullName(apt.customerName);
    const resolvedFirstName = hasExplicitSplit
      ? (apt.customerFirstName || '').trim()
      : matched
        ? (matched.firstName || '').trim()
        : fallbackSplit.firstName;
    const resolvedLastName = hasExplicitSplit
      ? (apt.customerLastName || '').trim()
      : matched
        ? (matched.lastName || '').trim()
        : fallbackSplit.lastName;
    setEditing({
      ...apt,
      customerId: apt.customerId || matched?.id,
      customerFirstName: resolvedFirstName,
      customerLastName: resolvedLastName,
      customerName:
        composeCounterOrderCustomerName(resolvedFirstName, resolvedLastName, apt.customerName) ||
        apt.customerName,
    });
  };

  return (
    <div className="space-y-5">
      {/* Top Bar: New Appointment + Google Calendar Integration */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center gap-3">
          {onGoBack && (
            <button
              type="button"
              data-testid="appointments-back-btn"
              onClick={onGoBack}
              title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna allo step precedente'}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-sm font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Indietro</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setCustomerMenuOpen(false);
              setActiveCustomerOptionIndex(-1);
              setEditing({
                customerLastName: '',
                customerFirstName: '',
                customerName: '',
                phone: '',
                deviceModel: '',
                reason: '',
                date: selectedDate || todayIso,
                timeSlot: '10:00 - 10:30',
                status: 'confermato',
              });
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-4 text-sm font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nuovo appuntamento</span>
          </button>

          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate('')}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Mostra tutte le date ({appointments.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!googleConnected ? (
            <>
              {persistedGoogleEmail && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Account salvato: <strong className="font-semibold text-slate-700 dark:text-slate-200">{persistedGoogleEmail}</strong>
                </span>
              )}
              <button
                type="button"
                disabled={googleState.isSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-icon">
                  <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                </div>
                <span>
                  {googleState.isSigningIn ? 'Connessione Google...' : 'Sign in with Google'}
                </span>
              </button>
            </>
          ) : (
            <>
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                Google Calendar collegato{googleEmail ? ` (${googleEmail})` : ''}
                {googleSyncMessage
                  ? ` · ${googleSyncMessage}`
                  : googleState.lastEventsSyncedAt
                    ? ` · Agg. ${new Date(googleState.lastEventsSyncedAt).toLocaleTimeString('it-IT', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : ''}
              </span>
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => {
                  if (autoSyncEnabled && sessionAutoSyncAuthorized) {
                    setGoogleCalendarAutoSyncEnabled(false);
                  } else {
                    requestEnableAutoSync(pendingSyncAppointments);
                  }
                }}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  autoSyncEnabled && sessionAutoSyncAuthorized
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {autoSyncEnabled && sessionAutoSyncAuthorized
                    ? 'Auto-sync attivo'
                    : pendingSyncAppointments.length > 0
                      ? `Attiva auto-sync (${pendingSyncAppointments.length})`
                      : 'Attiva auto-sync'}
                </span>
              </button>
              <button
                type="button"
                disabled={googleBusy}
                onClick={() => {
                  failedSyncIdsRef.current.clear();
                  void loadGoogleEvents();
                }}
                title="Aggiorna eventi da Google Calendar"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${googleBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Aggiorna</span>
              </button>
              <button
                type="button"
                onClick={() => void signOutGoogleCalendar()}
                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Disconnetti Google
              </button>
            </>
          )}
        </div>
      </div>

      {(googleError || actionError) && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {googleError || actionError}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editing.id ? 'Modifica Appuntamento' : 'Fissa Nuovo Appuntamento'}
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div ref={customerFieldRef} className="relative sm:col-span-2">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex min-h-[16px] items-center justify-between gap-2">
                    <label
                      htmlFor="apt-lastname"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Cognome *
                    </label>
                  </div>
                  <input
                    id="apt-lastname"
                    data-testid="apt-customer-lastname"
                    type="text"
                    required={!editing.customerFirstName?.trim()}
                    autoComplete="off"
                    value={editing.customerLastName || ''}
                    onFocus={() => {
                      setCustomerMenuOpen(true);
                      setActiveCustomerOptionIndex(-1);
                    }}
                    onKeyDown={handleCustomerFieldKeyDown}
                    onChange={(e) =>
                      handleCustomerNamePartChange('customerLastName', e.target.value)
                    }
                    placeholder="Cerca in rubrica o cognome..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <div className="flex min-h-[16px] items-center justify-between gap-2">
                    <label
                      htmlFor="apt-firstname"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Nome *
                    </label>
                    {customers.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <BookUser className="h-3 w-3" aria-hidden="true" />
                        <span>Rubrica ({customers.length})</span>
                      </span>
                    )}
                  </div>
                  <input
                    id="apt-firstname"
                    data-testid="apt-customer-firstname"
                    type="text"
                    required={!editing.customerLastName?.trim()}
                    autoComplete="off"
                    value={editing.customerFirstName || ''}
                    onFocus={() => {
                      setCustomerMenuOpen(true);
                      setActiveCustomerOptionIndex(-1);
                    }}
                    onKeyDown={handleCustomerFieldKeyDown}
                    onChange={(e) =>
                      handleCustomerNamePartChange('customerFirstName', e.target.value)
                    }
                    placeholder="Cerca in rubrica o nome..."
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {customerMenuOpen && filteredDirectoryCustomers.length > 0 && (
                <div
                  data-testid="apt-customer-rubrica-dropdown"
                  className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg"
                >
                  <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Clienti in rubrica
                  </p>
                  {filteredDirectoryCustomers.map((c, idx) => {
                    const label = formatCustomerDirectoryDisplayName(c) || 'Cliente senza nome';
                    const isSelected = editingMatchedCustomer?.id === c.id;
                    const isHighlighted = activeCustomerOptionIndex === idx;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onMouseEnter={() => setActiveCustomerOptionIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectDirectoryCustomer(c);
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                            : isHighlighted
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                              : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{label}</p>
                          {(c.phone || c.email) && (
                            <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {[c.phone, c.email].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {(editing.customerLastName?.trim() ||
                editing.customerFirstName?.trim() ||
                editing.customerName?.trim()) && (
                <p
                  data-testid="apt-rubrica-sync-status"
                  className={`mt-1 text-[11px] font-medium ${
                    editingMatchedCustomer
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {editingMatchedCustomer
                    ? 'Sincronizzato con la rubrica clienti'
                    : 'Nuovo cliente: verrà aggiunto automaticamente alla rubrica'}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="apt-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Telefono
              </label>
              <input
                id="apt-phone"
                type="tel"
                value={editing.phone || ''}
                onChange={(e) => setEditing((p) => ({ ...p, phone: e.target.value }))}
                placeholder="es. 338 9940123"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="apt-model" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Modello Dispositivo
              </label>
              <input
                id="apt-model"
                type="text"
                value={editing.deviceModel || ''}
                onChange={(e) => setEditing((p) => ({ ...p, deviceModel: e.target.value }))}
                placeholder="es. iPhone 15"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="apt-date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Data *
              </label>
              <input
                id="apt-date"
                type="date"
                required
                value={editing.date || todayIso}
                onChange={(e) => setEditing((p) => ({ ...p, date: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="apt-slot" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Fascia Oraria
              </label>
              <select
                id="apt-slot"
                value={editing.timeSlot || '10:00 - 10:30'}
                onChange={(e) => setEditing((p) => ({ ...p, timeSlot: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              >
                {editing.timeSlot && !TIME_SLOTS.includes(editing.timeSlot) && (
                  <option value={editing.timeSlot}>{editing.timeSlot}</option>
                )}
                {TIME_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </div>
            {Boolean(editing.id) && (
              <div>
                <label htmlFor="apt-status" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Stato
                </label>
                <select
                  id="apt-status"
                  value={editing.status || 'confermato'}
                  onChange={(e) =>
                    setEditing((p) => ({ ...p, status: e.target.value as AppointmentStatus }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="confermato">Confermato</option>
                  <option value="in_attesa">In attesa</option>
                  <option value="completato">Completato</option>
                  <option value="annullato">Annullato</option>
                </select>
              </div>
            )}
            <div className={editing.id ? 'sm:col-span-2 lg:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
              <label htmlFor="apt-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Motivo dell’appuntamento
              </label>
              <input
                id="apt-reason"
                type="text"
                value={editing.reason || ''}
                onChange={(e) => setEditing((p) => ({ ...p, reason: e.target.value }))}
                placeholder="es. Cambio batteria express / Ritiro dispositivo / Diagnosi"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setEditing(null);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)]"
            >
              {saving ? 'Salvataggio...' : 'Salva Appuntamento'}
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Simple Calendar View + Appointments List */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Simple Calendar Grid */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-base font-semibold capitalize text-slate-900 dark:text-slate-100">
              {calendarMonth.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Mese precedente"
                onClick={() =>
                  setCalendarMonth(
                    (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                  )
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Mese successivo"
                onClick={() =>
                  setCalendarMonth(
                    (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                  )
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
            {WEEKDAYS_IT.map((wd) => (
              <div key={wd} className="py-1">
                {wd}
              </div>
            ))}
          </div>

          <div className="mt-1 grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell.inMonth) {
                return <div key={`empty-${idx}`} className="h-11" />;
              }
              const count = countByDate[cell.dateStr] || 0;
              const isSelected = selectedDate === cell.dateStr;
              const isToday = todayIso === cell.dateStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() =>
                    setSelectedDate((prev) => (prev === cell.dateStr ? '' : cell.dateStr))
                  }
                  className={`flex h-11 flex-col items-center justify-center rounded-lg border text-xs transition-colors ${
                    isSelected
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent)] font-bold text-white'
                      : isToday
                        ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] font-semibold text-[var(--app-accent-soft-text)]'
                        : 'border-transparent hover:border-slate-200 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span className="font-mono tabular-nums">{cell.dayNum}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        isSelected ? 'text-white/90' : 'text-[var(--app-accent)] font-semibold'
                      }`}
                    >
                      {count} app.
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {googleConnected && googleEvents.length > 0 && (
            <div className="mt-5 border-t border-slate-100 dark:border-slate-800 pt-4">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Eventi letti da Google Calendar questo mese ({googleEvents.length})
              </p>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs text-slate-600 dark:text-slate-400">
                {googleEvents.map((ev) => (
                  <li key={ev.id} className="truncate rounded-md bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5">
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {(ev.start?.dateTime || ev.start?.date || '').slice(0, 10)}
                    </span>{' '}
                    · <span className="font-medium text-slate-800 dark:text-slate-200">{ev.summary}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Appointments List */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-7 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {selectedDate
                ? `Appuntamenti del ${selectedDate.split('-').reverse().join('/')}`
                : 'Tutti gli Appuntamenti'}
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {filteredAppointments.length} in lista
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredAppointments.length === 0 ? (
              <div className="px-5 py-12 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Nessun appuntamento fissato
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Usa il tasto &quot;Nuovo appuntamento&quot; per registrare un cliente.
                </p>
              </div>
            ) : (
              filteredAppointments.map((apt) => {
                const statusMeta = APT_STATUS_META[apt.status];
                const linkedRepair = apt.linkedRepairId
                  ? repairsById.get(apt.linkedRepairId)
                  : undefined;
                return (
                  <div
                    key={apt.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                          {apt.date} · {apt.timeSlot}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        {linkedRepair && (
                          <button
                            type="button"
                            onClick={() => onOpenRepair(linkedRepair.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90"
                          >
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            <span>Scheda {linkedRepair.ticketNumber}</span>
                          </button>
                        )}
                        {apt.status === 'completato' && (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            · Eliminazione automatica dopo {COMPLETED_APPOINTMENT_RETENTION_HOURS}h
                          </span>
                        )}
                        {apt.googleEventId && (
                          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            · Sincronizzato Google Calendar
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {apt.customerName}
                        {apt.phone ? ` · ${apt.phone}` : ''}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {apt.deviceModel ? `${apt.deviceModel} — ` : ''}
                        {apt.reason || 'Nessun motivo specificato'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {apt.status !== 'annullato' && (
                        <button
                          type="button"
                          disabled={acceptingId === apt.id}
                          data-testid={`accept-repair-from-apt-btn-${apt.id}`}
                          onClick={() => void handleAcceptRepair(apt)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90 disabled:opacity-60"
                        >
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {acceptingId === apt.id ? 'Apertura...' : 'Accetta riparazione'}
                          </span>
                        </button>
                      )}
                      {apt.status === 'confermato' && (
                        <button
                          type="button"
                          disabled={completingId === apt.id}
                          data-testid={`complete-appointment-btn-${apt.id}`}
                          onClick={() => void handleCompleteAppointment(apt)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{completingId === apt.id ? 'Chiusura...' : 'Completato'}</span>
                        </button>
                      )}
                      {googleConnected && (
                        <>
                          <button
                            type="button"
                            onClick={() => requestSyncAppointmentToGoogle(apt)}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90"
                          >
                            <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{apt.googleEventId ? 'Aggiorna GCal' : 'Invia a GCal'}</span>
                          </button>
                          {apt.googleEventId && (
                            <button
                              type="button"
                              onClick={() => requestRemoveFromGoogle(apt)}
                              className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              Scollega GCal
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditAppointment(apt)}
                        aria-label={`Modifica appuntamento ${apt.customerName}`}
                        className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAppointment(apt)}
                        aria-label={`Elimina appuntamento ${apt.customerName}`}
                        className="rounded-md border border-red-200 dark:border-red-800 p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        confirmLabel={pendingConfirm?.confirmLabel || 'Conferma'}
        variant={pendingConfirm?.variant || 'primary'}
        onCancel={() => {
          const onCancelExtra = pendingConfirm?.onCancelExtra;
          setPendingConfirm(null);
          if (onCancelExtra) onCancelExtra();
        }}
        onConfirm={() => {
          const act = pendingConfirm?.action;
          setPendingConfirm(null);
          if (act) void act();
        }}
      />

      {waReminderPopup && (() => {
        const waUrl =
          waReminderPopup.message.trim().length > 0
            ? buildWhatsAppUrl(waReminderPopup.phone, waReminderPopup.message.trim())
            : null;
        const formattedDate = waReminderPopup.appointment.date
          ? waReminderPopup.appointment.date.split('-').reverse().join('/')
          : '';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="apt-wa-popup-title"
            data-testid="appointment-whatsapp-popup"
          >
            <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                    <WhatsAppIcon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="apt-wa-popup-title"
                      className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
                    >
                      Invia promemoria WhatsApp
                    </h2>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      Appuntamento salvato · {waReminderPopup.appointment.customerName}
                      {formattedDate ? ` · ${formattedDate}` : ''}
                      {waReminderPopup.appointment.timeSlot
                        ? ` (${waReminderPopup.appointment.timeSlot})`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWaReminderPopup(null)}
                  aria-label="Chiudi finestra promemoria WhatsApp"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Body */}
              <div className="space-y-4 overflow-y-auto p-5">
                <div>
                  <label
                    htmlFor="apt-wa-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Numero WhatsApp cliente
                  </label>
                  <div className="relative mt-1">
                    <Phone
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="apt-wa-phone"
                      type="tel"
                      value={waReminderPopup.phone}
                      onChange={(e) =>
                        setWaReminderPopup((prev) =>
                          prev ? { ...prev, phone: e.target.value } : null
                        )
                      }
                      placeholder="es. 338 9940123"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-9 pr-3 font-mono text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  {!buildWhatsAppUrl(waReminderPopup.phone, 'ok') && (
                    <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                      Inserisci un numero di telefono valido per aprire direttamente WhatsApp.
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="apt-wa-message"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Messaggio promemoria (modificabile)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setWaReminderPopup((prev) =>
                          prev
                            ? {
                                ...prev,
                                message: buildAppointmentReminderWhatsAppMessage(
                                  prev.appointment,
                                  shopName
                                ),
                              }
                            : null
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ripristina predefinito</span>
                    </button>
                  </div>
                  <textarea
                    id="apt-wa-message"
                    rows={5}
                    value={waReminderPopup.message}
                    onChange={(e) =>
                      setWaReminderPopup((prev) =>
                        prev ? { ...prev, message: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm leading-relaxed text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 px-5 py-3.5">
                <button
                  type="button"
                  disabled={!waReminderPopup.message.trim()}
                  onClick={async () => {
                    const text = waReminderPopup.message.trim();
                    if (!text) return;
                    const ok = await copyTextToClipboard(text);
                    if (ok) {
                      setCopiedWaText(true);
                      setTimeout(() => setCopiedWaText(false), 2000);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                >
                  {copiedWaText ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copiato</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copia testo</span>
                    </>
                  )}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWaReminderPopup(null)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Chiudi
                  </button>

                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="send-appointment-whatsapp-btn"
                      onClick={() => setWaReminderPopup(null)}
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Inoltra su WhatsApp</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      data-testid="send-appointment-whatsapp-btn"
                      className="inline-flex items-center gap-2 rounded-lg bg-emerald-600/50 px-4 py-2 text-xs font-semibold text-white cursor-not-allowed"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Inoltra su WhatsApp</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
