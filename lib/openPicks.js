// True while an estimate has something the customer still has to submit.
// Mirrors block_signature_before_selections() in migration 182.
export function hasOpenPicks(job, choiceCount, optionCount) {
  if (!job || job.estimate_groups_submitted_at) return false;
  return (job.estimate_mode === 'multi' && choiceCount > 0) || optionCount > 0;
}
