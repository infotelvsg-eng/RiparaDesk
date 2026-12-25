import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Download,
  FileText,
  FolderKanban,
  FolderOpen,
  HardDriveDownload,
  Image as ImageIcon,
  KeyRound,
  Laptop,
  Layers,
  Loader2,
  Mail,
  Palette,
  PenTool,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Smartphone,
  Stamp,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_MEDIA_FOLDER,
  DEFAULT_SHOP_OPENING_HOURS,
  MAX_RETAINED_BACKUPS,
  formatAcceptanceDateTime,
  isAutoBackupDue,
  isValidEmailFormat,
  isValidPngSignatureDataUrl,
  normalizeAutoBackupSettings,
  normalizeEmailAddress,
  sanitizeBackupFolderPath,
  sanitizeMediaFolderPath,
  sanitizeShopLogoDataUrl,
} from '../../shared/logic';
import { normalizeAppTheme } from '../../shared/theme';
import type {
  AppThemeConfig,
  AutoBackupRecord,
  AutoBackupScope,
  BackupInfo,
  LicenseGateStatus,
  Operator,
  OperatorRole,
  PrintSettingsConfig,
  RepairTicket,
  ShopSettings,
} from '../../shared/types';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { FolderBrowserModal } from './FolderBrowserModal';
import {
  ReceiptConditionsSettingsPanel,
  RepairStatusesSettingsPanel,
} from './RepairSettingsPanels';
import { AppMemoryHealthPanel } from './AppMemoryHealthPanel';
import { DesktopAppPanel } from './DesktopAppPanel';
import { LicenseManagementPanel } from './LicenseManagementPanel';
import { PrintSettingsPanel } from './PrintSettingsPanel';
import { RepairSheetsManagementPanel } from './RepairSheetsManagementPanel';
import { ThemeCustomizerPanel } from './ThemeCustomizerPanel';

type SettingsSectionId =
  | 'tema'
  | 'centro'
  | 'stati'
  | 'condizioni'
  | 'stampa'
  | 'desktop'
  | 'salvataggio'
  | 'schede'
  | 'memoria'
  | 'licenze'
  | 'operatori';

type TechQrTarget =
  | { mode: 'draft'; operatorName: string; previousSignedAt?: string }
  | { mode: 'existing'; operatorId: string; operatorName: string; previousSignedAt?: string };

function formatRemainingQrTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface AppSettingsModalProps {
  open: boolean;
  settings: ShopSettings;
  repairs: RepairTicket[];
  backupInfo: BackupInfo | null;
  operators: Operator[];
  currentOperator: Operator;
  onSaveSettings: (next: ShopSettings) => Promise<void>;
  onRunBackupNow: (payload: {
    scope: AutoBackupScope;
    destinationFolder: string;
  }) => Promise<AutoBackupRecord>;
  onRefreshBackupInfo: () => Promise<void>;
  onCreateOperator: (payload: {
    username: string;
    displayName: string;
    role: OperatorRole;
    password: string;
    signatureDataUrl?: string;
    signatureSignedAt?: string;
  }) => Promise<void>;
  onUpdateOperatorSignature: (id: string, signatureDataUrl: string | null) => Promise<void>;
  onOperatorsUpdated?: (operators: Operator[]) => void;
  onSettingsUpdated?: (settings: ShopSettings) => void;
  onDatabaseRestored?: () => Promise<void>;
  onDeleteOperator: (id: string) => Promise<void>;
  licenseStatus?: LicenseGateStatus | null;
  onLicenseStatusChanged?: (status: LicenseGateStatus) => void;
  onClose: () => void;
}

async function compressLogoFile(file: File): Promise<string> {
  const readAsDataUrl = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Impossibile leggere il file immagine del logo'));
      reader.readAsDataURL(blob);
    });

  const rawDataUrl = await readAsDataUrl(file);
  let outputDataUrl = rawDataUrl;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Formato immagine non valido'));
      el.src = rawDataUrl;
    });

    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const isOpaqueJpeg = file.type === 'image/jpeg' || file.type === 'image/jpg';
      const compressed = isOpaqueJpeg
        ? canvas.toDataURL('image/jpeg', 0.88)
        : canvas.toDataURL('image/png');
      if (compressed.startsWith('data:image/')) {
        outputDataUrl = compressed;
      }
    }
  } catch {
    // Fallback to raw data URL if canvas resize is unavailable
  }

  return sanitizeShopLogoDataUrl(outputDataUrl);
}

export function AppSettingsModal({
  open,
  settings,
  repairs,
  backupInfo,
  operators,
  currentOperator,
  onSaveSettings,
  onRunBackupNow,
  onRefreshBackupInfo,
  onCreateOperator,
  onUpdateOperatorSignature,
  onOperatorsUpdated,
  onSettingsUpdated,
  onDatabaseRestored,
  onDeleteOperator,
  licenseStatus,
  onLicenseStatusChanged,
  onClose,
}: AppSettingsModalProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId | null>(null);
  const [draft, setDraft] = useState<ShopSettings>(() => structuredClone(settings));
  const [saving, setSaving] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [pickingFolderTarget, setPickingFolderTarget] = useState<'backup' | 'media' | null>(null);
  const [folderBrowserTarget, setFolderBrowserTarget] = useState<'backup' | 'media' | null>(null);
  const folderBrowserOpen = folderBrowserTarget !== null;
  const [inspectingRestoreFile, setInspectingRestoreFile] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<
    | {
        source: 'existing';
        filename: string;
        folder?: string;
        createdAt?: string;
        sizeBytes?: number;
      }
    | {
        source: 'upload';
        filename: string;
        createdAt?: string;
        counts: {
          repairs: number;
          customers: number;
          spares: number;
          appointments: number;
          reminders: number;
          mediaFiles: number;
        };
        file: File;
      }
    | null
  >(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [logoError, setLogoError] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [stampError, setStampError] = useState('');
  const [uploadingStamp, setUploadingStamp] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [newOp, setNewOp] = useState({
    displayName: '',
    username: '',
    role: 'tecnico' as OperatorRole,
    password: '',
  });
  const [opError, setOpError] = useState('');
  const [pendingTechSignature, setPendingTechSignature] = useState<{
    dataUrl: string;
    signedAt: string;
  } | null>(null);
  const [techQrTarget, setTechQrTarget] = useState<TechQrTarget | null>(null);
  const [techQrLoading, setTechQrLoading] = useState(false);
  const [techQrError, setTechQrError] = useState('');
  const [techQrToken, setTechQrToken] = useState<string | null>(null);
  const [techQrExpiresAt, setTechQrExpiresAt] = useState<number | null>(null);
  const [techQrSignUrl, setTechQrSignUrl] = useState('');
  const [techQrImageUrl, setTechQrImageUrl] = useState('');
  const [techQrRemainingMs, setTechQrRemainingMs] = useState(0);
  const [techQrCopied, setTechQrCopied] = useState(false);
  const [clearingSigOpId, setClearingSigOpId] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const stampInputRef = useRef<HTMLInputElement | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement | null>(null);
  const onOperatorsUpdatedRef = useRef(onOperatorsUpdated);
  onOperatorsUpdatedRef.current = onOperatorsUpdated;
  const onSettingsUpdatedRef = useRef(onSettingsUpdated);
  onSettingsUpdatedRef.current = onSettingsUpdated;

  const resetTechQrState = useCallback(() => {
    setTechQrTarget(null);
    setTechQrLoading(false);
    setTechQrError('');
    setTechQrToken(null);
    setTechQrExpiresAt(null);
    setTechQrSignUrl('');
    setTechQrImageUrl('');
    setTechQrRemainingMs(0);
    setTechQrCopied(false);
  }, []);

  const startTechQrSession = useCallback(async (target: TechQrTarget) => {
    setOpError('');
    setFeedback('');
    setTechQrTarget(target);
    setTechQrLoading(true);
    setTechQrError('');
    setTechQrCopied(false);
    setTechQrToken(null);
    setTechQrImageUrl('');
    setTechQrSignUrl('');
    try {
      const session = await api.createOperatorSignatureSession(
        target.mode === 'existing'
          ? { operatorId: target.operatorId, operatorName: target.operatorName }
          : { operatorName: target.operatorName }
      );
      const url = new URL(window.location.origin);
      url.searchParams.set('signToken', session.token);
      const fullUrl = url.toString();
      const qrDataUrl = await QRCode.toDataURL(fullUrl, {
        width: 220,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setTechQrToken(session.token);
      setTechQrExpiresAt(session.expiresAt);
      setTechQrSignUrl(fullUrl);
      setTechQrImageUrl(qrDataUrl);
      setTechQrRemainingMs(Math.max(0, session.expiresAt - Date.now()));
    } catch (err) {
      setTechQrError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il QR Code per la firma del tecnico.'
      );
    } finally {
      setTechQrLoading(false);
    }
  }, []);

  useEffect(() => {
    setDraft(structuredClone(settings));
  }, [settings]);

  useEffect(() => {
    if (open && activeSection === 'salvataggio') {
      void onRefreshBackupInfo();
    }
  }, [open, activeSection, onRefreshBackupInfo]);

  useEffect(() => {
    if (!open) {
      setActiveSection(null);
      setFeedback('');
      setErrorMsg('');
      setLogoError('');
      setOpError('');
      setEmailTouched(false);
      setPendingTechSignature(null);
      resetTechQrState();
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (
        folderBrowserOpen ||
        pendingRestore !== null ||
        techQrTarget !== null ||
        document.querySelector('[data-nested-modal="true"]')
      ) {
        return;
      }
      onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose, resetTechQrState, folderBrowserOpen, pendingRestore, techQrTarget]);

  // Countdown timer for active technician QR signature session
  useEffect(() => {
    if (!techQrTarget || !techQrExpiresAt) return;
    const update = () => setTechQrRemainingMs(Math.max(0, techQrExpiresAt - Date.now()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [techQrTarget, techQrExpiresAt]);

  // Poll technician QR signature status every 2s
  useEffect(() => {
    if (!techQrTarget || !techQrToken) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await api.getOperatorSignatureSessionStatus(techQrToken);
        if (!active) return;
        if (res.status === 'completed' && isValidPngSignatureDataUrl(res.signatureDataUrl)) {
          const signedAt = res.signedAt || new Date().toISOString();
          if (techQrTarget.mode === 'draft') {
            setPendingTechSignature({ dataUrl: res.signatureDataUrl, signedAt });
            if (res.settings) {
              onSettingsUpdatedRef.current?.(res.settings);
            }
            setFeedback(
              'Firma del tecnico acquisita e depositata automaticamente per le ricevute.'
            );
          } else {
            if (Array.isArray(res.operators)) {
              onOperatorsUpdatedRef.current?.(res.operators);
            }
            setFeedback(
              `Firma del tecnico ${techQrTarget.operatorName} salvata e pronta per le ricevute.`
            );
          }
          resetTechQrState();
        } else if (res.status === 'expired') {
          setTechQrError(
            'Il QR Code è scaduto. Premi «Rigenera QR Code» per crearne uno nuovo.'
          );
          setTechQrToken(null);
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
  }, [techQrTarget, techQrToken, resetTechQrState]);

  // Close QR panel automatically if WebSocket delivers an updated signature
  useEffect(() => {
    if (!techQrTarget) return;
    if (techQrTarget.mode === 'existing') {
      const updatedOp = operators.find((o) => o.id === techQrTarget.operatorId);
      if (
        updatedOp &&
        isValidPngSignatureDataUrl(updatedOp.signatureDataUrl) &&
        updatedOp.signatureSignedAt &&
        updatedOp.signatureSignedAt !== techQrTarget.previousSignedAt
      ) {
        setFeedback(
          `Firma del tecnico ${updatedOp.displayName} salvata e pronta per le ricevute.`
        );
        resetTechQrState();
      }
      return;
    }

    if (
      isValidPngSignatureDataUrl(settings.technicianSignature) &&
      settings.technicianSignatureSignedAt &&
      settings.technicianSignatureSignedAt !== techQrTarget.previousSignedAt
    ) {
      setPendingTechSignature({
        dataUrl: settings.technicianSignature,
        signedAt: settings.technicianSignatureSignedAt,
      });
      setFeedback('Firma del tecnico acquisita e depositata automaticamente per le ricevute.');
      resetTechQrState();
    }
  }, [operators, settings.technicianSignature, settings.technicianSignatureSignedAt, techQrTarget, resetTechQrState]);

  if (!open) return null;

  const activeTheme = normalizeAppTheme(draft.theme);
  const autoBackup = normalizeAutoBackupSettings(draft.autoBackup);
  const shopEmailInvalid = Boolean(
    emailTouched && draft.shopEmail.trim().length > 0 && !isValidEmailFormat(draft.shopEmail)
  );

  const sections: {
    id: SettingsSectionId;
    label: string;
    description: string;
    icon: typeof Palette;
  }[] = [
    {
      id: 'tema',
      label: 'Tema e Aspetto',
      description: 'Modalità chiara o scura, dimensione dei caratteri e colore principale.',
      icon: Palette,
    },
    {
      id: 'centro',
      label: 'Dati Centro Assistenza',
      description: 'Logo, nome centro, Partita IVA, indirizzo, telefono, mail e orario di lavoro.',
      icon: Building2,
    },
    {
      id: 'stati',
      label: 'Stati Riparazione e Contatori',
      description:
        'Visibilità, nome, colore, icona e ordine degli stati e dei contatori rapidi nella schermata Riparazioni.',
      icon: Layers,
    },
    {
      id: 'condizioni',
      label: 'Condizioni Ricevute',
      description:
        'Personalizza, aggiungi, rimuovi, modifica e ordina le clausole (privacy, GDPR, durata garanzia) nelle ricevute di accettazione e riparazione.',
      icon: FileText,
    },
    {
      id: 'stampa',
      label: 'Impostazioni di stampa',
      description:
        'Seleziona e configura le stampanti, il formato carta e la stampa diretta senza finestra di dialogo per Riparazione veloce e Scheda di riparazione.',
      icon: Printer,
    },
    {
      id: 'desktop',
      label: 'App Windows e Aggiornamenti',
      description:
        'Versione desktop Windows, cartella dati protetta, controllo e installazione degli aggiornamenti online automatici.',
      icon: Laptop,
    },
    {
      id: 'salvataggio',
      label: 'Impostazioni di salvataggio dati',
      description:
        'Database SQLite (gestionale.db), allegati separati (media/), salvataggio automatico in formato .db e ripristino.',
      icon: HardDriveDownload,
    },
    {
      id: 'schede',
      label: 'Gestione schede di riparazione',
      description:
        'Eliminazione schede per anno (con password admin e doppia conferma), esportazione e importazione multi-formato.',
      icon: FolderKanban,
    },
    {
      id: 'memoria',
      label: 'Gestione memoria e salute',
      description:
        'Svuota la cache dell’app senza perdere dati, ottimizza il database, pulisci allegati orfani e verifica l’integrità.',
      icon: Activity,
    },
    {
      id: 'licenze',
      label: 'Licenze e Seriali',
      description:
        'Stato licenza attiva, emissione seriali firmati per i clienti, gestione scadenze, postazioni e vendite del software.',
      icon: KeyRound,
    },
    ...(currentOperator.role === 'admin'
      ? [
          {
            id: 'operatori' as const,
            label: 'Operatori',
            description: 'Account e permessi per tecnici di laboratorio e addetti accettazione.',
            icon: Users,
          },
        ]
      : []),
  ];

  const handleSelectSection = (id: SettingsSectionId | null) => {
    setActiveSection(id);
    setFeedback('');
    setErrorMsg('');
    setLogoError('');
    setOpError('');
    resetTechQrState();
  };

  const persist = async (next: ShopSettings, message: string) => {
    setDraft(next);
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onSaveSettings(next);
      setFeedback(message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore durante il salvataggio.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeTheme = async (nextTheme: AppThemeConfig) => {
    await persist(
      { ...draft, theme: nextTheme },
      'Tema salvato e applicato su tutte le postazioni.'
    );
  };

  const handleSavePrintSettings = async (nextPrintSettings: PrintSettingsConfig) => {
    await persist(
      { ...draft, printSettings: nextPrintSettings },
      'Impostazioni di stampa salvate e sincronizzate su tutte le postazioni.'
    );
  };

  const handleSaveShopDetails = async () => {
    setEmailTouched(true);
    const normalizedEmail = normalizeEmailAddress(draft.shopEmail || '');
    if (!isValidEmailFormat(normalizedEmail)) {
      setErrorMsg('Formato e-mail non valido: usa la forma nome@dominio.it.');
      return;
    }
    await persist(
      {
        ...draft,
        shopEmail: normalizedEmail,
        shopOpeningHours:
          typeof draft.shopOpeningHours === 'string'
            ? draft.shopOpeningHours.trim()
            : DEFAULT_SHOP_OPENING_HOURS,
      },
      'Dati centro assistenza salvati e sincronizzati su tutte le postazioni.'
    );
  };

  const handleUploadLogo = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setLogoError('');
    if (!file.type.startsWith('image/')) {
      setLogoError('Seleziona un file immagine valido (PNG, JPG o WebP).');
      return;
    }
    setUploadingLogo(true);
    try {
      const dataUrl = await compressLogoFile(file);
      if (!dataUrl) {
        setLogoError('Impossibile elaborare il logo selezionato. Prova con un PNG o JPG.');
        return;
      }
      setDraft((prev) => ({ ...prev, shopLogo: dataUrl }));
    } catch {
      setLogoError('Errore durante il caricamento del logo.');
    } finally {
      setUploadingLogo(false);
      if (logoInputRef.current) {
        logoInputRef.current.value = '';
      }
    }
  };

  const handleUploadStamp = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setStampError('');
    if (!file.type.startsWith('image/')) {
      setStampError('Seleziona un file immagine valido (PNG, JPG o WebP).');
      return;
    }
    setUploadingStamp(true);
    try {
      const dataUrl = await compressLogoFile(file);
      if (!dataUrl) {
        setStampError('Impossibile elaborare il timbro selezionato. Prova con un PNG o JPG.');
        return;
      }
      setDraft((prev) => ({ ...prev, shopStamp: dataUrl }));
    } catch {
      setStampError('Errore durante il caricamento del timbro.');
    } finally {
      setUploadingStamp(false);
      if (stampInputRef.current) {
        stampInputRef.current.value = '';
      }
    }
  };

  const updateAutoBackupDraft = (patch: Partial<typeof autoBackup>) => {
    setDraft((prev) => ({
      ...prev,
      autoBackup: {
        ...normalizeAutoBackupSettings(prev.autoBackup),
        ...patch,
      },
    }));
  };

  const handleSaveAutoBackupSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedFolder = sanitizeBackupFolderPath(autoBackup.destinationFolder);
    const cleanedMediaFolder = sanitizeMediaFolderPath(autoBackup.mediaFolder);
    const nextConfig = {
      ...autoBackup,
      enabled: true,
      frequency: 'daily' as const,
      destinationFolder: cleanedFolder,
      mediaFolder: cleanedMediaFolder,
    };
    await persist(
      { ...draft, autoBackup: nextConfig },
      `Impostazioni SQLite salvate: backup in "${cleanedFolder}" e media in "${cleanedMediaFolder}".`
    );
    try {
      await onRefreshBackupInfo();
    } catch {
      // Keep current backup metadata if refresh temporarily fails
    }
  };

  const handleBackupNow = async () => {
    setFeedback('');
    setErrorMsg('');
    setRunningBackup(true);
    try {
      const cleanedFolder = sanitizeBackupFolderPath(autoBackup.destinationFolder);
      const record = await onRunBackupNow({
        scope: 'database',
        destinationFolder: cleanedFolder,
      });
      setFeedback(
        `Salvataggio completato in "${record.folder}": ${record.filename} (${(
          record.sizeBytes / 1024
        ).toFixed(1)} KB)`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Errore durante il salvataggio dei dati.');
    } finally {
      setRunningBackup(false);
    }
  };

  const handleOpenCustomFolderPicker = async (target: 'backup' | 'media' = 'backup') => {
    setFeedback('');
    setErrorMsg('');
    if (currentOperator.role !== 'admin') {
      setErrorMsg(
        'Solo un operatore Amministratore può selezionare una cartella di salvataggio personalizzata.'
      );
      return;
    }
    setPickingFolderTarget(target);
    try {
      const res = await api.pickBackupFolder();
      if (res.supported) {
        if (!res.cancelled && res.path) {
          if (target === 'media') {
            updateAutoBackupDraft({ mediaFolder: res.path });
          } else {
            updateAutoBackupDraft({ destinationFolder: res.path });
          }
          setFeedback(
            `Cartella ${target === 'media' ? 'media' : 'backup'} selezionata: "${res.path}". Premi «Salva impostazioni SQLite» per confermare.`
          );
        }
        return;
      }
      setFolderBrowserTarget(target);
    } catch {
      setFolderBrowserTarget(target);
    } finally {
      setPickingFolderTarget(null);
    }
  };

  const handleSelectRestoreFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (restoreFileInputRef.current) {
      restoreFileInputRef.current.value = '';
    }
    if (!file) return;
    setErrorMsg('');
    setFeedback('');
    if (currentOperator.role !== 'admin') {
      setErrorMsg('Solo un operatore Amministratore può ripristinare un database SQLite.');
      return;
    }
    setInspectingRestoreFile(true);
    try {
      const inspected = await api.inspectBackupFile(file);
      setPendingRestore({
        source: 'upload',
        filename: inspected.filename || file.name,
        createdAt: inspected.createdAt,
        counts: inspected.counts,
        file,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossibile leggere il file database SQLite selezionato (.db).'
      );
    } finally {
      setInspectingRestoreFile(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoringBackup(true);
    setErrorMsg('');
    setFeedback('');
    try {
      const result =
        pendingRestore.source === 'existing'
          ? await api.restoreBackup({
              source: 'existing',
              filename: pendingRestore.filename,
              folder: pendingRestore.folder,
            })
          : await api.restoreBackup({
              source: 'upload',
              file: pendingRestore.file,
            });

      setPendingRestore(null);
      if (onDatabaseRestored) {
        await onDatabaseRestored();
      } else {
        await onRefreshBackupInfo();
      }
      const safetyNote = result.safetyBackupFilename
        ? ` Backup di sicurezza SQLite creato: ${result.safetyBackupFilename}.`
        : '';
      const mediaNote =
        typeof result.counts.mediaFiles === 'number'
          ? ` e ${result.counts.mediaFiles} file allegati`
          : '';
      setFeedback(
        `Ripristino SQLite completato: ${result.counts.repairs} schede, ${result.counts.customers} clienti, ${result.counts.spares} ricambi/ordini, ${result.counts.appointments} appuntamenti${mediaNote} recuperati.${safetyNote}`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Errore durante il ripristino del database SQLite.'
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleDownloadBackup = async (record: AutoBackupRecord) => {
    setErrorMsg('');
    setDownloadingFile(record.filename);
    try {
      await api.downloadBackupFile(record.filename, record.folder);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossibile scaricare il backup.');
    } finally {
      setDownloadingFile(null);
    }
  };

  const handleCreateOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpError('');
    setFeedback('');
    try {
      await onCreateOperator({
        ...newOp,
        ...(newOp.role === 'tecnico' && pendingTechSignature
          ? {
              signatureDataUrl: pendingTechSignature.dataUrl,
              signatureSignedAt: pendingTechSignature.signedAt,
            }
          : {}),
      });
      setNewOp({ displayName: '', username: '', role: 'tecnico', password: '' });
      setPendingTechSignature(null);
      if (techQrTarget?.mode === 'draft') {
        resetTechQrState();
      }
      setFeedback('Nuovo operatore creato.');
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Errore creazione operatore');
    }
  };

  const handleCopyTechQrLink = async () => {
    if (!techQrSignUrl) return;
    const ok = await copyTextToClipboard(techQrSignUrl);
    if (ok) {
      setTechQrCopied(true);
      window.setTimeout(() => setTechQrCopied(false), 2000);
    } else {
      setOpError('Copia automatica bloccata dal browser: inquadra il QR Code dallo smartphone.');
    }
  };

  const handleClearExistingOperatorSignature = async (op: Operator) => {
    setOpError('');
    setFeedback('');
    setClearingSigOpId(op.id);
    try {
      await onUpdateOperatorSignature(op.id, null);
      setFeedback(`Firma rimossa per il tecnico ${op.displayName}.`);
    } catch (err) {
      setOpError(err instanceof Error ? err.message : 'Impossibile rimuovere la firma del tecnico.');
    } finally {
      setClearingSigOpId(null);
    }
  };

  const activeSectionMeta = sections.find((s) => s.id === activeSection) ?? null;

  return (
    <>
      <div
        data-testid="general-settings-fullscreen"
        className="fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 no-print"
        role="dialog"
        aria-modal="true"
        aria-label="Impostazioni generali dell'app"
      >
        {/* Full-screen Top Header */}
        <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                aria-label="Torna al gestionale"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Indietro</span>
              </button>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                <Settings className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
                    Impostazioni Generali
                  </h2>
                  {activeSectionMeta && (
                    <span className="hidden sm:inline-flex items-center rounded-md bg-[var(--app-accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--app-accent-soft-text)]">
                      {activeSectionMeta.label}
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {activeSectionMeta
                    ? activeSectionMeta.description
                    : 'Seleziona una sezione dalla barra laterale o dai riquadri per gestire tutte le impostazioni del laboratorio.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Chiudi impostazioni generali"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Chiudi</span>
            </button>
          </div>

          {/* Mobile / Tablet horizontal section tabs bar (desktop uses left sidebar) */}
          <div
            role="tablist"
            aria-label="Sezioni impostazioni generali"
            className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:hidden"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeSection === null}
              onClick={() => handleSelectSection(null)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeSection === null
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tutte le sezioni</span>
            </button>
            {sections.map((sec) => {
              const Icon = sec.icon;
              const isSelected = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleSelectSection(sec.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
        </header>

        {/* Full-screen Split Workspace: Persistent Left Sidebar (desktop) + Expansive Scrollable Content */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <aside
            aria-label="Navigazione impostazioni generali"
            className="hidden lg:flex w-64 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3"
          >
            <button
              type="button"
              data-settings-nav="overview"
              onClick={() => handleSelectSection(null)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                activeSection === null
                  ? 'bg-[var(--app-accent)] text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Settings
                className={`h-4 w-4 shrink-0 ${
                  activeSection === null ? 'text-white' : 'text-[var(--app-accent)]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Tutte le sezioni</span>
            </button>

            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

            {sections.map((sec) => {
              const Icon = sec.icon;
              const isSelected = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-settings-nav={sec.id}
                  aria-current={isSelected ? 'page' : undefined}
                  onClick={() => handleSelectSection(sec.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                    isSelected
                      ? 'bg-[var(--app-accent)] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isSelected ? 'text-white' : 'text-[var(--app-accent)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 leading-snug">{sec.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Full-Screen Content Canvas */}
          <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 sm:py-6">
            <div className="mx-auto w-full max-w-6xl">
              {errorMsg && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm font-medium text-red-700 dark:text-red-300"
                >
                  {errorMsg}
                </div>
              )}

              {/* Initial state: spacious full-screen section chooser */}
              {activeSection === null && (
                <div
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
                  role="group"
                  aria-label="Scegli sezione impostazioni"
                >
                  {sections.map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        data-testid={`general-settings-card-${sec.id}`}
                        onClick={() => handleSelectSection(sec.id)}
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 text-left transition-all hover:border-[var(--app-accent)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                              <Icon className="h-5 w-5" aria-hidden="true" />
                            </span>
                            <ArrowRight
                              className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--app-accent)]"
                              aria-hidden="true"
                            />
                          </div>
                          <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-100">
                            {sec.label}
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            {sec.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

          {/* Section 1: Tema e Aspetto dell'App */}
          {activeSection === 'tema' && (
            <section
              role="tabpanel"
              aria-label="Tema e Aspetto dell'App"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <Palette className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Tema e Aspetto dell’App
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Personalizza modalità chiara/scura e colore principale su tutte le postazioni.
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <ThemeCustomizerPanel
                  theme={activeTheme}
                  saving={saving}
                  onChangeTheme={(theme) => void handleChangeTheme(theme)}
                />
              </div>
            </section>
          )}

          {/* Section 2: Dati Centro Assistenza e IVA */}
          {activeSection === 'centro' && (
            <section
              role="tabpanel"
              aria-label="Dati Centro Assistenza e IVA"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <Building2 className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Dati Centro Assistenza e IVA
                </h3>
              </div>

              {/* Logo uploader */}
              <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                  {draft.shopLogo ? (
                    <img
                      src={draft.shopLogo}
                      alt={`Anteprima logo ${draft.shopName || 'Centro Assistenza'}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <ImageIcon
                      className="h-6 w-6 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Logo centro assistenza
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Carica il logo in formato PNG, JPG o WebP · Mostrato nella barra superiore e nelle ricevute stampate.
                  </p>

                  <input
                    ref={logoInputRef}
                    id="set-shop-logo-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadLogo(e.target.files)}
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                      <span>
                        {uploadingLogo
                          ? 'Caricamento...'
                          : draft.shopLogo
                            ? 'Cambia logo'
                            : 'Carica logo'}
                      </span>
                    </button>

                    {draft.shopLogo && (
                      <button
                        type="button"
                        onClick={() => {
                          setLogoError('');
                          setDraft((prev) => ({ ...prev, shopLogo: '' }));
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rimuovi logo</span>
                      </button>
                    )}
                  </div>

                  {logoError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {logoError}
                    </p>
                  )}
                </div>
              </div>

              {/* Shop Stamp uploader (used for Acquisto usato A4 module) */}
              <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
                  {draft.shopStamp ? (
                    <img
                      src={draft.shopStamp}
                      alt={`Anteprima timbro ${draft.shopName || 'Negozio'}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <Stamp
                      className="h-6 w-6 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Timbro del negozio (Firma acquirente · Acquisto usato)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Una volta caricato viene inserito automaticamente su tutti i moduli A4 di acquisto usato. Puoi modificarlo in qualsiasi momento.
                  </p>

                  <input
                    ref={stampInputRef}
                    id="set-shop-stamp-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadStamp(e.target.files)}
                  />

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={uploadingStamp}
                      onClick={() => stampInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                      <span>
                        {uploadingStamp
                          ? 'Caricamento...'
                          : draft.shopStamp
                            ? 'Modifica timbro'
                            : 'Carica timbro'}
                      </span>
                    </button>

                    {draft.shopStamp && (
                      <button
                        type="button"
                        onClick={() => {
                          setStampError('');
                          setDraft((prev) => ({ ...prev, shopStamp: '' }));
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 whitespace-nowrap"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Rimuovi timbro</span>
                      </button>
                    )}
                  </div>

                  {stampError && (
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">
                      {stampError}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="set-shop-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nome Centro
                  </label>
                  <input
                    id="set-shop-name"
                    type="text"
                    value={draft.shopName}
                    onChange={(e) => setDraft((p) => ({ ...p, shopName: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="set-shop-vat"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Partita IVA
                  </label>
                  <input
                    id="set-shop-vat"
                    type="text"
                    value={draft.shopVatNumber}
                    onChange={(e) => setDraft((p) => ({ ...p, shopVatNumber: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="set-shop-addr"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Indirizzo
                  </label>
                  <input
                    id="set-shop-addr"
                    type="text"
                    value={draft.shopAddress}
                    onChange={(e) => setDraft((p) => ({ ...p, shopAddress: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="set-shop-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Telefono
                  </label>
                  <input
                    id="set-shop-phone"
                    type="text"
                    value={draft.shopPhone}
                    onChange={(e) => setDraft((p) => ({ ...p, shopPhone: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="set-shop-email"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <Mail
                      className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <span>Mail</span>
                  </label>
                  <input
                    id="set-shop-email"
                    type="email"
                    aria-invalid={shopEmailInvalid}
                    value={draft.shopEmail}
                    onBlur={() => setEmailTouched(true)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        shopEmail: e.target.value.toLocaleLowerCase('it-IT'),
                      }))
                    }
                    placeholder="es. assistenza@centro.it"
                    className={`mt-1 w-full rounded-lg border bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                      shopEmailInvalid
                        ? 'border-red-400 dark:border-red-600 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-slate-300 dark:border-slate-700 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                    }`}
                  />
                  {shopEmailInvalid && (
                    <p className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
                      Formato e-mail non valido: usa la forma nome@dominio.it
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="set-vat-rate"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Aliquota IVA predefinita (%)
                  </label>
                  <input
                    id="set-vat-rate"
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={draft.defaultVatRate}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = raw === '' ? 22 : Number.parseFloat(raw);
                      const nextVat = Number.isFinite(parsed)
                        ? Math.min(100, Math.max(0, parsed))
                        : 22;
                      setDraft((p) => ({
                        ...p,
                        defaultVatRate: nextVat,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="set-shop-opening-hours"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    <Clock
                      className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <span>Orario di lavoro</span>
                  </label>
                  <textarea
                    id="set-shop-opening-hours"
                    rows={2}
                    value={draft.shopOpeningHours ?? DEFAULT_SHOP_OPENING_HOURS}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shopOpeningHours: e.target.value }))
                    }
                    placeholder={DEFAULT_SHOP_OPENING_HOURS}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveShopDetails()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Salva Dati Negozio</span>
                </button>
              </div>
            </section>
          )}

          {/* Section: Impostazioni di stampa */}
          {activeSection === 'stampa' && (
            <PrintSettingsPanel
              printSettings={draft.printSettings}
              saving={saving}
              onSavePrintSettings={handleSavePrintSettings}
            />
          )}

          {/* Section: App Windows e Aggiornamenti */}
          {activeSection === 'desktop' && <DesktopAppPanel />}

          {/* Section 3: Impostazioni di salvataggio dati */}
          {activeSection === 'salvataggio' && (
            <section
              role="tabpanel"
              aria-label="Impostazioni di salvataggio dati"
              data-testid="data-backup-settings-section"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
            >
              <div className="flex flex-col gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                    <HardDriveDownload className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Impostazioni di salvataggio dati (SQLite)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Gestisci il database SQLite (<span className="font-mono">gestionale.db</span>), gli allegati separati e i backup automatici in formato <span className="font-mono">.db</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="run-backup-now-btn"
                  disabled={runningBackup || saving}
                  onClick={() => void handleBackupNow()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <HardDriveDownload className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>{runningBackup ? 'Salvataggio SQLite...' : 'Esegui backup SQLite ora'}</span>
                </button>
              </div>

              {/* Stato live del motore SQLite e cartella allegati separati */}
              {backupInfo && (
                <div
                  data-testid="sqlite-storage-stats"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <div className="rounded-lg border border-emerald-200/90 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        Database SQLite attivo
                      </span>
                      <span className="font-mono text-[11px] font-bold">
                        {backupInfo.databaseSizeBytes >= 1024 * 1024
                          ? `${(backupInfo.databaseSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                          : `${(backupInfo.databaseSizeBytes / 1024).toFixed(1)} KB`}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-900/80 dark:text-emerald-300/80">
                      Archivio relazionale indicizzato <span className="font-mono font-semibold">{backupInfo.dbFileName}</span> in modalità WAL (salvataggi istantanei e protetti).
                    </p>
                    <p
                      className="mt-1 truncate font-mono text-[10px] text-emerald-800/70 dark:text-emerald-300/60"
                      title={backupInfo.dbFilePath}
                    >
                      {backupInfo.dbFilePath}
                    </p>
                  </div>
                  <div className="rounded-lg border border-blue-200/90 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-blue-950 dark:text-blue-200">
                      <span className="inline-flex items-center gap-1.5">
                        <ImageIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        Allegati su file separati
                      </span>
                      <span className="font-mono text-[11px] font-bold">
                        {backupInfo.mediaFilesCount} file ·{' '}
                        {backupInfo.mediaSizeBytes >= 1024 * 1024
                          ? `${(backupInfo.mediaSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                          : `${(backupInfo.mediaSizeBytes / 1024).toFixed(1)} KB`}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-blue-900/80 dark:text-blue-300/80">
                      Foto, PDF, firme PNG e logo salvati nella cartella dedicata <span className="font-mono font-semibold">{backupInfo.mediaFolder}</span> (inclusi nei backup <span className="font-mono">.db</span>).
                    </p>
                    <p
                      className="mt-1 truncate font-mono text-[10px] text-blue-800/70 dark:text-blue-300/60"
                      title={backupInfo.mediaFolderPath}
                    >
                      {backupInfo.mediaFolderPath}
                    </p>
                  </div>
                </div>
              )}

              <form onSubmit={(e) => void handleSaveAutoBackupSettings(e)} className="space-y-4">
                {/* Backup automatico giornaliero fisso al primo avvio + rotazione ultimi 10 backup */}
                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Backup automatico giornaliero e conservazione
                  </span>
                  <div className="rounded-lg border border-[var(--app-accent)]/50 bg-[var(--app-accent-soft)]/35 p-3.5 dark:bg-[var(--app-accent-soft)]/15 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                        <CalendarClock className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                        <span>Attivo ogni giorno al primo avvio dell’app (qualsiasi postazione)</span>
                      </span>
                      <span
                        data-testid="backup-retention-note"
                        className="text-[11px] font-semibold text-[var(--app-accent)]"
                      >
                        Mantiene gli ultimi {backupInfo?.maxRetainedBackups ?? MAX_RETAINED_BACKUPS} backup .db più recenti
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      Ogni giorno, al primo avvio dell’app da qualsiasi postazione, viene creato automaticamente un file <span className="font-mono">.db</span> SQLite autonomo con tutte le tabelle (schede riparazione, rubrica clienti, ricambi, ordini, preventivi, appuntamenti, promemoria e impostazioni) insieme ai file binari di foto, PDF, firme PNG e logo ({backupInfo?.attachmentsCount ?? 0} allegati). I backup oltre i {backupInfo?.maxRetainedBackups ?? MAX_RETAINED_BACKUPS} più recenti vengono rimossi automaticamente.
                    </p>
                  </div>
                </div>

                {/* Cartelle predefinite: Backup SQLite (.db) + Salvataggio Media/Allegati */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="auto-backup-folder"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>Cartella predefinita backup SQLite</span>
                    </label>
                    <div className="mt-1.5 space-y-2">
                      {backupInfo && backupInfo.availableFolders.length > 0 && (
                        <select
                          aria-label="Seleziona cartella esistente"
                          data-testid="backup-folder-select"
                          disabled={currentOperator.role !== 'admin'}
                          value={autoBackup.destinationFolder}
                          onChange={(e) => {
                            if (e.target.value === '__custom__') {
                              void handleOpenCustomFolderPicker('backup');
                            } else {
                              updateAutoBackupDraft({ destinationFolder: e.target.value });
                            }
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none disabled:opacity-60"
                        >
                          {!backupInfo.availableFolders.includes(autoBackup.destinationFolder) && (
                            <option value={autoBackup.destinationFolder}>
                              Cartella personalizzata: {autoBackup.destinationFolder}
                            </option>
                          )}
                          {backupInfo.availableFolders.map((folder) => (
                            <option key={folder} value={folder}>
                              Cartella esistente: {folder}
                            </option>
                          ))}
                          <option value="__custom__">+ Nuova cartella personalizzata...</option>
                        </select>
                      )}
                      <div className="flex items-center gap-2">
                        <input
                          id="auto-backup-folder"
                          data-testid="auto-backup-folder-input"
                          type="text"
                          data-preserve-case="true"
                          disabled={currentOperator.role !== 'admin'}
                          value={autoBackup.destinationFolder}
                          onChange={(e) =>
                            updateAutoBackupDraft({ destinationFolder: e.target.value })
                          }
                          placeholder="es. backups oppure C:\Backup\RiparaSoft"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:opacity-60"
                        />
                        <button
                          type="button"
                          data-testid="browse-backup-folder-btn"
                          disabled={pickingFolderTarget !== null || saving || currentOperator.role !== 'admin'}
                          onClick={() => void handleOpenCustomFolderPicker('backup')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                          title="Apri risorse file per selezionare la cartella di backup"
                        >
                          {pickingFolderTarget === 'backup' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                          )}
                          <span>Sfoglia...</span>
                        </button>
                      </div>
                    </div>
                    {backupInfo?.resolvedFolderPath && (
                      <p
                        className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                        title={backupInfo.resolvedFolderPath}
                      >
                        Percorso backup attivo: {backupInfo.resolvedFolderPath}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="auto-backup-media-folder"
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>Cartella predefinita salvataggio media</span>
                    </label>
                    <div className="mt-1.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <input
                          id="auto-backup-media-folder"
                          data-testid="auto-backup-media-folder-input"
                          type="text"
                          data-preserve-case="true"
                          disabled={currentOperator.role !== 'admin'}
                          value={autoBackup.mediaFolder || DEFAULT_MEDIA_FOLDER}
                          onChange={(e) =>
                            updateAutoBackupDraft({ mediaFolder: e.target.value })
                          }
                          placeholder="es. media oppure D:\RiparaSoft\Media"
                          className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:opacity-60"
                        />
                        <button
                          type="button"
                          data-testid="browse-media-folder-btn"
                          disabled={pickingFolderTarget !== null || saving || currentOperator.role !== 'admin'}
                          onClick={() => void handleOpenCustomFolderPicker('media')}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                          title="Apri risorse file per selezionare la cartella dei media e allegati"
                        >
                          {pickingFolderTarget === 'media' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                          )}
                          <span>Sfoglia...</span>
                        </button>
                      </div>
                      <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        Conserva in modo permanente foto, PDF, firme e logo generati nel tempo. Cambiando cartella, i media esistenti vengono copiati automaticamente nella nuova posizione.
                      </p>
                    </div>
                    {backupInfo?.mediaFolderPath && (
                      <p
                        className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400"
                        title={backupInfo.mediaFolderPath}
                      >
                        Percorso media attivo: {backupInfo.mediaFolderPath}
                      </p>
                    )}
                  </div>
                </div>

                {currentOperator.role !== 'admin' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    La modifica delle cartelle di salvataggio backup e media richiede un account Amministratore.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  {backupInfo &&
                  (sanitizeBackupFolderPath(autoBackup.destinationFolder) !==
                    backupInfo.destinationFolder ||
                    sanitizeMediaFolderPath(autoBackup.mediaFolder) !== backupInfo.mediaFolder) ? (
                    <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Modifiche alle cartelle non ancora salvate: premi «Salva impostazioni SQLite» per applicarle.
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    data-testid="save-backup-settings-btn"
                    disabled={saving || runningBackup || currentOperator.role !== 'admin'}
                    className="inline-flex items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>Salva impostazioni SQLite</span>
                  </button>
                </div>
              </form>

              {/* Ripristino da file database SQLite (.db) */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <RotateCcw className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                      <span>Ripristino da file database SQLite</span>
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Carica un file di backup SQLite <code className="font-mono">.db</code> (o <code className="font-mono">.sqlite</code>) per recuperare schede, clienti, ricambi, appuntamenti, impostazioni e allegati. Prima del ripristino viene creato automaticamente un backup SQLite di sicurezza.
                    </p>
                  </div>
                  <div className="shrink-0">
                    <input
                      ref={restoreFileInputRef}
                      type="file"
                      accept=".db,.sqlite,.sqlite3,application/x-sqlite3,application/vnd.sqlite3"
                      data-testid="restore-backup-file-input"
                      onChange={(e) => void handleSelectRestoreFile(e.target.files)}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      data-testid="choose-restore-file-btn"
                      disabled={restoringBackup || inspectingRestoreFile || currentOperator.role !== 'admin'}
                      onClick={() => restoreFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                    >
                      {inspectingRestoreFile ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--app-accent)]" aria-hidden="true" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                      )}
                      <span>
                        {inspectingRestoreFile ? 'Verifica file SQLite...' : 'Ripristina da file (.db)'}
                      </span>
                    </button>
                  </div>
                </div>

                {currentOperator.role !== 'admin' && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Il ripristino del database SQLite richiede un account Amministratore.
                  </p>
                )}

                {pendingRestore && (
                  <div
                    data-testid="restore-confirmation-box"
                    className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 space-y-2.5 dark:border-amber-700/70 dark:bg-amber-950/35"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <p className="font-bold text-amber-950 dark:text-amber-100">
                          Confermare il ripristino del database SQLite da «{pendingRestore.filename}»?
                        </p>
                        {pendingRestore.source === 'upload' ? (
                          <p className="text-amber-900 dark:text-amber-200">
                            Contenuto rilevato: <strong>{pendingRestore.counts.repairs}</strong> schede riparazione,{' '}
                            <strong>{pendingRestore.counts.customers}</strong> clienti,{' '}
                            <strong>{pendingRestore.counts.spares}</strong> ricambi/ordini,{' '}
                            <strong>{pendingRestore.counts.appointments}</strong> appuntamenti e{' '}
                            <strong>{pendingRestore.counts.mediaFiles}</strong> allegati
                            {pendingRestore.createdAt
                              ? ` (salvato il ${formatAcceptanceDateTime(pendingRestore.createdAt)})`
                              : ''}.
                          </p>
                        ) : (
                          <p className="text-amber-900 dark:text-amber-200">
                            Tutti i dati attuali nel database SQLite saranno sostituiti con quelli salvati in questo backup
                            {pendingRestore.createdAt
                              ? ` (${formatAcceptanceDateTime(pendingRestore.createdAt)})`
                              : ''}.
                          </p>
                        )}
                        <p className="text-[11px] text-amber-800 dark:text-amber-300">
                          Verrà salvata prima una copia SQLite di sicurezza automatica dello stato attuale. Gli account operatori e le password di accesso restano invariati.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        disabled={restoringBackup}
                        onClick={() => setPendingRestore(null)}
                        className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200"
                      >
                        Annulla
                      </button>
                      <button
                        type="button"
                        data-testid="confirm-restore-backup-btn"
                        disabled={restoringBackup}
                        onClick={() => void handleConfirmRestore()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        {restoringBackup ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{restoringBackup ? 'Ripristino SQLite...' : 'Conferma ripristino'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Stato salvataggio e storico ultimi 10 file .db nella cartella selezionata */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                    <CheckCircle2
                      className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>
                      Ultimo backup SQLite:{' '}
                      {autoBackup.lastBackupAt
                        ? formatAcceptanceDateTime(autoBackup.lastBackupAt)
                        : 'Nessuno ancora eseguito'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isAutoBackupDue(autoBackup)
                      ? 'Backup giornaliero: previsto al prossimo avvio dell’app'
                      : 'Backup di oggi completato · Prossimo: domani al primo avvio'}
                  </span>
                </div>

                {backupInfo && backupInfo.backups.length > 0 ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Storico backup SQLite ({backupInfo.backups.length} / {backupInfo.maxRetainedBackups ?? MAX_RETAINED_BACKUPS} più recenti):
                    </p>
                    <div
                      data-testid="backup-history-list"
                      className="divide-y divide-slate-200/70 dark:divide-slate-700/70 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-h-56 overflow-y-auto"
                    >
                      {backupInfo.backups.map((item) => (
                        <div
                          key={item.filename}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-mono font-semibold text-slate-800 dark:text-slate-100">
                              {item.filename}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Backup SQLite (.db) · {(item.sizeBytes / 1024).toFixed(1)} KB ·{' '}
                              {formatAcceptanceDateTime(item.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {currentOperator.role === 'admin' && (
                              <button
                                type="button"
                                disabled={restoringBackup}
                                onClick={() => {
                                  setErrorMsg('');
                                  setFeedback('');
                                  setPendingRestore({
                                    source: 'existing',
                                    filename: item.filename,
                                    folder: item.folder,
                                    createdAt: item.createdAt,
                                    sizeBytes: item.sizeBytes,
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-amber-300/80 bg-amber-50/70 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50 whitespace-nowrap"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Ripristina</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={downloadingFile === item.filename}
                              onClick={() => void handleDownloadBackup(item)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {downloadingFile === item.filename ? 'Scarico...' : 'Scarica'}
                              </span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Nessun file di backup SQLite (<span className="font-mono">.db</span>) presente nella cartella «{autoBackup.destinationFolder}».
                  </p>
                )}
              </div>
            </section>
          )}

          {/* Section 4: Gestione Operatori (solo Admin) */}
          {activeSection === 'operatori' && currentOperator.role === 'admin' && (
            <section
              role="tabpanel"
              aria-label="Operatori Postazioni"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Operatori Postazioni
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Crea account separati per tecnici di laboratorio e addetti all’accettazione.
                </p>
              </div>

              <form
                onSubmit={handleCreateOperator}
                className="grid grid-cols-1 gap-3 sm:grid-cols-5 sm:items-end"
              >
                <div>
                  <label
                    htmlFor="op-name"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Nome Completo
                  </label>
                  <input
                    id="op-name"
                    type="text"
                    required
                    value={newOp.displayName}
                    onChange={(e) => setNewOp((p) => ({ ...p, displayName: e.target.value }))}
                    placeholder="es. Luca Verdi"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="op-user"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Username
                  </label>
                  <input
                    id="op-user"
                    type="text"
                    required
                    data-preserve-case="true"
                    value={newOp.username}
                    onChange={(e) => setNewOp((p) => ({ ...p, username: e.target.value }))}
                    placeholder="es. luca"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label
                    htmlFor="op-role"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Ruolo
                  </label>
                    <select
                    id="op-role"
                    value={newOp.role}
                    onChange={(e) => {
                      const nextRole = e.target.value as OperatorRole;
                      setNewOp((p) => ({ ...p, role: nextRole }));
                      if (nextRole !== 'tecnico') {
                        setPendingTechSignature(null);
                        if (techQrTarget?.mode === 'draft') {
                          resetTechQrState();
                        }
                      }
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="tecnico">Tecnico</option>
                    <option value="accettazione">Accettazione</option>
                    <option value="admin">Amministratore</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="op-pass"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Password (min 6)
                  </label>
                  <input
                    id="op-pass"
                    type="password"
                    required
                    minLength={6}
                    value={newOp.password}
                    onChange={(e) => setNewOp((p) => ({ ...p, password: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Aggiungi</span>
                </button>
              </form>

              {/* Firma del tecnico via QR Code (visibile solo quando è selezionato il ruolo Tecnico) */}
              {newOp.role === 'tecnico' &&
                (() => {
                  const activeDepositedSignature =
                    pendingTechSignature ??
                    (isValidPngSignatureDataUrl(settings.technicianSignature)
                      ? {
                          dataUrl: settings.technicianSignature,
                          signedAt: settings.technicianSignatureSignedAt || '',
                        }
                      : null);

                  const handleRemoveDepositedTechSignature = async () => {
                    setPendingTechSignature(null);
                    if (isValidPngSignatureDataUrl(settings.technicianSignature)) {
                      await persist(
                        {
                          ...draft,
                          technicianSignature: '',
                          technicianSignatureSignedAt: '',
                          technicianSignatureName: '',
                        },
                        'Firma del tecnico rimossa.'
                      );
                    }
                  };

                  return (
                    <div
                      data-testid="new-technician-signature-box"
                      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <PenTool
                            className="h-4 w-4 shrink-0 text-[var(--app-accent)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                              Firma digitale del tecnico
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Acquisisci la firma tramite QR Code: verrà depositata e applicata automaticamente alle ricevute di accettazione e consegna.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="acquire-tech-signature-btn"
                            onClick={() =>
                              void startTechQrSession({
                                mode: 'draft',
                                operatorName:
                                  newOp.displayName.trim() ||
                                  newOp.username.trim() ||
                                  'Tecnico',
                                previousSignedAt: settings.technicianSignatureSignedAt,
                              })
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--app-accent)] bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-[var(--app-accent)] transition-colors hover:bg-[var(--app-accent-soft)] whitespace-nowrap"
                          >
                            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {activeDepositedSignature
                                ? 'Riacquisisci firma del tecnico'
                                : 'Acquisisci firma del tecnico'}
                            </span>
                          </button>

                          {activeDepositedSignature && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleRemoveDepositedTechSignature()}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/70 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:opacity-50 whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Rimuovi</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {activeDepositedSignature &&
                        isValidPngSignatureDataUrl(activeDepositedSignature.dataUrl) && (
                          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 px-3 py-2">
                            <div className="flex h-12 w-36 items-center justify-center rounded border border-slate-200 bg-white px-2">
                              <img
                                src={activeDepositedSignature.dataUrl}
                                alt="Anteprima firma del tecnico"
                                className="max-h-10 max-w-full object-contain"
                              />
                            </div>
                            <div className="text-xs">
                              <p className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>
                                  Firma depositata · Applicata automaticamente alle ricevute
                                </span>
                              </p>
                              {activeDepositedSignature.signedAt && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Acquisita il{' '}
                                  {formatAcceptanceDateTime(activeDepositedSignature.signedAt)}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                    </div>
                  );
                })()}

              {/* Pannello QR Code per acquisizione firma del tecnico (nuovo o esistente) */}
              {techQrTarget && (
                <div
                  data-testid="tech-signature-qr-panel"
                  data-sign-url={techQrSignUrl}
                  className="flex flex-col items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 px-5 py-4 text-center"
                >
                  <div className="mb-2 inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Smartphone className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                    <span>
                      Firma del tecnico: <strong>{techQrTarget.operatorName}</strong>
                    </span>
                  </div>

                  {techQrLoading || (!techQrImageUrl && !techQrError) ? (
                    <div className="my-3 flex h-[188px] w-[188px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <Loader2
                        className="h-7 w-7 animate-spin text-[var(--app-accent)]"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-slate-500">
                        Generazione QR Code...
                      </span>
                    </div>
                  ) : techQrError ? (
                    <div
                      role="alert"
                      className="my-3 w-full max-w-md rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      {techQrError}
                    </div>
                  ) : (
                    <>
                      <div className="my-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm">
                        <img
                          src={techQrImageUrl}
                          alt={`QR Code acquisizione firma tecnico ${techQrTarget.operatorName}`}
                          width={188}
                          height={188}
                          className="block h-[188px] w-[188px]"
                        />
                      </div>

                      <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <span
                            className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"
                            aria-hidden="true"
                          />
                          In attesa della firma dal cellulare...
                        </span>
                        {techQrExpiresAt && (
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            Validità: {formatRemainingQrTime(techQrRemainingMs)}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 max-w-md text-[11px] text-slate-500 dark:text-slate-400">
                        Inquadra il QR Code con lo smartphone: la firma verrà usata automaticamente nella sezione «Firma Tecnico» delle ricevute di accettazione e consegna.
                      </p>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      disabled={techQrLoading}
                      onClick={() => void startTechQrSession(techQrTarget)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Rigenera QR Code</span>
                    </button>

                    {techQrSignUrl && !techQrError && (
                      <button
                        type="button"
                        onClick={() => void handleCopyTechQrLink()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                      >
                        {techQrCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            <span>Link copiato</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copia link firma</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={resetTechQrState}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Chiudi</span>
                    </button>
                  </div>
                </div>
              )}

              {opError && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">{opError}</p>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {operators.map((op) => {
                  const hasValidTechSig =
                    op.role === 'tecnico' && isValidPngSignatureDataUrl(op.signatureDataUrl);
                  return (
                    <div
                      key={op.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {op.displayName}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            @{op.username} · {op.role}
                          </span>
                        </div>
                        {hasValidTechSig && op.signatureDataUrl && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="flex h-8 w-24 items-center justify-center rounded border border-slate-200 bg-white px-1.5">
                              <img
                                src={op.signatureDataUrl}
                                alt={`Firma del tecnico ${op.displayName}`}
                                className="max-h-7 max-w-full object-contain"
                              />
                            </div>
                            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              Firma acquisita
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {op.role === 'tecnico' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void startTechQrSession({
                                  mode: 'existing',
                                  operatorId: op.id,
                                  operatorName: op.displayName,
                                  previousSignedAt: op.signatureSignedAt,
                                })
                              }
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] whitespace-nowrap"
                            >
                              <QrCode className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                              <span>
                                {hasValidTechSig
                                  ? 'Aggiorna firma'
                                  : 'Acquisisci firma del tecnico'}
                              </span>
                            </button>

                            {hasValidTechSig && (
                              <button
                                type="button"
                                disabled={clearingSigOpId === op.id}
                                onClick={() => void handleClearExistingOperatorSignature(op)}
                                title={`Rimuovi firma di ${op.displayName}`}
                                aria-label={`Rimuovi firma del tecnico ${op.displayName}`}
                                className="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 disabled:opacity-50"
                              >
                                Rimuovi firma
                              </button>
                            )}
                          </>
                        )}

                        {op.id !== currentOperator.id && (
                          <button
                            type="button"
                            onClick={() => void onDeleteOperator(op.id)}
                            aria-label={`Rimuovi operatore ${op.displayName}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section: Stati Riparazione e Contatori Rapidi */}
          {activeSection === 'stati' && (
            <RepairStatusesSettingsPanel
              settings={settings}
              onSaveSettings={onSaveSettings}
              onFeedback={setFeedback}
              onError={setErrorMsg}
            />
          )}

          {/* Section: Condizioni Ricevute (Accettazione e Riparazione) */}
          {activeSection === 'condizioni' && (
            <ReceiptConditionsSettingsPanel
              settings={settings}
              onSaveSettings={onSaveSettings}
              onFeedback={setFeedback}
              onError={setErrorMsg}
            />
          )}

          {/* Section: Gestione schede di riparazione */}
          {activeSection === 'schede' && (
            <RepairSheetsManagementPanel
              repairs={repairs}
              statuses={settings.statuses}
              shopName={settings.shopName}
              onRepairsChanged={async () => {
                if (onDatabaseRestored) {
                  await onDatabaseRestored();
                }
              }}
            />
          )}

          {/* Section: Gestione memoria e salute dell'app */}
          {activeSection === 'memoria' && (
            <AppMemoryHealthPanel
              onRefreshWorkspace={onDatabaseRestored}
              onRefreshBackupInfo={onRefreshBackupInfo}
              onFeedback={setFeedback}
              onError={setErrorMsg}
            />
          )}

          {/* Section: Gestione Licenze e Seriali */}
          {activeSection === 'licenze' && (
            <LicenseManagementPanel
              isAdmin={currentOperator.role === 'admin'}
              shopName={settings.shopName}
              initialStatus={licenseStatus}
              onLicenseStatusChanged={onLicenseStatusChanged}
            />
          )}
            </div>
          </div>
        </div>

        {/* Full-screen Footer */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 sm:px-6">
          <span
            aria-live="polite"
            title={saving ? 'Salvataggio in corso...' : feedback}
            className="min-w-0 flex-1 truncate text-xs font-medium text-emerald-700 dark:text-emerald-400"
          >
            {saving ? 'Salvataggio in corso...' : feedback}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
          >
            Fatto
          </button>
        </footer>
      </div>

      <FolderBrowserModal
        open={folderBrowserOpen}
        initialPath={
          folderBrowserTarget === 'media'
            ? backupInfo?.mediaFolderPath || undefined
            : backupInfo?.resolvedFolderPath || undefined
        }
        onSelect={(selectedPath) => {
          const target = folderBrowserTarget;
          if (target === 'media') {
            updateAutoBackupDraft({ mediaFolder: selectedPath });
          } else {
            updateAutoBackupDraft({ destinationFolder: selectedPath });
          }
          setFolderBrowserTarget(null);
          setFeedback(
            `Cartella ${target === 'media' ? 'media' : 'backup'} selezionata: "${selectedPath}". Premi «Salva impostazioni SQLite» per confermare.`
          );
        }}
        onClose={() => setFolderBrowserTarget(null)}
      />
    </>
  );
}
