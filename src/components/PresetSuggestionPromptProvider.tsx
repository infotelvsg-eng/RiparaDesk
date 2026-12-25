import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ListPlus, X } from 'lucide-react';
import {
  normalizeDeviceBrands,
  normalizeDeviceModels,
  normalizeDeviceTypes,
  normalizeHiddenDeviceBrands,
  normalizeHiddenDeviceTypes,
  normalizeHiddenQuickFaults,
  normalizeHiddenRepairPartPresets,
  normalizeHiddenSpareCategories,
  normalizeHiddenSpareQualities,
  normalizeQuickFaults,
  normalizeRepairPartPresets,
  normalizeSpareCategories,
  normalizeSpareQualities,
} from '../../shared/logic';
import type { ShopSettings } from '../../shared/types';

export type PresetListKey =
  | 'deviceTypes'
  | 'deviceBrands'
  | 'deviceModels'
  | 'quickFaults'
  | 'repairPartPresets'
  | 'spareCategories'
  | 'spareQualities';

interface PresetMeta {
  listLabel: string;
  uppercase: boolean;
}

const PRESET_META: Record<PresetListKey, PresetMeta> = {
  deviceTypes: { listLabel: 'Tipologie dispositivo', uppercase: true },
  deviceBrands: { listLabel: 'Marche', uppercase: true },
  deviceModels: { listLabel: 'Modelli', uppercase: false },
  quickFaults: { listLabel: 'Guasti rapidi', uppercase: true },
  repairPartPresets: { listLabel: 'Ricambi e interventi', uppercase: true },
  spareCategories: { listLabel: 'Tipologie ricambio', uppercase: true },
  spareQualities: { listLabel: 'Qualità ricambi', uppercase: true },
};

export interface PromptAddPresetOptions {
  key: PresetListKey;
  value: string;
  existingSuggestions?: string[];
  onAdded?: (savedValue: string) => void;
}

export interface PromptAddPresetSegmentsOptions {
  key: PresetListKey;
  text: string;
  existingSuggestions?: string[];
}

interface PendingPromptItem {
  id: string;
  key: PresetListKey;
  listLabel: string;
  displayValue: string;
  compareKey: string;
  onAdded?: (savedValue: string) => void;
}

interface PresetSuggestionPromptContextValue {
  promptAddPresetIfMissing: (options: PromptAddPresetOptions) => void;
  promptAddPresetSegmentsIfMissing: (options: PromptAddPresetSegmentsOptions) => void;
}

const NOOP_CONTEXT: PresetSuggestionPromptContextValue = {
  promptAddPresetIfMissing: () => {},
  promptAddPresetSegmentsIfMissing: () => {},
};

const PresetSuggestionPromptContext =
  createContext<PresetSuggestionPromptContextValue>(NOOP_CONTEXT);

export function usePresetSuggestionPrompt(): PresetSuggestionPromptContextValue {
  return useContext(PresetSuggestionPromptContext);
}

function getSavedListForKey(settings: ShopSettings, key: PresetListKey): string[] {
  switch (key) {
    case 'deviceTypes':
      return normalizeDeviceTypes(settings.deviceTypes);
    case 'deviceBrands':
      return normalizeDeviceBrands(settings.deviceBrands);
    case 'deviceModels':
      return normalizeDeviceModels(settings.deviceModels);
    case 'quickFaults':
      return normalizeQuickFaults(settings.quickFaults);
    case 'repairPartPresets':
      return normalizeRepairPartPresets(settings.repairPartPresets);
    case 'spareCategories':
      return normalizeSpareCategories(settings.spareCategories);
    case 'spareQualities':
      return normalizeSpareQualities(settings.spareQualities);
  }
}

function buildUpdatedSettingsForPreset(
  settings: ShopSettings,
  key: PresetListKey,
  displayValue: string
): ShopSettings {
  const existing = getSavedListForKey(settings, key);
  const meta = PRESET_META[key];
  const alreadyPresent = existing.some((item) =>
    meta.uppercase
      ? item.toLocaleUpperCase('it-IT') === displayValue.toLocaleUpperCase('it-IT')
      : item.toLocaleLowerCase('it-IT') === displayValue.toLocaleLowerCase('it-IT')
  );
  const nextList = alreadyPresent ? existing : [...existing, displayValue];

  switch (key) {
    case 'deviceTypes': {
      const hidden = normalizeHiddenDeviceTypes(settings.hiddenDeviceTypes, existing).filter(
        (item) => item !== displayValue
      );
      return { ...settings, deviceTypes: nextList, hiddenDeviceTypes: hidden };
    }
    case 'deviceBrands': {
      const hidden = normalizeHiddenDeviceBrands(settings.hiddenDeviceBrands, existing).filter(
        (item) => item !== displayValue
      );
      return { ...settings, deviceBrands: nextList, hiddenDeviceBrands: hidden };
    }
    case 'deviceModels': {
      return { ...settings, deviceModels: nextList };
    }
    case 'quickFaults': {
      const hidden = normalizeHiddenQuickFaults(settings.hiddenQuickFaults, existing).filter(
        (item) => item !== displayValue
      );
      return { ...settings, quickFaults: nextList, hiddenQuickFaults: hidden };
    }
    case 'repairPartPresets': {
      const hidden = normalizeHiddenRepairPartPresets(
        settings.hiddenRepairPartPresets,
        existing
      ).filter((item) => item !== displayValue);
      return { ...settings, repairPartPresets: nextList, hiddenRepairPartPresets: hidden };
    }
    case 'spareCategories': {
      const hidden = normalizeHiddenSpareCategories(
        settings.hiddenSpareCategories,
        existing
      ).filter((item) => item !== displayValue);
      return { ...settings, spareCategories: nextList, hiddenSpareCategories: hidden };
    }
    case 'spareQualities': {
      const hidden = normalizeHiddenSpareQualities(settings.hiddenSpareQualities, existing).filter(
        (item) => item !== displayValue
      );
      return { ...settings, spareQualities: nextList, hiddenSpareQualities: hidden };
    }
  }
}

interface PresetSuggestionPromptProviderProps {
  settings: ShopSettings;
  onSaveSettings: (next: ShopSettings) => Promise<void>;
  children: ReactNode;
}

export function PresetSuggestionPromptProvider({
  settings,
  onSaveSettings,
  children,
}: PresetSuggestionPromptProviderProps) {
  const [queue, setQueue] = useState<PendingPromptItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const settingsRef = useRef<ShopSettings>(settings);
  settingsRef.current = settings;

  const onSaveSettingsRef = useRef(onSaveSettings);
  onSaveSettingsRef.current = onSaveSettings;

  // Track declined entries for the current session so the user isn't repeatedly asked for the same text
  const declinedRef = useRef<Set<string>>(new Set());
  const queuedKeysRef = useRef<Set<string>>(new Set());

  const currentPrompt = queue[0] ?? null;

  const promptAddPresetIfMissing = useCallback((options: PromptAddPresetOptions) => {
    const clean = (options.value || '').trim().replace(/\s+/g, ' ');
    if (!clean) return;

    const meta = PRESET_META[options.key];
    const displayValue = meta.uppercase ? clean.toLocaleUpperCase('it-IT') : clean;
    const compareKey = clean.toLocaleLowerCase('it-IT');
    const sessionKey = `${options.key}::${compareKey}`;

    if (declinedRef.current.has(sessionKey)) return;
    if (queuedKeysRef.current.has(sessionKey)) return;

    const savedList = getSavedListForKey(settingsRef.current, options.key);
    const existsInSaved = savedList.some(
      (item) => item.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it-IT') === compareKey
    );
    if (existsInSaved) return;

    if (Array.isArray(options.existingSuggestions) && options.existingSuggestions.length > 0) {
      const existsInSuggestions = options.existingSuggestions.some(
        (item) => item.trim().replace(/\s+/g, ' ').toLocaleLowerCase('it-IT') === compareKey
      );
      if (existsInSuggestions) return;
    }

    queuedKeysRef.current.add(sessionKey);
    const item: PendingPromptItem = {
      id: `${sessionKey}:${Date.now()}`,
      key: options.key,
      listLabel: meta.listLabel,
      displayValue,
      compareKey,
      onAdded: options.onAdded,
    };
    setQueue((prev) => [...prev, item]);
  }, []);

  const promptAddPresetSegmentsIfMissing = useCallback(
    (options: PromptAddPresetSegmentsOptions) => {
      const segments = (options.text || '')
        .split(/[,\n]+/)
        .map((part) => part.trim().replace(/\s+/g, ' '))
        .filter(Boolean);
      for (const seg of segments) {
        promptAddPresetIfMissing({
          key: options.key,
          value: seg,
          existingSuggestions: options.existingSuggestions,
        });
      }
    },
    [promptAddPresetIfMissing]
  );

  const dismissCurrent = useCallback(
    (rememberDeclined: boolean) => {
      if (!currentPrompt || saving) return;
      const sessionKey = `${currentPrompt.key}::${currentPrompt.compareKey}`;
      if (rememberDeclined) {
        declinedRef.current.add(sessionKey);
      }
      queuedKeysRef.current.delete(sessionKey);
      setSaveError('');
      setQueue((prev) => prev.slice(1));
    },
    [currentPrompt, saving]
  );

  const confirmCurrent = useCallback(async () => {
    if (!currentPrompt || saving) return;
    setSaving(true);
    setSaveError('');
    const sessionKey = `${currentPrompt.key}::${currentPrompt.compareKey}`;
    try {
      const nextSettings = buildUpdatedSettingsForPreset(
        settingsRef.current,
        currentPrompt.key,
        currentPrompt.displayValue
      );
      settingsRef.current = nextSettings;
      await onSaveSettingsRef.current(nextSettings);
      currentPrompt.onAdded?.(currentPrompt.displayValue);
      queuedKeysRef.current.delete(sessionKey);
      setQueue((prev) => prev.slice(1));
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Impossibile aggiungere la voce all'elenco. Riprova."
      );
    } finally {
      setSaving(false);
    }
  }, [currentPrompt, saving]);

  useEffect(() => {
    if (!currentPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        dismissCurrent(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPrompt, saving, dismissCurrent]);

  return (
    <PresetSuggestionPromptContext.Provider
      value={{ promptAddPresetIfMissing, promptAddPresetSegmentsIfMissing }}
    >
      {children}

      {currentPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="preset-add-prompt-title"
          data-testid="preset-add-prompt-modal"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) {
              dismissCurrent(true);
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                  <ListPlus className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3
                    id="preset-add-prompt-title"
                    className="text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Aggiungere all&apos;elenco?
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    La voce{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">
                      «{currentPrompt.displayValue}»
                    </span>{' '}
                    non è presente nell&apos;elenco{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {currentPrompt.listLabel}
                    </span>
                    . Vuoi aggiungerla per visualizzarla nei suggerimenti anche in futuro?
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-label="Chiudi"
                onClick={() => dismissCurrent(true)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {saveError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {saveError}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="preset-add-prompt-decline-btn"
                disabled={saving}
                onClick={() => dismissCurrent(true)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                No, solo questa volta
              </button>
              <button
                type="button"
                data-testid="preset-add-prompt-confirm-btn"
                disabled={saving}
                onClick={() => {
                  void confirmCurrent();
                }}
                className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
              >
                {saving ? 'Salvataggio...' : "Sì, aggiungi all'elenco"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PresetSuggestionPromptContext.Provider>
  );
}
