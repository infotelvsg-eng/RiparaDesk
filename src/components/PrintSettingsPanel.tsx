import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Loader2,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_PRINT_SETTINGS,
  PRINT_PROFILE_META,
  normalizePrintSettings,
} from '../../shared/logic';
import type {
  PrintOrientation,
  PrintPaperFormat,
  PrintProfileConfig,
  PrintProfileKey,
  PrintSettingsConfig,
  SystemPrintersResponse,
} from '../../shared/types';
import { api } from '../utils/api';

interface PrintSettingsPanelProps {
  printSettings?: PrintSettingsConfig;
  saving: boolean;
  onSavePrintSettings: (next: PrintSettingsConfig) => Promise<void>;
}

const QUICK_KEYS: PrintProfileKey[] = ['quickAcceptance', 'quickDelivery'];
const REPAIR_KEYS: PrintProfileKey[] = ['repairAcceptance', 'repairDelivery'];

export function PrintSettingsPanel({
  printSettings,
  saving,
  onSavePrintSettings,
}: PrintSettingsPanelProps) {
  const [draft, setDraft] = useState<PrintSettingsConfig>(() =>
    normalizePrintSettings(printSettings)
  );
  const [printersInfo, setPrintersInfo] = useState<SystemPrintersResponse | null>(null);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [printersError, setPrintersError] = useState('');
  const [testingKey, setTestingKey] = useState<PrintProfileKey | null>(null);
  const [testFeedback, setTestFeedback] = useState<
    Partial<Record<PrintProfileKey, { ok: boolean; message: string }>>
  >({});

  useEffect(() => {
    setDraft(normalizePrintSettings(printSettings));
  }, [printSettings]);

  const loadPrinters = useCallback(async () => {
    setLoadingPrinters(true);
    setPrintersError('');
    try {
      const res = await api.getSystemPrinters();
      setPrintersInfo(res);
    } catch (err) {
      setPrintersError(
        err instanceof Error ? err.message : 'Impossibile interrogare le stampanti di sistema.'
      );
    } finally {
      setLoadingPrinters(false);
    }
  }, []);

  useEffect(() => {
    void loadPrinters();
  }, [loadPrinters]);

  const updateProfile = (key: PrintProfileKey, patch: Partial<PrintProfileConfig>) => {
    setDraft((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
  };

  const handleChangePaperFormat = (key: PrintProfileKey, nextFormat: PrintPaperFormat) => {
    const current = draft[key];
    if (current.paperFormat === nextFormat) return;
    updateProfile(key, {
      paperFormat: nextFormat,
      orientation: nextFormat === 'thermal80mm' ? 'portrait' : current.orientation,
      marginMm: nextFormat === 'thermal80mm' ? 1.5 : 8,
      autoCut: nextFormat === 'thermal80mm',
    });
  };

  const handleTestPrint = async (key: PrintProfileKey) => {
    setTestingKey(key);
    setTestFeedback((prev) => ({ ...prev, [key]: undefined }));
    try {
      const profile = draft[key];
      const res = await api.printTestPage({ profileKey: key, profile });
      setTestFeedback((prev) => ({
        ...prev,
        [key]: {
          ok: res.printedDirectly,
          message: res.message,
        },
      }));
    } catch (err) {
      setTestFeedback((prev) => ({
        ...prev,
        [key]: {
          ok: false,
          message:
            err instanceof Error ? err.message : 'Errore durante la stampa della pagina di prova.',
        },
      }));
    } finally {
      setTestingKey(null);
    }
  };

  const handleResetDefaults = () => {
    setDraft(normalizePrintSettings(DEFAULT_PRINT_SETTINGS));
    setTestFeedback({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePrintSettings(draft);
    setDraft(cleaned);
    await onSavePrintSettings(cleaned);
  };

  const detectedPrinters = printersInfo?.printers ?? [];

  const renderProfileCard = (key: PrintProfileKey) => {
    const meta = PRINT_PROFILE_META[key];
    const cfg = draft[key];
    const isThermal = cfg.paperFormat === 'thermal80mm';
    const hasUnlistedSavedPrinter =
      Boolean(cfg.printerName) && !detectedPrinters.some((p) => p.name === cfg.printerName);
    const selectValue = cfg.printerName || '';
    const feedbackItem = testFeedback[key];

    return (
      <div
        key={key}
        data-testid={`print-profile-card-${key}`}
        className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-4"
      >
        {/* Card header + Direct print switch */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 dark:border-slate-700/80 pb-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[var(--app-accent)]">
                {meta.mode === 'accettazione' ? (
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
              <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {meta.title}
              </h5>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {meta.description}
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 select-none">
            <input
              type="checkbox"
              data-testid={`print-direct-toggle-${key}`}
              checked={cfg.directPrintEnabled}
              onChange={(e) => updateProfile(key, { directPrintEnabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[var(--app-accent)] focus:ring-[var(--app-accent)]"
            />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
              Stampa diretta
            </span>
          </label>
        </div>

        {/* Printer selection */}
        <div className="space-y-1.5">
          <label
            htmlFor={`printer-select-${key}`}
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Stampante assegnata
          </label>
          <select
            id={`printer-select-${key}`}
            data-testid={`printer-select-${key}`}
            value={selectValue}
            onFocus={() => {
              if (detectedPrinters.length === 0 && !loadingPrinters) {
                void loadPrinters();
              }
            }}
            onChange={(e) => {
              updateProfile(key, { printerName: e.target.value });
            }}
            className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
          >
            <option value="">
              {printersInfo?.defaultPrinter
                ? `Predefinita di sistema (${printersInfo.defaultPrinter})`
                : 'Predefinita di sistema'}
            </option>
            {detectedPrinters.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
                {p.isDefault ? ' (Predefinita)' : ''} · {p.status}
              </option>
            ))}
            {hasUnlistedSavedPrinter && (
              <option value={cfg.printerName}>
                {cfg.printerName} (Non rilevata al momento)
              </option>
            )}
          </select>
        </div>

        {/* Paper format + Copies + Margins */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Formato carta
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
              <button
                type="button"
                data-testid={`paper-a4-${key}`}
                onClick={() => handleChangePaperFormat(key, 'a4')}
                className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                  !isThermal
                    ? 'bg-[var(--app-accent)] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Foglio A4
              </button>
              <button
                type="button"
                data-testid={`paper-80mm-${key}`}
                onClick={() => handleChangePaperFormat(key, 'thermal80mm')}
                className={`rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                  isThermal
                    ? 'bg-[var(--app-accent)] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                Rotolo 80mm
              </button>
            </div>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor={`copies-${key}`}
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Copie
            </label>
            <input
              id={`copies-${key}`}
              data-testid={`copies-input-${key}`}
              type="number"
              min={1}
              max={10}
              value={cfg.copies}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                updateProfile(key, {
                  copies: Number.isFinite(n) ? Math.min(10, Math.max(1, n)) : 1,
                });
              }}
              className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor={`margin-${key}`}
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Margini (mm)
            </label>
            <input
              id={`margin-${key}`}
              data-testid={`margin-input-${key}`}
              type="number"
              min={0}
              max={isThermal ? 10 : 25}
              step={0.5}
              value={cfg.marginMm}
              onChange={(e) => {
                const n = Number.parseFloat(e.target.value);
                const maxM = isThermal ? 10 : 25;
                updateProfile(key, {
                  marginMm: Number.isFinite(n) ? Math.min(maxM, Math.max(0, n)) : 0,
                });
              }}
              className="h-9 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
            />
          </div>
        </div>

        {/* Orientation (A4) & Layout Checkboxes */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-0.5">
          {!isThermal && (
            <div className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Orientamento:
              </span>
              <select
                aria-label={`Orientamento ${meta.title}`}
                value={cfg.orientation}
                onChange={(e) =>
                  updateProfile(key, { orientation: e.target.value as PrintOrientation })
                }
                className="h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[11px] font-semibold text-slate-800 dark:text-slate-100"
              >
                <option value="portrait">Verticale</option>
                <option value="landscape">Orizzontale</option>
              </select>
            </div>
          )}

          {!isThermal ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={cfg.autoFitSinglePage}
                onChange={(e) => updateProfile(key, { autoFitSinglePage: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--app-accent)]"
              />
              <span>Adatta su 1 pagina A4</span>
            </label>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={cfg.autoCut}
                onChange={(e) => updateProfile(key, { autoCut: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--app-accent)]"
              />
              <span>Taglio carta automatico</span>
            </label>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={cfg.includeConditions}
              onChange={(e) => updateProfile(key, { includeConditions: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-[var(--app-accent)]"
            />
            <span>Includi clausole ricevuta</span>
          </label>
        </div>

        {/* Direct print explanation + Test print button */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-700/80 pt-3">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {cfg.directPrintEnabled
              ? 'Al clic su Stampa invia subito alla stampante senza finestra di dialogo.'
              : 'Al clic su Stampa apre prima l’anteprima con queste impostazioni.'}
          </span>

          <button
            type="button"
            data-testid={`print-test-btn-${key}`}
            disabled={testingKey !== null}
            onClick={() => void handleTestPrint(key)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            {testingKey === key ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Printer className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
            )}
            <span>Stampa prova</span>
          </button>
        </div>

        {feedbackItem && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${
              feedbackItem.ok
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
            }`}
          >
            {feedbackItem.ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{feedbackItem.message}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      role="tabpanel"
      aria-label="Impostazioni di stampa"
      data-testid="print-settings-panel"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
            <Printer className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Impostazioni di stampa
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Seleziona e configura stampanti, formato carta e stampa diretta per ogni ricevuta senza aprire la finestra di dialogo.
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="refresh-printers-btn"
          disabled={loadingPrinters}
          onClick={() => void loadPrinters()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingPrinters ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Rileva stampanti</span>
        </button>
      </div>

      {/* System printers discovery banner */}
      <div className="mt-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs">
        {loadingPrinters && !printersInfo ? (
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>Ricerca delle stampanti collegate al sistema in corso...</span>
          </div>
        ) : printersError ? (
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{printersError}</span>
          </div>
        ) : printersInfo && printersInfo.printers.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {printersInfo.printers.length}{' '}
                {printersInfo.printers.length === 1
                  ? 'stampante rilevata'
                  : 'stampanti rilevate'}{' '}
                sul sistema
                {printersInfo.defaultPrinter
                  ? ` · Predefinita: ${printersInfo.defaultPrinter}`
                  : ''}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Stampa diretta senza finestra di dialogo pronta
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>
              {printersInfo?.note ||
                'Nessuna stampante installata rilevata su questo server. Collega una stampante al PC/server locale e clicca su "Rileva stampanti" per sceglierla dal menu.'}
            </span>
          </div>
        )}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-6">
        {/* Group 1: Riparazione veloce */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Riparazione veloce
            </h4>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {QUICK_KEYS.map((key) => renderProfileCard(key))}
          </div>
        </div>

        {/* Group 2: Scheda di riparazione */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Scheda di riparazione
            </h4>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {REPAIR_KEYS.map((key) => renderProfileCard(key))}
          </div>
        </div>

        {/* Bottom Save / Reset Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ripristina predefiniti</span>
          </button>

          <button
            type="submit"
            data-testid="save-print-settings-btn"
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Salva impostazioni di stampa</span>
          </button>
        </div>
      </form>
    </section>
  );
}
