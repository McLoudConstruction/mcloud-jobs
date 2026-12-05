'use client';
// The no-login estimate link. It can be read, compared and downloaded. Picks
// and approval happen after signing in. A family link can also comment.
import { waitingForPick } from '../../../lib/estimateDocument';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Shell from '../../../components/estimate/Shell';
import EstimateView from '../../../components/estimate/EstimateView';
import AskQuestion from '../../../components/estimate/AskQuestion';
import PagedEstimate from '../../../components/estimate/paged/PagedEstimate';
import useEstimateView from '../../../components/estimate/useEstimateView';
import StepThrough from '../../../components/estimate/StepThrough';
import { useSelection } from '../../../components/estimate/useEstimate';
import useEngagement from '../../../components/estimate/useEngagement';
import BookCall from '../../../components/estimate/BookCall';
import { useFamilyComments } from '../../../components/estimate/useComments';
import { downloadEstimatePdf } from '../../../components/estimate/pdfActions';
import { supabase } from '../../../lib/supabaseClient';
import { signedPortalPath } from '../../../lib/portalHandoff';
import { notify } from '../../../lib/dialogs';
import { readPicks, signQuery } from '../../../lib/signOnce';
import { hasDock } from '../../../lib/proposalLetter';

const signInHref = path => `/customerportal?next=${encodeURIComponent(path)}`;

function Estimate({ doc, token, family, signOnce, expired, namedSigner }) {
  const picks = useSelection({ doc, jobId: doc.jobId, save: false });
  const comments = useFamilyComments({ token, enabled: family });
  // Coming back from the signing page keeps what was picked. Runs once, after
  // the starting picks are set.
  useEffect(() => {
    if (!signOnce) return;
    const chosen = readPicks(window.location.search);
    if (chosen.choiceId) picks.pickChoice(chosen.choiceId);
    if (chosen.optionIds) doc.options.forEach(o => picks.toggleOption(o.id, chosen.optionIds.includes(o.id)));
  }, [signOnce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [downloading, setDownloading] = useState(false);
  const view = useEstimateView();
  const tracking = useEngagement({
    ready: true,
    watch: view.paged,
    send: async events => {
      // Staff signed in on this device are previewing, not the customer.
      const { data } = await supabase.auth.getSession();
      if (data.session?.user?.app_metadata?.role === 'admin') return;
      await fetch(`/api/public/share/${token}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ events }), keepalive: true });
    },
  });

  async function download() {
    setDownloading(true);
    try { tracking.onDownload(); await downloadEstimatePdf(doc); } catch (err) { notify(`The PDF could not be made: ${err.message}`); } finally { setDownloading(false); }
  }

  const trying = doc.open && (doc.choices.length > 0 || doc.options.length > 0);
  const tryIt = !trying ? '' : signOnce ? 'Pick what you want above. The total updates as you go. ' : 'Try any combination here to see the total. Nothing is saved from this link. ';
  const questions = <p className="cx-muted" style={{ marginTop: 14 }}>Questions? Call {doc.company.phone || 'us'} or email <a href={`mailto:${doc.company.email}`}>{doc.company.email}</a>.</p>;
  const waiting = waitingForPick(doc, picks.choiceId, picks.optionIds);
  // The sticky bar carries the one primary button. Without one (a single scope
  // estimate), the button stays in the text above.
  const signHref = `/p/${token}/sign${signQuery({ choiceId: picks.choiceId, optionIds: picks.optionIds })}`;
  const cta = family || expired ? null : signOnce ? { mode: 'continue', href: signHref } : { mode: 'signin', href: signInHref(`/jobs/${doc.jobId}/proposal${doc.proposalId ? `/${doc.proposalId}` : ''}`) };
  const tools = <><button type="button" className="cx-btn cx-btn-small" onClick={download} disabled={downloading}>{downloading ? 'Preparing…' : 'Download PDF'}</button><button type="button" className="cx-btn cx-btn-small" onClick={() => window.print()}>Print</button></>;
  const View = view.paged ? PagedEstimate : EstimateView;
  const body = (
      <View
        {...(view.paged ? { actions: tools, onExit: view.showLetter, onNoFit: view.noFit } : {})}
        doc={doc}
        picks={{ ...picks, save: false }}
        onOpen={tracking.onOpen}
        cta={cta}
        ask={<AskQuestion doc={doc} choiceId={picks.choiceId} comments={comments} />}
        afterProject={family ? <div className="cx-notice" role="note">This was shared with you to look over. You can leave a comment on any item. Only {namedSigner ? 'the named signer' : 'the homeowner'} can make selections or approve.</div> : null}
        nextSteps={family ? <p>{tryIt}Comments go to {namedSigner ? 'the signer' : 'the homeowner'} and our office.</p> : expired ? (
          <>
            <div className="cx-notice cx-notice-warn" role="status">This estimate has expired, so it cannot be signed. Contact us and we will confirm the price.</div>
            {questions}
            <BookCall token={token} company={doc.company} />
          </>
        ) : signOnce ? (
          <>
            <p>{tryIt}When you are ready, review the contract and sign it once. That approves the estimate and reserves your project. We confirm your start date after that.</p>
            {waiting && <p className="cx-muted">Choose one of the Choices first.</p>}
            {!hasDock(doc) && <a className="cx-btn cx-btn-primary" href={signHref}>Continue to contract</a>}
            <BookCall token={token} company={doc.company} />
          </>
        ) : (
          <>
            <p>{tryIt}To move forward, sign in to your customer portal with the email we sent your estimate to.</p>
            {!hasDock(doc) && <a className="cx-btn cx-btn-primary" href={signInHref(`/jobs/${doc.jobId}/proposal${doc.proposalId ? `/${doc.proposalId}` : ''}`)}>Sign in to continue</a>}
            <BookCall token={token} company={doc.company} />
          </>
        )}
      />
  );
  if (view.paged) return body;
  return (
    <Shell letter company={doc.company} actions={tools}>
      {!view.tooSmall && <StepThrough onClick={view.showPaged} />}
      {body}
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
    <Shell slim company={company}>
      {checking ? <p className="cx-center" role="status">Opening your project…</p> : (
        <div className="cx-section">
          <h1>This project is under contract</h1>
          {data.family ? <p>The estimate you were sent is now closed.</p> : data.inviteWhen ? (
            <p>Thank you for signing. Your project portal invitation will arrive soon.</p>
          ) : (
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

  if (error) return <Shell slim><p className="cx-center" role="alert">{error}</p></Shell>;
  if (!data) return <Shell slim><p className="cx-center" role="status">Opening your estimate…</p></Shell>;
  if (data.kind === 'signed') return <Signed data={data} />;
  return <Estimate doc={data.document} token={token} family={!!data.family} signOnce={!!data.signOnce} expired={!!data.expired} namedSigner={!!data.namedSigner} />;
}
