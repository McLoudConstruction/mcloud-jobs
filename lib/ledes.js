// The plain sentence at the top of a screen. Pure. Each lede is a list of
// pieces: { text, bold?, num? }. Zero is said as "nothing" or "no".
const dollars = (value, cents = true) => `$${(Number(value) || 0).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
export const wholeDollars = value => {
  const n = Number(value) || 0;
  return `${n < 0 ? '-' : ''}${dollars(Math.abs(n), !Number.isInteger(n))}`;
};
export const plural = (n, word, many) => `${n} ${n === 1 ? word : many || `${word}s`}`;
const t = text => ({ text });
const b = text => ({ text, bold: true });
const n = text => ({ text, num: true });

// openInvoices is null for someone who may not see money.
export function todayLede({ needs, waitingValue = 0, waitingCount = 0, openInvoices = null, inProgress = 0, closing = 0 }) {
  const out = [b(needs ? `${plural(needs, 'thing needs', 'things need')} you.` : 'Nothing needs you.'), t(' ')];
  if (!waitingCount) out.push(t('Nothing is waiting on a client. '));
  else if (waitingValue > 0) out.push(n(dollars(waitingValue)), t(` is waiting on ${plural(waitingCount, 'client')}. `));
  else out.push(t(`${plural(waitingCount, 'estimate is', 'estimates are')} waiting on an answer. `));

  const work = [];
  if (inProgress) work.push(`${plural(inProgress, 'job is', 'jobs are')} in progress`);
  if (closing) work.push(`${plural(closing, 'job is', 'jobs are')} closing out`);
  const jobs = !inProgress && !closing ? 'nothing is in progress or closing out'
    : work.length === 2 ? work.join(' and ')
      : `${work[0]} with nothing ${inProgress ? 'closing out' : 'in progress'}`;

  if (openInvoices === null) out.push(t(`${jobs[0].toUpperCase()}${jobs.slice(1)}.`));
  else if (openInvoices > 0) out.push(n(dollars(openInvoices)), t(` is out in open invoices, and ${jobs}.`));
  else out.push(t(`No open invoices, and ${jobs}.`));
  return out;
}

export function moneyLede({ revenue = 0, income = 0, costs = 0, receivable = 0, payable = 0 }) {
  const out = [];
  if (!revenue && !income) out.push(t('Nothing has been billed or collected yet this year. '));
  else {
    out.push(t('You have sold '), revenue ? n(wholeDollars(revenue)) : t('nothing'), t(' and collected '), income ? n(wholeDollars(income)) : t('nothing'), t(' this year. '));
  }
  out.push(costs ? n(wholeDollars(costs)) : t('No job costs are logged yet'));
  if (costs) out.push(t(' in job costs is logged'));
  if (!receivable && !payable) out.push(t(', and nothing is owed to you or by you right now.'));
  else {
    out.push(t('. '), receivable ? n(wholeDollars(receivable)) : t('Nothing'), t(' is owed to you and '), payable ? n(wholeDollars(payable)) : t('nothing'), t(' is owed by you.'));
  }
  return out;
}

export const ledeText = parts => parts.map(p => p.text).join('');
