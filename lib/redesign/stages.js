// Job stages (decisions 18 and 38). Pure functions. Does not change stored data.
export const STAGES = [
  { key: 'lead', label: 'Lead' },
  { key: 'walkthrough', label: 'Walkthrough' },
  { key: 'estimate', label: 'Estimate' },
  { key: 'approved', label: 'Approved' },
  { key: 'preconstruction', label: 'Preconstruction' },
  { key: 'build', label: 'Build' },
  { key: 'closeout', label: 'Closeout' },
  { key: 'completed', label: 'Completed' },
];

const FROM_CURRENT = {
  new: 'lead', inspected: 'walkthrough', proposal_delivered: 'estimate', approved: 'approved',
  scheduled: 'preconstruction', active: 'build', completed: 'closeout', invoiced: 'closeout',
  paid: 'closeout', lost: 'lost',
};

export const stageLabel = key => STAGES.find(s => s.key === key)?.label || 'Lost';

export function canComplete({ punchListDone, finalInvoicePaid } = {}) {
  return punchListDone === true && finalInvoicePaid === true;
}

// Maps today's jobs.stage to the new track. A job reaches Completed only when
// the punch list is done and the final invoice is paid.
export function displayStage(currentStage, facts = {}) {
  const key = FROM_CURRENT[currentStage];
  if (!key) throw new RangeError(`unknown stage ${currentStage}`);
  return key === 'closeout' && canComplete(facts) ? 'completed' : key;
}

// Finish date + 1 year unless a date was set on the job. Feb 29 becomes Feb 28.
export function warrantyEndDate({ finishedOn, override } = {}) {
  if (override) return override;
  if (!finishedOn) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(finishedOn);
  if (!m) throw new RangeError(`bad date ${finishedOn}`);
  const day = m[2] === '02' && m[3] === '29' ? '28' : m[3];
  return `${+m[1] + 1}-${m[2]}-${day}`;
}
