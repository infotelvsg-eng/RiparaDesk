import { spawn } from 'node:child_process';
import type os from 'node:os';

const VIRTUAL_INTERFACE_REGEX =
  /vethernet|wsl|hyper-v|virtualbox|vmware|vbox|docker|tailscale|zerotier|hamachi|loopback|virbr|^br-|^utun|^tun|^tap/i;

function getLanPriority(ip: string, isVirtual: boolean): number {
  const virtualPenalty = isVirtual ? 10 : 0;
  if (ip.startsWith('192.168.')) return virtualPenalty + 0;
  if (ip.startsWith('10.')) return virtualPenalty + 1;
  const parts = ip.split('.');
  if (parts[0] === '172') {
    const second = Number.parseInt(parts[1] || '', 10);
    if (second >= 16 && second <= 31) return virtualPenalty + 2;
  }
  return virtualPenalty + 3;
}

/**
 * Extracts non-internal, non-link-local IPv4 LAN addresses from os.networkInterfaces(),
 * prioritizing physical shop/office LAN ranges (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
 * ahead of virtual Hyper-V/WSL/Docker/VPN adapters.
 */
export function extractLanIpv4Addresses(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>
): string[] {
  const priorityByIp = new Map<string, number>();
  for (const [ifaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    const isVirtual = VIRTUAL_INTERFACE_REGEX.test(ifaceName);
    for (const info of entries) {
      if (!info || info.internal) continue;
      const isIpv4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isIpv4) continue;
      const addr = (info.address || '').trim();
      if (!addr || addr.startsWith('127.') || addr.startsWith('169.254.')) continue;
      const prio = getLanPriority(addr, isVirtual);
      const existing = priorityByIp.get(addr);
      if (existing === undefined || prio < existing) {
        priorityByIp.set(addr, prio);
      }
    }
  }
  return Array.from(priorityByIp.entries())
    .sort((a, b) => (a[1] !== b[1] ? a[1] - b[1] : a[0].localeCompare(b[0])))
    .map(([ip]) => ip);
}

function isLoopbackHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.endsWith('.localhost')
  );
}

/**
 * Resolves the reachable base origin for smartphone QR codes (photos, signatures, proofs).
 * When the desktop app accesses the local server via 127.0.0.1 or localhost, replaces
 * the loopback host with the PC's real LAN IPv4 address (or PUBLIC_APP_URL if configured)
 * so smartphones on the same Wi-Fi can reach the server.
 */
export function resolveSmartphoneBaseOrigin(params: {
  requestOrigin?: string | null;
  publicAppUrl?: string | null;
  lanIps: string[];
  port: number;
}): string {
  const { requestOrigin, publicAppUrl, lanIps, port } = params;

  if (typeof publicAppUrl === 'string' && publicAppUrl.trim()) {
    try {
      const parsed = new URL(publicAppUrl.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid PUBLIC_APP_URL
    }
  }

  let parsedReqOrigin: URL | null = null;
  if (typeof requestOrigin === 'string' && requestOrigin.trim()) {
    try {
      const parsed = new URL(requestOrigin.trim());
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        parsedReqOrigin = parsed;
      }
    } catch {
      // ignore malformed requestOrigin
    }
  }

  if (parsedReqOrigin && !isLoopbackHostname(parsedReqOrigin.hostname)) {
    return parsedReqOrigin.origin;
  }

  if (lanIps.length > 0) {
    return `http://${lanIps[0]}:${port}`;
  }

  return parsedReqOrigin?.origin || `http://localhost:${port}`;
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
