'use client';
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

// Whether the hold flag and Completed table are switched on. Off before 197.
export function useJobHoldOn(ready = true) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!ready) return undefined;
    let mounted = true;
    supabase.from('app_settings').select('*').eq('id', 1).maybeSingle()
      .then(({ data }) => { if (mounted) setOn(!!data?.feature_job_hold); });
    return () => { mounted = false; };
  }, [ready]);
  return on;
}
