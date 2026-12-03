import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { checkComplianceFile, safeFileName } from '../../../../lib/compliance';
import { AGENT_TYPES } from '../../../../lib/subOnboarding';

// The insurance agent's upload page. The private token is the only key, and it
// can do two things: say which certificates are needed, and add one for review.
const BUCKET = 'subcontractor-docs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const gone = () => Response.json({ error: 'This link is not valid or has expired.' }, { status: 404 });

async function lookup(supabase, token) {
  if (!UUID.test(token || '')) return null;
  const { data, error } = await supabase.rpc('agent_doc_request', { token_in: token });
  if (error) throw error;
  return data;
}

export async function GET(request) {
  try {
    const found = await lookup(getAdminClient(), new URL(request.url).searchParams.get('token'));
    if (!found) return gone();
    return Response.json({ companyName: found.company_name, items: found.items });
  } catch {
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const supabase = getAdminClient();
    const found = await lookup(supabase, body.token);
    if (!found) return gone();
    if (!AGENT_TYPES.includes(body.docType)) return Response.json({ error: 'Choose a certificate type.' }, { status: 400 });
    const folder = `compliance/${found.company_id}`;

    if (body.action === 'sign') {
      const check = checkComplianceFile({ name: body.fileName, type: body.contentType, size: Number(body.size) });
      if (!check.ok) return Response.json({ error: check.error }, { status: 400 });
      const path = `${folder}/agent-${body.docType}-${Date.now()}-${safeFileName(body.fileName)}`;
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return Response.json({ path, uploadToken: data.token, contentType: check.contentType });
    }

    const path = String(body.path || '');
    const name = path.slice(folder.length + 1);
    if (!path.startsWith(`${folder}/agent-`) || name.includes('/')) return Response.json({ error: 'Invalid file.' }, { status: 400 });
    const { data: files } = await supabase.storage.from(BUCKET).list(folder, { search: name });
    if (!files?.some(f => f.name === name)) return Response.json({ error: 'The file did not arrive. Try again.' }, { status: 400 });
    const { error } = await supabase.rpc('submit_agent_compliance_doc', {
      token_in: body.token, doc_type_in: body.docType, storage_path_in: path, file_name_in: String(body.fileName || name),
      expires_at_in: body.expiresAt || null, carrier_in: body.carrier || null, policy_number_in: body.policy || null,
    });
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  }
}
