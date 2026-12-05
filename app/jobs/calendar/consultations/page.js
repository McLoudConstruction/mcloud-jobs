'use client';
import OwnerListPage from '../../../../components/OwnerListPage';
import ConsultBookings from '../../../../components/ConsultBookings';

export default function ConsultationsPage() {
  return (
    <OwnerListPage title="Consultations">
      <ConsultBookings />
    </OwnerListPage>
  );
}
