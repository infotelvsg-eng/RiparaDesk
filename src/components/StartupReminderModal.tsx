import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Phone,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import {
  isCompletedReminderExpired,
  sortAndFilterReminders,
} from '../../shared/logic';
import type { Appointment, AppointmentStatus, Reminder } from '../../shared/types';

interface StartupReminderModalProps {
  open: boolean;
  todayIso: string;
  appointments: Appointment[];
  reminders: Reminder[];
  onClose: () => void;
  onOpenAppointments: () => void;
  onOpenReminders: () => void;
  onSaveAppointment: (appointment: Partial<Appointment>) => Promise<Appointment>;
  onSaveReminder: (reminder: Partial<Reminder>) => Promise<Reminder>;
}

const APT_STATUS_META: Record<
  Exclude<AppointmentStatus, 'completato' | 'annullato'>,
  { label: string; className: string }
> = {
  confermato: {
    label: 'Confermato',
    className:
      'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
  },
  in_attesa: {
    label: 'In attesa',
    className:
      'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
  },
};

function formatItalianDateShort(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate || '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatItalianLongDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('it-IT', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Rome',
  }).format(dt);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function getTodayPendingAppointments(
  appointments: Appointment[],
  todayIso: string
): Appointment[] {
  return appointments
    .filter(
      (apt) =>
        apt.date === todayIso &&
        apt.status !== 'completato' &&
        apt.status !== 'annullato'
    )
    .sort((a, b) => (a.timeSlot || '').localeCompare(b.timeSlot || ''));
}

export function getLiveStartupReminders(
  reminders: Reminder[],
  nowMs: number = Date.now()
): Reminder[] {
  const live = reminders.filter((r) => !isCompletedReminderExpired(r, nowMs));
  return sortAndFilterReminders(live, { statusFilter: 'all' });
}

export function hasStartupReminderItems(
  appointments: Appointment[],
  reminders: Reminder[],
  todayIso: string,
  nowMs: number = Date.now()
): boolean {
  return (
    getTodayPendingAppointments(appointments, todayIso).length > 0 ||
    getLiveStartupReminders(reminders, nowMs).length > 0
  );
}

export function StartupReminderModal({
  open,
  todayIso,
  appointments,
  reminders,
  onClose,
  onOpenAppointments,
  onOpenReminders,
  onSaveAppointment,
  onSaveReminder,
}: StartupReminderModalProps) {
  const [busyAppointmentId, setBusyAppointmentId] = useState<string | null>(null);
  const [busyReminderId, setBusyReminderId] = useState<string | null>(null);

  const todayPendingAppointments = useMemo(
    () => getTodayPendingAppointments(appointments, todayIso),
    [appointments, todayIso]
  );

  const allReminders = useMemo(
    () => getLiveStartupReminders(reminders),
    [reminders]
  );

  const hasItems = todayPendingAppointments.length > 0 || allReminders.length > 0;
  const shouldRender = open && hasItems;

  useEffect(() => {
    if (!shouldRender) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shouldRender, onClose]);

  const activeRemindersCount = useMemo(
    () => allReminders.filter((r) => r.status !== 'completato').length,
    [allReminders]
  );

  if (!shouldRender) return null;

  const handleCompleteAppointment = async (apt: Appointment) => {
    setBusyAppointmentId(apt.id);
    try {
      await onSaveAppointment({
        ...apt,
        status: 'completato',
        completedAt: new Date().toISOString(),
      });
      if (todayPendingAppointments.length <= 1 && allReminders.length === 0) {
        onClose();
      }
    } finally {
      setBusyAppointmentId(null);
    }
  };

  const handleToggleReminderStatus = async (rem: Reminder) => {
    setBusyReminderId(rem.id);
    const nextCompleted = rem.status !== 'completato';
    try {
      await onSaveReminder({
        ...rem,
        status: nextCompleted ? 'completato' : 'attivo',
        completedAt: nextCompleted ? new Date().toISOString() : undefined,
      });
    } finally {
      setBusyReminderId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="startup-reminder-title"
      data-testid="startup-reminder-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/60 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="startup-reminder-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Promemoria di apertura
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {formatItalianLongDate(todayIso)}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                  <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    Appuntamenti oggi: {todayPendingAppointments.length}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  <BellRing className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    Promemoria: {allReminders.length}
                    {activeRemindersCount !== allReminders.length
                      ? ` (${activeRemindersCount} attivi)`
                      : ''}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="startup-reminder-close-x"
            aria-label="Chiudi promemoria di apertura"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Section 1: Today's pending appointments */}
          <section aria-labelledby="startup-appointments-heading" className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <h3
                  id="startup-appointments-heading"
                  className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                >
                  Appuntamenti di oggi non completati ({todayPendingAppointments.length})
                </h3>
              </div>
              <button
                type="button"
                data-testid="startup-go-appointments-btn"
                onClick={onOpenAppointments}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] transition-colors"
              >
                <span>Apri Appuntamenti</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {todayPendingAppointments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 px-4 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun appuntamento da completare in programma per oggi.
              </div>
            ) : (
              <div className="space-y-2">
                {todayPendingAppointments.map((apt) => {
                  const statusMeta =
                    APT_STATUS_META[apt.status === 'in_attesa' ? 'in_attesa' : 'confermato'];
                  const isBusy = busyAppointmentId === apt.id;
                  return (
                    <div
                      key={apt.id}
                      data-testid={`startup-appointment-item-${apt.id}`}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/45 p-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 font-mono text-xs font-bold tabular-nums text-sky-800 dark:text-sky-300">
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{apt.timeSlot || 'Orario non indicato'}</span>
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {apt.customerName || '—'}
                          </span>
                          {apt.phone && (
                            <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{apt.phone}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {apt.deviceModel && (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                              <Smartphone className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                              <span>{apt.deviceModel}</span>
                            </span>
                          )}
                          {apt.reason && (
                            <span className="text-slate-600 dark:text-slate-300 break-words">
                              {apt.reason}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        data-testid={`startup-complete-apt-${apt.id}`}
                        disabled={isBusy}
                        onClick={() => void handleCompleteAppointment(apt)}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{isBusy ? 'Salvataggio...' : 'Completa'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section 2: All reminders */}
          <section aria-labelledby="startup-reminders-heading" className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h3
                  id="startup-reminders-heading"
                  className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200"
                >
                  Tutti i promemoria ({allReminders.length})
                </h3>
              </div>
              <button
                type="button"
                data-testid="startup-go-reminders-btn"
                onClick={onOpenReminders}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] transition-colors"
              >
                <span>Apri Promemoria</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {allReminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/30 px-4 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun promemoria presente al momento.
              </div>
            ) : (
              <div className="space-y-2">
                {allReminders.map((rem) => {
                  const isCompleted = rem.status === 'completato';
                  const isToday = rem.date === todayIso;
                  const isOverdue = !isCompleted && rem.date !== '' && rem.date < todayIso;
                  const isBusy = busyReminderId === rem.id;
                  return (
                    <div
                      key={rem.id}
                      data-testid={`startup-reminder-item-${rem.id}`}
                      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3 transition-colors ${
                        isCompleted
                          ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/40 dark:bg-slate-900/40 opacity-75'
                          : isOverdue
                            ? 'border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/20'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/45'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                              isCompleted
                                ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                : isOverdue
                                  ? 'border-red-200 dark:border-red-800 bg-red-100/80 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                                  : isToday
                                    ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <span>
                              {isToday
                                ? `Oggi · ${formatItalianDateShort(rem.date)}`
                                : formatItalianDateShort(rem.date)}
                            </span>
                            {isOverdue && <span className="font-sans text-[10px] uppercase">· Scaduto</span>}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              isCompleted
                                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {isCompleted ? 'Completato' : 'Attivo'}
                          </span>
                          {rem.customerName && (
                            <span
                              className={`text-sm font-semibold ${
                                isCompleted
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {rem.customerName}
                            </span>
                          )}
                          {rem.phone && (
                            <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                              <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{rem.phone}</span>
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs break-words ${
                            isCompleted
                              ? 'line-through text-slate-500 dark:text-slate-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {rem.activity || '—'}
                        </p>
                      </div>

                      <button
                        type="button"
                        data-testid={`startup-toggle-rem-${rem.id}`}
                        disabled={isBusy}
                        onClick={() => void handleToggleReminderStatus(rem)}
                        className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                          isCompleted
                            ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                            : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                        }`}
                      >
                        {isCompleted ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Riapri</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{isBusy ? 'Salvataggio...' : 'Completa'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-5 py-3">
          <button
            type="button"
            data-testid="startup-reminder-dismiss-btn"
            onClick={onClose}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
          >
            Ho capito, chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
