import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from './api';
import { esc, shareLetterheadPdf } from './files';
import { invoiceTotals, lineAmount, type Invoice, type OfficeCollection, type OfficeNote } from './shared/office';

/* Office desk records (notes, alerts, alarms, invoices) share the web OS API: /api/v1/office/<collection>. */

export const saveOffice = <T>(collection: OfficeCollection, record: T) =>
  api<{ record: T }>(`/office/${collection}`, { method: 'POST', body: { record } }).then((d) => d.record);

export const deleteOffice = (collection: OfficeCollection, id: string) =>
  api<{ ok: boolean }>(`/office/${collection}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });

export const actOffice = <T>(collection: OfficeCollection, id: string, action: 'acknowledge' | 'dismiss' | 'done', extra: { response?: string; day?: string } = {}) =>
  api<{ record: T }>(`/office/${collection}`, { method: 'PATCH', body: { id, action, ...extra } }).then((d) => d.record);

const ALARM_PREFIX = 'bw-alarm-';

/** Alarm times are Dubai local time ("YYYY-MM-DDTHH:mm"); Dubai is UTC+4 all year. */
export function alarmDate(alarmAt: string): Date {
  return new Date(`${alarmAt}:00+04:00`);
}

/**
 * Mirrors the user's alarms as local phone notifications, so they ring even when the app is closed.
 * Re-run whenever the notes list changes; it replaces every alarm it scheduled before.
 */
export async function syncAlarmNotifications(notes: OfficeNote[], userId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) {
    const asked = await Notifications.requestPermissionsAsync();
    if (!asked.granted) return;
  }
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith(ALARM_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  const now = Date.now();
  for (const n of notes) {
    if (n.kind !== 'alarm' || n.done || !n.alarmAt) continue;
    if (!n.repeatDaily && n.dismissedBy.includes(userId)) continue;
    const when = alarmDate(n.alarmAt);
    if (Number.isNaN(when.getTime())) continue;
    const content = { title: `⏰ ${n.title}`, body: n.body || `From ${n.createdByName}`, sound: true, data: { url: '/office/notes' } };
    if (n.repeatDaily) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${ALARM_PREFIX}${n.id}`,
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: when.getHours(), minute: when.getMinutes() },
      });
    } else if (when.getTime() > now) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${ALARM_PREFIX}${n.id}`,
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
    }
  }
}

const money = (n: number, cur: string) => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Tax invoice on the Betterway letterhead, shared as a PDF (same layout rules as the web invoice). */
export async function shareInvoicePdf(inv: Invoice) {
  const t = invoiceTotals(inv.lines);
  const party = (label: string, p: Invoice['client']) =>
    `<div><div class="lbl">${label}</div><b>${esc(p.company || p.name || '—')}</b>${p.company && p.name ? `<br/>${esc(p.name)}` : ''}${p.address ? `<br/>${esc(p.address)}` : ''}${
      p.contactPerson ? `<br/>Attn: ${esc(p.contactPerson)}` : ''
    }${[p.phone, p.email].filter(Boolean).length ? `<br/>${esc([p.phone, p.email].filter(Boolean).join(' · '))}` : ''}${p.trn ? `<br/><b>TRN: ${esc(p.trn)}</b>` : ''}</div>`;
  const bank = (label: string, b: Invoice['payTo']) => {
    const rows = [
      ['Account name', b.accountName],
      ['Bank', [b.bankName, b.branch].filter(Boolean).join(', ')],
      ['Account no.', b.accountNumber],
      ['IBAN', b.iban],
      ['SWIFT / BIC', b.swift],
      ['IFSC', b.ifsc],
    ].filter(([, v]) => v);
    return rows.length ? `<div><div class="lbl">${label}</div><table>${rows.map(([k, v]) => `<tr><td class="k">${k}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table></div>` : '';
  };
  const body = `
    <div class="meta2"><b>${esc(inv.kind)}</b> · No. <b>${esc(inv.number)}</b> · Date ${esc(inv.issueDate)} · Due ${esc(inv.dueDate)}${inv.status !== 'Draft' ? ` · ${esc(inv.status)}` : ''}</div>
    <div class="two">${party('From', inv.seller)}${party('Bill to', inv.client)}</div>
    <table class="lines"><tr><th>#</th><th>Description</th><th>Qty</th><th>Rate</th><th>Taxable</th><th>VAT %</th><th>VAT</th><th>Total</th></tr>
    ${inv.lines
      .map((l, i) => {
        const a = lineAmount(l);
        const v = Math.round(a * l.vatPct) / 100;
        return `<tr><td>${i + 1}</td><td>${esc(l.description || '—')}</td><td class="n">${l.qty}</td><td class="n">${l.rate.toFixed(2)}</td><td class="n">${a.toFixed(2)}</td><td class="n">${l.vatPct}%</td><td class="n">${v.toFixed(2)}</td><td class="n"><b>${(a + v).toFixed(2)}</b></td></tr>`;
      })
      .join('')}</table>
    <table class="tot"><tr><td>Total excl. VAT</td><td class="n">${money(t.subtotal, inv.currency)}</td></tr><tr><td>VAT</td><td class="n">${money(t.vat, inv.currency)}</td></tr><tr class="big"><td>Total payable</td><td class="n">${money(t.total, inv.currency)}</td></tr></table>
    <div class="two">${bank('Please pay to', inv.payTo)}${bank('Client / party account', inv.clientBank)}</div>
    ${inv.notes ? `<p><b>Notes:</b> ${esc(inv.notes)}</p>` : ''}${inv.terms ? `<p><b>Terms:</b> ${esc(inv.terms)}</p>` : ''}
    ${inv.kind === 'Tax Invoice' ? '<p class="small">Tax invoice issued under UAE Federal Decree-Law No. 8 of 2017 on Value Added Tax.</p>' : ''}`;
  await shareLetterheadPdf(`${inv.kind} ${inv.number}`, body, {
    extraCss: `.lbl{font-size:8pt;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#1d7347;margin-bottom:2px}
      .meta2{font-size:10pt;margin-bottom:12px}.two{display:flex;gap:24px;margin:12px 0;font-size:10pt;line-height:1.5}.two>div{flex:1}
      table{border-collapse:collapse;font-size:9.5pt}.lines{width:100%;margin-top:8px}.lines th{background:#0d3520;color:#fff;text-align:left;padding:5px}
      .lines td{border-bottom:1px solid #e3e7e4;padding:5px;vertical-align:top}.n{text-align:right;white-space:nowrap}
      .tot{margin:10px 0 0 auto;min-width:240px}.tot td{padding:4px 6px}.tot .big td{background:#e3efe7;font-weight:800;color:#0d3520;font-size:11pt}
      .k{color:#646d67;padding-right:10px}.small{font-size:8.5pt;color:#646d67}`,
  });
}
