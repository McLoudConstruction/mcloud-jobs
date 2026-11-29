// Payment terms for one estimate. Stored on jobs.payment_terms; empty means
// "use the company default for this kind of project".
export const TERM_KINDS = [
  { key: 'deposit_percent', label: 'Deposit, then balance' },
  { key: 'progress', label: 'Progress payments' },
  { key: 'net_days', label: 'Net days (invoice)' },
  { key: 'custom', label: 'Custom wording' },
];

export const FALLBACK_TERMS = {
  residential: { kind: 'deposit_percent', deposit_percent: 50 },
  commercial: { kind: 'net_days', net_days: 30 },
};

export const DEFAULT_VALID_DAYS = 30;

// The two sentences the standard lists used to hard code. They are replaced on
// unsigned estimates so the words always match the settings.
export const LEGACY_DEPOSIT_SENTENCE = 'A deposit of 50% of the total project investment is due up front before work begins, with the remaining balance due per the agreed payment schedule.';
export const LEGACY_VALID_SENTENCE = 'Estimate valid for 30 days from the date above.';

const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const clampPercent = v => (v === null ? null : Math.min(100, Math.max(0, v)));
const cents = v => Math.round(v * 100) / 100;

export function formatMoney(value) {
  const n = Number(value) || 0;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

// Returns a clean copy, or null when nothing usable was stored.
export function normalizeTerms(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!TERM_KINDS.some(k => k.key === raw.kind)) return null;
  const out = { kind: raw.kind };
  const percent = clampPercent(num(raw.deposit_percent));
  const amount = num(raw.deposit_amount);
  const days = num(raw.net_days);
  if (percent !== null) out.deposit_percent = percent;
  if (amount !== null && amount >= 0) out.deposit_amount = cents(amount);
  if (days !== null && days >= 0) out.net_days = Math.round(days);
  if (String(raw.notes || '').trim()) out.notes = String(raw.notes).trim();
  if (Array.isArray(raw.schedule)) {
    const lines = raw.schedule
      .map(s => ({ label: String(s?.label || '').trim(), percent: clampPercent(num(s?.percent)), ...(s?.deposit ? { deposit: true } : {}) }))
      .filter(s => s.label && s.percent !== null);
    if (lines.length) out.schedule = lines;
  }
  return out;
}

export function effectiveTerms(job, settings) {
  const own = normalizeTerms(job?.payment_terms);
  if (own) return { terms: own, source: 'estimate' };
  const type = job?.project_type === 'commercial' ? 'commercial' : 'residential';
  const company = normalizeTerms(settings?.[`default_payment_terms_${type}`]);
  if (company) return { terms: company, source: 'company' };
  return { terms: { ...FALLBACK_TERMS[type] }, source: 'standard' };
}

const isDepositLine = line => !!line && (line.deposit || /deposit/i.test(line.label));

export function depositPercent(terms) {
  if (!terms) return 0;
  if (terms.kind === 'progress') {
    const first = terms.schedule?.[0];
    return isDepositLine(first) ? first.percent : 0;
  }
  return terms.deposit_percent || 0;
}

// Dollars due before work starts. Zero means no payment is collected.
export function depositAmount(terms, total) {
  const t = Number(total) || 0;
  if (!terms || t <= 0) return 0;
  if (terms.kind !== 'progress' && terms.deposit_amount != null) return cents(Math.min(terms.deposit_amount, t));
  return cents((t * depositPercent(terms)) / 100);
}

// The draws, with dollar amounts that add up to the total exactly.
export function paymentSchedule(terms, total) {
  const t = cents(Number(total) || 0);
  if (!terms) return [];
  const deposit = depositAmount(terms, t);
  let rows = [];
  if (terms.kind === 'progress' && terms.schedule?.length) {
    rows = terms.schedule.map((s, i) => ({ label: s.label, percent: s.percent, amount: cents((t * s.percent) / 100), isDeposit: i === 0 && isDepositLine(s) }));
    const sum = terms.schedule.reduce((a, s) => a + s.percent, 0);
    if (Math.abs(sum - 100) < 0.001) {
      const earlier = rows.slice(0, -1).reduce((a, r) => a + r.amount, 0);
      rows[rows.length - 1].amount = cents(t - earlier);
    }
    return rows;
  }
  const balanceLabel = terms.kind === 'net_days'
    ? `Balance due within ${terms.net_days ?? 30} days of invoice`
    : terms.kind === 'custom' ? 'Balance per the terms above' : 'Balance due at completion';
  const share = amount => (t > 0 ? Math.round((amount / t) * 1000) / 10 : 0);
  // Before there is a price, a percentage deposit still shows as a draw.
  const percentOnly = t === 0 && depositPercent(terms) > 0;
  if (deposit > 0 || percentOnly) rows.push({ label: 'Deposit due at approval', percent: terms.deposit_amount != null ? share(deposit) : depositPercent(terms), amount: deposit, isDeposit: true });
  const rest = cents(t - deposit);
  if (rest > 0 || rows.length === 0 || (percentOnly && rows[0].percent < 100)) {
    const label = rows.length ? balanceLabel : balanceLabel.replace(/^Balance/, 'Payment');
    rows.push({ label, percent: rows.length ? Math.round((100 - rows[0].percent) * 10) / 10 : 100, amount: rest, isDeposit: false });
  }
  return rows;
}

export function describeTerms(terms, total) {
  if (!terms) return '';
  const deposit = depositAmount(terms, total);
  const percent = depositPercent(terms);
  const depositText = terms.kind !== 'progress' && terms.deposit_amount != null
    ? `A deposit of ${formatMoney(terms.deposit_amount)}`
    : percent > 0 ? `A deposit of ${percent}%${deposit > 0 ? ` (${formatMoney(deposit)})` : ''}` : '';
  let text;
  if (terms.kind === 'net_days') {
    text = depositText
      ? `${depositText} is due at approval. The balance is due within ${terms.net_days ?? 30} days of invoice.`
      : `Payment is due within ${terms.net_days ?? 30} days of invoice.`;
  } else if (terms.kind === 'progress') {
    const parts = (terms.schedule || []).map(s => `${s.percent}% ${s.label.charAt(0).toLowerCase()}${s.label.slice(1)}`);
    text = parts.length ? `Progress payments: ${parts.join(', ')}.` : 'Progress payments as work is completed.';
  } else if (terms.kind === 'custom') {
    text = depositText ? `${depositText} is due at approval.` : '';
  } else {
    text = depositText ? `${depositText} is due at approval, with the balance due at completion.` : 'Payment is due at completion.';
  }
  return [text, terms.notes].filter(Boolean).join(' ').trim();
}

// Milestones in the shape jobs.milestones already uses.
export function toMilestones(terms, total) {
  return paymentSchedule(terms, total).map(r => ({
    desc: r.label,
    amount: Number(total) > 0 ? formatMoney(r.amount) : `${r.percent}%`,
  }));
}

export function validitySentence(validDays) {
  return `Estimate valid for ${validDays || DEFAULT_VALID_DAYS} days from the date above.`;
}

// The assumptions and exclusions a customer should read. Signed documents are
// shown exactly as stored. Otherwise the old fixed deposit and validity
// sentences are swapped for ones that match this estimate.
export function customerTerms({ stored, standard, terms, validDays, total, signed }) {
  const lines = (stored || []).map(t => (typeof t === 'string' ? { text: t } : t)).filter(t => String(t?.text || '').trim());
  if (signed) return lines;
  const base = lines.length ? lines : (standard || []).map(text => ({ text }));
  return base.map(line => {
    const text = line.text.trim();
    if (text === LEGACY_DEPOSIT_SENTENCE) {
      const replacement = describeTerms(terms, total);
      return replacement ? { ...line, text: replacement } : null;
    }
    if (text === LEGACY_VALID_SENTENCE) return { ...line, text: validitySentence(validDays) };
    return line;
  }).filter(Boolean);
}

// The invoices to create when a job is approved, one per payment. Net day and
// custom terms with no deposit make a single invoice.
export function invoiceDrafts(terms, total) {
  return paymentSchedule(terms, total)
    .filter(row => row.amount > 0)
    .map((row, i) => ({ description: `Invoice ${i + 1}: ${row.isDeposit ? 'Deposit' : row.label}`, amount: row.amount }));
}

// Splits one list into the two numbered columns on the printed estimate.
export function splitAssumptions(lines) {
  const assumptions = [];
  const exclusions = [];
  for (const line of lines || []) {
    const kind = line.kind || (/\b(not included|excludes?|excluded|billed separately|not part of)\b/i.test(line.text) ? 'exclusion' : 'assumption');
    (kind === 'exclusion' ? exclusions : assumptions).push(line.text);
  }
  return { assumptions, exclusions };
}
