'use client';
// Old portal pages send a customer to the matching v3 page once the switch is on.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import usePortalV3, { SELECTED_KEY } from './usePortalV3';

export default function useV3Redirect(session, suffix) {
  const router = useRouter();
  const { flag, jobs, loaded } = usePortalV3(session);
  useEffect(() => {
    if (!loaded || !flag || !jobs.length) return;
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('legacy') === '1') return;
    let saved = null;
    try { saved = window.localStorage.getItem(SELECTED_KEY); } catch { /* private browsing */ }
    const job = jobs.find(j => j.job_id === saved) || jobs[0];
    router.replace(`/customerportal/${job.slug}/${suffix}`);
  }, [loaded, flag, jobs, suffix, router]);
}
