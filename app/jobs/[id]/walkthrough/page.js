'use client';
import { useParams } from 'next/navigation';
import { useRequireAuth } from '../../../../lib/useAuth';
import AppShell from '../../../../components/AppShell';
import Walkthrough from '../../../../components/v2/Walkthrough';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function WalkthroughPage() {
  const { id } = useParams();
  const { session, loading } = useRequireAuth();
  if (loading || !session) return <LoadingScreen />;
  return (
    <AppShell>
      <div className="container">
        <Walkthrough jobId={id} session={session} />
      </div>
    </AppShell>
  );
}
