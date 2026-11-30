'use client';
// The signed in estimate, for the customer and for staff previewing it.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useDocumentAuth } from '../../lib/useDocumentAuth';
import useEstimate, { useSelection } from './useEstimate';
import Shell from './Shell';
import EstimateView from './EstimateView';
import NextSteps from './NextSteps';
import DocBackLink from '../DocBackLink';
import SendDocModal from '../SendDocModal';
import ShareLinkButton from '../ShareLinkButton';
import LegacyProposal from './LegacyProposal';
import LegacySavedProposal from './LegacySavedProposal';
import { downloadEstimatePdf, estimatePdfBase64 } from './pdfActions';
import { estimatePdfName } from '../../lib/pdf/estimatePdfName';
import { jobHref } from '../../lib/links';
import { isSigned } from '../../lib/estimateModel';
import { signedPortalPath, wantsDocument } from '../../lib/portalHandoff';
import { ApprovedNotice } from './Approved';
import ItemThread from './ItemThread';
import FamilyLinkButton from './FamilyLinkButton';
import useEngagement from './useEngagement';
import BookCall from './BookCall';
import SignerCard from './SignerCard';
import useSignOnce from './useSignOnce';
import { SITE_URL } from '../../lib/brand/email';
import { useSignedInComments } from './useComments';
import { notify } from '../../lib/dialogs';

export default function EstimatePage({ jobId, proposalId = null }) {
  const { session, loading: authLoading } = useDocumentAuth();
  const isAdmin = session?.user?.app_metadata?.role === 'admin';
  const estimate = useEstimate({ jobId, proposalId, enabled: !!session });
  const { doc, job, proposal, approval } = estimate;
  const save = !isAdmin && !!doc?.open;
  const router = useRouter();
  const signOnce = useSignOnce();
  // Once the contract is signed, a customer arriving from an old link lands in
  // their project portal. The document is one tap away from there.
  const handOff = !!job && !isAdmin && isSigned(job) && typeof window !== 'undefined' && !wantsDocument(window.location.search);
  const picks = useSelection({ doc, jobId, save, onSubmitted: estimate.reload });
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (handOff) router.replace(signedPortalPath(jobId));
  }, [handOff, router, jobId]);

  // Records that the customer has seen it. Staff previews do not count.
  useEffect(() => {
    if (!session || isAdmin) return;
    if (proposalId) supabase.rpc('mark_proposal_doc_viewed', { target_proposal_id: proposalId }).then(() => {}, () => {});
    else supabase.rpc('mark_proposal_viewed', { target_job_id: jobId }).then(() => {}, () => {});
  }, [session, isAdmin, jobId, proposalId]);

  const comments = useSignedInComments({ jobId, job, session, isAdmin, enabled: !!session && !!doc });
  const tracking = useEngagement({
    ready: !!doc && !approval,
    send: session && !isAdmin ? events => supabase.from('estimate_engagement_events')
      .insert(events.map(e => ({ ...e, job_id: jobId, proposal_id: proposalId, viewer: 'customer' }))).then(() => {}) : null,
  });

  if (authLoading || !session || handOff) return null;
  if (estimate.legacy) return proposalId ? <LegacySavedProposal /> : <LegacyProposal />;
  if (!doc) {
    return (
      <Shell>
        <p className="cx-center" role={estimate.error ? 'alert' : 'status'}>{estimate.error || 'Opening your estimate…'}</p>
      </Shell>
    );
  }

  async function download() {
    setDownloading(true);
    try { tracking.onDownload(); await downloadEstimatePdf(doc); } catch (err) { notify(`The PDF could not be made: ${err.message}`); } finally { setDownloading(false); }
  }

  async function recordSent() {
    const sentAt = new Date().toISOString();
    let failed = null;
    if (proposalId) failed = (await supabase.from('proposals').update({ sent_at: sentAt }).eq('id', proposalId)).error;
    // Follow up reminders key off the job, so it is marked sent as well.
    const { error } = await supabase.from('jobs').update({ proposal_sent_at: sentAt }).eq('id', jobId);
    setJustSent(true);
    if (failed || error) notify(`The email sent, but recording it as sent did not save: ${(failed || error).message}`);
    estimate.reload();
  }

  const label = `Project #${job.project_number || ''}${proposal ? ` (${proposal.name})` : ''}`;
  return (
    <Shell
      company={doc.company}
      back={<DocBackLink fallbackHref={isAdmin ? jobHref(jobId, 'proposals') : '/customerportal/projects'} className="cx-btn cx-btn-small" />}
      actions={(
        <>
          <button type="button" className="cx-btn cx-btn-small" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download PDF'}</button>
          {isAdmin && <button type="button" className="cx-btn cx-btn-small cx-btn-primary" onClick={() => setModalOpen(true)}>{justSent ? 'Sent' : 'Send to Customer'}</button>}
          <ShareLinkButton kind="proposal" jobId={jobId} proposalId={proposalId || undefined} customerName={job.customer_contact || job.customer_name} clientFirstName={job.client_first_name} className="cx-btn cx-btn-small" />
        </>
      )}
    >
      <EstimateView
        doc={doc}
        picks={{ ...picks, save }}
        readOnly={!!approval}
        afterProject={<ApprovedNotice approval={approval} />}
        onOpen={tracking.onOpen}
        lineExtra={comments ? line => (line.id ? <ItemThread item={{ kind: 'line', id: line.id, label: line.text }} comments={comments} count={comments.threads[line.id]?.length || 0} /> : null) : undefined}
        itemExtra={comments ? item => <ItemThread item={item} comments={comments} /> : undefined}
        nextSteps={<NextSteps doc={doc} job={job} approval={approval} picks={picks} isAdmin={isAdmin} onApproved={estimate.reload} bookingSlot={!isAdmin && !approval && !isSigned(job) && doc.sent ? <div style={{ marginTop: 14 }}><BookCall jobId={jobId} company={doc.company} defaultPhone={job.customer_phone || ''} /></div> : null} />}
      />
      {!isAdmin && !approval && !isSigned(job) && doc.sent && <FamilyLinkButton jobId={jobId} proposalId={proposalId} />}
      {isAdmin && signOnce && !approval && !isSigned(job) && <SignerCard key={`${job.signer_name}|${job.signer_email}`} job={job} proposalId={proposalId} onSaved={estimate.reload} />}
      {isAdmin && (
        <SendDocModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          docLabel={label}
          docType="proposal"
          documentUrl={`${SITE_URL}/jobs/${jobId}/proposal${proposalId ? `/${proposalId}` : ''}`}
          customerName={job.customer_contact || job.customer_name}
          jobId={jobId}
          projectType={job.project_type}
          pdfFilename={estimatePdfName(doc)}
          buildAttachment={() => estimatePdfBase64(doc)}
          defaultEmail={(signOnce && job.signer_email) || job.billing_email || job.customer_email || ''}
          onSendSuccess={recordSent}
        />
      )}
    </Shell>
  );
}
