// Two things that happen away from the platform: an estimate sent by hand, and a
// commercial client who has us sign their contract instead of ours. Pure.
// Needs migration 200; until then jobs have none of these columns.
export const tracksOutside = job => !!job && 'estimate_sent_outside_at' in job;

export const hasClientContract = job => job?.contract_source === 'client';

// True while the current send date is the one recorded by hand. Sending through
// the platform afterwards changes the send date, so this turns itself off.
export function isSentOutside(job) {
  if (!job?.proposal_sent_at || !job.estimate_sent_outside_at) return false;
  return Date.parse(job.proposal_sent_at) === Date.parse(job.estimate_sent_outside_at);
}

// A calendar day kept as midday in Missouri, so it reads as that day.
export const middayOf = day => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) throw new RangeError('Choose a date.');
  return `${day}T18:00:00.000Z`;
};

export function sentOutsidePatch(job, day) {
  const at = middayOf(day);
  return {
    proposal_sent_at: at,
    estimate_sent_outside_at: at,
    ...(['new', 'inspected'].includes(job.stage) ? { stage: 'proposal_delivered' } : {}),
  };
}

export function undoSentOutsidePatch(job) {
  return {
    proposal_sent_at: null,
    estimate_sent_outside_at: null,
    ...(job.stage === 'proposal_delivered' ? { stage: 'inspected' } : {}),
  };
}

// Missouri requires the Notice to Owner before the first payment, and a client's
// contract is unlikely to carry it.
export const needsOwnerNotice = job => hasClientContract(job) && job.governing_state !== 'Kansas' && !job.notice_to_owner_given_on;
