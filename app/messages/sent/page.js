'use client';
import OwnerListPage from '../../../components/OwnerListPage';
import CommunicationsLogPanel from '../../../components/CommunicationsLogPanel';

export default function SentLogPage() {
  return (
    <OwnerListPage title="Sent log">
      <div className="card">
        <CommunicationsLogPanel />
      </div>
    </OwnerListPage>
  );
}
