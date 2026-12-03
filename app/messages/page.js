'use client';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../../components/AppShell';
import InboxConversations from '../../components/InboxConversations';
import LoadingScreen from '../../components/LoadingScreen';

// The overall Inbox: every email, customer portal message and subcontractor
// message across all jobs, plus system emails that do not belong to a job.
// Alerts have their own page.
export default function MessagesPage() {
  const { session, loading } = useRequireAuth();
  if (loading || !session) return <LoadingScreen />;
  return (
    <AppShell>
      <div className="container lt lt-flush">
        <h1 className="lt-sr">Inbox</h1>
        <InboxConversations session={session} />
      </div>
    </AppShell>
  );
}
