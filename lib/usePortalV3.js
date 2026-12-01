'use client';
// Signed in customer's projects for portal v3, from customer_portal_jobs()
// (customer safe columns only, never select('*') on jobs), plus the on/off
// switch. flag: null while asking.
import { useEffect, useState, useCallback } from 'react';
import { supabase } from './supabaseClient';

export const SELECTED_KEY = 'mcloud-portal-selected-job';

export default function usePortalV3(session) {
  const [flag, setFlag] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const [{ data: on, error: flagError }, { data, error }] = await Promise.all([supabase.rpc('portal_v3_enabled'), supabase.rpc('customer_portal_jobs')]);
    setFlag(!flagError && !!on);
    setJobs(error ? [] : data || []);
    setLoaded(true);
  }, []);

  useEffect(() => { if (session) load(); }, [session, load]);
  return { flag, jobs, loaded, reload: load };
}
