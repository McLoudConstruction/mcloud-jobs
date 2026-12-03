'use client';
// Signed in customer's projects, from customer_portal_jobs() (customer safe
// columns only, never select('*') on jobs).
import { useEffect, useState, useCallback } from 'react';
import { supabase } from './supabaseClient';

export const SELECTED_KEY = 'mcloud-portal-selected-job';

export default function usePortalJobs(session) {
  const [jobs, setJobs] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('customer_portal_jobs');
    setJobs(error ? [] : data || []);
    setLoaded(true);
  }, []);

  useEffect(() => { if (session) load(); }, [session, load]);
  return { jobs, loaded, reload: load };
}
