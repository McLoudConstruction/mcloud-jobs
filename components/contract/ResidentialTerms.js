// The residential contract's wording, from the title through the price. Used by
// the contract page and by the page where the customer signs, so the two can
// never differ.
import { contractNotice } from '../../lib/contractNotice';
import { fmtMoneyLoose as fmtMoney } from '../../lib/format';
import { fmtContractDate as fmtDate } from './fmtContractDate';

export default function ResidentialTerms({ job }) {
  const scope = job.scope_items || [];
  const milestones = job.milestones || [];
  const extraTerms = (job.additional_terms || []).filter(t => t.text && t.text.trim());
  const lienNotice = contractNotice(job);
  return (
    <>
            <h1 className="doc-title">Residential Construction Contract</h1>

            <div className="party-grid">
              <div>
                <h4>Contractor</h4>
                <p>McLoud Construction</p>
              </div>
              <div>
                <h4>Homeowner</h4>
                <p>{job.customer_name || 'Owner / client name'}</p>
                {job.customer_contact && job.customer_contact.trim().toLowerCase() !== (job.customer_name || '').trim().toLowerCase() && (
                  <p className="dim">{job.customer_contact}</p>
                )}
                <p className="dim">{job.billing_address || '—'}</p>
              </div>
            </div>

            <div className="section">
              <h3>Project</h3>
              <p style={{ marginBottom: 4 }}><b>Jobsite:</b> {job.project_address || '—'}</p>
              <p style={{ marginBottom: 12 }}><b>Contract date:</b> {fmtDate(new Date().toISOString().slice(0, 10))}</p>
              <p className={job.description ? '' : 'empty'}>{job.description || 'No description entered yet.'}</p>
            </div>

            <div className="section">
              <h3>Scope of work</h3>
              {scope.length === 0
                ? <ul className="doc-list"><li className="empty">No scope items added yet.</li></ul>
                : <ul className="doc-list">{scope.map((s, i) => <li key={i}>{s.text}</li>)}</ul>}
            </div>

            <div className="group-heading">
              <h2>Terms &amp; Conditions</h2>
              <p>The following provisions apply to this contract and are not part of the job-specific scope or project details above.</p>
            </div>

            {extraTerms.length > 0 && (
              <div className="section">
                <h3>Additional terms</h3>
                <ul className="doc-list">{extraTerms.map((t, i) => <li key={i}>{t.text}</li>)}</ul>
              </div>
            )}

            <div className="section clause">
              <h3>Scope of work and additional work</h3>
              <p>McLoud Construction agrees to perform the Work referenced on page 1. Homeowner agrees that any supplements or additions to Work ("Additional Work") may be accomplished verbally or with a written change order. The Additional Work includes betterment, homeowner selected changes, and/or enforcement of code or requirements by municipality or building department ("Code Upgrade Work"). McLoud Construction is specifically authorized, and Homeowner agrees to pay for, all Code Upgrade Work as well as other Additional Work. The foregoing notwithstanding, McLoud Construction shall NOT be required to perform Code Upgrade or Additional Work without satisfactory payment arrangements.</p>
            </div>

            <div className="section clause">
              <h3>Change orders</h3>
              <p>Any change to the scope of work, contract price, or project schedule must be documented in a written change order signed by both parties before the additional work begins. Verbal authorizations are not binding.</p>
            </div>

            <div className="section clause">
              <h3>Concealed &amp; unforeseen conditions</h3>
              <p>The contract price is based on visible conditions and information available at the time of this agreement. If concealed or unforeseen conditions are discovered once work begins (moisture, structural, electrical, etc.), Contractor will notify Homeowner promptly and the parties will address the additional cost and schedule impact through a written change order.</p>
            </div>

            <div className="section clause">
              <h3>Insurance</h3>
              <p>Contractor will maintain general liability insurance and workers' compensation coverage as required by law for the duration of the project, and will provide certificates of insurance upon request.</p>
            </div>

            <div className="section clause">
              <h3>Warranty</h3>
              <p>Contractor warrants its workmanship to be free from defects for a period of one (1) year from the date of substantial completion. This warranty does not cover damage resulting from normal wear, misuse, lack of maintenance, or work performed by others. Manufacturer warranties on materials and equipment are passed through to Homeowner as applicable.</p>
            </div>

            <div className="section clause">
              <h3>Limitation of liability</h3>
              <p>Contractor's total liability arising out of this contract will not exceed the total contract price. Neither party is liable for indirect, incidental, or consequential damages.</p>
            </div>

            {lienNotice !== 'statutory' && (
              <div className="section clause">
                <h3>Mechanic's lien notice</h3>
                {job.governing_state === 'Kansas' ? (
                  <p>Under Kansas law, contractors, subcontractors, and material suppliers who furnish labor or materials for this project may file a lien against the property if not paid in full. A lien must generally be filed within four (4) months of the last date labor or materials were supplied. This notice does not waive or limit any party's statutory rights.</p>
                ) : (
                  <p>Missouri law (RSMo § 429.012) requires this notice on residential improvement contracts: "Notice to Owner: Failure of this contractor or subcontractors to pay for labor or materials may result in the filing of a mechanic's lien against your property. Missouri law permits your contractor or a subcontractor or supplier to enforce such a claim against your property even if you have paid your contractor in full." Missouri generally allows lien claims to be filed within six (6) months of the last date labor or materials were supplied. This notice does not waive or limit any party's statutory rights.</p>
                )}
              </div>
            )}

            <div className="section clause">
              <h3>Dispute resolution</h3>
              <p>The parties agree to first attempt to resolve any dispute through good-faith negotiation, then mediation before litigation. This contract is governed by the laws of the State of {job.governing_state || 'Missouri'}.</p>
            </div>

            <div className="section clause">
              <h3>Termination</h3>
              <p>Either party may terminate this contract for material breach not cured within fourteen (14) days of written notice. Homeowner will pay for all work completed and materials procured through the date of termination.</p>
            </div>

            <div className="section">
              <h3>Contract price</h3>
              <div className="price-box">
                <span className="price-label">Total Contract Price</span>
                <span className="price-amount">{fmtMoney(job.contract_price)}</span>
              </div>
              {milestones.length > 0 && (
                <table className="milestone-table">
                  <thead><tr><th>Payment milestone</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
                  <tbody>
                    {milestones.map((m, i) => <tr key={i}><td>{m.desc}</td><td className="amt">{m.amount}</td></tr>)}
                  </tbody>
                </table>
              )}
            </div>

    </>
  );
}
