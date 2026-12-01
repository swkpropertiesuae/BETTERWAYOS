import { Platform } from 'react-native';

import { API_BASE_URL } from './config';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export const getAuthToken = () => authToken;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

const REQUEST_TIMEOUT_MS = 20_000;

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  init.signal?.addEventListener('abort', onParentAbort);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: {
        Accept: 'application/json',
        'X-BW-Client': 'native',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', onParentAbort);
    if (init.signal?.aborted) throw err;
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError('Request timed out. Check your connection and try again.', 0);
    }
    throw new ApiError('No connection. Check your internet and try again.', 0);
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', onParentAbort);
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export interface PickedMobileFile {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
  /** Web File object returned by expo-document-picker on web builds. */
  file?: File;
}

export interface UploadedAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  url: string;
}

/**
 * Upload one or more files of any safe format (PDF, images, Office docs, audio, video, ZIP, etc.)
 * to `/api/v1/attachments` using the authenticated Bearer session.
 */
export async function uploadAttachments(
  scope: string,
  entityId: string,
  files: PickedMobileFile[],
): Promise<UploadedAttachment[]> {
  if (!files.length) return [];
  const form = new FormData();
  form.append('scope', scope);
  form.append('entityId', entityId);
  for (const f of files) {
    if (Platform.OS === 'web' && f.file) {
      form.append('file', f.file, f.name);
    } else {
      form.append('file', {
        uri: f.uri,
        name: f.name || 'attachment',
        type: f.mimeType || 'application/octet-stream',
      } as unknown as Blob);
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/attachments`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-BW-Client': 'native',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: form,
    });
  } catch {
    throw new ApiError('Could not upload files. Check your internet connection.', 0);
  }

  const data = (await res.json().catch(() => ({}))) as { attachments?: UploadedAttachment[]; error?: string };
  if (!res.ok) {
    if (res.status === 401 && authToken) onUnauthorized?.();
    throw new ApiError(data?.error || `Upload failed (${res.status})`, res.status);
  }
  return data.attachments ?? [];
}
