import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BellRing,
  BookUser,
  CheckCircle2,
  Clock,
  Edit2,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  COMPLETED_REMINDER_RETENTION_MINUTES,
  formatCustomerDirectoryDisplayName,
  getItalianDateInputValue,
  getReminderAutoDeleteRemainingMinutes,
  isCompletedReminderExpired,
  sortAndFilterReminders,
} from '../../shared/logic';
import type { Customer, Reminder } from '../../shared/types';

type ReminderStatusFilter = 'all' | 'attivo' | 'completato';

interface RemindersViewProps {
  reminders: Reminder[];
  customers: Customer[];
  onSaveReminder: (reminder: Partial<Reminder>) => Promise<Reminder>;
  onDeleteReminder: (reminder: Reminder) => void;
  externalSearchQuery?: string;
  externalSearchNonce?: number;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

function formatItalianDateLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function RemindersView({
  reminders,
  customers,
  onSaveReminder,
  onDeleteReminder,
  externalSearchQuery,
  externalSearchNonce = 0,
  onGoBack,
  backTargetLabel = '',
}: RemindersViewProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [searchQuery, setSearchQuery] = useState(
    externalSearchNonce > 0 ? externalSearchQuery ?? '' : ''
  );
  const [statusFilter, setStatusFilter] = useState<ReminderStatusFilter>('all');

  useEffect(() => {
    if (externalSearchNonce > 0) {
      setSearchQuery(externalSearchQuery ?? '');
      setStatusFilter('all');
    }
  }, [externalSearchQuery, externalSearchNonce]);
  const [editing, setEditing] = useState<Partial<Reminder> | null>(null);
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const customerFieldRef = useRef<HTMLDivElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');

  // Keep countdown and 120-minute expiration live in UI
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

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

  useEffect(() => {
    if (!editing) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setEditing(null);
        setCustomerMenuOpen(false);
        setFormError('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [editing]);

  const todayIso = useMemo(() => getItalianDateInputValue(new Date(nowMs)), [nowMs]);

  const liveReminders = useMemo(
    () => reminders.filter((r) => !isCompletedReminderExpired(r, nowMs)),
    [reminders, nowMs]
  );

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    for (const r of liveReminders) {
      if (r.status === 'completato') completed += 1;
      else active += 1;
    }
    return { total: liveReminders.length, active, completed };
  }, [liveReminders]);

  const visibleReminders = useMemo(
    () =>
      sortAndFilterReminders(liveReminders, {
        query: searchQuery,
        statusFilter,
      }),
    [liveReminders, searchQuery, statusFilter]
  );

  const filteredDirectoryCustomers = useMemo(() => {
    const q = (editing?.customerName || '').trim().toLowerCase();
    const list = customers.filter((c) => {
      if (!q) return true;
      const fullFirstLast = `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase();
      const fullLastFirst = `${c.lastName || ''} ${c.firstName || ''}`.trim().toLowerCase();
      const phone = `${c.phone || ''} ${c.phone2 || ''}`.toLowerCase();
      return fullFirstLast.includes(q) || fullLastFirst.includes(q) || phone.includes(q);
    });
    return list.slice(0, 8);
  }, [customers, editing?.customerName]);

  const openCreateModal = () => {
    setFormError('');
    setCustomerMenuOpen(false);
    setEditing({
      date: getItalianDateInputValue(new Date()),
      customerName: '',
      phone: '',
      activity: '',
      status: 'attivo',
    });
  };

  const openEditModal = (reminder: Reminder) => {
    setFormError('');
    setCustomerMenuOpen(false);
    setEditing({ ...reminder });
  };

  const closeModal = () => {
    setEditing(null);
    setCustomerMenuOpen(false);
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (!(editing.date || '').trim()) {
      setFormError('Seleziona una data valida per il promemoria.');
      return;
    }
    if (!(editing.customerName || '').trim()) {
      setFormError('Inserisci il nome del cliente.');
      return;
    }
    if (!(editing.activity || '').trim()) {
      setFormError("Inserisci l'attività da svolgere.");
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await onSaveReminder({
        ...editing,
        date: (editing.date || '').trim(),
        customerName: (editing.customerName || '').trim(),
        phone: (editing.phone || '').trim(),
        activity: (editing.activity || '').trim(),
        status: editing.status === 'completato' ? 'completato' : 'attivo',
      });
      closeModal();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Errore durante il salvataggio del promemoria.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (reminder: Reminder) => {
    setTogglingId(reminder.id);
    setActionError('');
    const nextStatus = reminder.status === 'completato' ? 'attivo' : 'completato';
    try {
      await onSaveReminder({
        ...reminder,
        status: nextStatus,
        completedAt: nextStatus === 'completato' ? new Date().toISOString() : undefined,
      });
      setNowMs(Date.now());
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Errore aggiornamento stato promemoria.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="reminders-view">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna indietro'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Indietro</span>
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BellRing className="h-5 w-5 text-cyan-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Promemoria
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Elenco attività per data, cliente e telefono. I promemoria completati vengono eliminati automaticamente dopo {COMPLETED_REMINDER_RETENTION_MINUTES} minuti.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="new-reminder-btn"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-4 py-2.5 text-sm font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuovo promemoria</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            role="searchbox"
            aria-label="Cerca promemoria per cliente, telefono, attività o data"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cerca per cliente, telefono, attività o data..."
            className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-8 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Cancella ricerca promemoria"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filtra promemoria per stato"
        >
          {(
            [
              { id: 'all', label: 'Tutti', count: counts.total },
              { id: 'attivo', label: 'Da svolgere', count: counts.active },
              { id: 'completato', label: 'Completati', count: counts.completed },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-cyan-600 bg-cyan-600 text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-cyan-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {actionError}
        </div>
      )}

      {/* List Container */}
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        {visibleReminders.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <BellRing
              className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600"
              aria-hidden="true"
            />
            <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {liveReminders.length === 0
                ? 'Nessun promemoria presente'
                : 'Nessun promemoria corrisponde ai filtri selezionati'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {liveReminders.length === 0
                ? 'Clicca su "Nuovo promemoria" per aggiungere un’attività da ricordare.'
                : 'Prova a modificare la ricerca o il filtro di stato.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    <th scope="col" className="px-4 py-3 w-40">
                      Data
                    </th>
                    <th scope="col" className="px-4 py-3 w-52">
                      Cliente
                    </th>
                    <th scope="col" className="px-4 py-3 w-44">
                      Telefono
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Attività da svolgere
                    </th>
                    <th scope="col" className="px-4 py-3 w-64 text-right">
                      Azioni
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleReminders.map((reminder) => {
                    const isCompleted = reminder.status === 'completato';
                    const isToday = !isCompleted && reminder.date === todayIso;
                    const isOverdue = !isCompleted && reminder.date < todayIso;
                    const remainingMin = isCompleted
                      ? getReminderAutoDeleteRemainingMinutes(reminder, nowMs)
                      : null;
                    const isBusy = togglingId === reminder.id;

                    return (
                      <tr
                        key={reminder.id}
                        data-testid={`reminder-row-${reminder.id}`}
                        data-reminder-status={reminder.status}
                        className={`transition-colors ${
                          isCompleted
                            ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatItalianDateLabel(reminder.date)}
                          </div>
                          {isToday && (
                            <span className="mt-1 inline-block rounded border border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/60 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-800 dark:text-cyan-300">
                              Oggi
                            </span>
                          )}
                          {isOverdue && (
                            <span className="mt-1 inline-block rounded border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
                              Scaduto
                            </span>
                          )}
                          {isCompleted && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-100/80 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>Completato</span>
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <div
                            className={`font-semibold ${
                              isCompleted
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {reminder.customerName}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          {reminder.phone ? (
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                              <Phone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>{reminder.phone}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p
                            className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${
                              isCompleted
                                ? 'line-through text-slate-500 dark:text-slate-400'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {reminder.activity}
                          </p>
                          {isCompleted && remainingMin !== null && (
                            <p
                              data-testid={`reminder-countdown-${reminder.id}`}
                              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                            >
                              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>
                                Eliminazione automatica tra {remainingMin}{' '}
                                {remainingMin === 1 ? 'minuto' : 'minuti'}
                              </span>
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleComplete(reminder)}
                              aria-label={
                                isCompleted
                                  ? `Ripristina promemoria di ${reminder.customerName}`
                                  : `Completa promemoria di ${reminder.customerName}`
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                                isCompleted
                                  ? 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                                  : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                              }`}
                            >
                              {isCompleted ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Ripristina</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Completa</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(reminder)}
                              aria-label={`Modifica promemoria di ${reminder.customerName}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                            >
                              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Modifica</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onDeleteReminder(reminder)}
                              aria-label={`Elimina promemoria di ${reminder.customerName}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Elimina</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {visibleReminders.map((reminder) => {
                const isCompleted = reminder.status === 'completato';
                const isToday = !isCompleted && reminder.date === todayIso;
                const isOverdue = !isCompleted && reminder.date < todayIso;
                const remainingMin = isCompleted
                  ? getReminderAutoDeleteRemainingMinutes(reminder, nowMs)
                  : null;
                const isBusy = togglingId === reminder.id;

                return (
                  <div
                    key={reminder.id}
                    className={`p-4 space-y-2.5 ${
                      isCompleted ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div
                          className={`text-sm font-bold ${
                            isCompleted
                              ? 'line-through text-slate-500 dark:text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {reminder.customerName}
                        </div>
                        {reminder.phone && (
                          <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs text-slate-600 dark:text-slate-400">
                            <Phone className="h-3 w-3" aria-hidden="true" />
                            <span>{reminder.phone}</span>
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                          {formatItalianDateLabel(reminder.date)}
                        </div>
                        {isToday && (
                          <span className="mt-0.5 inline-block rounded border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800">
                            Oggi
                          </span>
                        )}
                        {isOverdue && (
                          <span className="mt-0.5 inline-block rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                            Scaduto
                          </span>
                        )}
                        {isCompleted && (
                          <span className="mt-0.5 inline-block rounded border border-emerald-200 bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Completato
                          </span>
                        )}
                      </div>
                    </div>

                    <p
                      className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${
                        isCompleted
                          ? 'line-through text-slate-500 dark:text-slate-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {reminder.activity}
                    </p>

                    {isCompleted && remainingMin !== null && (
                      <p className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Eliminazione automatica tra {remainingMin}{' '}
                          {remainingMin === 1 ? 'minuto' : 'minuti'}
                        </span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleComplete(reminder)}
                        aria-label={
                          isCompleted
                            ? `Ripristina promemoria di ${reminder.customerName}`
                            : `Completa promemoria di ${reminder.customerName}`
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                          isCompleted
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        {isCompleted ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ripristina</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Completa</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(reminder)}
                        aria-label={`Modifica promemoria di ${reminder.customerName}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Modifica</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteReminder(reminder)}
                        aria-label={`Elimina promemoria di ${reminder.customerName}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reminder-modal-title"
          data-testid="reminder-modal"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <h2
                  id="reminder-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {editing.id ? 'Modifica promemoria' : 'Nuovo promemoria'}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Chiudi finestra promemoria"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="reminder-date"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Data *
                  </label>
                  <input
                    id="reminder-date"
                    type="date"
                    required
                    value={editing.date || ''}
                    onChange={(e) =>
                      setEditing((prev) => (prev ? { ...prev, date: e.target.value } : prev))
                    }
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reminder-phone"
                    className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Telefono
                  </label>
                  <input
                    id="reminder-phone"
                    type="tel"
                    value={editing.phone || ''}
                    onChange={(e) =>
                      setEditing((prev) => (prev ? { ...prev, phone: e.target.value } : prev))
                    }
                    placeholder="Es. 333 1234567"
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                  />
                </div>
              </div>

              <div ref={customerFieldRef} className="relative">
                <label
                  htmlFor="reminder-customer"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cliente *
                </label>
                <div className="relative">
                  <input
                    id="reminder-customer"
                    type="text"
                    required
                    autoComplete="off"
                    value={editing.customerName || ''}
                    onFocus={() => setCustomerMenuOpen(true)}
                    onChange={(e) => {
                      setEditing((prev) =>
                        prev
                          ? { ...prev, customerName: e.target.value, customerId: undefined }
                          : prev
                      );
                      setCustomerMenuOpen(true);
                    }}
                    placeholder="Nome e cognome cliente (o seleziona dalla rubrica)"
                    className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 pr-9 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                  />
                  {customers.length > 0 && (
                    <button
                      type="button"
                      aria-label="Mostra rubrica clienti"
                      onClick={() => setCustomerMenuOpen((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
                    >
                      <BookUser className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {customerMenuOpen && filteredDirectoryCustomers.length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredDirectoryCustomers.map((cust) => {
                      const display = formatCustomerDirectoryDisplayName(cust);
                      return (
                        <button
                          key={cust.id}
                          type="button"
                          onClick={() => {
                            setEditing((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    customerId: cust.id,
                                    customerName: display,
                                    phone: cust.phone || prev.phone || '',
                                  }
                                : prev
                            );
                            setCustomerMenuOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {display}
                          </span>
                          {cust.phone && (
                            <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                              {cust.phone}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="reminder-activity"
                  className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Attività da svolgere *
                </label>
                <textarea
                  id="reminder-activity"
                  required
                  rows={3}
                  value={editing.activity || ''}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, activity: e.target.value } : prev))
                  }
                  placeholder="Descrivi l'attività da ricordare (es. richiamare cliente, verificare ricambio, inviare preventivo...)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                >
                  {saving ? 'Salvataggio...' : editing.id ? 'Salva modifiche' : 'Salva promemoria'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
