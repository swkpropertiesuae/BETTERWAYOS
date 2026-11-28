import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/auth/session';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { createOwnerApproval, logAudit } from '@/lib/auth/approvals';
import { generatePintAeXml, validateCorporateAccountChannel } from '@/lib/compliance/statutory';
import { clampString, sanitizeHeaderFileName } from '@/lib/security/guards';

export async function GET(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Accounts restricted to Owners & Office Admin' }, { status: 403 });
  }

  const url = new URL(req.url);
  const pintInvoiceId = url.searchParams.get('pintInvoiceId');
  const db = await getSupabaseAdmin();

  if (pintInvoiceId) {
    const { data: inv } = await db.from('invoices').select('*').eq('id', pintInvoiceId).single();
    if (!inv) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    const xml = generatePintAeXml({
      invoiceNo: inv.invoice_no,
      issueDate: String(inv.created_at).slice(0, 10),
      sellerName: 'Betterway Mortgages LLC',
      sellerTrn: '100000000000003',
      buyerName: inv.counterparty_name,
      subtotalAed: Number(inv.subtotal_aed),
      vatAmountAed: Number(inv.vat_amount_aed),
      totalAed: Number(inv.total_aed),
    });
    const safeInvFile = sanitizeHeaderFileName(`${inv.invoice_no}-PINT-AE.xml`, 'invoice-PINT-AE.xml');
    return new NextResponse(xml, {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeInvFile}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const [invRes, expRes, payRes, glRes, coaRes, brokersRes] = await Promise.all([
    db.from('invoices').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('expenses').select('*').order('expense_date', { ascending: false }).limit(100),
    db.from('payout_requests').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('journal_entries').select('*').order('created_at', { ascending: false }).limit(100),
    db.from('chart_of_accounts').select('code,name,account_type').order('code', { ascending: true }),
    db.from('rera_brokers').select('*'),
  ]);

  const invoices = invRes.data ?? [];
  const activeInvoices = invoices.filter((i) => !['Cancelled', 'Void'].includes(String(i.status || '')));
  const expenses = expRes.data ?? [];
  const revenue = activeInvoices.reduce((s, i) => s + Number(i.subtotal_aed || 0), 0);
  const outputVat = activeInvoices.reduce((s, i) => s + Number(i.vat_amount_aed || 0), 0);
  const totalExp = expenses.reduce((s, e) => s + Number(e.amount_aed || 0), 0);
  const inputVat = expenses.reduce((s, e) => s + Number(e.vat_aed || 0), 0);

  return NextResponse.json({
    summary: {
      revenueAed: revenue,
      expensesAed: totalExp,
      netProfitAed: revenue - totalExp,
      outputVatAed: outputVat,
      inputVatAed: inputVat,
      netVatPayableAed: outputVat - inputVat,
    },
    invoices,
    expenses,
    payouts: payRes.data ?? [],
    journalEntries: glRes.data ?? [],
    coa: coaRes.data ?? [],
    brokers: brokersRes.data ?? [],
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();
  if ('error' in auth) return auth.error;
  if (auth.user.role !== 'OWNER' && auth.user.role !== 'OFFICE_ADMIN') {
    return NextResponse.json({ error: 'Accounts write restricted to Owners & Office Admin' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const db = await getSupabaseAdmin();

    if (body.kind === 'payout') {
      const amountAed = Number(body.amountAed);
      if (!Number.isFinite(amountAed) || amountAed <= 0) {
        return NextResponse.json({ error: 'Payout amountAed must be a positive number.' }, { status: 400 });
      }
      if (!body.brokerId) {
        return NextResponse.json(
          { error: 'CORPORATE_ACCOUNT_GUARD: Select a registered RERA Partner Brokerage verified in Master Log before initiating payout.' },
          { status: 400 },
        );
      }
      const { data: broker } = await db
        .from('rera_brokers')
        .select('id,agency_name,orn_number,corporate_iban,corporate_bank_verified,bank_name')
        .eq('id', body.brokerId)
        .maybeSingle();
      if (!broker) {
        return NextResponse.json({ error: 'CORPORATE_ACCOUNT_GUARD: Registered RERA Partner Brokerage not found.' }, { status: 400 });
      }
      const submittedIban = String(body.destinationIban || '').replace(/\s+/g, '').toUpperCase();
      const brokerIban = String(broker.corporate_iban || '').replace(/\s+/g, '').toUpperCase();
      if (!brokerIban || submittedIban !== brokerIban) {
        return NextResponse.json(
          { error: 'CORPORATE_ACCOUNT_GUARD: Destination IBAN must match the verified corporate IBAN registered on the RERA Brokerage master record.' },
          { status: 400 },
        );
      }

      // Server-derived verification flags ONLY — never trust client-supplied ornVerified / bankLetterVerified booleans!
      validateCorporateAccountChannel({
        payeeAccountType: String(body.payeeAccountType || 'CORPORATE'),
        destinationIban: brokerIban,
        channelNote: String(body.channelNote || ''),
        ornVerified: Boolean(broker.orn_number && String(broker.orn_number).trim().length >= 3),
        bankLetterVerified: Boolean(broker.corporate_bank_verified),
      });

      const code = `PAY-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const { data: payout, error } = await db
        .from('payout_requests')
        .insert({
          payout_code: code,
          broker_id: broker.id,
          payee_name: broker.agency_name,
          payee_account_type: 'CORPORATE',
          destination_iban: brokerIban,
          bank_name: broker.bank_name || body.bankName || '',
          amount_aed: amountAed,
          vat_aed: Number(((amountAed * 5) / 100).toFixed(2)),
          orn_verified: true,
          bank_letter_verified: true,
          requested_by: auth.user.id,
          status: 'PENDING_DUAL_APPROVAL',
        })
        .select('*')
        .single();
      if (error || !payout) throw new Error(error?.message || 'Payout failed');

      const approval = await createOwnerApproval({
        approvalKind: 'PAYOUT_RELEASE',
        referenceTable: 'payout_requests',
        referenceId: payout.id,
        title: `Payout ${code} · ${broker.agency_name} (${amountAed.toLocaleString()} AED)`,
        summary: `Verified ORN ${broker.orn_number} Corporate IBAN ${brokerIban}. Requires 2-of-2 Owner sign-off (Warda + Shabib).`,
        amountAed,
        requestedBy: auth.user.id,
      });
      await db.from('payout_requests').update({ approval_id: approval.id }).eq('id', payout.id);
      await logAudit(auth.user, 'payout_requests', payout.id, 'PAYOUT_REQUESTED', { code, amountAed, brokerId: broker.id });
      return NextResponse.json({ ok: true, payout, approval }, { status: 201 });
    }

    if (body.kind === 'expense') {
      const amt = Number(body.amountAed);
      if (!Number.isFinite(amt) || amt <= 0) {
        return NextResponse.json({ error: 'Expense amountAed must be a positive number.' }, { status: 400 });
      }
      const vat = body.vatApplicable === false ? 0 : Number(((amt * 5) / 100).toFixed(2));
      const { data: exp, error } = await db
        .from('expenses')
        .insert({
          vendor_name: clampString(body.vendorName, 160),
          account_code: clampString(body.accountCode || '5200', 20),
          description: clampString(body.description, 500),
          amount_aed: amt,
          vat_aed: vat,
          payment_channel: 'Betterway Mortgages LLC Corporate Bank Account (AED)',
          created_by: auth.user.id,
        })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await logAudit(auth.user, 'expenses', exp.id, 'EXPENSE_RECORDED', { amountAed: amt, vatAed: vat });
      return NextResponse.json({ ok: true, expense: exp }, { status: 201 });
    }

    // Standard Bank DSA / Advisory Invoice (strictly whitelisted Betterway Corporate IBAN)
    const subtotal = Number(body.subtotalAed);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return NextResponse.json({ error: 'Invoice subtotalAed must be a positive number.' }, { status: 400 });
    }
    const vatAmount = Number(((subtotal * 5) / 100).toFixed(2));
    const total = Number((subtotal + vatAmount).toFixed(2));
    const invoiceNo = `BW-INV-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const { data: ibanSetting } = await db.from('app_settings').select('value').eq('key', 'corporate_ibans').maybeSingle();
    const whitelistedIbans = (
      ((ibanSetting?.value as { whitelisted?: string[] } | undefined)?.whitelisted ?? ['AE460260001015889900101'])
        .map((s) => String(s).replace(/\s+/g, '').toUpperCase())
    );
    const requestedIban = String(body.receivingCorporateIban || whitelistedIbans[0] || 'AE460260001015889900101')
      .replace(/\s+/g, '')
      .toUpperCase();
    if (!whitelistedIbans.includes(requestedIban)) {
      return NextResponse.json(
        { error: 'CORPORATE_ACCOUNT_GUARD: Receiving IBAN must match a whitelisted Betterway Mortgages LLC corporate bank account.' },
        { status: 400 },
      );
    }
    validateCorporateAccountChannel({
      payeeAccountType: 'CORPORATE',
      destinationIban: requestedIban,
      channelNote: 'Betterway Corporate Bank Account',
      ornVerified: true,
      bankLetterVerified: true,
    });

    const { data: inv, error } = await db
      .from('invoices')
      .insert({
        invoice_no: invoiceNo,
        invoice_type: clampString(body.invoiceType || 'BANK_DSA', 40),
        counterparty_name: clampString(body.counterpartyName, 160),
        counterparty_trn: clampString(body.counterpartyTrn, 40),
        subtotal_aed: subtotal,
        vat_rate_pct: 5,
        vat_amount_aed: vatAmount,
        total_aed: total,
        receiving_corporate_iban: requestedIban,
        payment_term: clampString(body.paymentTerm || 'Net 30', 40),
        created_by: auth.user.id,
      })
      .select('*')
      .single();
    if (error || !inv) throw new Error(error?.message || 'Invoice create failed');

    await db.from('journal_entries').insert({
      entry_no: `JE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      description: `Invoice ${invoiceNo} — ${clampString(body.counterpartyName, 120)}`,
      debit_account_code: '1100',
      credit_account_code: '4000',
      amount_aed: total,
      vat_code: 'STD-5',
      vat_amount_aed: vatAmount,
      corporate_account_ref: requestedIban,
      created_by: auth.user.id,
    });

    await logAudit(auth.user, 'invoices', inv.id, 'INVOICE_ISSUED', { invoiceNo, totalAed: total });
    return NextResponse.json({ ok: true, invoice: inv }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Accounting error' }, { status: 400 });
  }
}
