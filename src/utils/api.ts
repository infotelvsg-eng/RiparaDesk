import type {
  AppMaintenanceActionResult,
  AppMaintenanceStatus,
  Appointment,
  AppThemeConfig,
  AutoBackupRecord,
  AutoBackupScope,
  BackupInfo,
  BackupInspectResult,
  BackupRestoreResult,
  BrowseFoldersResult,
  ConnectedStation,
  Customer,
  DevicePhoto,
  DirectPrintReceiptResponse,
  LicenseGateStatus,
  LicensePlan,
  LicenseRecord,
  LicenseStatus,
  Operator,
  OperatorRole,
  PrintProfileConfig,
  PrintProfileKey,
  Reminder,
  RepairAttachment,
  RepairTicket,
  ShopSettings,
  SparePart,
  StatusConfig,
  SystemPrintersResponse,
  UsedPurchase,
  UsedPurchaseDocumentAttachment,
  WSServerEvent,
} from '../../shared/types';

let memoryToken: string | null = null;
const unauthorizedListeners = new Set<() => void>();
const licenseBlockedListeners = new Set<(status?: LicenseGateStatus) => void>();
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

export function subscribeUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function subscribeLicenseBlocked(listener: (status?: LicenseGateStatus) => void): () => void {
  licenseBlockedListeners.add(listener);
  return () => {
    licenseBlockedListeners.delete(listener);
  };
}

function notifyUnauthorized() {
  for (const listener of unauthorizedListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

function notifyLicenseBlocked(status?: LicenseGateStatus) {
  for (const listener of licenseBlockedListeners) {
    try {
      listener(status);
    } catch {
      // ignore listener errors
    }
  }
}

const DEFAULT_API_TIMEOUT_MS = 30_000;

interface ApiFetchOptions extends RequestInit {
  overrideToken?: string;
}

async function apiFetch<T>(url: string, options: ApiFetchOptions = {}): Promise<T> {
  const { overrideToken, ...requestInit } = options;
  const headers = new Headers(requestInit.headers);
  if (!(requestInit.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Client-Id', CLIENT_ID);
  const activeToken = overrideToken ?? memoryToken;
  const hadToken = Boolean(activeToken);
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  let controller: AbortController | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  if (!requestInit.signal && typeof AbortController !== 'undefined') {
    controller = new AbortController();
    timeoutId = setTimeout(() => controller?.abort(), DEFAULT_API_TIMEOUT_MS);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...requestInit,
      headers,
      signal: requestInit.signal ?? controller?.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Richiesta scaduta: verifica la connessione al server e riprova.');
    }
    throw new Error('Impossibile contattare il server. Verifica la connessione di rete.');
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  if (!res.ok) {
    let message = `Errore HTTP ${res.status}`;
    let errBody: Record<string, unknown> | null = null;
    try {
      errBody = (await res.json()) as Record<string, unknown>;
      if (typeof errBody?.error === 'string' && errBody.error) {
        message = errBody.error;
      } else if (typeof errBody?.message === 'string' && errBody.message) {
        message = errBody.message;
      }
    } catch {
      // ignore json parse failure
    }
    if (res.status === 403 && errBody?.code === 'LICENSE_REQUIRED') {
      notifyLicenseBlocked(errBody.licenseStatus as LicenseGateStatus | undefined);
    }
    const isPasswordCheckRoute =
      url.startsWith('/api/auth/login') ||
      url.startsWith('/api/auth/verify-admin-password') ||
      url.startsWith('/api/licenses/superuser-auth');
    if (res.status === 401 && hadToken && !overrideToken && !isPasswordCheckRoute) {
      notifyUnauthorized();
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  shopName: string;
  theme?: AppThemeConfig;
  license?: LicenseGateStatus;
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
  reminders?: Reminder[];
  usedPurchases?: UsedPurchase[];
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
  deleteRepairsByYear: (payload: {
    year: number;
    adminPassword: string;
    confirmStep1: boolean;
    confirmStep2: boolean;
  }) =>
    apiFetch<{ ok: boolean; year: number; deletedCount: number; remainingCount: number }>(
      '/api/repairs/delete-by-year',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
  parseRepairImportFile: (payload: { filename: string; contentBase64: string }) =>
    apiFetch<{
      ok: boolean;
      format: string;
      headers: string[];
      rows: string[][];
      analysis: Array<{
        columnIndex: number;
        sourceHeader: string;
        matchKind: 'exact' | 'suggested' | 'unknown';
        autoTarget: string;
        suggestedTarget: string;
        reason: string;
      }>;
    }>('/api/repairs/parse-import-file', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importRepairsBulk: (repairs: Partial<RepairTicket>[]) =>
    apiFetch<{ ok: boolean; importedCount: number; repairs: RepairTicket[] }>(
      '/api/repairs/import',
      {
        method: 'POST',
        body: JSON.stringify({ repairs }),
      }
    ),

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

  saveReminder: (reminder: Partial<Reminder>) =>
    apiFetch<Reminder>('/api/reminders', {
      method: 'POST',
      body: JSON.stringify(reminder),
    }),
  deleteReminder: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  saveUsedPurchase: (purchase: Partial<UsedPurchase>) =>
    apiFetch<UsedPurchase>('/api/used-purchases', {
      method: 'POST',
      body: JSON.stringify(purchase),
    }),
  deleteUsedPurchase: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/used-purchases/${encodeURIComponent(id)}`, {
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

  pickBackupFolder: () =>
    apiFetch<{ supported: boolean; cancelled: boolean; path?: string }>(
      '/api/backups/pick-folder',
      { method: 'POST' }
    ),

  browseBackupFolders: (dir?: string) => {
    const query = dir ? `?dir=${encodeURIComponent(dir)}` : '';
    return apiFetch<BrowseFoldersResult>(`/api/backups/browse-folders${query}`);
  },

  createBackupSubfolder: (payload: { parentDir: string; name: string }) =>
    apiFetch<{ path: string }>('/api/backups/create-folder', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  inspectBackupFile: async (file: File): Promise<BackupInspectResult> => {
    const headers = new Headers();
    headers.set('Content-Type', 'application/octet-stream');
    headers.set('X-Client-Id', CLIENT_ID);
    headers.set('X-Backup-Filename', encodeURIComponent(file.name || 'backup.db'));
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch('/api/backups/inspect', {
      method: 'POST',
      headers,
      body: file,
    });
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.error) message = errBody.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<BackupInspectResult>;
  },

  restoreBackup: async (
    payload:
      | { source: 'existing'; filename: string; folder?: string }
      | { source: 'upload'; file: File }
  ): Promise<BackupRestoreResult> => {
    if (payload.source === 'existing') {
      return apiFetch<BackupRestoreResult>('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    const headers = new Headers();
    headers.set('Content-Type', 'application/octet-stream');
    headers.set('X-Client-Id', CLIENT_ID);
    headers.set('X-Backup-Filename', encodeURIComponent(payload.file.name || 'backup.db'));
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch('/api/backups/restore', {
      method: 'POST',
      headers,
      body: payload.file,
    });
    if (!res.ok) {
      let message = `Errore HTTP ${res.status}`;
      try {
        const errBody = await res.json();
        if (errBody?.error) message = errBody.error;
      } catch {
        // ignore parse failure
      }
      throw new Error(message);
    }
    return res.json() as Promise<BackupRestoreResult>;
  },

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

  createUsedPurchaseSignatureSession: (payload: {
    usedPurchaseId?: string;
    sellerName?: string;
    deviceLabel?: string;
  }) =>
    apiFetch<UsedPurchaseSignatureSessionCreateResponse>('/api/used-purchases/signature-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getUsedPurchaseSignatureSessionStatus: (token: string) =>
    apiFetch<SignatureSessionStatusResponse>(
      `/api/used-purchases/signature-session/${encodeURIComponent(token)}`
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

  createUsedPurchaseDocumentSession: (payload: {
    usedPurchaseId?: string;
    sellerName?: string;
    deviceLabel?: string;
    existingCount?: number;
  }) =>
    apiFetch<UsedPurchaseDocumentSessionCreateResponse>('/api/used-purchases/document-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getUsedPurchaseDocumentSessionStatus: (token: string) =>
    apiFetch<UsedPurchaseDocumentSessionStatusResponse>(
      `/api/used-purchases/document-session/${encodeURIComponent(token)}`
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
    photos: Array<{ name: string; dataUrl: string; capturedAt?: string; timestamped?: boolean }>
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

  getSystemPrinters: () => apiFetch<SystemPrintersResponse>('/api/printers'),

  printReceiptDirect: (payload: {
    repairId: string;
    profileKey: PrintProfileKey;
    overrideProfile?: Partial<PrintProfileConfig>;
  }) =>
    apiFetch<DirectPrintReceiptResponse>('/api/printers/print-receipt', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  printTestPage: (payload: {
    profileKey: PrintProfileKey;
    profile?: Partial<PrintProfileConfig>;
  }) =>
    apiFetch<DirectPrintReceiptResponse>('/api/printers/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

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

  createAestheticProofSession: (repairId: string) =>
    apiFetch<AestheticProofSessionCreateResponse>(
      `/api/repairs/${encodeURIComponent(repairId)}/aesthetic-proof-session`,
      { method: 'POST' }
    ),

  fetchPublicAestheticProof: async (token: string): Promise<PublicAestheticProofPayload> => {
    const res = await fetch(`/api/public/aesthetic-proof/${encodeURIComponent(token)}`);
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
    return res.json() as Promise<PublicAestheticProofPayload>;
  },

  getMaintenanceStatus: () =>
    apiFetch<AppMaintenanceStatus>('/api/maintenance/status'),

  clearAppCache: () =>
    apiFetch<AppMaintenanceActionResult>('/api/maintenance/clear-cache', {
      method: 'POST',
    }),

  optimizeDatabase: () =>
    apiFetch<AppMaintenanceActionResult>('/api/maintenance/optimize-db', {
      method: 'POST',
    }),

  cleanOrphanMedia: () =>
    apiFetch<AppMaintenanceActionResult>('/api/maintenance/clean-orphans', {
      method: 'POST',
    }),

  runIntegrityCheck: () =>
    apiFetch<AppMaintenanceActionResult>('/api/maintenance/integrity-check', {
      method: 'POST',
    }),

  runFullHealthCheck: () =>
    apiFetch<AppMaintenanceActionResult>('/api/maintenance/full-health-check', {
      method: 'POST',
    }),

  // License activation & commercial serial management
  getLicenseStatus: (refresh = false) =>
    apiFetch<LicenseGateStatus>(`/api/licenses/status${refresh ? '?refresh=1' : ''}`),

  activateLicense: (serialKey: string, label?: string) =>
    apiFetch<LicenseGateStatus>('/api/licenses/activate', {
      method: 'POST',
      body: JSON.stringify({ serialKey, label }),
    }),

  deactivateLicense: (
    options?: { unbindThisInstallation?: boolean },
    overrideToken?: string
  ) =>
    apiFetch<LicenseGateStatus>('/api/licenses/deactivate', {
      method: 'POST',
      overrideToken,
      body: JSON.stringify(options ?? {}),
    }),

  superuserLicenseAuth: (payload: {
    username: string;
    password: string;
    setup?: boolean;
  }) =>
    apiFetch<{ token: string; username: string; displayName: string; envLocked: boolean }>(
      '/api/licenses/superuser-auth',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  changeSuperuserLicensePassword: (
    payload: { currentPassword: string; newPassword: string },
    overrideToken: string
  ) =>
    apiFetch<{ ok: boolean }>('/api/licenses/superuser-password', {
      method: 'POST',
      overrideToken,
      body: JSON.stringify(payload),
    }),

  setLicenseGateSuspended: (suspended: boolean, overrideToken: string) =>
    apiFetch<LicenseGateStatus>('/api/licenses/gate', {
      method: 'POST',
      overrideToken,
      body: JSON.stringify({ suspended }),
    }),

  listLicenses: (overrideToken?: string) =>
    apiFetch<{ licenses: LicenseRecord[]; status: LicenseGateStatus }>('/api/admin/licenses', {
      overrideToken,
    }),

  createLicense: (
    payload: {
      customerName: string;
      customerCompany?: string;
      customerEmail?: string;
      customerPhone?: string;
      customerVat?: string;
      plan?: LicensePlan;
      status?: LicenseStatus;
      maxActivations?: number;
      expiresAt?: string;
      notes?: string;
      customSerialKey?: string;
      activateLocally?: boolean;
      installationLabel?: string;
    },
    overrideToken?: string
  ) =>
    apiFetch<{ record: LicenseRecord; status: LicenseGateStatus }>('/api/admin/licenses', {
      method: 'POST',
      overrideToken,
      body: JSON.stringify(payload),
    }),

  updateLicense: (
    id: string,
    payload: {
      customerName?: string;
      customerCompany?: string;
      customerEmail?: string;
      customerPhone?: string;
      customerVat?: string;
      plan?: LicensePlan;
      status?: LicenseStatus;
      maxActivations?: number;
      expiresAt?: string;
      notes?: string;
    },
    overrideToken?: string
  ) =>
    apiFetch<{ record: LicenseRecord; status: LicenseGateStatus }>(
      `/api/admin/licenses/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        overrideToken,
        body: JSON.stringify(payload),
      }
    ),

  setLicenseStatus: (
    id: string,
    status: 'attivo' | 'sospeso' | 'revocato',
    overrideToken?: string
  ) =>
    apiFetch<{ record: LicenseRecord; status: LicenseGateStatus }>(
      `/api/admin/licenses/${encodeURIComponent(id)}/status`,
      {
        method: 'PATCH',
        overrideToken,
        body: JSON.stringify({ status }),
      }
    ),

  unbindLicenseInstallations: (
    id: string,
    installationId?: string,
    overrideToken?: string
  ) =>
    apiFetch<{ record: LicenseRecord; status: LicenseGateStatus }>(
      `/api/admin/licenses/${encodeURIComponent(id)}/unbind`,
      {
        method: 'POST',
        overrideToken,
        body: JSON.stringify(installationId ? { installationId } : {}),
      }
    ),

  deleteLicense: (id: string, overrideToken?: string) =>
    apiFetch<{ ok: boolean; status: LicenseGateStatus }>(
      `/api/admin/licenses/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        overrideToken,
      }
    ),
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

export interface RemoteQrSessionFields {
  remoteUrl?: string | null;
  lanUrl?: string;
  remoteMode?: 'tunnel' | 'public_origin' | 'lan_only';
  remoteError?: string;
  mobileOrigin?: string;
}

export interface SignatureSessionCreateResponse extends RemoteQrSessionFields {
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

export interface OperatorSignatureSessionCreateResponse extends RemoteQrSessionFields {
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

export interface UsedPurchaseSignatureSessionCreateResponse extends RemoteQrSessionFields {
  token: string;
  usedPurchaseId?: string;
  sellerName: string;
  deviceLabel: string;
  expiresAt: number;
}

export interface PublicSignatureSessionInfo {
  kind?: 'repair' | 'operator' | 'used_purchase';
  ticketNumber: string;
  shopName: string;
  deviceLabel: string;
  customerDisplay: string;
  expiresAt: number;
  completed: boolean;
  signedAt?: string;
}

export interface PhotoSessionCreateResponse extends RemoteQrSessionFields {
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

export interface UsedPurchaseDocumentSessionCreateResponse extends RemoteQrSessionFields {
  token: string;
  target: 'used_purchase_document';
  expiresAt: number;
  existingCount: number;
  maxPhotos: number;
}

export interface UsedPurchaseDocumentSessionStatusResponse {
  status: 'active' | 'expired';
  target?: 'used_purchase_document';
  expiresAt?: number;
  documents?: UsedPurchaseDocumentAttachment[];
  uploadedIds?: string[];
  addedCount?: number;
  maxPhotos?: number;
}

export interface PublicPhotoSessionInfo {
  ticketNumber: string;
  shopName: string;
  target?: 'aestheticPhotos' | 'attachments' | 'used_purchase_document';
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

export interface AestheticProofSessionCreateResponse extends RemoteQrSessionFields {
  token: string;
  repairId: string;
  ticketNumber: string;
  expiresAt: number;
}

export interface PublicAestheticProofPayload {
  shopName: string;
  shopLogo: string;
  shopPhone: string;
  ticketNumber: string;
  createdAt: string;
  customerDisplay: string;
  deviceLabel: string;
  imeiOrSerial: string;
  aestheticNotes: string;
  photos: DevicePhoto[];
  expiresAt: number;
}

export interface PatternSessionCreateResponse extends RemoteQrSessionFields {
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
  let reconnectAttempt = 0;

  const connect = () => {
    if (closedByCaller) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}&clientId=${encodeURIComponent(CLIENT_ID)}`;
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      reconnectAttempt = 0;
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
      if (closedByCaller) return;
      if (ev.code === 4001) {
        notifyUnauthorized();
        return;
      }
      if (ev.code === 4003) {
        notifyLicenseBlocked();
        return;
      }
      if (ev.code !== 4000) {
        const delayMs = Math.min(15_000, 2000 * Math.pow(2, Math.min(reconnectAttempt, 3)));
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(connect, delayMs);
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
