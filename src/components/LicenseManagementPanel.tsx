import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MonitorSmartphone,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import {
  LICENSE_PLAN_OPTIONS,
  LICENSE_STATUS_META,
  computeEffectiveLicenseStatus,
  exportLicensesToCsv,
  formatLicenseDeliveryMessage,
  getLicenseDaysRemaining,
  getLicensePlanLabel,
  maskSerialKey,
} from '../../shared/license';
import { getItalianDateInputValue } from '../../shared/logic';
import type {
  LicenseGateStatus,
  LicensePlan,
  LicenseRecord,
  LicenseStatus,
} from '../../shared/types';
import { api } from '../utils/api';

interface LicenseManagementPanelProps {
  isAdmin: boolean;
  shopName?: string;
  vendorToken?: string;
  initialStatus?: LicenseGateStatus | null;
  onLicenseStatusChanged?: (status: LicenseGateStatus) => void;
}

interface LicenseFormState {
  id?: string;
  customerName: string;
  customerCompany: string;
  customerEmail: string;
  customerPhone: string;
  customerVat: string;
  plan: LicensePlan;
  maxActivations: number;
  isLifetime: boolean;
  expiresAt: string;
  notes: string;
  activateLocally: boolean;
}

function addDaysToIsoDate(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatItalianDate(iso?: string): string {
  if (!iso) return '—';
  const datePart = iso.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    const [y, m, d] = datePart.split('-');
    return `${d}/${m}/${y}`;
  }
  return iso;
}

function createEmptyForm(autoActivateLocally: boolean): LicenseFormState {
  return {
    customerName: '',
    customerCompany: '',
    customerEmail: '',
    customerPhone: '',
    customerVat: '',
    plan: 'standard',
    maxActivations: 1,
    isLifetime: false,
    expiresAt: addDaysToIsoDate(getItalianDateInputValue(new Date()), 365),
    notes: '',
    activateLocally: autoActivateLocally,
  };
}

export function LicenseManagementPanel({
  isAdmin,
  shopName = 'RiparaSoft',
  vendorToken,
  initialStatus,
  onLicenseStatusChanged,
}: LicenseManagementPanelProps) {
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [status, setStatus] = useState<LicenseGateStatus | null>(initialStatus ?? null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LicenseStatus>('all');
  const [revealActiveSerial, setRevealActiveSerial] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedBindingsId, setExpandedBindingsId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [showIntegrationGuide, setShowIntegrationGuide] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<LicenseFormState>(() => createEmptyForm(false));
  const [savingForm, setSavingForm] = useState(false);

  const todayIso = useMemo(() => getItalianDateInputValue(new Date()), []);

  const showTempNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((curr) => (curr === msg ? '' : curr));
    }, 4000);
  }, []);

  const copyText = useCallback(async (text: string, tag: string, feedback?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(tag);
      setTimeout(() => setCopiedKey((curr) => (curr === tag ? null : curr)), 2200);
      if (feedback) showTempNotice(feedback);
    } catch {
      setError('Impossibile copiare negli appunti dal browser.');
    }
  }, [showTempNotice]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (isAdmin) {
        const res = await api.listLicenses(vendorToken);
        setLicenses(res.licenses);
        setStatus(res.status);
      } else {
        const st = await api.getLicenseStatus();
        setStatus(st);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore caricamento licenze.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, vendorToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    let active = 0;
    let expiringOrExpired = 0;
    let suspendedOrRevoked = 0;
    for (const lic of licenses) {
      const eff = computeEffectiveLicenseStatus(lic, todayIso);
      if (eff === 'attivo') {
        active += 1;
        const days = getLicenseDaysRemaining(lic.expiresAt, todayIso);
        if (days !== null && days <= 30) expiringOrExpired += 1;
      } else if (eff === 'scaduto') {
        expiringOrExpired += 1;
      } else {
        suspendedOrRevoked += 1;
      }
    }
    return {
      total: licenses.length,
      active,
      expiringOrExpired,
      suspendedOrRevoked,
    };
  }, [licenses, todayIso]);

  const filteredLicenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return licenses.filter((lic) => {
      const eff = computeEffectiveLicenseStatus(lic, todayIso);
      if (statusFilter !== 'all' && eff !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        lic.serialKey,
        lic.customerName,
        lic.customerCompany || '',
        lic.customerEmail || '',
        lic.customerPhone || '',
        lic.customerVat || '',
        lic.notes || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [licenses, searchQuery, statusFilter, todayIso]);

  const openNewForm = () => {
    setError('');
    setFormState(createEmptyForm(!status?.valid));
    setFormOpen(true);
  };

  const openEditForm = (lic: LicenseRecord) => {
    setError('');
    setFormState({
      id: lic.id,
      customerName: lic.customerName,
      customerCompany: lic.customerCompany || '',
      customerEmail: lic.customerEmail || '',
      customerPhone: lic.customerPhone || '',
      customerVat: lic.customerVat || '',
      plan: lic.plan,
      maxActivations: lic.maxActivations,
      isLifetime: !lic.expiresAt,
      expiresAt: lic.expiresAt || addDaysToIsoDate(todayIso, 365),
      notes: lic.notes || '',
      activateLocally: false,
    });
    setFormOpen(true);
  };

  const handlePlanChange = (nextPlan: LicensePlan) => {
    const opt = LICENSE_PLAN_OPTIONS.find((p) => p.id === nextPlan);
    setFormState((prev) => ({
      ...prev,
      plan: nextPlan,
      maxActivations: !prev.id && opt ? opt.defaultMaxActivations : prev.maxActivations,
      isLifetime: !prev.id && nextPlan === 'trial' ? false : prev.isLifetime,
      expiresAt:
        !prev.id && nextPlan === 'trial'
          ? addDaysToIsoDate(todayIso, 30)
          : prev.expiresAt,
    }));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavingForm(true);
    try {
      const payload = {
        customerName: formState.customerName.trim(),
        customerCompany: formState.customerCompany.trim(),
        customerEmail: formState.customerEmail.trim(),
        customerPhone: formState.customerPhone.trim(),
        customerVat: formState.customerVat.trim(),
        plan: formState.plan,
        maxActivations: Math.max(1, Math.min(100, Number(formState.maxActivations) || 1)),
        expiresAt: formState.isLifetime ? '' : formState.expiresAt,
        notes: formState.notes.trim(),
      };

      if (formState.id) {
        const res = await api.updateLicense(formState.id, payload, vendorToken);
        setLicenses((prev) => prev.map((item) => (item.id === res.record.id ? res.record : item)));
        setStatus(res.status);
        onLicenseStatusChanged?.(res.status);
        setFormOpen(false);
        showTempNotice(`Licenza ${res.record.serialKey} aggiornata.`);
      } else {
        const res = await api.createLicense(
          {
            ...payload,
            activateLocally: formState.activateLocally,
          },
          vendorToken
        );
        setLicenses((prev) => [res.record, ...prev]);
        setStatus(res.status);
        onLicenseStatusChanged?.(res.status);
        setFormOpen(false);
        showTempNotice(
          formState.activateLocally && res.status.valid
            ? `Seriale ${res.record.serialKey} generato e attivato su questa postazione!`
            : `Nuovo seriale ${res.record.serialKey} generato per ${res.record.customerName}.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore salvataggio seriale.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleChangeStatus = async (
    lic: LicenseRecord,
    nextStatus: 'attivo' | 'sospeso' | 'revocato'
  ) => {
    setBusyId(lic.id);
    setError('');
    try {
      const res = await api.setLicenseStatus(lic.id, nextStatus, vendorToken);
      setLicenses((prev) => prev.map((item) => (item.id === res.record.id ? res.record : item)));
      setStatus(res.status);
      onLicenseStatusChanged?.(res.status);
      showTempNotice(
        `Seriale ${lic.serialKey} impostato su "${LICENSE_STATUS_META[nextStatus].label}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore modifica stato licenza.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnbind = async (lic: LicenseRecord, installationId?: string) => {
    setBusyId(lic.id);
    setError('');
    try {
      const res = await api.unbindLicenseInstallations(lic.id, installationId, vendorToken);
      setLicenses((prev) => prev.map((item) => (item.id === res.record.id ? res.record : item)));
      setStatus(res.status);
      onLicenseStatusChanged?.(res.status);
      showTempNotice(
        installationId
          ? 'Postazione sganciata dal seriale.'
          : 'Tutte le postazioni sono state sganciate dal seriale.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore sgancio postazioni.');
    } finally {
      setBusyId(null);
    }
  };

  const handleActivateHere = async (lic: LicenseRecord) => {
    setBusyId(lic.id);
    setError('');
    try {
      const nextStatus = await api.activateLicense(lic.serialKey);
      setStatus(nextStatus);
      onLicenseStatusChanged?.(nextStatus);
      await loadData();
      showTempNotice(`Seriale ${lic.serialKey} attivato su questa postazione.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossibile attivare il seriale su questa postazione.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (lic: LicenseRecord) => {
    setBusyId(lic.id);
    setError('');
    try {
      const res = await api.deleteLicense(lic.id, vendorToken);
      setLicenses((prev) => prev.filter((item) => item.id !== lic.id));
      setConfirmDeleteId(null);
      setStatus(res.status);
      onLicenseStatusChanged?.(res.status);
      showTempNotice(`Seriale ${lic.serialKey} eliminato dal registro.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore eliminazione licenza.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeactivateLocal = async () => {
    setBusyId('__deactivate__');
    setError('');
    try {
      const nextStatus = await api.deactivateLicense(
        { unbindThisInstallation: true },
        vendorToken
      );
      setConfirmDeactivate(false);
      setStatus(nextStatus);
      onLicenseStatusChanged?.(nextStatus);
      if (isAdmin) {
        const refreshed = await api.listLicenses(vendorToken);
        setLicenses(refreshed.licenses);
      }
      showTempNotice('Licenza disattivata su questa postazione.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore disattivazione licenza.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = exportLicensesToCsv(filteredLicenses, todayIso);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `registro-seriali-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showTempNotice(`Esportati ${filteredLicenses.length} seriali in formato CSV.`);
  };

  const activeDaysRemaining = status?.license?.expiresAt
    ? getLicenseDaysRemaining(status.license.expiresAt, todayIso)
    : null;

  return (
    <div className="space-y-5">
      {/* Current Installation License Status Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                status?.valid
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              }`}
            >
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Licenza di questa installazione
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    status?.valid
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      status?.valid ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  {status?.valid ? 'Licenza Attiva' : 'Non Attivata / Bloccata'}
                </span>
                {status?.remoteServerConfigured && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
                    <Server className="h-3 w-3" aria-hidden="true" />
                    Verifica su server centrale
                  </span>
                )}
              </div>

              {status?.license ? (
                <div className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">Seriale:</span>
                    <code className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {revealActiveSerial
                        ? status.license.serialKey
                        : maskSerialKey(status.license.serialKey)}
                    </code>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setRevealActiveSerial((v) => !v)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                        title={revealActiveSerial ? 'Nascondi seriale' : 'Mostra seriale completo'}
                      >
                        {revealActiveSerial ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400">Intestatario:</span>{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {status.license.customerName}
                    </span>
                    {status.license.customerCompany ? ` (${status.license.customerCompany})` : ''}
                  </div>
                  <div>
                    <span className="text-slate-400">Piano:</span>{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {getLicensePlanLabel(status.license.plan)}
                    </span>{' '}
                    <span className="text-slate-400">
                      ({status.license.activeInstallations}/{status.license.maxActivations} postazioni)
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Scadenza:</span>{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {status.license.expiresAt
                        ? `${formatItalianDate(status.license.expiresAt)}${
                            activeDaysRemaining !== null
                              ? activeDaysRemaining >= 0
                                ? ` (${activeDaysRemaining} gg rimasti)`
                                : ' (scaduta)'
                              : ''
                          }`
                        : 'Licenza a vita'}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {status?.message || 'Nessun codice seriale attivo su questa postazione.'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status?.installationId && (
              <button
                type="button"
                onClick={() =>
                  copyText(
                    status.installationId,
                    'inst_id',
                    'ID postazione copiato negli appunti.'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Copia ID univoco di questa postazione"
              >
                {copiedKey === 'inst_id' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>ID: {status.installationId.slice(0, 14)}…</span>
              </button>
            )}

            {isAdmin && status?.hasActiveSerial && !confirmDeactivate && (
              <button
                type="button"
                onClick={() => setConfirmDeactivate(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>Disattiva su questa postazione</span>
              </button>
            )}
          </div>
        </div>

        {confirmDeactivate && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200">
            <span>
              Disattivando la licenza l’app richiederà nuovamente un codice seriale valido per accedere. Confermi?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeactivate(false)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200"
              >
                Annulla
              </button>
              <button
                type="button"
                disabled={busyId === '__deactivate__'}
                onClick={handleDeactivateLocal}
                className="rounded-md bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {busyId === '__deactivate__' ? 'Disattivazione...' : 'Conferma disattivazione'}
              </button>
            </div>
          </div>
        )}
      </div>

      {!isAdmin && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 text-xs text-slate-600 dark:text-slate-300">
          La generazione e la gestione commerciale dei seriali clienti sono riservate agli account <strong>Amministratore</strong>.
        </div>
      )}

      {isAdmin && (
        <>
          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError('')} aria-label="Chiudi errore">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* KPI Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Seriali Emessi
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {stats.total}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5">
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                Licenze Attive
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {stats.active}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 p-3.5">
              <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                In scadenza / Scadute
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">
                {stats.expiringOrExpired}
              </div>
            </div>
            <div className="rounded-xl border border-red-200/80 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-3.5">
              <div className="text-[11px] font-medium text-red-700 dark:text-red-300">
                Sospese / Revocate
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-red-700 dark:text-red-300">
                {stats.suspendedOrRevoked}
              </div>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[220px]">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca seriale, cliente, azienda, email, P.IVA..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | LicenseStatus)}
                aria-label="Filtra licenze per stato"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 focus:border-[var(--app-accent)] focus:outline-none"
              >
                <option value="all">Tutti gli stati</option>
                <option value="attivo">Attive</option>
                <option value="sospeso">Sospese</option>
                <option value="revocato">Revocate</option>
                <option value="scaduto">Scadute</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                title="Aggiorna elenco"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Aggiorna</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredLicenses.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Esporta CSV</span>
              </button>
              <button
                type="button"
                onClick={openNewForm}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Genera nuovo seriale</span>
              </button>
            </div>
          </div>

          {/* Create / Edit Form */}
          {formOpen && (
            <form
              onSubmit={handleSaveForm}
              className="rounded-xl border border-[var(--app-accent)]/40 bg-slate-50/70 dark:bg-slate-900/90 p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[var(--app-accent)]" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {formState.id
                      ? 'Modifica licenza e dati utente'
                      : 'Emetti nuovo codice seriale associato ad un utente'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nome e Cognome Utente *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.customerName}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customerName: e.target.value }))
                    }
                    placeholder="es. Marco Rossi"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Azienda / Negozio
                  </label>
                  <input
                    type="text"
                    value={formState.customerCompany}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customerCompany: e.target.value }))
                    }
                    placeholder="es. Rossi Phone Repair Srl"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email Cliente
                  </label>
                  <input
                    type="email"
                    data-preserve-case="true"
                    value={formState.customerEmail}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customerEmail: e.target.value }))
                    }
                    placeholder="cliente@azienda.it"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Telefono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={formState.customerPhone}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customerPhone: e.target.value }))
                    }
                    placeholder="+39 333 1234567"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Partita IVA / Codice Fiscale
                  </label>
                  <input
                    type="text"
                    data-preserve-case="true"
                    value={formState.customerVat}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, customerVat: e.target.value }))
                    }
                    placeholder="IT01234567890"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Piano Licenza
                    </label>
                    <select
                      value={formState.plan}
                      onChange={(e) => handlePlanChange(e.target.value as LicensePlan)}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                    >
                      {LICENSE_PLAN_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Postazioni Max
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={formState.maxActivations}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          maxActivations: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Expiry controls */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formState.isLifetime}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, isLifetime: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-slate-300 text-[var(--app-accent)] focus:ring-[var(--app-accent)]"
                    />
                    <span>Licenza a vita (nessuna data di scadenza)</span>
                  </label>

                  {!formState.isLifetime && (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={formState.expiresAt}
                        onChange={(e) =>
                          setFormState((p) => ({ ...p, expiresAt: e.target.value }))
                        }
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({
                            ...p,
                            expiresAt: addDaysToIsoDate(todayIso, 30),
                          }))
                        }
                        className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        +30 gg
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({
                            ...p,
                            expiresAt: addDaysToIsoDate(todayIso, 365),
                          }))
                        }
                        className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        +1 anno
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((p) => ({
                            ...p,
                            expiresAt: addDaysToIsoDate(todayIso, 730),
                          }))
                        }
                        className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        +2 anni
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Note vendita / contratto / fatturazione
                </label>
                <textarea
                  rows={2}
                  value={formState.notes}
                  onChange={(e) => setFormState((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="es. Vendita licenza annuale fattura n. 14/2026, rinnovo automatico..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                />
              </div>

              {!formState.id && (
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.activateLocally}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, activateLocally: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-[var(--app-accent)] focus:ring-[var(--app-accent)]"
                  />
                  <span>Attiva immediatamente il seriale generato anche su questa postazione</span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>
                    {savingForm
                      ? 'Salvataggio...'
                      : formState.id
                        ? 'Salva modifiche'
                        : 'Genera Seriale Firmato'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Registry List */}
          <div className="space-y-2.5">
            {loading && licenses.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
                Caricamento registro seriali...
              </div>
            ) : filteredLicenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 p-8 text-center">
                <KeyRound className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {licenses.length === 0
                    ? 'Nessun codice seriale emesso'
                    : 'Nessun seriale trovato con i filtri selezionati'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {licenses.length === 0
                    ? 'Crea il primo seriale associato ad un cliente per abilitare l’accesso al gestionale o gestire le vendite.'
                    : 'Prova a modificare la ricerca o il filtro stato.'}
                </p>
                {licenses.length === 0 && (
                  <button
                    type="button"
                    onClick={openNewForm}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Genera il primo seriale</span>
                  </button>
                )}
              </div>
            ) : (
              filteredLicenses.map((lic) => {
                const effStatus = computeEffectiveLicenseStatus(lic, todayIso);
                const statusMeta = LICENSE_STATUS_META[effStatus];
                const planMeta = LICENSE_PLAN_OPTIONS.find((p) => p.id === lic.plan);
                const daysLeft = getLicenseDaysRemaining(lic.expiresAt, todayIso);
                const isActiveHere =
                  status?.valid && status.license?.serialKey === lic.serialKey;
                const isExpanded = expandedBindingsId === lic.id;
                const isBusy = busyId === lic.id;

                return (
                  <div
                    key={lic.id}
                    className={`rounded-xl border bg-white dark:bg-slate-900 p-4 transition-colors ${
                      isActiveHere
                        ? 'border-emerald-300 dark:border-emerald-800/80 ring-1 ring-emerald-500/15'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      {/* Left: serial + badges + buyer info */}
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <code className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-slate-900 dark:text-slate-100">
                            {lic.serialKey}
                          </code>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {statusMeta.label}
                          </span>
                          {planMeta && (
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${planMeta.badgeClass}`}
                            >
                              {planMeta.label}
                            </span>
                          )}
                          {isActiveHere && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Check className="h-3 w-3" />
                              Attivo su questo PC
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {lic.customerName}
                          </span>
                          {lic.customerCompany && (
                            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                              <Building2 className="h-3.5 w-3.5 text-slate-400" />
                              {lic.customerCompany}
                            </span>
                          )}
                          {lic.customerEmail && (
                            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                              <Mail className="h-3.5 w-3.5 text-slate-400" />
                              {lic.customerEmail}
                            </span>
                          )}
                          {lic.customerPhone && (
                            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                              <Phone className="h-3.5 w-3.5 text-slate-400" />
                              {lic.customerPhone}
                            </span>
                          )}
                          {lic.customerVat && (
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              P.IVA/CF: {lic.customerVat}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Emesso il {formatItalianDate(lic.issuedAt)}</span>
                          <span>
                            Scadenza:{' '}
                            <strong
                              className={
                                daysLeft !== null && daysLeft <= 15
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }
                            >
                              {lic.expiresAt
                                ? `${formatItalianDate(lic.expiresAt)}${
                                    daysLeft !== null
                                      ? daysLeft >= 0
                                        ? ` (${daysLeft} gg)`
                                        : ' (scaduta)'
                                      : ''
                                  }`
                                : 'A vita'}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBindingsId((curr) => (curr === lic.id ? null : lic.id))
                            }
                            className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300 hover:text-[var(--app-accent)]"
                          >
                            <MonitorSmartphone className="h-3.5 w-3.5" />
                            <span>
                              Postazioni: {lic.boundInstallations.length}/{lic.maxActivations}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
                        </div>

                        {lic.notes && (
                          <p className="text-[11px] italic text-slate-500 dark:text-slate-400">
                            {lic.notes}
                          </p>
                        )}
                      </div>

                      {/* Right: action buttons */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              lic.serialKey,
                              `ser_${lic.id}`,
                              `Seriale ${lic.serialKey} copiato.`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                          title="Copia solo il codice seriale"
                        >
                          {copiedKey === `ser_${lic.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>Copia</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              formatLicenseDeliveryMessage(lic, shopName),
                              `msg_${lic.id}`,
                              'Messaggio di consegna licenza copiato (pronto per WhatsApp/Email).'
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                          title="Copia messaggio di consegna licenza per il cliente"
                        >
                          {copiedKey === `msg_${lic.id}` ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          <span>Consegna</span>
                        </button>

                        {!isActiveHere && effStatus === 'attivo' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleActivateHere(lic)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 disabled:opacity-50"
                            title="Attiva questo seriale su questa postazione"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Attiva qui</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditForm(lic)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Modifica intestatario, scadenza o postazioni"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>

                        {effStatus === 'attivo' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleChangeStatus(lic, 'sospeso')}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-800 px-2 py-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            title="Sospendi temporaneamente licenza"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleChangeStatus(lic, 'attivo')}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 px-2 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                            title="Riattiva licenza"
                          >
                            <PlayCircle className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {effStatus !== 'revocato' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleChangeStatus(lic, 'revocato')}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/60 px-2 py-1.5 text-[11px] font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                            title="Revoca licenza"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {confirmDeleteId === lic.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDelete(lic)}
                              className="rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-700"
                            >
                              Conferma
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-[11px] text-slate-600 dark:text-slate-300"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(lic.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                            title="Elimina seriale dal registro"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Expandable Bound Installations Drawer */}
                    {isExpanded && (
                      <div className="mt-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            Postazioni associate ({lic.boundInstallations.length}/{lic.maxActivations})
                          </span>
                          {lic.boundInstallations.length > 0 && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUnbind(lic)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline"
                            >
                              <Unlink className="h-3 w-3" />
                              <span>Sgancia tutte</span>
                            </button>
                          )}
                        </div>
                        {lic.boundInstallations.length === 0 ? (
                          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            Nessuna postazione ancora attivata con questo seriale.
                          </p>
                        ) : (
                          <div className="mt-2 space-y-1.5">
                            {lic.boundInstallations.map((binding) => (
                              <div
                                key={binding.installationId}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                                    {binding.label || 'Postazione'}
                                  </span>{' '}
                                  <code className="font-mono text-[10px] text-slate-500">
                                    ({binding.installationId})
                                  </code>
                                  <div className="text-[10px] text-slate-400">
                                    Attivata: {formatItalianDate(binding.activatedAt)} • Ultima verifica:{' '}
                                    {formatItalianDate(binding.lastSeenAt)}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUnbind(lic, binding.installationId)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                                >
                                  <Unlink className="h-3 w-3" />
                                  <span>Sgancia</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Commercial Distribution / Central License Server Info */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => setShowIntegrationGuide((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <span className="inline-flex items-center gap-2">
                <Server className="h-4 w-4 text-[var(--app-accent)]" />
                <span>Distribuzione commerciale e Server Licenze remoto</span>
              </span>
              {showIntegrationGuide ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>
            {showIntegrationGuide && (
              <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-2">
                <p>
                  Questa installazione funge già da <strong>Server Licenze centrale</strong>: ogni seriale emesso in questa schermata è firmato crittograficamente e verificabile da copie vendute dell’app.
                </p>
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 font-mono text-[11px] space-y-1 text-slate-700 dark:text-slate-300">
                  <div>• Endpoint attivazione copie vendute: <strong>POST /api/licenses/activate</strong></div>
                  <div>• Endpoint verifica periodica copie vendute: <strong>POST /api/licenses/verify</strong></div>
                  <div>• Sulle copie distribuite ai clienti imposta nel file <strong>.env</strong>:</div>
                  <div className="pl-3 text-emerald-700 dark:text-emerald-400">
                    LICENSE_SERVER_URL=https://tuo-dominio-licenze.it
                  </div>
                  <div>• Sul tuo server venditore imposta (consigliato):</div>
                  <div className="pl-3 text-sky-700 dark:text-sky-400">
                    LICENSE_SIGNING_SECRET=... &nbsp;|&nbsp; LICENSE_SUPERUSER_USERNAME=superuser &nbsp;|&nbsp; LICENSE_SUPERUSER_PASSWORD=...
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Se sospendi, revochi o fai scadere un seriale da questa console, la copia del cliente si bloccherà automaticamente alla verifica successiva e tornerà alla schermata di attivazione.
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
