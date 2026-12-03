'use client';
// Addresses from the earlier customer portal still arrive from old emails,
// bookmarks and notifications. Each one forwards to the same page for the
// customer's project. suffix: '' for Now, otherwise 'money', 'plan' and so on.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { usePortalAuth } from '../../lib/usePortalAuth';
import usePortalJobs, { SELECTED_KEY } from '../../lib/usePortalJobs';
import { takeReturnPath } from '../../lib/returnPath';
import { EMPTY, OFFICE_PHONE, OFFICE_TEL } from '../../lib/portalCopy';
import PortalShell from './PortalShell';
import LoadingScreen from '../LoadingScreen';

export default function PortalRedirect({ suffix = '' }) {
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { jobs, loaded } = usePortalJobs(session);

  useEffect(() => {
    if (!session || !loaded) return;
    // A sign in link lands on Now. Carry on to the page they were headed to.
    if (!suffix) {
      const next = takeReturnPath();
      if (next && !next.startsWith('/customerportal/projects')) { router.replace(next); return; }
    }
    if (!jobs.length) return;
    let wanted = new URLSearchParams(window.location.search).get('job');
    if (!wanted) { try { wanted = window.localStorage.getItem(SELECTED_KEY); } catch { /* private browsing */ } }
    const job = jobs.find(j => j.job_id === wanted) || jobs[0];
    router.replace(`/customerportal/${job.slug}${suffix ? `/${suffix}` : ''}`);
  }, [session, loaded, jobs, suffix, router]);

  if (loading || !session || !loaded || jobs.length) return <LoadingScreen />;
  const staff = session.user?.app_metadata?.role === 'admin';
  return (
    <PortalShell>
      <div className="pt-center">
        <h1 className="pt-headline">{staff ? 'Staff login' : 'Your home, in progress.'}</h1>
        <p>{staff ? EMPTY.staffAccount : EMPTY.noProjects}</p>
        {!staff && <p><a className="pt-go" href={OFFICE_TEL}>Call {OFFICE_PHONE}</a></p>}
      </div>
    </PortalShell>
  );
}
