'use client';
import { useParams } from 'next/navigation';
import EstimatePage from '../../../../../components/estimate/EstimatePage';

// The same estimate, for one specific saved version.
export default function IndividualProposalDocumentPage() {
  const { id, proposalId } = useParams();
  return <EstimatePage jobId={id} proposalId={proposalId} />;
}
