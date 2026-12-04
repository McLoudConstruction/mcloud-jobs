'use client';
import Link from 'next/link';

// The older estimate screens cannot hold several scopes.
export default function ScopesNotice({ jobId }) {
  return (
    <div className="card">
      <h3>This estimate has multiple scopes</h3>
      <p>Its scopes, costs and prices are edited on the one screen estimate.</p>
      <Link href={`/jobs/${jobId}/estimate-builder`} className="btn btn-primary btn-sm">Open the estimate</Link>
    </div>
  );
}
