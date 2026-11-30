'use client';
// After approval: the record, the deposit if one is due, and what happens next.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { contractPathFor } from '../../lib/constants';
import { isSigned, longDate } from '../../lib/estimateModel';
import PaymentFlow from '../PaymentFlow';
import { Notice } from './ApprovePanel';
import { money } from './parts';

const day = value => longDate(String(value || '').slice(0, 10));

export function ApprovedNotice({ approval }) {
  if (!approval) return null;
  return (
    <div className="cx-notice cx-notice-ok" role="status">
      <strong>Approved</strong> on {day(approval.approved_at)} by {approval.signature?.name} for {money(approval.total)}. <a className="cx-link" href="#next">See what happens next</a>
    </div>
  );
}

function Deposit({ approval, isAdmin }) {
  const [invoice, setInvoice] = useState(null);
  const [sent, setSent] = useState(false);
  const id = approval.deposit_invoice_id;
  const load = useCallback(async () => {
    if (!id) return;
    const { data } = await supabase.from('invoices').select('*').eq('id', id).maybeSingle();
    setInvoice(data || null);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!(Number(approval.deposit_amount) > 0)) return null;
  const paid = invoice?.status === 'paid';
  // Drafted at signing and not yet sent by the office.
  const unsent = invoice?.status === 'not_sent';
  return (
    <li>
      <strong>{paid ? 'Deposit received' : unsent ? `Deposit of ${money(approval.deposit_amount)}` : `Pay your deposit of ${money(approval.deposit_amount)}`}</strong>
      {paid && <span>Thank you. Your receipt is in your portal.</span>}
      {unsent && <span>We will send your deposit invoice shortly.</span>}
      {!paid && sent && <span>Your payment is on its way. Bank transfers take a few business days to clear. We email a receipt when it does.</span>}
      {!paid && !sent && !unsent && invoice && !isAdmin && (
        <span className="cx-pay"><PaymentFlow jobId={approval.job_id} invoiceId={invoice.id} amountDue={Number(invoice.amount)} createdBy="customer" label="Deposit" onSuccess={() => { setSent(true); load(); }} /></span>
      )}
      {!paid && !sent && !invoice && <span>We will send your deposit invoice shortly.</span>}
    </li>
  );
}

export default function Approved({ job, approval, isAdmin }) {
  const signed = isSigned(job);
  return (
    <>
      <p className="cx-lead">What happens next</p>
      <ol className="cx-steps">
        <li><strong>Estimate approved</strong><span>{day(approval.approved_at)}</span></li>
        <Deposit approval={approval} isAdmin={isAdmin} />
        {job.contract_source === 'client' ? (
          <li><strong>{signed ? 'Contract signed' : 'Your contract'}</strong><span>{signed ? 'You are all set.' : 'We are working from your contract.'}</span></li>
        ) : <li>
          <strong>{signed ? 'Contract signed' : 'Sign your contract'}</strong>
          <span>{signed ? 'You are all set.' : 'Your project is not reserved until the contract is signed.'}</span>
          <span><Link href={contractPathFor(job)} className={`cx-btn${signed ? '' : ' cx-btn-primary'}`}>{signed ? 'View contract' : 'Sign the contract'}</Link></span>
        </li>}
        <li><strong>We confirm your start date</strong><span>Updates and your schedule appear in your portal.</span></li>
      </ol>
      <details className="cx-more">
        <summary>Your approval record</summary>
        {approval.signature?.signature && <img className="cx-signature" src={approval.signature.signature} alt={`Signature of ${approval.signature.name}`} />}
        <p>{approval.signature?.name}, {day(approval.approved_at)}. Total {money(approval.total)}.</p>
        <Notice />
      </details>
    </>
  );
}
