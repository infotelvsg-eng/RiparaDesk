import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeEffectiveLicenseStatus,
  exportLicensesToCsv,
  formatLicenseDeliveryMessage,
  formatSerialKeyInput,
  isValidSerialFormat,
  maskSerialKey,
  normalizeSerialKey,
} from './license';
import type { LicenseRecord } from './types';
import {
  evaluateLicenseRecordForInstallation,
  generateSignedSerialKey,
  verifySerialSignature,
} from '../server/licenseService';

function makeLicense(overrides: Partial<LicenseRecord> = {}): LicenseRecord {
  return {
    id: 'lic_test_1',
    serialKey: 'RSFT-ABCD-EFGH-JKLM-NPQR',
    customerName: 'Mario Rossi',
    customerCompany: 'Rossi Repair Srl',
    customerEmail: 'mario@rossirepair.it',
    customerPhone: '+39 333 0000000',
    customerVat: 'IT01234567890',
    plan: 'pro',
    status: 'attivo',
    maxActivations: 2,
    boundInstallations: [],
    issuedAt: '2026-01-01T10:00:00.000Z',
    expiresAt: '2026-12-31',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

test('generateSignedSerialKey produces valid format and verifies with matching HMAC secret only', () => {
  const secret = 'test-signing-secret-at-least-32-chars-long';
  const serial = generateSignedSerialKey(secret);
  assert.equal(isValidSerialFormat(serial), true);
  assert.equal(verifySerialSignature(serial, secret), true);
  assert.equal(verifySerialSignature(serial, 'wrong-secret-value-1234567890123456'), false);

  // Tampering a single character in the body invalidates the HMAC verification tag
  const tampered = serial.slice(0, 6) + (serial[6] === 'A' ? 'B' : 'A') + serial.slice(7);
  assert.equal(verifySerialSignature(tampered, secret), false);
});

test('normalizeSerialKey, formatSerialKeyInput, and maskSerialKey work consistently', () => {
  assert.equal(normalizeSerialKey('rsft abcdefghjklmnpqr'), 'RSFT-ABCD-EFGH-JKLM-NPQR');
  assert.equal(formatSerialKeyInput('rsftabcd1234'), 'RSFT-ABCD-1234');
  assert.equal(maskSerialKey('RSFT-ABCD-EFGH-JKLM-NPQR'), 'RSFT-ABCD-****-****-NPQR');
});

test('computeEffectiveLicenseStatus handles active, expired, suspended, and revoked states', () => {
  assert.equal(computeEffectiveLicenseStatus(makeLicense({ expiresAt: '2026-12-31' }), '2026-06-01'), 'attivo');
  assert.equal(computeEffectiveLicenseStatus(makeLicense({ expiresAt: '2026-05-01' }), '2026-06-01'), 'scaduto');
  assert.equal(computeEffectiveLicenseStatus(makeLicense({ status: 'sospeso' }), '2026-06-01'), 'sospeso');
  assert.equal(computeEffectiveLicenseStatus(makeLicense({ status: 'revocato' }), '2026-06-01'), 'revocato');
  assert.equal(computeEffectiveLicenseStatus(makeLicense({ expiresAt: undefined }), '2099-01-01'), 'attivo');
});

test('evaluateLicenseRecordForInstallation enforces status, expiry, and maxActivations binding', () => {
  const base = makeLicense({ maxActivations: 1 });

  // First installation binds cleanly
  const first = evaluateLicenseRecordForInstallation(base, 'inst-machine-0001', {
    bindIfAllowed: true,
    label: 'Banco 1',
    todayIso: '2026-06-01',
    nowIso: '2026-06-01T10:00:00.000Z',
  });
  assert.equal(first.valid, true);
  assert.equal(first.updatedRecord?.boundInstallations.length, 1);
  assert.equal(first.updatedRecord?.activatedAt, '2026-06-01T10:00:00.000Z');

  // Same installation re-activating succeeds without consuming another slot
  const sameMachine = evaluateLicenseRecordForInstallation(first.updatedRecord!, 'inst-machine-0001', {
    bindIfAllowed: true,
    todayIso: '2026-06-02',
  });
  assert.equal(sameMachine.valid, true);
  assert.equal(sameMachine.updatedRecord?.boundInstallations.length, 1);

  // Second distinct installation is blocked by maxActivations=1
  const secondMachine = evaluateLicenseRecordForInstallation(first.updatedRecord!, 'inst-machine-0002', {
    bindIfAllowed: true,
    todayIso: '2026-06-02',
  });
  assert.equal(secondMachine.valid, false);
  assert.equal(secondMachine.reason, 'limit_reached');

  // Revoked or expired license is blocked even for an already bound installation
  const revoked = evaluateLicenseRecordForInstallation(
    { ...first.updatedRecord!, status: 'revocato' },
    'inst-machine-0001',
    { todayIso: '2026-06-02' }
  );
  assert.equal(revoked.valid, false);
  assert.equal(revoked.reason, 'revoked');

  const expired = evaluateLicenseRecordForInstallation(
    { ...first.updatedRecord!, expiresAt: '2026-05-01' },
    'inst-machine-0001',
    { todayIso: '2026-06-02' }
  );
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, 'expired');
});

test('exportLicensesToCsv escapes spreadsheet formula injection and formats delivery message', () => {
  const lic = makeLicense({
    customerName: '=CMD|calc',
    customerCompany: '+EvilCorp',
    notes: 'Nota; con punto e virgola',
  });
  const csv = exportLicensesToCsv([lic], '2026-06-01');
  assert.ok(csv.includes("'=CMD|calc"));
  assert.ok(csv.includes("'+EvilCorp"));
  assert.ok(csv.includes('"Nota; con punto e virgola"'));

  const msg = formatLicenseDeliveryMessage(lic, 'RiparaSoft');
  assert.ok(msg.includes(lic.serialKey));
  assert.ok(msg.includes('31/12/2026'));
});

test('authenticateLicenseSuperuser and requireLicenseManager strictly allow only programmer superuser tokens', async () => {
  const {
    LICENSE_SUPERUSER_OPERATOR_ID,
    authenticateLicenseSuperuser,
    requireLicenseManager,
  } = await import('../server/licenseService');
  const { signSessionToken } = await import('../server/auth');

  const prevUser = process.env.LICENSE_SUPERUSER_USERNAME;
  const prevPass = process.env.LICENSE_SUPERUSER_PASSWORD;
  process.env.LICENSE_SUPERUSER_USERNAME = 'superuser';
  process.env.LICENSE_SUPERUSER_PASSWORD = 'test-programmer-secret-99';

  try {
    // Valid superuser credentials succeed
    const okAuth = authenticateLicenseSuperuser('superuser', 'test-programmer-secret-99');
    assert.ok(okAuth);
    assert.equal(okAuth?.username, 'superuser');

    // Wrong username or wrong password fail
    assert.equal(authenticateLicenseSuperuser('admin', 'test-programmer-secret-99'), null);
    assert.equal(authenticateLicenseSuperuser('superuser', 'wrong-password'), null);

    // Middleware permits superuser token
    let nextCalled = false;
    let statusCode = 200;
    const mockRes = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };
    requireLicenseManager(
      { headers: { authorization: `Bearer ${okAuth!.token}` } } as never,
      mockRes as never,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, true);
    assert.equal(statusCode, 200);

    // Middleware blocks regular shop admin operator tokens (even with role='admin')
    const shopAdminToken = signSessionToken({
      operatorId: 'op_shop_admin_1',
      username: 'admin',
      displayName: 'Titolare Negozio',
      role: 'admin',
    });
    nextCalled = false;
    statusCode = 200;
    requireLicenseManager(
      { headers: { authorization: `Bearer ${shopAdminToken}` } } as never,
      mockRes as never,
      () => {
        nextCalled = true;
      }
    );
    assert.equal(nextCalled, false);
    assert.equal(statusCode, 403);
    assert.notEqual('op_shop_admin_1', LICENSE_SUPERUSER_OPERATOR_ID);
  } finally {
    if (prevUser === undefined) delete process.env.LICENSE_SUPERUSER_USERNAME;
    else process.env.LICENSE_SUPERUSER_USERNAME = prevUser;
    if (prevPass === undefined) delete process.env.LICENSE_SUPERUSER_PASSWORD;
    else process.env.LICENSE_SUPERUSER_PASSWORD = prevPass;
  }
});
