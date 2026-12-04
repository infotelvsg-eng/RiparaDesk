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

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let needsConsentPrompt = false;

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
      needsConsentPrompt = true;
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

function buildAuthProvider(): GoogleAuthProvider {
  const authProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_CALENDAR_SCOPES) {
    authProvider.addScope(scope);
  }
  authProvider.setCustomParameters(
    needsConsentPrompt
      ? { prompt: 'consent', include_granted_scopes: 'true' }
      : { include_granted_scopes: 'true' }
  );
  return authProvider;
}

export function initGoogleCalendarAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthCleared?.();
    }
  });
}

export async function signInWithGoogleCalendar(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, buildAuthProvider());
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token di accesso Google Calendar non ricevuto');
    }
    cachedAccessToken = credential.accessToken;
    needsConsentPrompt = false;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleCalendar(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export function getGoogleCalendarToken(): string | null {
  return cachedAccessToken;
}

export interface GoogleCalendarEventSummary {
  id: string;
  summary: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  description?: string;
  htmlLink?: string;
}

export async function listGoogleCalendarEvents(
  timeMinIso: string,
  timeMaxIso: string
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
  return data.items || [];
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
