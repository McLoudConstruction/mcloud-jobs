'use client';
import { usePortalAuth } from '../../../lib/usePortalAuth';
import useV3Redirect from '../../../lib/useV3Redirect';
import { useCustomerPortalJobs } from '../../../lib/useCustomerPortalJobs';
import CustomerPortalShell from '../../../components/CustomerPortalShell';
import PortalJobSwitcher from '../../../components/PortalJobSwitcher';
import PortalScheduleCard from '../../../components/PortalScheduleCard';
import NoActiveProjectNotice from '../../../components/NoActiveProjectNotice';
import CustomerBlackoutCard from '../../../components/CustomerBlackoutCard';
import LoadingScreen from '../../../components/LoadingScreen';

export default function CustomerSchedulePage() {
  const { session, loading } = usePortalAuth();
  useV3Redirect(session, 'plan');
  const { jobs, jobsLoaded, selectedJobId, setSelectedJobId, job } = useCustomerPortalJobs(session);

  if (loading || !session) return <LoadingScreen />;
  if (jobsLoaded && jobs.length === 0) return <CustomerPortalShell><NoActiveProjectNotice /></CustomerPortalShell>;

  return (
    <CustomerPortalShell customerName={job?.customer_name}>
      <div className="container container-wide" style={{ paddingTop: 24 }}>
        <PortalJobSwitcher jobs={jobs} selectedJobId={selectedJobId} setSelectedJobId={setSelectedJobId} />

        {job && <PortalScheduleCard jobId={job.id} />}
        {job && <CustomerBlackoutCard key={job.id} job={job} />}
      </div>
    </CustomerPortalShell>
  );
}
