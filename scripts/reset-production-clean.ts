import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import { runProductionCleanReset } from '../src/lib/admin/production-clean';
import { usesSharedDatabase } from '../src/lib/supabase/configured';

async function main() {
  if (!process.argv.includes('--yes')) {
    console.error(
      'Refusing to wipe operational data without --yes flag.\nRun: npm run db:reset-clean -- --yes',
    );
    process.exit(1);
  }
  if (!usesSharedDatabase()) {
    throw new Error(
      'Missing Supabase database credentials (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY or backend auth). Aborting reset.',
    );
  }
  const report = await runProductionCleanReset();
  console.log('=== Betterway Mortgages OS · Commercial Production Clean Reset ===');
  console.log(`Preserved real Staff & Owners : ${report.preservedStaffCount}`);
  console.log(`Cleared operational tables    : ${report.clearedTables.length}`);
  console.log(`Cleared app_settings keys     : ${report.clearedSettingKeysCount}`);
  console.log(`Office Wi-Fi locked to        : ${report.officeWifiLockedTo}`);
  if (report.skippedTables.length > 0) {
    console.log(`Skipped tables (${report.skippedTables.length})          :`, report.skippedTables.map((s) => s.table).join(', '));
  }
}

main().catch((err) => {
  console.error('Production clean reset failed:', err);
  process.exit(1);
});
