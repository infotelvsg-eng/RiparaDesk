import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  CopyCheck,
  Download,
  Edit2,
  Eye,
  EyeOff,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import {
  buildDuplicateSuffixRenames,
  createCustomCustomerFieldId,
  DEFAULT_CUSTOMER_FIELDS,
  exportCustomersToCsv,
  findCustomerDuplicateGroups,
  getItalianDateInputValue,
  getNextDuplicateSuffixName,
  isBuiltInCustomerFieldId,
  isValidEmailFormat,
  normalizeCustomerFields,
  parseCustomersCsv,
  resolveImportedCustomerFirstName,
  sanitizeCustomerCustomFields,
  type BuiltInCustomerFieldId,
  type CustomerDuplicateGroup,
} from '../../shared/logic';
import type {
  Customer,
  CustomerFieldConfig,
  CustomerFieldInputType,
  RepairTicket,
  ShopSettings,
} from '../../shared/types';
import { api } from '../utils/api';

interface CustomersViewProps {
  customers: Customer[];
  repairs: RepairTicket[];
  settings: ShopSettings;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  onSaveCustomer: (customer: Partial<Customer>) => Promise<Customer>;
  onDeleteCustomer: (customer: Customer) => void;
  onClearAllCustomers: (payload: {
    adminPassword: string;
    confirmStep1: boolean;
    confirmStep2: boolean;
  }) => Promise<number>;
  onStartRepairForCustomer: (customer: Customer) => void;
}

const FIELD_TYPE_LABELS: Record<CustomerFieldInputType, string> = {
  text: 'Testo',
  tel: 'Telefono',
  email: 'Email',
  number: 'Numero',
  date: 'Data',
  textarea: 'Area testo',
};

const FIELD_TYPE_OPTIONS: CustomerFieldInputType[] = [
  'text',
  'tel',
  'email',
  'number',
  'date',
  'textarea',
];

function getCustomerFieldValue(
  draft: Partial<Customer>,
  fieldId: string
): string {
  if (isBuiltInCustomerFieldId(fieldId)) {
    return (draft[fieldId as BuiltInCustomerFieldId] || '') as string;
  }
  return draft.customFields?.[fieldId] || '';
}

function setCustomerFieldValue(
  draft: Partial<Customer>,
  fieldId: string,
  value: string
): Partial<Customer> {
  if (isBuiltInCustomerFieldId(fieldId)) {
    return {
      ...draft,
      [fieldId]: value,
    };
  }
  return {
    ...draft,
    customFields: {
      ...(draft.customFields || {}),
      [fieldId]: value,
    },
  };
}

export function CustomersView({
  customers,
  repairs,
  settings,
  onSaveSettings,
  onSaveCustomer,
  onDeleteCustomer,
  onClearAllCustomers,
  onStartRepairForCustomer,
}: CustomersViewProps) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvFeedback, setCsvFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
    details?: string;
  } | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Duplicate search box state
  const [showDuplicatesBox, setShowDuplicatesBox] = useState(false);
  const [inlineDupEditing, setInlineDupEditing] = useState<Partial<Customer> | null>(null);
  const [inlineDupEmailError, setInlineDupEmailError] = useState('');
  const [inlineDupError, setInlineDupError] = useState('');
  const [dupActionBusy, setDupActionBusy] = useState(false);
  const [dupFeedback, setDupFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  // Clear entire directory (admin password + double confirmation) modal state
  const [clearModalStep, setClearModalStep] = useState<null | 1 | 2>(null);
  const [clearAdminPassword, setClearAdminPassword] = useState('');
  const [showClearPassword, setShowClearPassword] = useState(false);
  const [clearModalError, setClearModalError] = useState('');
  const [clearBusy, setClearBusy] = useState(false);

  // Customer form fields settings modal state
  const [showFieldsModal, setShowFieldsModal] = useState(false);
  const [fieldsSaving, setFieldsSaving] = useState(false);
  const [fieldsError, setFieldsError] = useState('');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<CustomerFieldInputType>('text');
  const [newFieldPlaceholder, setNewFieldPlaceholder] = useState('');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editingFieldDraft, setEditingFieldDraft] = useState<{
    label: string;
    type: CustomerFieldInputType;
    placeholder: string;
    required: boolean;
  } | null>(null);

  const customerFields = useMemo(
    () => normalizeCustomerFields(settings.customerFields),
    [settings.customerFields]
  );

  const visibleCustomerFields = useMemo(
    () => customerFields.filter((f) => f.visible),
    [customerFields]
  );

  const visibleCustomFields = useMemo(
    () => visibleCustomerFields.filter((f) => !f.builtIn),
    [visibleCustomerFields]
  );

  const commitCustomerFields = async (nextFields: CustomerFieldConfig[]) => {
    setFieldsSaving(true);
    setFieldsError('');
    try {
      const normalized = normalizeCustomerFields(
        nextFields.map((f, idx) => ({ ...f, order: idx }))
      );
      await onSaveSettings({
        ...settings,
        customerFields: normalized,
      });
    } catch (err) {
      setFieldsError(
        err instanceof Error ? err.message : 'Errore nel salvataggio della configurazione campi'
      );
    } finally {
      setFieldsSaving(false);
    }
  };

  const handleAddCustomerField = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedLabel = newFieldLabel.trim();
    if (!cleanedLabel) {
      setFieldsError('Inserisci il nome del nuovo campo.');
      return;
    }
    if (customerFields.length >= 30) {
      setFieldsError('Hai raggiunto il limite massimo di 30 campi configurabili.');
      return;
    }
    const id = createCustomCustomerFieldId(
      cleanedLabel,
      customerFields.map((f) => f.id)
    );
    const nextField: CustomerFieldConfig = {
      id,
      label: cleanedLabel.slice(0, 60),
      type: newFieldType,
      placeholder: newFieldPlaceholder.trim().slice(0, 100),
      required: newFieldRequired,
      visible: true,
      order: customerFields.length,
      builtIn: false,
    };
    await commitCustomerFields([...customerFields, nextField]);
    setNewFieldLabel('');
    setNewFieldType('text');
    setNewFieldPlaceholder('');
    setNewFieldRequired(false);
  };

  const handleStartEditField = (field: CustomerFieldConfig) => {
    setFieldsError('');
    setEditingFieldId(field.id);
    setEditingFieldDraft({
      label: field.label,
      type: field.type,
      placeholder: field.placeholder || '',
      required: field.required,
    });
  };

  const handleSaveEditField = async (field: CustomerFieldConfig) => {
    if (!editingFieldDraft) return;
    const cleanedLabel = editingFieldDraft.label.trim();
    if (!cleanedLabel) {
      setFieldsError('Il nome del campo non può essere vuoto.');
      return;
    }
    const next = customerFields.map((f) =>
      f.id === field.id
        ? {
            ...f,
            label: cleanedLabel.slice(0, 60),
            type: f.builtIn ? f.type : editingFieldDraft.type,
            placeholder: editingFieldDraft.placeholder.trim().slice(0, 100),
            required: f.id === 'firstName' ? true : editingFieldDraft.required,
          }
        : f
    );
    await commitCustomerFields(next);
    setEditingFieldId(null);
    setEditingFieldDraft(null);
  };

  const handleDeleteCustomerField = async (field: CustomerFieldConfig) => {
    if (field.id === 'firstName') {
      setFieldsError('Il campo principale «Nome» non può essere eliminato.');
      return;
    }
    const next = customerFields.filter((f) => f.id !== field.id);
    if (editingFieldId === field.id) {
      setEditingFieldId(null);
      setEditingFieldDraft(null);
    }
    await commitCustomerFields(next);
  };

  const handleToggleCustomerFieldVisible = async (field: CustomerFieldConfig) => {
    if (field.id === 'firstName') {
      setFieldsError('Il campo principale «Nome» deve rimanere sempre visibile.');
      return;
    }
    const next = customerFields.map((f) =>
      f.id === field.id ? { ...f, visible: !f.visible } : f
    );
    await commitCustomerFields(next);
  };

  const handleMoveCustomerField = async (fieldId: string, dir: -1 | 1) => {
    const idx = customerFields.findIndex((f) => f.id === fieldId);
    if (idx === -1) return;
    const target = idx + dir;
    if (target < 0 || target >= customerFields.length) return;
    const next = [...customerFields];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    await commitCustomerFields(next);
  };

  const handleResetCustomerFields = async () => {
    setEditingFieldId(null);
    setEditingFieldDraft(null);
    await commitCustomerFields(DEFAULT_CUSTOMER_FIELDS.map((f) => ({ ...f })));
  };

  const duplicateGroups = useMemo(
    () => findCustomerDuplicateGroups(customers),
    [customers]
  );

  const nameDuplicateGroups = useMemo(
    () => duplicateGroups.filter((g) => g.reason === 'name'),
    [duplicateGroups]
  );

  const totalDuplicateRecords = useMemo(() => {
    const ids = new Set<string>();
    for (const g of duplicateGroups) {
      for (const c of g.customers) ids.add(c.id);
    }
    return ids.size;
  }, [duplicateGroups]);

  const closeClearModal = () => {
    setClearModalStep(null);
    setClearAdminPassword('');
    setShowClearPassword(false);
    setClearModalError('');
    setClearBusy(false);
  };

  useEffect(() => {
    if (clearModalStep === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !clearBusy) {
        closeClearModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearModalStep, clearBusy]);

  useEffect(() => {
    if (!showFieldsModal) {
      setFieldsError('');
      setEditingFieldId(null);
      setEditingFieldDraft(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !fieldsSaving) {
        setShowFieldsModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showFieldsModal, fieldsSaving]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const customVals = c.customFields ? Object.values(c.customFields).join(' ') : '';
      return `${c.firstName} ${c.lastName} ${c.phone} ${c.phone2 || ''} ${c.email} ${c.notes || ''} ${customVals}`
        .toLowerCase()
        .includes(q);
    });
  }, [customers, query]);

  const repairsCountByCustomer = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of repairs) {
      if (r.customerId) map[r.customerId] = (map[r.customerId] || 0) + 1;
    }
    return map;
  }, [repairs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;

    const nextFieldErrors: Record<string, string> = {};
    for (const field of visibleCustomerFields) {
      const rawVal = getCustomerFieldValue(editing, field.id).trim();
      if (field.required && !rawVal) {
        nextFieldErrors[field.id] = `Il campo «${field.label}» è obbligatorio.`;
        continue;
      }
      if (field.type === 'email' && rawVal && !isValidEmailFormat(rawVal)) {
        nextFieldErrors[field.id] = 'Formato e-mail non valido: usa la forma nome@dominio.it';
      }
    }

    if (!(editing.firstName || '').trim()) {
      nextFieldErrors.firstName = 'Il campo «Nome» è obbligatorio.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    setFieldErrors({});
    setFormError('');
    setSaving(true);
    try {
      const cleanedCustomFields = sanitizeCustomerCustomFields(editing.customFields);
      await onSaveCustomer({
        ...editing,
        email: (editing.email || '').trim().toLocaleLowerCase('it-IT'),
        customFields: cleanedCustomFields,
      });
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Impossibile salvare il cliente');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInlineDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineDupEditing || !inlineDupEditing.id || !inlineDupEditing.firstName?.trim()) {
      setInlineDupError('Il nome del cliente è obbligatorio.');
      return;
    }
    if (!isValidEmailFormat(inlineDupEditing.email || '')) {
      setInlineDupEmailError('Formato e-mail non valido: usa la forma nome@dominio.it');
      return;
    }
    setInlineDupEmailError('');
    setInlineDupError('');
    setDupActionBusy(true);
    try {
      await onSaveCustomer({
        ...inlineDupEditing,
        email: (inlineDupEditing.email || '').trim().toLocaleLowerCase('it-IT'),
      });
      setInlineDupEditing(null);
      setDupFeedback({
        kind: 'success',
        message: 'Contatto aggiornato correttamente.',
      });
    } catch (err) {
      setInlineDupError(err instanceof Error ? err.message : 'Impossibile salvare le modifiche');
    } finally {
      setDupActionBusy(false);
    }
  };

  const handleApplySuffixToSingle = async (customer: Customer) => {
    const { nextFirstName } = getNextDuplicateSuffixName(customer, customers);
    setDupActionBusy(true);
    setDupFeedback(null);
    try {
      await onSaveCustomer({
        ...customer,
        firstName: nextFirstName,
      });
      if (inlineDupEditing?.id === customer.id) {
        setInlineDupEditing(null);
      }
      setDupFeedback({
        kind: 'success',
        message: `Contatto rinominato in «${nextFirstName}${customer.lastName ? ` ${customer.lastName}` : ''}».`,
      });
    } catch (err) {
      setDupFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Impossibile rinominare il contatto duplicato',
      });
    } finally {
      setDupActionBusy(false);
    }
  };

  const handleApplySuffixToGroups = async (groupsToFix: CustomerDuplicateGroup[]) => {
    const plan = buildDuplicateSuffixRenames(groupsToFix, customers);
    if (plan.length === 0) return;

    setDupActionBusy(true);
    setDupFeedback(null);
    let updatedCount = 0;
    let failedCount = 0;

    for (const item of plan) {
      try {
        await onSaveCustomer({
          ...item.customer,
          firstName: item.nextFirstName,
        });
        updatedCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    setInlineDupEditing(null);
    setDupActionBusy(false);

    if (failedCount > 0) {
      setDupFeedback({
        kind: updatedCount > 0 ? 'success' : 'error',
        message: `Rinominati ${updatedCount} duplicati con suffisso (N); ${failedCount} non riusciti.`,
      });
    } else {
      setDupFeedback({
        kind: 'success',
        message:
          updatedCount === 1
            ? '1 contatto duplicato rinominato automaticamente con suffisso (N).'
            : `${updatedCount} contatti duplicati rinominati automaticamente con suffisso (N).`,
      });
    }
  };

  const handleClearStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearAdminPassword.trim()) {
      setClearModalError('Inserisci la password amministratore per continuare.');
      return;
    }
    setClearModalError('');
    setClearBusy(true);
    try {
      await api.verifyAdminPassword(clearAdminPassword);
      setClearModalStep(2);
    } catch (err) {
      setClearModalError(
        err instanceof Error ? err.message : 'Password amministratore non valida'
      );
    } finally {
      setClearBusy(false);
    }
  };

  const handleClearStep2FinalConfirm = async () => {
    setClearModalError('');
    setClearBusy(true);
    try {
      const deletedCount = await onClearAllCustomers({
        adminPassword: clearAdminPassword,
        confirmStep1: true,
        confirmStep2: true,
      });
      closeClearModal();
      setShowDuplicatesBox(false);
      setEditing(null);
      setInlineDupEditing(null);
      setCsvFeedback({
        kind: 'success',
        message:
          deletedCount === 1
            ? 'Rubrica clienti svuotata: 1 contatto eliminato definitivamente.'
            : `Rubrica clienti svuotata: ${deletedCount} contatti eliminati definitivamente.`,
      });
    } catch (err) {
      setClearModalError(
        err instanceof Error ? err.message : 'Impossibile eliminare la rubrica clienti'
      );
    } finally {
      setClearBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (customers.length === 0) {
      setCsvFeedback({
        kind: 'error',
        message: 'La rubrica clienti è vuota: nessun contatto da esportare.',
      });
      return;
    }
    const csvContent = exportCustomersToCsv(customers);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const dateStamp = getItalianDateInputValue(new Date());
    const link = document.createElement('a');
    link.href = url;
    link.download = `rubrica-clienti-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCsvFeedback({
      kind: 'success',
      message: `Esportazione completata: ${customers.length} ${customers.length === 1 ? 'cliente esportato' : 'clienti esportati'} in formato CSV.`,
    });
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingCsv(true);
    setCsvFeedback(null);
    try {
      const text = await file.text();
      const parsed = parseCustomersCsv(text);
      if (parsed.rows.length === 0) {
        const firstSkip = parsed.skipped[0]
          ? `Riga ${parsed.skipped[0].line}: ${parsed.skipped[0].reason}`
          : 'Verifica che il file CSV contenga almeno le colonne Nome/Cognome.';
        setCsvFeedback({
          kind: 'error',
          message: 'Nessun cliente valido trovato nel file CSV selezionato.',
          details: firstSkip,
        });
        return;
      }

      const workingList: Customer[] = [...customers];
      let createdCount = 0;
      let renamedDuplicatesCount = 0;
      let failedCount = 0;

      for (const row of parsed.rows) {
        try {
          const resolvedName = resolveImportedCustomerFirstName(
            workingList,
            row.lastName,
            row.firstName
          );
          const payload: Partial<Customer> = {
            firstName: resolvedName.firstName,
            lastName: row.lastName,
            phone: row.phone,
            phone2: row.phone2,
            email: row.email,
            notes: row.notes,
          };
          const saved = await onSaveCustomer(payload);
          workingList.push(saved);
          createdCount += 1;
          if (resolvedName.renamedFromDuplicate) {
            renamedDuplicatesCount += 1;
          }
        } catch {
          failedCount += 1;
        }
      }

      const summaryParts: string[] = [];
      if (createdCount > 0) {
        summaryParts.push(`${createdCount} ${createdCount === 1 ? 'cliente importato' : 'clienti importati'}`);
      }
      if (renamedDuplicatesCount > 0) {
        summaryParts.push(
          `${renamedDuplicatesCount} ${renamedDuplicatesCount === 1 ? 'duplicato rinominato con (n)' : 'duplicati rinominati con (n)'}`
        );
      }
      const totalSkipped = parsed.skipped.length + failedCount;
      if (totalSkipped > 0) {
        summaryParts.push(`${totalSkipped} ${totalSkipped === 1 ? 'riga ignorata' : 'righe ignorate'}`);
      }

      const skipDetail =
        parsed.skipped.length > 0
          ? parsed.skipped
              .slice(0, 3)
              .map((s) => `Riga ${s.line}: ${s.reason}`)
              .join(' · ')
          : undefined;

      setCsvFeedback({
        kind: createdCount > 0 ? 'success' : 'error',
        message:
          summaryParts.length > 0
            ? `Importazione CSV completata: ${summaryParts.join(', ')}.`
            : 'Nessun cliente importato.',
        details: skipDetail,
      });
    } catch (err) {
      setCsvFeedback({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Impossibile leggere o importare il file CSV selezionato.',
      });
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Cerca nella rubrica clienti"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca cliente per nome, cognome, telefono, email o campi personalizzati..."
            className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none"
          />
        </div>

        <input
          ref={csvInputRef}
          type="file"
          data-testid="customers-csv-file-input"
          accept=".csv,text/csv,text/plain"
          onChange={(e) => void handleImportCsvFile(e)}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="search-duplicates-btn"
            aria-expanded={showDuplicatesBox}
            onClick={() => {
              setDupFeedback(null);
              setInlineDupError('');
              setInlineDupEmailError('');
              setShowDuplicatesBox((prev) => !prev);
            }}
            title="Cerca clienti duplicati per nome o telefono e correggili manualmente o con suffisso (N)"
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition-colors whitespace-nowrap ${
              showDuplicatesBox
                ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <CopyCheck className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span>Ricerca duplicati</span>
            {duplicateGroups.length > 0 && (
              <span className="rounded bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none text-amber-800 dark:text-amber-200 tabular-nums">
                {duplicateGroups.length}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="export-customers-csv-btn"
            disabled={customers.length === 0 || importingCsv}
            onClick={handleExportCsv}
            title="Esporta l'intera rubrica clienti in un file CSV"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span>Esporta CSV</span>
          </button>

          <button
            type="button"
            data-testid="import-customers-csv-btn"
            disabled={importingCsv}
            onClick={() => csvInputRef.current?.click()}
            title="Importa contatti clienti da un file CSV"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span>{importingCsv ? 'Importazione...' : 'Importa CSV'}</span>
          </button>

          <button
            type="button"
            data-testid="clear-all-customers-btn"
            disabled={customers.length === 0 || importingCsv}
            onClick={() => {
              setClearAdminPassword('');
              setShowClearPassword(false);
              setClearModalError('');
              setClearModalStep(1);
            }}
            title="Elimina definitivamente tutti i contatti dalla rubrica (richiede password amministratore e doppia conferma)"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-200 dark:border-red-800/80 bg-red-50/70 dark:bg-red-950/35 px-3.5 text-sm font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100/80 dark:hover:bg-red-950/70 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Elimina rubrica</span>
          </button>

          <button
            type="button"
            data-testid="customer-fields-settings-btn"
            onClick={() => {
              setFieldsError('');
              setShowFieldsModal(true);
            }}
            title="Impostazioni campi inserimento rubrica clienti"
            aria-label="Impostazioni campi rubrica clienti"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
              showFieldsModal
                ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Settings className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="new-customer-btn"
            onClick={() => {
              setFieldErrors({});
              setFormError('');
              setEditing({
                firstName: '',
                lastName: '',
                phone: '',
                phone2: '',
                email: '',
                notes: '',
                customFields: {},
              });
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Nuovo Cliente</span>
          </button>
        </div>
      </div>

      {/* Duplicate Search & Resolution Box */}
      {showDuplicatesBox && (
        <section
          data-testid="customer-duplicates-box"
          aria-label="Box ricerca e gestione duplicati rubrica"
          className="rounded-xl border border-amber-200 dark:border-amber-800/80 bg-white dark:bg-slate-900 shadow-xs overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3.5">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                <CopyCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Ricerca duplicati in rubrica
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {duplicateGroups.length === 0
                    ? 'Nessun duplicato trovato nella rubrica clienti.'
                    : `Trovati ${duplicateGroups.length} ${duplicateGroups.length === 1 ? 'gruppo duplicato' : 'gruppi duplicati'} (${totalDuplicateRecords} contatti coinvolti). Puoi correggere manualmente i dati o aggiungere automaticamente il suffisso (N).`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {nameDuplicateGroups.length > 0 && (
                <button
                  type="button"
                  data-testid="apply-suffix-all-duplicates-btn"
                  disabled={dupActionBusy}
                  onClick={() => void handleApplySuffixToGroups(nameDuplicateGroups)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {dupActionBusy ? 'Aggiornamento...' : 'Aggiungi suffisso (N) a tutti'}
                  </span>
                </button>
              )}
              <button
                type="button"
                aria-label="Chiudi box duplicati"
                onClick={() => {
                  setShowDuplicatesBox(false);
                  setInlineDupEditing(null);
                  setDupFeedback(null);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {dupFeedback && (
            <div
              role={dupFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                dupFeedback.kind === 'error'
                  ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                  : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <span>{dupFeedback.message}</span>
              <button
                type="button"
                aria-label="Chiudi messaggio duplicati"
                onClick={() => setDupFeedback(null)}
                className="rounded p-0.5 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="p-4">
            {duplicateGroups.length === 0 ? (
              <div
                data-testid="no-duplicates-state"
                className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/25 px-4 py-6 text-sm font-medium text-emerald-800 dark:text-emerald-200"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Ottimo! Non risultano nominativi o numeri di telefono duplicati in rubrica.</span>
              </div>
            ) : (
              <div className="max-h-[460px] space-y-3 overflow-y-auto pr-1">
                {duplicateGroups.map((group) => {
                  const isNameGroup = group.reason === 'name';
                  return (
                    <div
                      key={group.key}
                      data-testid={`duplicate-group-${group.reason}`}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-100/70 dark:bg-slate-800/80 px-3.5 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                              isNameGroup
                                ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                                : 'bg-blue-100 dark:bg-blue-900/60 text-blue-900 dark:text-blue-200'
                            }`}
                          >
                            {isNameGroup
                              ? `Omonimi · ×${group.customers.length}`
                              : `Stesso telefono · ×${group.customers.length}`}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            {group.label}
                          </span>
                        </div>

                        {isNameGroup && (
                          <button
                            type="button"
                            data-testid="apply-suffix-group-btn"
                            disabled={dupActionBusy}
                            onClick={() => void handleApplySuffixToGroups([group])}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            <span>
                              Applica suffisso (2)..({group.customers.length}) al gruppo
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                        {group.customers.map((c, idx) => {
                          const isEditingThis = inlineDupEditing?.id === c.id;
                          const suffixPreview = getNextDuplicateSuffixName(c, customers);
                          const linkedTickets = repairsCountByCustomer[c.id] || 0;

                          if (isEditingThis && inlineDupEditing) {
                            return (
                              <form
                                key={c.id}
                                onSubmit={handleSaveInlineDuplicate}
                                data-testid={`duplicate-inline-form-${c.id}`}
                                className="bg-white dark:bg-slate-900 p-3 space-y-2.5"
                              >
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      Cognome
                                    </label>
                                    <input
                                      type="text"
                                      value={inlineDupEditing.lastName || ''}
                                      onChange={(e) =>
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, lastName: e.target.value } : p
                                        )
                                      }
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      Nome *
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={inlineDupEditing.firstName || ''}
                                      onChange={(e) =>
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, firstName: e.target.value } : p
                                        )
                                      }
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      Cellulare
                                    </label>
                                    <input
                                      type="tel"
                                      value={inlineDupEditing.phone || ''}
                                      onChange={(e) =>
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, phone: e.target.value } : p
                                        )
                                      }
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      Telefono 2
                                    </label>
                                    <input
                                      type="tel"
                                      value={inlineDupEditing.phone2 || ''}
                                      onChange={(e) =>
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, phone2: e.target.value } : p
                                        )
                                      }
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      e-mail
                                    </label>
                                    <input
                                      type="email"
                                      value={inlineDupEditing.email || ''}
                                      onChange={(e) => {
                                        const lower = e.target.value.toLocaleLowerCase('it-IT');
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, email: lower } : p
                                        );
                                        if (inlineDupEmailError && isValidEmailFormat(lower)) {
                                          setInlineDupEmailError('');
                                        }
                                      }}
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                      Note
                                    </label>
                                    <input
                                      type="text"
                                      value={inlineDupEditing.notes || ''}
                                      onChange={(e) =>
                                        setInlineDupEditing((p) =>
                                          p ? { ...p, notes: e.target.value } : p
                                        )
                                      }
                                      className="mt-0.5 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                                    />
                                  </div>
                                </div>

                                {(inlineDupEmailError || inlineDupError) && (
                                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                                    {inlineDupEmailError || inlineDupError}
                                  </p>
                                )}

                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineDupEditing(null);
                                      setInlineDupError('');
                                      setInlineDupEmailError('');
                                    }}
                                    className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                                  >
                                    Annulla
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={dupActionBusy}
                                    className="inline-flex items-center gap-1 rounded-md bg-[var(--app-accent)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                                  >
                                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Salva correzione</span>
                                  </button>
                                </div>
                              </form>
                            );
                          }

                          return (
                            <div
                              key={c.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                                <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                  #{idx + 1}
                                </span>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  {c.firstName} {c.lastName}
                                </span>
                                <span className="font-mono text-slate-600 dark:text-slate-300">
                                  {c.phone || 'Nessun telefono'}
                                </span>
                                {c.email && (
                                  <span className="text-slate-500 dark:text-slate-400">
                                    {c.email}
                                  </span>
                                )}
                                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                  Schede: {linkedTickets}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={dupActionBusy}
                                  onClick={() => void handleApplySuffixToSingle(c)}
                                  title={`Rinomina automaticamente in "${suffixPreview.nextFirstName}"`}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/70 disabled:opacity-50 whitespace-nowrap"
                                >
                                  <span>+ ({suffixPreview.occurrenceNumber})</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={dupActionBusy}
                                  onClick={() => {
                                    setInlineDupError('');
                                    setInlineDupEmailError('');
                                    setInlineDupEditing({ ...c });
                                  }}
                                  className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                                >
                                  <Edit2 className="h-3 w-3" aria-hidden="true" />
                                  <span>Correggi</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={dupActionBusy}
                                  onClick={() => onDeleteCustomer(c)}
                                  aria-label={`Elimina duplicato ${c.firstName} ${c.lastName}`}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-200 dark:border-red-800/70 bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {csvFeedback && (
        <div
          role={csvFeedback.kind === 'error' ? 'alert' : 'status'}
          data-testid="csv-feedback-banner"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            csvFeedback.kind === 'error'
              ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">{csvFeedback.message}</p>
              {csvFeedback.details && (
                <p className="mt-0.5 text-xs opacity-90">{csvFeedback.details}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Chiudi avviso"
            onClick={() => setCsvFeedback(null)}
            className="rounded-md p-1 opacity-70 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Dynamic Insert / Edit Customer Form driven by configured visibleCustomerFields */}
      {editing && (
        <form
          onSubmit={handleSubmit}
          data-testid="customer-editor-form"
          className="rounded-xl border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editing.id ? 'Modifica Cliente' : 'Nuovo Cliente in Rubrica'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFieldsError('');
                setShowFieldsModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <Settings className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
              <span>Configura campi</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleCustomerFields.map((field) => {
              const inputId = `cust-field-${field.id}`;
              const value = getCustomerFieldValue(editing, field.id);
              const errMsg = fieldErrors[field.id] || '';
              const isMono = field.type === 'tel' || field.type === 'number' || field.type === 'date';

              return (
                <div
                  key={field.id}
                  className={field.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3' : ''}
                >
                  <label
                    htmlFor={inputId}
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {field.label}
                    {field.required && <span className="ml-0.5 text-red-600 dark:text-red-400">*</span>}
                  </label>

                  {field.type === 'textarea' ? (
                    <textarea
                      id={inputId}
                      data-testid={`customer-input-${field.id}`}
                      rows={2}
                      required={field.required}
                      aria-invalid={Boolean(errMsg)}
                      value={value}
                      placeholder={field.placeholder || ''}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setEditing((p) => (p ? setCustomerFieldValue(p, field.id, nextVal) : p));
                        if (errMsg && nextVal.trim()) {
                          setFieldErrors((prev) => ({ ...prev, [field.id]: '' }));
                        }
                      }}
                      className={`mt-1 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                        errMsg
                          ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                      }`}
                    />
                  ) : (
                    <input
                      id={inputId}
                      data-testid={`customer-input-${field.id}`}
                      type={field.type}
                      required={field.required}
                      aria-invalid={Boolean(errMsg)}
                      value={value}
                      placeholder={field.placeholder || ''}
                      onBlur={() => {
                        if (field.type === 'email') {
                          setFieldErrors((prev) => ({
                            ...prev,
                            [field.id]: isValidEmailFormat(value)
                              ? ''
                              : 'Formato e-mail non valido: usa la forma nome@dominio.it',
                          }));
                        }
                      }}
                      onChange={(e) => {
                        const nextVal =
                          field.type === 'email'
                            ? e.target.value.toLocaleLowerCase('it-IT')
                            : e.target.value;
                        setEditing((p) => (p ? setCustomerFieldValue(p, field.id, nextVal) : p));
                        if (errMsg) {
                          const isStillInvalid =
                            field.type === 'email'
                              ? !isValidEmailFormat(nextVal)
                              : field.required && !nextVal.trim();
                          if (!isStillInvalid) {
                            setFieldErrors((prev) => ({ ...prev, [field.id]: '' }));
                          }
                        }
                      }}
                      className={`mt-1 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                        isMono ? 'font-mono' : ''
                      } ${
                        errMsg
                          ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                      }`}
                    />
                  )}

                  {errMsg && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      {errMsg}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFieldErrors({});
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Salvataggio...' : 'Salva Cliente'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Telefono</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3 text-right">Schede</th>
                <th className="px-4 py-3 text-right">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    Nessun cliente trovato nella rubrica.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const populatedCustom = visibleCustomFields
                    .map((f) => ({ label: f.label, value: (c.customFields?.[f.id] || '').trim() }))
                    .filter((entry) => entry.value.length > 0);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.firstName} {c.lastName}
                        </div>
                        {populatedCustom.length > 0 && (
                          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {populatedCustom.map((item) => (
                              <span key={item.label}>
                                <span className="font-medium text-slate-600 dark:text-slate-300">
                                  {item.label}:
                                </span>{' '}
                                {item.value}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {c.phone || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {c.email || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                        {repairsCountByCustomer[c.id] || 0}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onStartRepairForCustomer(c)}
                            title={`Nuova riparazione per ${c.firstName} ${c.lastName}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--app-accent-soft-text)] hover:opacity-90 whitespace-nowrap"
                          >
                            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Accetta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFieldErrors({});
                              setFormError('');
                              setEditing({ ...c, customFields: { ...(c.customFields || {}) } });
                            }}
                            aria-label={`Modifica cliente ${c.firstName} ${c.lastName}`}
                            className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            <Edit2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomer(c)}
                            aria-label={`Elimina cliente ${c.firstName} ${c.lastName}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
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

      {/* Customer Fields Settings Modal (Add / Edit / Delete / Visibility / Reorder) */}
      {showFieldsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-fields-modal-title"
          data-testid="customer-fields-settings-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget && !fieldsSaving) setShowFieldsModal(false);
          }}
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="customer-fields-modal-title"
                    className="text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    Impostazioni campi Rubrica Clienti
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Aggiungi, modifica, elimina, riordina o scegli la visibilità dei campi mostrati durante l’inserimento di un cliente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={fieldsSaving}
                aria-label="Chiudi impostazioni campi rubrica"
                onClick={() => setShowFieldsModal(false)}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {fieldsError && (
              <div
                role="alert"
                className="mx-5 mt-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {fieldsError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {/* Add New Field Section */}
              <form
                onSubmit={handleAddCustomerField}
                data-testid="add-customer-field-form"
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3"
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Aggiungi nuovo campo
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="new-cust-field-label"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Nome campo *
                    </label>
                    <input
                      id="new-cust-field-label"
                      data-testid="new-customer-field-label"
                      type="text"
                      value={newFieldLabel}
                      onChange={(e) => {
                        setNewFieldLabel(e.target.value);
                        if (fieldsError) setFieldsError('');
                      }}
                      placeholder="Es. Codice Fiscale, Indirizzo, Azienda..."
                      className="mt-1 h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="new-cust-field-type"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Tipo campo
                    </label>
                    <select
                      id="new-cust-field-type"
                      data-testid="new-customer-field-type"
                      value={newFieldType}
                      onChange={(e) => setNewFieldType(e.target.value as CustomerFieldInputType)}
                      className="mt-1 h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                    >
                      {FIELD_TYPE_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {FIELD_TYPE_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="new-cust-field-ph"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Segnaposto (opzionale)
                    </label>
                    <input
                      id="new-cust-field-ph"
                      type="text"
                      value={newFieldPlaceholder}
                      onChange={(e) => setNewFieldPlaceholder(e.target.value)}
                      placeholder="Es. RSSMRA80A01..."
                      className="mt-1 h-9 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newFieldRequired}
                      onChange={(e) => setNewFieldRequired(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--app-accent)]"
                    />
                    <span>Campo obbligatorio</span>
                  </label>

                  <button
                    type="submit"
                    data-testid="add-customer-field-btn"
                    disabled={fieldsSaving || !newFieldLabel.trim()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Aggiungi campo</span>
                  </button>
                </div>
              </form>

              {/* Configured Fields List */}
              <div>
                <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>Campi presenti nel modulo cliente</span>
                  <span className="font-mono tabular-nums">
                    Visibili: {visibleCustomerFields.length} / {customerFields.length}
                  </span>
                </div>

                <ul className="space-y-1.5">
                  {customerFields.map((field, idx) => {
                    const isPrimary = field.id === 'firstName';
                    const isEditingThis = editingFieldId === field.id && editingFieldDraft !== null;

                    if (isEditingThis && editingFieldDraft) {
                      return (
                        <li
                          key={field.id}
                          data-testid={`edit-customer-field-row-${field.id}`}
                          className="rounded-lg border border-[var(--app-accent)] bg-[var(--app-accent-soft)]/30 p-3 space-y-2.5"
                        >
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                Etichetta campo *
                              </label>
                              <input
                                type="text"
                                value={editingFieldDraft.label}
                                onChange={(e) =>
                                  setEditingFieldDraft((d) =>
                                    d ? { ...d, label: e.target.value } : d
                                  )
                                }
                                className="mt-0.5 h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                Tipo
                              </label>
                              <select
                                disabled={Boolean(field.builtIn)}
                                value={editingFieldDraft.type}
                                onChange={(e) =>
                                  setEditingFieldDraft((d) =>
                                    d ? { ...d, type: e.target.value as CustomerFieldInputType } : d
                                  )
                                }
                                className="mt-0.5 h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60"
                              >
                                {FIELD_TYPE_OPTIONS.map((t) => (
                                  <option key={t} value={t}>
                                    {FIELD_TYPE_LABELS[t]}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                Segnaposto
                              </label>
                              <input
                                type="text"
                                value={editingFieldDraft.placeholder}
                                onChange={(e) =>
                                  setEditingFieldDraft((d) =>
                                    d ? { ...d, placeholder: e.target.value } : d
                                  )
                                }
                                className="mt-0.5 h-8 w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                disabled={isPrimary}
                                checked={isPrimary ? true : editingFieldDraft.required}
                                onChange={(e) =>
                                  setEditingFieldDraft((d) =>
                                    d ? { ...d, required: e.target.checked } : d
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--app-accent)]"
                              />
                              <span>
                                {isPrimary ? 'Obbligatorio (campo principale)' : 'Campo obbligatorio'}
                              </span>
                            </label>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={fieldsSaving}
                                onClick={() => {
                                  setEditingFieldId(null);
                                  setEditingFieldDraft(null);
                                }}
                                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200"
                              >
                                Annulla
                              </button>
                              <button
                                type="button"
                                disabled={fieldsSaving}
                                onClick={() => void handleSaveEditField(field)}
                                className="inline-flex items-center gap-1 rounded-md bg-[var(--app-accent)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Salva</span>
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={field.id}
                        data-testid={`customer-field-item-${field.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={fieldsSaving || idx === 0}
                              aria-label={`Sposta su campo ${field.label}`}
                              onClick={() => void handleMoveCustomerField(field.id, -1)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={fieldsSaving || idx === customerFields.length - 1}
                              aria-label={`Sposta giù campo ${field.label}`}
                              onClick={() => void handleMoveCustomerField(field.id, 1)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-xs font-semibold ${
                                  field.visible
                                    ? 'text-slate-900 dark:text-slate-100'
                                    : 'text-slate-400 dark:text-slate-500 line-through'
                                }`}
                              >
                                {field.label}
                              </span>
                              <span className="rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                {FIELD_TYPE_LABELS[field.type]}
                              </span>
                              {field.required && (
                                <span className="rounded bg-amber-100 dark:bg-amber-900/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                                  Obbligatorio
                                </span>
                              )}
                              {!field.builtIn && (
                                <span className="rounded bg-[var(--app-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--app-accent-soft-text)]">
                                  Personalizzato
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={fieldsSaving || isPrimary}
                            data-testid={`toggle-customer-field-visible-${field.id}`}
                            aria-pressed={field.visible}
                            title={
                              isPrimary
                                ? 'Il campo Nome è principale e resta sempre visibile'
                                : field.visible
                                  ? `Nascondi campo ${field.label}`
                                  : `Mostra campo ${field.label}`
                            }
                            onClick={() => void handleToggleCustomerFieldVisible(field)}
                            className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                              field.visible
                                ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            {field.visible ? (
                              <>
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Visibile</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-3 w-3" aria-hidden="true" />
                                <span>Nascosto</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={fieldsSaving}
                            data-testid={`edit-customer-field-btn-${field.id}`}
                            aria-label={`Modifica campo ${field.label}`}
                            title={`Modifica campo ${field.label}`}
                            onClick={() => handleStartEditField(field)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            disabled={fieldsSaving || isPrimary}
                            data-testid={`delete-customer-field-btn-${field.id}`}
                            aria-label={`Elimina campo ${field.label}`}
                            title={
                              isPrimary
                                ? 'Il campo principale Nome non può essere eliminato'
                                : `Elimina campo ${field.label}`
                            }
                            onClick={() => void handleDeleteCustomerField(field)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-200 dark:border-red-800/70 bg-white dark:bg-slate-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:opacity-30"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-3">
              <button
                type="button"
                disabled={fieldsSaving}
                data-testid="reset-customer-fields-btn"
                onClick={() => void handleResetCustomerFields()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ripristina predefiniti</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFieldsModal(false)}
                className="inline-flex h-8 items-center rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Entire Directory Modal (Admin Password + Double Confirmation) */}
      {clearModalStep !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-directory-modal-title"
          data-testid="clear-directory-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget && !clearBusy) closeClearModal();
          }}
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-red-100 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/35 px-5 py-4">
              <div className="flex items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 dark:bg-red-900/60 text-red-700 dark:text-red-300">
                  {clearModalStep === 1 ? (
                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
                <div>
                  <span className="inline-block rounded bg-red-100 dark:bg-red-900/70 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-red-800 dark:text-red-200">
                    Conferma {clearModalStep} di 2
                  </span>
                  <h3
                    id="clear-directory-modal-title"
                    className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100"
                  >
                    {clearModalStep === 1
                      ? 'Elimina intera rubrica clienti'
                      : 'Ultima conferma definitiva'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={clearBusy}
                aria-label="Chiudi finestra eliminazione rubrica"
                onClick={closeClearModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 disabled:opacity-40"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {clearModalStep === 1 ? (
              <form onSubmit={handleClearStep1Submit} className="p-5 space-y-4">
                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  Stai per eliminare <strong className="font-bold text-red-700 dark:text-red-300">tutti i {customers.length} {customers.length === 1 ? 'contatto' : 'contatti'}</strong> presenti nella rubrica clienti. Le schede di riparazione già registrate resteranno comunque intatte.
                </p>

                <div>
                  <label
                    htmlFor="clear-dir-admin-pass"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <Lock className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                    <span>Password amministratore *</span>
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="clear-dir-admin-pass"
                      data-testid="clear-directory-admin-password"
                      type={showClearPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      autoFocus
                      required
                      value={clearAdminPassword}
                      onChange={(e) => {
                        setClearAdminPassword(e.target.value);
                        if (clearModalError) setClearModalError('');
                      }}
                      placeholder="Inserisci la password amministratore"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/15"
                    />
                    <button
                      type="button"
                      aria-label={showClearPassword ? 'Nascondi password' : 'Mostra password'}
                      onClick={() => setShowClearPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showClearPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {clearModalError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {clearModalError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={clearBusy}
                    onClick={closeClearModal}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    disabled={clearBusy || !clearAdminPassword.trim()}
                    data-testid="clear-directory-confirm-1-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-55"
                  >
                    <span>{clearBusy ? 'Verifica...' : 'Conferma e prosegui (1/2)'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-4">
                <div className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3.5 text-sm text-red-900 dark:text-red-200 space-y-1.5">
                  <p className="font-bold">
                    Seconda e ultima conferma richiesta
                  </p>
                  <p className="text-xs leading-relaxed">
                    Confermi di voler eliminare definitivamente l’intera rubrica clienti ({customers.length}{' '}
                    {customers.length === 1 ? 'contatto' : 'contatti'})? Questa operazione è irreversibile e svuoterà immediatamente l’elenco su tutte le postazioni.
                  </p>
                </div>

                {clearModalError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {clearModalError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={clearBusy}
                    onClick={() => {
                      setClearModalError('');
                      setClearModalStep(1);
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Indietro
                  </button>
                  <button
                    type="button"
                    disabled={clearBusy}
                    onClick={closeClearModal}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    disabled={clearBusy}
                    data-testid="clear-directory-confirm-2-btn"
                    onClick={() => void handleClearStep2FinalConfirm()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-55"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {clearBusy ? 'Eliminazione...' : 'Elimina tutta la rubrica (2/2)'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
