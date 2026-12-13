import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin } from '../src/lib/supabase/admin';
import { buildMasterBackupWorkbook } from '../src/lib/backup/master-workbook';

async function main() {
  const db = await getSupabaseAdmin();
  const result = await buildMasterBackupWorkbook(db, null, { systemCron: true });

  const outDir = path.join(process.cwd(), 'backups', 'daily');
  fs.mkdirSync(outDir, { recursive: true });
  const xlsxPath = path.join(outDir, result.filename);
  const jsonPath = path.join(outDir, result.filename.replace(/\.xlsx$/i, '.json'));

  fs.writeFileSync(xlsxPath, result.buffer);
  fs.writeFileSync(jsonPath, JSON.stringify(result.snapshotJson, null, 2), 'utf8');

  // Ensure private cloud bucket exists; ignore "already exists" errors only.
  const { error: bucketErr } = await db.storage.createBucket('daily-backups', { public: false });
  if (bucketErr && !/already exists|duplicate/i.test(bucketErr.message)) {
    throw new Error(`Daily backup bucket creation failed: ${bucketErr.message}`);
  }

  const { error: uploadErr } = await db.storage.from('daily-backups').upload(result.filename, result.buffer, {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    upsert: true,
  });
  if (uploadErr) {
    throw new Error(`Daily backup cloud upload failed: ${uploadErr.message}`);
  }
  const cloudStoragePath = `supabase://daily-backups/${result.filename}`;

  // The machine-readable snapshot goes to the same private bucket, so a restore does not depend
  // on the runner's disk (GitHub Actions runners are wiped after every job).
  const jsonName = result.filename.replace(/\.xlsx$/i, '.json');
  const { error: jsonUploadErr } = await db.storage
    .from('daily-backups')
    .upload(jsonName, Buffer.from(JSON.stringify(result.snapshotJson)), { contentType: 'application/json', upsert: true });
  if (jsonUploadErr) {
    throw new Error(`Daily backup snapshot upload failed: ${jsonUploadErr.message}`);
  }

  const { error: auditErr } = await db.from('audit_events').insert({
    actor_id: 'SYSTEM_CRON',
    actor_name: 'Automated 00:00 Dubai GST Daily Backup Script',
    actor_role: 'SYSTEM_CRON',
    action: 'DAILY_BACKUP_COMPLETED',
    entity_table: 'master_backup_excel',
    entity_id: result.filename,
    details: {
      actor: 'Automated 00:00 Dubai GST Daily Backup Script',
      generatedAtDubai: result.generatedAtDubai,
      sheetCount: result.sheetCount,
      totalRows: result.totalRows,
      sha256: result.sha256,
      localSavedPath: `backups/daily/${result.filename}`,
      cloudStoragePath,
      cloudSnapshotPath: `supabase://daily-backups/${jsonName}`,
      counts: result.counts,
    },
  });
  if (auditErr) {
    throw new Error(`Daily backup audit log insert failed: ${auditErr.message}`);
  }

  console.log(
    JSON.stringify(
      {
        status: 'DAILY_BACKUP_SUCCESS',
        file: xlsxPath,
        jsonManifest: jsonPath,
        sheetCount: result.sheetCount,
        totalRows: result.totalRows,
        sizeBytes: result.buffer.length,
        sha256: result.sha256,
        cloudUploaded: true,
        cloudStoragePath,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
