import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import {
  isLoginRateLimited,
  recordLoginFailure,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifySessionToken,
  type AuthenticatedRequest,
} from './auth';
import { db } from './db';
import { isSafeBrowserLaunchUrl } from './lan';
import { isPrivateOrLocalHostname } from './remoteTunnel';
import { exportSqliteBackupFile, matchesMediaMagicBytes, readSqliteBackupFile } from './sqliteStore';
import { buildWsClientKey, sanitizeWsClientId } from './ws';
import { parsePdfBytes } from '../shared/repairImportExport';

test('verifySessionToken rejects tokens with extra dots or malformed payloads', () => {
  const valid = signSessionToken({
    operatorId: 'op_test_1',
    username: 'mario',
    displayName: 'Mario',
    role: 'tecnico',
  });
  assert.ok(verifySessionToken(valid));
  assert.equal(verifySessionToken(`${valid}.extra`), null);
  assert.equal(verifySessionToken('onlyonepart'), null);
  assert.equal(verifySessionToken('.sigonly'), null);
  assert.equal(verifySessionToken('payloadonly.'), null);
});

test('login rate limiter blocks password spraying across rotating usernames from one IP', () => {
  const testIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  for (let i = 0; i < 30; i += 1) {
    const key = `${testIp}:user_${i}`;
    assert.equal(isLoginRateLimited(key, testIp), false);
    recordLoginFailure(key, testIp);
  }
  assert.equal(isLoginRateLimited(`${testIp}:brand_new_user`, testIp), true);
});

test('WebSocket client IDs are sanitized and isolated per operator', () => {
  const clean = sanitizeWsClientId('station-banco_01:abc');
  assert.equal(clean, 'station-banco_01:abc');

  const invalid = sanitizeWsClientId('bad\nid with spaces & <>');
  assert.notEqual(invalid, 'bad\nid with spaces & <>');
  assert.match(invalid, /^[0-9a-f-]{36}$/i);

  const keyA = buildWsClientKey('op_1', 'shared-station');
  const keyB = buildWsClientKey('op_2', 'shared-station');
  assert.notEqual(keyA, keyB);
});

test('isSafeBrowserLaunchUrl accepts clean HTTP(S) URLs and rejects shell metacharacters or unsafe schemes', () => {
  assert.equal(isSafeBrowserLaunchUrl('http://localhost:3000'), true);
  assert.equal(isSafeBrowserLaunchUrl('http://192.168.1.50:3000/?foo=bar'), true);
  assert.equal(isSafeBrowserLaunchUrl('https://assistenza.example.com/app'), true);

  assert.equal(isSafeBrowserLaunchUrl('http://localhost:3000/&calc.exe'), false);
  assert.equal(isSafeBrowserLaunchUrl('http://localhost:3000/|whoami'), false);
  assert.equal(isSafeBrowserLaunchUrl('http://localhost:3000/^cmd'), false);
  assert.equal(isSafeBrowserLaunchUrl('javascript:alert(1)'), false);
  assert.equal(isSafeBrowserLaunchUrl('file:///etc/passwd'), false);
});

test('isPrivateOrLocalHostname detects IPv4-mapped IPv6 private ranges and out-of-range IPv4 octets', () => {
  assert.equal(isPrivateOrLocalHostname('::ffff:172.16.0.1'), true);
  assert.equal(isPrivateOrLocalHostname('::ffff:169.254.169.254'), true);
  assert.equal(isPrivateOrLocalHostname('::ffff:100.64.0.5'), true);
  assert.equal(isPrivateOrLocalHostname('::ffff:7f00:1'), true);
  assert.equal(isPrivateOrLocalHostname('::ffff:ac10:0001'), true);
  assert.equal(isPrivateOrLocalHostname('::'), true);
  assert.equal(isPrivateOrLocalHostname('999.1.1.1'), true);
  assert.equal(isPrivateOrLocalHostname('256.256.256.256'), true);

  assert.equal(isPrivateOrLocalHostname('8.8.8.8'), false);
  assert.equal(isPrivateOrLocalHostname('::ffff:8.8.8.8'), false);
  assert.equal(isPrivateOrLocalHostname('rip.assistenza.it'), false);
});

test('matchesMediaMagicBytes validates real file headers and readSqliteBackupFile skips spoofed media blobs', () => {
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n', 'ascii');
  const fakePdfHtml = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
  const pngName = `${'a'.repeat(32)}.png`;
  const pdfName = `${'b'.repeat(32)}.pdf`;

  assert.equal(matchesMediaMagicBytes(pngName, validPng), true);
  assert.equal(matchesMediaMagicBytes(pdfName, validPdf), true);
  assert.equal(matchesMediaMagicBytes(pdfName, fakePdfHtml), false);
  assert.equal(matchesMediaMagicBytes(pngName, fakePdfHtml), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riparasoft-audit-sqlite-'));
  const backupPath = path.join(tmpDir, 'test-backup.db');
  try {
    const state = db.getData();
    exportSqliteBackupFile(
      backupPath,
      {
        version: 2,
        operators: [],
        repairs: [],
        customers: [],
        spares: [],
        appointments: [],
        reminders: [],
        usedPurchases: [],
        settings: state.settings,
        ticketCountersByYear: {},
      },
      [
        { filename: pngName, mimeType: 'image/png', content: validPng },
        { filename: pdfName, mimeType: 'application/pdf', content: fakePdfHtml },
      ],
      { createdAt: new Date().toISOString(), trigger: 'manual', attachmentsCount: 2 }
    );

    const parsed = readSqliteBackupFile(backupPath, { includeMediaBlobs: true });
    assert.equal(parsed.mediaBlobs.length, 1);
    assert.equal(parsed.mediaBlobs[0]?.filename, pngName);

    // Ensure non-SQLite spoofed blob never crashes even if directly injected into media_blobs
    const directConn = new DatabaseSync(backupPath);
    try {
      directConn
        .prepare('INSERT INTO media_blobs (filename, mime_type, content) VALUES (?, ?, ?)')
        .run(`${'c'.repeat(32)}.jpg`, 'image/jpeg', fakePdfHtml);
    } finally {
      directConn.close();
    }
    const parsedAgain = readSqliteBackupFile(backupPath, { includeMediaBlobs: true });
    assert.equal(parsedAgain.mediaBlobs.length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('parsePdfBytes blocks oversized FlateDecode decompression streams cleanly', () => {
  // Craft a small compressed stream that inflates to 2 MB and test against a 1 MB maxOutputLength
  const largePayload = Buffer.alloc(2 * 1024 * 1024, 0x41);
  const deflated = zlib.deflateSync(largePayload);
  const header = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n', 'latin1');
  const footer = Buffer.from('\nendstream\nendobj\n', 'latin1');
  const pdfBytes = Buffer.concat([header, deflated, footer]);

  assert.throws(
    () =>
      parsePdfBytes(new Uint8Array(pdfBytes), {
        inflateSync: (chunk) => zlib.inflateSync(chunk, { maxOutputLength: 1 * 1024 * 1024 }),
      }),
    /troppo grande o non valido/i
  );
});

test('resolveDownloadableBackupPath rejects unconfigured absolute folder paths', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'riparasoft-external-'));
  const externalBackup = path.join(tmpDir, 'backup-sqlite-manual-2026-01-01T00-00-00-000Z-ab12.db');
  fs.writeFileSync(externalBackup, 'SQLite format 3\0dummy');
  try {
    const resolved = db.resolveDownloadableBackupPath(path.basename(externalBackup), tmpDir);
    assert.equal(resolved, null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('importRepairsBulk preserves unlock symbols and multiline line breaks', async () => {
  const uniqueTag = `AUDIT_${crypto.randomBytes(4).toString('hex')}`;
  const created = await db.importRepairsBulk(
    [
      {
        customerFirstName: 'Luca',
        customerLastName: uniqueTag,
        customerPhone: '3331122334',
        brand: 'Apple',
        model: 'iPhone 15',
        unlockCode: 'Pass{12}|34',
        customerNotes: 'Riga 1 cliente\nRiga 2 cliente',
        aestheticNotes: 'Graffio alto\nGraffio basso',
        reportedIssue: 'Display rotto\nTouch non risponde',
        internalNotes: 'Nota interna 1\nNota interna 2',
        repairNotes: 'Sostituito LCD\nTestato FaceID',
        deliveryNotes: 'Consegnato con vetro\nGaranzia spiegata',
      },
    ],
    'Tester'
  );

  assert.equal(created.length, 1);
  const ticket = created[0];
  try {
    assert.equal(ticket.unlockCode, 'Pass{12}|34');
    assert.equal(ticket.customerNotes, 'Riga 1 cliente\nRiga 2 cliente');
    assert.equal(ticket.aestheticNotes, 'Graffio alto\nGraffio basso');
    assert.equal(ticket.reportedIssue, 'Display rotto\nTouch non risponde');
    assert.equal(ticket.internalNotes, 'Nota interna 1\nNota interna 2');
    assert.equal(ticket.repairNotes, 'Sostituito LCD\nTestato FaceID');
    assert.equal(ticket.deliveryNotes, 'Consegnato con vetro\nGaranzia spiegata');
  } finally {
    await db.deleteRepair(ticket.id);
  }
});

test('requireAuth refreshes live operator role from database and blocks demoted admin immediately', async () => {
  const username = `audit_op_${crypto.randomBytes(3).toString('hex')}`;
  const created = await db.createOperator({
    username,
    displayName: 'Audit Admin',
    role: 'admin',
    password: 'PasswordSicura123',
  });

  try {
    const staleAdminToken = signSessionToken({
      operatorId: created.id,
      username: created.username,
      displayName: created.displayName,
      role: 'admin',
    });

    // Demote operator directly in stored state to simulate role change after login
    const stored = db.getData().operators.find((op) => op.id === created.id);
    assert.ok(stored);
    stored.role = 'tecnico';

    const mockReq = {
      headers: { authorization: `Bearer ${staleAdminToken}` },
    } as unknown as AuthenticatedRequest;

    let statusCode = 200;
    let body: unknown = null;
    const mockRes = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    };

    let authNextCalled = false;
    requireAuth(mockReq, mockRes as never, () => {
      authNextCalled = true;
    });
    assert.equal(authNextCalled, true);
    assert.equal(mockReq.operator?.role, 'tecnico');

    let adminNextCalled = false;
    requireAdmin(mockReq, mockRes as never, () => {
      adminNextCalled = true;
    });
    assert.equal(adminNextCalled, false);
    assert.equal(statusCode, 403);
    assert.ok(body);

    // Deactivate operator and confirm requireAuth rejects immediately with 401
    stored.active = false;
    statusCode = 200;
    authNextCalled = false;
    requireAuth(mockReq, mockRes as never, () => {
      authNextCalled = true;
    });
    assert.equal(authNextCalled, false);
    assert.equal(statusCode, 401);
  } finally {
    await db.deleteOperator(created.id);
  }
});
