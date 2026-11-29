'use client';
import { useParams } from 'next/navigation';
import InvoicePage from '../../../../../components/billing/InvoicePage';

export default function DrawInvoiceDocumentPage() {
  const { id, invoiceId } = useParams();
  return <InvoicePage jobId={id} invoiceId={invoiceId} />;
}
