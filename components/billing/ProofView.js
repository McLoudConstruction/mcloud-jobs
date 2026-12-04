'use client';
// What the client sees: what was done, with the photos.
import { proofHeading } from '../../lib/invoiceProof';

export default function ProofView({ proof }) {
  return (
    <section className="cx-section" aria-labelledby="proof-title">
      <h2 id="proof-title">{proofHeading(proof)}</h2>
      {proof.completed && <p className="cx-muted">Completed {proof.completedLabel}</p>}
      {proof.summary && <p className="cx-proof-summary">{proof.summary}</p>}
      {proof.photos.length > 0 && (
        <ul className="cx-proof-photos">
          {proof.photos.map(p => (
            <li key={p.id}>
              <a href={p.link || p.url} target="_blank" rel="noopener noreferrer"><img src={p.thumbUrl} alt={p.caption || 'Photo of the completed work'} /></a>
              <span>{[p.caption, p.dateLabel].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
