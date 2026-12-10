import { NextResponse } from 'next/server';
import { processHikvisionDoorEvent, verifyHikvisionSignature } from '@/lib/attendance/hikvision';
import { getCurrentSessionUser } from '@/lib/auth/session';

/**
 * Accepts:
 * 1) Live HMAC-SHA256 signed events from the Oud Metha Hikvision LAN Relay (`tools/hikvision-relay/`)
 * 2) Authenticated Owner/Admin manual Hikvision test punch or CSV/JSON sync from OS UI.
 */
export async function POST(req: Request) {
  try {
    const rawText = await req.text();
    if (rawText.length > 128_000) {
      return NextResponse.json({ error: 'Payload too large (max 128KB).' }, { status: 413 });
    }
    const sig = req.headers.get('x-betterway-hikvision-sig');

    if (sig) {
      if (!process.env.BW_HIKVISION_HMAC_SECRET?.trim()) {
        return NextResponse.json({ error: 'HIKVISION_DISABLED: Door reader webhook is currently paused.' }, { status: 503 });
      }
      const tsHeader = req.headers.get('x-betterway-timestamp')?.trim();
      if (tsHeader) {
        const tsNum = Number(tsHeader);
        const tsMs = Number.isFinite(tsNum) ? (tsNum < 1e12 ? tsNum * 1000 : tsNum) : Date.parse(tsHeader);
        if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60_000) {
          return NextResponse.json({ error: 'Stale or invalid Hikvision timestamp header' }, { status: 401 });
        }
      }
      if (!verifyHikvisionSignature(rawText, sig)) {
        return NextResponse.json({ error: 'Invalid Hikvision HMAC signature' }, { status: 401 });
      }
    } else {
      const session = await getCurrentSessionUser();
      if (!session || (session.role !== 'OWNER' && session.role !== 'OFFICE_ADMIN' && session.role !== 'HR_MANAGER')) {
        return NextResponse.json({ error: 'Signed Hikvision header or Owner/HR session required' }, { status: 401 });
      }
    }

    const body = JSON.parse(rawText || '{}');
    const rawEvents = Array.isArray(body.events) ? body.events : [body];
    if (rawEvents.length > 100) {
      return NextResponse.json({ error: 'Maximum 100 Hikvision events per webhook batch.' }, { status: 400 });
    }
    const events = rawEvents;
    const nowMs = Date.now();
    const results = [];
    for (const ev of events) {
      const rawTime = String(ev.eventTime || new Date().toISOString());
      const parsedMs = Date.parse(rawTime);
      if (!Number.isFinite(parsedMs) || parsedMs > nowMs + 10 * 60_000 || parsedMs < nowMs - 30 * 86_400_000) {
        return NextResponse.json({ error: 'Hikvision eventTime is outside the valid attendance window.' }, { status: 400 });
      }
      const res = await processHikvisionDoorEvent({
        employeeNoString: String(ev.employeeNoString || ev.empCode || ''),
        eventTime: rawTime,
        deviceSerial: String(ev.deviceSerial || 'DS-K1T342MFX-OUDMETHA'),
        readerDirection: ev.readerDirection,
        verifyMode: ev.verifyMode || 'fingerprint',
      });
      results.push(res);
    }

    return NextResponse.json({ ok: true, count: results.length, results }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Hikvision event error' }, { status: 400 });
  }
}
