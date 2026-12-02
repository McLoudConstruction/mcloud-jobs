'use client';
// The page that is signed: the full contract, the Notice to Owner, then one
// signature.
import { useMemo, useState } from 'react';
import ContractViewer from './viewer/ContractViewer';
import ContractLienNotice from '../ContractLienNotice';
import SignaturePad from '../SignaturePad';
import { contractNotice, signatureWithNotice } from '../../lib/contractNotice';
import { contractKind } from '../../lib/contractText';
import { COMPANY_DEFAULTS } from '../../lib/companyProfile';
import { fmtMoneyLoose } from '../../lib/format';

export default function SignContract({ preview, company = COMPANY_DEFAULTS, onSign, saving, error, backHref }) {
  const job = preview.job;
  const { commercial, party } = contractKind(job);
  const statutory = contractNotice(job) === 'statutory';
  // Net terms can carry a deposit too, so go by the schedule's own flag.
  const deposit = preview.schedule?.find(row => row.deposit && Number(row.amount) > 0) || null;
  const [read, setRead] = useState(false);
  const needsRead = statutory && !read;
  const priced = useMemo(() => ({ ...job, contract_price: preview.total }), [job, preview.total]);

  return (
    <ContractViewer job={priced} company={company} back={<a href={backHref}><span>&larr; <span className="ct-wide">Back to the </span>estimate</span></a>} signable>
      <h2>Signature</h2>
      <div className="ct-total"><span>Total contract price</span><strong>{fmtMoneyLoose(preview.total)}</strong></div>
      <p>Signing approves this estimate and signs this contract. It locks in the scope and price above.{deposit ? ` Your deposit of ${fmtMoneyLoose(deposit.amount)} is invoiced after you sign.` : ''}</p>
      {statutory && (
        <>
          <ContractLienNotice />
          <p>By signing below, the {party} acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.</p>
          <label className="ct-read">
            <input type="checkbox" checked={read} onChange={e => setRead(e.target.checked)} />
            <span>I have read the Notice to Owner.</span>
          </label>
        </>
      )}
      {needsRead ? <p>Check the box above to sign.</p> : (
        <div className="ct-pad">
          <SignaturePad
            label={commercial ? 'Owner or authorized signer' : 'Customer'}
            defaultName={job.signer_name || job.customer_contact || job.customer_name || ''}
            showTitle={commercial}
            saving={saving}
            saveLabel={`Sign contract for ${fmtMoneyLoose(preview.total)}`}
            onSave={signed => signed && onSign(signatureWithNotice(job, 'owner', signed))}
          />
        </div>
      )}
      {error && <div className="error-text" role="alert">{error}</div>}
    </ContractViewer>
  );
}
