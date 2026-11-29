'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { hasOpenPicks } from '../lib/openPicks';

// Shown above the contract signature while the estimate still has Choices or
// Options that were never submitted (the contract would show the wrong scope
// and price), or while a required approval is missing. Customers are also
// stopped by the database (migrations 182 and 187).
export default function PendingPicksNotice({ job, isStaff }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    if (!job || job.estimate_groups_submitted_at) { setOpen(false); return undefined; }
    (async () => {
      const [{ count: choices }, { count: options }] = await Promise.all([
        supabase.from('estimate_scope_options').select('id', { count: 'exact', head: true }).eq('job_id', job.id),
        supabase.from('estimate_groups').select('id', { count: 'exact', head: true }).eq('job_id', job.id),
      ]);
      if (live) setOpen(hasOpenPicks(job, choices || 0, options || 0));
    })();
    return () => { live = false; };
  }, [job]);

  const unapproved = !!job?.estimate_approval_required && !job.estimate_approved_at;
  if (!open && !unapproved) return null;
  return (
    <div className="no-print" style={{ border: '1px solid #9B773D', background: '#faf6ec', borderRadius: 6, padding: '12px 14px', marginBottom: 14, fontSize: 13.5, lineHeight: 1.5, color: '#1C1B19' }}>
      {unapproved ? (isStaff
        ? 'The customer has not approved the estimate yet. They cannot sign online until they do. You can still record signatures in person.'
        : <>Please approve your estimate before signing. <a href={`/jobs/${job.id}/proposal`}>Open your estimate</a>, approve it, then come back to sign.</>
      ) : isStaff
        ? 'The customer has not submitted their selections yet, so this contract still shows the earlier scope and price.'
        : <>Your selections have not been submitted yet. <a href={`/jobs/${job.id}/proposal`}>Open your estimate</a>, make your picks and submit them, then come back to sign.</>}
    </div>
  );
}
