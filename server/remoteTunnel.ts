import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { bin as cloudflaredBin, install as installCloudflared } from 'cloudflared';

export const PATTERN_TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
export const PUBLIC_QR_TOKEN_REGEX = PATTERN_TOKEN_REGEX;
export const REMOTE_GATEWAY_SECRET_HEADER = 'x-riparadesk-remote-gateway';
export const REMOTE_CLIENT_IP_HEADER = 'x-riparadesk-remote-ip';

const TRYCLOUDFLARE_URL_REGEX = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const MAX_PUBLIC_PATTERN_BODY_BYTES = 16 * 1024; // 16 KB (unlock pattern is at most 9 digits)
const MAX_PUBLIC_SIGNATURE_BODY_BYTES = 2 * 1024 * 1024; // 2 MB (PNG signature canvas)
const MAX_PUBLIC_PHOTO_BODY_BYTES = 20 * 1024 * 1024; // 20 MB (smartphone photos / PDF document)
const PROXY_TIMEOUT_MS = 15_000;
const PHOTO_UPLOAD_PROXY_TIMEOUT_MS = 45_000;
const TUNNEL_STARTUP_TIMEOUT_MS = 18_000;

const PUBLIC_LANDING_TOKEN_PARAMS = ['patternToken', 'photoToken', 'signToken', 'proofToken'] as const;
export type RemoteQrTokenParam = (typeof PUBLIC_LANDING_TOKEN_PARAMS)[number];

const PUBLIC_PATTERN_API_REGEX = /^\/api\/public\/pattern-session\/([A-Za-z0-9_-]{16,128})$/;
const PUBLIC_PHOTO_API_REGEX = /^\/api\/public\/photo-session\/([A-Za-z0-9_-]{16,128})$/;
const PUBLIC_SIGNATURE_API_REGEX = /^\/api\/public\/signature-session\/([A-Za-z0-9_-]{16,128})$/;
const PUBLIC_PROOF_API_REGEX = /^\/api\/public\/aesthetic-proof\/([A-Za-z0-9_-]{16,128})$/;
const SAFE_REMOTE_MEDIA_PATH_REGEX = /^\/api\/media\/[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf)$/;

export type PatternRemoteMode = 'tunnel' | 'public_origin' | 'lan_only';

export interface PatternSessionUrlResolution {
  remoteUrl: string | null;
  lanUrl: string;
  primaryUrl: string;
  remoteMode: PatternRemoteMode;
  remoteError?: string;
}

/**
 * Normalizes and validates an optional public base URL (e.g. PUBLIC_APP_URL).
 * Allows only http:// or https:// origins and strips trailing slashes/paths.
 */
export function normalizePublicBaseUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Returns true if the hostname refers to localhost, a private/LAN IPv4/IPv6 address,
 * or a local mDNS/LAN domain that cannot be reached from an external 4G/5G smartphone.
 */
export function isPrivateOrLocalHostname(rawHostname: string): boolean {
  const hostname = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '0.0.0.0' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.home') ||
    hostname.endsWith('.home.arpa') ||
    hostname.endsWith('.internal')
  ) {
    return true;
  }

  const checkIpv4PrivateOrInvalid = (candidate: string): boolean | null => {
    const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(candidate);
    if (!ipv4Match) return null;
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true; // Invalid IPv4 is not a valid public host
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 0) return true; // 0.0.0.0/8 unspecified
    return false;
  };

  // IPv6 unique local (fc00::/7), link-local (fe80::/10), unspecified (::), or IPv4-mapped IPv6
  if (hostname.includes(':')) {
    if (hostname === '::') return true;
    if (hostname.startsWith('::ffff:')) {
      const mapped = hostname.slice('::ffff:'.length);
      const mappedIpv4Result = checkIpv4PrivateOrInvalid(mapped);
      if (mappedIpv4Result !== null) return mappedIpv4Result;
      // Hex form e.g. ::ffff:7f00:1 or ::ffff:ac10:0001
      const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (hexMatch) {
        const hi = Number.parseInt(hexMatch[1], 16);
        const lo = Number.parseInt(hexMatch[2], 16);
        const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        const hexIpv4Result = checkIpv4PrivateOrInvalid(dotted);
        if (hexIpv4Result !== null) return hexIpv4Result;
      }
      return true;
    }
    if (
      hostname.startsWith('fc') ||
      hostname.startsWith('fd') ||
      hostname.startsWith('fe8') ||
      hostname.startsWith('fe9') ||
      hostname.startsWith('fea') ||
      hostname.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }

  // IPv4 private / loopback / link-local / CGNAT ranges
  const ipv4Result = checkIpv4PrivateOrInvalid(hostname);
  if (ipv4Result !== null) {
    return ipv4Result;
  }

  // Single-label hostnames without dots (e.g. "pc-negozio") are LAN-only
  if (!hostname.includes('.')) {
    return true;
  }

  return false;
}

/**
 * Strict allowlist for requests arriving through the public remote customer tunnel.
 * Blocks ALL shop management pages, auth endpoints, bootstrap, repairs, customers,
 * licenses, print sessions, WebSockets, and non-tokenized requests.
 */
export function isAllowedRemoteCustomerRequest(
  rawMethod: string,
  rawUrl: string,
  isProd: boolean
): boolean {
  const method = rawMethod.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
    return false;
  }

  // Reject path traversal or encoded separator smuggling before parsing
  if (
    !rawUrl ||
    rawUrl.includes('\0') ||
    /%00|%2e|%2f|%5c/i.test(rawUrl.split('?')[0] ?? '') ||
    rawUrl.split('?')[0]?.includes('\\')
  ) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://127.0.0.1');
  } catch {
    return false;
  }

  const pathname = parsed.pathname;
  if (pathname.includes('..')) {
    return false;
  }

  // 1. Tokenized mobile QR landing pages (strictly requires one valid 16..128 char token)
  if ((pathname === '/' || pathname === '/index.html') && (method === 'GET' || method === 'HEAD')) {
    let validTokenCount = 0;
    for (const paramName of PUBLIC_LANDING_TOKEN_PARAMS) {
      const value = parsed.searchParams.get(paramName);
      if (value !== null) {
        if (!PUBLIC_QR_TOKEN_REGEX.test(value)) {
          return false;
        }
        validTokenCount += 1;
      }
    }
    return validTokenCount === 1;
  }

  // 2. Public QR session API endpoints
  if (
    PUBLIC_PATTERN_API_REGEX.test(pathname) ||
    PUBLIC_PHOTO_API_REGEX.test(pathname) ||
    PUBLIC_SIGNATURE_API_REGEX.test(pathname)
  ) {
    return method === 'GET' || method === 'POST';
  }

  if (PUBLIC_PROOF_API_REGEX.test(pathname)) {
    return method === 'GET' || method === 'HEAD';
  }

  // 3. Capability-addressed externalized media (128-bit HMAC filename) for proof photos & upload previews
  if ((method === 'GET' || method === 'HEAD') && SAFE_REMOTE_MEDIA_PATH_REGEX.test(pathname)) {
    return true;
  }

  // 4. Static frontend assets required to render mobile QR pages (GET/HEAD only)
  if (method === 'GET' || method === 'HEAD') {
    if (
      pathname.startsWith('/assets/') ||
      pathname.startsWith('/icons/') ||
      pathname === '/manifest.webmanifest' ||
      pathname === '/favicon.ico' ||
      pathname === '/favicon.svg' ||
      pathname === '/favicon.png' ||
      pathname === '/apple-touch-icon.png'
    ) {
      return true;
    }

    // In local development mode (Vite middleware), allow only frontend module assets
    if (!isProd) {
      if (
        pathname.startsWith('/@vite/') ||
        pathname === '/@react-refresh' ||
        pathname.startsWith('/@id/') ||
        pathname.startsWith('/src/') ||
        pathname.startsWith('/shared/') ||
        pathname.startsWith('/node_modules/.vite/') ||
        pathname.startsWith('/node_modules/vite/') ||
        pathname.startsWith('/node_modules/react') ||
        pathname.startsWith('/node_modules/lucide-react/')
      ) {
        return true;
      }
    }
  }

  return false;
}

function getRemoteGatewayMaxBodyBytes(rawUrl: string): number {
  const pathname = (rawUrl.split('?')[0] ?? '').trim();
  if (PUBLIC_PHOTO_API_REGEX.test(pathname)) {
    return MAX_PUBLIC_PHOTO_BODY_BYTES;
  }
  if (PUBLIC_SIGNATURE_API_REGEX.test(pathname)) {
    return MAX_PUBLIC_SIGNATURE_BODY_BYTES;
  }
  return MAX_PUBLIC_PATTERN_BODY_BYTES;
}

function getRemoteGatewayTimeoutMs(method: string, rawUrl: string): number {
  const pathname = (rawUrl.split('?')[0] ?? '').trim();
  if (method === 'POST' && PUBLIC_PHOTO_API_REGEX.test(pathname)) {
    return PHOTO_UPLOAD_PROXY_TIMEOUT_MS;
  }
  return PROXY_TIMEOUT_MS;
}

/**
 * Builds the final remote and LAN URLs returned to any QR code modal in the app.
 */
export function buildRemoteQrSessionUrls(params: {
  tokenParam: RemoteQrTokenParam;
  token: string;
  requestOrigin: string;
  lanIp?: string;
  port: number;
  configuredPublicOrigin?: string | null;
  tunnelBaseUrl?: string | null;
  remoteError?: string;
}): PatternSessionUrlResolution {
  const {
    tokenParam,
    token,
    requestOrigin,
    lanIp,
    port,
    configuredPublicOrigin,
    tunnelBaseUrl,
    remoteError,
  } = params;
  const query = `?${tokenParam}=${encodeURIComponent(token)}`;

  const normalizedRequestOrigin = normalizePublicBaseUrl(requestOrigin);
  const lanOrigin = lanIp
    ? `http://${lanIp}:${port}`
    : normalizedRequestOrigin || `http://localhost:${port}`;
  const lanUrl = `${lanOrigin}/${query}`;

  const explicitPublic = normalizePublicBaseUrl(configuredPublicOrigin);
  if (explicitPublic) {
    const remoteUrl = `${explicitPublic}/${query}`;
    return {
      remoteUrl,
      lanUrl,
      primaryUrl: remoteUrl,
      remoteMode: 'public_origin',
    };
  }

  const normalizedTunnel = normalizePublicBaseUrl(tunnelBaseUrl);
  if (normalizedTunnel) {
    const remoteUrl = `${normalizedTunnel}/${query}`;
    return {
      remoteUrl,
      lanUrl,
      primaryUrl: remoteUrl,
      remoteMode: 'tunnel',
    };
  }

  if (normalizedRequestOrigin) {
    try {
      const parsedReq = new URL(normalizedRequestOrigin);
      if (parsedReq.protocol === 'https:' && !isPrivateOrLocalHostname(parsedReq.hostname)) {
        const remoteUrl = `${normalizedRequestOrigin}/${query}`;
        return {
          remoteUrl,
          lanUrl,
          primaryUrl: remoteUrl,
          remoteMode: 'public_origin',
        };
      }
    } catch {
      // fall through to LAN-only
    }
  }

  return {
    remoteUrl: null,
    lanUrl,
    primaryUrl: lanUrl,
    remoteMode: 'lan_only',
    remoteError:
      remoteError ||
      'Connessione remota temporaneamente non disponibile. Il link funziona sulla rete Wi-Fi locale.',
  };
}

/**
 * Backwards-compatible wrapper for unlock-pattern session URL resolution.
 */
export function buildPatternSessionUrls(params: {
  token: string;
  requestOrigin: string;
  lanIp?: string;
  port: number;
  configuredPublicOrigin?: string | null;
  tunnelBaseUrl?: string | null;
  remoteError?: string;
}): PatternSessionUrlResolution {
  return buildRemoteQrSessionUrls({
    ...params,
    tokenParam: 'patternToken',
  });
}

function extractClientIpFromTunnelHeaders(headers: http.IncomingHttpHeaders): string {
  const cfIp = headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return cfIp.trim();
  }
  const forwarded = headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'remote-tunnel';
}

function writeForbiddenGatewayResponse(req: http.IncomingMessage, res: http.ServerResponse): void {
  const acceptsJson =
    (req.url ?? '').startsWith('/api/') ||
    String(req.headers.accept ?? '').includes('application/json');
  if (acceptsJson) {
    res.writeHead(403, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(
      JSON.stringify({
        error: 'Accesso remoto non consentito per questa risorsa.',
      })
    );
    return;
  }
  res.writeHead(403, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(
    '<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Accesso riservato</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;text-align:center;box-shadow:0 4px 20px rgba(15,23,42,.06);"><h1 style="margin:0 0 8px;font-size:18px;">Link non valido</h1><p style="margin:0;font-size:14px;color:#475569;line-height:1.5;">Questo indirizzo consente esclusivamente l&#39;accesso tramite un link QR valido generato dal laboratorio.</p></div></body></html>'
  );
}

/**
 * Creates the loopback-only HTTP gateway that enforces `isAllowedRemoteCustomerRequest`
 * and forwards only approved tokenized mobile QR traffic to `127.0.0.1:<localPort>`.
 */
export function createRemoteCustomerGatewayServer(options: {
  localPort: number;
  isProd: boolean;
  gatewaySecret: string;
}): http.Server {
  const { localPort, isProd, gatewaySecret } = options;

  return http.createServer((req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const rawUrl = req.url || '/';

    if (!isAllowedRemoteCustomerRequest(method, rawUrl, isProd)) {
      writeForbiddenGatewayResponse(req, res);
      return;
    }

    // Enforce route-specific body size cap for POST submissions
    const maxBodyBytes = getRemoteGatewayMaxBodyBytes(rawUrl);
    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > maxBodyBytes) {
        res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Richiesta troppo grande.' }));
        return;
      }
    }

    const forwardHeaders: http.OutgoingHttpHeaders = {};
    for (const [key, value] of Object.entries(req.headers)) {
      const lower = key.toLowerCase();
      // Never forward credentials or untrusted host/connection/internal headers
      if (
        lower === 'host' ||
        lower === 'authorization' ||
        lower === 'cookie' ||
        lower === 'connection' ||
        lower === 'keep-alive' ||
        lower === 'upgrade' ||
        lower === REMOTE_GATEWAY_SECRET_HEADER ||
        lower === REMOTE_CLIENT_IP_HEADER
      ) {
        continue;
      }
      if (value !== undefined) {
        forwardHeaders[lower] = value;
      }
    }
    forwardHeaders['host'] = `127.0.0.1:${localPort}`;
    forwardHeaders[REMOTE_GATEWAY_SECRET_HEADER] = gatewaySecret;
    forwardHeaders[REMOTE_CLIENT_IP_HEADER] = extractClientIpFromTunnelHeaders(req.headers);

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: localPort,
        path: rawUrl,
        method,
        headers: forwardHeaders,
        timeout: getRemoteGatewayTimeoutMs(method, rawUrl),
      },
      (proxyRes) => {
        const responseHeaders: http.OutgoingHttpHeaders = { ...proxyRes.headers };
        // Ensure public tokenized session payloads are never cached across sessions
        if (rawUrl.startsWith('/api/public/')) {
          responseHeaders['cache-control'] = 'no-store';
        }
        res.writeHead(proxyRes.statusCode ?? 502, responseHeaders);
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('timeout', () => {
      proxyReq.destroy(new Error('Proxy timeout'));
    });

    proxyReq.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Servizio locale temporaneamente non raggiungibile.' }));
      } else {
        res.end();
      }
    });

    if (method === 'POST') {
      let receivedBytes = 0;
      let aborted = false;
      req.on('data', (chunk: Buffer) => {
        receivedBytes += chunk.length;
        if (receivedBytes > maxBodyBytes) {
          aborted = true;
          proxyReq.destroy();
          if (!res.headersSent) {
            res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: 'Richiesta troppo grande.' }));
          }
          req.resume();
          return;
        }
        proxyReq.write(chunk);
      });
      req.on('end', () => {
        if (!aborted) {
          proxyReq.end();
        }
      });
      req.on('error', () => {
        proxyReq.destroy();
      });
    } else {
      proxyReq.end();
    }
  });
}

export interface RemoteCustomerTunnelManager {
  readonly gatewaySecret: string;
  ensurePublicUrl: () => Promise<{ url: string | null; error?: string }>;
  getCurrentUrl: () => string | null;
  close: () => Promise<void>;
}

/**
 * Manages a lazy-started, isolated Cloudflare Quick Tunnel pointed exclusively at
 * the loopback-only customer pattern gateway (never directly at the main shop server).
 */
export function createRemoteCustomerTunnelManager(options: {
  localPort: number;
  isProd: boolean;
}): RemoteCustomerTunnelManager {
  const { localPort, isProd } = options;
  const gatewaySecret = crypto.randomBytes(24).toString('hex');

  let gatewayServer: http.Server | null = null;
  let gatewayPort: number | null = null;
  let tunnelChild: ChildProcess | null = null;
  let activeUrl: string | null = null;
  let startPromise: Promise<{ url: string | null; error?: string }> | null = null;
  let closed = false;

  const ensureGatewayStarted = async (): Promise<number> => {
    if (gatewayServer && gatewayPort) {
      return gatewayPort;
    }
    const server = createRemoteCustomerGatewayServer({
      localPort,
      isProd,
      gatewaySecret,
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      server.close();
      throw new Error('Impossibile avviare il gateway locale remoto.');
    }
    gatewayServer = server;
    gatewayPort = addr.port;
    return gatewayPort;
  };

  const stopTunnelChild = () => {
    if (tunnelChild) {
      try {
        tunnelChild.kill('SIGTERM');
      } catch {
        // ignore if already exited
      }
      tunnelChild = null;
    }
    activeUrl = null;
  };

  const startTunnelInternal = async (): Promise<{ url: string | null; error?: string }> => {
    if (closed) {
      return { url: null, error: 'Server in chiusura.' };
    }

    const explicitPublic = normalizePublicBaseUrl(process.env.PUBLIC_APP_URL);
    if (explicitPublic) {
      return { url: explicitPublic };
    }

    if (activeUrl && tunnelChild && tunnelChild.exitCode === null && !tunnelChild.killed) {
      return { url: activeUrl };
    }

    stopTunnelChild();

    try {
      const gwPort = await ensureGatewayStarted();

      // Ensure the cloudflared binary is installed in a writable path (downloads once if missing)
      const binName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
      const customBin = (process.env.CLOUDFLARED_BIN || '').trim();
      const writableDataDir = (process.env.NAS_DB_DIR || '').trim();
      let executablePath = customBin
        ? customBin
        : fs.existsSync(cloudflaredBin)
          ? cloudflaredBin
          : writableDataDir
            ? path.join(path.resolve(writableDataDir), 'bin', binName)
            : cloudflaredBin;
      if (!fs.existsSync(executablePath)) {
        fs.mkdirSync(path.dirname(executablePath), { recursive: true });
        executablePath = await installCloudflared(executablePath);
      }

      const gatewayUrl = `http://127.0.0.1:${gwPort}`;
      const child = spawn(
        executablePath,
        ['tunnel', '--url', gatewayUrl, '--no-autoupdate'],
        {
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        }
      );
      tunnelChild = child;

      const resolvedUrl = await new Promise<string>((resolve, reject) => {
        let settled = false;
        let lastDiagnostic = '';

        const finishResolve = (url: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutHandle);
          resolve(url);
        };

        const finishReject = (err: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutHandle);
          reject(err);
        };

        const timeoutHandle = setTimeout(() => {
          finishReject(
            new Error(
              'Timeout durante la creazione del link remoto. Verifica che il PC sia connesso a Internet.'
            )
          );
        }, TUNNEL_STARTUP_TIMEOUT_MS);
        timeoutHandle.unref();

        const inspectOutput = (chunk: Buffer) => {
          const text = chunk.toString('utf8');
          const match = TRYCLOUDFLARE_URL_REGEX.exec(text);
          if (match) {
            finishResolve(match[0]);
            return;
          }
          const lines = text
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length > 0) {
            lastDiagnostic = lines[lines.length - 1].slice(0, 200);
          }
        };

        child.stdout?.on('data', inspectOutput);
        child.stderr?.on('data', inspectOutput);

        child.once('error', (err) => {
          finishReject(
            new Error(
              `Impossibile avviare il servizio link remoto (${err.message || 'errore processo'}).`
            )
          );
        });

        child.once('exit', (code) => {
          if (tunnelChild === child) {
            tunnelChild = null;
            activeUrl = null;
          }
          if (!settled) {
            finishReject(
              new Error(
                lastDiagnostic
                  ? `Servizio link remoto non disponibile (${lastDiagnostic}).`
                  : `Servizio link remoto chiuso inatteso (codice ${code ?? 'n/d'}).`
              )
            );
          }
        });
      });

      if (closed) {
        stopTunnelChild();
        return { url: null, error: 'Server in chiusura.' };
      }

      activeUrl = resolvedUrl;
      console.log(`[RemoteTunnel] Gateway remoto cliente attivo: ${resolvedUrl}`);
      return { url: resolvedUrl };
    } catch (err) {
      stopTunnelChild();
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile attivare il link remoto. Verifica la connessione Internet del PC.';
      console.warn(`[RemoteTunnel] Fallback solo rete locale: ${message}`);
      return {
        url: null,
        error: message,
      };
    }
  };

  return {
    gatewaySecret,
    ensurePublicUrl: async () => {
      if (activeUrl && tunnelChild && tunnelChild.exitCode === null && !tunnelChild.killed) {
        return { url: activeUrl };
      }
      if (!startPromise) {
        startPromise = startTunnelInternal().finally(() => {
          startPromise = null;
        });
      }
      return startPromise;
    },
    getCurrentUrl: () => activeUrl,
    close: async () => {
      closed = true;
      stopTunnelChild();
      if (gatewayServer) {
        const srv = gatewayServer;
        gatewayServer = null;
        gatewayPort = null;
        await new Promise<void>((resolve) => {
          srv.close(() => resolve());
        });
      }
    },
  };
}
