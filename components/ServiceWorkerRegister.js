'use client';
import { useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { dropDevice } from '../lib/pushClient';

export default function ServiceWorkerRegister() {
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') dropDevice(); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Non-fatal — the app still works fully online without it, it
        // just won't have offline page caching.
      });
    }
  }, []);
  return null;
}
