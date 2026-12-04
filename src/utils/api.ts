import type {
  Appointment,
  AppThemeConfig,
  AutoBackupRecord,
  AutoBackupScope,
  BackupInfo,
  ConnectedStation,
  Customer,
  DevicePhoto,
  Operator,
  OperatorRole,
  RepairAttachment,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
  WSServerEvent,
} from '../../shared/types';

let memoryToken: string | null = null;
const CLIENT_ID = typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `ws_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export function getClientId(): string {
  return CLIENT_ID;
}

export function setSessionToken(token: string | null) {
  memoryToken = token;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  headers.set('X-Client-Id', CLIENT_ID);
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let message = `Errore HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  shopName: string;
  theme?: AppThemeConfig;
}

export interface AuthSuccessResponse {
  operator: Operator;
  token: string;
}

export interface NasInfo {
  activePath: string;
  dbFilePath: string;
  folderLabel: string;
  fileSizeBytes: number;
}

export interface BootstrapResponse {
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  settings: ShopSettings;
  operators: Operator[];
  nasInfo: NasInfo;
  backupInfo: BackupInfo;
  startupBackup?: AutoBackupRecord | null;
  stations: ConnectedStation[];
}

export const api = {
  getAuthStatus: () => apiFetch<AuthStatusResponse>('/api/auth/status'),
  setupAdmin: (payload: { username: string; displayName: string; password: string }) =>
    apiFetch<AuthSuccessResponse>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    apiFetch<AuthSuccessResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyAdminPassword: (adminPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/verify-admin-password', {
      method: 'POST',
      body: JSON.stringify({ adminPassword }),
    }),
  fetchBootstrap: () => apiFetch<BootstrapResponse>('/api/bootstrap'),

  reserveRepair: (
    prefillCustomer?: Partial<Customer>,
    prefillDevice?: {
      deviceType?: string;
      brand?: string;
      model?: string;
      reportedIssue?: string;
    }
  ) =>
    apiFetch<RepairTicket>('/api/repairs/reserve', {
      method: 'POST',
      body: JSON.stringify({
        ...(prefillCustomer ? { prefillCustomer } : {}),
        ...(prefillDevice ? { prefillDevice } : {}),
      }),
    }),
  saveRepair: (repair: Partial<RepairTicket>) =>
    apiFetch<RepairTicket>('/api/repairs', {
      method: 'POST',
      body: JSON.stringify(repair),
    }),
  deleteRepair: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/repairs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  fetchCustomers: () => apiFetch<Customer[]>('/api/customers'),
  saveCustomer: (customer: Partial<Customer>) =>
    apiFetch<Customer>('/api/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    }),
  deleteCustomer: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/customers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  clearAllCustomers: (payload: {
    adminPassword: string;
    confirmStep1: boolean;
    confirmStep2: boolean;
  }) =>
    apiFetch<{ ok: boolean; deletedCount: number }>('/api/customers/clear-all', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveSpare: (spare: Partial<SparePart>) =>
    apiFetch<SparePart>('/api/spares', {
      method: 'POST',
      body: JSON.stringify(spare),
    }),
  deleteSpare: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/spares/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveAppointment: (appointment: Partial<Appointment>) =>
    apiFetch<Appointment>('/api/appointments', {
      method: 'POST',
      body: JSON.stringify(appointment),
    }),
  deleteAppointment: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/appointments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveSettings: (settings: ShopSettings) =>
    apiFetch<ShopSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  getBackupInfo: () => apiFetch<BackupInfo>('/api/backups/info'),

  runBackupNow: (payload?: { scope?: AutoBackupScope; destinationFolder?: string }) =>
    apiFetch<{ backup: AutoBackupRecord; backupInfo: BackupInfo; settings: ShopSettings }>(
      '/api/backups/run',
      {
        method: 'POST',
        body: JSON.stringify(payload ?? {}),
      }
    ),

  downloadBackupFile: async (filename: string, folder?: string): Promise<void> => {
    const query = folder ? `?folder=${encodeURIComponent(folder)}` : '';
    const headers = new Headers();
    headers.set('X-Client-Id', CLIENT_ID);
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch(
      `/api/backups/download/${encodeURIComponent(filename)}${query}`,
      { headers }
    );
    if (!res.ok) {
      throw new Error('Impossibile scaricare il file di backup');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  createBackup: () =>
    apiFetch<{ backup: AutoBackupRecord; nasInfo: NasInfo; backupInfo: BackupInfo }>(
      '/api/nas/backup',
      {
        method: 'POST',
      }
    ),

  createOperator: (payload: {
    username: string;
    displayName: string;
    role: OperatorRole;
    password: string;
    signatureDataUrl?: string;
    signatureSignedAt?: string;
  }) =>
    apiFetch<{ operator: Operator; operators: Operator[] }>('/api/operators', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOperatorSignature: (
    id: string,
    payload: { signatureDataUrl: string | null; signatureSignedAt?: string | null }
  ) =>
    apiFetch<{ operator: Operator | null; operators: Operator[] }>(
      `/api/operators/${encodeURIComponent(id)}/signature`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  createOperatorSignatureSession: (payload: { operatorId?: string; operatorName?: string }) =>
    apiFetch<OperatorSignatureSessionCreateResponse>('/api/operators/signature-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOperatorSignatureSessionStatus: (token: string) =>
    apiFetch<OperatorSignatureSessionStatusResponse>(
      `/api/operators/signature-session/${encodeURIComponent(token)}`
    ),

  createSignatureSession: (repairId: string) =>
    apiFetch<SignatureSessionCreateResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/signature-session`,
      { method: 'POST' }
    ),

  getSignatureSessionStatus: (repairId: string, token: string) =>
    apiFetch<SignatureSessionStatusResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/signature-session/${encodeURIComponent(token)}`
    ),

  fetchPublicSignatureSession: async (token: string): Promise<PublicSignatureSessionInfo> => {
    const res = await fetch(`/api/public/signature-session/${encodeURIComponent(token)}`);
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<PublicSignatureSessionInfo>;
  },

  submitPublicSignature: async (
    token: string,
    signatureDataUrl: string
  ): Promise<{ ok: boolean; signedAt: string; ticketNumber: string }> => {
    const res = await fetch(`/api/public/signature-session/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signatureDataUrl }),
    });
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<{ ok: boolean; signedAt: string; ticketNumber: string }>;
  },

  createPhotoSession: (repairId: string, target: 'aestheticPhotos' | 'attachments' = 'aestheticPhotos') =>
    apiFetch<PhotoSessionCreateResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/photo-session`,
      {
        method: 'POST',
        body: JSON.stringify({ target }),
      }
    ),

  getPhotoSessionStatus: (repairId: string, token: string) =>
    apiFetch<PhotoSessionStatusResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/photo-session/${encodeURIComponent(token)}`
    ),

  fetchPublicPhotoSession: async (token: string): Promise<PublicPhotoSessionInfo> => {
    const res = await fetch(`/api/public/photo-session/${encodeURIComponent(token)}`);
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<PublicPhotoSessionInfo>;
  },

  submitPublicPhotos: async (
    token: string,
    photos: Array<{ name: string; dataUrl: string }>
  ): Promise<PublicPhotoUploadResponse> => {
    const res = await fetch(`/api/public/photo-session/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photos }),
    });
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<PublicPhotoUploadResponse>;
  },

  createPatternSession: (repairId: string) =>
    apiFetch<PatternSessionCreateResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/pattern-session`,
      { method: 'POST' }
    ),

  getPatternSessionStatus: (repairId: string, token: string) =>
    apiFetch<PatternSessionStatusResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/pattern-session/${encodeURIComponent(token)}`
    ),

  fetchPublicPatternSession: async (token: string): Promise<PublicPatternSessionInfo> => {
    const res = await fetch(`/api/public/pattern-session/${encodeURIComponent(token)}`);
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<PublicPatternSessionInfo>;
  },

  submitPublicPattern: async (
    token: string,
    pattern: number[]
  ): Promise<{ ok: boolean; capturedAt: string; ticketNumber: string }> => {
    const res = await fetch(`/api/public/pattern-session/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pattern }),
    });
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<{ ok: boolean; capturedAt: string; ticketNumber: string }>;
  },

  deleteOperator: (id: string) =>
    apiFetch<{ operators: Operator[] }>(`/api/operators/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createPrintSession: (repairId: string, mode: 'accettazione' | 'consegna') =>
    apiFetch<PrintSessionCreateResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/print-session`,
      {
        method: 'POST',
        body: JSON.stringify({ mode }),
      }
    ),

  fetchPublicPrintSession: async (token: string): Promise<PublicPrintSessionPayload> => {
    const res = await fetch(`/api/public/print-session/${encodeURIComponent(token)}`);
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body?.error) message = body.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<PublicPrintSessionPayload>;
  },
};

export interface PrintSessionCreateResponse {
  token: string;
  repairId: string;
  mode: 'accettazione' | 'consegna';
  expiresAt: number;
}

export interface PublicPrintSessionPayload {
  mode: 'accettazione' | 'consegna';
  repair: RepairTicket;
  settings: ShopSettings;
  statuses: StatusConfig[];
  technicianSignature: { signatureDataUrl: string; technicianName: string } | null;
  expiresAt: number;
}

export interface SignatureSessionCreateResponse {
  token: string;
  repairId: string;
  ticketNumber: string;
  expiresAt: number;
}

export interface SignatureSessionStatusResponse {
  status: 'pending' | 'completed' | 'expired';
  expiresAt?: number;
  signedAt?: string;
  signatureDataUrl?: string;
}

export interface OperatorSignatureSessionCreateResponse {
  token: string;
  operatorId?: string;
  operatorName: string;
  expiresAt: number;
}

export interface OperatorSignatureSessionStatusResponse {
  status: 'pending' | 'completed' | 'expired';
  expiresAt?: number;
  signedAt?: string;
  signatureDataUrl?: string;
  operators?: Operator[];
  settings?: ShopSettings;
}

export interface PublicSignatureSessionInfo {
  kind?: 'repair' | 'operator';
  ticketNumber: string;
  shopName: string;
  deviceLabel: string;
  customerDisplay: string;
  expiresAt: number;
  completed: boolean;
  signedAt?: string;
}

export interface PhotoSessionCreateResponse {
  token: string;
  repairId: string;
  target?: 'aestheticPhotos' | 'attachments';
  ticketNumber: string;
  expiresAt: number;
  existingCount: number;
  maxPhotos: number;
}

export interface PhotoSessionStatusResponse {
  status: 'active' | 'expired';
  target?: 'aestheticPhotos' | 'attachments';
  expiresAt?: number;
  photos?: DevicePhoto[];
  attachments?: RepairAttachment[];
  uploadedIds?: string[];
  addedCount?: number;
  maxPhotos?: number;
}

export interface PublicPhotoSessionInfo {
  ticketNumber: string;
  shopName: string;
  target?: 'aestheticPhotos' | 'attachments';
  deviceLabel: string;
  customerDisplay: string;
  expiresAt: number;
  existingCount: number;
  maxPhotos: number;
  remainingSlots: number;
  uploadedPhotos: DevicePhoto[];
}

export interface PublicPhotoUploadResponse {
  ok: boolean;
  addedPhotos: DevicePhoto[];
  totalPhotos: number;
  remainingSlots: number;
  maxPhotos: number;
}

export interface PatternSessionCreateResponse {
  token: string;
  repairId: string;
  ticketNumber: string;
  expiresAt: number;
}

export interface PatternSessionStatusResponse {
  status: 'pending' | 'completed' | 'expired';
  expiresAt?: number;
  capturedAt?: string;
  pattern?: number[];
}

export interface PublicPatternSessionInfo {
  ticketNumber: string;
  shopName: string;
  deviceLabel: string;
  customerDisplay: string;
  expiresAt: number;
  completed: boolean;
  capturedAt?: string;
}

export function connectRealtimeSync(
  token: string,
  onEvent: (event: WSServerEvent) => void,
  onConnectionChange: (connected: boolean) => void
): () => void {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closedByCaller) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}&clientId=${encodeURIComponent(CLIENT_ID)}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      onConnectionChange(true);
    };

    ws.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as WSServerEvent;
        onEvent(parsed);
      } catch {
        // ignore invalid messages
      }
    };

    ws.onclose = (ev) => {
      onConnectionChange(false);
      if (!closedByCaller && ev.code !== 4001 && ev.code !== 4000) {
        reconnectTimer = setTimeout(connect, 2000);
      }
    };

    ws.onerror = () => {
      onConnectionChange(false);
    };
  };

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (ws) ws.close();
  };
}
