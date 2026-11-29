import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from './supabaseAdmin';
import { staffGate } from './staffRules';

// Server-side sign-in check for API routes that only staff may call.
// Returns null when the caller is allowed, otherwise a ready-made Response:
//
//   const blocked = await blockNonStaff(request);
//   if (blocked) return blocked;
export async function blockNonStaff(request) {
  const header = request.headers.get('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ error: 'Not signed in.' }, { status: 401 });
  try {
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    const { data: { user }, error } = await anon.auth.getUser(token);
    if (error || !user) return Response.json({ error: 'Not signed in.' }, { status: 401 });
    const { data: staff, error: staffError } = await getAdminClient()
      .from('staff_users').select('id, status').eq('id', user.id).maybeSingle();
    if (staffError) return Response.json({ error: 'Could not check your account. Try again.' }, { status: 500 });
    if (!staffGate(user, staff)) return Response.json({ error: 'Only staff can do this.' }, { status: 403 });
    return null;
  } catch (err) {
    return Response.json({ error: err.message || 'Sign-in check failed.' }, { status: 500 });
  }
}
