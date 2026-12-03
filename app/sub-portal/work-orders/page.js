'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabaseClient';
import { useSubPortalData } from '../../../lib/useSubPortalData';
import SubPortalShell from '../../../components/SubPortalShell';
import { WorkOrderRow } from '../dashboard/page';
import { WorkScreen } from '../../../components/sub2/Work';
import SubVersion from '../../../components/sub2/SubVersion';
import LoadingScreen from '../../../components/LoadingScreen';

function SubPortalWorkOrdersPage() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) { router.replace('/sub-portal/login'); return; }
      setSession(data.session);
      setLoading(false);
    });
  }, [router]);

  const { company, role, workOrders, jobsById, ready } = useSubPortalData(session);

  if (loading || !session || (ready && !company)) return <LoadingScreen />;
  if (!company) return null;

  return (
    <SubPortalShell company={company} role={role}>
      <div className="container container-wide" style={{ paddingTop: 24 }}>
        <div className="dash-section" style={{ paddingTop: 20 }}>
          <h3>All Work Orders</h3>
          {workOrders.length === 0 && <div className="empty-state">Nothing here yet.</div>}
          {workOrders.map(wo => (
            <WorkOrderRow key={wo.id} wo={wo} job={jobsById[wo.job_id]} role={role} />
          ))}
        </div>
      </div>
    </SubPortalShell>
  );
}

// The earlier screen, or the redesigned one when it is switched on.
export default function Page() {
  return <SubVersion Old={SubPortalWorkOrdersPage} Next={WorkScreen} />;
}
