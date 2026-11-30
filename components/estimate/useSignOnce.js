'use client';
// Whether one signature signing is switched on. null while asking. Answers
// false before migration 199 has been run.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';

export default function useSignOnce() {
  const [on, setOn] = useState(null);
  useEffect(() => {
    let live = true;
    supabase.rpc('sign_once_enabled').then(({ data, error }) => { if (live) setOn(!error && !!data); });
    return () => { live = false; };
  }, []);
  return on;
}
