'use client';
// What the contract pages show when the job is on the client's own contract.
import OutsideTracking from './OutsideTracking';
import DocBackLink from './DocBackLink';
import { jobHref } from '../lib/links';

export default function ClientContractScreen({ job, isStaff, onChanged }) {
  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={isStaff ? jobHref(job.id, 'scope') : '/customerportal/projects'} className="btn btn-sm" />
      </div>
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '24px 20px' }}>
        {isStaff
          ? <OutsideTracking job={job} onChanged={onChanged} />
          : <div className="card"><h3>Your contract</h3><p>This project is under your own contract, so there is nothing to sign here.</p></div>}
      </div>
    </div>
  );
}
