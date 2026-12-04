'use client';
// Final review and signature. Approving the estimate is its own step: the
// contract is signed afterward.
import { useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { summarize, waitingForPick } from '../../lib/estimateDocument';
import { NOTICE_TEXT, NOTICE_TITLE, NOTICE_VERSION } from '../../lib/noticeToOwner';
import SignaturePad from '../SignaturePad';
import { money } from './parts';

export function Notice() {
  return (
    <div className="cx-legal">
      <h3>{NOTICE_TITLE.toUpperCase()}</h3>
      <p>{NOTICE_TEXT}</p>
    </div>
  );
}

// What was on screen, without the temporary photo links.
export function viewedDocument(doc, selection) {
  const strip = lines => (lines || []).map(({ photos, swatches, ...line }) => line);
  const { materials, preparer, ...rest } = doc;
  return {
    ...rest,
    baseLines: strip(doc.baseLines),
    choices: doc.choices.map(c => ({
      ...c, lines: strip(c.lines),
      ...(c.generalConditions ? { generalConditions: { ...c.generalConditions, lines: strip(c.generalConditions.lines) } } : {}),
    })),
    options: doc.options.map(o => ({ ...o, lines: strip(o.lines) })),
    generalConditions: doc.generalConditions ? { ...doc.generalConditions, lines: strip(doc.generalConditions.lines) } : null,
    preparerName: preparer?.name || '',
    selection,
  };
}

export default function ApprovePanel({ doc, job, picks, onApproved }) {
  const [reviewing, setReviewing] = useState(false);
  const [read, setRead] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const totals = summarize(doc, picks);
  const waiting = waitingForPick(doc, picks.savedChoiceId, picks.optionIds);

  async function approve(signature) {
    if (!signature) return;
    setSaving(true);
    setError('');
    const selection = { choiceId: picks.choiceId, optionIds: picks.optionIds };
    const { error: failed } = await supabase.rpc('approve_estimate', {
      target_job_id: job.id,
      signature_payload: signature,
      notice_version_in: NOTICE_VERSION,
      notice_acknowledged: read,
      expected_total: totals.total,
      document_in: viewedDocument(doc, selection),
      target_proposal_id: doc.proposalId,
    });
    setSaving(false);
    if (failed) { setError(failed.message); return; }
    await onApproved?.();
  }

  if (!reviewing) {
    return (
      <>
        <p>Happy with the plan? Approve your estimate here. Your contract comes next.</p>
        {waiting && <p className="cx-muted">{doc.scopes ? 'Pick at least one scope first.' : 'Choose one of the Choices first.'}</p>}
        <button type="button" className="cx-btn cx-btn-primary" disabled={waiting || !!picks.busy || totals.total <= 0} onClick={() => setReviewing(true)}>Review and approve</button>
      </>
    );
  }

  return (
    <div className="cx-card">
      <h3>Final review</h3>
      <ul className="cx-sum">
        {totals.choice && <li><span>{totals.choice.tag}</span><span>{totals.choice.name}</span></li>}
        {totals.selected.map(o => <li key={o.id}><span>{o.label}</span><span>{money(o.price || 0)}</span></li>)}
        <li className="cx-sum-total"><span>Total</span><span>{money(totals.total)}</span></li>
        {totals.deposit > 0 && <li><span>Deposit due after you approve</span><span>{money(totals.deposit)}</span></li>}
      </ul>
      <p className="cx-muted">{totals.termsText}</p>
      <p>Approving locks in this scope and price. It is not your contract. You will sign that next.</p>
      <Notice />
      <label className="cx-check">
        <input type="checkbox" checked={read} onChange={e => setRead(e.target.checked)} />
        <span>I have read the Notice to Owner.</span>
      </label>
      {read
        ? <SignaturePad label="Approve this estimate" defaultName={job.customer_contact || job.customer_name || ''} onSave={approve} saving={saving} saveLabel={`Approve estimate for ${money(totals.total)}`} />
        : <p className="cx-muted">Check the box above to sign.</p>}
      {error && <div className="cx-notice cx-notice-warn" role="alert">{error}</div>}
      <button type="button" className="cx-btn cx-btn-small" onClick={() => setReviewing(false)} disabled={saving}>Go back</button>
    </div>
  );
}
