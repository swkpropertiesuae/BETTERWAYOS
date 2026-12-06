import crypto from 'node:crypto';
import { timingSafeStringEqual } from '@/lib/security/guards';

/**
 * Verifies the `x-betterway-signature: sha256=<hex>` header the public website adds to every server-to-server call
 * (BW_INTAKE_HMAC_SECRET is shared by both apps). Fails closed in production when the secret is missing.
 */
export function verifyWebsiteSignature(
  rawBody: string,
  signatureHeader: string | null,
): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.BW_INTAKE_HMAC_SECRET?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      return { ok: false, status: 503, error: 'INTAKE_UNCONFIGURED: Webhook signing secret not provisioned.' };
    }
    return { ok: true };
  }
  if (!signatureHeader) return { ok: false, status: 401, error: 'Missing x-betterway-signature HMAC header' };
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  if (!timingSafeStringEqual(signatureHeader, expected)) return { ok: false, status: 401, error: 'Invalid HMAC signature' };
  return { ok: true };
}
