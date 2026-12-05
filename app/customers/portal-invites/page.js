'use client';
import OwnerListPage from '../../../components/OwnerListPage';
import BackfillPortalInvitesPanel from '../../../components/BackfillPortalInvitesPanel';

export default function PortalInvitesPage() {
  return (
    <OwnerListPage title="Portal invites">
      <BackfillPortalInvitesPanel />
    </OwnerListPage>
  );
}
