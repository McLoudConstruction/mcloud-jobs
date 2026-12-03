'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../../lib/useDocumentAuth';
import SendDocModal from '../../../../../components/SendDocModal';
import { docFilename } from '../../../../../lib/docFilename';
import DocBackLink from '../../../../../components/DocBackLink';
import { generatePdfBase64, downloadPdf } from '../../../../../lib/generatePdf';
import SignaturePad from '../../../../../components/SignaturePad';
import SignatureAuditTrail from '../../../../../components/SignatureAuditTrail';
import { useSettings } from '../../../../../lib/useSettings';
import { useStaffAuth } from '../../../../../lib/staffAuthContext';
import { jobHref } from '../../../../../lib/links';
import { fmtMoneyLoose as fmtMoney } from '../../../../../lib/format';
import ChangeOrderView, { useChangeOrderData } from '../../../../../components/billing/ChangeOrderView';
import { downloadBillingPdf, billingPdfBase64 } from '../../../../../components/billing/pdfActions';
import { isEarlierSignedChange } from '../../../../../lib/billing';
import { notify } from '../../../../../lib/dialogs';
import LoadingScreen from '../../../../../components/LoadingScreen';

const LOGO_SRC = '/mcloud-logo.png';

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v.length === 10 ? v + 'T00:00:00' : v);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function ChangeOrderDocumentPage() {
  const { settings } = useSettings();
  const logoUrl = settings.logo_url || LOGO_SRC;
  const { session, loading } = useDocumentAuth();
  const { fullName: staffFullName } = useStaffAuth();
  const { id, changeOrderId } = useParams();
  const [job, setJob] = useState(null);
  const [co, setCo] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false); // locks the Send button to "Sent" for this page visit
  const [signing, setSigning] = useState(false);
  const [signFlash, setSignFlash] = useState('');
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  const [showDeclineForm, setShowDeclineForm] = useState(false);
  const [declineError, setDeclineError] = useState('');

  const load = useCallback(async () => {
    const [{ data: jobData }, { data: coData }] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase.from('change_orders').select('*').eq('id', changeOrderId).single(),
    ]);
    if (jobData) setJob(jobData);
    if (coData) setCo(coData);
  }, [id, changeOrderId]);

  useEffect(() => { if (session) load(); }, [session, load]);

  // Marks this specific change order as viewed by the customer.
  useEffect(() => {
    if (session?.user?.app_metadata?.role !== 'admin' && changeOrderId) {
      supabase.rpc('mark_change_order_viewed', { target_co_id: changeOrderId });
    }
  }, [session, changeOrderId]);

  const [downloading, setDownloading] = useState(false);
  // Change orders signed on this page before keep it. Everything newer uses
  // the current printed design.
  const earlier = isEarlierSignedChange(co);
  const printed = useChangeOrderData({ job, changeOrder: co, enabled: !!session && !earlier });

  async function downloadDocument() {
    if (!earlier) {
      if (printed) await downloadBillingPdf('changeOrder', printed);
      return;
    }
    setDownloading(true);
    try {
      const filename = docFilename('Change-Order', job.customer_name, co.co_date);
      const base64 = await generatePdfBase64('doc-preview', filename);
      downloadPdf(base64, filename);
    } catch (err) {
      notify('Failed to generate PDF: ' + err.message);
    } finally {
      setDownloading(false);
    }
  }

  const isAdmin = session?.user?.app_metadata?.role === 'admin';

  async function saveSignature(role, payload) {
    setSigning(true);
    if (role === 'owner' && payload) payload = { ...payload, document_version: 2 };
    // The contractor's signature is always saved from an admin session,
    // which already has full write access. The owner/customer signature
    // needs a narrow function instead — see migration 068, same root cause
    // as the contract-signing bug (customers have select-only on this
    // table; a direct update silently no-ops under RLS).
    const { error } = role === 'owner' && !isAdmin
      ? await supabase.rpc('save_change_order_owner_signature', { target_co_id: changeOrderId, signature_payload: payload })
      : await supabase.from('change_orders').update({ co_signatures: { ...(co.co_signatures || {}), [role]: payload } }).eq('id', changeOrderId);
    setSigning(false);
    if (!error) {
      setSignFlash('Signature saved');
      setTimeout(() => setSignFlash(''), 2500);
      load();
    } else {
      setSignFlash(`Couldn't save signature: ${error.message}`);
      setTimeout(() => setSignFlash(''), 8000);
    }
  }

  async function submitDecline() {
    setDeclining(true);
    setDeclineError('');
    const { error } = await supabase.rpc('decline_change_order', { target_co_id: changeOrderId, reason_in: declineReason.trim() || null });
    setDeclining(false);
    if (error) { setDeclineError(error.message); return; }
    setShowDeclineForm(false);
    load();
  }

  if (loading || !session || !job || !co) return <LoadingScreen />;

  const recipientEmail = job.billing_email || job.customer_email || '';
  const isSigned = !!(co.co_signatures || {}).owner;
  const isDeclined = !!co.declined_at;
  if (!isAdmin && !earlier) return <ChangeOrderView job={job} changeOrder={co} onChanged={load} />;

  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={session?.user?.app_metadata?.role === 'admin' ? jobHref(id, 'changeOrders') : '/customerportal/projects'} className="btn btn-sm" />
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary btn-sm" onClick={downloadDocument} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download/Print Document'}
          </button>
          {session?.user?.app_metadata?.role === 'admin' && (
            <button className="btn btn-sm" onClick={() => setModalOpen(true)}>{justSent ? '✓ Sent' : 'Send to Customer'}</button>
          )}
        </div>
      </div>

      <div className="doc-outer">
        <div className="doc-page" id="doc-preview">
          <div className="doc-header">
            <img src={logoUrl} alt="McLoud Construction" className="doc-logo" />
            <div className="doc-header-tagline">
            <span className="doc-tagline-l1">Built Right.</span>
            <span className="doc-tagline-l2">Told Straight.</span>
          </div>
            <div className="doc-brand-tag">Change Order</div>
          </div>
          <div className="doc-body">
            <h1 className="doc-title">Change Order Authorization</h1>
            <div className="doc-meta">
              <span><b>{job.customer_name || 'Customer name'}</b></span>
              <span>{job.project_address || 'Project address'}</span>
              <span>Date: <b>{fmtDate(co.co_date)}</b></span>
              <span>Project #{job.project_number}</span>
            </div>

            <div className="section">
              <h3>Description of change</h3>
              <p>{co.description || '—'}</p>
            </div>

            <div className="price-box">
              <span className="price-label">Change Order Amount</span>
              <span className="price-amount">{fmtMoney(co.amount)}</span>
            </div>

            <div className="section clause">
              <p style={{ fontSize: 11.5, color: '#6b6350' }}>
                This change order modifies the original scope of work and contract price. Signature or written approval confirms acceptance of the additional cost and any related schedule impact.
              </p>
            </div>

            <div className="section">
              <h3>Signatures</h3>
              {signFlash && <div style={{ fontSize: 11.5, color: '#3a6b45', marginBottom: 8 }}>{signFlash}</div>}
              {isDeclined && (
                <div style={{ background: '#fbeae7', border: '1px solid #e3b5ab', borderRadius: 6, padding: '12px 16px', marginBottom: 14 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: '#a13f3f' }}>Declined by customer</div>
                  {co.decline_reason && <p style={{ fontSize: 12.5, margin: '4px 0 0', color: '#6b6350' }}>{co.decline_reason}</p>}
                  <div style={{ fontSize: 11, color: '#6b6350', marginTop: 4 }}>{fmtDate((co.declined_at || '').slice(0, 10))}</div>
                </div>
              )}
              <div className="sig-block">
                <SignaturePad
                  label="Contractor"
                  saved={(co.co_signatures || {}).contractor}
                  onSave={(payload) => saveSignature('contractor', payload)}
                  saving={signing}
                  defaultName={staffFullName}
                  defaultTitle="Owner, McLoud Construction"
                  requireName
                  locked={!isAdmin}
                />
                {!isDeclined && (
                  <SignaturePad
                    label="Owner"
                    saved={(co.co_signatures || {}).owner}
                    onSave={(payload) => saveSignature('owner', payload)}
                    saving={signing}
                    defaultName={job.customer_contact || ''}
                    defaultTitle=""
                    note="Customer signs here (touch or mouse)"
                    locked={!isAdmin}
                  />
                )}
              </div>
              {/* Once the customer has signed, that IS the approval — only
                  staff can change it (enforced in the database, and every
                  change is logged here). */}
              <SignatureAuditTrail documentType="change_order" documentId={changeOrderId} isStaff={isAdmin} />

              {/* Decline is customer-only, and only while it's still an
                  open decision — once signed, declining no longer makes
                  sense, and it's already off the table once declined. */}
              {!isAdmin && !isSigned && !isDeclined && (
                <div className="no-print" style={{ marginTop: 16 }}>
                  {!showDeclineForm ? (
                    <button type="button" className="btn btn-sm" onClick={() => setShowDeclineForm(true)}>
                      Decline this change order
                    </button>
                  ) : (
                    <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 6, padding: 14 }}>
                      <label style={{ fontSize: 12, fontWeight: 600 }}>Let us know why (optional)</label>
                      <textarea value={declineReason} onChange={e => setDeclineReason(e.target.value)} rows={3} placeholder="Anything that would help us revise this…" />
                      {declineError && <div className="error-text" style={{ marginTop: 6 }}>{declineError}</div>}
                      <div className="section-actions">
                        <button type="button" className="btn btn-sm btn-danger" onClick={submitDecline} disabled={declining}>
                          {declining ? 'Sending…' : 'Confirm decline'}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => { setShowDeclineForm(false); setDeclineError(''); }}>Cancel</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="doc-footer">
              <span>Stachys — McLoud Construction</span>
              <span>Project #{job.project_number}</span>
            </div>
          </div>
        </div>
      </div>

      <SendDocModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        docLabel="Change Order"
        docType="change order"
        customerName={job.customer_contact || job.customer_name}
        docElementId="doc-preview"
        buildAttachment={!earlier && printed ? () => billingPdfBase64('changeOrder', printed) : undefined}
        jobId={id}
        projectType={job.project_type}
        pdfFilename={docFilename('Change-Order', job.customer_name, co.co_date)}
        defaultEmail={recipientEmail}
        onSendSuccess={async () => {
          const sentAt = new Date().toISOString();
          const { error } = await supabase.from('change_orders').update({ sent_at: sentAt }).eq('id', changeOrderId);
          setCo(prev => prev ? { ...prev, sent_at: sentAt } : prev);
          setJustSent(true);
          // The email genuinely already went out by this point (that's
          // what triggered this callback) — this write is just recording
          // it. If it fails, don't imply the send itself failed; just
          // flag that the "sent" status may not survive a page reload.
          if (error) notify("The email sent, but recording it as sent didn't save: " + error.message + ". If you reload this page, it may look unsent — that's just this tracking flag, not the email itself.");
        }}
      />

      <style jsx global>{`
        @import url('https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@700;800&display=swap');
        body { background: #EDE7DA; margin: 0; }
        .doc-outer { padding: 40px; display: flex; justify-content: center; }
        .doc-page { background: #fff; width: 100%; max-width: 800px; min-height: 700px; box-shadow: 0 6px 24px rgba(0,0,0,0.12); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
        .doc-header { background: #fff; padding: 28px 48px 22px; display: flex; align-items: center; gap: 16px; border-bottom: 4px solid #1C1B19; }
        .doc-logo { width: 180px; height: auto; display: block; }
        .doc-header-tagline { font-family: 'Big Shoulders', sans-serif; font-weight: 800; line-height: 0.92; text-transform: uppercase; letter-spacing: -0.01em; align-self: flex-end; }
        .doc-tagline-l1, .doc-tagline-l2 { display: block; font-size: 19px; }
        .doc-tagline-l1 { color: #1C1B19; }
        .doc-tagline-l2 { color: #9B773D; }
        .doc-brand-tag { margin-left: auto; font-weight: 700; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: #9B773D; }
        .doc-body { padding: 38px 48px 56px; }
        .doc-title { font-weight: 700; font-size: 24px; color: #9B773D; margin: 0 0 18px; }
        .doc-meta { display: flex; flex-wrap: wrap; gap: 4px 28px; font-size: 12.5px; color: #6b6350; padding-bottom: 18px; margin-bottom: 30px; border-bottom: 1px solid #ded7c0; }
        .section { margin-bottom: 22px; break-inside: avoid; }
        .section h3 { font-weight: 700; font-size: 12.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #9B773D; margin: 0 0 8px; padding-left: 11px; border-left: 3px solid #9B773D; }
        .section p { font-size: 13.5px; line-height: 1.6; color: #1C1B19; margin: 0; white-space: pre-wrap; }
        .price-box { background: #faf6ec; border: 1px solid #ded7c0; border-radius: 6px; padding: 16px 20px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; break-inside: avoid; }
        .price-label { font-weight: 700; font-size: 11.5px; letter-spacing: 0.06em; text-transform: uppercase; color: #9B773D; }
        .price-amount { font-weight: 700; font-size: 19px; color: #1C1B19; }
        .doc-footer { margin-top: 36px; padding-top: 18px; border-top: 1px solid #ded7c0; font-size: 12px; color: #6b6350; display: flex; justify-content: space-between; }
        .sig-block { display: grid; grid-template-columns: 1fr 1fr; gap: 30px; margin-top: 10px; }
        @media (max-width: 700px) {
          .doc-outer { padding: 12px; }
          .doc-header { padding: 18px 20px; flex-wrap: wrap; }
          .doc-tagline-l1, .doc-tagline-l2 { font-size: 14px; }
          .doc-body { padding: 20px 20px 40px; }
          .sig-block { grid-template-columns: 1fr; gap: 20px; }
          .doc-logo { width: 130px; }
        }
        @media print { .no-print { display: none !important; } body { background: #fff; } .doc-outer { padding: 0; } .doc-page { box-shadow: none; max-width: none; } .sig-editing { display: none !important; } }
        @page { margin: 0.4in 0.5in; }
      `}</style>
    </div>
  );
}
