import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Operator } from '../shared/types';
import { db, verifyPassword } from './db';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface SessionPayload {
  operatorId: string;
  username: string;
  displayName: string;
  role: Operator['role'];
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  operator?: SessionPayload;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getEnvAdminPasscode(): string {
  return (process.env.SHOP_ADMIN_PASSCODE || '').trim();
}

export function needsInitialSetup(): boolean {
  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0) return false;
  return db.getData().operators.length === 0;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticazione richiesta' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Sessione scaduta o non valida' });
    return;
  }
  if (session.operatorId !== 'op_env_admin' && !db.findOperatorById(session.operatorId)) {
    res.status(401).json({ error: 'Account operatore disattivato o rimosso' });
    return;
  }
  req.operator = session;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.operator || req.operator.role !== 'admin') {
    res.status(403).json({ error: 'Privilegi amministratore richiesti' });
    return;
  }
  next();
}

export function authenticateCredentials(
  username: string,
  password: string
): { operator: Operator; token: string } | null {
  const normUser = username.trim().toLowerCase();
  const envPass = getEnvAdminPasscode();

  // Configured env passcode always overrides for admin login
  if (envPass.length > 0 && (normUser === 'admin' || normUser === 'amministratore')) {
    const passBuf = Buffer.from(password);
    const envBuf = Buffer.from(envPass);
    if (passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
      const operator: Operator = {
        id: 'op_env_admin',
        username: 'admin',
        displayName: 'Amministratore',
        role: 'admin',
        active: true,
        createdAt: new Date().toISOString(),
      };
      const token = signSessionToken({
        operatorId: operator.id,
        username: operator.username,
        displayName: operator.displayName,
        role: operator.role,
      });
      return { operator, token };
    }
  }

  const found = db.findOperatorByUsername(normUser);
  if (!found) return null;
  if (!verifyPassword(password, found.passwordHash)) return null;

  const { passwordHash: _ph, ...safeOperator } = found;
  const token = signSessionToken({
    operatorId: safeOperator.id,
    username: safeOperator.username,
    displayName: safeOperator.displayName,
    role: safeOperator.role,
  });
  return { operator: safeOperator, token };
}

const ADMIN_VERIFY_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const ADMIN_VERIFY_MAX_FAILURES = 5;
const adminVerifyFailures = new Map<string, { count: number; firstFailedAt: number }>();

const LOGIN_RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LOGIN_MAX_FAILURES = 10;
const loginFailures = new Map<string, { count: number; firstFailedAt: number }>();

export function isLoginRateLimited(rateKey: string): boolean {
  const entry = loginFailures.get(rateKey);
  if (!entry) return false;
  if (Date.now() - entry.firstFailedAt > LOGIN_RATE_WINDOW_MS) {
    loginFailures.delete(rateKey);
    return false;
  }
  return entry.count >= LOGIN_MAX_FAILURES;
}

export function recordLoginFailure(rateKey: string): void {
  const now = Date.now();
  const entry = loginFailures.get(rateKey);
  if (!entry || now - entry.firstFailedAt > LOGIN_RATE_WINDOW_MS) {
    loginFailures.set(rateKey, { count: 1, firstFailedAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(rateKey: string): void {
  loginFailures.delete(rateKey);
}

export function isAdminPasswordRateLimited(rateKey: string): boolean {
  const entry = adminVerifyFailures.get(rateKey);
  if (!entry) return false;
  if (Date.now() - entry.firstFailedAt > ADMIN_VERIFY_WINDOW_MS) {
    adminVerifyFailures.delete(rateKey);
    return false;
  }
  return entry.count >= ADMIN_VERIFY_MAX_FAILURES;
}

export function recordAdminPasswordFailure(rateKey: string): void {
  const now = Date.now();
  const entry = adminVerifyFailures.get(rateKey);
  if (!entry || now - entry.firstFailedAt > ADMIN_VERIFY_WINDOW_MS) {
    adminVerifyFailures.set(rateKey, { count: 1, firstFailedAt: now });
  } else {
    entry.count += 1;
  }
}

export function clearAdminPasswordFailures(rateKey: string): void {
  adminVerifyFailures.delete(rateKey);
}

/**
 * Verifies that the supplied password matches either the configured SHOP_ADMIN_PASSCODE
 * environment secret or any active administrator operator account stored in the server database.
 */
export function verifyAdminPassword(password: string): boolean {
  if (typeof password !== 'string' || password.length === 0) return false;

  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0) {
    const passBuf = Buffer.from(password);
    const envBuf = Buffer.from(envPass);
    if (passBuf.length === envBuf.length && crypto.timingSafeEqual(passBuf, envBuf)) {
      return true;
    }
  }

  const activeAdmins = db
    .getData()
    .operators.filter((op) => op.active && op.role === 'admin' && typeof op.passwordHash === 'string');

  for (const adminOp of activeAdmins) {
    if (verifyPassword(password, adminOp.passwordHash)) {
      return true;
    }
  }

  return false;
}

