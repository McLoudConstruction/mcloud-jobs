'use client';
// The Notice to Owner on its own page, for jobs signed on the client's contract.
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../lib/useDocumentAuth';
import { useSettings } from '../../../../lib/useSettings';
import ContractLienNotice from '../../../../components/ContractLienNotice';
import DocBackLink from '../../../../components/DocBackLink';
import { jobHref } from '../../../../lib/links';
import { longDate, isoDay } from '../../../../lib/estimateModel';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function NoticeToOwnerPage() {
  const { session, loading } = useDocumentAuth();
  const { settings } = useSettings();
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!session) return;
    supabase.from('jobs').select('*').eq('id', id).single().then(({ data, error: failed }) => {
      if (failed) setError(failed.message); else setJob(data);
    });
  }, [session, id]);

  if (loading || !session) return <LoadingScreen />;
  if (error) return <div className="error-text" role="alert" style={{ padding: 24 }}>{error}</div>;
  if (!job) return null;

  return (
    <div>
      <div className="no-print doc-toolbar">
        <DocBackLink fallbackHref={jobHref(id, 'scope')} className="btn btn-sm" />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <div style={{ maxWidth: 720, margin: '0 auto', padding: '32px 28px', background: '#fff', color: '#1C1B19', fontSize: 14, lineHeight: 1.6 }}>
        <img src={settings.logo_url || '/mcloud-logo.png'} alt="McLoud Construction" style={{ maxHeight: 70, marginBottom: 20 }} />
        <p>{longDate(isoDay(new Date().toISOString(), 'America/Chicago'))}</p>
        <p>To: {job.customer_name || 'Owner'}<br />Property: {job.project_address || ''}{job.project_number ? <><br />Project #{job.project_number}</> : null}</p>
        <p>From: McLoud Construction, the original contractor for this work.</p>
        <ContractLienNotice />
        <div style={{ marginTop: 56, display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24 }}>
          <div style={{ borderTop: '1px solid #1C1B19', paddingTop: 4 }}>Received by (owner or authorized agent)</div>
          <div style={{ borderTop: '1px solid #1C1B19', paddingTop: 4 }}>Date</div>
        </div>
      </div>
    </div>
  );
}
