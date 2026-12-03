'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../../lib/useDocumentAuth';
import SendDocModal from '../../../../../components/SendDocModal';
import { docFilename } from '../../../../../lib/docFilename';
import DocBackLink from '../../../../../components/DocBackLink';
import { generatePdfBase64, downloadPdf } from '../../../../../lib/generatePdf';
import { useSettings } from '../../../../../lib/useSettings';
import { jobHref } from '../../../../../lib/links';
import { notify } from '../../../../../lib/dialogs';
import LoadingScreen from '../../../../../components/LoadingScreen';

const LOGO_SRC = '/mcloud-logo.png';

function fmtDate(v) {
  if (!v) return '—';
  const d = new Date(v.length === 10 ? v + 'T00:00:00' : v);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function UpdateDocumentPage() {
  const { settings } = useSettings();
  const logoUrl = settings.logo_url || LOGO_SRC;
  const { session, loading } = useDocumentAuth();
  const { id, updateId } = useParams();
  const [job, setJob] = useState(null);
  const [update, setUpdate] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [justSent, setJustSent] = useState(false); // locks the Send button to "Sent" for this page visit
  const [photoUrls, setPhotoUrls] = useState([]);

  const load = useCallback(async () => {
    const [{ data: jobData }, { data: updateData }] = await Promise.all([
      supabase.from('jobs').select('*').eq('id', id).single(),
      supabase.from('job_updates').select('*').eq('id', updateId).single(),
    ]);
    if (jobData) setJob(jobData);
    if (updateData) setUpdate(updateData);

    const { data: photos } = await supabase.from('job_photos').select('*').eq('update_id', updateId).order('created_at', { ascending: true });
    if (photos && photos.length) {
      const urls = await Promise.all(
        photos.map(async p => {
          const { data } = await supabase.storage.from('job-photos').createSignedUrl(p.storage_path, 3600);
          return data?.signedUrl;
        })
      );
      setPhotoUrls(urls.filter(Boolean));
    } else {
      setPhotoUrls([]);
    }
  }, [id, updateId]);

  useEffect(() => { if (session) load(); }, [session, load]);

  // Marks this specific progress update as viewed by the customer.
  useEffect(() => {
    if (session?.user?.app_metadata?.role !== 'admin' && updateId) {
      supabase.rpc('mark_progress_update_viewed', { target_update_id: updateId });
    }
  }, [session, updateId]);

  const [downloading, setDownloading] = useState(false);

  async function downloadDocument() {
    setDownloading(true);
    try {
      const filename = docFilename('Project-Update', job.customer_name, update.update_date);
      const base64 = await generatePdfBase64('doc-preview', filename);
      downloadPdf(base64, filename);
    } catch (err) {
      notify('Failed to generate PDF: ' + err.message);
    } finally {
      setDownloading(false);
    }
  }

  if (loading || !session || !job || !update) return <LoadingScreen />;

  const field = (label, value) => value ? (
    <div className="section">
      <h3>{label}</h3>
      <p>{value}</p>
    </div>
  ) : null;

  const recipientEmail = job.billing_email || job.customer_email || '';

  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={session?.user?.app_metadata?.role === 'admin' ? jobHref(id, 'updates') : '/customerportal/projects'} className="btn btn-sm" />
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
            <div className="doc-brand-tag">Project Update</div>
          </div>
          <div className="doc-body">
            <h1 className="doc-title">Site Progress Update</h1>
            <div className="doc-meta">
              <span><b>{job.customer_name || 'Customer name'}</b></span>
              <span>{job.project_address || 'Project address'}</span>
              <span>Date: <b>{fmtDate(update.update_date)}</b></span>
            </div>

            {field('Work completed', update.work_completed)}
            {field('Upcoming work', update.upcoming_work)}
            {field('Issues / notes', update.issues_notes)}
            {field('Next steps', update.next_steps)}

            {photoUrls.length > 0 && (
              <div className="section">
                <h3>Photos</h3>
                <div className="doc-photo-grid">
                  {photoUrls.map((url, i) => (
                    <img key={i} src={url} alt="" className="doc-photo" />
                  ))}
                </div>
              </div>
            )}

            <div className="doc-footer">
              <span>Stachys — McLoud Construction</span>
              <span>Est. completion: {fmtDate(update.estimated_completion)}</span>
            </div>
          </div>
        </div>
      </div>

      <SendDocModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        docLabel="Project Update"
        docType="project update"
        customerName={job.customer_contact || job.customer_name}
        docElementId="doc-preview"
        jobId={id}
        projectType={job.project_type}
        pdfFilename={docFilename('Project-Update', job.customer_name, update.update_date)}
        defaultEmail={recipientEmail}
        onSendSuccess={async () => {
          const sentAt = new Date().toISOString();
          const { error } = await supabase.from('job_updates').update({ sent_at: sentAt }).eq('id', updateId);
          setUpdate(prev => prev ? { ...prev, sent_at: sentAt } : prev);
          setJustSent(true);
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
        .doc-photo-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
        .doc-photo { width: 100%; height: 160px; object-fit: cover; border-radius: 4px; border: 1px solid #ded7c0; }
        .doc-footer { margin-top: 36px; padding-top: 18px; border-top: 1px solid #ded7c0; font-size: 12px; color: #6b6350; display: flex; justify-content: space-between; }
        .continued-note { display: none; font-size: 11px; font-style: italic; color: #6b6350; text-align: center; padding-top: 14px; margin-bottom: 10px; border-top: 1px dashed #ded7c0; }
        @media print { .continued-note { display: block; } .no-print { display: none !important; } body { background: #fff; } .doc-outer { padding: 0; } .doc-page { box-shadow: none; max-width: none; } }
        @page { margin: 0.4in 0.5in; }
      `}</style>
    </div>
  );
}
