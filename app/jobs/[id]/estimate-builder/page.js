'use client';
import { useParams } from 'next/navigation';
import { useRequireAuth } from '../../../../lib/useAuth';
import AppShell from '../../../../components/AppShell';
import EstimateBuilder from '../../../../components/builder/EstimateBuilder';

export default function EstimateBuilderPage() {
  const { session, loading } = useRequireAuth();
  const { id } = useParams();
  if (loading || !session) return null;
  return (
    <AppShell>
      <EstimateBuilder key={id} jobId={id} />
    </AppShell>
  );
}
