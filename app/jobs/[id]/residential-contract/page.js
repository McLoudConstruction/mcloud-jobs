'use client';
import { useEffect, useState, useCallback } from 'react';
import { fmtContractDate as fmtDate } from '../../../../components/contract/fmtContractDate';
import ContractStyles from '../../../../components/contract/ContractStyles';
import ResidentialTerms from '../../../../components/contract/ResidentialTerms';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../lib/useDocumentAuth';
import SendDocModal from '../../../../components/SendDocModal';
import { docFilename } from '../../../../lib/docFilename';
import DocBackLink from '../../../../components/DocBackLink';
import SignaturePad from '../../../../components/SignaturePad';
import SignatureAuditTrail from '../../../../components/SignatureAuditTrail';
import { downloadPdf } from '../../../../lib/generatePdf';
import { useSettings } from '../../../../lib/useSettings';
import { jobHref } from '../../../../lib/links';
import ContractLienNotice from '../../../../components/ContractLienNotice';
import { contractNotice, signatureWithNotice } from '../../../../lib/contractNotice';
import PendingPicksNotice from '../../../../components/PendingPicksNotice';
import CustomerContract from '../../../../components/contract/CustomerContract';
import { companyProfile } from '../../../../lib/companyProfile';
import ClientContractScreen from '../../../../components/ClientContractScreen';
import { hasClientContract } from '../../../../lib/outsideContract';
import { askConfirm, notify } from '../../../../lib/dialogs';
import LoadingScreen from '../../../../components/LoadingScreen';

const LOGO_SRC = '/mcloud-logo.png';


export default function ContractDocumentPage() {
  const { settings } = useSettings();
  const logoUrl = settings.logo_url || LOGO_SRC;
  const { session, loading } = useDocumentAuth();
  const { id } = useParams();
  const router = useRouter();
  const [job, setJob] = useState(null);
  const [saving, setSaving] = useState(false);
  const [flash, setFlash] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false); // locks the Send button to "Sent" for this page visit

  const loadJob = useCallback(async () => {
    const [{ data }, { data: financials }] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase.from('job_financials').select('contract_price, invoice_amount, invoice_status').eq('job_id', id).maybeSingle(),
    ]);
    if (data) setJob({ ...data, ...financials });
  }, [id]);

  useEffect(() => { if (session) loadJob(); }, [session, loadJob]);

  // Marks this contract as viewed by the customer specifically, separate
  // from the blunt "opened the portal home page" signal.
  useEffect(() => {
    if (session?.user?.app_metadata?.role !== 'admin' && id) {
      supabase.rpc('mark_contract_viewed', { target_job_id: id });
    }
  }, [session, id]);

  const [downloading, setDownloading] = useState(false);

  // The same letter pages the customer reads and downloads.
  async function contractAttachment() {
    const { contractPdfBase64 } = await import('../../../../lib/pdf/contractPdf');
    return contractPdfBase64({ job, company: companyProfile(settings) });
  }

  async function downloadDocument() {
    setDownloading(true);
    try {
      downloadPdf(await contractAttachment(), docFilename('Contract', job.customer_name));
    } catch (err) {
      notify('Failed to generate PDF: ' + err.message);
    } finally {
      setDownloading(false);
    }
  }

  if (loading || !session || !job) return <LoadingScreen />;
  if (hasClientContract(job)) return <ClientContractScreen job={job} isStaff={session.user?.app_metadata?.role === 'admin'} onChanged={loadJob} />;

  const sigs = job.contract_signatures || {};
  const recipientEmail = job.billing_email || job.customer_email || '';

  const isAdmin = session?.user?.app_metadata?.role === 'admin';
  const lienNotice = contractNotice(job);

  async function saveSignature(role, signed) {
    setSaving(true);
    const payload = signatureWithNotice(job, role, signed);
    // Admin sessions (e.g. staff signing on a customer's behalf in person)
    // already have full write access to jobs and can go straight to the
    // table. Customer sessions cannot — see migration 068 — and go through
    // a narrow function that only ever touches their own signature.
    const { error } = isAdmin
      ? await supabase.from('jobs').update({ contract_signatures: { ...sigs, [role]: payload } }).eq('id', id)
      : await supabase.rpc('save_contract_owner_signature', { target_job_id: id, signature_payload: payload });
    setSaving(false);
    if (!error) {
      setFlash('Signature saved — click Submit below to finalize');
      setTimeout(() => setFlash(''), 3000);
      loadJob();
    } else {
      setFlash(`Couldn't save signature: ${error.message}`);
      setTimeout(() => setFlash(''), 8000);
    }
  }

  async function submitContract() {
    if (!sigs.owner?.signature) return;
    if (!(await askConfirm('Submit this contract? Once submitted, the signature can no longer be changed.'))) return;

    setSaving(true);

    if (!isAdmin) {
      // Customer path: the whole finalize step — including job-number
      // assignment, which needs to see the full jobs table — now runs
      // server-side in one transaction. See migration 068.
      const { error } = await supabase.rpc('submit_customer_contract', { target_job_id: id });
      setSaving(false);
      if (error) {
        setFlash(`Couldn't submit: ${error.message}`);
        setTimeout(() => setFlash(''), 8000);
        return;
      }
      setFlash('Contract submitted and finalized');
      setTimeout(() => setFlash(''), 3000);
      loadJob();
      return;
    }

    const preSignatureStages = ['new', 'inspected', 'proposal_delivered'];
    const advancing = preSignatureStages.includes(job.stage);
    const patch = { contract_finalized_at: new Date().toISOString() };

    if (advancing) {
      patch.stage = 'approved';
      patch.approved_at = new Date().toISOString();
    }

    const { error } = await supabase.from('jobs').update(patch).eq('id', id);
    if (!error) {
      await supabase.from('notifications').insert({
        message: `Project #${job.project_number} (${job.customer_name || 'customer'}) contract was submitted${advancing ? ' and auto-advanced to Approved' : ''}.`,
        job_id: job.id,
      });
    }
    setSaving(false);
    if (!error) {
      setFlash('Contract submitted and finalized');
      setTimeout(() => setFlash(''), 3000);
      loadJob();
    } else {
      // Includes the contract-minimum block: an owner has to override it on the job first.
      setFlash(`Couldn't submit: ${error.message}`);
      setTimeout(() => setFlash(''), 8000);
    }
  }

  if (!isAdmin) {
    return <CustomerContract job={job} settings={settings} saving={saving} flash={flash}
      onSave={payload => saveSignature('owner', payload)} onSubmit={submitContract} />;
  }

  return (
    <div>
      <div className="no-print" style={{ padding: '10px 24px', background: '#faf6ec', borderBottom: '1px solid #c4c1a6', fontSize: 11.5, color: 'var(--ink-soft)' }}>
        This is a general-purpose template, not legal advice — have it reviewed by an attorney, especially the lien notice, before relying on it as a binding agreement.
      </div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={session?.user?.app_metadata?.role === 'admin' ? jobHref(id, 'contract') : '/customerportal/projects'} className="btn btn-sm" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {flash && <span style={{ fontSize: 12, color: '#3a6b45' }}>{flash}</span>}
          <button className="btn btn-primary btn-sm" onClick={downloadDocument} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download/Print Document'}
          </button>
          {session?.user?.app_metadata?.role === 'admin' && (
            <button className="btn btn-sm" onClick={() => setModalOpen(true)}>{justSent ? '✓ Sent' : 'Send to Customer'}</button>
          )}
        </div>
      </div>

      {isAdmin && lienNotice === 'earlier' && (
        <div className="no-print" style={{ padding: '10px 24px', background: '#fbeaea', borderBottom: '1px solid #a13f3f', fontSize: 12.5, color: '#1C1B19' }}>
          This contract was signed without the statutory Notice to Owner, so it still shows the wording that was signed. If payment is still to come, give the customer the standalone notice and ask your attorney.
        </div>
      )}

      <div className="doc-outer">
        <div className="doc-page" id="doc-preview">
          <div className="doc-header">
            <img src={logoUrl} alt="McLoud Construction" className="doc-logo" />
            <div className="doc-header-tagline">
            <span className="doc-tagline-l1">Built Right.</span>
            <span className="doc-tagline-l2">Told Straight.</span>
          </div>
            <div className="doc-brand-tag">Residential Contract<span className="doc-num">#{job.project_number}</span></div>
          </div>

          <div className="doc-body">
            <ResidentialTerms job={job} />

            <div className="section">
              <h3>Signature</h3>
              {!job.contract_finalized_at && <PendingPicksNotice job={job} isStaff={isAdmin} />}
              {job.contract_finalized_at && (
                <div style={{ fontSize: 11.5, color: '#3a6b45', marginBottom: 10 }}>
                  This document was submitted and finalized on {fmtDate(job.contract_finalized_at.slice(0, 10))}. It can no longer be edited.
                </div>
              )}
              {lienNotice === 'statutory' && (
                <>
                  <ContractLienNotice />
                  <p>By signing below, the Homeowner acknowledges receiving the Notice to Owner above before making any payment, and agrees to this contract.</p>
                </>
              )}
              <div className="sig-block" style={{ gridTemplateColumns: '1fr', maxWidth: 340 }}>
                <SignaturePad
                  label="Customer"
                  saved={sigs.owner}
                  onSave={(payload) => saveSignature('owner', payload)}
                  saving={saving}
                  defaultName={job.customer_contact || job.customer_name || ''}
                  defaultTitle=""
                  note="Customer signs here (touch or mouse)"
                  locked={Boolean(job.contract_finalized_at)}
                />
              </div>
              <SignatureAuditTrail documentType="contract" documentId={id} isStaff={isAdmin} />

              {!job.contract_finalized_at && sigs.owner?.signature && (
                <div className="no-print" style={{ marginTop: 14 }}>
                  <button className="btn btn-primary btn-sm" onClick={submitContract} disabled={saving}>
                    {saving ? 'Submitting…' : 'Submit'}
                  </button>
                  <div style={{ fontSize: 11, color: 'var(--ink-soft)', marginTop: 6 }}>
                    You can still clear and re-sign above until you click Submit — after that, this document is locked.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <SendDocModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        docLabel={`Contract #${job.project_number}`}
        docType="contract"
        customerName={job.customer_contact || job.customer_name}
        docElementId="doc-preview"
        buildAttachment={contractAttachment}
        jobId={id}
        projectType={job.project_type}
        pdfFilename={docFilename('Contract', job.customer_name)}
        defaultEmail={recipientEmail}
        onSendSuccess={async () => {
          const sentAt = new Date().toISOString();
          const { error } = await supabase.from('jobs').update({ contract_sent_at: sentAt }).eq('id', id);
          setJob(prev => prev ? { ...prev, contract_sent_at: sentAt } : prev);
          setJustSent(true);
          if (error) notify("The email sent, but recording it as sent didn't save: " + error.message + ". If you reload this page, it may look unsent — that's just this tracking flag, not the email itself.");
        }}
      />

      <ContractStyles />
    </div>
  );
}
