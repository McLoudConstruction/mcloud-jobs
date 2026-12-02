// The residential contract's wording, from the title through the price. Used by
// the contract page and by the page where the customer signs, so the two can
// never differ.
import { contractClauses, TERMS_INTRO } from '../../lib/contractText';
import { fmtMoneyLoose as fmtMoney } from '../../lib/format';
import { fmtContractDate as fmtDate } from './fmtContractDate';
import { partyAddress } from '../../lib/partyAddress';

export default function ResidentialTerms({ job }) {
  const scope = job.scope_items || [];
  const milestones = job.milestones || [];
  const extraTerms = (job.additional_terms || []).filter(t => t.text && t.text.trim());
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
                {partyAddress(job) && <p className="dim">{partyAddress(job)}</p>}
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
              <p>{TERMS_INTRO}</p>
            </div>

            {extraTerms.length > 0 && (
              <div className="section">
                <h3>Additional terms</h3>
                <ul className="doc-list">{extraTerms.map((t, i) => <li key={i}>{t.text}</li>)}</ul>
              </div>
            )}

            {contractClauses(job, false).map(([title, body]) => (
              <div className="section clause" key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}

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
