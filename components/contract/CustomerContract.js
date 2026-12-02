'use client';
// A signed in customer's view of the contract on their job: read it, and where
// it is still open, sign and submit it. Staff keep their own screen.
import { useMemo } from 'react';
import ContractViewer from './viewer/ContractViewer';
import ContractLienNotice from '../ContractLienNotice';
import SignaturePad from '../SignaturePad';
import PendingPicksNotice from '../PendingPicksNotice';
import DocBackLink from '../DocBackLink';
import { contractNotice } from '../../lib/contractNotice';
import { contractKind } from '../../lib/contractText';
import { companyProfile } from '../../lib/companyProfile';
import { fmtMoneyLoose } from '../../lib/format';

export default function CustomerContract({ job, settings, saving, flash, onSave, onSubmit }) {
  const { commercial, party } = contractKind(job);
  const company = useMemo(() => companyProfile(settings), [settings]);
  const owner = job.contract_signatures?.owner;
  const open = !job.contract_finalized_at;
  return (
    <ContractViewer job={job} company={company} signable={open && !owner?.signature}
      back={<DocBackLink fallbackHref="/customerportal/projects" />}>
      {open ? (
        <>
          <h2>Signature</h2>
          <PendingPicksNotice job={job} isStaff={false} />
          <div className="ct-total"><span>Total contract price</span><strong>{fmtMoneyLoose(job.contract_price)}</strong></div>
          {contractNotice(job) === 'statutory' && (
            <>
              <ContractLienNotice />
              <p>By signing below, the {party} acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.</p>
            </>
          )}
          <div className="ct-pad">
            <SignaturePad label="Customer" saved={owner} onSave={onSave} saving={saving}
              defaultName={job.customer_contact || job.customer_name || ''} defaultTitle=""
              showTitle={commercial} note="Sign with your finger or mouse" />
          </div>
          {owner?.signature && (
            <>
              <button type="button" className="ct-submit" onClick={onSubmit} disabled={saving}>{saving ? 'Submitting…' : 'Submit'}</button>
              <p>You can still clear and sign again until you press Submit. After that, this document is locked.</p>
            </>
          )}
          {flash && <p role="status">{flash}</p>}
        </>
      ) : null}
    </ContractViewer>
  );
}
