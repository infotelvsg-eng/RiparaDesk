import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalNasDatabase } from './db';
import { extractMediaFilenameFromUrl, SAFE_MEDIA_URL_REGEX } from './mediaStore';
import { hasSqliteMagicHeader } from './sqliteStore';

// Valid minimal PNG (1x1 transparent) & PDF data URLs (>= 100 chars for signature validation)
const SAMPLE_PNG_DATA_URL =
  'data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' +
  'AAAA';
const SAMPLE_JPG_DATA_URL =
  'data:image/jpeg;base64,' +
  Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    Buffer.from('FAKE_JPEG_BINARY_CONTENT_FOR_TEST_1234567890'),
  ]).toString('base64');
const SAMPLE_PDF_DATA_URL =
  'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%Test PDF document content\n%%EOF').toString('base64');

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('SQLite engine initializes gestionale.db (ignoring legacy JSON), externalizes media, and persists across restarts', async () => {
  const tmpDir = makeTempDir('riparadesk-sqlite-init-');
  try {
    // Even if an old gestionale-db.json exists in the folder, it must be ignored completely
    fs.writeFileSync(
      path.join(tmpDir, 'gestionale-db.json'),
      JSON.stringify({ settings: { shopName: 'Old Ignored JSON' }, repairs: [] }),
      'utf8'
    );

    const instance1 = new LocalNasDatabase(tmpDir);
    assert.equal(fs.existsSync(path.join(tmpDir, 'gestionale.db')), true);
    const info = instance1.getBackupInfo();
    assert.equal(info.storageEngine, 'sqlite');
    assert.equal(info.dbFileName, 'gestionale.db');
    assert.notEqual(instance1.getData().settings.shopName, 'Old Ignored JSON');

    // Reserve a repair and attach photo + PDF + customer signature
    const ticket = await instance1.reserveNextRepair({ operatorName: 'Tecnico 1' });
    const saved = await instance1.upsertRepair({
      ...ticket,
      customerFirstName: 'Luca',
      customerLastName: 'Verdi',
      customerPhone: '333 1112233',
      brand: 'Apple',
      model: 'iPhone 16',
      reportedIssue: 'Display rotto',
      customerSignature: SAMPLE_PNG_DATA_URL,
      aestheticPhotos: [
        {
          id: 'ph_1',
          name: 'fronte.jpg',
          dataUrl: SAMPLE_JPG_DATA_URL,
          addedAt: new Date().toISOString(),
        },
        // Duplicate image content -> should deduplicate to the exact same media file!
        {
          id: 'ph_2',
          name: 'fronte-copia.jpg',
          dataUrl: SAMPLE_JPG_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
      attachments: [
        {
          id: 'att_1',
          name: 'fattura.pdf',
          mimeType: 'application/pdf',
          dataUrl: SAMPLE_PDF_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
    });

    // Verify all 3 media types were externalized into /api/media/<hmac32>.<ext>
    assert.match(saved.customerSignature || '', SAFE_MEDIA_URL_REGEX);
    assert.match(saved.aestheticPhotos?.[0]?.dataUrl || '', SAFE_MEDIA_URL_REGEX);
    assert.equal(
      saved.aestheticPhotos?.[0]?.dataUrl,
      saved.aestheticPhotos?.[1]?.dataUrl,
      'Identical binary images should deduplicate to a single media file'
    );
    assert.match(saved.attachments?.[0]?.dataUrl || '', /^\/api\/media\/[a-f0-9]{32}\.pdf$/);

    // Verify 3 distinct files exist on disk in <tmpDir>/media/ (1 png, 1 jpg, 1 pdf)
    const stats = instance1.getMediaStats();
    assert.equal(stats.fileCount, 3);
    assert.ok(stats.totalBytes > 0);

    // Verify path confinement blocks traversal attempts
    assert.equal(instance1.resolveMediaFilePath('../gestionale.db'), null);
    assert.equal(instance1.resolveMediaFilePath('../../etc/passwd'), null);
    assert.equal(instance1.resolveMediaFilePath('not-a-valid-hash.png'), null);
    const validPhotoFilename = extractMediaFilenameFromUrl(saved.aestheticPhotos?.[0]?.dataUrl);
    assert.ok(validPhotoFilename);
    assert.ok(instance1.resolveMediaFilePath(validPhotoFilename!));

    instance1.close();

    // Reopen from disk on a fresh LocalNasDatabase instance and verify persistence
    const instance2 = new LocalNasDatabase(tmpDir);
    const reloaded = instance2.getData().repairs.find((r) => r.id === saved.id);
    assert.ok(reloaded);
    assert.equal(reloaded!.customerFirstName, 'Luca');
    assert.equal(reloaded!.customerSignature, saved.customerSignature);
    assert.equal(reloaded!.aestheticPhotos?.[0]?.dataUrl, saved.aestheticPhotos?.[0]?.dataUrl);
    assert.equal(reloaded!.attachments?.[0]?.dataUrl, saved.attachments?.[0]?.dataUrl);

    // Deleting the repair automatically prunes orphaned media files
    const deleted = await instance2.deleteRepair(saved.id);
    assert.equal(deleted, true);
    assert.equal(instance2.getMediaStats().fileCount, 0);
    instance2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Native SQLite .db backup, inspection, and cross-instance restore preserve all tables and binary media blobs without JSON', async () => {
  const sourceDir = makeTempDir('riparadesk-sqlite-src-');
  const targetDir = makeTempDir('riparadesk-sqlite-dst-');
  try {
    const sourceDb = new LocalNasDatabase(sourceDir);
    await sourceDb.createOperator({
      username: 'admin1',
      displayName: 'Admin Uno',
      role: 'admin',
      password: 'PasswordSicura1!',
    });
    await sourceDb.updateSettings({
      ...sourceDb.getData().settings,
      shopName: 'Laboratorio SQLite Nativo',
      shopLogo: SAMPLE_JPG_DATA_URL,
    });
    const ticket = await sourceDb.reserveNextRepair({ operatorName: 'Admin Uno' });
    await sourceDb.upsertRepair({
      ...ticket,
      customerFirstName: 'Elena',
      customerLastName: 'Neri',
      customerPhone: '340 9988776',
      brand: 'Samsung',
      model: 'S24 Ultra',
      reportedIssue: 'Batteria gonfia',
      customerSignature: SAMPLE_PNG_DATA_URL,
      aestheticPhotos: [
        {
          id: 'ph_backup_1',
          name: 'retro.jpg',
          dataUrl: SAMPLE_JPG_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
      attachments: [
        {
          id: 'att_backup_1',
          name: 'ricevuta.pdf',
          mimeType: 'application/pdf',
          dataUrl: SAMPLE_PDF_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
    });

    // Create native SQLite .db backup
    const backup = await sourceDb.createBackupSnapshot({ trigger: 'manual' });
    assert.match(backup.filename, /^backup-sqlite-manual-.*\.db$/);
    assert.equal(fs.existsSync(backup.path), true);

    const backupBytes = fs.readFileSync(backup.path);
    assert.equal(hasSqliteMagicHeader(backupBytes), true, 'Backup file must be a genuine SQLite 3 database');

    // Legacy .json download paths must be rejected
    assert.equal(sourceDb.resolveDownloadableBackupPath('legacy-backup.json'), null);
    assert.equal(sourceDb.resolveDownloadableBackupPath('../gestionale.db'), null);
    assert.ok(sourceDb.resolveDownloadableBackupPath(backup.filename));

    // Inspecting a non-SQLite (JSON) buffer must fail cleanly
    await assert.rejects(
      () => sourceDb.inspectSqliteBackupBuffer(Buffer.from('{"database":{}}', 'utf8'), 'old.json'),
      /SQLite valido/i
    );

    // Inspecting the genuine SQLite .db backup succeeds with exact counts
    const inspected = await sourceDb.inspectSqliteBackupBuffer(backupBytes, backup.filename);
    assert.equal(inspected.valid, true);
    assert.equal(inspected.counts.repairs, sourceDb.getData().repairs.length);
    assert.equal(inspected.counts.mediaFiles, 3);

    // Restore into a completely fresh target SQLite instance (with its own operator and HMAC key)
    const targetDb = new LocalNasDatabase(targetDir);
    await targetDb.createOperator({
      username: 'target_admin',
      displayName: 'Target Admin',
      role: 'admin',
      password: 'TargetPassword9!',
    });

    const restoreRes = await targetDb.restoreDatabaseFromSqliteBuffer(backupBytes);
    assert.equal(restoreRes.ok, true);
    assert.match(restoreRes.safetyBackupFilename || '', /^backup-sqlite-manual-.*\.db$/);
    assert.equal(targetDb.getData().settings.shopName, 'Laboratorio SQLite Nativo');
    assert.equal(
      targetDb.getData().operators.map((o) => o.username).join(','),
      'target_admin',
      'Restoring a backup must preserve existing operators and password hashes'
    );

    const restoredRepair = targetDb.getData().repairs.find((r) => r.customerLastName === 'Neri');
    assert.ok(restoredRepair);
    assert.match(restoredRepair!.customerSignature || '', SAFE_MEDIA_URL_REGEX);
    assert.match(restoredRepair!.aestheticPhotos?.[0]?.dataUrl || '', SAFE_MEDIA_URL_REGEX);
    assert.match(restoredRepair!.attachments?.[0]?.dataUrl || '', /^\/api\/media\/[a-f0-9]{32}\.pdf$/);

    // Verify every restored media URL actually exists as a binary file on target disk
    for (const url of [
      targetDb.getData().settings.shopLogo,
      restoredRepair!.customerSignature,
      restoredRepair!.aestheticPhotos?.[0]?.dataUrl,
      restoredRepair!.attachments?.[0]?.dataUrl,
    ]) {
      const fname = extractMediaFilenameFromUrl(url);
      assert.ok(fname, `Expected valid /api/media/ URL, got: ${url}`);
      assert.ok(targetDb.resolveMediaFilePath(fname!), `Restored media file missing on disk: ${fname}`);
    }

    assert.equal(targetDb.getMediaStats().fileCount, 3);

    sourceDb.close();
    targetDb.close();
  } finally {
    fs.rmSync(sourceDir, { recursive: true, force: true });
    fs.rmSync(targetDir, { recursive: true, force: true });
  }
});

test('maintenance engine inspects storage, compacts SQLite safely, verifies integrity, and removes only orphan media', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'riparasoft-maint-'));
  try {
    const db = new LocalNasDatabase(dir);
    const initialRepairsCount = db.getData().repairs.length;

    // Store one active photo attached to a repair
    const samplePngDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const reserved = await db.reserveNextRepair({ operatorName: 'Admin' });
    await db.upsertRepair({
      ...reserved,
      customerFirstName: 'Luca',
      customerLastName: 'Bianchi',
      customerPhone: '3330001122',
      brand: 'Apple',
      model: 'iPhone 14',
      reportedIssue: 'Batteria',
      aestheticPhotos: [
        {
          id: 'ph_keep',
          name: 'keep.png',
          dataUrl: samplePngDataUrl,
          addedAt: new Date().toISOString(),
        },
      ],
    });

    // Drop an unreferenced valid-name orphan file directly in media/
    const mediaDir = db.getMediaStats().mediaFolderPath;
    const orphanName = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png';
    const orphanPath = path.join(mediaDir, orphanName);
    fs.writeFileSync(orphanPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    const statusBefore = db.getMaintenanceStatus(3);
    assert.ok(statusBefore.database.totalBytes > 0);
    assert.equal(statusBefore.records.repairs, initialRepairsCount + 1);
    assert.equal(statusBefore.media.referencedFiles, 1);
    assert.equal(statusBefore.media.orphanFiles, 1);
    assert.ok(statusBefore.media.orphanBytes >= 8);
    assert.equal(statusBefore.tempSessionsCount, 3);

    // Clean only orphan media; active photo and all records must remain intact
    const cleanRes = db.cleanOrphanMedia();
    assert.equal(cleanRes.removedCount, 1);
    assert.ok(cleanRes.freedBytes >= 8);
    assert.equal(fs.existsSync(orphanPath), false);

    // Optimize SQLite (WAL checkpoint + VACUUM + optimize)
    const optRes = db.optimizeDatabase();
    assert.ok(optRes.bytesBefore > 0);
    assert.ok(optRes.bytesAfter > 0);

    // Run integrity check
    const integrity = db.runIntegrityCheck();
    assert.equal(integrity.databaseOk, true);
    assert.equal(integrity.missingMediaCount, 0);

    // Verify all records and active photo survived intact
    const statusAfter = db.getMaintenanceStatus(0);
    assert.equal(statusAfter.records.repairs, initialRepairsCount + 1);
    assert.equal(statusAfter.media.referencedFiles, 1);
    assert.equal(statusAfter.media.orphanFiles, 0);
    assert.ok(statusAfter.lastMaintenanceAt);

    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('daily startup auto-backup runs automatically on first launch, avoids same-day duplicates, and runs when switching to a new backup folder', async () => {
  const dir = makeTempDir('riparasoft-daily-backup-');
  const customBackupDir = makeTempDir('riparasoft-custom-bkp-');
  try {
    const db = new LocalNasDatabase(dir);

    // 1. First app launch of the day MUST immediately create a startup .db backup even with default settings
    const first = await db.runScheduledBackupIfDue('startup');
    assert.ok(first, 'First launch must create daily SQLite backup automatically');
    assert.match(first!.filename, /^backup-sqlite-startup-.*\.db$/);
    assert.equal(fs.existsSync(first!.path), true);

    // 2. Second launch on the same day must NOT create a duplicate backup
    const second = await db.runScheduledBackupIfDue('startup');
    assert.equal(second, null, 'Same-day relaunch should not duplicate backup');

    // 3. Switching destinationFolder to a brand new empty folder and opening the app creates today\'s backup there
    await db.updateSettings({
      ...db.getData().settings,
      autoBackup: {
        ...db.getData().settings.autoBackup!,
        destinationFolder: customBackupDir,
      },
    });
    const inNewFolder = await db.runScheduledBackupIfDue('startup');
    assert.ok(inNewFolder, 'First launch after switching to an empty backup folder must create today\'s backup');
    assert.equal(path.dirname(inNewFolder!.path), path.resolve(customBackupDir));

    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(customBackupDir, { recursive: true, force: true });
  }
});

test('custom persistent mediaFolder migrates existing attachments, stores new ones, and persists across restarts and backups', async () => {
  const dir = makeTempDir('riparasoft-media-base-');
  const customMediaDir = makeTempDir('riparasoft-media-custom-');
  try {
    const db1 = new LocalNasDatabase(dir);
    const ticket = await db1.reserveNextRepair({ operatorName: 'Admin' });
    const savedBefore = await db1.upsertRepair({
      ...ticket,
      customerFirstName: 'Anna',
      customerLastName: 'Gialli',
      customerPhone: '333 7654321',
      brand: 'Apple',
      model: 'iPhone 15',
      reportedIssue: 'Vetro rotto',
      aestheticPhotos: [
        {
          id: 'ph_mig_1',
          name: 'prima.jpg',
          dataUrl: SAMPLE_JPG_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
    });
    const photoFilename = extractMediaFilenameFromUrl(savedBefore.aestheticPhotos?.[0]?.dataUrl)!;
    assert.ok(photoFilename);
    assert.equal(fs.existsSync(path.join(dir, 'media', photoFilename)), true);

    // Switch default media folder to custom external directory
    await db1.updateSettings({
      ...db1.getData().settings,
      autoBackup: {
        ...db1.getData().settings.autoBackup!,
        mediaFolder: customMediaDir,
      },
    });

    // Existing photo must have been migrated to customMediaDir and resolve there
    assert.equal(db1.getBackupInfo().mediaFolderPath, path.resolve(customMediaDir));
    assert.equal(fs.existsSync(path.join(customMediaDir, photoFilename)), true);
    assert.equal(db1.resolveMediaFilePath(photoFilename), path.join(customMediaDir, photoFilename));

    // New attachment must be stored directly in customMediaDir
    const savedAfter = await db1.upsertRepair({
      ...savedBefore,
      attachments: [
        {
          id: 'att_mig_1',
          name: 'documento.pdf',
          mimeType: 'application/pdf',
          dataUrl: SAMPLE_PDF_DATA_URL,
          addedAt: new Date().toISOString(),
        },
      ],
    });
    const pdfFilename = extractMediaFilenameFromUrl(savedAfter.attachments?.[0]?.dataUrl)!;
    assert.ok(pdfFilename);
    assert.equal(fs.existsSync(path.join(customMediaDir, pdfFilename)), true);

    // Backup from custom media folder must embed both media files
    const bkp = await db1.createBackupSnapshot({ trigger: 'manual' });
    const inspected = await db1.inspectSqliteBackupBuffer(fs.readFileSync(bkp.path), bkp.filename);
    assert.equal(inspected.counts.mediaFiles, 2);

    // Add a later signature attachment after the backup, then restore the earlier backup:
    // existing media files in customMediaDir must NOT be wiped during restore
    const savedLater = await db1.upsertRepair({
      ...savedAfter,
      customerSignature: SAMPLE_PNG_DATA_URL,
    });
    const laterSigFilename = extractMediaFilenameFromUrl(savedLater.customerSignature)!;
    assert.ok(laterSigFilename);
    assert.equal(fs.existsSync(path.join(customMediaDir, laterSigFilename)), true);

    await db1.restoreDatabaseFromSqliteBuffer(fs.readFileSync(bkp.path));
    assert.equal(
      fs.existsSync(path.join(customMediaDir, laterSigFilename)),
      true,
      'Persistent media folder must retain previously saved media files across backup restores'
    );
    assert.equal(fs.existsSync(path.join(customMediaDir, photoFilename)), true);
    assert.equal(fs.existsSync(path.join(customMediaDir, pdfFilename)), true);
    db1.close();

    // Restarting the database must keep using customMediaDir automatically
    const db2 = new LocalNasDatabase(dir);
    assert.equal(db2.getBackupInfo().mediaFolderPath, path.resolve(customMediaDir));
    assert.equal(db2.getMediaStats().fileCount, 3);
    assert.equal(db2.resolveMediaFilePath(photoFilename), path.join(customMediaDir, photoFilename));
    assert.equal(db2.resolveMediaFilePath(pdfFilename), path.join(customMediaDir, pdfFilename));
    assert.equal(db2.resolveMediaFilePath(laterSigFilename), path.join(customMediaDir, laterSigFilename));
    db2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(customMediaDir, { recursive: true, force: true });
  }
});

test('Sequential repair ticket numbering eliminates gaps on delete, bulk import, year reset, and restart', async () => {
  const dir = makeTempDir('riparadesk-ticket-nogaps-');
  try {
    const db1 = new LocalNasDatabase(dir);
    const t1 = await db1.reserveNextRepair({ operatorName: 'Admin' });
    const t2 = await db1.reserveNextRepair({ operatorName: 'Admin' });
    const t3 = await db1.reserveNextRepair({ operatorName: 'Admin' });
    const year = t1.ticketNumber.split('-')[1];
    assert.equal(t1.ticketNumber, `1-${year}`);
    assert.equal(t2.ticketNumber, `2-${year}`);
    assert.equal(t3.ticketNumber, `3-${year}`);

    // Deleting the last reserved ticket must reuse its number immediately (no gap at 3)
    assert.equal(await db1.deleteRepair(t3.id), true);
    const t3Reused = await db1.reserveNextRepair({ operatorName: 'Admin' });
    assert.equal(t3Reused.ticketNumber, `3-${year}`);

    // Deleting a middle ticket (2) must fill the gap on the very next reservation, then move to 4
    assert.equal(await db1.deleteRepair(t2.id), true);
    const t2Reused = await db1.reserveNextRepair({ operatorName: 'Admin' });
    assert.equal(t2Reused.ticketNumber, `2-${year}`);
    const t4 = await db1.reserveNextRepair({ operatorName: 'Admin' });
    assert.equal(t4.ticketNumber, `4-${year}`);

    // Deleting 1 and 3 and bulk importing 3 repairs must fill 1, 3, and then 5 with zero duplicates
    await db1.deleteRepair(t1.id);
    await db1.deleteRepair(t3Reused.id);
    const imported = await db1.importRepairsBulk(
      [
        { customerFirstName: 'A', customerLastName: 'Uno', customerPhone: '3331111111' },
        { customerFirstName: 'B', customerLastName: 'Due', customerPhone: '3332222222' },
        { customerFirstName: 'C', customerLastName: 'Tre', customerPhone: '3333333333' },
      ],
      'Admin'
    );
    assert.deepEqual(
      imported.map((r) => r.ticketNumber),
      [`1-${year}`, `3-${year}`, `5-${year}`]
    );

    // Deleting all repairs of the year must reset next ticket back to 1-<year> even after restart
    await db1.deleteRepairsByYear(Number(year));
    db1.close();

    const db2 = new LocalNasDatabase(dir);
    const afterReset = await db2.reserveNextRepair({ operatorName: 'Admin' });
    assert.equal(afterReset.ticketNumber, `1-${year}`);
    db2.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
