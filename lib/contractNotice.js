// Which lien notice a contract shows. Contracts signed before the statutory
// notice was added keep the wording the customer actually signed.
import { NOTICE_VERSION } from './noticeToOwner.js';

export function contractNotice(job) {
  if (job?.governing_state === 'Kansas') return 'other';
  const owner = job?.contract_signatures?.owner;
  const signed = !!(owner?.signature || job?.contract_finalized_at);
  return signed && !owner?.notice_version ? 'earlier' : 'statutory';
}

// Saved with the signature, so we know which notice was on the page.
export function signatureWithNotice(job, role, payload) {
  if (!payload || role !== 'owner' || job?.governing_state === 'Kansas') return payload;
  return { ...payload, notice_version: NOTICE_VERSION };
}
