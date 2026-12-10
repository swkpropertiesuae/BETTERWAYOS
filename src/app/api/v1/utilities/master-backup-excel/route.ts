import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { buildMasterBackupWorkbook } from '@/lib/backup/master-workbook';
import { logAudit } from '@/lib/auth/approvals';
import { sanitizeHeaderFileName } from '@/lib/security/guards';
import { isDemoSandboxUser } from '@/lib/demo/demo-sandbox';

export async function GET() {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (isDemoSandboxUser(auth.user)) {
    return NextResponse.json(
      { error: 'FORBIDDEN: Demo Showcase cannot export production master backups.' },
      { status: 403 },
    );
  }
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json(
      { error: 'FORBIDDEN: Company-wide master Excel backups are restricted to Owners & Office Admin.' },
      { status: 403 },
    );
  }

  const db = await getSupabaseAdmin();
  const result = await buildMasterBackupWorkbook(db, auth.user);
  await logAudit(auth.user, 'master_backup_excel', result.filename, 'MASTER_BACKUP_DOWNLOADED', {
    sheetCount: result.sheetCount,
    totalRows: result.totalRows,
    sha256: result.sha256,
  });

  const safeFilename = sanitizeHeaderFileName(result.filename, 'Betterway_OS_Master_Backup.xlsx');
  return new NextResponse(new Uint8Array(result.buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'no-store',
      'X-Backup-Sheets': String(result.sheetCount),
      'X-Backup-Rows': String(result.totalRows),
      'X-Backup-SHA256': result.sha256,
    },
  });
}
