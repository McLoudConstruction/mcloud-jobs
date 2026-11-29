'use client';
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from './supabaseClient';

const StaffAuthContext = createContext({ session: null, role: null, status: null, fullName: null, photoPath: null, email: null, loading: true, refresh: async () => {} });

// Fetched once for the whole app (mounted in the root layout) instead of
// per-page, since nearly every internal page and AppShell itself both
// need the caller's staff role. fullName is exposed here too so any
// generated document (change orders, work orders, etc.) can autofill the
// "contractor side" signer name from whoever is actually logged in,
// instead of a hardcoded name.
export function StaffAuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [role, setRole] = useState(null);
  const [status, setStatus] = useState(null);
  const [fullName, setFullName] = useState(null);
  const [photoPath, setPhotoPath] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadStaffRow = useCallback(async (sess) => {
    if (!sess) {
      setRole(null);
      setStatus(null);
      setFullName(null);
      return;
    }
    const { data, error } = await supabase.from('staff_users').select('role, status, full_name').eq('id', sess.user.id).maybeSingle();

    if (error && (error.code === '42P01' || /relation .* does not exist/i.test(error.message || ''))) {
      // staff_users migration hasn't been run yet on this environment —
      // fall back to the old flat admin flag so deploy order (code before
      // migration) doesn't lock everyone out. Run migration 079 to move
      // off of this.
      const legacyAdmin = sess.user.app_metadata?.role === 'admin';
      setRole(legacyAdmin ? 'owner' : null);
      setStatus(legacyAdmin ? 'active' : null);
      setFullName(null);
      return;
    }

    if (!data) {
      // Table exists but this account has no staff_users row yet — no
      // more silent fallback to app_metadata once the table is live;
      // access must be explicitly granted by an Owner.
      setRole(null);
      setStatus(null);
      setFullName(null);
      return;
    }

    setRole(data.role);
    setStatus(data.status);
    setFullName(data.full_name);
    // Read on its own so sign in still works before migration 183 adds it.
    const { data: photo } = await supabase.from('staff_users').select('photo_storage_path').eq('id', sess.user.id).maybeSingle();
    setPhotoPath(photo?.photo_storage_path || null);
  }, []);

  // Re-reads the caller's staff row, e.g. after they change their own name on
  // the Account page, so the header initials and menu update at once.
  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await loadStaffRow(data.session);
  }, [loadStaffRow]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await loadStaffRow(data.session);
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      setSession(newSession);
      await loadStaffRow(newSession);
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [loadStaffRow]);

  return (
    <StaffAuthContext.Provider value={{ session, role, status, fullName, photoPath, email: session?.user?.email || null, loading, refresh }}>
      {children}
    </StaffAuthContext.Provider>
  );
}

export function useStaffAuth() {
  return useContext(StaffAuthContext);
}
