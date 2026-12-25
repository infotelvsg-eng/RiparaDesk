export type DesktopUpdateState =
  | 'idle'
  | 'dev-mode'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface DesktopUpdateStatus {
  state: DesktopUpdateState;
  currentVersion: string;
  availableVersion?: string;
  releaseNotes?: string;
  progressPercent?: number;
  bytesPerSecond?: number;
  transferredBytes?: number;
  totalBytes?: number;
  message?: string;
  checkedAt?: string;
}

export interface DesktopAppInfo {
  isDesktop: true;
  version: string;
  platform: string;
  arch: string;
  isPackaged: boolean;
  serverPort: number;
  dataDir: string;
  updateFeedConfigured: boolean;
  updateStatus: DesktopUpdateStatus;
}

/**
 * Validates that a URL points strictly to the local embedded RiparaDesk server origin.
 */
export function isSameLocalAppOrigin(rawUrl: string, port: number): boolean {
  if (typeof rawUrl !== 'string' || !Number.isInteger(port) || port <= 0 || port > 65535) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    const isLoopbackHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    const parsedPort = parsed.port ? Number.parseInt(parsed.port, 10) : 80;
    return isLoopbackHost && parsedPort === port;
  } catch {
    return false;
  }
}

/**
 * Validates that an external link opened via OS default browser uses strictly HTTPS.
 * Blocks file:, javascript:, vbscript:, data:, cmd:, smb:, and unencrypted http: links.
 */
export function isSafeExternalDesktopUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Validates an optional custom online update server URL.
 * Requires HTTPS and blocks loopback / private / link-local hosts.
 */
export function sanitizeDesktopUpdateFeedUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}
