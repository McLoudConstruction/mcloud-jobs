'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { summarize, waitingForPick } from '../../lib/estimateDocument';
import { approvalStage } from '../../lib/approval';
import { canSignOnce, signQuery } from '../../lib/signOnce';
import useSignOnce from './useSignOnce';
import { contractPathFor } from '../../lib/constants';
import ApprovePanel from './ApprovePanel';
import Approved from './Approved';
import { money } from './parts';

// Estimates sent before approvals existed: submit the picks, then the contract.
function SubmitSelections({ doc, picks }) {
  const [confirming, setConfirming] = useState(false);
  const totals = summarize(doc, picks);
  const waiting = waitingForPick(doc, picks.savedChoiceId, picks.optionIds);
  return (
    <>
      <p>Submit your selections to lock in your scope and price. The contract comes next.</p>
      {waiting && <p className="cx-muted">{doc.scopes ? 'Pick at least one scope first.' : 'Choose one of the Choices first.'}</p>}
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

// One signature: on to the contract.
function SignStep({ doc, job, picks, dock }) {
  const named = (job.signer_email || '').trim();
  const waiting = waitingForPick(doc, picks.savedChoiceId, picks.optionIds);
  const query = signQuery({ choiceId: picks.choiceId, optionIds: picks.optionIds });
  const proposal = doc.proposalId ? `${query ? '&' : '?'}proposal=${doc.proposalId}` : '';
  return (
    <>
      <p>When you are ready, review the contract and sign it once. That approves the estimate and reserves your project. We confirm your start date after that.</p>
      {named && <p className="cx-muted">{job.signer_name || named} is the signer for this project. Others can read the estimate and ask questions.</p>}
      {waiting && <p className="cx-muted">{doc.scopes ? 'Pick at least one scope first.' : 'Choose one of the Choices first.'}</p>}
      {!dock && (
        <SignerOnly email={named}>
          {waiting || picks.busy ? <button type="button" className="cx-btn cx-btn-primary" disabled>Continue to contract</button>
            : <Link href={`/jobs/${job.id}/sign${query}${proposal}`} className="cx-btn cx-btn-primary">Continue to contract</Link>}
        </SignerOnly>
      )}
    </>
  );
}

// Shows the button only to the named signer, when there is one.
export function SignerOnly({ email, children }) {
  const [mine, setMine] = useState(!email);
  useEffect(() => {
    if (!email) { setMine(true); return; }
    supabase.auth.getSession().then(({ data }) => setMine((data.session?.user?.email || '').toLowerCase() === email.toLowerCase()));
  }, [email]);
  return mine ? children : null;
}

// What the signed in customer does after reading the estimate.
// dock: the sticky bar carries the one primary button for the one signature step.
export default function NextSteps({ doc, job, approval, picks, isAdmin, onApproved, bookingSlot, dock = false }) {
  const stage = approvalStage({ doc, job, approval });
  const once = useSignOnce();
  if (stage === 'approved') return <Approved job={job} approval={approval} isAdmin={isAdmin} />;
  // Staff read the same words the customer does. The "staff preview" hint sits in the header.
  if (isAdmin) {
    if (doc.clientContract) return <p>Approve this estimate to lock in your selections. We will work from your contract after that, then confirm your start date.</p>;
    return once
      ? <p>When you are ready, review the contract and sign it once. That approves the estimate and reserves your project. We confirm your start date after that.</p>
      : <p>Approve this estimate to lock in your selections. We will send the contract to sign after that, then confirm your start date.</p>;
  }
  // One signature in place of approving and then signing.
  if (once === null) return null;
  if (once && stage !== 'expired' && canSignOnce({ enabled: true, doc })) {
    return <><SignStep doc={doc} job={job} picks={picks} dock={dock} />{bookingSlot}</>;
  }
  const body = {
    unpriced: <p>We will let you know as soon as your price is ready.</p>,
    unsent: <p>We are still putting the finishing touches on this estimate. You can approve it once we send it to you.</p>,
    expired: <p>This estimate has expired. Contact us and we will confirm the price.</p>,
    saved: <p>This is a saved version for you to review. Contact us to move forward with it.</p>,
    approve: <ApprovePanel doc={doc} job={job} picks={picks} onApproved={onApproved} />,
    selections: <SubmitSelections doc={doc} picks={picks} />,
    contract: doc.clientContract ? <p>{doc.submitted ? 'Your selections are in. ' : ''}We will be working from your contract.</p> : (
      <>
        <p>{doc.submitted ? 'Your selections are in. ' : ''}When you are ready, sign the contract to reserve your project.</p>
        <Link href={contractPathFor(job)} className="cx-btn cx-btn-primary">Sign the contract</Link>
      </>
    ),
  }[stage];
  return <>{body}{bookingSlot}</>;
}
