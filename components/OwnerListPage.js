'use client';
import { useRequireAuth } from '../lib/useAuth';
import AppShell from './AppShell';
import LoadingScreen from './LoadingScreen';

// A plain page for one list. Who may open it is set in lib/permissions.js.
export default function OwnerListPage({ title, children }) {
  const { session, loading } = useRequireAuth();
  if (loading || !session) return <LoadingScreen />;
  return (
    <AppShell>
      <div className="container">
        <div className="top-actions"><h2 style={{ margin: 0, color: 'var(--heading)' }}>{title}</h2></div>
        {children}
      </div>
    </AppShell>
  );
}
