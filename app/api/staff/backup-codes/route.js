import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from '../../../../lib/supabaseAdmin';
import { handleBackupCodes } from '../../../../lib/backupCodes';
import { passwordIsRight } from '../../../../lib/passwordCheck';

export async function POST(request) {
  try {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: 'Server not configured.' }, { status: 500 });
    const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { data: { user } = {}, error } = token ? await asCaller.auth.getUser(token) : { data: {} };
    if (error || !user) return Response.json({ error: 'Could not verify your session. Sign in again.' }, { status: 401 });
    const { action, code, password } = await request.json().catch(() => ({}));
    const result = await handleBackupCodes({ service: getAdminClient(), user, token, action, code, password, passwordIsRight });
    return Response.json(result.body, { status: result.status });
  } catch (err) {
    console.error('Backup codes failed:', err.message);
    return Response.json({ error: 'That did not work. Try again shortly.' }, { status: 500 });
  }
}
