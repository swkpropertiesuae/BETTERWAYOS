import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { usesSharedDatabase } from '@/lib/supabase/configured';
import { isAllowedUploadFileName } from '@/lib/security/guards';

/** Private Supabase Storage bucket that already holds case documents. */
export const CLIENT_VAULT_BUCKET = 'client-vault';
export const MAX_CLIENT_FILE_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

const ALLOWED_CLIENT_FILE_EXT = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'doc', 'docx', 'xls', 'xlsx']);

export function isDocumentStorageConfigured(): boolean {
  try {
    return usesSharedDatabase();
  } catch {
    return false;
  }
}

/** Checks size, name and type, and magic bytes for PDF/images/Office docs so renamed executables are refused. */
export function validateClientFile(name: string, type: string, bytes: Uint8Array): string | null {
  if (bytes.byteLength === 0) return 'The file is empty.';
  if (bytes.byteLength > MAX_CLIENT_FILE_BYTES) return 'Files must be 10 MB or smaller.';
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (!isAllowedUploadFileName(name) || !ALLOWED_CLIENT_FILE_EXT.has(ext)) {
    return 'Upload a PDF, JPG, PNG, WEBP, Word or Excel file.';
  }
  if (type && !ALLOWED_MIME.has(type)) return 'Upload a PDF, JPG, PNG, WEBP, Word or Excel file.';
  const head = Array.from(bytes.slice(0, 12));
  const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
  const isJpg = head[0] === 0xff && head[1] === 0xd8;
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isWebp =
    head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 &&
    head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
  const isZipOffice = head[0] === 0x50 && head[1] === 0x4b && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
  const isOleOffice = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0;
  if (ext === 'pdf' && !isPdf) return 'This PDF looks damaged. Please export it again.';
  if ((ext === 'jpg' || ext === 'jpeg') && !isJpg) return 'This image looks damaged. Please take the photo again.';
  if (ext === 'png' && !isPng) return 'This image looks damaged. Please take the photo again.';
  if (ext === 'webp' && !isWebp) return 'This WEBP image looks damaged. Please export it again.';
  if ((ext === 'docx' || ext === 'xlsx') && !isZipOffice) return 'This Office document looks damaged. Please re-save and upload again.';
  if ((ext === 'doc' || ext === 'xls') && !isOleOffice) return 'This Office document looks damaged. Please re-save and upload again.';
  return null;
}

export function clientFileStoragePath(caseLoginId: string, docId: string, fileName: string): string {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80);
  const safeCase = caseLoginId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeDoc = docId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `case-logins/${safeCase}/${safeDoc}/${Date.now()}-${safeName}`;
}

export async function storeClientFile(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const db = await getSupabaseAdmin();
  const { error } = await db.storage.from(CLIENT_VAULT_BUCKET).upload(path, bytes, { contentType: contentType || 'application/octet-stream', upsert: false });
  if (error) throw new Error(`STORAGE_FAILED: ${error.message}`);
}

/** Short-lived download link for staff. */
export async function signedClientFileUrl(path: string, seconds = 120): Promise<string> {
  const db = await getSupabaseAdmin();
  const { data, error } = await db.storage.from(CLIENT_VAULT_BUCKET).createSignedUrl(path, seconds, { download: true });
  if (error || !data?.signedUrl) throw new Error(`STORAGE_FAILED: ${error?.message ?? 'no URL'}`);
  return data.signedUrl;
}

/** Best-effort cleanup of a replaced private file in Supabase Storage. */
export async function removeClientFile(path: string): Promise<void> {
  if (!path || !isDocumentStorageConfigured()) return;
  try {
    const db = await getSupabaseAdmin();
    await db.storage.from(CLIENT_VAULT_BUCKET).remove([path]);
  } catch {
    /* best-effort cleanup */
  }
}
