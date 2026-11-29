'use client';
import { contractPathFor } from '../lib/constants';
import { isSigned } from '../lib/estimateModel';
import { estimateDocumentPath } from '../lib/portalHandoff';

// Keeps the signed documents one tap away on the project's home page.
export default function SignedProjectCard({ job }) {
  if (!isSigned(job)) return null;
  return (
    <div className="dash-section">
      <h3>Your signed documents</h3>
      <div className="section-actions" style={{ marginTop: 0 }}>
        {job.proposal_sent_at && <a href={estimateDocumentPath(job.id)} className="btn btn-sm">View estimate</a>}
        <a href={contractPathFor(job)} className="btn btn-sm">View contract</a>
      </div>
    </div>
  );
}
