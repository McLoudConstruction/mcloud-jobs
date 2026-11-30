'use client';
// The document exactly as it looked before the portal redesign. Anything
// already signed is still shown this way, so its content never changes.
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../lib/supabaseClient';
import { useDocumentAuth } from '../../lib/useDocumentAuth';
import SendDocModal from '../../components/SendDocModal';
import ShareLinkButton from '../../components/ShareLinkButton';
import { docFilename } from '../../lib/docFilename';
import DocBackLink from '../../components/DocBackLink';
import { generatePdfBase64, downloadPdf } from '../../lib/generatePdf';
import { contractPathFor, projectNumber } from '../../lib/constants';
import ProposalDocument from '../../components/ProposalDocument';
import ScopeOptionsChooser from '../../components/ScopeOptionsChooser';
import EstimateGroupsPicker from '../../components/EstimateGroupsPicker';
import EstimateAlternatesList from '../../components/EstimateAlternatesList';
import useEstimateGroupsPicker from '../../lib/useEstimateGroupsPicker';
import { jobHref } from '../../lib/links';
import { notify } from '../../lib/dialogs';

const STANDARD_EXCLUSIONS = [
  'A deposit of 50% of the total project investment is due up front before work begins, with the remaining balance due per the agreed payment schedule.',
  'Estimate valid for 30 days from the date above.',
  'Pricing is based on visible conditions at the time of estimate. Concealed conditions discovered once work begins (moisture, structural, electrical, etc.) may require a change order.',
  'Permit fees, if required, are not included and will be billed separately.',
  'Homeowner is responsible for clearing the work area and relocating pets prior to each scheduled work day.',
  'Material selections not specified in the scope of work are estimated using a standard allowance and may affect final pricing.',
];

export default function LegacyProposal() {
  const { session, loading } = useDocumentAuth();
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false); // locks the Send button to "Sent" for this page visit
  const [downloading, setDownloading] = useState(false);

  const loadJob = useCallback(async () => {
    const [{ data }, { data: financials }] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase.from('job_financials').select('contract_price, invoice_amount, invoice_status').eq('job_id', id).maybeSingle(),
    ]);
    if (data) setJob({ ...data, ...financials });
  }, [id]);

  // Material photos for the customer-facing doc — deliberately no prices,
  // just description + photo, so nothing about cost/margin leaks here.
  const loadMaterials = useCallback(async () => {
    const { data } = await supabase.rpc('get_job_material_photos', { target_job_id: id });
    if (!data) return;
    const resolved = await Promise.all(data.map(async m => {
      if (m.image_url) return { description: m.description, url: m.image_url };
      const { data: signed } = await supabase.storage.from('job-photos').createSignedUrl(m.image_storage_path, 3600);
      return signed?.signedUrl ? { description: m.description, url: signed.signedUrl } : null;
    }));
    setMaterials(resolved.filter(Boolean));
  }, [id]);

  useEffect(() => { if (session) { loadJob(); loadMaterials(); } }, [session, loadJob, loadMaterials]);

  // Marks this specific estimate as viewed (not just the portal home page) —
  // only for the customer session, never when an admin previews the doc.
  useEffect(() => {
    if (session?.user?.app_metadata?.role !== 'admin' && id) {
      supabase.rpc('mark_proposal_viewed', { target_job_id: id });
    }
  }, [session, id]);

  async function downloadDocument() {
    setDownloading(true);
    try {
      const filename = docFilename('Estimate', job.customer_name);
      const base64 = await generatePdfBase64('doc-preview', filename);
      downloadPdf(base64, filename);
    } catch (err) {
      notify('Failed to generate PDF: ' + err.message);
    } finally {
      setDownloading(false);
    }
  }

  const isAdmin = session?.user?.app_metadata?.role === 'admin';
  const locked = !!job?.estimate_groups_submitted_at;
  // Owned here so the scope-options chooser (inside the printable
  // document, via scopeOptionsSlot) and the Alternates/Submit box (below
  // the document) share one live picture of the picks and totals.
  const picker = useEstimateGroupsPicker({
    jobId: id,
    isAdmin,
    locked,
    estimateMode: job?.estimate_mode,
    selectedOptionId: job?.selected_scope_option_id,
    basePrice: job?.contract_price,
    onSubmitted: loadJob,
  });

  if (loading || !session || !job) return null;

  const scope = job.scope_items || [];
  const extraTerms = (job.additional_terms || []).filter(t => t.text && t.text.trim());
  const allTerms = extraTerms.length ? extraTerms : STANDARD_EXCLUSIONS.map(text => ({ text, standard: true }));
  const recipientEmail = job.billing_email || job.customer_email || '';
  const isMulti = job.estimate_mode === 'multi';
  // Once submitted, jobs.scope_items already holds the flattened, picked
  // scope (see submit_estimate_groups) — show that normally rather than
  // the chooser, same as any other locked estimate.
  const scopeOptionsSlot = isMulti && !locked
    ? (
      <ScopeOptionsChooser
        options={picker.options}
        localSelectedOptionId={picker.localSelectedOptionId}
        isAdmin={isAdmin}
        locked={locked}
        picking={picker.picking}
        onPick={picker.pickOption}
      />
    )
    : null;

  // Alternates sit inside the document under the base scope so they print.
  // Once submitted, the included ones are already merged into jobs.scope_items
  // (see submit_estimate_groups), so listing them again would double them.
  const alternatesSlot = !locked && picker.groups.length > 0
    ? (
      <EstimateAlternatesList
        groups={picker.groups}
        interactive={!isAdmin}
        readOnly={isAdmin}
        picking={picker.picking}
        onToggle={picker.toggle}
      />
    )
    : null;

  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={session?.user?.app_metadata?.role === 'admin' ? jobHref(id, 'proposals') : '/customerportal/projects'} className="btn btn-sm" />
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary btn-sm" onClick={downloadDocument} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download/Print Document'}
          </button>
          {session?.user?.app_metadata?.role === 'admin' && (
            <button className="btn btn-sm" onClick={() => setModalOpen(true)}>{justSent ? '✓ Sent' : 'Send to Customer'}</button>
          )}
          <ShareLinkButton kind="proposal" jobId={id} customerName={job.customer_contact || job.customer_name} clientFirstName={job.client_first_name} />
          {!job.contract_finalized_at && job.contract_source !== 'client' && (
            <Link href={contractPathFor(job)} className="btn btn-primary btn-sm">Sign the Contract →</Link>
          )}
        </div>
      </div>

      <ProposalDocument
        docTag={`#${projectNumber(job)}`}
        footerLabel={`Project #${projectNumber(job)}`}
        customerName={job.customer_name}
        customerContact={job.customer_contact}
        projectAddress={job.project_address}
        description={job.description}
        price={job.contract_price}
        scope={scope}
        terms={allTerms}
        materials={materials}
        scopeOptionsSlot={scopeOptionsSlot}
        alternatesSlot={alternatesSlot}
      />

      <EstimateGroupsPicker
        isAdmin={isAdmin}
        locked={locked}
        isMulti={isMulti}
        groups={picker.groups}
        alternatesTotal={picker.alternatesTotal}
        runningTotal={picker.runningTotal}
        optionRequirementMet={picker.optionRequirementMet}
        selectedOption={picker.selectedOption}
        picking={picker.picking}
        submitting={picker.submitting}
        error={picker.error}
        toggle={picker.toggle}
        submit={picker.submit}
      />

      <SendDocModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        docLabel={`Project #${projectNumber(job)}`}
        docType="proposal"
        customerName={job.customer_contact || job.customer_name}
        docElementId="doc-preview"
        jobId={id}
        projectType={job.project_type}
        pdfFilename={docFilename('Estimate', job.customer_name)}
        defaultEmail={recipientEmail}
        onSendSuccess={async () => {
          const sentAt = new Date().toISOString();
          const { error } = await supabase.from('jobs').update({ proposal_sent_at: sentAt }).eq('id', id);
          setJob(prev => prev ? { ...prev, proposal_sent_at: sentAt } : prev);
          setJustSent(true);
          if (error) notify("The email sent, but recording it as sent didn't save: " + error.message + ". If you reload this page, it may look unsent — that's just this tracking flag, not the email itself.");
        }}
      />
    </div>
  );
}
