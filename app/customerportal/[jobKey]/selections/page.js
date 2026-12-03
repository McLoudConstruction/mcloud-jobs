'use client';
// Portal v3 Selections list: "X of Y done", soonest deadline first.
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { supabase } from '../../../../lib/supabaseClient';
import { usePortalAuth } from '../../../../lib/usePortalAuth';
import usePortalV3 from '../../../../lib/usePortalV3';
import { decideByLabel, selectionState, doneCount, priceChange, priceEffect, optionName } from '../../../../lib/portalSelections';
import PortalShell from '../../../../components/portal/PortalShell';
import LoadingScreen from '../../../../components/LoadingScreen';

export default function SelectionsPage() {
  const { jobKey } = useParams();
  const router = useRouter();
  const { session, loading } = usePortalAuth();
  const { flag, jobs, loaded } = usePortalV3(session);
  const job = useMemo(() => jobs.find(j => j.slug === jobKey), [jobs, jobKey]);
  const [rows, setRows] = useState(null);
  const [opts, setOpts] = useState({});

  useEffect(() => { if (loaded && flag === false) router.replace('/customerportal/selections'); }, [loaded, flag, router]);
  useEffect(() => { if (loaded && flag && !job && jobs[0]) router.replace(`/customerportal/${jobs[0].slug}/selections`); }, [loaded, flag, job, jobs, router]);

  useEffect(() => {
    if (!job?.job_id) return undefined;
    let live = true;
    const load = async () => {
      const { data } = await supabase.from('material_selections').select('id, title, notes, why, decide_by, ordered_at, selected_option_id, status').eq('job_id', job.job_id).not('sent_at', 'is', null);
      const ids = (data || []).map(s => s.id);
      const { data: o } = ids.length ? await supabase.from('material_selection_options').select('id, selection_id, brand, item, color, price_delta').in('selection_id', ids) : { data: [] };
      if (!live) return;
      const by = {};
      (o || []).forEach(x => { (by[x.selection_id] = by[x.selection_id] || []).push(x); });
      setOpts(by); setRows(data || []);
    };
    load();
    const ch = supabase.channel(`pv3-sel-${job.job_id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'material_selections', filter: `job_id=eq.${job.job_id}` }, load).subscribe();
    return () => { live = false; supabase.removeChannel(ch); };
  }, [job?.job_id]);

  if (loading || !session) return <LoadingScreen />;
  if (!loaded || flag === null || (job && !rows)) return <PortalShell jobs={jobs} job={job}><p className="pt-center" role="status">Opening your selections…</p></PortalShell>;
  if (flag === false || !job) return null;

  const today = new Date().toISOString().slice(0, 10);
  const sorted = [...rows].sort((a, b) => (selectionState(a) === 'open' ? 0 : 1) - (selectionState(b) === 'open' ? 0 : 1) || String(a.decide_by || 'z').localeCompare(String(b.decide_by || 'z')));
  const { done, total } = doneCount(rows);
  const delta = priceChange(rows, opts);

  return (
    <PortalShell jobs={jobs} job={job} active="selections">
      <p className="pt-kicker">Selections</p>
      <h1 className="pt-headline">{total === 0 ? 'Nothing to pick yet.' : done === total ? 'All picked.' : `${done} of ${total} done.`}</h1>
      {total === 0 && <p className="pt-quiet">We will send choices here, and by email, when it is time to pick. Each one tells you the deadline.</p>}
      {total > 0 && <p className="pt-quiet">Change to your price: <strong>{delta === 0 ? '$0.00' : priceEffect(delta)}</strong></p>}
      <ul className="pt-sel-list">
        {sorted.map(s => {
          const st = selectionState(s);
          const picked = (opts[s.id] || []).find(o => o.id === s.selected_option_id);
          return (
            <li key={s.id}>
              <a className="pt-sel-row" href={`/customerportal/${job.slug}/selections/${s.id}`}>
                <span className="pt-sel-title">{s.title}</span>
                <span className="pt-sel-sub">
                  {st === 'open' && decideByLabel(s.decide_by, today)}
                  {st === 'chosen' && `You picked ${picked ? optionName(picked) : 'an option'}. You can change it until we order.`}
                  {st === 'ordered' && `Ordered${picked ? `: ${optionName(picked)}` : ''}.`}
                </span>
                <span className={`pt-sel-tag ${st}`}>{st === 'open' ? 'Choose' : st === 'chosen' ? 'Picked' : 'Ordered'}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </PortalShell>
  );
}
