'use client';
// The no-login estimate link. It can be read, compared and downloaded. Picks
// and approval happen after signing in. A family link can also comment.
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Shell from '../../../components/estimate/Shell';
import EstimateView from '../../../components/estimate/EstimateView';
import ItemThread from '../../../components/estimate/ItemThread';
import { useSelection } from '../../../components/estimate/useEstimate';
import useEngagement from '../../../components/estimate/useEngagement';
import BookCall from '../../../components/estimate/BookCall';
import { useFamilyComments } from '../../../components/estimate/useComments';
import { downloadEstimatePdf } from '../../../components/estimate/pdfActions';
import { supabase } from '../../../lib/supabaseClient';
import { signedPortalPath } from '../../../lib/portalHandoff';
import { notify } from '../../../lib/dialogs';

const signInHref = path => `/customerportal?next=${encodeURIComponent(path)}`;

function Estimate({ doc, token, family }) {
  const picks = useSelection({ doc, jobId: doc.jobId, save: false });
  const comments = useFamilyComments({ token, enabled: family });
  const [downloading, setDownloading] = useState(false);
  const tracking = useEngagement({
    ready: true,
    send: events => fetch(`/api/public/share/${token}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events }), keepalive: true }),
  });

  async function download() {
    setDownloading(true);
    try { tracking.onDownload(); await downloadEstimatePdf(doc); } catch (err) { notify(`The PDF could not be made: ${err.message}`); } finally { setDownloading(false); }
  }

  const trying = doc.open && (doc.choices.length > 0 || doc.options.length > 0);
  const tryIt = trying ? 'Try any combination here to see the total. Nothing is saved from this link. ' : '';
  return (
    <Shell company={doc.company} actions={<button type="button" className="cx-btn cx-btn-small" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download PDF'}</button>}>
      <EstimateView
        doc={doc}
        picks={{ ...picks, save: false }}
        onOpen={tracking.onOpen}
        afterProject={family ? <div className="cx-notice" role="note">This was shared with you to look over. You can leave a comment on any item. Only the homeowner can make selections or approve.</div> : null}
        lineExtra={comments ? line => (line.id ? <ItemThread item={{ kind: 'line', id: line.id, label: line.text }} comments={comments} count={comments.threads[line.id]?.length || 0} /> : null) : undefined}
        itemExtra={comments ? item => <ItemThread item={item} comments={comments} /> : undefined}
        nextSteps={family ? <p>{tryIt}Comments go to the homeowner and our office.</p> : (
          <>
            <p>{tryIt}To move forward, sign in to your customer portal with the email we sent your estimate to.</p>
            <a className="cx-btn cx-btn-primary" href={signInHref(`/jobs/${doc.jobId}/proposal${doc.proposalId ? `/${doc.proposalId}` : ''}`)}>Sign in to continue</a>
            <p className="cx-muted" style={{ marginTop: 14 }}>Questions? Call {doc.company.phone || 'us'} or email <a href={`mailto:${doc.company.email}`}>{doc.company.email}</a>.</p>
            <BookCall token={token} company={doc.company} />
          </>
        )}
      />
    </Shell>
  );
}

// After the contract is signed the link leads into the project portal.
function Signed({ data }) {
  const router = useRouter();
  const path = signedPortalPath(data.jobId);
  const [checking, setChecking] = useState(!data.family);

  useEffect(() => {
    if (data.family) return;
    supabase.auth.getSession().then(async ({ data: auth }) => {
      if (auth.session) {
        const { data: job } = await supabase.from('jobs').select('id').eq('id', data.jobId).maybeSingle();
        if (job) { router.replace(path); return; }
      }
      setChecking(false);
    });
  }, [data, path, router]);

  const { company } = data;
  return (
    <Shell company={company}>
      {checking ? <p className="cx-center" role="status">Opening your project…</p> : (
        <div className="cx-section">
          <h1>This project is under contract</h1>
          {data.family ? <p>The estimate you were sent is now closed.</p> : (
            <>
              <p>Your documents, schedule and updates are in your project portal. Sign in with the email we sent your estimate to and you will land on this project.</p>
              <a className="cx-btn cx-btn-primary" href={signInHref(path)}>Sign in to your project</a>
            </>
          )}
          <p className="cx-muted" style={{ marginTop: 14 }}>Questions? Call {company.phone || 'us'} or email <a href={`mailto:${company.email}`}>{company.email}</a>.</p>
        </div>
      )}
    </Shell>
  );
}

export default function PublicProposalPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/public/share/${token}`)
      .then(async res => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'This link is not valid.');
        if (body.kind !== 'proposal' && body.kind !== 'signed') throw new Error('This link is not valid.');
        setData(body);
      })
      .catch(err => setError(err.message));
  }, [token]);

  if (error) return <Shell><p className="cx-center" role="alert">{error}</p></Shell>;
  if (!data) return <Shell><p className="cx-center" role="status">Opening your estimate…</p></Shell>;
  if (data.kind === 'signed') return <Signed data={data} />;
  return <Estimate doc={data.document} token={token} family={!!data.family} />;
}
