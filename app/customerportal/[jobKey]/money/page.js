'use client';
// Portal v3 Money: paid so far, what is due now with one clear Pay action,
// the plan, changes to the price, and receipts. Pay uses the existing
// PaymentFlow, which already offers bank transfer (no fee) first and shows the
// card fee as a line.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { moneySummary } from '../../../../lib/portalMoney';
import { signedMoney, formatMoney } from '../../../../lib/billing';
import PortalShell from '../../../../components/portal/PortalShell';
import PaymentFlow from '../../../../components/PaymentFlow';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function MoneyPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [data, setData] = useState(null);
  const [flash, setFlash] = useState('');

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/invoices'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/money`); }, [loaded, flag, job, jobs, router]);

  useEffect(() => {
    if (!job?.job_id) return undefined;
    let live = true;
    const id = job.job_id;
    const load = () => Promise.all([
      supabase.from('invoices').select('id, description, amount, status, paid_at, sent_at').eq('job_id', id).order('created_at'),
      supabase.from('change_orders').select('id, amount, description, sent_at, declined_at, approved_at, co_signatures, is_mandatory, co_date').eq('job_id', id).not('sent_at', 'is', null).order('created_at'),
    ]).then(([inv, co]) => { if (live) setData({ invoices: inv.data || [], changeOrders: co.data || [] }); });
    load();
    const channel = supabase.channel(`portal-money-${id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `job_id=eq.${id}` }, load).subscribe();
    return () => { live = false; supabase.removeChannel(channel); };
  }, [job?.job_id]);

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null) return <PortalShell><p className="pt-center" role="status">Opening your money page…</p></PortalShell>;
  if (flag === false) return null;
  if (!job || !data) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your money page…</p></PortalShell>;

  const s = moneySummary({ job, invoices: data.invoices, changeOrders: data.changeOrders });
  const coHref = c => `/jobs/${job.job_id}/change-orders/${c.id}`;
  const onPaid = status => {
    setFlash(status === 'succeeded' ? 'Payment received. Thank you!' : 'Your payment is processing. We will update this once it clears.');
    setTimeout(() => setFlash(''), 7000);
  };

  return (
    <PortalShell jobs={jobs} job={job} active="money" badges={{ money: s.due.length || s.waitingChanges.length ? 1 : 0 }}>
      <p className="pt-kicker">Money</p>
      <h1 className="pt-headline">{s.dueNow > 0 ? `${formatMoney(s.dueNow)} due now.` : s.paid > 0 && s.paid >= s.contractTotal ? 'Paid in full.' : 'Nothing due right now.'}</h1>
      <p className="pt-sub">Paid so far <strong className="pt-mono">{formatMoney(s.paid)}</strong> of <strong className="pt-mono">{formatMoney(s.contractTotal)}</strong> · {s.percentPaid}% paid</p>
      <div className="pt-bar" role="img" aria-label={`${s.percentPaid} percent paid`}><span style={{ width: `${s.percentPaid}%` }} /></div>
      {flash && <div className="pt-banner" role="status">{flash}</div>}

      {s.waitingChanges.length > 0 && (
        <section className={`pt-need${s.waitingChanges.some(c => c.is_mandatory) ? ' is-required' : ''}`}>
          <p className="pt-eyebrow">{s.waitingChanges.some(c => c.is_mandatory) ? 'Required to continue' : 'Needs you'}</p>
          <h2>{s.waitingChanges.length === 1 ? 'A change to review' : `${s.waitingChanges.length} changes to review`}</h2>
          {s.waitingChanges.map(c => (
            <p key={c.id}><a className="pt-go" href={coHref(c)}>Review {signedMoney(Number(c.amount) || 0)} change</a></p>
          ))}
        </section>
      )}

      <section aria-labelledby="due-h">
        <h2 id="due-h" className="pt-h2">Due now</h2>
        {s.due.length === 0 ? <p className="pt-quiet">Nothing is due. When we send an invoice you will get an email, and it will show up here.</p> : s.due.map(d => (
          <div key={d.id || 'single'} className="pt-due">
            <div className="pt-row"><span>{d.label}</span><span className="pt-mono">{formatMoney(d.amount)}</span></div>
            <p className="pt-sub">Pay by bank transfer with no fee, or by card. The card fee is shown before you pay.</p>
            <PaymentFlow jobId={job.job_id} invoiceId={d.id} amountDue={d.amount} createdBy="customer" onSuccess={onPaid} />
            <p><a href={d.kind === 'single' ? `/jobs/${job.job_id}/invoice` : `/jobs/${job.job_id}/invoices/${d.id}`}>View the invoice</a></p>
          </div>
        ))}
      </section>

      <section aria-labelledby="plan-h">
        <h2 id="plan-h" className="pt-h2">Your payment plan</h2>
        {s.draws.length === 0 ? <p className="pt-quiet">Your payment plan will show here once the first invoice is sent.</p> : (
          <ul className="pt-ledger">
            {s.draws.map(d => <li key={d.id || 'single'}><span>{d.label} <em>{d.status === 'paid' ? 'Paid' : 'Due'}</em></span><span className="pt-mono">{formatMoney(d.amount)}</span></li>)}
            <li className="pt-ledger-total"><span>Project total</span><span className="pt-mono">{formatMoney(s.contractTotal)}</span></li>
          </ul>
        )}
      </section>

      {data.changeOrders.length > 0 && (
        <section aria-labelledby="co-h">
          <h2 id="co-h" className="pt-h2">Changes to your price</h2>
          <ul className="pt-ledger">
            {data.changeOrders.map(c => {
              const state = c.declined_at ? 'Declined' : c.approved_at || c.co_signatures?.owner?.signature ? 'Approved' : 'Needs review';
              return <li key={c.id}><span><a href={coHref(c)}>{c.description || 'Change'}</a> <em>{state}</em></span><span className="pt-mono">{signedMoney(Number(c.amount) || 0)}</span></li>;
            })}
          </ul>
        </section>
      )}

      {s.receipts.length > 0 && (
        <section aria-labelledby="rc-h">
          <h2 id="rc-h" className="pt-h2">Receipts</h2>
          <ul className="pt-ledger">
            {s.receipts.map(d => <li key={d.id || 'single'}><span>{d.label}</span><a href={d.kind === 'single' ? `/jobs/${job.job_id}/invoice` : `/jobs/${job.job_id}/invoices/${d.id}`}>View</a></li>)}
          </ul>
        </section>
      )}
      <p><button type="button" className="cx-btn cx-btn-small" onClick={() => window.print()}>Print this page</button></p>
    </PortalShell>
  );
}
