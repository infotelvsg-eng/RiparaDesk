import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  Appointment,
  Customer,
  LicenseInstallationBinding,
  LicenseRecord,
  Operator,
  OperatorRole,
  Reminder,
  RepairTicket,
  ShopSettings,
  SparePart,
  UsedPurchase,
} from '../shared/types';
import { normalizeLicensePlan, normalizeLicenseStatus } from '../shared/license';

export interface SqliteStoredOperator extends Operator {
  passwordHash: string;
}

export interface SqliteDatabaseState {
  version: number;
  operators: SqliteStoredOperator[];
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  reminders: Reminder[];
  usedPurchases: UsedPurchase[];
  settings: ShopSettings;
  ticketCountersByYear: Record<string, number>;
}

const SCHEMA_VERSION = '1';

export class SqliteStore {
  private dbPath: string;
  private conn: DatabaseSync;

  constructor(dbFilePath: string) {
    this.dbPath = dbFilePath;
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    this.conn = this.openWithRecovery();
  }

  private isCorruptionError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: unknown; errcode?: unknown; errstr?: unknown; message?: unknown };
    if (e.errcode === 11 || e.errcode === 26) return true;
    const text = `${String(e.errstr || '')} ${String(e.message || '')}`.toLowerCase();
    return (
      text.includes('database disk image is malformed') ||
      text.includes('file is not a database') ||
      text.includes('corrupt')
    );
  }

  private removeWalSidecars(): boolean {
    let removedAny = false;
    for (const suffix of ['-wal', '-shm', '-journal']) {
      const sidecar = `${this.dbPath}${suffix}`;
      if (fs.existsSync(sidecar)) {
        try {
          fs.unlinkSync(sidecar);
          removedAny = true;
        } catch {
          // ignore unlink failure
        }
      }
    }
    return removedAny;
  }

  private openWithRecovery(): DatabaseSync {
    const tryOpen = (): DatabaseSync => {
      const conn = new DatabaseSync(this.dbPath);
      try {
        this.conn = conn;
        this.initializePragmasAndSchema();
        return conn;
      } catch (err) {
        try {
          conn.close();
        } catch {
          // ignore close failure
        }
        throw err;
      }
    };

    try {
      return tryOpen();
    } catch (firstErr) {
      if (!this.isCorruptionError(firstErr)) {
        throw firstErr;
      }

      // 1. Most common cause after abrupt process kill or non-atomic sync: stale/desynced -wal/-shm files.
      if (this.removeWalSidecars()) {
        console.warn(
          `[SqliteStore] Rilevati file WAL/SHM corrotti o disallineati per ${this.dbPath}. Rimozione sidecar e riapertura del database...`
        );
        try {
          const recovered = tryOpen();
          const check = recovered.prepare('PRAGMA quick_check;').all() as Array<{
            quick_check?: string;
          }>;
          const isOk =
            check.length === 1 &&
            typeof check[0]?.quick_check === 'string' &&
            check[0].quick_check.toLowerCase() === 'ok';
          if (isOk) {
            console.warn(`[SqliteStore] Database ${this.dbPath} recuperato correttamente.`);
            return recovered;
          }
          try {
            recovered.close();
          } catch {
            // ignore
          }
        } catch {
          // Fall through to quarantine main DB file
        }
      }

      // 2. If the main database file itself is unreadable, quarantine it so startup can recover cleanly.
      const quarantinePath = `${this.dbPath}.corrupt-${Date.now()}`;
      try {
        if (fs.existsSync(this.dbPath)) {
          fs.renameSync(this.dbPath, quarantinePath);
          console.error(
            `[SqliteStore] Database principale corrotto spostato in quarantena: ${quarantinePath}`
          );
        }
      } catch {
        throw firstErr;
      }
      this.removeWalSidecars();
      return tryOpen();
    }
  }

  private initializePragmasAndSchema() {
    this.conn.exec('PRAGMA journal_mode = WAL;');
    this.conn.exec('PRAGMA synchronous = NORMAL;');
    this.conn.exec('PRAGMA foreign_keys = ON;');
    this.conn.exec('PRAGMA busy_timeout = 5000;');

    this.conn.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS operators (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        signature_url TEXT,
        signature_signed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        phone2 TEXT,
        email TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
      CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(last_name, first_name);
      CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers(created_at DESC);

      CREATE TABLE IF NOT EXISTS repairs (
        id TEXT PRIMARY KEY,
        ticket_number TEXT NOT NULL,
        customer_id TEXT,
        customer_first_name TEXT,
        customer_last_name TEXT,
        customer_phone TEXT,
        brand TEXT,
        model TEXT,
        imei_or_serial TEXT,
        status_id TEXT NOT NULL,
        urgent INTEGER NOT NULL DEFAULT 0,
        entry_date TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_repairs_ticket_number ON repairs(ticket_number);
      CREATE INDEX IF NOT EXISTS idx_repairs_status_id ON repairs(status_id);
      CREATE INDEX IF NOT EXISTS idx_repairs_customer_id ON repairs(customer_id);
      CREATE INDEX IF NOT EXISTS idx_repairs_imei ON repairs(imei_or_serial);
      CREATE INDEX IF NOT EXISTS idx_repairs_created_at ON repairs(created_at DESC);

      CREATE TABLE IF NOT EXISTS spares (
        id TEXT PRIMARY KEY,
        item_type TEXT NOT NULL,
        status TEXT NOT NULL,
        brand TEXT,
        model TEXT,
        linked_ticket_number TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_spares_status ON spares(status);
      CREATE INDEX IF NOT EXISTS idx_spares_item_type ON spares(item_type);
      CREATE INDEX IF NOT EXISTS idx_spares_created_at ON spares(created_at DESC);

      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        status TEXT NOT NULL,
        customer_name TEXT,
        phone TEXT,
        linked_repair_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date);
      CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        status TEXT NOT NULL,
        customer_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reminders_date ON reminders(date);
      CREATE INDEX IF NOT EXISTS idx_reminders_status ON reminders(status);

      CREATE TABLE IF NOT EXISTS used_purchases (
        id TEXT PRIMARY KEY,
        purchase_date TEXT NOT NULL,
        seller_name TEXT,
        brand TEXT,
        model TEXT,
        imei_or_serial TEXT,
        payment_method TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_used_purchases_date ON used_purchases(purchase_date DESC);
      CREATE INDEX IF NOT EXISTS idx_used_purchases_imei ON used_purchases(imei_or_serial);

      CREATE TABLE IF NOT EXISTS licenses (
        id TEXT PRIMARY KEY,
        serial_key TEXT NOT NULL UNIQUE,
        customer_name TEXT NOT NULL,
        customer_company TEXT,
        customer_email TEXT,
        customer_phone TEXT,
        customer_vat TEXT,
        plan TEXT NOT NULL DEFAULT 'standard',
        status TEXT NOT NULL DEFAULT 'attivo',
        max_activations INTEGER NOT NULL DEFAULT 1,
        bound_installations_json TEXT NOT NULL DEFAULT '[]',
        issued_at TEXT NOT NULL,
        activated_at TEXT,
        expires_at TEXT,
        notes TEXT,
        created_by TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_licenses_serial ON licenses(serial_key);
      CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);
      CREATE INDEX IF NOT EXISTS idx_licenses_created_at ON licenses(created_at DESC);
    `);

    if (!this.getMeta('schema_version')) {
      this.setMeta('schema_version', SCHEMA_VERSION);
    }
  }

  public getDbPath(): string {
    return this.dbPath;
  }

  public getMeta(key: string): string | null {
    const row = this.conn
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get(key) as { value?: string } | undefined;
    return typeof row?.value === 'string' ? row.value : null;
  }

  public setMeta(key: string, value: string): void {
    this.conn
      .prepare(
        `INSERT INTO meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      )
      .run(key, value);
  }

  public getOrCreateMediaHmacKey(): string {
    const existing = this.getMeta('media_hmac_key');
    if (existing && /^[a-f0-9]{64}$/.test(existing)) {
      return existing;
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    this.setMeta('media_hmac_key', fresh);
    return fresh;
  }

  public getOrCreateInstallationId(): string {
    const existing = this.getMeta('installation_id');
    if (existing && /^INST-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/.test(existing)) {
      return existing;
    }
    const hex = crypto.randomBytes(6).toString('hex').toUpperCase();
    const fresh = `INST-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
    this.setMeta('installation_id', fresh);
    return fresh;
  }

  public getOrCreateLicenseSigningSecret(): string {
    const existing = this.getMeta('license_signing_secret');
    if (existing && /^[a-f0-9]{64}$/.test(existing)) {
      return existing;
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    this.setMeta('license_signing_secret', fresh);
    return fresh;
  }

  public getActiveLicenseSerial(): string {
    return (this.getMeta('active_license_serial') || '').trim();
  }

  public setActiveLicenseSerial(serial: string | null): void {
    const clean = (serial || '').trim();
    if (!clean) {
      this.conn.prepare('DELETE FROM meta WHERE key = ?').run('active_license_serial');
      return;
    }
    this.setMeta('active_license_serial', clean);
  }

  public isInitialized(): boolean {
    return this.getMeta('initialized') === '1' && this.getMeta('settings_json') !== null;
  }

  public runInTransaction<T>(fn: () => T): T {
    this.conn.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.conn.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.conn.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  public loadAll(): Partial<SqliteDatabaseState> {
    const settingsRaw = this.getMeta('settings_json');
    const countersRaw = this.getMeta('ticket_counters_json');

    const opRows = this.conn
      .prepare(
        `SELECT id, username, display_name, role, active, created_at, password_hash, signature_url, signature_signed_at
         FROM operators
         ORDER BY created_at ASC`
      )
      .all() as Array<{
      id: string;
      username: string;
      display_name: string;
      role: string;
      active: number;
      created_at: string;
      password_hash: string;
      signature_url: string | null;
      signature_signed_at: string | null;
    }>;

    const operators: SqliteStoredOperator[] = opRows.map((row) => ({
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      role: (row.role === 'admin' || row.role === 'tecnico' || row.role === 'accettazione'
        ? row.role
        : 'tecnico') as OperatorRole,
      active: row.active !== 0,
      createdAt: row.created_at,
      passwordHash: row.password_hash,
      ...(row.signature_url ? { signatureDataUrl: row.signature_url } : {}),
      ...(row.signature_signed_at ? { signatureSignedAt: row.signature_signed_at } : {}),
    }));

    const parseJsonRows = <T>(sql: string): T[] => {
      const rows = this.conn.prepare(sql).all() as Array<{ payload_json: string }>;
      const parsed: T[] = [];
      for (const row of rows) {
        try {
          parsed.push(JSON.parse(row.payload_json) as T);
        } catch {
          // skip malformed row
        }
      }
      return parsed;
    };

    const repairs = parseJsonRows<RepairTicket>(
      'SELECT payload_json FROM repairs ORDER BY sort_order ASC, created_at DESC'
    );
    const customers = parseJsonRows<Customer>(
      'SELECT payload_json FROM customers ORDER BY created_at DESC'
    );
    const spares = parseJsonRows<SparePart>(
      'SELECT payload_json FROM spares ORDER BY created_at DESC'
    );
    const appointments = parseJsonRows<Appointment>(
      'SELECT payload_json FROM appointments ORDER BY created_at DESC'
    );
    const reminders = parseJsonRows<Reminder>(
      'SELECT payload_json FROM reminders ORDER BY created_at DESC'
    );
    const usedPurchases = parseJsonRows<UsedPurchase>(
      'SELECT payload_json FROM used_purchases ORDER BY purchase_date DESC, created_at DESC'
    );

    let settings: ShopSettings | undefined;
    if (settingsRaw) {
      try {
        settings = JSON.parse(settingsRaw) as ShopSettings;
      } catch {
        settings = undefined;
      }
    }

    let ticketCountersByYear: Record<string, number> = {};
    if (countersRaw) {
      try {
        const parsed = JSON.parse(countersRaw);
        if (parsed && typeof parsed === 'object') {
          ticketCountersByYear = parsed as Record<string, number>;
        }
      } catch {
        ticketCountersByYear = {};
      }
    }

    return {
      version: 2,
      operators,
      repairs,
      customers,
      spares,
      appointments,
      reminders,
      usedPurchases,
      settings,
      ticketCountersByYear,
    };
  }

  public replaceAll(state: SqliteDatabaseState): void {
    this.runInTransaction(() => {
      this.conn.exec('DELETE FROM operators;');
      this.conn.exec('DELETE FROM customers;');
      this.conn.exec('DELETE FROM repairs;');
      this.conn.exec('DELETE FROM spares;');
      this.conn.exec('DELETE FROM appointments;');
      this.conn.exec('DELETE FROM reminders;');
      this.conn.exec('DELETE FROM used_purchases;');

      const insertOp = this.conn.prepare(
        `INSERT INTO operators (id, username, display_name, role, active, created_at, password_hash, signature_url, signature_signed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const op of state.operators) {
        insertOp.run(
          op.id,
          op.username,
          op.displayName,
          op.role,
          op.active ? 1 : 0,
          op.createdAt,
          op.passwordHash,
          op.signatureDataUrl ?? null,
          op.signatureSignedAt ?? null
        );
      }

      const insertCustomer = this.conn.prepare(
        `INSERT INTO customers (id, first_name, last_name, phone, phone2, email, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const c of state.customers) {
        insertCustomer.run(
          c.id,
          c.firstName || '',
          c.lastName || '',
          c.phone || '',
          c.phone2 || null,
          c.email || null,
          c.createdAt || new Date().toISOString(),
          c.updatedAt || new Date().toISOString(),
          JSON.stringify(c)
        );
      }

      const insertRepair = this.conn.prepare(
        `INSERT INTO repairs (
           id, ticket_number, customer_id, customer_first_name, customer_last_name,
           customer_phone, brand, model, imei_or_serial, status_id, urgent,
           entry_date, created_at, updated_at, sort_order, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      state.repairs.forEach((r, index) => {
        insertRepair.run(
          r.id,
          r.ticketNumber || '',
          r.customerId || null,
          r.customerFirstName || '',
          r.customerLastName || '',
          r.customerPhone || '',
          r.brand || '',
          r.model || '',
          r.imeiOrSerial || '',
          r.statusId || 'attesa',
          r.urgent ? 1 : 0,
          r.entryDate || null,
          r.createdAt || new Date().toISOString(),
          r.updatedAt || new Date().toISOString(),
          index,
          JSON.stringify(r)
        );
      });

      const insertSpare = this.conn.prepare(
        `INSERT INTO spares (id, item_type, status, brand, model, linked_ticket_number, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of state.spares) {
        insertSpare.run(
          s.id,
          s.itemType || 'ricambio',
          s.status || 'da_ordinare',
          s.brand || '',
          s.model || '',
          s.linkedTicketNumber || null,
          s.createdAt || new Date().toISOString(),
          s.updatedAt || new Date().toISOString(),
          JSON.stringify(s)
        );
      }

      const insertApt = this.conn.prepare(
        `INSERT INTO appointments (id, date, status, customer_name, phone, linked_repair_id, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const a of state.appointments) {
        insertApt.run(
          a.id,
          a.date || '',
          a.status || 'in_attesa',
          a.customerName || '',
          a.phone || '',
          a.linkedRepairId || null,
          a.createdAt || new Date().toISOString(),
          a.updatedAt || new Date().toISOString(),
          JSON.stringify(a)
        );
      }

      const insertRem = this.conn.prepare(
        `INSERT INTO reminders (id, date, status, customer_name, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of state.reminders) {
        insertRem.run(
          r.id,
          r.date || '',
          r.status || 'attivo',
          r.customerName || '',
          r.createdAt || new Date().toISOString(),
          r.updatedAt || new Date().toISOString(),
          JSON.stringify(r)
        );
      }

      const insertUsedPurchase = this.conn.prepare(
        `INSERT INTO used_purchases (
           id, purchase_date, seller_name, brand, model, imei_or_serial,
           payment_method, created_at, updated_at, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const u of state.usedPurchases || []) {
        insertUsedPurchase.run(
          u.id,
          u.purchaseDate || '',
          `${u.sellerLastName || ''} ${u.sellerFirstName || ''}`.trim(),
          u.brand || '',
          u.model || '',
          u.imeiOrSerial || '',
          u.paymentMethod || 'contanti',
          u.createdAt || new Date().toISOString(),
          u.updatedAt || new Date().toISOString(),
          JSON.stringify(u)
        );
      }

      this.setMeta('settings_json', JSON.stringify(state.settings));
      this.setMeta('ticket_counters_json', JSON.stringify(state.ticketCountersByYear || {}));
      this.setMeta('initialized', '1');
    });
  }

  public upsertOperator(op: SqliteStoredOperator): void {
    this.conn
      .prepare(
        `INSERT INTO operators (id, username, display_name, role, active, created_at, password_hash, signature_url, signature_signed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           username = excluded.username,
           display_name = excluded.display_name,
           role = excluded.role,
           active = excluded.active,
           password_hash = excluded.password_hash,
           signature_url = excluded.signature_url,
           signature_signed_at = excluded.signature_signed_at`
      )
      .run(
        op.id,
        op.username,
        op.displayName,
        op.role,
        op.active ? 1 : 0,
        op.createdAt,
        op.passwordHash,
        op.signatureDataUrl ?? null,
        op.signatureSignedAt ?? null
      );
  }

  public deleteOperator(id: string): void {
    this.conn.prepare('DELETE FROM operators WHERE id = ?').run(id);
  }

  public clearAllOperators(): number {
    const result = this.conn.prepare('DELETE FROM operators').run();
    return Number(result.changes || 0);
  }

  public upsertRepair(r: RepairTicket, prepend = false): void {
    let sortOrder = 0;
    if (prepend) {
      const minRow = this.conn
        .prepare('SELECT MIN(sort_order) AS min_order FROM repairs')
        .get() as { min_order?: number | null } | undefined;
      sortOrder = typeof minRow?.min_order === 'number' ? minRow.min_order - 1 : 0;
    } else {
      const existing = this.conn
        .prepare('SELECT sort_order FROM repairs WHERE id = ?')
        .get(r.id) as { sort_order?: number } | undefined;
      if (typeof existing?.sort_order === 'number') {
        sortOrder = existing.sort_order;
      } else {
        const minRow = this.conn
          .prepare('SELECT MIN(sort_order) AS min_order FROM repairs')
          .get() as { min_order?: number | null } | undefined;
        sortOrder = typeof minRow?.min_order === 'number' ? minRow.min_order - 1 : 0;
      }
    }

    this.conn
      .prepare(
        `INSERT INTO repairs (
           id, ticket_number, customer_id, customer_first_name, customer_last_name,
           customer_phone, brand, model, imei_or_serial, status_id, urgent,
           entry_date, created_at, updated_at, sort_order, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           ticket_number = excluded.ticket_number,
           customer_id = excluded.customer_id,
           customer_first_name = excluded.customer_first_name,
           customer_last_name = excluded.customer_last_name,
           customer_phone = excluded.customer_phone,
           brand = excluded.brand,
           model = excluded.model,
           imei_or_serial = excluded.imei_or_serial,
           status_id = excluded.status_id,
           urgent = excluded.urgent,
           entry_date = excluded.entry_date,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        r.id,
        r.ticketNumber || '',
        r.customerId || null,
        r.customerFirstName || '',
        r.customerLastName || '',
        r.customerPhone || '',
        r.brand || '',
        r.model || '',
        r.imeiOrSerial || '',
        r.statusId || 'attesa',
        r.urgent ? 1 : 0,
        r.entryDate || null,
        r.createdAt || new Date().toISOString(),
        r.updatedAt || new Date().toISOString(),
        sortOrder,
        JSON.stringify(r)
      );
  }

  public insertRepairsBulk(repairs: RepairTicket[], counters: Record<string, number>): void {
    this.runInTransaction(() => {
      const minRow = this.conn
        .prepare('SELECT MIN(sort_order) AS min_order FROM repairs')
        .get() as { min_order?: number | null } | undefined;
      let baseOrder = (typeof minRow?.min_order === 'number' ? minRow.min_order : 0) - repairs.length;

      const stmt = this.conn.prepare(
        `INSERT INTO repairs (
           id, ticket_number, customer_id, customer_first_name, customer_last_name,
           customer_phone, brand, model, imei_or_serial, status_id, urgent,
           entry_date, created_at, updated_at, sort_order, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of repairs) {
        stmt.run(
          r.id,
          r.ticketNumber || '',
          r.customerId || null,
          r.customerFirstName || '',
          r.customerLastName || '',
          r.customerPhone || '',
          r.brand || '',
          r.model || '',
          r.imeiOrSerial || '',
          r.statusId || 'attesa',
          r.urgent ? 1 : 0,
          r.entryDate || null,
          r.createdAt || new Date().toISOString(),
          r.updatedAt || new Date().toISOString(),
          baseOrder++,
          JSON.stringify(r)
        );
      }
      this.setMeta('ticket_counters_json', JSON.stringify(counters));
    });
  }

  public deleteRepair(id: string): void {
    this.conn.prepare('DELETE FROM repairs WHERE id = ?').run(id);
  }

  public deleteRepairsByIds(ids: string[], counters?: Record<string, number>): void {
    if (ids.length === 0) return;
    this.runInTransaction(() => {
      const stmt = this.conn.prepare('DELETE FROM repairs WHERE id = ?');
      for (const id of ids) {
        stmt.run(id);
      }
      if (counters) {
        this.setMeta('ticket_counters_json', JSON.stringify(counters));
      }
    });
  }

  public saveTicketCounters(counters: Record<string, number>): void {
    this.setMeta('ticket_counters_json', JSON.stringify(counters));
  }

  public upsertCustomer(c: Customer): void {
    this.conn
      .prepare(
        `INSERT INTO customers (id, first_name, last_name, phone, phone2, email, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           first_name = excluded.first_name,
           last_name = excluded.last_name,
           phone = excluded.phone,
           phone2 = excluded.phone2,
           email = excluded.email,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        c.id,
        c.firstName || '',
        c.lastName || '',
        c.phone || '',
        c.phone2 || null,
        c.email || null,
        c.createdAt || new Date().toISOString(),
        c.updatedAt || new Date().toISOString(),
        JSON.stringify(c)
      );
  }

  public deleteCustomer(id: string): void {
    this.conn.prepare('DELETE FROM customers WHERE id = ?').run(id);
  }

  public clearAllCustomers(): void {
    this.conn.exec('DELETE FROM customers;');
  }

  public upsertSpare(s: SparePart): void {
    this.conn
      .prepare(
        `INSERT INTO spares (id, item_type, status, brand, model, linked_ticket_number, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           item_type = excluded.item_type,
           status = excluded.status,
           brand = excluded.brand,
           model = excluded.model,
           linked_ticket_number = excluded.linked_ticket_number,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        s.id,
        s.itemType || 'ricambio',
        s.status || 'da_ordinare',
        s.brand || '',
        s.model || '',
        s.linkedTicketNumber || null,
        s.createdAt || new Date().toISOString(),
        s.updatedAt || new Date().toISOString(),
        JSON.stringify(s)
      );
  }

  public deleteSpare(id: string): void {
    this.conn.prepare('DELETE FROM spares WHERE id = ?').run(id);
  }

  public deleteSparesByIds(ids: string[]): void {
    if (ids.length === 0) return;
    this.runInTransaction(() => {
      const stmt = this.conn.prepare('DELETE FROM spares WHERE id = ?');
      for (const id of ids) stmt.run(id);
    });
  }

  public upsertAppointment(a: Appointment): void {
    this.conn
      .prepare(
        `INSERT INTO appointments (id, date, status, customer_name, phone, linked_repair_id, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           date = excluded.date,
           status = excluded.status,
           customer_name = excluded.customer_name,
           phone = excluded.phone,
           linked_repair_id = excluded.linked_repair_id,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        a.id,
        a.date || '',
        a.status || 'in_attesa',
        a.customerName || '',
        a.phone || '',
        a.linkedRepairId || null,
        a.createdAt || new Date().toISOString(),
        a.updatedAt || new Date().toISOString(),
        JSON.stringify(a)
      );
  }

  public deleteAppointment(id: string): void {
    this.conn.prepare('DELETE FROM appointments WHERE id = ?').run(id);
  }

  public deleteAppointmentsByIds(ids: string[]): void {
    if (ids.length === 0) return;
    this.runInTransaction(() => {
      const stmt = this.conn.prepare('DELETE FROM appointments WHERE id = ?');
      for (const id of ids) stmt.run(id);
    });
  }

  public upsertReminder(r: Reminder): void {
    this.conn
      .prepare(
        `INSERT INTO reminders (id, date, status, customer_name, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           date = excluded.date,
           status = excluded.status,
           customer_name = excluded.customer_name,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        r.id,
        r.date || '',
        r.status || 'attivo',
        r.customerName || '',
        r.createdAt || new Date().toISOString(),
        r.updatedAt || new Date().toISOString(),
        JSON.stringify(r)
      );
  }

  public deleteReminder(id: string): void {
    this.conn.prepare('DELETE FROM reminders WHERE id = ?').run(id);
  }

  public deleteRemindersByIds(ids: string[]): void {
    if (ids.length === 0) return;
    this.runInTransaction(() => {
      const stmt = this.conn.prepare('DELETE FROM reminders WHERE id = ?');
      for (const id of ids) stmt.run(id);
    });
  }

  public upsertUsedPurchase(u: UsedPurchase): void {
    this.conn
      .prepare(
        `INSERT INTO used_purchases (
           id, purchase_date, seller_name, brand, model, imei_or_serial,
           payment_method, created_at, updated_at, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           purchase_date = excluded.purchase_date,
           seller_name = excluded.seller_name,
           brand = excluded.brand,
           model = excluded.model,
           imei_or_serial = excluded.imei_or_serial,
           payment_method = excluded.payment_method,
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json`
      )
      .run(
        u.id,
        u.purchaseDate || '',
        `${u.sellerLastName || ''} ${u.sellerFirstName || ''}`.trim(),
        u.brand || '',
        u.model || '',
        u.imeiOrSerial || '',
        u.paymentMethod || 'contanti',
        u.createdAt || new Date().toISOString(),
        u.updatedAt || new Date().toISOString(),
        JSON.stringify(u)
      );
  }

  public deleteUsedPurchase(id: string): void {
    this.conn.prepare('DELETE FROM used_purchases WHERE id = ?').run(id);
  }

  public saveSettings(settings: ShopSettings): void {
    this.setMeta('settings_json', JSON.stringify(settings));
  }

  public getDatabaseSizeBytes(): number {
    let total = 0;
    for (const candidate of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) {
      try {
        if (fs.existsSync(candidate)) {
          total += fs.statSync(candidate).size;
        }
      } catch {
        // ignore stat errors
      }
    }
    return total;
  }

  public getStorageMetrics(): {
    dbFileBytes: number;
    walFileBytes: number;
    shmFileBytes: number;
    totalBytes: number;
    pageSize: number;
    pageCount: number;
    freelistCount: number;
    reclaimableBytes: number;
  } {
    const safeStatSize = (filePath: string): number => {
      try {
        return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
      } catch {
        return 0;
      }
    };
    const dbFileBytes = safeStatSize(this.dbPath);
    const walFileBytes = safeStatSize(`${this.dbPath}-wal`);
    const shmFileBytes = safeStatSize(`${this.dbPath}-shm`);
    const totalBytes = dbFileBytes + walFileBytes + shmFileBytes;

    let pageSize = 4096;
    let pageCount = 0;
    let freelistCount = 0;
    try {
      const psRow = this.conn.prepare('PRAGMA page_size;').get() as { page_size?: number } | undefined;
      const pcRow = this.conn.prepare('PRAGMA page_count;').get() as { page_count?: number } | undefined;
      const flRow = this.conn.prepare('PRAGMA freelist_count;').get() as
        | { freelist_count?: number }
        | undefined;
      if (typeof psRow?.page_size === 'number' && psRow.page_size > 0) pageSize = psRow.page_size;
      if (typeof pcRow?.page_count === 'number' && pcRow.page_count >= 0) pageCount = pcRow.page_count;
      if (typeof flRow?.freelist_count === 'number' && flRow.freelist_count >= 0) {
        freelistCount = flRow.freelist_count;
      }
    } catch {
      // ignore pragma read errors
    }

    return {
      dbFileBytes,
      walFileBytes,
      shmFileBytes,
      totalBytes,
      pageSize,
      pageCount,
      freelistCount,
      reclaimableBytes: freelistCount * pageSize + walFileBytes,
    };
  }

  public optimizeDatabase(): {
    bytesBefore: number;
    bytesAfter: number;
    bytesSaved: number;
  } {
    const bytesBefore = this.getDatabaseSizeBytes();
    this.conn.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    this.conn.exec('VACUUM;');
    this.conn.exec('PRAGMA optimize;');
    this.conn.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const bytesAfter = this.getDatabaseSizeBytes();
    return {
      bytesBefore,
      bytesAfter,
      bytesSaved: Math.max(0, bytesBefore - bytesAfter),
    };
  }

  public runIntegrityCheck(): { ok: boolean; messages: string[] } {
    const rows = this.conn.prepare('PRAGMA integrity_check;').all() as Array<{
      integrity_check?: string;
    }>;
    const messages = rows
      .map((r) => (typeof r.integrity_check === 'string' ? r.integrity_check.trim() : ''))
      .filter(Boolean);
    const ok = messages.length === 1 && messages[0].toLowerCase() === 'ok';
    return {
      ok,
      messages: messages.length > 0 ? messages : ['ok'],
    };
  }

  private mapLicenseRow(row: Record<string, unknown>): LicenseRecord {
    let boundInstallations: LicenseInstallationBinding[] = [];
    if (typeof row.bound_installations_json === 'string') {
      try {
        const parsed = JSON.parse(row.bound_installations_json);
        if (Array.isArray(parsed)) {
          boundInstallations = parsed
            .filter(
              (item): item is LicenseInstallationBinding =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as { installationId?: unknown }).installationId === 'string'
            )
            .map((item) => ({
              installationId: String(item.installationId),
              label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined,
              activatedAt:
                typeof item.activatedAt === 'string' ? item.activatedAt : new Date().toISOString(),
              lastSeenAt:
                typeof item.lastSeenAt === 'string' ? item.lastSeenAt : new Date().toISOString(),
            }));
        }
      } catch {
        boundInstallations = [];
      }
    }

    return {
      id: String(row.id || ''),
      serialKey: String(row.serial_key || ''),
      customerName: String(row.customer_name || ''),
      customerCompany:
        typeof row.customer_company === 'string' && row.customer_company.trim()
          ? row.customer_company
          : undefined,
      customerEmail:
        typeof row.customer_email === 'string' && row.customer_email.trim()
          ? row.customer_email
          : undefined,
      customerPhone:
        typeof row.customer_phone === 'string' && row.customer_phone.trim()
          ? row.customer_phone
          : undefined,
      customerVat:
        typeof row.customer_vat === 'string' && row.customer_vat.trim()
          ? row.customer_vat
          : undefined,
      plan: normalizeLicensePlan(row.plan),
      status: normalizeLicenseStatus(row.status),
      maxActivations: Math.max(1, Math.min(1000, Number(row.max_activations) || 1)),
      boundInstallations,
      issuedAt: String(row.issued_at || row.created_at || new Date().toISOString()),
      activatedAt:
        typeof row.activated_at === 'string' && row.activated_at.trim()
          ? row.activated_at
          : undefined,
      expiresAt:
        typeof row.expires_at === 'string' && row.expires_at.trim() ? row.expires_at : undefined,
      notes: typeof row.notes === 'string' && row.notes.trim() ? row.notes : undefined,
      createdBy:
        typeof row.created_by === 'string' && row.created_by.trim() ? row.created_by : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
      updatedAt: String(row.updated_at || new Date().toISOString()),
    };
  }

  public listLicenses(): LicenseRecord[] {
    const rows = this.conn
      .prepare('SELECT * FROM licenses ORDER BY created_at DESC')
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => this.mapLicenseRow(row));
  }

  public findLicenseById(id: string): LicenseRecord | null {
    const row = this.conn
      .prepare('SELECT * FROM licenses WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapLicenseRow(row) : null;
  }

  public findLicenseBySerial(serialKey: string): LicenseRecord | null {
    const row = this.conn
      .prepare('SELECT * FROM licenses WHERE serial_key = ?')
      .get(serialKey) as Record<string, unknown> | undefined;
    return row ? this.mapLicenseRow(row) : null;
  }

  public upsertLicense(record: LicenseRecord): LicenseRecord {
    this.conn
      .prepare(
        `INSERT INTO licenses (
           id, serial_key, customer_name, customer_company, customer_email,
           customer_phone, customer_vat, plan, status, max_activations,
           bound_installations_json, issued_at, activated_at, expires_at,
           notes, created_by, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           serial_key = excluded.serial_key,
           customer_name = excluded.customer_name,
           customer_company = excluded.customer_company,
           customer_email = excluded.customer_email,
           customer_phone = excluded.customer_phone,
           customer_vat = excluded.customer_vat,
           plan = excluded.plan,
           status = excluded.status,
           max_activations = excluded.max_activations,
           bound_installations_json = excluded.bound_installations_json,
           issued_at = excluded.issued_at,
           activated_at = excluded.activated_at,
           expires_at = excluded.expires_at,
           notes = excluded.notes,
           created_by = excluded.created_by,
           updated_at = excluded.updated_at`
      )
      .run(
        record.id,
        record.serialKey,
        record.customerName,
        record.customerCompany ?? null,
        record.customerEmail ?? null,
        record.customerPhone ?? null,
        record.customerVat ?? null,
        record.plan,
        record.status,
        record.maxActivations,
        JSON.stringify(record.boundInstallations ?? []),
        record.issuedAt,
        record.activatedAt ?? null,
        record.expiresAt ?? null,
        record.notes ?? null,
        record.createdBy ?? null,
        record.createdAt,
        record.updatedAt
      );
    return record;
  }

  public deleteLicense(id: string): boolean {
    const info = this.conn.prepare('DELETE FROM licenses WHERE id = ?').run(id) as {
      changes?: number;
    };
    return Number(info?.changes || 0) > 0;
  }

  public getLicenseSuperuserHash(): string {
    return (this.getMeta('license_superuser_password_hash') || '').trim();
  }

  public setLicenseSuperuserHash(hash: string): void {
    this.setMeta('license_superuser_password_hash', hash.trim());
  }

  public getLicenseGateSuspended(): boolean | null {
    const raw = (this.getMeta('license_gate_suspended') || '').trim();
    if (raw === '1') return true;
    if (raw === '0') return false;
    return null;
  }

  public setLicenseGateSuspended(suspended: boolean): void {
    this.setMeta('license_gate_suspended', suspended ? '1' : '0');
  }

  public close(): void {
    try {
      this.conn.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // ignore checkpoint failure during shutdown
    }
    try {
      this.conn.close();
    } catch {
      // ignore close failure
    }
  }
}

export interface ParsedSqliteBackup {
  format: string;
  createdAt?: string;
  database: {
    repairs: RepairTicket[];
    customers: Customer[];
    spares: SparePart[];
    appointments: Appointment[];
    reminders: Reminder[];
    usedPurchases: UsedPurchase[];
    settings: Partial<ShopSettings>;
    ticketCountersByYear: Record<string, number>;
  };
  mediaBlobs: Array<{ filename: string; mimeType: string; content: Buffer }>;
  counts: {
    repairs: number;
    customers: number;
    spares: number;
    appointments: number;
    reminders: number;
    usedPurchases: number;
    mediaFiles: number;
  };
}

const BACKUP_SQLITE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS operators (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    signature_url TEXT,
    signature_signed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    phone2 TEXT,
    email TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS repairs (
    id TEXT PRIMARY KEY,
    ticket_number TEXT NOT NULL,
    customer_id TEXT,
    customer_first_name TEXT,
    customer_last_name TEXT,
    customer_phone TEXT,
    brand TEXT,
    model TEXT,
    imei_or_serial TEXT,
    status_id TEXT NOT NULL,
    urgent INTEGER NOT NULL DEFAULT 0,
    entry_date TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS spares (
    id TEXT PRIMARY KEY,
    item_type TEXT NOT NULL,
    status TEXT NOT NULL,
    brand TEXT,
    model TEXT,
    linked_ticket_number TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    status TEXT NOT NULL,
    customer_name TEXT,
    phone TEXT,
    linked_repair_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    status TEXT NOT NULL,
    customer_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS used_purchases (
    id TEXT PRIMARY KEY,
    purchase_date TEXT NOT NULL,
    seller_name TEXT,
    brand TEXT,
    model TEXT,
    imei_or_serial TEXT,
    payment_method TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_blobs (
    filename TEXT PRIMARY KEY,
    mime_type TEXT NOT NULL,
    content BLOB NOT NULL
  );
`;

const SAFE_BLOB_FILENAME_REGEX = /^[a-f0-9]{32}\.(?:png|jpg|jpeg|webp|gif|pdf)$/;
const SQLITE_MAGIC_BYTES = Buffer.from('SQLite format 3\0', 'ascii');
const MAX_RESTORE_SINGLE_BLOB_BYTES = 25 * 1024 * 1024; // 25 MB per file
const MAX_RESTORE_TOTAL_BLOB_BYTES = 120 * 1024 * 1024; // 120 MB cumulative
const MAX_RESTORE_BLOB_COUNT = 2_000;

export function matchesMediaMagicBytes(filename: string, content: Uint8Array | Buffer): boolean {
  if (!SAFE_BLOB_FILENAME_REGEX.test(filename) || !content || content.length < 4) {
    return false;
  }
  const ext = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'png') {
    return (
      content.length >= 8 &&
      content[0] === 0x89 &&
      content[1] === 0x50 &&
      content[2] === 0x4e &&
      content[3] === 0x47 &&
      content[4] === 0x0d &&
      content[5] === 0x0a &&
      content[6] === 0x1a &&
      content[7] === 0x0a
    );
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff;
  }
  if (ext === 'gif') {
    return (
      content.length >= 6 &&
      content[0] === 0x47 &&
      content[1] === 0x49 &&
      content[2] === 0x46 &&
      content[3] === 0x38 &&
      (content[4] === 0x37 || content[4] === 0x39) &&
      content[5] === 0x61
    );
  }
  if (ext === 'webp') {
    return (
      content.length >= 12 &&
      content[0] === 0x52 &&
      content[1] === 0x49 &&
      content[2] === 0x46 &&
      content[3] === 0x46 &&
      content[8] === 0x57 &&
      content[9] === 0x45 &&
      content[10] === 0x42 &&
      content[11] === 0x50
    );
  }
  if (ext === 'pdf') {
    return (
      content.length >= 5 &&
      content[0] === 0x25 &&
      content[1] === 0x50 &&
      content[2] === 0x44 &&
      content[3] === 0x46 &&
      content[4] === 0x2d
    );
  }
  return false;
}

export function hasSqliteMagicHeader(buf: Buffer | Uint8Array): boolean {
  if (!buf || buf.length < 16) return false;
  for (let i = 0; i < 16; i++) {
    if (buf[i] !== SQLITE_MAGIC_BYTES[i]) return false;
  }
  return true;
}

/**
 * Exports a complete, standalone SQLite .db backup file containing all tables
 * and binary media blobs (without operator password hashes).
 */
export function exportSqliteBackupFile(
  backupFilePath: string,
  state: SqliteDatabaseState,
  mediaBlobs: ReadonlyArray<{ filename: string; mimeType: string; content: Buffer }>,
  meta: { createdAt: string; trigger: string; attachmentsCount: number }
): number {
  fs.mkdirSync(path.dirname(backupFilePath), { recursive: true });
  const tmpPath = `${backupFilePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  let conn: DatabaseSync | null = null;
  try {
    conn = new DatabaseSync(tmpPath);
    conn.exec('PRAGMA journal_mode = DELETE;');
    conn.exec('PRAGMA synchronous = NORMAL;');
    conn.exec(BACKUP_SQLITE_SCHEMA_SQL);

    conn.exec('BEGIN IMMEDIATE');
    try {
      const insertOp = conn.prepare(
        `INSERT INTO operators (id, username, display_name, role, active, created_at, password_hash, signature_url, signature_signed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const op of state.operators) {
        insertOp.run(
          op.id,
          op.username,
          op.displayName,
          op.role,
          op.active ? 1 : 0,
          op.createdAt,
          '',
          op.signatureDataUrl ?? null,
          op.signatureSignedAt ?? null
        );
      }

      const insertCustomer = conn.prepare(
        `INSERT INTO customers (id, first_name, last_name, phone, phone2, email, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const c of state.customers) {
        insertCustomer.run(
          c.id,
          c.firstName || '',
          c.lastName || '',
          c.phone || '',
          c.phone2 || null,
          c.email || null,
          c.createdAt || meta.createdAt,
          c.updatedAt || meta.createdAt,
          JSON.stringify(c)
        );
      }

      const insertRepair = conn.prepare(
        `INSERT INTO repairs (
           id, ticket_number, customer_id, customer_first_name, customer_last_name,
           customer_phone, brand, model, imei_or_serial, status_id, urgent,
           entry_date, created_at, updated_at, sort_order, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      state.repairs.forEach((r, index) => {
        insertRepair.run(
          r.id,
          r.ticketNumber || '',
          r.customerId || null,
          r.customerFirstName || '',
          r.customerLastName || '',
          r.customerPhone || '',
          r.brand || '',
          r.model || '',
          r.imeiOrSerial || '',
          r.statusId || 'attesa',
          r.urgent ? 1 : 0,
          r.entryDate || null,
          r.createdAt || meta.createdAt,
          r.updatedAt || meta.createdAt,
          index,
          JSON.stringify(r)
        );
      });

      const insertSpare = conn.prepare(
        `INSERT INTO spares (id, item_type, status, brand, model, linked_ticket_number, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const s of state.spares) {
        insertSpare.run(
          s.id,
          s.itemType || 'ricambio',
          s.status || 'da_ordinare',
          s.brand || '',
          s.model || '',
          s.linkedTicketNumber || null,
          s.createdAt || meta.createdAt,
          s.updatedAt || meta.createdAt,
          JSON.stringify(s)
        );
      }

      const insertApt = conn.prepare(
        `INSERT INTO appointments (id, date, status, customer_name, phone, linked_repair_id, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const a of state.appointments) {
        insertApt.run(
          a.id,
          a.date || '',
          a.status || 'in_attesa',
          a.customerName || '',
          a.phone || '',
          a.linkedRepairId || null,
          a.createdAt || meta.createdAt,
          a.updatedAt || meta.createdAt,
          JSON.stringify(a)
        );
      }

      const insertRem = conn.prepare(
        `INSERT INTO reminders (id, date, status, customer_name, created_at, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const r of state.reminders) {
        insertRem.run(
          r.id,
          r.date || '',
          r.status || 'attivo',
          r.customerName || '',
          r.createdAt || meta.createdAt,
          r.updatedAt || meta.createdAt,
          JSON.stringify(r)
        );
      }

      const insertUsedPurchase = conn.prepare(
        `INSERT INTO used_purchases (
           id, purchase_date, seller_name, brand, model, imei_or_serial,
           payment_method, created_at, updated_at, payload_json
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const u of state.usedPurchases || []) {
        insertUsedPurchase.run(
          u.id,
          u.purchaseDate || '',
          `${u.sellerLastName || ''} ${u.sellerFirstName || ''}`.trim(),
          u.brand || '',
          u.model || '',
          u.imeiOrSerial || '',
          u.paymentMethod || 'contanti',
          u.createdAt || meta.createdAt,
          u.updatedAt || meta.createdAt,
          JSON.stringify(u)
        );
      }

      const insertBlob = conn.prepare(
        `INSERT INTO media_blobs (filename, mime_type, content) VALUES (?, ?, ?)`
      );
      for (const blob of mediaBlobs) {
        if (!SAFE_BLOB_FILENAME_REGEX.test(blob.filename)) continue;
        insertBlob.run(blob.filename, blob.mimeType, blob.content);
      }

      const setMetaStmt = conn.prepare(
        `INSERT INTO meta (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`
      );
      setMetaStmt.run('schema_version', SCHEMA_VERSION);
      setMetaStmt.run('backup_format', 'riparadesk-sqlite-backup');
      setMetaStmt.run('backup_version', '3');
      setMetaStmt.run('backup_created_at', meta.createdAt);
      setMetaStmt.run('backup_trigger', meta.trigger);
      setMetaStmt.run('attachments_count', String(meta.attachmentsCount));
      setMetaStmt.run('settings_json', JSON.stringify(state.settings));
      setMetaStmt.run('ticket_counters_json', JSON.stringify(state.ticketCountersByYear || {}));
      setMetaStmt.run('initialized', '1');

      conn.exec('COMMIT');
    } catch (err) {
      try {
        conn.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }

    conn.close();
    conn = null;
    fs.renameSync(tmpPath, backupFilePath);
    return fs.statSync(backupFilePath).size;
  } catch (err) {
    if (conn) {
      try {
        conn.close();
      } catch {
        // ignore close failure
      }
    }
    for (const leftover of [tmpPath, `${tmpPath}-journal`, `${tmpPath}-wal`, `${tmpPath}-shm`]) {
      try {
        if (fs.existsSync(leftover)) fs.unlinkSync(leftover);
      } catch {
        // ignore cleanup failure
      }
    }
    throw err;
  }
}

/**
 * Safely validates and reads a RiparaDesk SQLite backup file (.db / .sqlite).
 * Supports both native RiparaDesk .db backups (with media_blobs) and direct gestionale.db files.
 */
export function readSqliteBackupFile(
  sqliteFilePath: string,
  options?: { includeMediaBlobs?: boolean }
): ParsedSqliteBackup {
  if (!fs.existsSync(sqliteFilePath)) {
    throw new Error('File database SQLite non trovato.');
  }

  const fd = fs.openSync(sqliteFilePath, 'r');
  try {
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    if (bytesRead < 16 || !hasSqliteMagicHeader(header)) {
      throw new Error(
        'Il file selezionato non è un database SQLite valido (.db / .sqlite).'
      );
    }
  } finally {
    fs.closeSync(fd);
  }

  let conn: DatabaseSync | null = null;
  try {
    conn = new DatabaseSync(sqliteFilePath, { readOnly: true });

    const tableRows = conn
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
      .all() as Array<{ name?: string }>;
    const tables = new Set(tableRows.map((r) => String(r.name || '')));

    const requiredTables = ['meta', 'repairs', 'customers', 'spares', 'appointments'];
    for (const tbl of requiredTables) {
      if (!tables.has(tbl)) {
        throw new Error(
          'Database SQLite non riconosciuto: mancano le tabelle principali di RiparaSoft.'
        );
      }
    }

    const getMeta = (key: string): string | null => {
      const row = conn!
        .prepare('SELECT value FROM meta WHERE key = ?')
        .get(key) as { value?: string } | undefined;
      return typeof row?.value === 'string' ? row.value : null;
    };

    const settingsRaw = getMeta('settings_json');
    if (!settingsRaw) {
      throw new Error(
        'Database SQLite incompleto: impostazioni del centro assistenza non trovate.'
      );
    }

    let settings: Partial<ShopSettings>;
    try {
      const parsed = JSON.parse(settingsRaw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Impostazioni non valide');
      }
      settings = parsed as Partial<ShopSettings>;
    } catch {
      throw new Error('Database SQLite danneggiato: impostazioni non leggibili.');
    }

    const parseJsonRows = <T>(sql: string): T[] => {
      const rows = conn!.prepare(sql).all() as Array<{ payload_json?: string }>;
      const out: T[] = [];
      for (const row of rows) {
        if (typeof row.payload_json !== 'string') continue;
        try {
          out.push(JSON.parse(row.payload_json) as T);
        } catch {
          // skip malformed row
        }
      }
      return out;
    };

    const repairs = parseJsonRows<RepairTicket>(
      'SELECT payload_json FROM repairs ORDER BY sort_order ASC, created_at DESC'
    );
    const customers = parseJsonRows<Customer>(
      'SELECT payload_json FROM customers ORDER BY created_at DESC'
    );
    const spares = parseJsonRows<SparePart>(
      'SELECT payload_json FROM spares ORDER BY created_at DESC'
    );
    const appointments = parseJsonRows<Appointment>(
      'SELECT payload_json FROM appointments ORDER BY created_at DESC'
    );
    const reminders = tables.has('reminders')
      ? parseJsonRows<Reminder>('SELECT payload_json FROM reminders ORDER BY created_at DESC')
      : [];
    const usedPurchases = tables.has('used_purchases')
      ? parseJsonRows<UsedPurchase>(
          'SELECT payload_json FROM used_purchases ORDER BY purchase_date DESC, created_at DESC'
        )
      : [];

    let ticketCountersByYear: Record<string, number> = {};
    const countersRaw = getMeta('ticket_counters_json');
    if (countersRaw) {
      try {
        const parsedCounters = JSON.parse(countersRaw);
        if (parsedCounters && typeof parsedCounters === 'object' && !Array.isArray(parsedCounters)) {
          ticketCountersByYear = parsedCounters as Record<string, number>;
        }
      } catch {
        ticketCountersByYear = {};
      }
    }

    let mediaFilesCount = 0;
    const mediaBlobs: Array<{ filename: string; mimeType: string; content: Buffer }> = [];
    if (tables.has('media_blobs')) {
      if (options?.includeMediaBlobs === false) {
        const countRow = conn
          .prepare('SELECT COUNT(*) AS c FROM media_blobs')
          .get() as { c?: number } | undefined;
        mediaFilesCount = Number(countRow?.c || 0);
      } else {
        const blobRows = conn
          .prepare('SELECT filename, mime_type, content FROM media_blobs LIMIT ?')
          .all(MAX_RESTORE_BLOB_COUNT) as Array<{
          filename?: string;
          mime_type?: string;
          content?: Uint8Array | Buffer;
        }>;
        let totalBlobBytes = 0;
        for (const row of blobRows) {
          if (typeof row.filename !== 'string' || !SAFE_BLOB_FILENAME_REGEX.test(row.filename)) {
            continue;
          }
          if (!row.content || !(row.content instanceof Uint8Array)) continue;
          const contentBuf = Buffer.isBuffer(row.content)
            ? row.content
            : Buffer.from(row.content);
          if (
            contentBuf.length === 0 ||
            contentBuf.length > MAX_RESTORE_SINGLE_BLOB_BYTES ||
            totalBlobBytes + contentBuf.length > MAX_RESTORE_TOTAL_BLOB_BYTES
          ) {
            continue;
          }
          if (!matchesMediaMagicBytes(row.filename, contentBuf)) {
            continue;
          }
          totalBlobBytes += contentBuf.length;
          mediaBlobs.push({
            filename: row.filename,
            mimeType: typeof row.mime_type === 'string' ? row.mime_type : '',
            content: contentBuf,
          });
        }
        mediaFilesCount = mediaBlobs.length;
      }
    }

    const format = getMeta('backup_format') || 'riparadesk-sqlite-database';
    const createdAt = getMeta('backup_created_at') || undefined;

    return {
      format,
      createdAt,
      database: {
        repairs,
        customers,
        spares,
        appointments,
        reminders,
        usedPurchases,
        settings,
        ticketCountersByYear,
      },
      mediaBlobs,
      counts: {
        repairs: repairs.length,
        customers: customers.length,
        spares: spares.length,
        appointments: appointments.length,
        reminders: reminders.length,
        usedPurchases: usedPurchases.length,
        mediaFiles: mediaFilesCount,
      },
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Database SQLite')) {
      throw err;
    }
    if (err instanceof Error && err.message.startsWith('Il file selezionato')) {
      throw err;
    }
    throw new Error(
      'Impossibile leggere il file SQLite selezionato: verifica che sia un backup RiparaSoft (.db) integro.'
    );
  } finally {
    if (conn) {
      try {
        conn.close();
      } catch {
        // ignore close failure
      }
    }
  }
}
