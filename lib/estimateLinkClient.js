'use client';
// Asks the server for the no login link to an estimate. Staff only.
import { authedFetch } from './aiFetch';

export async function estimateShareUrl({ jobId, proposalId = null, forSend = false }) {
  const res = await authedFetch('/api/share-links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'proposal', jobId, proposalId, forSend }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) throw new Error(body.error || 'The estimate link could not be made.');
  return body.url;
}
