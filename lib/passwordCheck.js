import { createClient } from '@supabase/supabase-js';

// Checks a password without touching the session the app is running on.
export async function passwordIsRight(email, password) {
  const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'mc-unlock-check' } });
  const { error } = await check.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await check.auth.signOut({ scope: 'local' }).catch(() => {});
}
