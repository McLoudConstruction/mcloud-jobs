// Insurance policies listed on a subcontractor application. Shared by the
// form, the server that saves it, the office screens and certificate requests.
export const MAIN_POLICIES = ['gl', 'wc', 'auto']; // each must be answered
export const EXEMPT_POLICIES = ['wc', 'auto'];     // may be claimed exempt
// Why a sub says a policy is not needed. 'other' asks them to say why.
export const EXEMPT_REASONS = {
  wc: ['wc_single_llc', 'wc_llc_rejected', 'wc_sole', 'wc_partners', 'wc_officers', 'wc_threshold', 'other'],
  auto: ['auto_none', 'auto_personal', 'auto_nodriving', 'other'],
};
export const REASON_NAMES = {
  wc_single_llc: 'Single member LLC with no employees', wc_sole: 'Sole proprietor with no employees',
  wc_partners: 'Partnership with no employees besides the partners', wc_llc_rejected: 'LLC members only, and all have rejected coverage',
  wc_officers: 'Corporation with only one or two owners working, withdrawn from coverage',
  wc_threshold: 'Below the state employee or payroll minimum', auto_none: 'The business owns and leases no vehicles',
  auto_personal: 'We only drive personal vehicles on personal auto policies', auto_nodriving: 'No vehicles are used for our work', other: 'Other',
};
export const SPECIALTY_TYPES = ['pollution', 'professional', 'installation', 'equipment', 'other'];
export const POLICY_TYPES = [...MAIN_POLICIES, 'umbrella', ...SPECIALTY_TYPES];
export const POLICY_NAMES = {
  gl: 'General liability', wc: "Workers' comp", auto: 'Commercial auto', umbrella: 'Umbrella or excess liability',
  pollution: 'Pollution liability', professional: 'Professional liability', installation: 'Builders risk or installation floater',
  equipment: 'Tools and equipment', other: 'Other policy',
};
export const AGENT_FIELDS = ['agency', 'agent_name', 'agent_email', 'agent_phone', 'fax'];
export const POLICY_FIELDS = ['policy_number', 'carrier', ...AGENT_FIELDS, 'issue_date', 'effective_date', 'expiry_date'];
export const REQUIRED_FIELDS = ['policy_number', 'carrier', 'agent_name', 'agent_email', 'agent_phone', 'effective_date', 'expiry_date'];

const EMAIL = /^\S+@\S+\.\S+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max = 200) => String(v || '').trim().slice(0, max) || null;

// ---- The form. A row may borrow from a row above it: sameAs is
// '', 'policy:<id>' (all of it) or 'agent:<id>' (just the agent).
export const blankRow = (type, id = type) => ({ id, type, exempt: false, exempt_code: '', exempt_note: '', sameAs: '', description: '', ...Object.fromEntries(POLICY_FIELDS.map(f => [f, ''])) });
export const startingRows = () => [...MAIN_POLICIES, 'umbrella'].map(type => blankRow(type));

export const isBlank = row => !row.sameAs && [...POLICY_FIELDS, 'description'].every(f => !String(row[f] || '').trim());

// Rows above this one that have something to borrow.
export function sourcesFor(rows, index) {
  return rows.slice(0, index).filter(r => !r.exempt && (r.type === 'gl' || !isBlank(r)));
}

export function resolveRow(rows, index) {
  const row = rows[index];
  const [kind, id] = String(row.sameAs || '').split(':');
  const from = rows.findIndex(r => r.id === id);
  if (!kind || from < 0 || from >= index || rows[from].exempt) return { ...row };
  const source = resolveRow(rows, from);
  const take = kind === 'policy' ? POLICY_FIELDS : AGENT_FIELDS;
  const out = { ...row, ...Object.fromEntries(take.map(f => [f, source[f]])) };
  if (kind === 'policy') out.same_policy_as = source.type;
  return out;
}

// The first thing wrong with one listed policy, as { field, problem }.
export function policyProblem(policy) {
  const missing = REQUIRED_FIELDS.find(f => !String(policy[f] || '').trim());
  if (missing) return { field: missing, problem: 'missing' };
  if (!EMAIL.test(String(policy.agent_email).trim())) return { field: 'agent_email', problem: 'email' };
  const badDate = ['issue_date', 'effective_date', 'expiry_date'].find(f => policy[f] && !DATE.test(policy[f]));
  if (badDate) return { field: badDate, problem: 'missing' };
  if (policy.expiry_date <= policy.effective_date) return { field: 'expiry_date', problem: 'order' };
  return null;
}

export function formProblem(rows) {
  for (const [i, row] of rows.entries()) {
    if (row.exempt) {
      if (!row.exempt_code) return { row, field: 'exempt_code', problem: 'missing' };
      if (row.exempt_code === 'other' && !row.exempt_note.trim()) return { row, field: 'exempt_note', problem: 'missing' };
      continue;
    }
    if (row.type !== 'gl' && isBlank(row)) {
      if (MAIN_POLICIES.includes(row.type)) return { row, problem: 'answer' };
      continue;
    }
    const bad = policyProblem(resolveRow(rows, i));
    if (bad) return { row, ...bad };
  }
  return null;
}

// What gets sent: exempt claims, and every row with something in it.
export function answeredPolicies(rows) {
  return rows.flatMap((row, i) => {
    if (row.exempt) return [{ type: row.type, carried: false, exempt_code: row.exempt_code, exempt_note: row.exempt_note }];
    if (row.type !== 'gl' && isBlank(row)) return [];
    const { id, sameAs, exempt, exempt_code: code, exempt_note: note, ...rest } = resolveRow(rows, i);
    return [{ ...rest, carried: true }];
  });
}

// ---- The server. Cleans what came from the browser: { policies } or { error }.
// An empty list is the earlier form, which only names one agent.
export function normalizePolicies(list) {
  if (!Array.isArray(list) || !list.length) return { policies: [] };
  const policies = [];
  for (const raw of list.slice(0, 12)) {
    const type = raw?.type;
    if (!POLICY_TYPES.includes(type)) return { error: 'Check the insurance section and try again.' };
    if (raw.carried === false) {
      if (!EXEMPT_POLICIES.includes(type)) return { error: `${POLICY_NAMES[type]} details are needed.` };
      const code = raw.exempt_code;
      const note = text(raw.exempt_note, 300);
      if (!EXEMPT_REASONS[type].includes(code) || (code === 'other' && !note)) return { error: `Choose why you are exempt from ${POLICY_NAMES[type].toLowerCase()}.` };
      policies.push({ type, carried: false, exempt_code: code, exempt_reason: code === 'other' ? `Other: ${note}` : REASON_NAMES[code] });
      continue;
    }
    const policy = { type, carried: true };
    for (const f of POLICY_FIELDS) policy[f] = text(raw[f]);
    if (policy.agent_email) policy.agent_email = policy.agent_email.toLowerCase();
    if (type === 'other') policy.description = text(raw.description, 100);
    if (POLICY_TYPES.includes(raw.same_policy_as)) policy.same_policy_as = raw.same_policy_as;
    if (policyProblem(policy)) return { error: `Check the ${POLICY_NAMES[type].toLowerCase()} details. Policy number, carrier, agent name, email and phone, and dates are needed.` };
    policies.push(policy);
  }
  const missing = MAIN_POLICIES.find(type => !policies.some(p => p.type === type));
  if (missing) return { error: `Answer the ${POLICY_NAMES[missing].toLowerCase()} section.` };
  return { policies };
}

// ---- After it is saved.
export const exemptPolicies = policies => (policies || []).filter(p => p.carried === false && EXEMPT_POLICIES.includes(p.type));
// Certificates not to chase while the office follows up on an exemption.
export const exemptDocTypes = policies => exemptPolicies(policies).map(p => `coi_${p.type}`);

// One certificate request per agent, each listing only their certificates.
export function certificateRequests(company, items) {
  const byEmail = new Map();
  for (const item of items.filter(k => k.startsWith('coi_'))) {
    const policy = (company?.insurance_policies || []).find(p => p.carried && `coi_${p.type}` === item);
    const email = String(policy?.agent_email || company?.agent_email || '').trim().toLowerCase();
    if (!email) continue;
    if (!byEmail.has(email)) byEmail.set(email, { email, name: policy?.agent_email ? policy.agent_name : company.agent_name, items: [] });
    byEmail.get(email).items.push(item);
  }
  return [...byEmail.values()];
}
