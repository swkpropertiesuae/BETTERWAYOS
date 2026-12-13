import { NextResponse } from 'next/server';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * Retired. This route used to mark a document slot as uploaded from file details the browser sent, without any
 * file, so staff could see "uploaded" for a slot that held an old file or none. Clients upload through
 * POST /api/v1/portal/documents/file, which stores the file and records it in one step.
 */
export async function POST() {
  return NextResponse.json(
    { error: 'GONE: Upload the file itself through /api/v1/portal/documents/file.' },
    { status: 410, headers: NO_STORE },
  );
}
