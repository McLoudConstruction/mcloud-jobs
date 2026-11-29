'use client';
import { useParams } from 'next/navigation';
import EstimatePage from '../../../../components/estimate/EstimatePage';

export default function ProposalDocumentPage() {
  const { id } = useParams();
  return <EstimatePage jobId={id} />;
}
