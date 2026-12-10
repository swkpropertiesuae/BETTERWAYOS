import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: '.env.local' });
dotenv.config();

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required in .env.local or environment.');
  }

  const force = process.argv.includes('--force');
  const allowInsecureSsl = process.env.BW_DB_SSL_INSECURE === 'true';
  const client = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: !allowInsecureSsl },
  });

  await client.connect();
  console.log('Connected to Supabase Postgres.');

  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      filename TEXT PRIMARY KEY,
      sha256 TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const appliedRes = await client.query<{ filename: string; sha256: string }>(
    `SELECT filename, sha256 FROM public.schema_migrations;`,
  );
  const applied = new Map(appliedRes.rows.map((r) => [r.filename, r.sha256]));

  const migrationsDir = path.resolve(process.cwd(), 'supabase/migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const sha256 = crypto.createHash('sha256').update(sql).digest('hex');
    if (!force && applied.get(file) === sha256) {
      console.log(`  SKIP (already applied): ${file}`);
      continue;
    }
    console.log(`Applying ${file}...`);
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query(
        `INSERT INTO public.schema_migrations (filename, sha256, applied_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (filename) DO UPDATE SET sha256 = EXCLUDED.sha256, applied_at = NOW();`,
        [file, sha256],
      );
      await client.query('COMMIT');
      console.log(`  OK: ${file}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`Migration ${file} failed and was rolled back: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const tablesRes = await client.query(`
    SELECT
      count(*) FILTER (WHERE schemaname = 'public') AS total_tables,
      count(*) FILTER (WHERE schemaname = 'public' AND rowsecurity = true) AS rls_tables
    FROM pg_tables
    WHERE schemaname = 'public';
  `);
  const bucketsRes = await client.query(`SELECT id, public FROM storage.buckets ORDER BY id;`);

  console.log('Public Tables & RLS:', tablesRes.rows[0]);
  console.log('Storage Buckets:', bucketsRes.rows);

  await client.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
