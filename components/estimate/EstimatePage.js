'use client';
// The signed in estimate, for the customer and for staff previewing it.
import { waitingForPick } from '../../lib/estimateDocument';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useDocumentAuth } from '../../lib/useDocumentAuth';
import useEstimate, { useSelection } from './useEstimate';
import Shell from './Shell';
import EstimateView from './EstimateView';
import NextSteps, { SignerOnly } from './NextSteps';
import AskQuestion from './AskQuestion';
import PagedEstimate from './paged/PagedEstimate';
import useEstimateView from './useEstimateView';
import StepThrough from './StepThrough';
import { hasDock } from '../../lib/proposalLetter';
import { canSignOnce, signQuery } from '../../lib/signOnce';
import Link from 'next/link';
import DocBackLink from '../DocBackLink';
import SendDocModal from '../SendDocModal';
import ShareMenu from './ShareMenu';
import LegacyProposal from './LegacyProposal';
import LegacySavedProposal from './LegacySavedProposal';
import { downloadEstimatePdf, estimatePdfBase64 } from './pdfActions';
import { estimatePdfName } from '../../lib/pdf/estimatePdfName';
import { jobHref } from '../../lib/links';
import { isSigned } from '../../lib/estimateModel';
import { signedPortalPath, wantsDocument } from '../../lib/portalHandoff';
import { ApprovedNotice } from './Approved';
import FamilyLinkButton from './FamilyLinkButton';
import useEngagement from './useEngagement';
import BookCall from './BookCall';
import SignerCard from './SignerCard';
import useSignOnce from './useSignOnce';
import { SITE_URL } from '../../lib/brand/email';
import { estimateShareUrl } from '../../lib/estimateLinkClient';
import { useSignedInComments } from './useComments';
import { notify } from '../../lib/dialogs';
import LoadingScreen from '../LoadingScreen';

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
  const view = useEstimateView();
  const tracking = useEngagement({
    ready: !!doc && !approval,
    watch: view.paged,
    send: session && !isAdmin ? events => supabase.from('estimate_engagement_events')
      .insert(events.map(e => ({ ...e, job_id: jobId, proposal_id: proposalId, viewer: 'customer' }))).then(() => {}) : null,
  });

  if (authLoading || !session || handOff) return <LoadingScreen />;
  if (estimate.legacy) return proposalId ? <LegacySavedProposal /> : <LegacyProposal />;
  if (!doc) {
    return (
      <Shell slim>
        <p className="cx-center" role={estimate.error ? 'alert' : 'status'}>{estimate.error || 'Opening your estimate…'}</p>
        {estimate.error && !isAdmin && <p className="cx-center">The sign in on this device may not include this project. Open the link in our newest estimate email, or contact us.</p>}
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
  // The one primary button lives in the sticky bar. With one signature it goes
  // straight to the contract (for the named signer); otherwise it scrolls to the
  // approval step on this page.
  const dock = hasDock(doc, !!approval);
  const expired = doc.daysLeft !== null && doc.daysLeft < 0;
  const onceReady = !isAdmin && !!signOnce && canSignOnce({ enabled: true, doc }) && !expired;
  const savedPick = !waitingForPick(doc, picks.savedChoiceId, picks.optionIds);
  const query = signQuery({ choiceId: picks.choiceId, optionIds: picks.optionIds });
  const signHref = `/jobs/${jobId}/sign${query}${doc.proposalId ? `${query ? '&' : '?'}proposal=${doc.proposalId}` : ''}`;
  const cta = expired ? null : onceReady ? {
    mode: 'continue',
    render: ({ label: text, disabled }) => (
      <SignerOnly email={(job.signer_email || '').trim()}>
        {disabled || !savedPick || picks.busy ? <button type="button" className="cp-go" disabled>{text}</button> : <Link href={signHref} className="cp-go">{text}</Link>}
      </SignerOnly>
    ),
  } : { mode: 'approve' };
  const backLink = <DocBackLink fallbackHref={isAdmin ? jobHref(jobId, 'proposals') : '/customerportal/projects'} className="cx-btn cx-btn-small" />;
  const tools = isAdmin ? (
    <>
      <span className="cx-hint">Staff preview. Nothing here is saved.</span>
      <button type="button" className="cx-btn cx-btn-small cx-btn-primary" onClick={() => setModalOpen(true)}>{justSent ? 'Sent' : 'Send to Customer'}</button>
      <ShareMenu doc={doc} job={job} jobId={jobId} proposalId={proposalId} onDownload={tracking.onDownload} />
    </>
  ) : (
    <>
      <button type="button" className="cx-btn cx-btn-small" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download PDF'}</button>
      <button type="button" className="cx-btn cx-btn-small" onClick={() => window.print()}>Print</button>
    </>
  );
  const offerPaged = !view.tooSmall;
  const family = !isAdmin && !approval && !isSigned(job) && doc.sent ? <FamilyLinkButton jobId={jobId} proposalId={proposalId} /> : null;
  const viewProps = {
    doc,
    picks: { ...picks, save },
    readOnly: !!approval,
    afterProject: <ApprovedNotice approval={approval} />,
    onOpen: tracking.onOpen,
    cta,
    ask: <AskQuestion doc={doc} choiceId={picks.choiceId} comments={comments} />,
    nextSteps: <NextSteps doc={doc} job={job} approval={approval} picks={picks} isAdmin={isAdmin} dock={dock && onceReady} onApproved={estimate.reload} bookingSlot={!isAdmin && !approval && !isSigned(job) && doc.sent ? <div style={{ marginTop: 14 }}><BookCall jobId={jobId} company={doc.company} defaultPhone={job.customer_phone || ''} /></div> : null} />,
  };
  const sendModal = isAdmin && (
    <SendDocModal
      open={modalOpen}
      onClose={() => setModalOpen(false)}
      docLabel={label}
      docType="proposal"
      documentUrl={`${SITE_URL}/jobs/${jobId}/proposal${proposalId ? `/${proposalId}` : ''}`}
      estimateLink={() => estimateShareUrl({ jobId, proposalId, forSend: true })}
      signOnce={signOnce}
      clientContract={doc.clientContract}
      signerEmail={job.signer_email || job.customer_email || job.billing_email || ''}
      customerName={job.customer_contact || job.customer_name}
      jobId={jobId}
      projectType={job.project_type}
      pdfFilename={estimatePdfName(doc)}
      buildAttachment={() => estimatePdfBase64(doc)}
      defaultEmail={signOnce ? job.signer_email || job.customer_email || job.billing_email || '' : job.billing_email || job.customer_email || ''}
      onSendSuccess={recordSent}
    />
  );
  if (view.paged) {
    return (
      <>
        <PagedEstimate {...viewProps} back={backLink} actions={tools} extra={family} onExit={view.showLetter} onNoFit={view.noFit} />
        {sendModal}
      </>
    );
  }
  return (
    <Shell
      letter
      company={doc.company}
      back={backLink}
      actions={tools}
    >
      {offerPaged && <StepThrough onClick={view.showPaged} />}
      <EstimateView {...viewProps} />
      {family}
      {isAdmin && signOnce && !approval && !isSigned(job) && <SignerCard key={`${job.signer_name}|${job.signer_email}`} job={job} proposalId={proposalId} onSaved={estimate.reload} />}
      {sendModal}
    </Shell>
  );
}
