import { useEffect, useMemo, useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { normalizeHiddenPresets, normalizePresetList } from '../../shared/logic';

export interface ManagePresetsModalProps {
  open: boolean;
  title: string;
  description: string;
  itemLabelSingular: string;
  listHeading: string;
  inputPlaceholder: string;
  inputId: string;
  items: string[];
  hiddenItems: string[];
  defaultItems: string[];
  onSave: (nextItems: string[], nextHiddenItems: string[]) => Promise<void>;
  onClose: () => void;
}

export function ManagePresetsModal({
  open,
  title,
  description,
  itemLabelSingular,
  listHeading,
  inputPlaceholder,
  inputId,
  items,
  hiddenItems,
  defaultItems,
  onSave,
  onClose,
}: ManagePresetsModalProps) {
  const [newItem, setNewItem] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setNewItem('');
      setEditingIndex(null);
      setEditingValue('');
      setError('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const normalizedHidden = useMemo(
    () => normalizeHiddenPresets(hiddenItems, items),
    [hiddenItems, items]
  );
  const hiddenSet = useMemo(() => new Set(normalizedHidden), [normalizedHidden]);
  const visibleCount = items.length - hiddenSet.size;

  if (!open) return null;

  const commitPresets = async (nextItems: string[], nextHidden: string[]) => {
    setSaving(true);
    setError('');
    try {
      const cleanItems = normalizePresetList(nextItems, []);
      const cleanHidden = normalizeHiddenPresets(nextHidden, cleanItems);
      await onSave(cleanItems, cleanHidden);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore nel salvataggio dell’elenco');
    } finally {
      setSaving(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newItem.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    if (!clean) return;
    if (items.includes(clean)) {
      setError(`La voce «${clean}» è già presente in lista.`);
      return;
    }
    setNewItem('');
    await commitPresets([...items, clean], normalizedHidden);
  };

  const handleToggleVisibility = async (item: string) => {
    const nextHidden = hiddenSet.has(item)
      ? normalizedHidden.filter((entry) => entry !== item)
      : [...normalizedHidden, item];
    await commitPresets(items, nextHidden);
  };

  const handleShowAll = async () => {
    if (visibleCount === items.length) return;
    await commitPresets(items, []);
  };

  const handleHideAll = async () => {
    if (visibleCount === 0) return;
    await commitPresets(items, [...items]);
  };

  const handleConfirmRename = async (index: number) => {
    const clean = editingValue.trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
    if (!clean) {
      setEditingIndex(null);
      return;
    }
    const duplicateIdx = items.findIndex((entry, idx) => idx !== index && entry === clean);
    if (duplicateIdx !== -1) {
      setError(`La voce «${clean}» è già presente in lista.`);
      return;
    }
    const previousName = items[index];
    const updated = [...items];
    updated[index] = clean;
    const nextHidden = hiddenSet.has(previousName)
      ? normalizedHidden.map((entry) => (entry === previousName ? clean : entry))
      : normalizedHidden;
    setEditingIndex(null);
    setEditingValue('');
    await commitPresets(updated, nextHidden);
  };

  const handleDeleteItem = async (index: number) => {
    const targetItem = items[index];
    const updated = items.filter((_, idx) => idx !== index);
    const nextHidden = normalizedHidden.filter((entry) => entry !== targetItem);
    if (editingIndex === index) {
      setEditingIndex(null);
      setEditingValue('');
    }
    await commitPresets(updated, nextHidden);
  };

  const handleRestoreDefaults = async () => {
    setEditingIndex(null);
    setEditingValue('');
    await commitPresets([...defaultItems], []);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-presets-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <div>
            <h3
              id="manage-presets-title"
              className="text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>
          </div>
          <button
            type="button"
            aria-label={`Chiudi ${title.toLowerCase()}`}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Add form */}
        <form
          onSubmit={handleAddItem}
          className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5"
        >
          <input
            id={inputId}
            type="text"
            value={newItem}
            onChange={(e) => {
              setNewItem(e.target.value);
              if (error) setError('');
            }}
            placeholder={inputPlaceholder}
            aria-label={`Nuova voce ${itemLabelSingular} da aggiungere`}
            className="h-9 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
          />
          <button
            type="submit"
            disabled={saving || !newItem.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Aggiungi</span>
          </button>
        </form>

        {error && (
          <div className="mx-5 mt-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Presets list */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Nessuna voce configurata. Aggiungine una sopra o ripristina l’elenco predefinito.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>{listHeading}</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono tabular-nums mr-1">
                    Visibili in scheda: {visibleCount} / {items.length}
                  </span>
                  <button
                    type="button"
                    data-testid="presets-show-all-btn"
                    disabled={saving || visibleCount === items.length}
                    onClick={() => void handleShowAll()}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/40 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>Mostra tutti</span>
                  </button>
                  <button
                    type="button"
                    data-testid="presets-hide-all-btn"
                    disabled={saving || visibleCount === 0}
                    onClick={() => void handleHideAll()}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    <span>Nascondi tutti</span>
                  </button>
                </div>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {items.map((item, idx) => {
                  const isEditing = editingIndex === idx;
                  const isHidden = hiddenSet.has(item);
                  return (
                    <li
                      key={`${item}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2"
                    >
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            aria-label={`Modifica ${itemLabelSingular} ${item}`}
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleConfirmRename(idx);
                              } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingIndex(null);
                              }
                            }}
                            className="h-8 flex-1 rounded-md border border-[var(--app-accent)] bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={`Salva modifica ${itemLabelSingular}`}
                            onClick={() => void handleConfirmRename(idx)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[var(--app-accent)] text-white hover:bg-[var(--app-accent-hover)]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Annulla modifica ${itemLabelSingular}`}
                            onClick={() => setEditingIndex(null)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span
                            className={`truncate text-xs font-semibold ${
                              isHidden
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            {item}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={saving}
                              aria-pressed={!isHidden}
                              aria-label={
                                isHidden
                                  ? `Mostra ${itemLabelSingular} ${item} nella scheda`
                                  : `Nascondi ${itemLabelSingular} ${item} nella scheda`
                              }
                              onClick={() => void handleToggleVisibility(item)}
                              className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                isHidden
                                  ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 hover:border-slate-300 hover:text-slate-700 dark:hover:text-slate-200'
                                  : 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70'
                              }`}
                            >
                              {isHidden ? (
                                <>
                                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                                  <span>Nascosta</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                  <span>Visibile</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              aria-label={`Modifica ${itemLabelSingular} ${item}`}
                              onClick={() => {
                                setEditingIndex(idx);
                                setEditingValue(item);
                                setError('');
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={saving}
                              aria-label={`Elimina ${itemLabelSingular} ${item}`}
                              onClick={() => void handleDeleteItem(idx)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleRestoreDefaults()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ripristina predefiniti</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 items-center rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
