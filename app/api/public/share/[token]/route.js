import { getAdminClient } from '../../../../../lib/supabaseAdmin';
import { loadEstimate } from '../../../../../lib/estimateLoad';
import { isSigned } from '../../../../../lib/estimateModel';
import { companyProfile } from '../../../../../lib/companyProfile';
import { canSignOnce } from '../../../../../lib/signOnce';
import { pendingInviteLabel } from '../../../../../lib/portalInviteQueue';

export const dynamic = 'force-dynamic';

// Public, no-login read for a share link. The token is the only credential:
// it resolves to exactly one link row, and that row decides what (and only
// what) is returned — a proposal, or the photos in one named folder. The job
// row is never returned as it is: an estimate goes out through
// buildEstimateDocument, which picks each customer field by name, so internal
// columns (costs, notes, other contacts) can't leak by being added later.

const SIGNED_URL_SECONDS = 6 * 60 * 60;

function gone(message, status = 410) {
  return Response.json({ error: message }, { status });
}

async function companyFor(admin) {
  const { data } = await admin.from('app_settings').select('*').eq('id', 1).maybeSingle();
  return companyProfile(data || {});
}

export async function GET(_request, { params }) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return gone('Server not configured.', 500);
    const token = params?.token;
    if (!token || token.length < 20) return gone('This link is not valid.', 404);

    const admin = getAdminClient();
    const { data: link } = await admin.from('share_links').select('*').eq('token', token).maybeSingle();
    if (!link) return gone('This link is not valid.', 404);
    if (link.revoked_at) return gone('This link has been turned off. Please contact McLoud Construction for a new one.');
    if (new Date(link.expires_at) < new Date()) return gone('This link has expired. Please contact McLoud Construction for a new one.');

    // Best-effort view tracking — never blocks the page.
    admin.from('share_links').update({
      view_count: (link.view_count || 0) + 1,
      first_viewed_at: link.first_viewed_at || new Date().toISOString(),
      last_viewed_at: new Date().toISOString(),
    }).eq('id', link.id).then(() => {}, () => {});

    const { data: job } = await admin
      .from('jobs')
      .select('*')
      .eq('id', link.job_id)
      .maybeSingle();
    if (!job) return gone('This link is not valid.', 404);

    // The saved price lives in job_financials (migration 062). jobs.contract_price
    // is an old column that new saves no longer update.
    const { data: financials } = await admin
      .from('job_financials')
      .select('contract_price')
      .eq('job_id', link.job_id)
      .maybeSingle();

    const expiresAt = link.expires_at;

    if (link.kind === 'photo_folder') {
      const { data: photos } = await admin
        .from('job_photos')
        .select('id, storage_path, source_bucket, created_at, derived_from_photo_id')
        .eq('job_id', link.job_id)
        .eq('folder', link.folder)
        .order('created_at', { ascending: true });

      const resolved = await Promise.all((photos || []).map(async p => {
        const { data } = await admin.storage.from(p.source_bucket || 'job-photos').createSignedUrl(p.storage_path, SIGNED_URL_SECONDS);
        return data?.signedUrl ? { id: p.id, url: data.signedUrl, createdAt: p.created_at } : null;
      }));

      return Response.json({
        kind: 'photo_folder',
        expiresAt,
        folder: link.folder,
        customerName: job.customer_name,
        projectAddress: job.project_address,
        photos: resolved.filter(Boolean),
      });
    }

    // ── proposal ──
    let proposal = null;
    if (link.proposal_id) {
      const { data } = await admin
        .from('proposals')
        .select('id, name, scope_items, additional_terms, contract_price')
        .eq('id', link.proposal_id)
        .eq('job_id', link.job_id)
        .maybeSingle();
      proposal = data;
      if (!proposal) return gone('This proposal is no longer available.', 404);
      if (link.kind !== 'family') admin.from('proposals').update({ viewed_at: new Date().toISOString() }).eq('id', proposal.id).is('viewed_at', null).then(() => {}, () => {});
    } else if (link.kind !== 'family') {
      admin.rpc('mark_proposal_viewed', { target_job_id: job.id }).then(() => {}, () => {}); // same RPC the portal calls; best-effort
    }

    // Once the contract is signed the project lives in the signed in portal,
    // so the link only says where to go.
    if (isSigned(job)) {
      return Response.json({ kind: 'signed', jobId: job.id, expiresAt, family: link.kind === 'family', inviteWhen: await pendingInviteLabel(admin, job.id), company: await companyFor(admin) });
    }

    // Materials shown on the document: description + photo only, no prices.
    // Read in full and filtered here: lines that still belong to an Option
    // (group_id), or to a Choice that is not picked, are left out.
    const { data: materialRows } = await admin
      .from('job_estimate_items')
      .select('*')
      .eq('job_id', link.job_id)
      .eq('category', 'material');
    const materialLines = (materialRows || []).filter(m => !m.group_id
      && (!m.option_id || m.option_id === job.selected_scope_option_id)
      && (m.image_url || m.image_storage_path))
      .map(m => ({ description: m.description, image_url: m.image_url, image_storage_path: m.image_storage_path }));

    let preparer = null;
    if (job.prepared_by) {
      const { data } = await admin.from('staff_users').select('full_name, bio, photo_storage_path').eq('id', job.prepared_by).maybeSingle();
      preparer = data;
    }
    const document = await loadEstimate(admin, {
      job, contractPrice: financials?.contract_price, proposal, preparer,
      materialRows: materialLines,
    });
    // A forwarded link does not need the billing address.
    document.client.addressLines = [];
    // Read with select('*') so this works before migration 199 has been run.
    const { data: settings } = await admin.from('app_settings').select('*').eq('id', 1).maybeSingle();
    const family = link.kind === 'family';
    const once = !!settings?.feature_sign_once;
    return Response.json({
      kind: 'proposal', family, expiresAt, document,
      logoUrl: settings?.logo_url || null,
      signOnce: !family && canSignOnce({ enabled: once, doc: document }),
      namedSigner: once && !!job.signer_email,
      expired: once && document.daysLeft !== null && document.daysLeft < 0,
    });
  } catch (err) {
    return Response.json({ error: 'Something went wrong loading this link.' }, { status: 500 });
  }
}
