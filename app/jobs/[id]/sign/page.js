'use client';
// A signed in customer reads the contract and signs once.
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { useDocumentAuth } from '../../../../lib/useDocumentAuth';
import useEstimate from '../../../../components/estimate/useEstimate';
import Shell from '../../../../components/estimate/Shell';
import SignContract from '../../../../components/contract/SignContract';
import { viewedDocument } from '../../../../components/estimate/ApprovePanel';
import { readPicks, isId } from '../../../../lib/signOnce';
import { signedPortalPath } from '../../../../lib/portalHandoff';
import { jobHref } from '../../../../lib/links';
import { useSettings } from '../../../../lib/useSettings';

export default function PortalSignPage() {
  const { id } = useParams();
  const router = useRouter();
  const { session } = useDocumentAuth();
  const isAdmin = session?.user?.app_metadata?.role === 'admin';
  const { settings } = useSettings();
  const [chosen, setChosen] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setChosen({ ...readPicks(window.location.search), proposalId: isId(q.get('proposal')) ? q.get('proposal') : null });
  }, []);
  const estimate = useEstimate({ jobId: id, proposalId: chosen?.proposalId || null, enabled: !!session && !!chosen && !isAdmin });
  const { doc } = estimate;
  const [preview, setPreview] = useState(null);
  const [picks, setPicks] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const back = `/jobs/${id}/proposal${chosen?.proposalId ? `/${chosen.proposalId}` : ''}`;

  const loadPreview = useCallback(async next => {
    const { data, error: failed } = await supabase.rpc('portal_preview_contract', {
      target_job_id: id, choice_id: next.choiceId, option_ids: next.optionIds, target_proposal_id: chosen.proposalId,
    });
    if (failed) setError(failed.message); else setPreview(data);
  }, [id, chosen]);

  useEffect(() => {
    if (!doc || !chosen || picks) return;
    const next = { choiceId: chosen.choiceId || doc.selection.choiceId, optionIds: chosen.optionIds || doc.selection.optionIds };
    setPicks(next);
    loadPreview(next);
  }, [doc, chosen, picks, loadPreview]);

  async function sign(signature) {
    setSaving(true);
    setError('');
    const { error: failed } = await supabase.rpc('portal_sign_contract', {
      target_job_id: id, signature_payload: signature, expected_digest: preview.digest,
      document_in: viewedDocument(doc, picks), choice_id: picks.choiceId, option_ids: picks.optionIds, target_proposal_id: chosen.proposalId,
    });
    setSaving(false);
    if (failed) {
      setError(failed.message);
      if (/changed while/i.test(failed.message)) loadPreview(picks);
      return;
    }
    router.replace(signedPortalPath(id));
  }

  if (!session) return null;
  if (isAdmin) return <Shell><div className="cx-section"><p>This is where the customer signs. Open the contract from the job to review it.</p><a className="cx-btn" href={jobHref(id, 'contract')}>Back to the job</a></div></Shell>;
  if (preview) return <SignContract preview={preview} logoUrl={settings.logo_url} onSign={sign} saving={saving} error={error} backHref={back} />;
  const message = error || estimate.error;
  return (
    <Shell back={<a className="cx-btn cx-btn-small" href={back}>Back to the estimate</a>}>
      <p className="cx-center" role={message ? 'alert' : 'status'}>{message || (estimate.legacy ? 'This contract is already signed.' : 'Opening your contract…')}</p>
    </Shell>
  );
}
