'use client';
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import JobsBoard from '../../components/v2/JobsBoard';
import { appHref } from '../../lib/links';

function Tracker() {
  const params = useSearchParams();
  const router = useRouter();
  const view = params.get('view');
  const oldLeadLink = ['leads', 'walkthroughs'].includes(view);
  // Bookmarks and emails from when leads were a view on Projects.
  useEffect(() => {
    if (!oldLeadLink) return;
    const keep = new URLSearchParams(params);
    keep.delete('view');
    router.replace(`${appHref('leads')}${keep.size ? `?${keep}` : ''}`);
  }, [oldLeadLink, params, router]);
  if (oldLeadLink) return null;
  return <JobsBoard />;
}

export default function JobTrackerPage() {
  return <Suspense fallback={null}><Tracker /></Suspense>;
}
