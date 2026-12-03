'use client';
import { useParams } from 'next/navigation';
import { useRequireAuth } from '../../../../lib/useAuth';
import AppShell from '../../../../components/AppShell';
import EstimateBuilder from '../../../../components/builder/EstimateBuilder';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function EstimateBuilderPage() {
  const { session, loading } = useRequireAuth();
  const { id } = useParams();
  if (loading || !session) return <LoadingScreen />;
  return (
    <AppShell>
      <EstimateBuilder key={id} jobId={id} />
    </AppShell>
  );
}
