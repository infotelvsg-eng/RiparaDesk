import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Banknote,
  BookUser,
  CalendarClock,
  Camera,
  Check,
  Copy,
  CreditCard,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  FileBadge2,
  FileText,
  Hash,
  Landmark,
  Link2,
  Loader2,
  MapPin,
  Paperclip,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Smartphone,
  Stamp,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_USED_VALUATION_LINKS,
  MAX_USED_PURCHASE_DOCUMENTS,
  MAX_USED_VALUATION_LINKS,
  USED_PURCHASE_DOCUMENT_TYPES,
  extractCityFromShopAddress,
  extractDisplayHostFromUrl,
  findLiveCustomerMatches,
  findNextUsedPurchaseProgressiveNumber,
  formatEuro,
  getItalianDateInputValue,
  getItalianTimeInputValue,
  getVisibleDeviceBrands,
  isValidPngSignatureDataUrl,
  isValidUsedPurchaseDocumentDataUrl,
  normalizeDeviceBrands,
  normalizeUsedValuationLinks,
  sanitizeImeiOrSerial,
  sanitizeShopLogoDataUrl,
  sanitizeUsedPurchaseProgressiveNumber,
  sanitizeUsedValuationUrl,
} from '../../shared/logic';
import type {
  Customer,
  ShopSettings,
  UsedPurchase,
  UsedPurchaseDocumentAttachment,
  UsedPurchasePaymentMethod,
  UsedValuationLink,
} from '../../shared/types';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { resolveQrSessionLink, type QrRemoteMode } from '../utils/qrSessionUrl';
import { EuroPriceInput } from './EuroPriceInput';
import { QrRemoteStatusBadge } from './QrRemoteStatusBadge';
import { usePresetSuggestionPrompt } from './PresetSuggestionPromptProvider';
import {
  PrintUsedPurchaseOverlay,
  type UsedPurchasePrintData,
} from './PrintUsedPurchaseOverlay';

export type UsedDevicesSubTab = 'valutazione' | 'acquisto';

interface UsedDevicesViewProps {
  usedPurchases: UsedPurchase[];
  customers: Customer[];
  settings: ShopSettings;
  initialSubTab?: UsedDevicesSubTab;
  initialSubTabNonce?: number;
  onSaveUsedPurchase: (purchase: Partial<UsedPurchase>) => Promise<UsedPurchase>;
  onDeleteUsedPurchase: (purchase: UsedPurchase) => void;
  onSaveSettings: (nextSettings: ShopSettings) => Promise<void>;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

interface PurchaseFormState {
  id?: string;
  progressiveNumber: string;
  sellerLastName: string;
  sellerFirstName: string;
  sellerPhone: string;
  documentType: string;
  documentNumber: string;
  documentIssueDate: string;
  documentExpiryDate: string;
  brand: string;
  model: string;
  imeiOrSerial: string;
  purchasePrice: number;
  paymentMethod: UsedPurchasePaymentMethod;
  purchaseDate: string;
  purchaseTime: string;
  purchasePlace: string;
  sellerSignature: string;
  sellerSignedAt: string;
  documentAttachments: UsedPurchaseDocumentAttachment[];
}

interface EditableValuationLinkDraft {
  id: string;
  label: string;
  url: string;
}

const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_STAMP_FILE_BYTES = 4 * 1024 * 1024;
const ALLOWED_STAMP_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function createEmptyPurchaseForm(defaultPlace = ''): PurchaseFormState {
  const now = new Date();
  return {
    progressiveNumber: '',
    sellerLastName: '',
    sellerFirstName: '',
    sellerPhone: '',
    documentType: USED_PURCHASE_DOCUMENT_TYPES[0] ?? "Carta d'identità",
    documentNumber: '',
    documentIssueDate: '',
    documentExpiryDate: '',
    brand: '',
    model: '',
    imeiOrSerial: '',
    purchasePrice: 0,
    paymentMethod: 'contanti',
    purchaseDate: getItalianDateInputValue(now),
    purchaseTime: getItalianTimeInputValue(now),
    purchasePlace: defaultPlace,
    sellerSignature: '',
    sellerSignedAt: '',
    documentAttachments: [],
  };
}

function formatItalianDateLabel(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatSignedTimestamp(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatRemainingTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Impossibile leggere il file selezionato.'));
      }
    };
    reader.onerror = () => reject(new Error('Errore durante la lettura del file.'));
    reader.readAsDataURL(file);
  });
}

export function UsedDevicesView({
  usedPurchases,
  customers,
  settings,
  initialSubTab = 'valutazione',
  initialSubTabNonce = 0,
  onSaveUsedPurchase,
  onDeleteUsedPurchase,
  onSaveSettings,
  onGoBack,
  backTargetLabel = '',
}: UsedDevicesViewProps) {
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();
  const brandFocusRef = useRef('');
  const [activeTab, setActiveTab] = useState<UsedDevicesSubTab>(initialSubTab);

  useEffect(() => {
    if (initialSubTabNonce > 0) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab, initialSubTabNonce]);

  // --- Valutazione usato state ---
  const savedLinks = useMemo(
    () => normalizeUsedValuationLinks(settings.usedValuationLinks),
    [settings.usedValuationLinks]
  );

  const [editingLinks, setEditingLinks] = useState(false);
  const [draftLinks, setDraftLinks] = useState<EditableValuationLinkDraft[]>([]);
  const [linksError, setLinksError] = useState('');
  const [linksSuccess, setLinksSuccess] = useState('');
  const [savingLinks, setSavingLinks] = useState(false);

  const openLinksEditor = () => {
    setDraftLinks(
      savedLinks.map((item) => ({
        id: item.id,
        label: item.label,
        url: item.url,
      }))
    );
    setLinksError('');
    setLinksSuccess('');
    setEditingLinks(true);
  };

  const handleAddDraftLink = () => {
    if (draftLinks.length >= MAX_USED_VALUATION_LINKS) {
      setLinksError(`Puoi configurare al massimo ${MAX_USED_VALUATION_LINKS} tasti valutazione.`);
      return;
    }
    setLinksError('');
    const nextIndex = draftLinks.length + 1;
    setDraftLinks((prev) => [
      ...prev,
      {
        id: `val_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: `Valutazione ${nextIndex}`,
        url: '',
      },
    ]);
  };

  const handleUpdateDraftLink = (index: number, field: 'label' | 'url', value: string) => {
    setLinksError('');
    setDraftLinks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveDraftLink = (index: number) => {
    setLinksError('');
    setDraftLinks((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleMoveDraftLink = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draftLinks.length) return;
    setDraftLinks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRestoreDefaultLinks = () => {
    setLinksError('');
    setDraftLinks(
      DEFAULT_USED_VALUATION_LINKS.map((item) => ({
        id: item.id,
        label: item.label,
        url: item.url,
      }))
    );
  };

  const handleSaveValuationLinks = async () => {
    setLinksError('');
    setLinksSuccess('');
    const validated: UsedValuationLink[] = [];
    for (let i = 0; i < draftLinks.length; i++) {
      const row = draftLinks[i];
      const cleanLabel = row.label.trim();
      const safeUrl = sanitizeUsedValuationUrl(row.url);
      if (!cleanLabel) {
        setLinksError(`Inserisci il nome per il tasto #${i + 1}.`);
        return;
      }
      if (!safeUrl) {
        setLinksError(
          `Inserisci un link web valido (http:// o https://) per "${cleanLabel}".`
        );
        return;
      }
      validated.push({
        id: row.id || `val_${i + 1}`,
        label: cleanLabel.slice(0, 60),
        url: safeUrl,
      });
    }

    setSavingLinks(true);
    try {
      await onSaveSettings({
        ...settings,
        usedValuationLinks: validated,
      });
      setEditingLinks(false);
      setLinksSuccess('Tasti di valutazione salvati correttamente.');
      window.setTimeout(() => setLinksSuccess(''), 3500);
    } catch (err) {
      setLinksError(
        err instanceof Error ? err.message : 'Errore durante il salvataggio dei tasti.'
      );
    } finally {
      setSavingLinks(false);
    }
  };

  // --- Acquisto usato state ---
  const defaultPurchasePlace = useMemo(
    () => extractCityFromShopAddress(settings.shopAddress),
    [settings.shopAddress]
  );
  const [form, setForm] = useState<PurchaseFormState>(() =>
    createEmptyPurchaseForm(extractCityFromShopAddress(settings.shopAddress))
  );
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [savingPurchase, setSavingPurchase] = useState(false);

  // Document attachments, seller QR signature, shop stamp & A4 print overlay
  const [docUploadError, setDocUploadError] = useState('');
  const [uploadingDocs, setUploadingDocs] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<UsedPurchaseDocumentAttachment | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingStamp, setUploadingStamp] = useState(false);
  const [stampFeedback, setStampFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const savedShopStamp = useMemo(
    () => sanitizeShopLogoDataUrl(settings.shopStamp),
    [settings.shopStamp]
  );

  const nextAutoProgressiveNumber = useMemo(
    () => findNextUsedPurchaseProgressiveNumber(usedPurchases),
    [usedPurchases]
  );

  // Inline progressive number editor in the register table
  const [inlineEditNumId, setInlineEditNumId] = useState<string | null>(null);
  const [inlineEditNumValue, setInlineEditNumValue] = useState('');
  const [savingInlineNum, setSavingInlineNum] = useState(false);
  const [inlineNumError, setInlineNumError] = useState('');

  // Seller QR signature session state
  const [qrOpen, setQrOpen] = useState(false);
  const [loadingQr, setLoadingQr] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrSessionToken, setQrSessionToken] = useState<string | null>(null);
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [qrSignUrl, setQrSignUrl] = useState('');
  const [qrRemoteMode, setQrRemoteMode] = useState<QrRemoteMode | null>(null);
  const [qrRemoteNotice, setQrRemoteNotice] = useState('');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [qrRemainingMs, setQrRemainingMs] = useState<number>(0);
  const [copiedQrLink, setCopiedQrLink] = useState(false);
  const [showManualQrLink, setShowManualQrLink] = useState(false);
  const [justReceivedSignature, setJustReceivedSignature] = useState(false);
  const copyQrTimerRef = useRef<number | null>(null);

  // Document QR upload session state
  const [docQrOpen, setDocQrOpen] = useState(false);
  const [loadingDocQr, setLoadingDocQr] = useState(false);
  const [docQrError, setDocQrError] = useState('');
  const [docQrToken, setDocQrToken] = useState<string | null>(null);
  const [docQrExpiresAt, setDocQrExpiresAt] = useState<number | null>(null);
  const [docQrUrl, setDocQrUrl] = useState('');
  const [docQrRemoteMode, setDocQrRemoteMode] = useState<QrRemoteMode | null>(null);
  const [docQrRemoteNotice, setDocQrRemoteNotice] = useState('');
  const [docQrImageUrl, setDocQrImageUrl] = useState('');
  const [docQrRemainingMs, setDocQrRemainingMs] = useState<number>(0);
  const [copiedDocQrLink, setCopiedDocQrLink] = useState(false);
  const [showManualDocQrLink, setShowManualDocQrLink] = useState(false);
  const copyDocQrTimerRef = useRef<number | null>(null);
  const seenDocQrIdsRef = useRef<Set<string>>(new Set());

  // A4 print modal target (either current form draft or a saved register row)
  const [printTarget, setPrintTarget] = useState<UsedPurchasePrintData | null>(null);

  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const sellerSectionRef = useRef<HTMLDivElement | null>(null);
  const purchaseFormRef = useRef<HTMLFormElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | UsedPurchasePaymentMethod>('all');

  useEffect(() => {
    return () => {
      if (copyQrTimerRef.current !== null) {
        window.clearTimeout(copyQrTimerRef.current);
      }
      if (copyDocQrTimerRef.current !== null) {
        window.clearTimeout(copyDocQrTimerRef.current);
      }
    };
  }, []);

  // Countdown while seller signature QR panel is open
  useEffect(() => {
    if (!qrOpen || !qrExpiresAt) return;
    const update = () => setQrRemainingMs(Math.max(0, qrExpiresAt - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [qrOpen, qrExpiresAt]);

  // Countdown while document upload QR panel is open
  useEffect(() => {
    if (!docQrOpen || !docQrExpiresAt) return;
    const update = () => setDocQrRemainingMs(Math.max(0, docQrExpiresAt - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [docQrOpen, docQrExpiresAt]);

  // Poll server every 2s for seller signature completion
  useEffect(() => {
    if (!qrOpen || !qrSessionToken) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getUsedPurchaseSignatureSessionStatus(qrSessionToken);
        if (!active) return;
        if (res.status === 'completed' && res.signatureDataUrl) {
          setForm((prev) => ({
            ...prev,
            sellerSignature: res.signatureDataUrl || '',
            sellerSignedAt: res.signedAt || new Date().toISOString(),
          }));
          setQrOpen(false);
          setQrSessionToken(null);
          setJustReceivedSignature(true);
        } else if (res.status === 'expired') {
          setQrError('Il QR Code è scaduto. Premi "Rigenera QR Code" per crearne uno nuovo.');
          setQrSessionToken(null);
        }
      } catch {
        // Silent retry on transient network error
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [qrOpen, qrSessionToken]);

  // Poll server every 2s for mobile document uploads
  useEffect(() => {
    if (!docQrOpen || !docQrToken) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getUsedPurchaseDocumentSessionStatus(docQrToken);
        if (!active) return;
        if (res.status === 'expired') {
          setDocQrError('Il QR Code è scaduto. Premi "Rigenera QR Code" per crearne uno nuovo.');
          setDocQrToken(null);
          return;
        }
        if (Array.isArray(res.documents) && res.documents.length > 0) {
          const unseen = res.documents.filter((doc) => !seenDocQrIdsRef.current.has(doc.id));
          if (unseen.length > 0) {
            for (const doc of unseen) {
              seenDocQrIdsRef.current.add(doc.id);
            }
            setForm((prev) => {
              const existingIds = new Set(prev.documentAttachments.map((d) => d.id));
              const toAdd = unseen.filter((d) => !existingIds.has(d.id));
              if (toAdd.length === 0) return prev;
              return {
                ...prev,
                documentAttachments: [...prev.documentAttachments, ...toAdd].slice(
                  0,
                  MAX_USED_PURCHASE_DOCUMENTS
                ),
              };
            });
          }
        }
      } catch {
        // Silent retry on transient network error
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [docQrOpen, docQrToken]);

  // Sync live WebSocket signature update when editing an existing saved purchase
  useEffect(() => {
    if (!form.id || !qrOpen) return;
    const matched = usedPurchases.find((p) => p.id === form.id);
    if (
      matched?.sellerSignature &&
      matched.sellerSignature !== form.sellerSignature &&
      isValidPngSignatureDataUrl(matched.sellerSignature)
    ) {
      setForm((prev) => ({
        ...prev,
        sellerSignature: matched.sellerSignature || '',
        sellerSignedAt: matched.sellerSignedAt || new Date().toISOString(),
      }));
      setQrOpen(false);
      setQrSessionToken(null);
      setJustReceivedSignature(true);
    }
  }, [usedPurchases, form.id, form.sellerSignature, qrOpen]);

  // Sync live WebSocket document uploads when editing an existing saved purchase
  useEffect(() => {
    if (!form.id || !docQrOpen) return;
    const matched = usedPurchases.find((p) => p.id === form.id);
    const serverDocs = matched?.documentAttachments;
    if (!Array.isArray(serverDocs) || serverDocs.length === 0) return;
    const unseen = serverDocs.filter((doc) => !seenDocQrIdsRef.current.has(doc.id));
    if (unseen.length === 0) return;
    for (const doc of unseen) {
      seenDocQrIdsRef.current.add(doc.id);
    }
    setForm((prev) => {
      const existingIds = new Set(prev.documentAttachments.map((d) => d.id));
      const toAdd = unseen.filter((d) => !existingIds.has(d.id));
      if (toAdd.length === 0) return prev;
      return {
        ...prev,
        documentAttachments: [...prev.documentAttachments, ...toAdd].slice(
          0,
          MAX_USED_PURCHASE_DOCUMENTS
        ),
      };
    });
  }, [usedPurchases, form.id, docQrOpen]);

  const handleGenerateSellerQr = useCallback(async () => {
    // Close document QR panel if open so only one QR code is active at a time
    setDocQrOpen(false);
    setDocQrToken(null);
    setDocQrError('');
    setShowManualDocQrLink(false);

    setLoadingQr(true);
    setQrError('');
    setQrRemoteNotice('');
    setQrOpen(true);
    setCopiedQrLink(false);
    setShowManualQrLink(false);
    try {
      const sellerName = `${form.sellerLastName} ${form.sellerFirstName}`.trim();
      const deviceLabel = `${form.brand} ${form.model}`.trim();
      const session = await api.createUsedPurchaseSignatureSession({
        usedPurchaseId: form.id,
        sellerName: sellerName || undefined,
        deviceLabel: deviceLabel || undefined,
      });
      const { fullUrl, remoteMode: resolvedMode, remoteNotice: resolvedNotice } =
        resolveQrSessionLink(session, 'signToken');
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setQrSessionToken(session.token);
      setQrExpiresAt(session.expiresAt);
      setQrSignUrl(fullUrl);
      setQrRemoteMode(resolvedMode);
      setQrRemoteNotice(resolvedNotice);
      setQrImageUrl(qrDataUrl);
      setQrRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    } catch (err) {
      setQrError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il QR Code. Riprova tra qualche istante.'
      );
    } finally {
      setLoadingQr(false);
    }
  }, [form.id, form.sellerLastName, form.sellerFirstName, form.brand, form.model]);

  const handleGenerateDocumentQr = useCallback(async () => {
    if (form.documentAttachments.length >= MAX_USED_PURCHASE_DOCUMENTS) {
      setDocUploadError(
        `Hai raggiunto il limite massimo di ${MAX_USED_PURCHASE_DOCUMENTS} documenti allegati.`
      );
      return;
    }

    // Close seller signature QR panel if open so only one QR code is active at a time
    setQrOpen(false);
    setQrSessionToken(null);
    setQrError('');
    setShowManualQrLink(false);

    setDocUploadError('');
    setLoadingDocQr(true);
    setDocQrError('');
    setDocQrRemoteNotice('');
    setDocQrOpen(true);
    setCopiedDocQrLink(false);
    setShowManualDocQrLink(false);
    seenDocQrIdsRef.current = new Set(form.documentAttachments.map((d) => d.id));

    try {
      const sellerName = `${form.sellerLastName} ${form.sellerFirstName}`.trim();
      const deviceLabel = `${form.brand} ${form.model}`.trim();
      const session = await api.createUsedPurchaseDocumentSession({
        usedPurchaseId: form.id,
        sellerName: sellerName || undefined,
        deviceLabel: deviceLabel || undefined,
        existingCount: form.documentAttachments.length,
      });
      const { fullUrl, remoteMode: resolvedMode, remoteNotice: resolvedNotice } =
        resolveQrSessionLink(session, 'photoToken');
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 240,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setDocQrToken(session.token);
      setDocQrExpiresAt(session.expiresAt);
      setDocQrUrl(fullUrl);
      setDocQrRemoteMode(resolvedMode);
      setDocQrRemoteNotice(resolvedNotice);
      setDocQrImageUrl(qrDataUrl);
      setDocQrRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    } catch (err) {
      setDocQrError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il QR Code per il documento. Riprova tra qualche istante.'
      );
    } finally {
      setLoadingDocQr(false);
    }
  }, [
    form.id,
    form.sellerLastName,
    form.sellerFirstName,
    form.brand,
    form.model,
    form.documentAttachments,
  ]);

  const handleCopySellerQrLink = async () => {
    if (!qrSignUrl) return;
    const ok = await copyTextToClipboard(qrSignUrl);
    if (ok) {
      setShowManualQrLink(false);
      setCopiedQrLink(true);
      if (copyQrTimerRef.current !== null) {
        window.clearTimeout(copyQrTimerRef.current);
      }
      copyQrTimerRef.current = window.setTimeout(() => {
        setCopiedQrLink(false);
        copyQrTimerRef.current = null;
      }, 2200);
    } else {
      setShowManualQrLink(true);
    }
  };

  const handleCopyDocQrLink = async () => {
    if (!docQrUrl) return;
    const ok = await copyTextToClipboard(docQrUrl);
    if (ok) {
      setShowManualDocQrLink(false);
      setCopiedDocQrLink(true);
      if (copyDocQrTimerRef.current !== null) {
        window.clearTimeout(copyDocQrTimerRef.current);
      }
      copyDocQrTimerRef.current = window.setTimeout(() => {
        setCopiedDocQrLink(false);
        copyDocQrTimerRef.current = null;
      }, 2200);
    } else {
      setShowManualDocQrLink(true);
    }
  };

  const handleDocumentFilesChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    setDocUploadError('');
    const remainingSlots = MAX_USED_PURCHASE_DOCUMENTS - form.documentAttachments.length;
    if (remainingSlots <= 0) {
      setDocUploadError(
        `Hai raggiunto il limite massimo di ${MAX_USED_PURCHASE_DOCUMENTS} documenti allegati.`
      );
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setDocUploadError(
        `Puoi allegare al massimo ${MAX_USED_PURCHASE_DOCUMENTS} file: caricati i primi ${remainingSlots}.`
      );
    }

    setUploadingDocs(true);
    try {
      const nextAttachments: UsedPurchaseDocumentAttachment[] = [];
      for (const file of filesToProcess) {
        if (!ALLOWED_DOCUMENT_MIME_TYPES.has(file.type)) {
          setDocUploadError(
            `Formato non supportato per "${file.name}". Usa immagini JPG, PNG, WEBP oppure PDF.`
          );
          continue;
        }
        if (file.size > MAX_DOCUMENT_FILE_BYTES) {
          setDocUploadError(`Il file "${file.name}" supera i 10 MB consentiti.`);
          continue;
        }
        const dataUrl = await readFileAsDataUrl(file);
        if (!isValidUsedPurchaseDocumentDataUrl(dataUrl)) {
          setDocUploadError(`Il file "${file.name}" non è valido.`);
          continue;
        }
        nextAttachments.push({
          id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name.slice(0, 120),
          mimeType: file.type,
          dataUrl,
          addedAt: new Date().toISOString(),
        });
      }

      if (nextAttachments.length > 0) {
        setForm((prev) => ({
          ...prev,
          documentAttachments: [...prev.documentAttachments, ...nextAttachments].slice(
            0,
            MAX_USED_PURCHASE_DOCUMENTS
          ),
        }));
      }
    } catch (err) {
      setDocUploadError(
        err instanceof Error ? err.message : 'Errore durante il caricamento del documento.'
      );
    } finally {
      setUploadingDocs(false);
    }
  };

  const handleRemoveDocumentAttachment = (docId: string) => {
    setForm((prev) => ({
      ...prev,
      documentAttachments: prev.documentAttachments.filter((d) => d.id !== docId),
    }));
  };

  const handleUploadShopStamp = useCallback(
    async (stampDataUrl: string) => {
      await onSaveSettings({
        ...settings,
        shopStamp: stampDataUrl || undefined,
      });
    },
    [onSaveSettings, settings]
  );

  const handleQuickStampFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setStampFeedback(null);
    if (!ALLOWED_STAMP_MIME_TYPES.has(file.type)) {
      setStampFeedback({
        type: 'err',
        text: 'Usa un file PNG, JPG o WEBP per il timbro del negozio.',
      });
      return;
    }
    if (file.size > MAX_STAMP_FILE_BYTES) {
      setStampFeedback({
        type: 'err',
        text: 'Il timbro supera i 4 MB consentiti.',
      });
      return;
    }

    setUploadingStamp(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const safe = sanitizeShopLogoDataUrl(dataUrl);
      if (!safe) {
        setStampFeedback({ type: 'err', text: 'Immagine timbro non valida.' });
        return;
      }
      await handleUploadShopStamp(safe);
      setStampFeedback({
        type: 'ok',
        text: 'Timbro del negozio salvato. Verrà applicato automaticamente ai moduli A4 (modificabile in qualsiasi momento).',
      });
      window.setTimeout(() => setStampFeedback(null), 4500);
    } catch (err) {
      setStampFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Errore nel caricamento del timbro.',
      });
    } finally {
      setUploadingStamp(false);
    }
  };

  const handleOpenFormPrintPreview = () => {
    const cleanedNumber = sanitizeUsedPurchaseProgressiveNumber(form.progressiveNumber);
    setPrintTarget({
      id: form.id,
      progressiveNumber: cleanedNumber || (form.id ? undefined : nextAutoProgressiveNumber),
      sellerLastName: form.sellerLastName.trim(),
      sellerFirstName: form.sellerFirstName.trim(),
      sellerPhone: form.sellerPhone.trim(),
      documentType: form.documentType.trim(),
      documentNumber: form.documentNumber.trim().toUpperCase(),
      documentIssueDate: form.documentIssueDate.trim(),
      documentExpiryDate: form.documentExpiryDate.trim(),
      brand: form.brand.trim(),
      model: form.model.trim(),
      imeiOrSerial: sanitizeImeiOrSerial(form.imeiOrSerial),
      purchasePrice: Number(form.purchasePrice || 0),
      paymentMethod: form.paymentMethod,
      purchaseDate: form.purchaseDate.trim(),
      purchaseTime: form.purchaseTime.trim(),
      purchasePlace: form.purchasePlace.trim() || defaultPurchasePlace,
      sellerSignature: form.sellerSignature || undefined,
      sellerSignedAt: form.sellerSignedAt || undefined,
    });
  };

  const handleOpenSavedPurchasePrint = (item: UsedPurchase) => {
    setPrintTarget({
      id: item.id,
      progressiveNumber: item.progressiveNumber,
      sellerLastName: item.sellerLastName,
      sellerFirstName: item.sellerFirstName,
      sellerPhone: item.sellerPhone,
      documentType: item.documentType,
      documentNumber: item.documentNumber,
      documentIssueDate: item.documentIssueDate,
      documentExpiryDate: item.documentExpiryDate,
      brand: item.brand,
      model: item.model,
      imeiOrSerial: item.imeiOrSerial,
      purchasePrice: item.purchasePrice,
      paymentMethod: item.paymentMethod,
      purchaseDate: item.purchaseDate,
      purchaseTime: item.purchaseTime,
      purchasePlace: item.purchasePlace || defaultPurchasePlace,
      sellerSignature: item.sellerSignature,
      sellerSignedAt: item.sellerSignedAt,
    });
  };

  useEffect(() => {
    if (!customerDropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        sellerSectionRef.current &&
        !sellerSectionRef.current.contains(event.target as Node)
      ) {
        setCustomerDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [customerDropdownOpen]);

  const visibleBrands = useMemo(
    () =>
      getVisibleDeviceBrands(
        normalizeDeviceBrands(settings.deviceBrands),
        settings.hiddenDeviceBrands
      ),
    [settings.deviceBrands, settings.hiddenDeviceBrands]
  );

  const liveCustomerMatches = useMemo(() => {
    if (!customerDropdownOpen) return [];
    return findLiveCustomerMatches(customers, form.sellerLastName, form.sellerFirstName).slice(
      0,
      6
    );
  }, [customers, customerDropdownOpen, form.sellerLastName, form.sellerFirstName]);

  const todayIso = useMemo(() => getItalianDateInputValue(), []);
  const isDocumentExpired =
    Boolean(form.documentExpiryDate) && form.documentExpiryDate < todayIso;

  const handleSelectCustomerMatch = (customer: Customer) => {
    setForm((prev) => ({
      ...prev,
      sellerLastName: customer.lastName || prev.sellerLastName,
      sellerFirstName: customer.firstName || prev.sellerFirstName,
      sellerPhone: customer.phone || prev.sellerPhone,
    }));
    setCustomerDropdownOpen(false);
  };

  const handleSetCurrentDateTime = () => {
    const now = new Date();
    setForm((prev) => ({
      ...prev,
      purchaseDate: getItalianDateInputValue(now),
      purchaseTime: getItalianTimeInputValue(now),
    }));
  };

  const handleStartEditPurchase = (purchase: UsedPurchase) => {
    setActiveTab('acquisto');
    setForm({
      id: purchase.id,
      progressiveNumber: purchase.progressiveNumber || '',
      sellerLastName: purchase.sellerLastName,
      sellerFirstName: purchase.sellerFirstName,
      sellerPhone: purchase.sellerPhone,
      documentType: purchase.documentType,
      documentNumber: purchase.documentNumber,
      documentIssueDate: purchase.documentIssueDate,
      documentExpiryDate: purchase.documentExpiryDate,
      brand: purchase.brand,
      model: purchase.model,
      imeiOrSerial: purchase.imeiOrSerial,
      purchasePrice: purchase.purchasePrice,
      paymentMethod: purchase.paymentMethod,
      purchaseDate: purchase.purchaseDate,
      purchaseTime: purchase.purchaseTime,
      purchasePlace: purchase.purchasePlace || defaultPurchasePlace,
      sellerSignature: purchase.sellerSignature || '',
      sellerSignedAt: purchase.sellerSignedAt || '',
      documentAttachments: Array.isArray(purchase.documentAttachments)
        ? purchase.documentAttachments
        : [],
    });
    setQrOpen(false);
    setQrSessionToken(null);
    setQrError('');
    setDocQrOpen(false);
    setDocQrToken(null);
    setDocQrError('');
    setJustReceivedSignature(false);
    setDocUploadError('');
    setFormError('');
    setFormSuccess('');
    window.requestAnimationFrame(() => {
      purchaseFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleResetPurchaseForm = () => {
    setForm(createEmptyPurchaseForm(defaultPurchasePlace));
    setQrOpen(false);
    setQrSessionToken(null);
    setQrError('');
    setDocQrOpen(false);
    setDocQrToken(null);
    setDocQrError('');
    setJustReceivedSignature(false);
    setDocUploadError('');
    setFormError('');
  };

  const handleStartInlineEditNumber = (purchase: UsedPurchase) => {
    setInlineNumError('');
    setInlineEditNumId(purchase.id);
    setInlineEditNumValue(purchase.progressiveNumber || '');
  };

  const handleCancelInlineEditNumber = () => {
    setInlineEditNumId(null);
    setInlineEditNumValue('');
    setInlineNumError('');
  };

  const handleSaveInlineEditNumber = async (purchase: UsedPurchase) => {
    const cleaned = sanitizeUsedPurchaseProgressiveNumber(inlineEditNumValue);
    if (!cleaned) {
      setInlineNumError('Inserisci un numero modulo valido.');
      return;
    }
    setSavingInlineNum(true);
    setInlineNumError('');
    try {
      const saved = await onSaveUsedPurchase({
        ...purchase,
        progressiveNumber: cleaned,
      });
      if (form.id === purchase.id) {
        setForm((prev) => ({ ...prev, progressiveNumber: saved.progressiveNumber || cleaned }));
      }
      setInlineEditNumId(null);
      setInlineEditNumValue('');
    } catch (err) {
      setInlineNumError(
        err instanceof Error ? err.message : 'Impossibile aggiornare il numero modulo.'
      );
    } finally {
      setSavingInlineNum(false);
    }
  };

  const handleSubmitPurchase = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    const progressiveNumber = sanitizeUsedPurchaseProgressiveNumber(form.progressiveNumber);
    const sellerLastName = form.sellerLastName.trim();
    const sellerFirstName = form.sellerFirstName.trim();
    const sellerPhone = form.sellerPhone.trim();
    const documentType = form.documentType.trim();
    const documentNumber = form.documentNumber.trim().toUpperCase();
    const documentIssueDate = form.documentIssueDate.trim();
    const documentExpiryDate = form.documentExpiryDate.trim();
    const brand = form.brand.trim();
    const model = form.model.trim();
    const imeiOrSerial = sanitizeImeiOrSerial(form.imeiOrSerial);
    const purchasePrice = Number(form.purchasePrice || 0);
    const purchaseDate = form.purchaseDate.trim();
    const purchaseTime = form.purchaseTime.trim();

    if (!sellerLastName || !sellerFirstName) {
      setFormError('Inserisci sia il cognome sia il nome del venditore.');
      return;
    }
    if (!sellerPhone) {
      setFormError('Inserisci il numero di cellulare del venditore.');
      return;
    }
    if (!documentType || !documentNumber) {
      setFormError('Inserisci il tipo e il numero del documento di riconoscimento.');
      return;
    }
    if (!documentIssueDate || !documentExpiryDate) {
      setFormError('Inserisci sia la data di rilascio sia la data di scadenza del documento.');
      return;
    }
    if (documentExpiryDate < documentIssueDate) {
      setFormError(
        'La data di scadenza del documento non può essere precedente alla data di rilascio.'
      );
      return;
    }
    if (!brand || !model) {
      setFormError('Inserisci sia la marca sia il modello del dispositivo.');
      return;
    }
    if (!imeiOrSerial) {
      setFormError("Inserisci l'IMEI o il numero seriale del dispositivo.");
      return;
    }
    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
      setFormError('Inserisci un prezzo di acquisto valido maggiore di 0,00 €.');
      return;
    }
    if (!purchaseDate || !purchaseTime) {
      setFormError("Inserisci data e ora dell'acquisto.");
      return;
    }

    setSavingPurchase(true);
    try {
      const isEditingExisting = Boolean(form.id);
      const saved = await onSaveUsedPurchase({
        ...(form.id ? { id: form.id } : {}),
        ...(progressiveNumber ? { progressiveNumber } : {}),
        sellerLastName,
        sellerFirstName,
        sellerPhone,
        documentType,
        documentNumber,
        documentIssueDate,
        documentExpiryDate,
        brand,
        model,
        imeiOrSerial,
        purchasePrice,
        paymentMethod: form.paymentMethod,
        purchaseDate,
        purchaseTime,
        purchasePlace: form.purchasePlace.trim() || defaultPurchasePlace || undefined,
        sellerSignature: isValidPngSignatureDataUrl(form.sellerSignature)
          ? form.sellerSignature
          : undefined,
        sellerSignedAt:
          isValidPngSignatureDataUrl(form.sellerSignature) && form.sellerSignedAt
            ? form.sellerSignedAt
            : undefined,
        documentAttachments: form.documentAttachments,
      });
      setForm(createEmptyPurchaseForm(defaultPurchasePlace));
      setQrOpen(false);
      setQrSessionToken(null);
      setDocQrOpen(false);
      setDocQrToken(null);
      setJustReceivedSignature(false);
      setDocUploadError('');
      const assignedNum = saved?.progressiveNumber || progressiveNumber;
      setFormSuccess(
        isEditingExisting
          ? assignedNum
            ? `Scheda acquisto usato aggiornata (Modulo N. ${assignedNum}).`
            : 'Scheda acquisto usato aggiornata correttamente.'
          : assignedNum
            ? `Acquisto usato registrato correttamente (Modulo N. ${assignedNum}).`
            : 'Acquisto usato registrato correttamente.'
      );
      window.setTimeout(() => setFormSuccess(''), 4500);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Errore durante il salvataggio dell'acquisto."
      );
    } finally {
      setSavingPurchase(false);
    }
  };

  // --- Filtered register & summary stats ---
  const filteredPurchases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return usedPurchases
      .filter((item) => {
        if (paymentFilter !== 'all' && item.paymentMethod !== paymentFilter) {
          return false;
        }
        if (!q) return true;
        const haystack = [
          item.progressiveNumber || '',
          item.progressiveNumber ? `n. ${item.progressiveNumber}` : '',
          item.sellerLastName,
          item.sellerFirstName,
          `${item.sellerFirstName} ${item.sellerLastName}`,
          `${item.sellerLastName} ${item.sellerFirstName}`,
          item.sellerPhone,
          item.documentType,
          item.documentNumber,
          item.brand,
          item.model,
          item.imeiOrSerial,
          item.purchaseDate,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const aKey = `${a.purchaseDate || ''} ${a.purchaseTime || ''} ${a.createdAt || ''}`;
        const bKey = `${b.purchaseDate || ''} ${b.purchaseTime || ''} ${b.createdAt || ''}`;
        return bKey.localeCompare(aKey);
      });
  }, [usedPurchases, searchQuery, paymentFilter]);

  const totals = useMemo(() => {
    let totalAmount = 0;
    let cashAmount = 0;
    let transferAmount = 0;
    for (const item of filteredPurchases) {
      const price = Number(item.purchasePrice) || 0;
      totalAmount += price;
      if (item.paymentMethod === 'bonifico') transferAmount += price;
      else cashAmount += price;
    }
    return {
      count: filteredPurchases.length,
      totalAmount,
      cashAmount,
      transferAmount,
    };
  }, [filteredPurchases]);

  return (
    <div className="space-y-5">
      {/* Workspace Header & Section Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          {onGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna indietro'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Indietro</span>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              Usato
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Valutazione rapida dispositivi usati e registro acquisti da privati
            </p>
          </div>
        </div>

        {/* Two-Section Switcher */}
        <div
          role="tablist"
          aria-label="Sezioni usato"
          className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 self-start sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'valutazione'}
            onClick={() => setActiveTab('valutazione')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'valutazione'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Valutazione usato</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              ({savedLinks.length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'acquisto'}
            onClick={() => setActiveTab('acquisto')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'acquisto'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Acquisto usato</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              ({usedPurchases.length})
            </span>
          </button>
        </div>
      </div>

      {/* SECTION 1: VALUTAZIONE USATO */}
      {activeTab === 'valutazione' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Valutazione usato
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Apri i portali di valutazione per stimare il valore del dispositivo. Puoi modificare
                i link e aggiungere o rimuovere tasti in qualsiasi momento.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!editingLinks ? (
                <button
                  type="button"
                  onClick={openLinksEditor}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Personalizza tasti</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLinks(false);
                    setLinksError('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Chiudi modifica</span>
                </button>
              )}
            </div>
          </div>

          {linksSuccess && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="w-4 h-4 shrink-0" />
              <span>{linksSuccess}</span>
            </div>
          )}

          {linksError && (
            <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
              {linksError}
            </div>
          )}

          {!editingLinks ? (
            savedLinks.length === 0 ? (
              <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Nessun tasto di valutazione configurato
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Clicca su &ldquo;Personalizza tasti&rdquo; per aggiungere uno o più link di
                  valutazione oppure ripristinare quelli predefiniti.
                </p>
                <button
                  type="button"
                  onClick={openLinksEditor}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Configura tasti</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {savedLinks.map((item, idx) => {
                  const safeUrl = sanitizeUsedValuationUrl(item.url);
                  if (!safeUrl) return null;
                  const host = extractDisplayHostFromUrl(safeUrl);
                  return (
                    <a
                      key={item.id}
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800/80 hover:border-blue-400 dark:hover:border-blue-500 transition-all"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate mt-0.5">
                            {item.label}
                          </h3>
                        </div>
                        <span className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center text-slate-500 group-hover:text-blue-600 dark:group-hover:text-blue-400 group-hover:border-blue-300 dark:group-hover:border-blue-600 transition-colors shrink-0">
                          <ExternalLink className="w-4 h-4" />
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2">
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {host}
                        </span>
                        <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                          Apri portale
                        </span>
                      </div>
                    </a>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="space-y-2.5">
                {draftLinks.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                    Lista vuota. Aggiungi almeno un tasto oppure salva per lasciare la sezione senza
                    link rapidi.
                  </p>
                ) : (
                  draftLinks.map((row, idx) => (
                    <div
                      key={row.id}
                      className="grid grid-cols-1 md:grid-cols-[220px_1fr_auto] gap-2.5 items-center p-3 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Nome tasto #{idx + 1}
                        </label>
                        <input
                          type="text"
                          value={row.label}
                          maxLength={60}
                          placeholder={`Valutazione ${idx + 1}`}
                          onChange={(e) => handleUpdateDraftLink(idx, 'label', e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          Link (URL)
                        </label>
                        <div className="relative">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="url"
                            data-preserve-case="true"
                            value={row.url}
                            maxLength={500}
                            placeholder="https://..."
                            onChange={(e) => handleUpdateDraftLink(idx, 'url', e.target.value)}
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                          />
                        </div>
                      </div>
                      <div className="flex items-end gap-1 md:pt-5 justify-end">
                        <button
                          type="button"
                          onClick={() => handleMoveDraftLink(idx, -1)}
                          disabled={idx === 0}
                          title="Sposta su"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDraftLink(idx, 1)}
                          disabled={idx === draftLinks.length - 1}
                          title="Sposta giù"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftLink(idx)}
                          title="Rimuovi tasto"
                          className="p-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddDraftLink}
                    disabled={draftLinks.length >= MAX_USED_VALUATION_LINKS}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Aggiungi tasto link</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRestoreDefaultLinks}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Ripristina predefiniti (3)</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSaveValuationLinks}
                  disabled={savingLinks}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingLinks ? 'Salvataggio...' : 'Salva tasti valutazione'}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: ACQUISTO USATO */}
      {activeTab === 'acquisto' && (
        <div className="space-y-5">
          {/* Form Card */}
          <form
            ref={purchaseFormRef}
            onSubmit={handleSubmitPurchase}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {form.id ? 'Modifica acquisto usato' : 'Nuovo acquisto usato'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Inserisci i dati anagrafici, gli estremi del documento di riconoscimento, il
                  dispositivo e le condizioni di pagamento.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="used-purchase-progressive-number"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                  >
                    <Hash className="w-3.5 h-3.5 text-slate-400" />
                    <span>N. Modulo</span>
                  </label>
                  <input
                    id="used-purchase-progressive-number"
                    type="text"
                    maxLength={24}
                    data-preserve-case="true"
                    value={form.progressiveNumber}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        progressiveNumber: e.target.value,
                      }))
                    }
                    placeholder={`Auto (${nextAutoProgressiveNumber})`}
                    title="Generato automaticamente al salvataggio senza buchi; modificabile in qualsiasi momento"
                    className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
                {form.id && (
                  <button
                    type="button"
                    onClick={handleResetPurchaseForm}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Annulla modifica</span>
                  </button>
                )}
              </div>
            </div>

            {formSuccess && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Check className="w-4 h-4 shrink-0" />
                <span>{formSuccess}</span>
              </div>
            )}

            {formError && (
              <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            {/* Group 1: Dati venditore */}
            <div ref={sellerSectionRef} className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <User className="w-3.5 h-3.5" />
                <span>Dati venditore</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cognome *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sellerLastName}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, sellerLastName: e.target.value }));
                      setCustomerDropdownOpen(true);
                    }}
                    placeholder="Es. Rossi"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                  {liveCustomerMatches.length > 0 && (
                    <div className="absolute z-20 left-0 right-0 mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg overflow-hidden">
                      <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60">
                        <BookUser className="w-3 h-3" />
                        <span>Clienti in rubrica</span>
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                        {liveCustomerMatches.map((cust) => (
                          <li key={cust.id}>
                            <button
                              type="button"
                              onMouseDown={(ev) => {
                                ev.preventDefault();
                                handleSelectCustomerMatch(cust);
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {cust.lastName} {cust.firstName}
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                                {cust.phone}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nome *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.sellerFirstName}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, sellerFirstName: e.target.value }));
                      setCustomerDropdownOpen(true);
                    }}
                    placeholder="Es. Mario"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Cellulare *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.sellerPhone}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, sellerPhone: e.target.value }))
                    }
                    placeholder="Es. 333 1234567"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>
            </div>

            {/* Group 2: Documento di riconoscimento */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <FileBadge2 className="w-3.5 h-3.5" />
                <span>Documento di riconoscimento</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo documento di riconoscimento *
                  </label>
                  <select
                    required
                    value={form.documentType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, documentType: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  >
                    {USED_PURCHASE_DOCUMENT_TYPES.map((docType) => (
                      <option key={docType} value={docType}>
                        {docType}
                      </option>
                    ))}
                    {!USED_PURCHASE_DOCUMENT_TYPES.includes(form.documentType) &&
                      form.documentType && (
                        <option value={form.documentType}>{form.documentType}</option>
                      )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Numero documento *
                  </label>
                  <input
                    type="text"
                    required
                    data-preserve-case="true"
                    value={form.documentNumber}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        documentNumber: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="Es. CA12345AB"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data rilascio *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.documentIssueDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, documentIssueDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data scadenza *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.documentExpiryDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, documentExpiryDate: e.target.value }))
                    }
                    className={`w-full px-3 py-2 rounded-lg border bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                      isDocumentExpired
                        ? 'border-amber-400 dark:border-amber-600'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  />
                  {isDocumentExpired && (
                    <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mt-1">
                      Attenzione: documento risultato scaduto.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Group 3: Dispositivo */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Dati dispositivo</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Marca dispositivo *
                  </label>
                  <input
                    type="text"
                    required
                    list="used-purchase-brand-options"
                    value={form.brand}
                    onFocus={() => {
                      brandFocusRef.current = form.brand;
                    }}
                    onBlur={() => {
                      const currentVal = form.brand.trim();
                      if (currentVal && currentVal !== brandFocusRef.current.trim()) {
                        promptAddPresetIfMissing({
                          key: 'deviceBrands',
                          value: currentVal,
                        });
                      }
                    }}
                    onChange={(e) => setForm((prev) => ({ ...prev, brand: e.target.value }))}
                    placeholder="Es. Apple, Samsung, Xiaomi..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                  <datalist id="used-purchase-brand-options">
                    {visibleBrands.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Modello *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.model}
                    onChange={(e) => setForm((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder="Es. iPhone 14 Pro 256GB"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    IMEI / Seriale *
                  </label>
                  <input
                    type="text"
                    required
                    data-preserve-case="true"
                    value={form.imeiOrSerial}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        imeiOrSerial: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="Es. 356938035643809"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>
              </div>
            </div>

            {/* Group 4: Prezzo, Pagamento, Data e Ora */}
            <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <CreditCard className="w-3.5 h-3.5" />
                <span>Pagamento e data registrazione</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Prezzo di acquisto (€) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-400 pointer-events-none">
                      €
                    </span>
                    <EuroPriceInput
                      required
                      value={form.purchasePrice}
                      onValueChange={(amount) =>
                        setForm((prev) => ({ ...prev, purchasePrice: amount }))
                      }
                      className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo pagamento *
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, paymentMethod: 'contanti' }))
                      }
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        form.paymentMethod === 'contanti'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>Contanti</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, paymentMethod: 'bonifico' }))
                      }
                      className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        form.paymentMethod === 'bonifico'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Landmark className="w-3.5 h-3.5" />
                      <span>Bonifico</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data acquisto *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.purchaseDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, purchaseDate: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ora acquisto *
                    </label>
                    <button
                      type="button"
                      onClick={handleSetCurrentDateTime}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <CalendarClock className="w-3 h-3" />
                      <span>Adesso</span>
                    </button>
                  </div>
                  <input
                    type="time"
                    required
                    value={form.purchaseTime}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, purchaseTime: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Luogo (per modulo A4)
                  </label>
                  <div className="relative">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={form.purchasePlace}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, purchasePlace: e.target.value }))
                      }
                      placeholder={defaultPurchasePlace || 'Es. Milano'}
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Group 5: Documento allegato, Firma venditore (QR), Timbro e Stampa modulo A4 */}
            <div className="space-y-4 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Documenti, Firma venditore e Modulo A4</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={stampInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleQuickStampFileChange(e)}
                  />
                  {!savedShopStamp ? (
                    <button
                      type="button"
                      disabled={uploadingStamp}
                      onClick={() => stampInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {uploadingStamp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Stamp className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>Carica timbro negozio</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingStamp}
                      onClick={() => stampInputRef.current?.click()}
                      title="Timbro del negozio già salvato. Clicca solo se desideri sostituirlo."
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {uploadingStamp ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Stamp className="w-3 h-3" />
                      )}
                      <span>Modifica timbro</span>
                    </button>
                  )}
                </div>
              </div>

              {stampFeedback && (
                <div
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
                    stampFeedback.type === 'ok'
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {stampFeedback.text}
                </div>
              )}

              {/* Primary 3 action buttons requested */}
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={docInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleDocumentFilesChange(e)}
                />

                <button
                  type="button"
                  data-testid="used-purchase-upload-doc-btn"
                  disabled={
                    loadingDocQr ||
                    uploadingDocs ||
                    form.documentAttachments.length >= MAX_USED_PURCHASE_DOCUMENTS
                  }
                  onClick={() => void handleGenerateDocumentQr()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loadingDocQr || uploadingDocs ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>Carica documento</span>
                  {form.documentAttachments.length > 0 && (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      ({form.documentAttachments.length}/{MAX_USED_PURCHASE_DOCUMENTS})
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="used-purchase-qr-sign-btn"
                  disabled={loadingQr}
                  onClick={() => void handleGenerateSellerQr()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loadingQr ? (
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  ) : (
                    <QrCode className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>Carica firma venditore</span>
                  {isValidPngSignatureDataUrl(form.sellerSignature) && (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  )}
                </button>

                <button
                  type="button"
                  data-testid="used-purchase-print-module-btn"
                  onClick={handleOpenFormPrintPreview}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-900 dark:border-slate-200 bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold text-white dark:text-slate-950 transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Stampa modulo</span>
                </button>
              </div>

              {docUploadError && (
                <div className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {docUploadError}
                </div>
              )}

              {/* Document QR Upload Panel */}
              {docQrOpen && (
                <div
                  data-testid="used-purchase-doc-qr-panel"
                  data-photo-url={docQrUrl}
                  data-remote-mode={docQrRemoteMode ?? ''}
                  className="flex flex-col items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-4 text-center"
                >
                  <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>
                      Inquadra il QR Code con lo smartphone per fotografare o caricare il documento
                    </span>
                  </div>

                  {loadingDocQr || (!docQrImageUrl && !docQrError) ? (
                    <div className="my-3 flex h-[196px] w-[196px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3">
                      <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Attivazione link remoto e QR Code...
                      </span>
                    </div>
                  ) : docQrError ? (
                    <div
                      role="alert"
                      className="my-3 w-full max-w-md rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      {docQrError}
                    </div>
                  ) : (
                    <>
                      <div className="my-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                        <img
                          src={docQrImageUrl}
                          alt="QR Code caricamento documento di riconoscimento"
                          data-testid="used-purchase-doc-qr-image"
                          width={196}
                          height={196}
                          className="block h-[196px] w-[196px]"
                        />
                      </div>
                      <QrRemoteStatusBadge
                        remoteMode={docQrRemoteMode}
                        remoteNotice={docQrRemoteNotice}
                        testId="used-purchase-doc-remote-status"
                      />
                      <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          In attesa del documento dallo smartphone ({form.documentAttachments.length}/
                          {MAX_USED_PURCHASE_DOCUMENTS})
                        </span>
                        {docQrExpiresAt && (
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Validità: {formatRemainingTime(docQrRemainingMs)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                        Scatta fronte e retro del documento (o scegli un PDF/foto dal telefono): i
                        file compariranno automaticamente qui sotto.
                      </p>
                    </>
                  )}

                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateDocumentQr()}
                      disabled={loadingDocQr}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Rigenera QR Code</span>
                    </button>

                    {docQrUrl && !docQrError && (
                      <button
                        type="button"
                        onClick={() => void handleCopyDocQrLink()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {copiedDocQrLink ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Link copiato</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copia link</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={
                        uploadingDocs ||
                        form.documentAttachments.length >= MAX_USED_PURCHASE_DOCUMENTS
                      }
                      onClick={() => docInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Carica da PC</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDocQrOpen(false);
                        setDocQrToken(null);
                        setDocQrError('');
                        setShowManualDocQrLink(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Chiudi</span>
                    </button>
                  </div>

                  {showManualDocQrLink && docQrUrl && (
                    <div className="mt-3 w-full max-w-lg rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 text-left">
                      <p className="mb-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        Copia automatica bloccata: seleziona il link e premi Ctrl+C.
                      </p>
                      <input
                        type="text"
                        readOnly
                        value={docQrUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.currentTarget.select()}
                        aria-label="Link manuale caricamento documento"
                        className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Uploaded identity documents list */}
              {form.documentAttachments.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/35 p-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    <span>
                      Documenti allegati ({form.documentAttachments.length}/
                      {MAX_USED_PURCHASE_DOCUMENTS})
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">
                      JPG, PNG, WEBP o PDF
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {form.documentAttachments.map((doc) => {
                      const isPdf =
                        doc.mimeType === 'application/pdf' ||
                        doc.dataUrl.toLowerCase().endsWith('.pdf') ||
                        doc.dataUrl.startsWith('data:application/pdf');
                      return (
                        <div
                          key={doc.id}
                          className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2"
                        >
                          {isPdf ? (
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-rose-600 dark:text-rose-400">
                              <FileText className="w-5 h-5" />
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              title="Ingrandisci documento"
                              className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 cursor-pointer"
                            >
                              <img
                                src={doc.dataUrl}
                                alt={doc.name}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          )}
                          <div className="min-w-0 flex-1">
                            <p
                              className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100"
                              title={doc.name}
                            >
                              {doc.name}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {isPdf ? 'PDF' : 'Immagine'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!isPdf && (
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                title="Visualizza"
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <a
                              href={doc.dataUrl}
                              download={doc.name}
                              title="Scarica file"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleRemoveDocumentAttachment(doc.id)}
                              title="Rimuovi documento"
                              className="p-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Seller QR Code Panel */}
              {qrOpen && (
                <div
                  data-testid="used-purchase-qr-panel"
                  data-sign-url={qrSignUrl}
                  data-remote-mode={qrRemoteMode ?? ''}
                  className="flex flex-col items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-4 text-center"
                >
                  <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Smartphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                    <span>Inquadra il QR Code con il cellulare per la firma del venditore</span>
                  </div>

                  {loadingQr || (!qrImageUrl && !qrError) ? (
                    <div className="my-3 flex h-[196px] w-[196px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3">
                      <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Attivazione link remoto e QR Code...
                      </span>
                    </div>
                  ) : qrError ? (
                    <div
                      role="alert"
                      className="my-3 w-full max-w-md rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/50 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      {qrError}
                    </div>
                  ) : (
                    <>
                      <div className="my-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                        <img
                          src={qrImageUrl}
                          alt="QR Code acquisizione firma venditore"
                          data-testid="used-purchase-qr-image"
                          width={196}
                          height={196}
                          className="block h-[196px] w-[196px]"
                        />
                      </div>
                      <QrRemoteStatusBadge
                        remoteMode={qrRemoteMode}
                        remoteNotice={qrRemoteNotice}
                        testId="used-purchase-sign-remote-status"
                      />
                      <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          In attesa della firma del venditore...
                        </span>
                        {qrExpiresAt && (
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Validità: {formatRemainingTime(qrRemainingMs)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                        Appena il venditore conferma la firma dallo smartphone, verrà inserita
                        automaticamente in questo modulo e nella stampa A4.
                      </p>
                    </>
                  )}

                  <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateSellerQr()}
                      disabled={loadingQr}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Rigenera QR Code</span>
                    </button>

                    {qrSignUrl && !qrError && (
                      <button
                        type="button"
                        onClick={() => void handleCopySellerQrLink()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {copiedQrLink ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Link copiato</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copia link firma</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setQrOpen(false);
                        setQrSessionToken(null);
                        setQrError('');
                        setShowManualQrLink(false);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Chiudi</span>
                    </button>
                  </div>

                  {showManualQrLink && qrSignUrl && (
                    <div className="mt-3 w-full max-w-lg rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 p-2.5 text-left">
                      <p className="mb-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        Copia automatica bloccata: seleziona il link e premi Ctrl+C.
                      </p>
                      <input
                        type="text"
                        readOnly
                        value={qrSignUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.currentTarget.select()}
                        aria-label="Link manuale firma venditore"
                        className="w-full rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Acquired Seller Signature Preview */}
              {!qrOpen && isValidPngSignatureDataUrl(form.sellerSignature) && (
                <div
                  data-testid="used-purchase-signature-saved"
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <Check className="w-3.5 h-3.5" />
                      {justReceivedSignature
                        ? 'Firma venditore acquisita dal cellulare'
                        : 'Firma venditore acquisita'}
                      {form.sellerSignedAt && (
                        <span className="font-mono font-normal text-[11px] text-slate-500 dark:text-slate-400">
                          · {formatSignedTimestamp(form.sellerSignedAt)}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleGenerateSellerQr()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Nuova firma QR</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setJustReceivedSignature(false);
                          setForm((prev) => ({
                            ...prev,
                            sellerSignature: '',
                            sellerSignedAt: '',
                          }));
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Rimuovi firma</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex h-24 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2">
                    <img
                      src={form.sellerSignature}
                      alt="Anteprima firma venditore"
                      className="max-h-20 max-w-full object-contain select-none"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleResetPurchaseForm}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
              >
                Pulisci campi
              </button>
              <button
                type="submit"
                disabled={savingPurchase}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {savingPurchase
                    ? 'Salvataggio...'
                    : form.id
                      ? 'Aggiorna acquisto usato'
                      : 'Salva acquisto usato'}
                </span>
              </button>
            </div>
          </form>

          {/* Saved Purchases Register */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Registro acquisti usato
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                  {totals.count} {totals.count === 1 ? 'acquisto registrato' : 'acquisti registrati'}
                  {' · '}Totale: <strong className="text-slate-800 dark:text-slate-200">{formatEuro(totals.totalAmount)}</strong>
                  {' · '}Contanti: <span className="font-mono">{formatEuro(totals.cashAmount)}</span>
                  {' · '}Bonifico: <span className="font-mono">{formatEuro(totals.transferAmount)}</span>
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca n. modulo, venditore, documento, modello, IMEI..."
                    className="w-full sm:w-72 pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                  />
                </div>

                <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {(
                    [
                      { id: 'all', label: 'Tutti' },
                      { id: 'contanti', label: 'Contanti' },
                      { id: 'bonifico', label: 'Bonifico' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentFilter(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        paymentFilter === opt.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {inlineNumError && (
              <div className="mx-4 mt-3 flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span>{inlineNumError}</span>
                <button
                  type="button"
                  onClick={() => setInlineNumError('')}
                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {filteredPurchases.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {usedPurchases.length === 0
                  ? 'Nessun acquisto usato ancora registrato. Compila il modulo qui sopra per registrare il primo acquisto.'
                  : 'Nessun acquisto corrisponde ai filtri di ricerca attuali.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3.5 whitespace-nowrap">N. Modulo</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Data e ora</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Venditore</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Documento</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Dispositivo / IMEI</th>
                      <th className="py-2.5 px-3.5 whitespace-nowrap">Pagamento</th>
                      <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Prezzo</th>
                      <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Azioni</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {filteredPurchases.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-mono tabular-nums">
                          {inlineEditNumId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                autoFocus
                                maxLength={24}
                                data-preserve-case="true"
                                value={inlineEditNumValue}
                                onChange={(e) => setInlineEditNumValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleSaveInlineEditNumber(item);
                                  } else if (e.key === 'Escape') {
                                    handleCancelInlineEditNumber();
                                  }
                                }}
                                aria-label="Modifica numero progressivo modulo"
                                className="w-20 px-2 py-1 rounded border border-blue-400 dark:border-blue-500 bg-white dark:bg-slate-950 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                              />
                              <button
                                type="button"
                                disabled={savingInlineNum}
                                onClick={() => void handleSaveInlineEditNumber(item)}
                                title="Salva numero modulo"
                                className="p-1 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                              >
                                {savingInlineNum ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Check className="w-3 h-3" />
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={savingInlineNum}
                                onClick={handleCancelInlineEditNumber}
                                title="Annulla"
                                className="p-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:bg-slate-100 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white">
                                N. {item.progressiveNumber || '—'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleStartInlineEditNumber(item)}
                                title="Modifica numero modulo"
                                className="p-1 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Edit2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <div>{formatItalianDateLabel(item.purchaseDate)}</div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            {item.purchaseTime || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.sellerLastName} {item.sellerFirstName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {item.sellerPhone}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="text-slate-800 dark:text-slate-200 font-medium">
                            {item.documentType}{' '}
                            <span className="font-mono font-semibold text-slate-900 dark:text-white">
                              {item.documentNumber}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Ril. {formatItalianDateLabel(item.documentIssueDate)} · Scad.{' '}
                            {formatItalianDateLabel(item.documentExpiryDate)}
                            {(item.documentAttachments?.length ?? 0) > 0 && (
                              <span className="ml-1.5 font-sans font-semibold text-blue-600 dark:text-blue-400">
                                · {item.documentAttachments?.length}{' '}
                                {item.documentAttachments?.length === 1 ? 'allegato' : 'allegati'}
                              </span>
                            )}
                            {isValidPngSignatureDataUrl(item.sellerSignature) && (
                              <span className="ml-1.5 font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                                · Firmato
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {item.brand} {item.model}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {item.imeiOrSerial}
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                            {item.paymentMethod === 'bonifico' ? (
                              <>
                                <Landmark className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                <span>Bonifico</span>
                              </>
                            ) : (
                              <>
                                <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>Contanti</span>
                              </>
                            )}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatEuro(item.purchasePrice)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenSavedPurchasePrint(item)}
                              title="Stampa modulo A4"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStartEditPurchase(item)}
                              title="Modifica acquisto"
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteUsedPurchase(item)}
                              title="Elimina acquisto"
                              className="p-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* A4 Print Overlay */}
      {printTarget && (
        <PrintUsedPurchaseOverlay
          open={Boolean(printTarget)}
          purchase={printTarget}
          settings={settings}
          onUploadShopStamp={handleUploadShopStamp}
          onClose={() => setPrintTarget(null)}
        />
      )}

      {/* Document Image Lightbox Preview */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Anteprima documento ${previewDoc.name}`}
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="max-h-[90vh] max-w-3xl w-full overflow-hidden rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-4 py-3">
              <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                {previewDoc.name}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewDoc.dataUrl}
                  download={previewDoc.name}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Scarica</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[78vh] items-center justify-center overflow-auto bg-slate-100 dark:bg-slate-950 p-4">
              <img
                src={previewDoc.dataUrl}
                alt={previewDoc.name}
                className="max-h-[72vh] max-w-full rounded-lg object-contain shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
