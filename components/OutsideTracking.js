'use client';
// "Estimate and contract": record an estimate sent by hand, and run a job on the
// client's own contract. Shows nothing until migration 200 has been run.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { useSettings } from '../lib/useSettings';
import { askConfirm } from '../lib/dialogs';
import { contractMinimumStatus } from '../lib/contractMinimum';
import { draftInvoices, ensureProjectNumber } from '../lib/jobApprove';
import { isSigned, isoDay, longDate } from '../lib/estimateModel';
import { fmtMoney } from '../lib/format';
import {
  tracksOutside, hasClientContract, isSentOutside, middayOf, sentOutsidePatch, undoSentOutsidePatch, needsOwnerNotice,
} from '../lib/outsideContract';

const BUCKET = 'job-contracts';
const BEFORE_APPROVAL = ['new', 'inspected', 'proposal_delivered'];
const dayOf = value => (value ? isoDay(value, 'America/Chicago') : '');
const nice = value => longDate(String(value || '').length === 10 ? value : dayOf(value));

export default function OutsideTracking({ job, onChanged }) {
  const { settings } = useSettings();
  const today = isoDay(new Date().toISOString(), 'America/Chicago');
  const [sending, setSending] = useState(false);
  const [sentDay, setSentDay] = useState(today);
  const [signedDay, setSignedDay] = useState(today);
  const [noticeDay, setNoticeDay] = useState(today);
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setReference(job?.client_contract_reference || ''); }, [job?.client_contract_reference]);

  if (!tracksOutside(job) || job.stage === 'lost') return null;
  const client = hasClientContract(job);
  const signed = isSigned(job);
  const outside = isSentOutside(job);
  const canBeClient = client || (job.project_type === 'commercial' && !signed);

  async function run(work) {
    setBusy(true); setError('');
    try { await work(); await onChanged?.(); } catch (err) { setError(`Not saved: ${err.message}`); }
    setBusy(false);
  }
  async function update(patch) {
    const { error: failed } = await supabase.from('jobs').update(patch).eq('id', job.id);
    if (failed) throw new Error(failed.message);
  }

  const markSent = () => run(async () => {
    if (sentDay > today) throw new Error('The date cannot be in the future.');
    await update(sentOutsidePatch(job, sentDay));
    setSending(false);
  });
  const undoSent = async () => {
    if (await askConfirm('Remove the record that this estimate was sent?')) run(() => update(undoSentOutsidePatch(job)));
  };

  const upload = file => file && run(async () => {
    const path = `${job.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
    const { error: failed } = await supabase.storage.from(BUCKET).upload(path, file);
    if (failed) throw new Error(failed.message);
    await update({ client_contract_path: path, client_contract_name: file.name });
  });
  async function openFile() {
    const tab = window.open('', '_blank');
    const { data, error: failed } = await supabase.storage.from(BUCKET).createSignedUrl(job.client_contract_path, 600);
    if (failed) { tab?.close(); setError(`The file could not be opened: ${failed.message}`); return; }
    if (tab) tab.location = data.signedUrl; else window.location.assign(data.signedUrl);
  }

  async function recordSigned() {
    if (signedDay > today) { setError('The date cannot be in the future.'); return; }
    const approving = BEFORE_APPROVAL.includes(job.stage);
    const question = `Record the client's contract as signed on ${longDate(signedDay)}?${approving ? ' This approves the job, locks the estimate and drafts the invoices. Nothing is sent to the client.' : ' This locks the estimate.'}`;
    if (!(await askConfirm(question))) return;
    run(async () => {
      const { data: money, error: moneyError } = await supabase.from('job_financials').select('contract_price').eq('job_id', job.id).maybeSingle();
      if (moneyError) throw new Error(moneyError.message);
      const price = Number(money?.contract_price) || 0;
      if (approving) {
        if (!price) throw new Error('Enter the contract price on the estimate first.');
        const { data: company } = await supabase.from('app_settings').select('*').eq('id', 1).maybeSingle();
        const minimum = contractMinimumStatus({ ...job, contract_price: price }, company);
        if (minimum.needsOverride) throw new Error(`The price is under the contract minimum (${fmtMoney(minimum.minimum)}). An owner must override it on the job first.`);
        await ensureProjectNumber(job);
      }
      const at = middayOf(signedDay);
      await update({ contract_finalized_at: at, ...(approving ? { stage: 'approved', approved_at: job.approved_at || at } : {}) });
      if (approving) {
        try { await draftInvoices(supabase, job, price, settings); } catch (err) { throw new Error(`The job was approved, but the invoices were not created. ${err.message}`); }
      }
    });
  }

  const unsendContract = async () => {
    if (await askConfirm('Remove the record that the contract was sent? The client portal will stop showing it.')) run(() => update({ contract_sent_at: null }));
  };

  const useTheirs = async () => {
    if (!(await askConfirm('Make this job use the client\'s contract? Our contract will be hidden and cannot be signed.'))) return;
    run(() => update({ contract_source: 'client' }));
  };

  return (
    <section className="card oc" aria-label="Estimate and contract">
      <h3>Estimate and contract</h3>

      <div className="oc-row">
        <div className="oc-label">Estimate</div>
        <div className="oc-body">
          {job.proposal_sent_at
            ? <p>Sent {nice(job.proposal_sent_at)}{outside ? ', outside the platform. No automatic reminders go to the client.' : '.'}</p>
            : <p>{signed ? 'No send date recorded.' : 'Not sent from the platform.'}</p>}
          {!job.proposal_sent_at && !signed && !sending && <button type="button" className="btn btn-sm" onClick={() => setSending(true)}>I sent it outside the platform</button>}
          {!job.proposal_sent_at && !signed && sending && (
            <div className="oc-form">
              <label>Date sent<input type="date" value={sentDay} max={today} onChange={e => setSentDay(e.target.value)} /></label>
              <button type="button" className="btn btn-primary btn-sm" onClick={markSent} disabled={busy || !sentDay}>Mark as sent</button>
              <button type="button" className="btn btn-sm" onClick={() => setSending(false)}>Cancel</button>
            </div>
          )}
          {outside && !signed && <button type="button" className="btn btn-sm" onClick={undoSent} disabled={busy}>Undo</button>}
        </div>
      </div>

      {(canBeClient || (job.contract_sent_at && !signed)) && (
        <div className="oc-row">
          <div className="oc-label">Contract</div>
          <div className="oc-body">
            {!client && (
              <>
                <p>Using our contract.{job.contract_sent_at && !signed ? ` Sent ${nice(job.contract_sent_at)}.` : ''}</p>
                {job.contract_sent_at && !signed && <button type="button" className="btn btn-sm" onClick={unsendContract} disabled={busy}>Mark as not sent</button>}
                {canBeClient && <button type="button" className="btn btn-sm" onClick={useTheirs} disabled={busy}>The client is providing their contract</button>}
              </>
            )}
            {client && (
              <>
                <p>{signed ? `The client's contract was signed ${nice(job.contract_finalized_at)}.` : 'Using the client\'s contract. Ours is hidden and cannot be signed.'}</p>
                <div className="oc-form">
                  <label>Their contract or PO number
                    <input value={reference} onChange={e => setReference(e.target.value)} placeholder="Optional"
                      onBlur={() => { if (reference.trim() !== (job.client_contract_reference || '')) run(() => update({ client_contract_reference: reference.trim() || null })); }} />
                  </label>
                </div>
                <div className="oc-form">
                  {job.client_contract_path && <button type="button" className="btn btn-sm" onClick={openFile}>Open {job.client_contract_name || 'their contract'}</button>}
                  <label className="btn btn-sm oc-file">{job.client_contract_path ? 'Replace file' : 'Upload their contract'}
                    <input type="file" accept=".pdf,.doc,.docx,image/*" disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                </div>
                {!signed && (
                  <>
                    <div className="oc-form">
                      <label>Date signed<input type="date" value={signedDay} max={today} onChange={e => setSignedDay(e.target.value)} /></label>
                      <button type="button" className="btn btn-primary btn-sm" onClick={recordSigned} disabled={busy || !signedDay}>Record as signed</button>
                    </div>
                    <button type="button" className="btn btn-sm" onClick={() => run(() => update({ contract_source: null }))} disabled={busy}>Use our contract instead</button>
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {client && job.governing_state !== 'Kansas' && (
        <div className={`oc-row ${needsOwnerNotice(job) ? 'oc-warn' : ''}`}>
          <div className="oc-label">Lien notice</div>
          <div className="oc-body">
            {job.notice_to_owner_given_on
              ? <p>Notice to Owner given {nice(job.notice_to_owner_given_on)}.</p>
              : <p>Missouri requires the Notice to Owner before you take any payment, and their contract may not include it.</p>}
            <div className="oc-form">
              <Link href={`/jobs/${job.id}/notice`} className="btn btn-sm">Print the notice</Link>
              {!job.notice_to_owner_given_on && (
                <>
                  <label>Date given<input type="date" value={noticeDay} max={today} onChange={e => setNoticeDay(e.target.value)} /></label>
                  <button type="button" className="btn btn-sm" onClick={() => run(() => update({ notice_to_owner_given_on: noticeDay }))} disabled={busy || !noticeDay}>Mark as given</button>
                </>
              )}
              {job.notice_to_owner_given_on && <button type="button" className="btn btn-sm" onClick={() => run(() => update({ notice_to_owner_given_on: null }))} disabled={busy}>Undo</button>}
            </div>
          </div>
        </div>
      )}

      {error && <div className="error-text" role="alert">{error}</div>}
    </section>
  );
}
