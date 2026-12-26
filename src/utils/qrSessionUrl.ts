export type QrRemoteMode = 'tunnel' | 'public_origin' | 'lan_only';

export interface RemoteQrSessionPayload {
  token: string;
  remoteUrl?: string | null;
  lanUrl?: string;
  remoteMode?: QrRemoteMode;
  remoteError?: string;
  mobileOrigin?: string;
}

export function toSafeHttpUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveQrSessionLink(
  session: RemoteQrSessionPayload,
  tokenParam: 'patternToken' | 'photoToken' | 'signToken' | 'proofToken'
): {
  fullUrl: string;
  remoteMode: QrRemoteMode;
  remoteNotice: string;
} {
  const fallbackBase = toSafeHttpUrl(session.mobileOrigin) || window.location.origin;
  const fallbackUrl = new URL(fallbackBase);
  fallbackUrl.searchParams.set(tokenParam, session.token);

  const safeRemote = toSafeHttpUrl(session.remoteUrl);
  const safeLan = toSafeHttpUrl(session.lanUrl);
  const fullUrl = safeRemote || safeLan || fallbackUrl.toString();
  const remoteMode: QrRemoteMode = session.remoteMode ?? (safeRemote ? 'tunnel' : 'lan_only');

  return {
    fullUrl,
    remoteMode,
    remoteNotice: session.remoteError ?? '',
  };
}
