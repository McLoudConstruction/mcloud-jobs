// The one way the subcontractor portal reads who is signed in, their work
// orders and their jobs. Works before and after migration 210: it asks for the
// new views first and falls back to the tables the portal used before.
import { exactPattern } from './teamPassword.js';

const MONEY = ['amount', 'invoiced_amount', 'paid_at', 'sub_invoice_storage_path', 'sub_invoice_filename', 'sub_invoice_uploaded_at', 'sub_signature'];

// Postgres "undefined table" or PostgREST "not in the schema cache".
export function isMissing(error) {
  if (!error) return false;
  return ['42P01', 'PGRST205', 'PGRST200', 'PGRST202', '42883'].includes(error.code) || /schema cache|does not exist/i.test(error.message || '');
}

// What a login of this role may be shown for one work order. The database
// does this itself once 210 has run. Before that, this keeps the screens honest.
export function shapeWorkOrder(row, role) {
  if (!row) return row;
  const progressOpen = row.progress_open ?? ['accepted', 'completed'].includes(row.status);
  if (role === 'admin') return { ...row, progress_open: progressOpen };
  const out = { ...row, progress_open: progressOpen };
  for (const key of MONEY) out[key] = null;
  if (out.status === 'invoiced' || out.status === 'paid') out.status = 'completed';
  return out;
}

export function shapeWorkOrders(list, role) {
  return (list || []).filter(w => w.status !== 'draft').map(w => shapeWorkOrder(w, role));
}

export function shapeJob(job) {
  return job ? { ...job, project_number: job.project_number || job.job_number || job.estimate_number || null } : job;
}

// Every company this email belongs to, Owner/Manager ones first.
export async function loadMemberships(client, email) {
  const { data, error } = await client.from('sub_portal_users').select('*, companies(*)').ilike('email', exactPattern(String(email || '').trim()));
  if (error) throw new Error(error.message);
  return (data || [])
    .filter(r => r.companies)
    .sort((a, b) => (a.role === b.role ? a.companies.company_name.localeCompare(b.companies.company_name) : a.role === 'admin' ? -1 : 1));
}

export const COMPANY_KEY = 'mcloud-sub-company';

export function pickMembership(memberships, wanted) {
  return memberships.find(m => m.company_id === wanted) || memberships[0] || null;
}

async function viewThenTable(viewQuery, tableQuery) {
  const first = await viewQuery();
  if (!first.error) return first.data;
  if (!isMissing(first.error)) throw new Error(first.error.message);
  const second = await tableQuery();
  if (second.error) throw new Error(second.error.message);
  return second.data;
}

export async function loadWorkOrders(client, companyId, role, jobId) {
  const build = table => () => {
    let q = client.from(table).select('*').eq('company_id', companyId);
    if (jobId) q = q.eq('job_id', jobId);
    return q.order('created_at', { ascending: false });
  };
  return shapeWorkOrders(await viewThenTable(build('sub_work_orders'), build('work_orders')), role);
}

export async function loadWorkOrder(client, id) {
  const build = table => () => client.from(table).select('*').eq('id', id).maybeSingle();
  const row = await viewThenTable(build('sub_work_orders'), build('work_orders'));
  return row && row.status !== 'draft' ? row : null;
}

export async function loadJobs(client) {
  const { data, error } = await client.from('sub_visible_jobs').select('*');
  if (error) throw new Error(error.message);
  return Object.fromEntries((data || []).map(j => [j.id, shapeJob(j)]));
}
