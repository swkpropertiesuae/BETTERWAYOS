import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { getAuthToken } from './api';
import { API_BASE_URL } from './config';

/** Download an authenticated /api/v1 file (Excel etc.) and open the share sheet. */
export async function downloadAndShare(path: string, filename: string, mimeType: string) {
  const dir = new Directory(Paths.cache, 'downloads');
  if (!dir.exists) dir.create();
  const target = new File(dir, filename);
  if (target.exists) target.delete();
  const token = getAuthToken();
  const file = await File.downloadFileAsync(`${API_BASE_URL}/api/v1${path}`, target, {
    headers: { 'X-BW-Client': 'native', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Branded PDF from plain text (letters, translations) via the OS print engine, then share. */
export async function shareTextAsPdf(title: string, body: string, rtl = false) {
  const html = `<html><head><meta charset="utf-8"/><style>
    body{font-family:-apple-system,Roboto,'Noto Naskh Arabic',sans-serif;color:#0b1320;padding:36px;${rtl ? 'direction:rtl;' : ''}}
    .bar{height:6px;background:linear-gradient(90deg,#0e6954,#d7b158);margin:-36px -36px 24px}
    h1{font-size:20px;margin:0 0 4px} .meta{color:#5b6676;font-size:11px;margin-bottom:20px}
    p{white-space:pre-wrap;line-height:1.55;font-size:13px}
    .foot{position:fixed;bottom:24px;left:36px;right:36px;font-size:9px;color:#8a94a3;border-top:1px solid #e3e7ee;padding-top:6px}
  </style></head><body><div class="bar"></div><h1>${esc(title)}</h1>
  <div class="meta">Betterway Mortgage Broker L.L.C · ${new Date().toLocaleDateString('en-GB')}</div>
  <p>${esc(body)}</p><div class="foot">Betterway Mortgages · Office 603, B1, Umm Hurair 2, Dubai · DET 1193921</div></body></html>`;
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}

/** Multi-page camera scan → one PDF (each image is a full page). */
export async function sharePhotosAsPdf(title: string, base64Jpegs: string[]) {
  const pages = base64Jpegs
    .map((b) => `<div style="page-break-after:always;text-align:center"><img src="data:image/jpeg;base64,${b}" style="max-width:100%;max-height:100vh"/></div>`)
    .join('');
  const { uri } = await Print.printToFileAsync({ html: `<html><body style="margin:0">${pages}</body></html>` });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: title });
}
