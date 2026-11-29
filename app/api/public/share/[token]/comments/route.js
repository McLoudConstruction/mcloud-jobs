import { getAdminClient } from '../../../../../../lib/supabaseAdmin';
import { readShareLink } from '../../../../../../lib/shareAccess';
import { checkFamilyComment, findItem, publicMessage } from '../../../../../../lib/itemThreads';
import { loadEstimate } from '../../../../../../lib/estimateLoad';
import { isSigned } from '../../../../../../lib/estimateModel';

export const dynamic = 'force-dynamic';

const HOURLY_LIMIT = 20;
const fail = (error, status) => Response.json({ error }, { status });

async function open(params) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { error: fail('Server not configured.', 500) };
  const admin = getAdminClient();
  // Only family links can read or write comments.
  const link = await readShareLink(admin, params?.token, ['family']);
  if (!link) return { error: fail('This link cannot be used for comments.', 403) };
  const { data: job } = await admin.from('jobs').select('*').eq('id', link.job_id).maybeSingle();
  if (!job || isSigned(job)) return { error: fail('Comments are closed on this estimate.', 403) };
  return { admin, link, job };
}

export async function GET(_request, { params }) {
  const { admin, job, error } = await open(params);
  if (error) return error;
  const { data, error: failed } = await admin.from('job_questions').select('*').eq('job_id', job.id).not('context_id', 'is', null).order('created_at').limit(300);
  if (failed) return fail('Comments could not be loaded.', 500);
  return Response.json({ messages: (data || []).map(publicMessage) });
}

export async function POST(request, { params }) {
  try {
    const { admin, link, job, error } = await open(params);
    if (error) return error;
    const { value, error: invalid } = checkFamilyComment(await request.json().catch(() => null));
    if (invalid) return fail(invalid, 400);

    const since = new Date(Date.now() - 3600000).toISOString();
    const { count } = await admin.from('job_questions').select('id', { count: 'exact', head: true }).eq('share_link_id', link.id).gte('created_at', since);
    if ((count || 0) >= HOURLY_LIMIT) return fail('That is a lot of comments. Please try again later.', 429);

    let proposal = null;
    if (link.proposal_id) {
      const { data } = await admin.from('proposals').select('*').eq('id', link.proposal_id).eq('job_id', job.id).maybeSingle();
      if (!data) return fail('This estimate is no longer available.', 404);
      proposal = data;
    }
    const { data: financials } = await admin.from('job_financials').select('contract_price').eq('job_id', job.id).maybeSingle();
    const doc = await loadEstimate(admin, { job, contractPrice: financials?.contract_price, proposal });
    const label = findItem(doc, value.kind, value.id);
    if (!label) return fail('That item could not be found.', 400);

    const { error: failed } = await admin.from('job_questions').insert({
      job_id: job.id,
      customer_email: job.customer_email || job.billing_email || '',
      sender: 'customer',
      message: value.message,
      author_name: value.name,
      share_link_id: link.id,
      context_kind: value.kind,
      context_id: value.id,
      context_label: label.slice(0, 200),
    });
    if (failed) throw new Error(failed.message);
    return Response.json({ ok: true });
  } catch {
    return fail('Your comment did not send. Please try again.', 500);
  }
}
