'use client';
import { useParams } from 'next/navigation';
import InvoicePage from '../../../../components/billing/InvoicePage';

export default function InvoiceDocumentPage() {
  const { id } = useParams();
  return <InvoicePage jobId={id} />;
}
