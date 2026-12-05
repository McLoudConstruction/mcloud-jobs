// Server only. Works out who is asking: active staff, a subcontractor login, or
// neither. Customers never get push.
import { createClient } from '@supabase/supabase-js';
import { getAdminClient } from './supabaseAdmin';

export async function pushCaller(request) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return { status: 401, error: 'Not signed in.' };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { status: 500, error: 'Server not configured.' };

  const asCaller = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const { data: { user }, error } = await asCaller.auth.getUser(token);
  if (error || !user?.email) return { status: 401, error: 'Not signed in.' };

  const admin = getAdminClient();
  const email = user.email.trim().toLowerCase();
  const { data: staff, error: staffError } = await admin.from('staff_users').select('status').eq('id', user.id).maybeSingle();
  if (staffError) return { status: 500, error: staffError.message };
  if (staff) {
    if (staff.status === 'disabled') return { status: 403, error: 'This account is turned off.' };
    return { admin, user, email, audience: 'staff' };
  }
  const { data: subs, error: subError } = await admin.from('sub_portal_users').select('id').ilike('email', email.replace(/[\\%_]/g, '\\$&')).limit(1);
  if (subError) return { status: 500, error: subError.message };
  if (subs?.length) return { admin, user, email, audience: 'sub' };
  return { status: 403, error: 'Notifications are not available for this login.' };
}
