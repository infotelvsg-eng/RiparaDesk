import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sanitizePrinterName } from '../shared/logic';
import type {
  DirectPrintReceiptResponse,
  PrintProfileConfig,
  PrintProfileKey,
  SystemPrinterInfo,
  SystemPrintersResponse,
} from '../shared/types';

export interface ElectronPrintSource {
  url?: string;
  html?: string;
}

interface ElectronPrintResultMessage {
  type?: string;
  requestId?: string;
  ok?: boolean;
  printerName?: string;
  error?: string;
}

function isElectronPrintBridgeAvailable(): boolean {
  return process.env.ELECTRON_PRINT_BRIDGE === '1' && typeof process.send === 'function';
}

function sendJobToElectronPrintBridge(payload: {
  url?: string;
  html?: string;
  printerName: string;
  copies: number;
  paperFormat: 'a4' | 'thermal80mm';
  orientation: 'portrait' | 'landscape';
}): Promise<{ ok: boolean; printerName?: string; error?: string }> {
  return new Promise((resolve) => {
    if (!isElectronPrintBridgeAvailable() || typeof process.send !== 'function') {
      resolve({ ok: false, error: 'Bridge stampa Electron non disponibile.' });
      return;
    }
    const requestId = `eprint_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      process.off('message', onMessage);
    };

    const finish = (res: { ok: boolean; printerName?: string; error?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(res);
    };

    const onMessage = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const msg = raw as ElectronPrintResultMessage;
      if (msg.type === 'electron-print-result' && msg.requestId === requestId) {
        finish({
          ok: Boolean(msg.ok),
          printerName: typeof msg.printerName === 'string' ? msg.printerName : undefined,
          error: typeof msg.error === 'string' ? msg.error : undefined,
        });
      }
    };

    const timer = setTimeout(() => {
      finish({ ok: false, error: 'Timeout bridge stampa Electron.' });
    }, 25_000);
    timer.unref();

    process.on('message', onMessage);
    try {
      process.send({
        type: 'electron-print-job',
        requestId,
        ...payload,
      });
    } catch (err) {
      finish({
        ok: false,
        error: err instanceof Error ? err.message : 'Errore comunicazione bridge stampa Electron.',
      });
    }
  });
}

function escapeHtmlText(raw: string | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrinterTestPageHtml(input: {
  profileKey: PrintProfileKey;
  profileLabel: string;
  groupLabel: string;
  profile: PrintProfileConfig;
  shop: {
    shopName: string;
    shopAddress?: string;
    shopPhone?: string;
  };
}): string {
  const isThermal = input.profile.paperFormat === 'thermal80mm';
  const nowStr = new Date().toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const shopName = escapeHtmlText(input.shop.shopName || 'RiparaDesk');
  const shopAddress = escapeHtmlText(input.shop.shopAddress || '');
  const shopPhone = escapeHtmlText(input.shop.shopPhone || '');
  const groupLabel = escapeHtmlText(input.groupLabel);
  const profileLabel = escapeHtmlText(input.profileLabel);
  const printerLabel = escapeHtmlText(input.profile.printerName || 'Predefinita di sistema');
  const formatLabel = isThermal ? 'Termica 80 mm (rotolo)' : `Foglio A4 (${input.profile.orientation === 'landscape' ? 'Orizzontale' : 'Verticale'})`;
  const copiesLabel = String(Math.min(10, Math.max(1, Math.round(input.profile.copies || 1))));

  if (isThermal) {
    return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>Prova Stampa 80mm</title>
<style>
  @page { size: 80mm auto; margin: 1.5mm; }
  html, body { margin: 0; padding: 0; width: 77mm; background: #fff; color: #000; font-family: "Segoe UI", Arial, sans-serif; font-size: 11px; line-height: 1.35; }
  .wrap { padding: 3mm 2mm; }
  .center { text-align: center; }
  .title { font-size: 14px; font-weight: 800; margin: 0 0 2px; }
  .sub { font-size: 10px; color: #222; margin: 0; }
  .hr { border: none; border-top: 1px dashed #000; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; margin: 3px 0; }
  .k { font-weight: 600; }
  .v { text-align: right; font-weight: 700; word-break: break-word; }
  .ok { margin-top: 8px; border: 1.5px solid #000; border-radius: 4px; padding: 5px; text-align: center; font-weight: 800; font-size: 11px; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="center">
      <p class="title">${shopName}</p>
      ${shopAddress ? `<p class="sub">${shopAddress}</p>` : ''}
      ${shopPhone ? `<p class="sub">Tel. ${shopPhone}</p>` : ''}
    </div>
    <hr class="hr" />
    <div class="center">
      <strong>PROVA STAMPA TERMICA 80 MM</strong>
    </div>
    <hr class="hr" />
    <div class="row"><span class="k">Profilo:</span><span class="v">${groupLabel} - ${profileLabel}</span></div>
    <div class="row"><span class="k">Stampante:</span><span class="v">${printerLabel}</span></div>
    <div class="row"><span class="k">Formato:</span><span class="v">${formatLabel}</span></div>
    <div class="row"><span class="k">Copie:</span><span class="v">${copiesLabel}</span></div>
    <div class="row"><span class="k">Data/Ora:</span><span class="v">${escapeHtmlText(nowStr)}</span></div>
    <div class="ok">STAMPA DIRETTA ATTIVA E FUNZIONANTE</div>
  </div>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8" />
<title>Prova Stampa A4</title>
<style>
  @page { size: A4 ${input.profile.orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: 12mm; }
  html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; font-family: "Segoe UI", Arial, sans-serif; font-size: 13px; line-height: 1.5; }
  .sheet { border: 2px solid #0f172a; border-radius: 10px; padding: 24px; max-width: 184mm; margin: 0 auto; }
  .head { border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; }
  .shop { font-size: 22px; font-weight: 800; margin: 0; }
  .meta { font-size: 12px; color: #475569; margin: 4px 0 0; }
  .badge { display: inline-block; margin-top: 10px; background: #0f172a; color: #fff; font-weight: 700; font-size: 11px; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
  td.k { width: 38%; font-weight: 700; color: #334155; }
  td.v { font-weight: 600; color: #0f172a; }
  .status { margin-top: 22px; padding: 14px 16px; border: 2px solid #059669; background: #ecfdf5; color: #065f46; border-radius: 8px; font-weight: 700; text-align: center; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <p class="shop">${shopName}</p>
      ${shopAddress || shopPhone ? `<p class="meta">${[shopAddress, shopPhone ? `Tel. ${shopPhone}` : ''].filter(Boolean).join(' · ')}</p>` : ''}
      <span class="badge">PAGINA DI PROVA STAMPA DIRETTA</span>
    </div>
    <table>
      <tr><td class="k">Profilo configurato</td><td class="v">${groupLabel} — ${profileLabel}</td></tr>
      <tr><td class="k">Stampante assegnata</td><td class="v">${printerLabel}</td></tr>
      <tr><td class="k">Formato carta</td><td class="v">${formatLabel}</td></tr>
      <tr><td class="k">Numero copie</td><td class="v">${copiesLabel}</td></tr>
      <tr><td class="k">Data e ora test</td><td class="v">${escapeHtmlText(nowStr)}</td></tr>
    </table>
    <div class="status">Verifica completata: la stampa diretta Windows funziona correttamente senza lettore PDF esterno.</div>
  </div>
</body>
</html>`;
}

function execFileSafe(
  file: string,
  args: string[],
  options?: { timeoutMs?: number; env?: NodeJS.ProcessEnv }
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number | null; notFound?: boolean }> {
  return new Promise((resolve) => {
    try {
      execFile(
        file,
        args,
        {
          timeout: options?.timeoutMs ?? 12_000,
          windowsHide: true,
          maxBuffer: 1024 * 1024,
          env: options?.env ?? process.env,
        },
        (error, stdout, stderr) => {
          if (error) {
            const errCode = (error as NodeJS.ErrnoException).code;
            resolve({
              ok: false,
              stdout: String(stdout ?? ''),
              stderr: String(stderr ?? error.message ?? ''),
              code: typeof error.code === 'number' ? error.code : null,
              notFound: errCode === 'ENOENT',
            });
            return;
          }
          resolve({
            ok: true,
            stdout: String(stdout ?? ''),
            stderr: String(stderr ?? ''),
            code: 0,
          });
        }
      );
    } catch (err) {
      resolve({
        ok: false,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Comando stampa non disponibile',
        code: null,
        notFound: true,
      });
    }
  });
}

function mapWindowsPrinterStatus(rawStatus: unknown, workOffline?: unknown): string {
  if (workOffline === true) return 'Offline';
  if (typeof rawStatus === 'string') {
    const lower = rawStatus.toLowerCase();
    if (lower.includes('offline')) return 'Offline';
    if (lower.includes('print')) return 'In stampa';
    if (lower.includes('error') || lower.includes('jam') || lower.includes('paper')) return 'Errore';
    if (lower.includes('paused')) return 'In pausa';
    if (lower.includes('normal') || lower.includes('idle') || lower === '3') return 'Pronta';
  }
  if (typeof rawStatus === 'number') {
    if (rawStatus === 4) return 'In stampa';
    if (rawStatus === 5) return 'Riscaldamento';
    if (rawStatus === 6) return 'Arrestata';
    if (rawStatus === 7) return 'Offline';
    return 'Pronta';
  }
  return 'Pronta';
}

function sortPrinters(printers: SystemPrinterInfo[]): SystemPrinterInfo[] {
  return [...printers].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.name.localeCompare(b.name, 'it', { sensitivity: 'base' });
  });
}

export function parseWindowsPrintersJson(rawJson: string): {
  printers: SystemPrinterInfo[];
  defaultPrinter: string | null;
} {
  const parsed = JSON.parse(rawJson.trim() || '[]');
  const items = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
  const byName = new Map<string, SystemPrinterInfo>();
  let defaultPrinter: string | null = null;

  for (const item of items) {
    const cleanName = sanitizePrinterName(item?.Name);
    if (!cleanName) continue;
    const isDefault = item?.Default === true;
    if (isDefault && !defaultPrinter) defaultPrinter = cleanName;
    const existing = byName.get(cleanName);
    if (!existing) {
      byName.set(cleanName, {
        name: cleanName,
        isDefault,
        status: mapWindowsPrinterStatus(item?.PrinterStatus, item?.WorkOffline),
        portOrUri: typeof item?.PortName === 'string' ? item.PortName : undefined,
      });
    } else if (isDefault && !existing.isDefault) {
      existing.isDefault = true;
    }
  }

  return {
    printers: sortPrinters(Array.from(byName.values())),
    defaultPrinter,
  };
}

export function parseCupsPrintersOutput(
  lpstatP: string,
  lpstatA: string,
  lpstatE: string,
  lpstatD: string
): {
  printers: SystemPrinterInfo[];
  defaultPrinter: string | null;
} {
  let defaultPrinter: string | null = null;
  const defMatch = /:\s*(.+)$/.exec(lpstatD.trim());
  if (defMatch) {
    const candidate = sanitizePrinterName(defMatch[1]);
    if (candidate) defaultPrinter = candidate;
  }

  const byName = new Map<string, SystemPrinterInfo>();

  for (const line of lpstatP.split(/\r?\n/)) {
    const match = /^(?:printer|stampante)\s+(\S+)\s+(.*)$/i.exec(line.trim());
    if (!match) continue;
    const cleanName = sanitizePrinterName(match[1]);
    if (!cleanName) continue;
    const statusRaw = (match[2] || '').trim();
    const status = /disabled|disabilit|paused|pausa/i.test(statusRaw)
      ? 'Disabilitata'
      : /printing|stampa/i.test(statusRaw)
        ? 'In stampa'
        : 'Pronta';
    byName.set(cleanName, {
      name: cleanName,
      isDefault: defaultPrinter !== null && defaultPrinter === cleanName,
      status,
    });
  }

  // Merge any queues reported by `lpstat -a` (accepting/not accepting) not already in `-p`
  for (const line of lpstatA.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = /^(\S+)\s+(?:accepting|not accepting|accetta|non accetta)/i.exec(trimmed);
    if (!match) continue;
    const cleanName = sanitizePrinterName(match[1]);
    if (!cleanName || byName.has(cleanName)) continue;
    const disabled = /not accepting|non accetta/i.test(trimmed);
    byName.set(cleanName, {
      name: cleanName,
      isDefault: defaultPrinter !== null && defaultPrinter === cleanName,
      status: disabled ? 'Disabilitata' : 'Pronta',
    });
  }

  // Merge any available/driverless/AirPrint destinations reported by `lpstat -e`
  for (const line of lpstatE.split(/\r?\n/)) {
    const cleanName = sanitizePrinterName(line.trim());
    if (!cleanName || byName.has(cleanName)) continue;
    byName.set(cleanName, {
      name: cleanName,
      isDefault: defaultPrinter !== null && defaultPrinter === cleanName,
      status: 'Pronta',
    });
  }

  return {
    printers: sortPrinters(Array.from(byName.values())),
    defaultPrinter,
  };
}

/**
 * Discovers all printers installed on the host operating system running the RiparaSoft server.
 * Uses strictly static, shell-free OS queries (Windows Win32_Printer/Get-Printer, macOS/Linux CUPS lpstat).
 */
export async function discoverSystemPrinters(): Promise<SystemPrintersResponse> {
  const platform = process.platform;

  if (platform === 'win32') {
    const psScript = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
      '$list = @();',
      'try { $list = @(Get-CimInstance -ClassName Win32_Printer -ErrorAction Stop | Select-Object Name, Default, WorkOffline, PrinterStatus, PortName) } catch {}',
      'if ($list.Count -eq 0) { try { $list = @(Get-Printer -ErrorAction Stop | Select-Object Name, PrinterStatus, PortName) } catch {} }',
      'if ($list.Count -eq 0) { "[]" } else { $list | ConvertTo-Json -Compress }',
    ].join(' ');

    const res = await execFileSafe('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      psScript,
    ]);

    if (!res.ok) {
      return {
        printers: [],
        defaultPrinter: null,
        platform,
        directPrintAvailable: false,
        note: 'Impossibile interrogare lo spooler stampanti Windows. Verifica che il servizio Spooler di stampa sia attivo e riprova con "Rileva stampanti".',
      };
    }

    try {
      const { printers, defaultPrinter } = parseWindowsPrintersJson(res.stdout);
      return {
        printers,
        defaultPrinter,
        platform,
        directPrintAvailable: printers.length > 0,
        note:
          printers.length === 0
            ? 'Nessuna stampante Windows rilevata. Installa o collega una stampante sul PC e clicca su "Rileva stampanti".'
            : undefined,
      };
    } catch {
      return {
        printers: [],
        defaultPrinter: null,
        platform,
        directPrintAvailable: false,
        note: 'Elenco stampanti Windows non leggibile. Riprova con "Rileva stampanti".',
      };
    }
  }

  // macOS & Linux (CUPS) — force C locale for reliable parsing across all OS languages
  const cupsEnv = { ...process.env, LC_ALL: 'C', LANG: 'C' };
  const [listRes, acceptRes, enumRes, defaultRes] = await Promise.all([
    execFileSafe('lpstat', ['-p'], { env: cupsEnv }),
    execFileSafe('lpstat', ['-a'], { env: cupsEnv }),
    execFileSafe('lpstat', ['-e'], { env: cupsEnv }),
    execFileSafe('lpstat', ['-d'], { env: cupsEnv }),
  ]);

  if (listRes.notFound && acceptRes.notFound) {
    return {
      printers: [],
      defaultPrinter: null,
      platform,
      directPrintAvailable: false,
      note: 'Nessuno spooler stampanti locale rilevato su questo server. Quando esegui l’app sul PC del laboratorio, tutte le stampanti installate appariranno automaticamente nel menu "Stampante assegnata".',
    };
  }

  const { printers, defaultPrinter } = parseCupsPrintersOutput(
    listRes.ok ? listRes.stdout : '',
    acceptRes.ok ? acceptRes.stdout : '',
    enumRes.ok ? enumRes.stdout : '',
    defaultRes.ok ? defaultRes.stdout : ''
  );

  return {
    printers,
    defaultPrinter,
    platform,
    directPrintAvailable: printers.length > 0,
    note:
      printers.length === 0
        ? 'Nessuna stampante installata rilevata su questo computer/server. Collega una stampante e clicca su "Rileva stampanti".'
        : undefined,
  };
}

function scheduleTempFileCleanup(filePath: string, delayMs: number): void {
  const timer = setTimeout(() => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // ignore cleanup error
    }
  }, delayMs);
  timer.unref();
}

/**
 * Sends a generated PDF document directly to the configured OS printer without opening
 * a browser print dialog. All user-configured values are strictly validated and passed
 * only through argument arrays or process env variables (never shell interpolation).
 */
export async function sendPdfToSystemPrinter(
  pdfBytes: Uint8Array,
  profile: PrintProfileConfig,
  jobTitle: string,
  electronSource?: ElectronPrintSource
): Promise<DirectPrintReceiptResponse> {
  const safePrinter = sanitizePrinterName(profile.printerName);
  const copies = Math.min(10, Math.max(1, Math.round(profile.copies || 1)));
  const safeTitle = (jobTitle || 'RiparaSoft Ricevuta')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 80) || 'RiparaSoft';

  const discovery = await discoverSystemPrinters();
  const targetPrinter = safePrinter || discovery.defaultPrinter || '';

  if (!discovery.directPrintAvailable) {
    return {
      ok: true,
      printedDirectly: false,
      printerName: targetPrinter || 'Stampante non rilevata',
      copies,
      paperFormat: profile.paperFormat,
      message:
        'Nessuna stampante locale rilevata sul server: apertura automatica della stampa del browser con le impostazioni salvate.',
      fallbackReason: discovery.note || 'spooler_unavailable',
    };
  }

  // If user configured a specific printer name, verify it exists on the host spooler
  if (safePrinter && !discovery.printers.some((p) => p.name === safePrinter)) {
    return {
      ok: true,
      printedDirectly: false,
      printerName: safePrinter,
      copies,
      paperFormat: profile.paperFormat,
      message: `La stampante «${safePrinter}» non risulta disponibile su questo server. Apertura della finestra di stampa con le impostazioni salvate.`,
      fallbackReason: 'printer_not_found',
    };
  }

  // Preferred path inside the Windows/Desktop Electron app: native Chromium silent print
  // (works on all Windows 10/11 PCs with zero dependency on external PDF readers)
  if (electronSource && (electronSource.url || electronSource.html) && isElectronPrintBridgeAvailable()) {
    const electronRes = await sendJobToElectronPrintBridge({
      url: electronSource.url,
      html: electronSource.html,
      printerName: targetPrinter,
      copies,
      paperFormat: profile.paperFormat,
      orientation: profile.orientation === 'landscape' ? 'landscape' : 'portrait',
    });

    if (electronRes.ok) {
      const usedName = electronRes.printerName || targetPrinter || 'Stampante predefinita';
      return {
        ok: true,
        printedDirectly: true,
        printerName: usedName,
        copies,
        paperFormat: profile.paperFormat,
        message: `Stampa inviata direttamente a «${usedName}» (${copies} ${copies === 1 ? 'copia' : 'copie'}).`,
      };
    }

    return {
      ok: true,
      printedDirectly: false,
      printerName: targetPrinter || 'Predefinita Windows',
      copies,
      paperFormat: profile.paperFormat,
      message: `Stampa diretta non riuscita su «${targetPrinter || 'Stampante predefinita'}» (${electronRes.error || 'errore driver'}). Apertura finestra di stampa.`,
      fallbackReason: electronRes.error || 'electron_silent_print_failed',
    };
  }

  const tmpFile = path.join(
    os.tmpdir(),
    `riparasoft-print-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.pdf`
  );

  try {
    fs.writeFileSync(tmpFile, pdfBytes);
  } catch {
    return {
      ok: true,
      printedDirectly: false,
      printerName: targetPrinter || 'Predefinita',
      copies,
      paperFormat: profile.paperFormat,
      message: 'Impossibile preparare il documento temporaneo per la stampa diretta.',
      fallbackReason: 'temp_file_error',
    };
  }

  if (process.platform === 'win32') {
    const psPrintScript = [
      '$file = $env:RIPARASOFT_PRINT_FILE;',
      '$printer = $env:RIPARASOFT_PRINTER_NAME;',
      '$copies = [int]$env:RIPARASOFT_COPIES;',
      'if ($copies -lt 1) { $copies = 1 }',
      'for ($i = 0; $i -lt $copies; $i++) {',
      '  if ([string]::IsNullOrWhiteSpace($printer)) {',
      '    Start-Process -FilePath $file -Verb Print -WindowStyle Hidden;',
      '  } else {',
      '    Start-Process -FilePath $file -Verb PrintTo -ArgumentList @($printer) -WindowStyle Hidden;',
      '  }',
      '  if ($i -lt ($copies - 1)) { Start-Sleep -Milliseconds 700 }',
      '}',
    ].join(' ');

    const res = await execFileSafe(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psPrintScript],
      {
        timeoutMs: 20_000,
        env: {
          ...process.env,
          RIPARASOFT_PRINT_FILE: tmpFile,
          RIPARASOFT_PRINTER_NAME: targetPrinter,
          RIPARASOFT_COPIES: String(copies),
        },
      }
    );

    scheduleTempFileCleanup(tmpFile, 30_000);

    if (!res.ok) {
      return {
        ok: true,
        printedDirectly: false,
        printerName: targetPrinter || 'Predefinita Windows',
        copies,
        paperFormat: profile.paperFormat,
        message:
          'Stampa diretta Windows non riuscita (verifica che un lettore PDF predefinito sia configurato). Apertura stampa del browser.',
        fallbackReason: res.stderr.trim().slice(0, 200) || 'windows_print_failed',
      };
    }

    return {
      ok: true,
      printedDirectly: true,
      printerName: targetPrinter || 'Stampante predefinita',
      copies,
      paperFormat: profile.paperFormat,
      message: `Stampa inviata direttamente a «${targetPrinter || 'Stampante predefinita'}» (${copies} ${copies === 1 ? 'copia' : 'copie'}).`,
    };
  }

  // macOS & Linux via CUPS `lp`
  const args: string[] = [];
  if (targetPrinter) {
    args.push('-d', targetPrinter);
  }
  args.push('-n', String(copies));
  args.push('-t', safeTitle);
  if (profile.paperFormat === 'thermal80mm') {
    args.push('-o', 'media=Custom.80x297mm');
    if (profile.autoCut) {
      args.push('-o', 'CutMedia=AfterJob');
    }
  } else {
    args.push('-o', 'media=A4');
    if (profile.orientation === 'landscape') {
      args.push('-o', 'landscape');
    }
    if (profile.autoFitSinglePage) {
      args.push('-o', 'fit-to-page');
    }
  }
  args.push('--', tmpFile);

  const res = await execFileSafe('lp', args, { timeoutMs: 15_000 });
  scheduleTempFileCleanup(tmpFile, 10_000);

  if (!res.ok) {
    return {
      ok: true,
      printedDirectly: false,
      printerName: targetPrinter || 'Stampante predefinita',
      copies,
      paperFormat: profile.paperFormat,
      message: `Invio diretto alla stampante «${targetPrinter || 'Predefinita'}» non riuscito. Apertura della finestra di stampa con le impostazioni salvate.`,
      fallbackReason: res.stderr.trim().slice(0, 200) || 'lp_failed',
    };
  }

  const jobMatch = /request id is (\S+)/i.exec(res.stdout);
  return {
    ok: true,
    printedDirectly: true,
    printerName: targetPrinter || 'Stampante predefinita',
    copies,
    paperFormat: profile.paperFormat,
    jobId: jobMatch?.[1],
    message: `Stampa inviata direttamente a «${targetPrinter || 'Stampante predefinita'}» (${copies} ${copies === 1 ? 'copia' : 'copie'}).`,
  };
}
