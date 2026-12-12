import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getAuthToken, nativeClientHeaders } from './api';
import { getActiveApiBaseUrl } from './config';

/** Download an authenticated /api/v1 file and open the share sheet. */
export async function downloadAndShare(path: string, filename: string, mimeType: string) {
  const dir = new Directory(Paths.cache, 'downloads');
  if (!dir.exists) dir.create();
  const name = (filename || 'document').replace(/[/\\:*?"<>|\r\n]+/g, '_').replace(/^\.+/, '').slice(0, 120) || 'document';
  const target = new File(dir, name);
  if (target.exists) target.delete();
  const token = getAuthToken();
  const file = await File.downloadFileAsync(`${getActiveApiBaseUrl()}/api/v1${path}`, target, {
    headers: { ...nativeClientHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}
