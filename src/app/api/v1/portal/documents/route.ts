import { NextResponse } from 'next/server';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * POST /api/v1/portal/documents (retired)
 * This route used to mark a document slot "uploaded" from metadata alone, with no file attached,
 * so Operations could see "uploaded" and find nothing (or an older file) to download.
 * Clients upload the file itself through POST /api/v1/portal/documents/file.
 */
export async function POST() {
  return NextResponse.json(
    { error: 'GONE: Please upload the file itself. Use the Upload button on your document list.' },
    { status: 410, headers: NO_STORE },
  );
}
