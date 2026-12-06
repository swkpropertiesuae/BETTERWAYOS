import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

/**
 * Self-hosted LiveKit (SFU) for call media: every phone sends one stream to the server instead of one
 * per person, and LiveKit's built-in TURN gets calls through strict office/hotel Wi-Fi.
 * Env: LIVEKIT_URL (wss://…), LIVEKIT_API_KEY, LIVEKIT_API_SECRET — see deploy/livekit.
 */
function env() {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  return url && key && secret ? { url, key, secret } : null;
}

export const livekitConfigured = () => !!env();

/** A short-lived token that lets this member into this call's room only. */
export async function livekitJoin(roomId: string, user: { id: string; name: string }): Promise<{ url: string; token: string } | null> {
  const e = env();
  if (!e) return null;
  const at = new AccessToken(e.key, e.secret, { identity: user.id, name: user.name, ttl: '6h' });
  at.addGrant({ room: roomId, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: e.url, token: await at.toJwt() };
}

/** How many people are connected to the room right now, or null when that cannot be checked. */
export async function livekitParticipantCount(roomId: string): Promise<number | null> {
  const e = env();
  if (!e) return null;
  try {
    const rooms = new RoomServiceClient(e.url.replace(/^ws/, 'http'), e.key, e.secret);
    return (await rooms.listParticipants(roomId)).length;
  } catch {
    return null; // room not created yet / server unreachable: never end a call on a failed check
  }
}

/** Ends the room for everyone (the call record already says it is over). */
export async function livekitCloseRoom(roomId: string): Promise<void> {
  const e = env();
  if (!e) return;
  await new RoomServiceClient(e.url.replace(/^ws/, 'http'), e.key, e.secret).deleteRoom(roomId).catch(() => undefined);
}
