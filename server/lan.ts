import { spawn } from 'node:child_process';
import type os from 'node:os';

function getLanPriority(ip: string): number {
  if (ip.startsWith('192.168.')) return 0;
  if (ip.startsWith('10.')) return 1;
  const parts = ip.split('.');
  if (parts[0] === '172') {
    const second = Number.parseInt(parts[1] || '', 10);
    if (second >= 16 && second <= 31) return 2;
  }
  return 3;
}

/**
 * Extracts non-internal, non-link-local IPv4 LAN addresses from os.networkInterfaces(),
 * prioritizing standard private shop/office LAN ranges (192.168.x.x, 10.x.x.x, 172.16-31.x.x).
 */
export function extractLanIpv4Addresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>
): string[] {
  const seen = new Set<string>();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (!info || info.internal) continue;
      const isIpv4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isIpv4) continue;
      const addr = (info.address || '').trim();
      if (!addr || addr.startsWith('127.') || addr.startsWith('169.254.')) continue;
      seen.add(addr);
    }
  }
  return Array.from(seen).sort((a, b) => {
    const diff = getLanPriority(a) - getLanPriority(b);
    return diff !== 0 ? diff : a.localeCompare(b);
  });
}

export function formatLanStartupBanner(port: number, lanIps: string[], isProd: boolean): string {
  const modeLabel = isProd ? 'Produzione (LAN)' : 'Sviluppo';
  const lines: string[] = [
    '',
    '====================================================================',
    `  RiparaSoft avviato - Modalita: ${modeLabel}`,
    '====================================================================',
    `  Su questo PC:        http://localhost:${port}`,
  ];

  if (lanIps.length > 0) {
    lanIps.forEach((ip, idx) => {
      const label = idx === 0 ? 'Sugli altri PC LAN:' : 'Altro indirizzo LAN:';
      lines.push(`  ${label.padEnd(20)} http://${ip}:${port}`);
    });
    lines.push('');
    lines.push(
      `  Suggerimento QR mobile: apri http://${lanIps[0]}:${port} anche su questo PC`
    );
    lines.push('  cosi i QR code (firma, foto, sequenza) funzionano subito via Wi-Fi.');
  } else {
    lines.push('  Rete LAN:            Nessun indirizzo IPv4 di rete rilevato.');
  }

  lines.push('====================================================================');
  lines.push('  Lascia questa finestra aperta mentre usi RiparaSoft in negozio.');
  lines.push('  Per chiudere il server: premi CTRL+C o chiudi questa finestra.');
  lines.push('====================================================================');
  lines.push('');
  return lines.join('\n');
}

const SHELL_META_REGEX = /[\s\0"'&|^%<>!`$();\\]/;

export function isSafeBrowserLaunchUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || SHELL_META_REGEX.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function openUrlInDefaultBrowser(url: string): void {
  if (!isSafeBrowserLaunchUrl(url)) {
    return;
  }
  const safeUrl = url.trim();
  try {
    let command: string;
    let args: string[];
    if (process.platform === 'win32') {
      command = 'cmd';
      args = ['/c', 'start', '', safeUrl];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [safeUrl];
    } else {
      command = 'xdg-open';
      args = [safeUrl];
    }
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {
      // Ignore if desktop browser opener is unavailable (e.g. headless server)
    });
    child.unref();
  } catch {
    // Ignore browser launch failures
  }
}
