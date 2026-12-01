'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { contractPathFor } from '../lib/constants';
import { fmtMoneyLoose as fmtMoney } from '../lib/format';
import { timelineExtras } from '../lib/portalTimeline';

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date((v || '').length === 10 ? v + 'T00:00:00' : v);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}
function badgeLabel(e) {
  if (e.upcoming) return 'Coming up';
  if (e.kind === 'invoice') return 'Payment due';
  return e.needsAction ? 'Action needed' : 'New';
}
function variantClass(e) {
  if (e.kind === 'invoice') return 'portal-feed-item-invoice';
  return e.needsAction ? 'portal-feed-item-action' : '';
}

export default function PortalFeed({ job }) {
  const [updates, setUpdates] = useState([]);
  const [selections, setSelections] = useState([]);
  const [changeOrders, setChangeOrders] = useState([]);
  const [draws, setDraws] = useState([]);
  const [extras, setExtras] = useState({ approval: null, payments: [], punchItems: [], warranty: null });

  useEffect(() => {
    if (!job?.id) return;
    const loadUpdates = () =>
      supabase.from('job_updates').select('*').eq('job_id', job.id).eq('is_internal', false).not('sent_at', 'is', null)
        .order('sent_at', { ascending: false }).then(({ data }) => { if (data) setUpdates(data); });
    const loadSelections = () =>
      supabase.from('material_selections').select('*').eq('job_id', job.id).not('sent_at', 'is', null)
        .order('sent_at', { ascending: false }).then(({ data }) => { if (data) setSelections(data); });
    const loadChangeOrders = () =>
      supabase.from('change_orders').select('*').eq('job_id', job.id).not('sent_at', 'is', null)
        .order('sent_at', { ascending: false }).then(({ data }) => { if (data) setChangeOrders(data); });
    const loadDraws = () =>
      supabase.from('invoices').select('*').eq('job_id', job.id).neq('status', 'not_sent')
        .order('created_at', { ascending: false }).then(({ data }) => { if (data) setDraws(data); });

    // Each of these stays empty if its table cannot be read.
    const loadExtras = () => Promise.all([
      supabase.from('estimate_approvals').select('approved_at').eq('job_id', job.id).eq('status', 'active').maybeSingle(),
      supabase.from('payments').select('*').eq('job_id', job.id),
      supabase.from('punch_items').select('*').eq('job_id', job.id).eq('customer_visible', true),
      supabase.from('warranties').select('*').eq('job_id', job.id).maybeSingle(),
    ]).then(([a, p, i, w]) => setExtras({ approval: a.data || null, payments: p.data || [], punchItems: i.data || [], warranty: w.data || null }));

    loadUpdates(); loadSelections(); loadChangeOrders(); loadDraws(); loadExtras();
    const channel = supabase.channel(`portal-feed-${job.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_updates', filter: `job_id=eq.${job.id}` }, loadUpdates)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'material_selections', filter: `job_id=eq.${job.id}` }, loadSelections)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'change_orders', filter: `job_id=eq.${job.id}` }, loadChangeOrders)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `job_id=eq.${job.id}` }, () => { loadDraws(); loadExtras(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'punch_items', filter: `job_id=eq.${job.id}` }, loadExtras)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [job?.id]);

  if (!job) return null;

  // Each entry's "new" state now comes from whether THAT document has been
  // opened (viewed_at, stamped from the document's own page — see migration
  // 067) or its action already completed — never from the blunt "opened the
  // portal Home page" signal, which used to clear everything at once
  // regardless of what was actually read.
  const entries = [];

  if (job.proposal_sent_at) {
    entries.push({
      id: 'estimate',
      at: job.proposal_sent_at,
      label: 'Estimate',
      href: `/jobs/${job.id}/proposal?view=document`,
      isNew: !job.proposal_viewed_at,
    });
  }
  if (job.contract_sent_at && job.contract_source !== 'client') {
    const signed = !!job.contract_finalized_at;
    entries.push({
      id: 'contract',
      at: job.contract_sent_at,
      label: signed ? 'Contract — signed' : 'Contract — ready to sign',
      href: contractPathFor(job),
      isNew: !signed && !job.contract_viewed_at,
    });
  }
  changeOrders.forEach(co => {
    const signed = !!(co.co_signatures && co.co_signatures.owner) || !!co.approved_at;
    const declined = !!co.declined_at;
    const statusSuffix = signed ? ' (signed)' : declined ? ' (declined)' : '';
    entries.push({
      id: `co-${co.id}`,
      at: co.sent_at,
      label: `Change order — ${fmtDate(co.co_date)}${statusSuffix}`,
      sub: co.description,
      href: `/jobs/${job.id}/change-orders/${co.id}`,
      isNew: !signed && !declined && !co.viewed_at,
    });
  });
  updates.forEach(u => {
    entries.push({
      id: `update-${u.id}`,
      at: u.sent_at,
      label: `Progress update — ${fmtDate(u.update_date)}`,
      href: `/jobs/${job.id}/updates/${u.id}`,
      isNew: !u.viewed_at,
    });
  });
  selections.forEach(s => {
    const approved = s.status === 'approved';
    entries.push({
      id: `selection-${s.id}`,
      at: s.sent_at,
      label: `Material selection — ${s.title}${approved ? ' (chosen)' : ''}`,
      href: `/jobs/${job.id}/material-selections/${s.id}`,
      needsAction: !approved,
      isNew: false,
    });
  });
  // Invoices get their own money-green treatment (kind: 'invoice') instead
  // of the rust "action needed" styling — paying a bill isn't the same kind
  // of pending action as signing a document, so it shouldn't look identical.
  // Like material selections, "new" doesn't apply here — it's either unpaid
  // (highlighted) or paid (quietly moves to Earlier), independent of viewing.
  draws.forEach(inv => {
    const paid = inv.status === 'paid';
    entries.push({
      id: `invoice-${inv.id}`,
      at: inv.sent_at || inv.created_at,
      label: `${inv.description || 'Draw'} — ${fmtMoney(inv.amount)}${paid ? ' (paid)' : ''}`,
      href: `/jobs/${job.id}/invoices/${inv.id}`,
      needsAction: !paid,
      isNew: false,
      kind: 'invoice',
    });
  });
  if (draws.length === 0 && job.invoice_status && job.invoice_status !== 'not_sent') {
    const paid = job.invoice_status === 'paid';
    entries.push({
      id: 'invoice-main',
      at: job.invoiced_at,
      label: `Invoice — ${fmtMoney(job.invoice_amount)}${paid ? ' (paid)' : ''}`,
      href: `/jobs/${job.id}/invoice`,
      needsAction: !paid,
      isNew: false,
      kind: 'invoice',
    });
  }

  entries.push(...timelineExtras({ job, ...extras }));
  entries.sort((a, b) => new Date(b.at) - new Date(a.at));

  const highlighted = entries.filter(e => e.isNew || e.needsAction || e.upcoming)
    // Next dates first, soonest at the top.
    .sort((a, b) => (a.upcoming && b.upcoming ? new Date(a.at) - new Date(b.at) : 0));
  const rest = entries.filter(e => !e.isNew && !e.needsAction && !e.upcoming);
  // Portal pages open in place; documents open in a new tab as before.
  const target = e => (e.href.startsWith('/customerportal') ? {} : { target: '_blank', rel: 'noopener noreferrer' });

  return (
    <div className="dash-section portal-feed">
      <h3>Updates &amp; Documents</h3>

      {entries.length === 0 && (
        <div className="empty-state">Nothing here yet — check back once we post an update or send a document.</div>
      )}

      {highlighted.map(e => (
        <a key={e.id} href={e.href} {...target(e)} className={`portal-feed-item portal-feed-item-new ${variantClass(e)}`}>
          <span className="portal-feed-tag">{badgeLabel(e)}</span>
          <span className="portal-feed-label">{e.label}</span>
          {e.sub && <span className="portal-feed-sub">{e.sub}</span>}
          <span className="portal-feed-date">{fmtDate(e.at)}</span>
        </a>
      ))}

      {rest.length > 0 && (
        <>
          {highlighted.length > 0 && <div className="portal-feed-divider">Earlier</div>}
          {rest.map(e => (
            <a key={e.id} href={e.href} {...target(e)} className="portal-feed-item">
              <span className="portal-feed-label">{e.label}</span>
              {e.sub && <span className="portal-feed-sub">{e.sub}</span>}
              <span className="portal-feed-date">{fmtDate(e.at)}</span>
            </a>
          ))}
        </>
      )}
    </div>
  );
}
