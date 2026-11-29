'use client';
import { useState } from 'react';
import Link from 'next/link';
import { summarize } from '../../lib/estimateDocument';
import { approvalStage } from '../../lib/approval';
import { contractPathFor } from '../../lib/constants';
import ApprovePanel from './ApprovePanel';
import Approved from './Approved';
import { money } from './parts';

// Estimates sent before approvals existed: submit the picks, then the contract.
function SubmitSelections({ doc, picks }) {
  const [confirming, setConfirming] = useState(false);
  const totals = summarize(doc, picks);
  const waiting = doc.choices.length > 0 && !picks.savedChoiceId;
  return (
    <>
      <p>Submit your selections to lock in your scope and price. The contract comes next.</p>
      {waiting && <p className="cx-muted">Choose one of the Choices first.</p>}
      {!confirming ? (
        <button type="button" className="cx-btn cx-btn-primary" disabled={waiting || !!picks.busy} onClick={() => setConfirming(true)}>Submit my selections</button>
      ) : (
        <div className="cx-notice">
          <p>Submit with a total of <strong>{money(totals.total)}</strong>? Your selections cannot be changed here afterward.</p>
          <div className="cx-row">
            <button type="button" className="cx-btn cx-btn-primary" disabled={!!picks.busy} onClick={async () => { if (await picks.submit()) setConfirming(false); }}>{picks.busy === 'submit' ? 'Submitting…' : 'Yes, submit'}</button>
            <button type="button" className="cx-btn" onClick={() => setConfirming(false)}>Go back</button>
          </div>
        </div>
      )}
    </>
  );
}

// What the signed in customer does after reading the estimate.
export default function NextSteps({ doc, job, approval, picks, isAdmin, onApproved, bookingSlot }) {
  const stage = approvalStage({ doc, job, approval });
  if (stage === 'approved') return <Approved job={job} approval={approval} isAdmin={isAdmin} />;
  if (isAdmin) {
    return <p className="cx-muted">Staff preview. The customer {job.estimate_approval_required || !job.proposal_sent_at ? 'approves the estimate here, pays any deposit, then signs the contract.' : 'continues to the contract from here.'} Anything you tap on this screen is not saved.</p>;
  }
  const body = {
    unpriced: <p>We will let you know as soon as your price is ready.</p>,
    unsent: <p>We are still putting the finishing touches on this estimate. You can approve it once we send it to you.</p>,
    expired: <p>This estimate has expired. Contact us and we will confirm the price.</p>,
    saved: <p>This is a saved version for you to review. Contact us to move forward with it.</p>,
    approve: <ApprovePanel doc={doc} job={job} picks={picks} onApproved={onApproved} />,
    selections: <SubmitSelections doc={doc} picks={picks} />,
    contract: (
      <>
        <p>{doc.submitted ? 'Your selections are in. ' : ''}When you are ready, sign the contract to reserve your project.</p>
        <Link href={contractPathFor(job)} className="cx-btn cx-btn-primary">Sign the contract</Link>
      </>
    ),
  }[stage];
  return <>{body}{bookingSlot}</>;
}
