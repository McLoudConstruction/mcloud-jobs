'use client';
// The page that is signed: the full contract with the Notice to Owner in it,
// then one signature.
import { useState } from 'react';
import ContractStyles from './ContractStyles';
import ResidentialTerms from './ResidentialTerms';
import CommercialTerms from './CommercialTerms';
import ContractLienNotice from '../ContractLienNotice';
import SignaturePad from '../SignaturePad';
import { contractNotice, signatureWithNotice } from '../../lib/contractNotice';
import { fmtMoneyLoose } from '../../lib/format';

export default function SignContract({ preview, logoUrl, onSign, saving, error, backHref }) {
  const job = preview.job;
  const commercial = job.project_type === 'commercial';
  const party = commercial ? 'Owner' : 'Homeowner';
  const statutory = contractNotice(job) === 'statutory';
  const Terms = commercial ? CommercialTerms : ResidentialTerms;
  // Net terms can carry a deposit too, so go by the schedule's own flag.
  const deposit = preview.schedule?.find(row => row.deposit && Number(row.amount) > 0) || null;
  const [read, setRead] = useState(false);
  const needsRead = statutory && !read;

  return (
    <div>
      <div className="no-print doc-toolbar">
        <a className="btn btn-sm" href={backHref}>Back to the estimate</a>
        <span style={{ fontSize: 13, color: 'var(--header-text)' }}>Total {fmtMoneyLoose(preview.total)}</span>
      </div>
      <div className="doc-outer">
        <div className="doc-page" id="doc-preview">
          <div className="doc-header">
            <img src={logoUrl || '/mcloud-logo.png'} alt="McLoud Construction" className="doc-logo" />
            <div className="doc-header-tagline">
              <span className="doc-tagline-l1">Built Right.</span>
              <span className="doc-tagline-l2">Told Straight.</span>
            </div>
            <div className="doc-brand-tag">{commercial ? 'Commercial' : 'Residential'} Contract<span className="doc-num">#{job.project_number}</span></div>
          </div>
          <div className="doc-body">
            <Terms job={job} />
            <div className="section">
              <h3>Signature</h3>
              <p>Signing approves this estimate and signs this contract. It locks in the scope and price above.{deposit ? ` Your deposit of ${fmtMoneyLoose(deposit.amount)} is invoiced after you sign.` : ''}</p>
              {statutory && (
                <>
                  <ContractLienNotice />
                  <p>By signing below, the {party} acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.</p>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400, margin: '10px 0 14px', fontSize: 13.5 }}>
                    <input type="checkbox" style={{ width: 'auto', marginTop: 3 }} checked={read} onChange={e => setRead(e.target.checked)} />
                    <span>I have read the Notice to Owner.</span>
                  </label>
                </>
              )}
              {needsRead ? <p style={{ color: '#6b6350' }}>Check the box above to sign.</p> : (
                <div style={{ maxWidth: 340 }}>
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
              {error && <div className="error-text" role="alert" style={{ marginTop: 10 }}>{error}</div>}
            </div>
          </div>
        </div>
      </div>
      <ContractStyles />
    </div>
  );
}
