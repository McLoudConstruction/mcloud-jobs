// What happens when a job becomes Approved by hand: a project number, then draft
// invoices from the payment terms. Nothing is sent to anyone.
import { assignNextProjectNumber } from './assignProjectNumber';
import { effectiveTerms, invoiceDrafts } from './paymentTerms';

export async function draftInvoices(supabase, job, price, settings) {
  const total = Math.round(parseFloat(price) * 100) / 100;
  if (!(total > 0)) return;
  const { data: existing, error: readError } = await supabase.from('invoices').select('id').eq('job_id', job.id).limit(1);
  if (readError) throw new Error(readError.message);
  if (existing?.length) return;
  // One invoice per payment in this estimate's terms (or the company default),
  // rounded so they add up to the contract price exactly.
  const drafts = invoiceDrafts(effectiveTerms(job, settings).terms, total);
  const { error } = await supabase.from('invoices').insert(drafts.map(d => ({ job_id: job.id, ...d, status: 'not_sent' })));
  if (error) throw new Error(error.message);
}

export async function ensureProjectNumber(job) {
  if (job.project_number) return;
  await assignNextProjectNumber(job.id, job.project_type === 'commercial' ? 'commercial' : 'residential');
}
