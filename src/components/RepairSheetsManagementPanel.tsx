import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  KeyRound,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { RepairTicket, StatusConfig } from '../../shared/types';
import {
  ALLOWED_REPAIR_IMPORT_EXTENSIONS,
  REPAIR_IMPORT_FIELDS,
  buildImportedRepairDrafts,
  buildRepairsExportTable,
  filterRepairsByYear,
  generateRepairsGoogleSheetsCsv,
  generateRepairsGoogleSheetsTsv,
  generateRepairsHtmlExport,
  generateRepairsPdfExport,
  generateRepairsRtfExport,
  generateRepairsXlsExport,
  groupRepairsByYear,
  isSupportedRepairImportFilename,
  type ColumnMatchAnalysis,
  type RepairColumnMappingTarget,
  type RepairExportFormat,
} from '../../shared/repairImportExport';
import { api } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';

interface RepairSheetsManagementPanelProps {
  repairs: RepairTicket[];
  statuses: StatusConfig[];
  shopName: string;
  onRepairsChanged: () => Promise<void>;
}

const EXPORT_FORMATS: {
  id: RepairExportFormat;
  label: string;
  ext: string;
  description: string;
}[] = [
  {
    id: 'xls',
    label: 'XLS per Excel',
    ext: '.xls',
    description: 'Foglio di calcolo compatibile con Microsoft Excel e LibreOffice.',
  },
  {
    id: 'pdf',
    label: 'PDF',
    ext: '.pdf',
    description: 'Documento pronto per stampa, archiviazione e re-importazione.',
  },
  {
    id: 'rtf',
    label: 'RTF',
    ext: '.rtf',
    description: 'Tabella formattata compatibile con Word, WordPad e Writer.',
  },
  {
    id: 'html',
    label: 'HTML',
    ext: '.html',
    description: 'Pagina web autonoma consultabile da qualsiasi browser.',
  },
  {
    id: 'google_sheets',
    label: 'Google Fogli',
    ext: '.csv',
    description: 'File UTF-8 pronto per File → Importa in Google Fogli.',
  },
];

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossibile leggere il file selezionato.'));
    reader.readAsDataURL(file);
  });
}

function getFieldLabel(target: RepairColumnMappingTarget): string {
  if (target === '__ignore__') return 'Non importare (escluso)';
  return REPAIR_IMPORT_FIELDS.find((f) => f.key === target)?.label || target;
}

interface ImportSessionState {
  filename: string;
  format: string;
  headers: string[];
  rows: string[][];
  analysis: ColumnMatchAnalysis[];
  unresolvedQueue: number[]; // column indices needing interactive confirmation
  queuePos: number; // index inside unresolvedQueue
  rowIndicesForCurrentCol: number[]; // row indices with non-empty value for current col
  rowCursor: number; // position inside rowIndicesForCurrentCol
  selectedTarget: RepairColumnMappingTarget;
  perColumn: Record<number, RepairColumnMappingTarget>;
  perCell: Record<string, RepairColumnMappingTarget>;
  phase: 'resolve_column' | 'preview';
}

export function RepairSheetsManagementPanel({
  repairs,
  statuses,
  shopName,
  onRepairsChanged,
}: RepairSheetsManagementPanelProps) {
  const yearBuckets = useMemo(() => groupRepairsByYear(repairs), [repairs]);

  const [panelFeedback, setPanelFeedback] = useState('');
  const [panelError, setPanelError] = useState('');

  // --- Popup 1: Elimina schede per anno ---
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteYear, setDeleteYear] = useState<number>(
    () => yearBuckets[0]?.year ?? new Date().getFullYear()
  );
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [adminPassword, setAdminPassword] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // --- Popup 2: Esporta schede ---
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportYear, setExportYear] = useState<string>('all');
  const [exportFormat, setExportFormat] = useState<RepairExportFormat>('xls');
  const [exportMessage, setExportMessage] = useState('');
  const [copiedSheets, setCopiedSheets] = useState(false);

  // --- Popup 3: Importa schede ---
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importParsing, setImportParsing] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSession, setImportSession] = useState<ImportSessionState | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!deleteModalOpen && !exportModalOpen && !importModalOpen) return;
    const handleNestedEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (deleteModalOpen && !deleteLoading) {
        setDeleteModalOpen(false);
        setDeleteStep(1);
        setAdminPassword('');
        setDeleteError('');
      } else if (exportModalOpen) {
        setExportModalOpen(false);
      } else if (importModalOpen && !importParsing && !importSubmitting) {
        setImportModalOpen(false);
        setImportError('');
        setImportSession(null);
      }
    };
    document.addEventListener('keydown', handleNestedEscape);
    return () => document.removeEventListener('keydown', handleNestedEscape);
  }, [deleteModalOpen, deleteLoading, exportModalOpen, importModalOpen, importParsing, importSubmitting]);

  const openDeleteModal = () => {
    setPanelFeedback('');
    setPanelError('');
    setDeleteYear(yearBuckets[0]?.year ?? new Date().getFullYear());
    setDeleteStep(1);
    setAdminPassword('');
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    if (deleteLoading) return;
    setDeleteModalOpen(false);
    setDeleteStep(1);
    setAdminPassword('');
    setDeleteError('');
  };

  const selectedDeleteCount = useMemo(
    () => yearBuckets.find((b) => b.year === deleteYear)?.count ?? 0,
    [yearBuckets, deleteYear]
  );

  const handleDeleteStep1Continue = async () => {
    setDeleteError('');
    if (selectedDeleteCount === 0) {
      setDeleteError(`Non ci sono schede di riparazione registrate nell’anno ${deleteYear}.`);
      return;
    }
    if (!adminPassword.trim()) {
      setDeleteError('Inserisci la password amministratore per continuare.');
      return;
    }
    setDeleteLoading(true);
    try {
      await api.verifyAdminPassword(adminPassword);
      setDeleteStep(2);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Password amministratore non valida.'
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleDeleteFinalConfirm = async () => {
    setDeleteError('');
    setDeleteLoading(true);
    try {
      const res = await api.deleteRepairsByYear({
        year: deleteYear,
        adminPassword,
        confirmStep1: true,
        confirmStep2: true,
      });
      await onRepairsChanged();
      setDeleteModalOpen(false);
      setDeleteStep(1);
      setAdminPassword('');
      setPanelFeedback(
        `Eliminate definitivamente ${res.deletedCount} ${res.deletedCount === 1 ? 'scheda' : 'schede'} dell’anno ${res.year}.`
      );
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Impossibile eliminare le schede selezionate.'
      );
    } finally {
      setDeleteLoading(false);
    }
  };

  // --- Export helpers ---
  const openExportModal = () => {
    setPanelFeedback('');
    setPanelError('');
    setExportYear('all');
    setExportFormat('xls');
    setExportMessage('');
    setCopiedSheets(false);
    setExportModalOpen(true);
  };

  const filteredExportRepairs = useMemo(() => {
    if (exportYear === 'all') return repairs;
    return filterRepairsByYear(repairs, Number(exportYear));
  }, [repairs, exportYear]);

  const handleRunExport = () => {
    setExportMessage('');
    if (filteredExportRepairs.length === 0) {
      setExportMessage('Nessuna scheda presente per il periodo selezionato.');
      return;
    }
    const table = buildRepairsExportTable(filteredExportRepairs, statuses);
    const scopeLabel = exportYear === 'all' ? 'totali' : exportYear;
    const title = `${shopName || 'RiparaSoft'} — Schede di riparazione (${
      exportYear === 'all' ? 'Totali' : `Anno ${exportYear}`
    })`;
    const baseFilename = `schede-riparazione-${scopeLabel}`;

    if (exportFormat === 'xls') {
      const xls = generateRepairsXlsExport(table, title);
      triggerBlobDownload(
        new Blob([xls], { type: 'application/vnd.ms-excel;charset=utf-8' }),
        `${baseFilename}.xls`
      );
    } else if (exportFormat === 'pdf') {
      const pdfBytes = generateRepairsPdfExport(table, title);
      const pdfArrayBuffer = new ArrayBuffer(pdfBytes.byteLength);
      new Uint8Array(pdfArrayBuffer).set(pdfBytes);
      triggerBlobDownload(
        new Blob([pdfArrayBuffer], { type: 'application/pdf' }),
        `${baseFilename}.pdf`
      );
    } else if (exportFormat === 'rtf') {
      const rtf = generateRepairsRtfExport(table, title);
      triggerBlobDownload(
        new Blob([rtf], { type: 'application/rtf;charset=utf-8' }),
        `${baseFilename}.rtf`
      );
    } else if (exportFormat === 'html') {
      const html = generateRepairsHtmlExport(table, title);
      triggerBlobDownload(
        new Blob([html], { type: 'text/html;charset=utf-8' }),
        `${baseFilename}.html`
      );
    } else {
      const csv = generateRepairsGoogleSheetsCsv(table);
      triggerBlobDownload(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
        `${baseFilename}-google-fogli.csv`
      );
    }

    const fmtLabel = EXPORT_FORMATS.find((f) => f.id === exportFormat)?.label || exportFormat;
    setPanelFeedback(
      `Esportate ${filteredExportRepairs.length} ${
        filteredExportRepairs.length === 1 ? 'scheda' : 'schede'
      } (${exportYear === 'all' ? 'Totali' : `Anno ${exportYear}`}) in formato ${fmtLabel}.`
    );
    setExportModalOpen(false);
  };

  const handleCopyForGoogleSheets = async () => {
    if (filteredExportRepairs.length === 0) return;
    const table = buildRepairsExportTable(filteredExportRepairs, statuses);
    const tsv = generateRepairsGoogleSheetsTsv(table);
    const ok = await copyTextToClipboard(tsv);
    if (ok) {
      setCopiedSheets(true);
      window.setTimeout(() => setCopiedSheets(false), 2500);
    } else {
      setExportMessage('Copia negli appunti non disponibile: usa il tasto Esporta per scaricare il file CSV.');
    }
  };

  // --- Import helpers ---
  const openImportModal = () => {
    setPanelFeedback('');
    setPanelError('');
    setImportError('');
    setImportSession(null);
    setImportModalOpen(true);
  };

  const closeImportModal = () => {
    if (importParsing || importSubmitting) return;
    setImportModalOpen(false);
    setImportError('');
    setImportSession(null);
  };

  const getNonEmptyRowIndices = (rows: string[][], colIdx: number): number[] => {
    const indices: number[] = [];
    for (let r = 0; r < rows.length; r += 1) {
      if ((rows[r][colIdx] || '').trim().length > 0) {
        indices.push(r);
      }
    }
    return indices;
  };

  const advanceToNextUnresolvedColumn = (
    session: ImportSessionState,
    nextQueuePos: number,
    nextPerColumn: Record<number, RepairColumnMappingTarget>,
    nextPerCell: Record<string, RepairColumnMappingTarget>
  ): ImportSessionState => {
    for (let pos = nextQueuePos; pos < session.unresolvedQueue.length; pos += 1) {
      const colIdx = session.unresolvedQueue[pos];
      const nonEmptyRows = getNonEmptyRowIndices(session.rows, colIdx);
      if (nonEmptyRows.length > 0) {
        const colAnalysis = session.analysis[colIdx];
        return {
          ...session,
          queuePos: pos,
          rowIndicesForCurrentCol: nonEmptyRows,
          rowCursor: 0,
          selectedTarget: (colAnalysis?.suggestedTarget || '__ignore__') as RepairColumnMappingTarget,
          perColumn: nextPerColumn,
          perCell: nextPerCell,
          phase: 'resolve_column',
        };
      }
    }
    return {
      ...session,
      perColumn: nextPerColumn,
      perCell: nextPerCell,
      phase: 'preview',
    };
  };

  const handleImportFileSelected = async (file: File | null) => {
    if (!file) return;
    setImportError('');
    if (!isSupportedRepairImportFilename(file.name)) {
      setImportError(
        'Formato file non supportato. Sono consentiti solo file XLS/XLSX (Excel), PDF, RTF, HTML o CSV/TSV (Google Fogli).'
      );
      return;
    }
    setImportParsing(true);
    try {
      const contentBase64 = await fileToBase64(file);
      const parsed = await api.parseRepairImportFile({
        filename: file.name,
        contentBase64,
      });

      const analysis: ColumnMatchAnalysis[] = parsed.analysis.map((item) => ({
        ...item,
        autoTarget: item.autoTarget as RepairColumnMappingTarget,
        suggestedTarget: item.suggestedTarget as RepairColumnMappingTarget,
      }));

      const initialPerColumn: Record<number, RepairColumnMappingTarget> = {};
      const unresolvedQueue: number[] = [];

      for (const col of analysis) {
        if (col.matchKind === 'exact') {
          initialPerColumn[col.columnIndex] = col.autoTarget;
        } else {
          initialPerColumn[col.columnIndex] = '__ignore__';
          if (getNonEmptyRowIndices(parsed.rows, col.columnIndex).length > 0) {
            unresolvedQueue.push(col.columnIndex);
          }
        }
      }

      const baseSession: ImportSessionState = {
        filename: file.name,
        format: parsed.format,
        headers: parsed.headers,
        rows: parsed.rows,
        analysis,
        unresolvedQueue,
        queuePos: 0,
        rowIndicesForCurrentCol: [],
        rowCursor: 0,
        selectedTarget: '__ignore__',
        perColumn: initialPerColumn,
        perCell: {},
        phase: 'preview',
      };

      const nextState = advanceToNextUnresolvedColumn(
        baseSession,
        0,
        initialPerColumn,
        {}
      );
      setImportSession(nextState);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Impossibile leggere il file selezionato.'
      );
    } finally {
      setImportParsing(false);
    }
  };

  const handleMappingDecision = (mode: 'cancel' | 'confirm_one' | 'confirm_all') => {
    if (!importSession || importSession.phase !== 'resolve_column') return;
    const colIdx = importSession.unresolvedQueue[importSession.queuePos];
    const currentRowIdx = importSession.rowIndicesForCurrentCol[importSession.rowCursor];
    const nextPerColumn = { ...importSession.perColumn };
    const nextPerCell = { ...importSession.perCell };

    if (mode === 'confirm_all') {
      // Apply selected target to current row AND all remaining rows for this column
      nextPerColumn[colIdx] = importSession.selectedTarget;
      for (let k = importSession.rowCursor; k < importSession.rowIndicesForCurrentCol.length; k += 1) {
        const rIdx = importSession.rowIndicesForCurrentCol[k];
        nextPerCell[`${rIdx}:${colIdx}`] = importSession.selectedTarget;
      }
      setImportSession(
        advanceToNextUnresolvedColumn(
          importSession,
          importSession.queuePos + 1,
          nextPerColumn,
          nextPerCell
        )
      );
      return;
    }

    // Either 'confirm_one' or 'cancel' (skip this cell)
    const cellValueTarget: RepairColumnMappingTarget =
      mode === 'cancel' ? '__ignore__' : importSession.selectedTarget;
    nextPerCell[`${currentRowIdx}:${colIdx}`] = cellValueTarget;

    const nextCursor = importSession.rowCursor + 1;
    if (nextCursor < importSession.rowIndicesForCurrentCol.length) {
      setImportSession({
        ...importSession,
        rowCursor: nextCursor,
        perColumn: nextPerColumn,
        perCell: nextPerCell,
      });
    } else {
      setImportSession(
        advanceToNextUnresolvedColumn(
          importSession,
          importSession.queuePos + 1,
          nextPerColumn,
          nextPerCell
        )
      );
    }
  };

  const previewDrafts = useMemo(() => {
    if (!importSession || importSession.phase !== 'preview') return [];
    return buildImportedRepairDrafts(
      importSession.rows,
      {
        perColumn: importSession.perColumn,
        perCell: importSession.perCell,
      },
      statuses
    );
  }, [importSession, statuses]);

  const handleExecuteImport = async () => {
    if (!importSession || previewDrafts.length === 0) return;
    setImportError('');
    setImportSubmitting(true);
    try {
      const res = await api.importRepairsBulk(previewDrafts);
      await onRepairsChanged();
      setImportModalOpen(false);
      setImportSession(null);
      setPanelFeedback(
        `Importate correttamente ${res.importedCount} ${
          res.importedCount === 1 ? 'scheda' : 'schede'
        } di riparazione dal file «${importSession.filename}».`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Errore durante il caricamento delle schede.'
      );
    } finally {
      setImportSubmitting(false);
    }
  };

  const currentColIdx =
    importSession && importSession.phase === 'resolve_column'
      ? importSession.unresolvedQueue[importSession.queuePos]
      : -1;
  const currentColAnalysis =
    importSession && currentColIdx >= 0 ? importSession.analysis[currentColIdx] : null;
  const currentRowIdx =
    importSession && importSession.phase === 'resolve_column'
      ? importSession.rowIndicesForCurrentCol[importSession.rowCursor]
      : -1;
  const currentCellValue =
    importSession && currentRowIdx >= 0 && currentColIdx >= 0
      ? importSession.rows[currentRowIdx]?.[currentColIdx] || ''
      : '';

  return (
    <section
      role="tabpanel"
      aria-label="Gestione schede di riparazione"
      data-testid="repair-sheets-management-section"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
    >
      <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-800 pb-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
          <FolderKanban className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Gestione schede di riparazione
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Eliminazione selettiva per anno, esportazione multi-formato e importazione guidata con associazione campi.
          </p>
        </div>
      </div>

      {/* Summary bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          Schede presenti nel database: <strong className="font-mono">{repairs.length}</strong>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {yearBuckets.length === 0 ? (
            <span className="text-slate-500 dark:text-slate-400">Nessuna scheda archiviata</span>
          ) : (
            yearBuckets.map((b) => (
              <span
                key={b.year}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                {b.year}: {b.count}
              </span>
            ))
          )}
        </div>
      </div>

      {panelFeedback && (
        <div
          role="status"
          data-testid="repair-sheets-feedback"
          className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{panelFeedback}</span>
        </div>
      )}

      {panelError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {panelError}
        </div>
      )}

      {/* 3 Primary Action Cards */}
      <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {/* Tasto 1: Elimina schede per anno */}
        <div className="flex flex-col justify-between rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-4">
          <div>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
              Elimina schede per anno
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Seleziona un anno e rimuovi definitivamente tutte le schede create solo in quell’anno. Richiede password admin e doppia conferma.
            </p>
          </div>
          <button
            type="button"
            data-testid="open-delete-repairs-year-btn"
            onClick={openDeleteModal}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Elimina schede per anno</span>
          </button>
        </div>

        {/* Tasto 2: Esporta schede */}
        <div className="flex flex-col justify-between rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4">
          <div>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400">
              <Download className="h-4 w-4" aria-hidden="true" />
            </span>
            <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
              Esporta schede
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Esporta le schede di un anno specifico oppure tutte le schede in formato XLS (Excel), PDF, RTF, HTML o Google Fogli.
            </p>
          </div>
          <button
            type="button"
            data-testid="open-export-repairs-btn"
            onClick={openExportModal}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Esporta schede</span>
          </button>
        </div>

        {/* Tasto 3: Importa schede */}
        <div className="flex flex-col justify-between rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4">
          <div>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
              <Upload className="h-4 w-4" aria-hidden="true" />
            </span>
            <h4 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">
              Importa schede
            </h4>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Importa solo file XLS (Excel), PDF, RTF, HTML o Google Fogli con riconoscimento automatico e associazione guidata delle colonne.
            </p>
          </div>
          <button
            type="button"
            data-testid="open-import-repairs-btn"
            onClick={openImportModal}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Importa schede</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* POPUP 1: Elimina schede per anno (Password Admin + Doppia Conferma) */}
      {/* ================================================================= */}
      {deleteModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Elimina schede per anno"
          data-nested-modal="true"
          data-testid="delete-repairs-year-modal"
          onClick={closeDeleteModal}
        >
          <div
            className="w-full max-w-md rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Elimina schede per anno
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {deleteStep === 1
                      ? 'Passaggio 1 di 2 · Selezione anno e verifica password amministratore'
                      : 'Passaggio 2 di 2 · Seconda conferma irreversibile'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                aria-label="Chiudi popup elimina schede per anno"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {deleteError && (
              <div
                role="alert"
                data-testid="delete-year-error"
                className="mt-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
              >
                {deleteError}
              </div>
            )}

            {deleteStep === 1 ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="delete-repairs-year-select"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Anno delle schede da eliminare
                  </label>
                  {yearBuckets.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                      Non è presente alcuna scheda di riparazione nel database.
                    </p>
                  ) : (
                    <select
                      id="delete-repairs-year-select"
                      data-testid="delete-repairs-year-select"
                      value={deleteYear}
                      onChange={(e) => {
                        setDeleteYear(Number(e.target.value));
                        setDeleteError('');
                      }}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                    >
                      {yearBuckets.map((b) => (
                        <option key={b.year} value={b.year}>
                          Anno {b.year} — {b.count} {b.count === 1 ? 'scheda' : 'schede'}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                  <strong>Attenzione:</strong> verranno eliminate solo le{' '}
                  <strong>
                    {selectedDeleteCount} {selectedDeleteCount === 1 ? 'scheda' : 'schede'}
                  </strong>{' '}
                  create nell’anno <strong>{deleteYear}</strong>. Le schede degli altri anni non saranno toccate. L’operazione è <strong>irreversibile</strong>.
                </div>

                <div>
                  <label
                    htmlFor="delete-repairs-admin-password"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
                    <span>Password amministratore *</span>
                  </label>
                  <input
                    id="delete-repairs-admin-password"
                    data-testid="delete-repairs-admin-password"
                    type="password"
                    autoComplete="current-password"
                    value={adminPassword}
                    onChange={(e) => {
                      setAdminPassword(e.target.value);
                      setDeleteError('');
                    }}
                    placeholder="Inserisci la password amministratore"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeDeleteModal}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Annulla
                  </button>
                  <button
                    type="button"
                    data-testid="delete-year-step1-btn"
                    disabled={deleteLoading || yearBuckets.length === 0}
                    onClick={() => void handleDeleteStep1Continue()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {deleteLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Conferma (1 di 2)</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border-2 border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/50 p-3.5 text-xs leading-relaxed text-red-900 dark:text-red-100">
                  <p className="font-bold uppercase tracking-wide text-red-700 dark:text-red-300">
                    Seconda conferma obbligatoria — Azione irreversibile
                  </p>
                  <p className="mt-1.5">
                    Stai per eliminare in modo permanente{' '}
                    <strong>
                      {selectedDeleteCount} {selectedDeleteCount === 1 ? 'scheda' : 'schede'}
                    </strong>{' '}
                    create esclusivamente nell’anno <strong>{deleteYear}</strong>. Una volta confermato non sarà possibile recuperarle senza un backup precedente.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={deleteLoading}
                    onClick={() => {
                      setDeleteStep(1);
                      setDeleteError('');
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Torna indietro
                  </button>
                  <button
                    type="button"
                    data-testid="delete-year-step2-btn"
                    disabled={deleteLoading}
                    onClick={() => void handleDeleteFinalConfirm()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    {deleteLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    <span>Conferma definitiva (2 di 2) · Elimina</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* POPUP 2: Esporta schede (Anno o Totali · XLS, PDF, RTF, HTML, Google Fogli) */}
      {/* ================================================================= */}
      {exportModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Esporta schede di riparazione"
          data-nested-modal="true"
          data-testid="export-repairs-modal"
          onClick={() => setExportModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400">
                  <Download className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Esporta schede di riparazione
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Scegli l’anno di riferimento (oppure tutte le schede) e il formato file desiderato.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportModalOpen(false)}
                aria-label="Chiudi popup esporta schede"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {exportMessage && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200"
              >
                {exportMessage}
              </div>
            )}

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="export-repairs-year-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Periodo da esportare
                </label>
                <select
                  id="export-repairs-year-select"
                  data-testid="export-repairs-year-select"
                  value={exportYear}
                  onChange={(e) => setExportYear(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value="all">
                    Tutte le schede (Totali — {repairs.length} {repairs.length === 1 ? 'scheda' : 'schede'})
                  </option>
                  {yearBuckets.map((b) => (
                    <option key={b.year} value={String(b.year)}>
                      Anno {b.year} — {b.count} {b.count === 1 ? 'scheda' : 'schede'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Formato di esportazione
                </span>
                <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EXPORT_FORMATS.map((fmt) => {
                    const selected = exportFormat === fmt.id;
                    return (
                      <button
                        key={fmt.id}
                        type="button"
                        data-testid={`export-format-${fmt.id}`}
                        aria-pressed={selected}
                        onClick={() => setExportFormat(fmt.id)}
                        className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/80 dark:border-blue-500 dark:bg-blue-950/50'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <FileSpreadsheet
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            selected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {fmt.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {fmt.ext}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                            {fmt.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                {exportFormat === 'google_sheets' ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyForGoogleSheets()}
                    disabled={filteredExportRepairs.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                  >
                    {copiedSheets ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        <span>Copiato per Google Fogli</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Copia per incolla in Google Fogli</span>
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Schede selezionate: <strong>{filteredExportRepairs.length}</strong>
                  </span>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExportModalOpen(false)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    Chiudi
                  </button>
                  <button
                    type="button"
                    data-testid="export-repairs-submit-btn"
                    disabled={filteredExportRepairs.length === 0}
                    onClick={handleRunExport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Esporta ({filteredExportRepairs.length})</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* POPUP 3: Importa schede (Solo XLS/XLSX, PDF, RTF, HTML, Google Fogli) */}
      {/* ================================================================= */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Importa schede di riparazione"
          data-nested-modal="true"
          data-testid="import-repairs-modal"
          onClick={closeImportModal}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Importa schede di riparazione
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {!importSession
                      ? 'Formati consentiti: XLS/XLSX (Excel), PDF, RTF, HTML o Google Fogli (CSV/TSV).'
                      : importSession.phase === 'resolve_column'
                        ? `Associazione campo importato · File «${importSession.filename}»`
                        : `Riepilogo importazione · File «${importSession.filename}»`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeImportModal}
                aria-label="Chiudi popup importa schede"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {importError && (
                <div
                  role="alert"
                  data-testid="import-repairs-error"
                  className="mb-4 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300"
                >
                  {importError}
                </div>
              )}

              {/* Phase 1: Pick file */}
              {!importSession && (
                <div className="space-y-4">
                  <div className="rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-6 text-center">
                    <FileText className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Seleziona il file contenente le schede da importare
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Solo file <strong>XLS / XLSX</strong> (Excel), <strong>PDF</strong>,{' '}
                      <strong>RTF</strong>, <strong>HTML</strong> oppure{' '}
                      <strong>CSV / TSV</strong> esportati da Google Fogli.
                    </p>

                    <input
                      ref={importFileInputRef}
                      type="file"
                      data-testid="import-repairs-file-input"
                      accept={ALLOWED_REPAIR_IMPORT_EXTENSIONS.join(',')}
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null;
                        e.target.value = '';
                        void handleImportFileSelected(file);
                      }}
                      className="sr-only"
                    />

                    <button
                      type="button"
                      disabled={importParsing}
                      onClick={() => importFileInputRef.current?.click()}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {importParsing ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Analisi colonne in corso...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Scegli file da importare</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-slate-800 dark:text-slate-100">
                      Come funziona il riconoscimento automatico dei campi:
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4">
                      <li>Le colonne con lo stesso nome del database interno vengono associate automaticamente.</li>
                      <li>Se una colonna ha un nome diverso (es. «Nome» invece di «Nome» e «Cognome») o non è presente nel database, ti verrà chiesto tramite popup a quale campo associarla oppure se escluderla.</li>
                      <li>I campi non associati al database interno non vengono caricati.</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* Phase 2: Interactive column-association step */}
              {importSession && importSession.phase === 'resolve_column' && currentColAnalysis && (
                <div data-testid="import-column-mapping-step" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="rounded-md bg-amber-100 dark:bg-amber-950/70 px-2.5 py-1 font-bold text-amber-800 dark:text-amber-200">
                      Colonna {importSession.queuePos + 1} di {importSession.unresolvedQueue.length} da confermare
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      Scheda {importSession.rowCursor + 1} di {importSession.rowIndicesForCurrentCol.length}
                    </span>
                  </div>

                  <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                      {currentColAnalysis.matchKind === 'unknown'
                        ? 'Colonna non presente nel database interno'
                        : 'Nome colonna diverso dal database interno'}
                    </p>
                    <p className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {currentColAnalysis.reason}
                    </p>

                    <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-3 sm:grid-cols-2">
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Colonna nel file importato
                        </span>
                        <span
                          data-testid="import-source-column-name"
                          className="mt-0.5 block text-sm font-bold text-slate-900 dark:text-slate-100"
                        >
                          {currentColAnalysis.sourceHeader}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-slate-400">
                          Dato della scheda corrente (riga {currentRowIdx + 1})
                        </span>
                        <span
                          data-testid="import-source-cell-value"
                          className="mt-0.5 block text-sm font-semibold text-emerald-700 dark:text-emerald-400 break-words"
                        >
                          {currentCellValue || '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="import-column-target-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      A quale campo del database interno vuoi associare questo dato?
                    </label>
                    <select
                      id="import-column-target-select"
                      data-testid="import-column-target-select"
                      value={importSession.selectedTarget}
                      onChange={(e) =>
                        setImportSession({
                          ...importSession,
                          selectedTarget: e.target.value as RepairColumnMappingTarget,
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    >
                      <option value="__ignore__">
                        Non importare (ignora — non presente nel database)
                      </option>
                      {REPAIR_IMPORT_FIELDS.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Requested 3 buttons: Annulla, Conferma, Conferma e applica a tutti */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                    <button
                      type="button"
                      onClick={() => setImportSession(null)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline"
                    >
                      Cambia file
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-testid="import-map-cancel-btn"
                        onClick={() => handleMappingDecision('cancel')}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        Annulla
                      </button>
                      <button
                        type="button"
                        data-testid="import-map-confirm-btn"
                        onClick={() => handleMappingDecision('confirm_one')}
                        className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        Conferma
                      </button>
                      <button
                        type="button"
                        data-testid="import-map-apply-all-btn"
                        onClick={() => handleMappingDecision('confirm_all')}
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        Conferma e applica a tutti
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Phase 3: Final preview before inserting into DB */}
              {importSession && importSession.phase === 'preview' && (
                <div data-testid="import-repairs-preview" className="space-y-4">
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                    Pronte per il caricamento:{' '}
                    <strong>
                      {previewDrafts.length} {previewDrafts.length === 1 ? 'scheda' : 'schede'}
                    </strong>{' '}
                    di riparazione dal file <strong>{importSession.filename}</strong>. I campi non presenti nel database interno sono stati esclusi.
                  </div>

                  {/* Column mapping summary */}
                  <div>
                    <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Riepilogo colonne mappate
                    </h5>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {importSession.headers.map((header, colIdx) => {
                        const mappedTarget = importSession.perColumn[colIdx] ?? '__ignore__';
                        const hasPerCellCustom = Object.entries(importSession.perCell).some(
                          ([k, v]) => k.endsWith(`:${colIdx}`) && v !== '__ignore__'
                        );
                        const isActive = mappedTarget !== '__ignore__' || hasPerCellCustom;
                        return (
                          <span
                            key={`${header}-${colIdx}`}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                              isActive
                                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 line-through'
                            }`}
                          >
                            <span>{header}</span>
                            {isActive && (
                              <span className="font-bold">
                                → {mappedTarget !== '__ignore__' ? getFieldLabel(mappedTarget) : 'Per scheda'}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Preview rows */}
                  {previewDrafts.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            <th className="px-2.5 py-2">Nome</th>
                            <th className="px-2.5 py-2">Cognome</th>
                            <th className="px-2.5 py-2">Cellulare</th>
                            <th className="px-2.5 py-2">Marca / Modello</th>
                            <th className="px-2.5 py-2">Difetto</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {previewDrafts.slice(0, 6).map((d, idx) => (
                            <tr key={idx}>
                              <td className="px-2.5 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                                {d.customerFirstName || '—'}
                              </td>
                              <td className="px-2.5 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                                {d.customerLastName || '—'}
                              </td>
                              <td className="px-2.5 py-1.5 font-mono text-slate-700 dark:text-slate-300">
                                {d.customerPhone || '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300">
                                {[d.brand, d.model].filter(Boolean).join(' ') || '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-emerald-700 dark:text-emerald-400">
                                {d.reportedIssue || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {previewDrafts.length > 6 && (
                        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 px-3 py-1.5 text-[11px] text-slate-500">
                          ...e altre {previewDrafts.length - 6} schede
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <button
                      type="button"
                      disabled={importSubmitting}
                      onClick={() => setImportSession(null)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      Annulla
                    </button>
                    <button
                      type="button"
                      data-testid="import-repairs-execute-btn"
                      disabled={importSubmitting || previewDrafts.length === 0}
                      onClick={() => void handleExecuteImport()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {importSubmitting && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>
                        Importa {previewDrafts.length}{' '}
                        {previewDrafts.length === 1 ? 'scheda' : 'schede'} nel database
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
