import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { buildGoogleCalendarEventPayload } from '../../shared/logic';
import type { Appointment } from '../../shared/types';

export const GOOGLE_CALENDAR_SCOPES = ['https://www.googleapis.com/auth/calendar.events'];

// Non-sensitive user preferences only (access tokens are NEVER stored in web storage)
const STORAGE_KEY_AUTOSYNC = 'riparadesk_gcal_autosync';
const STORAGE_KEY_WAS_CONNECTED = 'riparadesk_gcal_was_connected';
const STORAGE_KEY_LAST_EMAIL = 'riparadesk_gcal_last_email';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Strictly in-memory session cache for OAuth access token & sync state
let isSigningIn = false;
let inFlightSignIn: Promise<{ user: User; accessToken: string } | null> | null = null;
let cachedAccessToken: string | null = null;
let cachedUserEmail = '';
let persistedUserEmail = readStorageString(STORAGE_KEY_LAST_EMAIL);
let needsConsentPrompt = false;
let sessionAutoSyncAuthorized = false;
let autoReconnectAttemptedInSession = false;
let lastEventsSyncedAt: string | null = null;
let authListenerInitialized = false;

export interface GoogleCalendarEventSummary {
  id: string;
  summary: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  description?: string;
  htmlLink?: string;
}

const cachedEventsByMonth = new Map<string, GoogleCalendarEventSummary[]>();

export interface GoogleCalendarSessionState {
  connected: boolean;
  email: string;
  persistedEmail: string;
  autoSyncEnabled: boolean;
  sessionAutoSyncAuthorized: boolean;
  isSigningIn: boolean;
  lastEventsSyncedAt: string | null;
}

type StateListener = (state: GoogleCalendarSessionState) => void;
const stateListeners = new Set<StateListener>();

function readStorageString(key: string): string {
  try {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeStorageString(key: string, value: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function isGoogleCalendarAutoSyncEnabled(): boolean {
  const raw = readStorageString(STORAGE_KEY_AUTOSYNC);
  // Enabled by default once the user connects Google Calendar
  return raw !== 'false';
}

export function setGoogleCalendarAutoSyncEnabled(enabled: boolean): void {
  writeStorageString(STORAGE_KEY_AUTOSYNC, enabled ? 'true' : 'false');
  if (!enabled) {
    sessionAutoSyncAuthorized = false;
  }
  emitState();
}

export function wasGoogleCalendarConnected(): boolean {
  return readStorageString(STORAGE_KEY_WAS_CONNECTED) === 'true' || Boolean(auth.currentUser?.email);
}

export function setSessionAutoSyncAuthorized(authorized: boolean): void {
  sessionAutoSyncAuthorized = authorized;
  if (authorized) {
    writeStorageString(STORAGE_KEY_AUTOSYNC, 'true');
  }
  emitState();
}

export function getGoogleCalendarState(): GoogleCalendarSessionState {
  return {
    connected: Boolean(cachedAccessToken),
    email: cachedUserEmail || auth.currentUser?.email || '',
    persistedEmail: persistedUserEmail || auth.currentUser?.email || '',
    autoSyncEnabled: isGoogleCalendarAutoSyncEnabled(),
    sessionAutoSyncAuthorized,
    isSigningIn,
    lastEventsSyncedAt,
  };
}

function emitState(): void {
  const snapshot = getGoogleCalendarState();
  for (const listener of stateListeners) {
    try {
      listener(snapshot);
    } catch {
      // Isolate listener errors
    }
  }
}

export function ensureGoogleCalendarAuthInitialized(): void {
  if (authListenerInitialized) return;
  authListenerInitialized = true;
  onAuthStateChanged(auth, (user) => {
    if (user?.email) {
      persistedUserEmail = user.email;
      writeStorageString(STORAGE_KEY_LAST_EMAIL, user.email);
      writeStorageString(STORAGE_KEY_WAS_CONNECTED, 'true');
    }
    if (user && cachedAccessToken) {
      cachedUserEmail = user.email || cachedUserEmail;
    } else if (!isSigningIn && !user) {
      cachedAccessToken = null;
      cachedUserEmail = '';
      sessionAutoSyncAuthorized = false;
    }
    emitState();
  });
}

export function subscribeGoogleCalendarState(listener: StateListener): () => void {
  ensureGoogleCalendarAuthInitialized();
  stateListeners.add(listener);
  listener(getGoogleCalendarState());
  return () => {
    stateListeners.delete(listener);
  };
}

export function getCachedGoogleCalendarEvents(monthKey: string): GoogleCalendarEventSummary[] {
  return cachedEventsByMonth.get(monthKey) || [];
}

interface GoogleApiErrorResponse {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    errors?: Array<{ domain?: string; reason?: string; message?: string }>;
  };
}

async function parseGoogleApiError(
  res: Response,
  fallbackMessage: string
): Promise<Error> {
  let detail = '';
  let reason = '';
  let statusText = '';
  try {
    const body = (await res.json()) as GoogleApiErrorResponse;
    detail = body?.error?.message?.trim() || '';
    reason = body?.error?.errors?.[0]?.reason || '';
    statusText = body?.error?.status || '';
  } catch {
    // Ignore non-JSON error bodies
  }

  if (res.status === 401) {
    cachedAccessToken = null;
    sessionAutoSyncAuthorized = false;
    emitState();
    return new Error('Sessione Google scaduta. Ripeti l’accesso con Google.');
  }

  if (res.status === 403) {
    const lowerDetail = detail.toLowerCase();
    const isScopeError =
      reason === 'insufficientPermissions' ||
      statusText === 'PERMISSION_DENIED' ||
      lowerDetail.includes('insufficient') ||
      lowerDetail.includes('scope');
    if (isScopeError) {
      cachedAccessToken = null;
      sessionAutoSyncAuthorized = false;
      needsConsentPrompt = true;
      emitState();
      return new Error(
        'Permessi Google Calendar insufficienti. Ripeti l’accesso con Google e consenti la gestione degli eventi del calendario.'
      );
    }
    if (
      reason === 'accessNotConfigured' ||
      lowerDetail.includes('has not been used in project') ||
      lowerDetail.includes('is disabled')
    ) {
      return new Error(
        'API Google Calendar non abilitata nel progetto Google Cloud collegato.'
      );
    }
  }

  if (detail) {
    return new Error(`${fallbackMessage} (${res.status}: ${detail})`);
  }
  return new Error(`${fallbackMessage} (HTTP ${res.status})`);
}

function buildAuthProvider(loginHint?: string): GoogleAuthProvider {
  const authProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_CALENDAR_SCOPES) {
    authProvider.addScope(scope);
  }
  const params: Record<string, string> = {
    include_granted_scopes: 'true',
  };
  if (needsConsentPrompt) {
    params.prompt = 'consent';
  }
  if (loginHint?.trim()) {
    params.login_hint = loginHint.trim();
  }
  authProvider.setCustomParameters(params);
  return authProvider;
}

export function initGoogleCalendarAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) {
  let wasAuthenticated = false;
  return subscribeGoogleCalendarState((state) => {
    if (state.connected && cachedAccessToken && auth.currentUser) {
      wasAuthenticated = true;
      onAuthSuccess?.(auth.currentUser, cachedAccessToken);
    } else if (!state.isSigningIn && !state.connected && wasAuthenticated) {
      wasAuthenticated = false;
      onAuthCleared?.();
    }
  });
}

function extractFirebaseErrorCode(err: unknown): string {
  return err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
    ? (err as { code: string }).code
    : '';
}

function formatFirebaseSignInError(err: unknown): Error {
  const code = extractFirebaseErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : '';

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';
    const projectId = firebaseConfig.projectId || '';
    const localUrl = `http://localhost${port}`;
    return new Error(
      `Dominio "${host || 'attuale'}" non autorizzato da Firebase per l’accesso Google. ` +
        `Sul PC server apri ${localUrl} per collegare Google Calendar, oppure aggiungi "${host}" tra i Domini autorizzati in Firebase Console ` +
        `(progetto ${projectId} → Authentication → Settings → Authorized domains).`
    );
  }

  if (code === 'auth/popup-blocked') {
    return new Error(
      'Popup di accesso Google bloccato dal browser. Consenti i popup per questo sito e riprova.'
    );
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Finestra di accesso Google chiusa prima del completamento.');
  }

  return err instanceof Error ? err : new Error('Accesso a Google Calendar non riuscito.');
}

export async function signInWithGoogleCalendar(options?: {
  silentAutoAttempt?: boolean;
}): Promise<{
  user: User;
  accessToken: string;
} | null> {
  if (inFlightSignIn) {
    return inFlightSignIn;
  }

  const loginHint = persistedUserEmail || auth.currentUser?.email || '';
  const provider = buildAuthProvider(loginHint);

  isSigningIn = true;
  emitState();

  const runSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
    try {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Token di accesso Google Calendar non ricevuto');
      }
      cachedAccessToken = credential.accessToken;
      cachedUserEmail = result.user.email || loginHint;
      persistedUserEmail = cachedUserEmail;
      needsConsentPrompt = false;
      writeStorageString(STORAGE_KEY_WAS_CONNECTED, 'true');
      if (cachedUserEmail) {
        writeStorageString(STORAGE_KEY_LAST_EMAIL, cachedUserEmail);
      }
      emitState();
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (err) {
      if (options?.silentAutoAttempt) {
        const code = extractFirebaseErrorCode(err);
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request' ||
          code === 'auth/unauthorized-domain'
        ) {
          return null;
        }
      }
      throw formatFirebaseSignInError(err);
    } finally {
      isSigningIn = false;
      inFlightSignIn = null;
      emitState();
    }
  };

  inFlightSignIn = runSignIn();
  return inFlightSignIn;
}

/**
 * Synchronously triggers a fast Google Calendar reconnect (using login_hint)
 * inside a user click gesture (e.g. clicking "Appuntamenti" in the sidebar)
 * when the user was previously connected and has auto-sync enabled.
 */
export function triggerAutoReconnectIfNeeded(): boolean {
  if (
    cachedAccessToken ||
    isSigningIn ||
    autoReconnectAttemptedInSession ||
    !isGoogleCalendarAutoSyncEnabled() ||
    !wasGoogleCalendarConnected()
  ) {
    return false;
  }
  autoReconnectAttemptedInSession = true;
  void signInWithGoogleCalendar({ silentAutoAttempt: true }).catch(() => {
    // Non-blocking: AppointmentsView keeps the 1-click Google button ready
  });
  return true;
}

export async function signOutGoogleCalendar(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
  cachedUserEmail = '';
  persistedUserEmail = '';
  sessionAutoSyncAuthorized = false;
  autoReconnectAttemptedInSession = false;
  lastEventsSyncedAt = null;
  cachedEventsByMonth.clear();
  writeStorageString(STORAGE_KEY_WAS_CONNECTED, null);
  writeStorageString(STORAGE_KEY_LAST_EMAIL, null);
  emitState();
}

export function getGoogleCalendarToken(): string | null {
  return cachedAccessToken;
}

export async function listGoogleCalendarEvents(
  timeMinIso: string,
  timeMaxIso: string,
  monthKey?: string
): Promise<GoogleCalendarEventSummary[]> {
  if (!cachedAccessToken) {
    throw new Error('Autenticazione Google Calendar necessaria');
  }
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '50',
  });
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${cachedAccessToken}` },
    }
  );
  if (!res.ok) {
    throw await parseGoogleApiError(res, 'Impossibile leggere gli eventi da Google Calendar');
  }
  const data = (await res.json()) as { items?: GoogleCalendarEventSummary[] };
  const items = data.items || [];
  if (monthKey) {
    cachedEventsByMonth.set(monthKey, items);
  }
  lastEventsSyncedAt = new Date().toISOString();
  emitState();
  return items;
}

export async function upsertGoogleCalendarEvent(
  appointment: Appointment,
  shopName: string
): Promise<{ id: string; htmlLink?: string }> {
  if (!cachedAccessToken) {
    throw new Error('Autenticazione Google Calendar necessaria');
  }
  const payload = buildGoogleCalendarEventPayload(appointment, shopName);
  const baseUrl = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const existingEventId = appointment.googleEventId?.trim() || '';

  const sendRequest = (url: string, method: 'POST' | 'PATCH') =>
    fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${cachedAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

  let res: Response;
  if (existingEventId) {
    res = await sendRequest(`${baseUrl}/${encodeURIComponent(existingEventId)}`, 'PATCH');
    // If the event was deleted on Google Calendar (or belongs to another account), recreate it
    if (res.status === 404 || res.status === 410) {
      res = await sendRequest(baseUrl, 'POST');
    }
  } else {
    res = await sendRequest(baseUrl, 'POST');
  }

  if (!res.ok) {
    throw await parseGoogleApiError(res, 'Errore durante il salvataggio su Google Calendar');
  }
  const data = (await res.json()) as { id: string; htmlLink?: string };
  return data;
}

export async function deleteGoogleCalendarEvent(eventId: string): Promise<void> {
  if (!cachedAccessToken) {
    throw new Error('Autenticazione Google Calendar necessaria');
  }
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${cachedAccessToken}` },
    }
  );
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw await parseGoogleApiError(res, 'Errore durante l’eliminazione da Google Calendar');
  }
}
