import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Edit2,
  ExternalLink,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppUrl,
  calculateRepairBillingSummary,
  DEFAULT_WHATSAPP_TEMPLATES,
  formatEuro,
  interpolateWhatsAppTemplate,
  normalizeWhatsAppTemplates,
} from '../../shared/logic';
import type { RepairTicket, ShopSettings, WhatsAppTemplate } from '../../shared/types';
import { copyTextToClipboard } from '../utils/clipboard';

export function WhatsAppIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.07 0C5.5 0 .16 5.34.16 11.91c0 2.1.55 4.15 1.59 5.95L0 24l6.31-1.65a11.86 11.86 0 0 0 5.76 1.47h.01c6.57 0 11.91-5.34 11.91-11.91 0-3.18-1.24-6.17-3.47-8.43Zm-8.45 18.33h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.75.98 1-3.65-.24-.38a9.87 9.87 0 0 1-1.51-5.26c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.14 1.03 7.01 2.91a9.83 9.83 0 0 1 2.9 7c0 5.46-4.44 9.89-9.91 9.89Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.08.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  );
}

interface WhatsAppCommunicationModalProps {
  open: boolean;
  repair: RepairTicket;
  settings: ShopSettings;
  onClose: () => void;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  onLogCommunication: (info: {
    templateTitle: string;
    phone: string;
    message: string;
    channel: 'whatsapp' | 'copia';
  }) => void;
}

const PLACEHOLDER_TOKENS = [
  { token: '{cliente}', label: 'Cliente' },
  { token: '{scheda}', label: 'N° Scheda' },
  { token: '{dispositivo}', label: 'Dispositivo' },
  { token: '{totale}', label: 'Totale' },
  { token: '{consegna}', label: 'Consegna' },
  { token: '{negozio}', label: 'Negozio' },
];

export function WhatsAppCommunicationModal({
  open,
  repair,
  settings,
  onClose,
  onSaveSettings,
  onLogCommunication,
}: WhatsAppCommunicationModalProps) {
  const templates = useMemo(
    () => normalizeWhatsAppTemplates(settings.whatsappTemplates),
    [settings.whatsappTemplates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => templates[0]?.id || '');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [messageText, setMessageText] = useState<string>('');
  const [copiedFeedback, setCopiedFeedback] = useState<boolean>(false);
  const [sentFeedback, setSentFeedback] = useState<string>('');

  // Template customization editor state
  const [editingTemplate, setEditingTemplate] = useState<{
    id: string | null;
    title: string;
    body: string;
  } | null>(null);
  const [savingTemplates, setSavingTemplates] = useState<boolean>(false);
  const [templateError, setTemplateError] = useState<string>('');

  const billingSummary = useMemo(
    () =>
      calculateRepairBillingSummary(
        repair.costItems ?? [],
        repair.repairDiscount,
        repair.depositAmount
      ),
    [repair.costItems, repair.repairDiscount, repair.depositAmount]
  );

  const effectiveTotalFormatted = useMemo(() => {
    if ((repair.costItems ?? []).length > 0) {
      return formatEuro(billingSummary.totalToPay);
    }
    if (typeof repair.quoteAmount === 'number' && repair.quoteAmount > 0) {
      return formatEuro(repair.quoteAmount);
    }
    return 'da definire';
  }, [repair.costItems, billingSummary.totalToPay, repair.quoteAmount]);

  const deliveryFormatted = useMemo(() => {
    if (!repair.estimatedDeliveryDate) return 'da concordare';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(repair.estimatedDeliveryDate.trim());
    return m ? `${m[3]}/${m[2]}/${m[1]}` : repair.estimatedDeliveryDate;
  }, [repair.estimatedDeliveryDate]);

  const interpolate = (body: string) =>
    interpolateWhatsAppTemplate(body, {
      repair,
      shopName: settings.shopName,
      totalFormatted: effectiveTotalFormatted,
      deliveryFormatted,
    });

  useEffect(() => {
    if (!open) return;
    setPhoneInput(repair.customerPhone || repair.customerPhone2 || '');
    const initialTpl = templates[0];
    if (initialTpl) {
      setSelectedTemplateId(initialTpl.id);
      setMessageText(interpolate(initialTpl.body));
    } else {
      setMessageText('');
    }
    setEditingTemplate(null);
    setTemplateError('');
    setCopiedFeedback(false);
    setSentFeedback('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, repair.id]);

  if (!open) return null;

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) || templates[0];
  const waUrl = buildWhatsAppUrl(phoneInput, messageText);

  const handleSelectTemplate = (tpl: WhatsAppTemplate) => {
    setSelectedTemplateId(tpl.id);
    setMessageText(interpolate(tpl.body));
    setEditingTemplate(null);
    setSentFeedback('');
  };

  const persistTemplates = async (nextList: WhatsAppTemplate[], nextSelectedId?: string) => {
    setSavingTemplates(true);
    setTemplateError('');
    try {
      await onSaveSettings({
        ...settings,
        whatsappTemplates: nextList,
      });
      if (nextSelectedId) {
        const match = nextList.find((t) => t.id === nextSelectedId);
        if (match) {
          setSelectedTemplateId(match.id);
          setMessageText(interpolate(match.body));
        }
      }
      setEditingTemplate(null);
    } catch {
      setTemplateError('Impossibile salvare i modelli sul server.');
    } finally {
      setSavingTemplates(false);
    }
  };

  const handleSaveTemplateEdit = async () => {
    if (!editingTemplate) return;
    const title = editingTemplate.title.trim();
    const body = editingTemplate.body.trim();
    if (!title || !body) {
      setTemplateError('Inserisci sia il titolo che il testo del messaggio.');
      return;
    }

    if (editingTemplate.id) {
      const updated = templates.map((t) =>
        t.id === editingTemplate.id ? { ...t, title, body } : t
      );
      await persistTemplates(updated, editingTemplate.id);
    } else {
      const newId = `wa_custom_${Date.now()}`;
      const updated = [...templates, { id: newId, title, body }];
      await persistTemplates(updated, newId);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (templates.length <= 1) {
      setTemplateError('Deve rimanere almeno un messaggio preimpostato.');
      return;
    }
    const next = templates.filter((t) => t.id !== id);
    const nextSel = selectedTemplateId === id ? next[0]?.id : selectedTemplateId;
    await persistTemplates(next, nextSel);
  };

  const handleRestoreDefaults = async () => {
    const defaults = DEFAULT_WHATSAPP_TEMPLATES.map((t) => ({ ...t }));
    await persistTemplates(defaults, defaults[0]?.id);
  };

  const handleCopyAndLog = async () => {
    const trimmed = messageText.trim();
    if (!trimmed) return;
    const ok = await copyTextToClipboard(trimmed);
    if (!ok) {
      setSentFeedback('Copia automatica bloccata dal browser: seleziona il testo e premi Ctrl+C.');
      return;
    }
    setCopiedFeedback(true);
    setSentFeedback('Messaggio copiato e registrato in cronologia.');
    onLogCommunication({
      templateTitle: selectedTemplate?.title || 'Messaggio personalizzato',
      phone: phoneInput.trim() || '—',
      message: trimmed,
      channel: 'copia',
    });
    setTimeout(() => setCopiedFeedback(false), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-modal-title"
      data-testid="whatsapp-communication-modal"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
              <WhatsAppIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="wa-modal-title"
                className="truncate text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Invia comunicazione WhatsApp
              </h2>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                Scheda {repair.ticketNumber} ·{' '}
                {`${repair.customerLastName} ${repair.customerFirstName}`.trim() || 'Cliente'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Chiudi finestra comunicazione"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
          {/* Left column: Preset & Customizable Templates */}
          <div className="flex flex-col gap-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Messaggi preimpostati ({templates.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTemplateError('');
                    setEditingTemplate({ id: null, title: '', body: '' });
                  }}
                  data-testid="wa-new-template-btn"
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Nuovo</span>
                </button>
                <button
                  type="button"
                  title="Ripristina messaggi predefiniti"
                  onClick={() => void handleRestoreDefaults()}
                  disabled={savingTemplates}
                  className="inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {templates.map((tpl) => {
                const isSelected = tpl.id === selectedTemplate?.id && !editingTemplate;
                return (
                  <div
                    key={tpl.id}
                    className={`group rounded-xl border p-3 transition-colors ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/75 dark:bg-emerald-950/35'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate(tpl)}
                        className="flex-1 text-left"
                      >
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {tpl.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                          {tpl.body}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Modifica ${tpl.title}`}
                          onClick={() => {
                            setTemplateError('');
                            setEditingTemplate({ id: tpl.id, title: tpl.title, body: tpl.body });
                          }}
                          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-white dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Elimina ${tpl.title}`}
                          onClick={() => void handleDeleteTemplate(tpl.id)}
                          disabled={savingTemplates}
                          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right column: Either Template Editor OR Message Composer */}
          <div className="flex flex-col gap-4 lg:col-span-7">
            {editingTemplate ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {editingTemplate.id ? 'Modifica messaggio preimpostato' : 'Nuovo messaggio personalizzato'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTemplate(null);
                      setTemplateError('');
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Annulla
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="wa-tpl-title"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Titolo modello *
                  </label>
                  <input
                    id="wa-tpl-title"
                    type="text"
                    data-allow-braces="true"
                    value={editingTemplate.title}
                    onChange={(e) =>
                      setEditingTemplate((prev) =>
                        prev ? { ...prev, title: e.target.value } : null
                      )
                    }
                    placeholder="es. Avviso ritiro urgente"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wa-tpl-body"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Testo messaggio *
                  </label>
                  <textarea
                    id="wa-tpl-body"
                    rows={5}
                    data-allow-braces="true"
                    value={editingTemplate.body}
                    onChange={(e) =>
                      setEditingTemplate((prev) =>
                        prev ? { ...prev, body: e.target.value } : null
                      )
                    }
                    placeholder="Scrivi il testo del messaggio. Puoi usare i segnaposto sotto..."
                    className="mt-1 w-full resize-y rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>

                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Clicca per inserire un campo automatico:
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {PLACEHOLDER_TOKENS.map((item) => (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() =>
                          setEditingTemplate((prev) =>
                            prev ? { ...prev, body: `${prev.body}${prev.body ? ' ' : ''}${item.token}` } : null
                          )
                        }
                        className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300"
                      >
                        {item.token}
                      </button>
                    ))}
                  </div>
                </div>

                {templateError && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-400">
                    {templateError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTemplate(null);
                      setTemplateError('');
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    data-testid="wa-save-template-btn"
                    disabled={savingTemplates}
                    onClick={() => void handleSaveTemplateEdit()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingTemplates ? 'Salvataggio...' : 'Salva modello'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Recipient Phone */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="wa-recipient-phone"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Numero destinatario WhatsApp
                    </label>
                    {repair.customerPhone && repair.customerPhone2 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPhoneInput(repair.customerPhone)}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                            phoneInput === repair.customerPhone
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Principale
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneInput(repair.customerPhone2 || '')}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                            phoneInput === repair.customerPhone2
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          Telefono 2
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="relative mt-1">
                    <Phone
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="wa-recipient-phone"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="es. 333 1234567"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 pl-9 pr-3 font-mono text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
                    />
                  </div>
                </div>

                {/* Editable Message Text */}
                <div className="flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="wa-message-preview"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Testo del messaggio (modificabile prima dell’invio)
                    </label>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {messageText.length} caratteri
                    </span>
                  </div>
                  <textarea
                    id="wa-message-preview"
                    data-testid="wa-message-textarea"
                    rows={7}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Seleziona un messaggio dalla lista a sinistra o scrivi liberamente..."
                    className="mt-1 w-full resize-y rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
                  />
                </div>

                {sentFeedback && (
                  <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{sentFeedback}</span>
                  </div>
                )}

                {!waUrl && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Inserisci un numero di telefono valido per aprire direttamente la chat WhatsApp.
                  </p>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <button
                    type="button"
                    data-testid="wa-copy-log-btn"
                    disabled={!messageText.trim()}
                    onClick={() => void handleCopyAndLog()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {copiedFeedback ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        <span>Copiato</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Copia e registra</span>
                      </>
                    )}
                  </button>

                  {waUrl && messageText.trim() ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="wa-send-link"
                      onClick={() => {
                        setSentFeedback('Comunicazione WhatsApp registrata nella cronologia operazioni.');
                        onLogCommunication({
                          templateTitle: selectedTemplate?.title || 'Messaggio personalizzato',
                          phone: phoneInput.trim(),
                          message: messageText.trim(),
                          channel: 'whatsapp',
                        });
                      }}
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Apri su WhatsApp</span>
                      <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white opacity-45 cursor-not-allowed"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      <span>Apri su WhatsApp</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
