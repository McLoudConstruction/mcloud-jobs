'use client';
// The estimate's settings on the Sell, Scope page: start from a job type kit
// or a past estimate, then title, recommendation, payment terms, validity and
// timeline. Ends with a "ready to send" checklist.
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../lib/supabaseClient';
import { useStaffAuth } from '../lib/staffAuthContext';
import { useSettings } from '../lib/useSettings';
import PaymentTermsEditor from './PaymentTermsEditor';
import PopupModal from './PopupModal';
import StaffAvatar from './StaffAvatar';
import { effectiveTerms, normalizeTerms, describeTerms } from '../lib/paymentTerms';
import { projectTitle, validDaysFor, validUntil, longDate, estimateSummary, initialSelection, sortedChoices, choiceTitle, estimateType, TYPE_LABELS, fillTokens } from '../lib/estimateModel';
import { checkReadiness } from '../lib/readiness';
import { KIT_CATEGORIES, categoryLabel, suggestCategory } from '../lib/kits';
import { templateName } from '../lib/assemblies';
import { applyKit, loadKitCosts, duplicateEstimate, saveAsKit, migrationHint } from '../lib/estimateActions';
import { sizesFrom, neededSizes, missingSizes } from '../lib/kitCosts';
import { appHref } from '../lib/links';
import { askConfirm } from '../lib/dialogs';

export default function EstimateSetupCard({ job, jobId, onSave, onApplied }) {
  const { settings } = useSettings();
  const { session, role } = useStaffAuth();
  const [data, setData] = useState({ choices: [], groups: [], taggedPhotos: 0, preparer: null, staff: [], snippets: [] });
  const [dialog, setDialog] = useState(null); // 'kit' | 'copy'
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const locked = !!job.estimate_groups_submitted_at;
  const [revision, setRevision] = useState(0);

  const load = useCallback(async () => {
    const [choices, groups, media, preparer, staff, snippets, unpriced, openGc, bundles] = await Promise.all([
      supabase.from('estimate_scope_options').select('*').eq('job_id', jobId).order('sort_order'),
      supabase.from('estimate_groups').select('*').eq('job_id', jobId).order('sort_order'),
      supabase.from('estimate_line_media').select('id', { count: 'exact', head: true }).eq('job_id', jobId).not('photo_id', 'is', null),
      supabase.rpc('get_estimate_preparer', { target_job_id: jobId }),
      supabase.from('staff_users').select('id, full_name, email, status').order('full_name'),
      supabase.from('estimate_snippets').select('*').eq('active', true).order('sort_order'),
      supabase.from('job_estimate_items').select('id', { count: 'exact', head: true }).eq('job_id', jobId).eq('needs_price', true).is('merged_from_group_id', null),
      supabase.from('estimate_gc').select('id', { count: 'exact', head: true }).eq('job_id', jobId).is('price', null),
      supabase.from('estimate_bundles').select('*').eq('job_id', jobId),
    ]);
    setData({
      choices: choices.data || [], groups: groups.data || [], taggedPhotos: media.count || 0,
      preparer: preparer.data?.[0] || null, staff: (staff.data || []).filter(s => s.status === 'active'), snippets: snippets.data || [],
      unpricedCosts: unpriced.count || 0, gcOpen: openGc.count || 0, bundles: bundles.data || [],
    });
  }, [jobId]);

  useEffect(() => { load(); }, [load, job.prepared_by, job.estimate_mode]);
  useEffect(() => {
    const channel = supabase.channel(`estimate-setup-${jobId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_groups', filter: `job_id=eq.${jobId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estimate_scope_options', filter: `job_id=eq.${jobId}` }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [jobId, load]);

  const { choices, groups, preparer } = data;
  const picks = sortedChoices(job, choices);
  const selection = initialSelection({ job, choices, groups });
  const summary = estimateSummary({ job, bundles: data.bundles, choices, groups, settings, contractPrice: job.contract_price, choiceId: selection.choiceId, optionIds: selection.optionIds });
  const readiness = checkReadiness({ job, bundles: data.bundles, choices, groups, settings, contractPrice: job.contract_price, taggedPhotos: data.taggedPhotos, preparer, unpricedCosts: data.unpricedCosts, gcOpen: data.gcOpen });

  async function save(patch) {
    setError('');
    const ok = await onSave(patch);
    if (ok === false) setError('That was not saved. If this is new, run migration 183 in Supabase.');
  }

  async function done(message) {
    setDialog(null);
    setNotice(message);
    await onApplied();
    await load();
    setRevision(r => r + 1);
  }

  return (
    <div className="card">
      <div className="scope-card-head">
        <h3>Estimate setup</h3>
        <div className="scope-card-actions">
          <div className="scope-card-actions-row">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setDialog('kit')} disabled={locked}>Apply a job type kit</button>
            <button type="button" className="btn btn-sm" onClick={() => setDialog('copy')} disabled={locked}>Copy a past estimate</button>
          </div>
        </div>
      </div>

      <div style={{ fontSize: 13, marginBottom: 8 }}>
        <b>{projectTitle(job)}</b> · {TYPE_LABELS[estimateType({ job, choices, groups, contractPrice: job.contract_price })]}
        <br />
        <span style={{ color: 'var(--ink-soft)' }}>
          {describeTerms(summary.terms, summary.total) || 'No payment terms'} Valid until {longDate(validUntil(job, settings))}{job.proposal_sent_at || job.estimate_valid_until ? '' : ' if sent today'}.
        </span>
      </div>

      <Readiness readiness={readiness} />
      {notice && <div style={{ fontSize: 12.5, marginTop: 8 }}>{notice}</div>}
      {error && <div className="error-text" style={{ marginTop: 8 }}>{error}</div>}

      <div className="section-actions">
        <button type="button" className="btn btn-sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide settings' : 'Title, recommendation, terms, timeline'}</button>
      </div>

      {open && (
        <Settings
          key={`${job.id}-${revision}`}
          job={job} settings={settings} picks={picks} summary={summary} data={data} session={session} role={role}
          locked={locked} save={save} onSaveKit={async input => {
            setError('');
            try { await saveAsKit(jobId, input); setNotice(`Saved "${input.label}" as a kit.`); }
            catch (err) { setError(migrationHint(err)); }
          }}
        />
      )}

      {dialog === 'kit' && <KitDialog job={job} jobId={jobId} onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'copy' && <CopyDialog job={job} jobId={jobId} onClose={() => setDialog(null)} onDone={done} />}
    </div>
  );
}

function Readiness({ readiness }) {
  const { ready, block, mention } = readiness;
  return (
    <div style={{ borderLeft: `4px solid ${ready ? '#3a6b45' : '#a13f3f'}`, padding: '6px 12px' }} aria-live="polite">
      <b style={{ fontSize: 13 }}>{ready ? 'Ready to send' : 'Not ready to send yet'}</b>
      {block.length > 0 && <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12.5 }}>{block.map(b => <li key={b.key}>{b.text}</li>)}</ul>}
      {mention.length > 0 && (
        <details style={{ fontSize: 12, color: 'var(--ink-soft)', marginTop: 4 }}>
          <summary>{mention.length} optional {mention.length === 1 ? 'idea' : 'ideas'}</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{mention.map(m => <li key={m.key}>{m.text}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Settings({ job, settings, picks, summary, data, session, role, locked, save, onSaveKit }) {
  const [title, setTitle] = useState(job.project_title || '');
  const [note, setNote] = useState(job.recommendation_note || '');
  const [terms, setTerms] = useState(() => effectiveTerms(job, settings).terms);
  const [days, setDays] = useState(job.estimate_valid_days ?? '');
  const [until, setUntil] = useState(job.estimate_valid_until || '');
  const [timeline, setTimeline] = useState(job.estimate_timeline || []);
  const [kitName, setKitName] = useState('');
  const [kitCategory, setKitCategory] = useState(() => suggestCategory(job) || 'kitchen');
  const own = normalizeTerms(job.payment_terms);

  const me = session?.user?.id;
  const staff = data.staff;
  const setRow = (i, patch) => setTimeline(t => t.map((r, n) => (n === i ? { ...r, ...patch } : r)));

  return (
    <div style={{ borderTop: '1px solid var(--line)', marginTop: 12, paddingTop: 12 }}>
      <label>Project title on the estimate</label>
      <input value={title} disabled={locked} placeholder={projectTitle({ ...job, project_title: '' })}
        onChange={e => setTitle(e.target.value)} onBlur={() => { if (title !== (job.project_title || '')) save({ project_title: title.trim() || null }); }} />

      <label style={{ marginTop: 12 }}>Prepared by</label>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {data.preparer && <StaffAvatar name={data.preparer.full_name} photoPath={data.preparer.photo_storage_path} size={36} />}
        {(role === 'owner' || role === 'general_manager') && staff.length > 1 ? (
          <select value={job.prepared_by || ''} onChange={e => save({ prepared_by: e.target.value || null })} style={{ maxWidth: 260 }}>
            <option value="">Not set</option>
            {staff.map(s => <option key={s.id} value={s.id}>{s.full_name || s.email}</option>)}
          </select>
        ) : (
          <span style={{ fontSize: 13 }}>{data.preparer?.full_name || 'Not set'}</span>
        )}
        {me && job.prepared_by !== me && <button type="button" className="btn btn-sm" onClick={() => save({ prepared_by: me })}>Set to me</button>}
        <Link href="/settings/account" style={{ fontSize: 12 }}>My photo and bio</Link>
      </div>

      {picks.length > 0 && (
        <>
          <label style={{ marginTop: 12 }}>Recommended Choice</label>
          <select value={job.recommended_scope_option_id || ''} disabled={locked} onChange={e => save({ recommended_scope_option_id: e.target.value || null })}>
            <option value="">Pick one</option>
            {picks.map(c => <option key={c.id} value={c.id}>{choiceTitle(c.label)}</option>)}
          </select>
        </>
      )}
      <label style={{ marginTop: 12 }}>{picks.length ? 'Why you recommend it' : 'Note to the customer (optional)'}</label>
      <textarea rows={3} value={note} disabled={locked} onChange={e => setNote(e.target.value)}
        onBlur={() => { if (note !== (job.recommendation_note || '')) save({ recommendation_note: note.trim() || null }); }} />
      {data.snippets.length > 0 && !locked && (
        <select value="" aria-label="Insert a saved sentence" style={{ maxWidth: 320, marginTop: 4 }} onChange={e => {
          const hit = data.snippets.find(s => s.id === e.target.value);
          if (!hit) return;
          const next = [note.trim(), fillTokens(hit.body, job)].filter(Boolean).join(' ');
          setNote(next);
          save({ recommendation_note: next });
        }}>
          <option value="">Insert a saved sentence…</option>
          {data.snippets.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
      )}

      <h4 style={{ margin: '18px 0 4px' }}>Payment terms</h4>
      <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 6 }}>
        {own ? 'Set for this estimate only.' : 'Using the company default. Saving here changes this estimate only.'}
      </div>
      <PaymentTermsEditor value={terms} onChange={setTerms} total={summary.total} disabled={locked} />
      <div className="section-actions">
        <button type="button" className="btn btn-sm btn-primary" disabled={locked} onClick={() => save({ payment_terms: normalizeTerms(terms) || {} })}>Save terms for this estimate</button>
        {own && <button type="button" className="btn btn-sm" disabled={locked} onClick={async () => { await save({ payment_terms: {} }); setTerms(effectiveTerms({ ...job, payment_terms: {} }, settings).terms); }}>Back to company default</button>}
      </div>

      <h4 style={{ margin: '18px 0 4px' }}>Valid for</h4>
      <div className="scope-line-grid">
        <div>
          <label>Days after sending</label>
          <input inputMode="numeric" value={days} disabled={locked} placeholder={String(validDaysFor({}, settings))}
            onChange={e => setDays(e.target.value.replace(/\D/g, ''))}
            onBlur={() => { const n = days === '' ? null : Number(days); if (n !== (job.estimate_valid_days ?? null)) save({ estimate_valid_days: n }); }} />
        </div>
        <div>
          <label>Or an exact end date</label>
          <input type="date" value={until} disabled={locked} onChange={e => { setUntil(e.target.value); save({ estimate_valid_until: e.target.value || null }); }} />
        </div>
      </div>

      <h4 style={{ margin: '18px 0 4px' }}>Timeline</h4>
      <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 6 }}>Relative only. The customer is told the start date is confirmed after signing.</div>
      {timeline.map((row, i) => (
        <div key={i} className="list-row" style={{ flexWrap: 'wrap' }}>
          <input value={row.label || ''} disabled={locked} placeholder="Week 1" style={{ width: 130, flex: 'none' }} onChange={e => setRow(i, { label: e.target.value })} />
          <input value={row.detail || ''} disabled={locked} placeholder="What happens" style={{ flex: 1, minWidth: 140 }} onChange={e => setRow(i, { detail: e.target.value })} />
          <input inputMode="numeric" value={row.duration_days ?? ''} disabled={locked} placeholder="Days" aria-label="Working days" style={{ width: 70, flex: 'none' }}
            onChange={e => setRow(i, { duration_days: e.target.value === '' ? null : Number(e.target.value.replace(/\D/g, '')) })} />
          <button type="button" className="row-remove" disabled={locked} aria-label="Remove step" onClick={() => setTimeline(t => t.filter((_, n) => n !== i))}>×</button>
        </div>
      ))}
      <div className="section-actions">
        <button type="button" className="btn btn-sm" disabled={locked} onClick={() => setTimeline(t => [...t, { label: '', detail: '', duration_days: null }])}>+ Add step</button>
        <button type="button" className="btn btn-sm btn-primary" disabled={locked} onClick={() => save({ estimate_timeline: timeline.filter(r => (r.label || r.detail || '').trim()) })}>Save timeline</button>
      </div>

      <h4 style={{ margin: '18px 0 4px' }}>Save as a kit</h4>
      <div style={{ fontSize: 11.5, color: 'var(--ink-soft)', marginBottom: 6 }}>Reuse this scope, Choices, Options, timeline and terms on the next job. Prices are not saved.</div>
      <div className="list-row" style={{ flexWrap: 'wrap' }}>
        <input value={kitName} onChange={e => setKitName(e.target.value)} placeholder="Kit name" style={{ flex: 1, minWidth: 160 }} />
        <select value={kitCategory} onChange={e => setKitCategory(e.target.value)} style={{ width: 'auto' }}>
          {KIT_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
        <button type="button" className="btn btn-sm" disabled={!kitName.trim()} onClick={() => { onSaveKit({ label: kitName.trim(), category: kitCategory }); setKitName(''); }}>Save kit</button>
      </div>
    </div>
  );
}

function KitDialog({ job, jobId, onClose, onDone }) {
  const [kits, setKits] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [sizing, setSizing] = useState(null); // { kit, lines }
  const [typed, setTyped] = useState({ roomLengthFt: '', roomWidthFt: '', showerWidthIn: '', showerDepthIn: '', wallHeightFt: '8' });
  const suggested = suggestCategory(job);

  useEffect(() => {
    supabase.from('assembly_templates').select('*').eq('active', true).order('sort_order').then(({ data, error: err }) => {
      if (err) setError(err.message);
      setKits(data || []);
    });
  }, []);

  async function apply(kit, sizes) {
    setBusy(kit.id); setError('');
    try {
      if (!sizes) {
        const lines = await loadKitCosts(kit.id);
        if (neededSizes(lines).length) { setSizing({ kit, lines }); setBusy(''); return; }
      }
      const plan = await applyKit(jobId, kit, sizes || {});
      const waiting = plan.waiting ? `${plan.waiting} cost line${plan.waiting === 1 ? ' needs' : 's need'} your cost before there is a price.` : '';
      await onDone([`Applied "${kit.label}".`, waiting, ...plan.skipped].filter(Boolean).join(' '));
    } catch (err) {
      setError(migrationHint(err));
      setBusy('');
    }
  }

  if (sizing) {
    const sizes = sizesFrom(typed);
    const missing = missingSizes(sizing.lines, sizes);
    const box = (key, label) => (
      <div><label htmlFor={`kit-${key}`}>{label}</label><input id={`kit-${key}`} inputMode="decimal" value={typed[key]} onChange={e => setTyped(t => ({ ...t, [key]: e.target.value }))} /></div>
    );
    return (
      <PopupModal open onClose={busy ? () => {} : onClose} maxWidth={560}>
        <h3 style={{ marginTop: 0 }}>Sizes for {sizing.kit.label}</h3>
        <div className="scope-line-grid">
          {box('roomLengthFt', 'Room length, ft')}{box('roomWidthFt', 'Room width, ft')}
          {box('showerWidthIn', 'Shower width, in')}{box('showerDepthIn', 'Shower depth, in')}
          {box('wallHeightFt', 'Tiled wall height, ft')}
        </div>
        <div className="pick-intro">Floor {sizes.floor_sf} sq ft · Shower floor {sizes.shower_floor_sf} sq ft · Shower walls {sizes.wall_sf} sq ft</div>
        {error && <div className="error-text" style={{ marginBottom: 10 }}>{error}</div>}
        <div className="section-actions">
          <button type="button" className="btn btn-sm btn-primary" disabled={!!busy || missing.length > 0} onClick={() => apply(sizing.kit, sizes)}>{busy ? 'Applying…' : 'Apply kit'}</button>
          <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => setSizing(null)}>Back</button>
        </div>
      </PopupModal>
    );
  }

  const sorted = [...(kits || [])].sort((a, b) => (b.category === suggested) - (a.category === suggested));
  return (
    <PopupModal open onClose={busy ? () => {} : onClose} maxWidth={560}>
      <h3 style={{ marginTop: 0 }}>Apply a job type kit</h3>
      <div className="pick-intro">
        A kit only adds. Anything you already typed stays. Save any open scope edits first.
      </div>
      {error && <div className="error-text" style={{ marginBottom: 10 }}>{error}</div>}
      {kits === null && <div className="empty-state">Loading kits…</div>}
      {kits?.length === 0 && <div className="empty-state">No kits yet. Run migration 185, or add one under Assemblies.</div>}
      {sorted.map(kit => (
        <button key={kit.id} type="button" className="pick-row" disabled={!!busy} onClick={() => apply(kit)}>
          <b>{kit.tier ? `${categoryLabel(kit.category)}: ${templateName(kit)}` : kit.label}</b>
          {kit.category === suggested && <span className="badge" style={{ background: '#9b773d', marginLeft: 8 }}>Suggested</span>}
          {kit.description && <span className="pick-row-detail">{kit.description}</span>}
          {busy === kit.id && <span className="pick-row-detail">Applying…</span>}
        </button>
      ))}
      <Link href={appHref('assemblies')} style={{ fontSize: 14, textDecoration: 'underline' }}>Manage kits →</Link>
    </PopupModal>
  );
}

function CopyDialog({ job, jobId, onClose, onDone }) {
  const [term, setTerm] = useState('');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const timer = setTimeout(async () => {
      let query = supabase.from('jobs').select('id, customer_name, job_type, project_address, project_number, estimate_number, created_at')
        .eq('project_type', job.project_type).neq('id', jobId).order('created_at', { ascending: false }).limit(15);
      const clean = term.replace(/[,()%*]/g, ' ').trim();
      if (clean) query = query.or(['customer_name', 'job_type', 'project_address', 'project_number', 'estimate_number'].map(c => `${c}.ilike.%${clean}%`).join(','));
      const { data, error: err } = await query;
      if (!live) return;
      if (err) setError(err.message); else setRows(data || []);
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [term, jobId, job.project_type]);

  async function copy(source) {
    if (!(await askConfirm(`Copy the estimate from ${source.customer_name || 'that job'}? Their name, address, photos and signatures are not copied. Check every price before sending.`))) return;
    setBusy(true); setError('');
    try {
      await duplicateEstimate(source.id, jobId);
      await onDone('Estimate copied. Check the wording and every price before sending.');
    } catch (err) {
      setError(migrationHint(err));
      setBusy(false);
    }
  }

  return (
    <PopupModal open onClose={busy ? () => {} : onClose} maxWidth={560}>
      <h3 style={{ marginTop: 0 }}>Copy a past estimate</h3>
      <input value={term} onChange={e => setTerm(e.target.value)} placeholder="Search by customer, job type, address or number" autoFocus />
      {error && <div className="error-text" style={{ margin: '10px 0' }}>{error}</div>}
      <div style={{ marginTop: 10 }}>
        {rows.map(r => (
          <button key={r.id} type="button" className="pick-row" disabled={busy} onClick={() => copy(r)}>
            <b>{r.customer_name || 'Unnamed'}</b> · {r.job_type || 'Project'}
            <span className="pick-row-detail">{[r.project_number || r.estimate_number, r.project_address].filter(Boolean).join(' · ')}</span>
          </button>
        ))}
        {!rows.length && <div className="empty-state">No matching projects.</div>}
      </div>
    </PopupModal>
  );
}
