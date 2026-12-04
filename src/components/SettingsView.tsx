import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns3,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_RECEIPT_CONDITIONS,
  normalizeReceiptConditions,
} from '../../shared/logic';
import { normalizeAppTheme, resolveAdaptiveColumnColor } from '../../shared/theme';
import type {
  ColumnConfig,
  ReceiptConditionItem,
  ReceiptConditionScope,
  ShopSettings,
  StatusConfig,
} from '../../shared/types';
import { STATUS_ICON_OPTIONS, StatusIcon } from '../utils/icons';

type RepairSettingsSectionId = 'stati' | 'colonne' | 'condizioni';

interface SettingsViewProps {
  settings: ShopSettings;
  onSaveSettings: (next: ShopSettings) => Promise<void>;
}

const CONDITION_SCOPE_OPTIONS: { value: ReceiptConditionScope; label: string }[] = [
  { value: 'entrambe', label: 'Accettazione e Riparazione' },
  { value: 'accettazione', label: 'Solo Ricevuta Accettazione' },
  { value: 'consegna', label: 'Solo Ricevuta Riparazione / Consegna' },
];

export function SettingsView({ settings, onSaveSettings }: SettingsViewProps) {
  const [activeSection, setActiveSection] = useState<RepairSettingsSectionId | null>(null);
  const [draft, setDraft] = useState<ShopSettings>(() => ({
    ...structuredClone(settings),
    receiptConditions: normalizeReceiptConditions(settings.receiptConditions),
  }));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [conditionsDirty, setConditionsDirty] = useState(false);
  const conditionsDirtyRef = useRef(false);
  const inlineDirtyRef = useRef(false);
  const inlineSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef<ShopSettings>(draft);
  const onSaveSettingsRef = useRef(onSaveSettings);
  draftRef.current = draft;
  onSaveSettingsRef.current = onSaveSettings;

  useEffect(() => {
    setDraft((prev) => {
      const incoming = {
        ...structuredClone(settings),
        receiptConditions: normalizeReceiptConditions(settings.receiptConditions),
      };
      const merged: ShopSettings = { ...incoming };
      if (conditionsDirtyRef.current) {
        merged.receiptConditions = normalizeReceiptConditions(prev.receiptConditions);
      }
      if (inlineDirtyRef.current) {
        merged.statuses = prev.statuses;
        merged.columns = prev.columns;
      }
      return merged;
    });
  }, [settings]);

  // Flush any unsaved inline or condition edits when leaving the Settings view
  useEffect(() => {
    return () => {
      if (inlineSaveTimerRef.current) {
        clearTimeout(inlineSaveTimerRef.current);
        inlineSaveTimerRef.current = null;
      }
      if (conditionsDirtyRef.current || inlineDirtyRef.current) {
        conditionsDirtyRef.current = false;
        inlineDirtyRef.current = false;
        const latest = draftRef.current;
        const reindexed = normalizeReceiptConditions(latest.receiptConditions).map((c, idx) => ({
          ...c,
          order: idx,
        }));
        void onSaveSettingsRef.current({ ...latest, receiptConditions: reindexed }).catch(() => {});
      }
    };
  }, []);

  const activeTheme = normalizeAppTheme(draft.theme);
  const conditionsList = normalizeReceiptConditions(draft.receiptConditions);

  const sections: {
    id: RepairSettingsSectionId;
    label: string;
    description: string;
    icon: typeof Layers;
  }[] = [
    {
      id: 'stati',
      label: 'Stati Riparazione e Contatori',
      description:
        'Visibilità, nome, colore, icona e ordine degli stati e dei contatori rapidi nella schermata Riparazioni.',
      icon: Layers,
    },
    {
      id: 'colonne',
      label: 'Colonne Tabella Riparazioni',
      description:
        'Scegli quali colonne mostrare, il loro ordine e il colore nella tabella riepilogo riparazioni.',
      icon: Columns3,
    },
    {
      id: 'condizioni',
      label: 'Condizioni Ricevute',
      description:
        'Personalizza, aggiungi, rimuovi, modifica e ordina le clausole (privacy, GDPR, durata garanzia) nelle ricevute di accettazione e riparazione.',
      icon: FileText,
    },
  ];

  const flushInlineDraft = () => {
    if (inlineSaveTimerRef.current) {
      clearTimeout(inlineSaveTimerRef.current);
      inlineSaveTimerRef.current = null;
    }
    if (!inlineDirtyRef.current) return;
    inlineDirtyRef.current = false;
    void persist(draftRef.current);
  };

  const scheduleInlinePersist = (next: ShopSettings) => {
    draftRef.current = next;
    inlineDirtyRef.current = true;
    setDraft(next);
    setFeedback('');
    if (inlineSaveTimerRef.current) {
      clearTimeout(inlineSaveTimerRef.current);
    }
    inlineSaveTimerRef.current = setTimeout(() => {
      inlineSaveTimerRef.current = null;
      if (!inlineDirtyRef.current) return;
      inlineDirtyRef.current = false;
      void persist(draftRef.current);
    }, 350);
  };

  const handleSelectSection = (id: RepairSettingsSectionId | null) => {
    if (conditionsDirtyRef.current && activeSection === 'condizioni') {
      saveAllConditions();
    } else if (inlineDirtyRef.current) {
      flushInlineDraft();
    }
    setActiveSection((prev) => (prev === id ? null : id));
    setFeedback('');
    setErrorMsg('');
  };

  const persist = async (
    next: ShopSettings,
    message = 'Impostazioni riparazioni salvate e sincronizzate su tutte le postazioni.'
  ) => {
    if (inlineSaveTimerRef.current) {
      clearTimeout(inlineSaveTimerRef.current);
      inlineSaveTimerRef.current = null;
    }
    inlineDirtyRef.current = false;
    conditionsDirtyRef.current = false;
    setConditionsDirty(false);
    draftRef.current = next;
    setDraft(next);
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSaveSettings(next);
      setFeedback(message);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Errore durante il salvataggio delle impostazioni.'
      );
    } finally {
      setSaving(false);
    }
  };

  // --- Stati Riparazione ---
  const updateStatus = (id: string, patch: Partial<StatusConfig>, debounced = false) => {
    const nextStatuses = draft.statuses.map((s) => (s.id === id ? { ...s, ...patch } : s));
    const nextDraft = { ...draft, statuses: nextStatuses };
    if (debounced) {
      scheduleInlinePersist(nextDraft);
    } else {
      void persist(nextDraft);
    }
  };

  const moveStatus = (id: string, dir: -1 | 1) => {
    const sorted = [...draft.statuses].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((s) => s.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reindexed = sorted.map((s, i) => ({ ...s, order: i }));
    void persist({ ...draft, statuses: reindexed });
  };

  const addCustomStatus = () => {
    const id = `stato_${Date.now()}`;
    const next: StatusConfig = {
      id,
      label: 'Nuovo Stato',
      color: '#0284C7',
      icon: 'Smartphone',
      visible: true,
      order: draft.statuses.length,
    };
    void persist({ ...draft, statuses: [...draft.statuses, next] });
  };

  // --- Colonne Tabella ---
  const updateColumn = (
    key: ColumnConfig['key'],
    patch: Partial<ColumnConfig>,
    debounced = false
  ) => {
    const nextColumns = draft.columns.map((c) => (c.key === key ? { ...c, ...patch } : c));
    const nextDraft = { ...draft, columns: nextColumns };
    if (debounced) {
      scheduleInlinePersist(nextDraft);
    } else {
      void persist(nextDraft);
    }
  };

  const moveColumn = (key: ColumnConfig['key'], dir: -1 | 1) => {
    const sorted = [...draft.columns].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((c) => c.key === key);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reindexed = sorted.map((c, i) => ({ ...c, order: i }));
    void persist({ ...draft, columns: reindexed });
  };

  // --- Condizioni Ricevute (Accettazione e Riparazione) ---
  const updateConditionLocal = (id: string, patch: Partial<ReceiptConditionItem>) => {
    const nextConditions = conditionsList.map((c) => (c.id === id ? { ...c, ...patch } : c));
    conditionsDirtyRef.current = true;
    setDraft((prev) => ({ ...prev, receiptConditions: nextConditions }));
    setConditionsDirty(true);
    setFeedback('');
  };

  const updateConditionAndPersist = (
    id: string,
    patch: Partial<ReceiptConditionItem>,
    message = 'Condizioni ricevuta aggiornate e salvate.'
  ) => {
    const nextConditions = conditionsList.map((c) => (c.id === id ? { ...c, ...patch } : c));
    void persist({ ...draft, receiptConditions: nextConditions }, message);
  };

  const moveCondition = (id: string, dir: -1 | 1) => {
    const sorted = [...conditionsList].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((c) => c.id === id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;
    const temp = sorted[idx];
    sorted[idx] = sorted[swapIdx];
    sorted[swapIdx] = temp;
    const reindexed = sorted.map((c, i) => ({ ...c, order: i }));
    void persist(
      { ...draft, receiptConditions: reindexed },
      'Ordine delle condizioni ricevuta aggiornato.'
    );
  };

  const addCondition = () => {
    const nextItem: ReceiptConditionItem = {
      id: `cond_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: 'Nuova condizione',
      text: '',
      scope: 'entrambe',
      visible: true,
      order: conditionsList.length,
    };
    const nextConditions = [...conditionsList, nextItem];
    void persist(
      { ...draft, receiptConditions: nextConditions },
      'Nuova condizione aggiunta. Inserisci titolo e testo e premi Salva condizioni.'
    );
  };

  const removeCondition = (id: string) => {
    const remaining = conditionsList
      .filter((c) => c.id !== id)
      .map((c, idx) => ({ ...c, order: idx }));
    void persist(
      { ...draft, receiptConditions: remaining },
      'Condizione rimossa dalle ricevute.'
    );
  };

  const restoreDefaultConditions = () => {
    const defaults = DEFAULT_RECEIPT_CONDITIONS.map((item, idx) => ({
      ...item,
      order: idx,
    }));
    void persist(
      { ...draft, receiptConditions: defaults },
      'Condizioni predefinite (Privacy, GDPR, Backup, Garanzia, Ritiro) ripristinate.'
    );
  };

  const saveAllConditions = () => {
    const reindexed = conditionsList.map((c, idx) => ({ ...c, order: idx }));
    void persist(
      { ...draft, receiptConditions: reindexed },
      'Condizioni delle ricevute salvate e sincronizzate su tutte le postazioni.'
    );
  };

  const sortedStatuses = [...draft.statuses].sort((a, b) => a.order - b.order);
  const sortedColumns = [...draft.columns].sort((a, b) => a.order - b.order);
  const sortedConditions = [...conditionsList].sort((a, b) => a.order - b.order);

  return (
    <div
      data-testid="repair-settings-container"
      className="mx-auto w-full max-w-5xl overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-sm"
    >
      {/* Header: mirrors AppSettingsModal ("Impostazioni Generali") display rules */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
              <Settings className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Impostazioni Riparazioni
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeSection
                  ? 'Seleziona un’altra sezione o torna all’elenco.'
                  : 'Seleziona una sezione per visualizzarne e modificarne le impostazioni.'}
              </p>
            </div>
          </div>
        </div>

        {/* Independent section tabs bar (shown only after entering a section) */}
        {activeSection !== null && (
          <div
            role="tablist"
            aria-label="Sezioni impostazioni riparazioni"
            data-testid="repair-settings-tabs"
            className="mt-3.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            <button
              type="button"
              data-testid="repair-settings-back-btn"
              onClick={() => handleSelectSection(null)}
              aria-label="Torna all'elenco delle sezioni"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sezioni</span>
            </button>
            {sections.map((sec) => {
              const Icon = sec.icon;
              const isSelected = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  data-testid={`repair-settings-tab-${sec.id}`}
                  aria-selected={isSelected}
                  onClick={() => handleSelectSection(sec.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${isSelected ? 'text-white' : 'text-[var(--app-accent)]'}`}
                    aria-hidden="true"
                  />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Body: either section chooser grid OR only the single selected section */}
      <div className="p-5">
        {errorMsg && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-300"
          >
            {feedback}
          </div>
        )}

        {/* Initial state: section contents hidden until user clicks a section card */}
        {activeSection === null && (
          <div
            data-testid="repair-settings-chooser"
            className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
            role="group"
            aria-label="Scegli sezione impostazioni riparazioni"
          >
            {sections.map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-testid={`repair-settings-card-${sec.id}`}
                  onClick={() => handleSelectSection(sec.id)}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-left transition-all hover:border-[var(--app-accent)] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <ArrowRight
                        className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--app-accent)]"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
                      {sec.label}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {sec.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Section 1: Stati Riparazione e Contatori Rapidi */}
        {activeSection === 'stati' && (
          <section
            role="tabpanel"
            aria-label="Stati Riparazione e Contatori Rapidi"
            data-testid="repair-settings-panel-stati"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <Layers className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Stati Riparazione e Contatori Rapidi
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Personalizza visibilità, nome, colore, icona e ordine dei contatori rapidi nella schermata Riparazioni.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={addCustomStatus}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aggiungi Stato</span>
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {sortedStatuses.map((st, idx) => (
                <div
                  key={st.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-3"
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveStatus(st.id, -1)}
                      disabled={idx === 0}
                      aria-label={`Sposta su ${st.label}`}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStatus(st.id, 1)}
                      disabled={idx === sortedStatuses.length - 1}
                      aria-label={`Sposta giù ${st.label}`}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-md border"
                    style={{
                      borderColor: `${st.color}40`,
                      backgroundColor: `${st.color}18`,
                      color: st.color,
                    }}
                  >
                    <StatusIcon iconName={st.icon} className="h-4 w-4" />
                  </span>

                  <input
                    type="text"
                    aria-label={`Nome stato ${st.label}`}
                    value={st.label}
                    onChange={(e) => updateStatus(st.id, { label: e.target.value }, true)}
                    onBlur={flushInlineDraft}
                    className="min-w-[160px] flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100"
                  />

                  <select
                    aria-label={`Icona stato ${st.label}`}
                    value={st.icon}
                    onChange={(e) => updateStatus(st.id, { icon: e.target.value })}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    {STATUS_ICON_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <span>Colore</span>
                    <input
                      type="color"
                      aria-label={`Colore stato ${st.label}`}
                      value={st.color}
                      onChange={(e) => updateStatus(st.id, { color: e.target.value }, true)}
                      onBlur={flushInlineDraft}
                      className="h-8 w-10 cursor-pointer rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => updateStatus(st.id, { visible: !st.visible })}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold ${
                      st.visible
                        ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {st.visible ? (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Visibile</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nascosto</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 2: Colonne Tabella Riparazioni */}
        {activeSection === 'colonne' && (
          <section
            role="tabpanel"
            aria-label="Colonne Tabella Riparazioni"
            data-testid="repair-settings-panel-colonne"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                <Columns3 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Colonne Tabella Riparazioni
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Scegli visibilità, ordine e colore delle colonne nella tabella riepilogo riparazioni.
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {sortedColumns.map((col, idx) => (
                <div
                  key={col.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 p-3"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveColumn(col.key, -1)}
                        disabled={idx === 0}
                        aria-label={`Sposta prima colonna ${col.label}`}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3 w-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveColumn(col.key, 1)}
                        disabled={idx === sortedColumns.length - 1}
                        aria-label={`Sposta dopo colonna ${col.label}`}
                        className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                    <span
                      className="truncate text-sm font-medium"
                      style={{ color: resolveAdaptiveColumnColor(col.color, activeTheme.mode) }}
                    >
                      {col.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="color"
                      aria-label={`Colore colonna ${col.label}`}
                      value={col.color}
                      onChange={(e) => updateColumn(col.key, { color: e.target.value }, true)}
                      onBlur={flushInlineDraft}
                      className="h-7 w-8 cursor-pointer rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5"
                    />
                    <button
                      type="button"
                      onClick={() => updateColumn(col.key, { visible: !col.visible })}
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold ${
                        col.visible
                          ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {col.visible ? 'Visibile' : 'Nascosta'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 3: Condizioni Ricevute (Accettazione e Riparazione) */}
        {activeSection === 'condizioni' && (
          <section
            role="tabpanel"
            aria-label="Condizioni Ricevute di Accettazione e Riparazione"
            data-testid="repair-settings-panel-condizioni"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Condizioni Ricevute (Accettazione e Riparazione)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Personalizza clausole di privacy, GDPR, durata della garanzia, backup e ritiro stampate automaticamente sulle ricevute.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="restore-default-conditions-btn"
                  disabled={saving}
                  onClick={restoreDefaultConditions}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ripristina predefinite</span>
                </button>
                <button
                  type="button"
                  data-testid="add-condition-btn"
                  disabled={saving}
                  onClick={addCondition}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-3 text-xs font-semibold text-[var(--app-accent-soft-text)] hover:brightness-95 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Aggiungi condizione</span>
                </button>
                <button
                  type="button"
                  data-testid="save-conditions-btn"
                  disabled={saving}
                  onClick={saveAllConditions}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{conditionsDirty ? 'Salva modifiche*' : 'Salva condizioni'}</span>
                </button>
              </div>
            </div>

            {sortedConditions.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 px-6 py-10 text-center">
                <FileText className="h-8 w-8 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Nessuna condizione configurata
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Aggiungi una clausola personalizzata oppure ripristina le condizioni predefinite (Privacy, GDPR, Garanzia, Ritiro).
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={addCondition}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Aggiungi condizione</span>
                  </button>
                  <button
                    type="button"
                    onClick={restoreDefaultConditions}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ripristina predefinite</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {sortedConditions.map((cond, idx) => (
                  <div
                    key={cond.id}
                    data-testid="receipt-condition-item"
                    data-condition-id={cond.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      cond.visible
                        ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/45'
                        : 'border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/30 dark:bg-slate-900/40 opacity-75'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-1 min-w-[220px] items-center gap-2">
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-testid="move-condition-up"
                            onClick={() => moveCondition(cond.id, -1)}
                            disabled={idx === 0 || saving}
                            aria-label={`Sposta su condizione ${idx + 1}`}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            data-testid="move-condition-down"
                            onClick={() => moveCondition(cond.id, 1)}
                            disabled={idx === sortedConditions.length - 1 || saving}
                            aria-label={`Sposta giù condizione ${idx + 1}`}
                            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                          {idx + 1}
                        </span>

                        <input
                          type="text"
                          data-testid="condition-title-input"
                          data-preserve-case="true"
                          aria-label={`Titolo condizione ${idx + 1}`}
                          value={cond.title}
                          onChange={(e) =>
                            updateConditionLocal(cond.id, { title: e.target.value })
                          }
                          placeholder="Titolo clausola (es. Privacy e GDPR, Durata Garanzia...)"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          data-testid="condition-scope-select"
                          aria-label={`Ricevuta di destinazione per condizione ${idx + 1}`}
                          value={cond.scope}
                          onChange={(e) =>
                            updateConditionAndPersist(cond.id, {
                              scope: e.target.value as ReceiptConditionScope,
                            })
                          }
                          className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          {CONDITION_SCOPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          data-testid="toggle-condition-visible-btn"
                          onClick={() =>
                            updateConditionAndPersist(cond.id, { visible: !cond.visible })
                          }
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                            cond.visible
                              ? 'border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {cond.visible ? (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Visibile</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Nascosta</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          data-testid="delete-condition-btn"
                          onClick={() => removeCondition(cond.id)}
                          aria-label={`Rimuovi condizione ${cond.title || idx + 1}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-2.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/60"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Rimuovi</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5">
                      <textarea
                        rows={3}
                        data-testid="condition-text-input"
                        data-preserve-case="true"
                        aria-label={`Testo condizione ${idx + 1}`}
                        value={cond.text}
                        onChange={(e) =>
                          updateConditionLocal(cond.id, { text: e.target.value })
                        }
                        placeholder="Inserisci il testo della condizione che apparirà stampato sulla ricevuta..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
