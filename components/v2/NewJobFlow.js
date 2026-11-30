'use client';
// New job in three short steps: where, who and what, then the walkthrough.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../AppShell';
import PlacesAutocompleteInput from '../PlacesAutocompleteInput';
import { EMPTY_JOB, STEPS, RESIDENTIAL_TYPES, stepProblem, sameAddress } from '../../lib/newJob';
import { createJob } from '../../lib/createJob';
import { COMMERCIAL_JOB_TYPES, formatPhone } from '../../lib/constants';
import { jobHref } from '../../lib/links';
import { notify } from '../../lib/dialogs';

export default function NewJobFlow() {
  const { session, loading } = useRequireAuth();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY_JOB);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [jobs, setJobs] = useState([]);
  const [matches, setMatches] = useState([]);
  const [contact, setContact] = useState(null);
  const [opportunityId, setOpportunityId] = useState(null);

  useEffect(() => {
    if (!session) return;
    supabase.from('jobs').select('id, customer_name, project_address, project_street').then(({ data }) => setJobs(data || []));
    const opp = new URLSearchParams(window.location.search).get('opp');
    if (!opp) return;
    supabase.from('opportunities').select('*').eq('id', opp).maybeSingle().then(({ data }) => {
      if (!data) return;
      setOpportunityId(data.id);
      const [first, ...rest] = String(data.contact_name || '').trim().split(/\s+/);
      setForm(f => ({
        ...f,
        project_type: data.project_type || f.project_type,
        project_street: data.site_address || data.address || '',
        first_name: first || '', last_name: rest.join(' '),
        company: data.company || '', customer_email: data.contact_email || '', customer_phone: data.contact_phone || '',
        description: [data.project, data.notes].filter(Boolean).join('. '), referral_name: data.referral_name || '',
      }));
    });
  }, [session]);

  // People already on file with a name like the one being typed.
  const typed = `${form.first_name} ${form.last_name}`.trim();
  useEffect(() => {
    if (contact || typed.length < 3) { setMatches([]); return; }
    const timer = setTimeout(() => {
      supabase.from('contacts').select('*').ilike('name', `%${typed.replace(/[%,]/g, ' ')}%`).limit(4)
        .then(({ data }) => setMatches(data || []));
    }, 250);
    return () => clearTimeout(timer);
  }, [typed, contact]);

  if (loading || !session) return null;

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setError(''); };
  const person = (key, value) => { setContact(null); set(key, value); };
  const commercial = form.project_type === 'commercial';
  const here = sameAddress(jobs, form);

  function useContact(c) {
    setContact(c);
    setMatches([]);
    setForm(f => ({
      ...f,
      first_name: c.first_name || f.first_name, last_name: c.last_name || f.last_name,
      company: c.management_company || f.company,
      customer_email: c.contact_email || f.customer_email, customer_phone: c.contact_phone || f.customer_phone,
    }));
  }

  async function next(e) {
    e.preventDefault();
    const problem = stepProblem(step, form);
    if (problem) { setError(problem); return; }
    setError('');
    if (step < STEPS.length - 1) { setStep(step + 1); return; }
    setSaving(true);
    try {
      const { job, warnings } = await createJob(form, { contact, opportunityId, staffId: session.user.id });
      if (warnings.length) await notify(`The job was created.\n\n${warnings.join('\n')}`);
      router.push(jobHref(job.id));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const field = (key, label, props = {}) => (
    <label className="v2-field">
      <span>{label}</span>
      <input value={form[key]} onChange={e => set(key, e.target.value)} {...props} />
    </label>
  );

  return (
    <AppShell>
      <div className="container">
        <form className="v2-panel v2-flow" onSubmit={next} noValidate>
          <div className="v2-kicker tan">Step {step + 1} of {STEPS.length}</div>
          <h1 className="v2-title">{STEPS[step]}</h1>
          <div className="v2-steps" aria-hidden="true">{STEPS.map((s, i) => <span key={s} className={i <= step ? 'on' : ''} />)}</div>

          {step === 0 && (
            <>
              <div className="v2-chips" role="group" aria-label="Customer type">
                {['residential', 'commercial'].map(t => (
                  <button key={t} type="button" className={`v2-chip ${form.project_type === t ? 'active' : ''}`} aria-pressed={form.project_type === t}
                    onClick={() => setForm(f => ({ ...f, project_type: t, job_type: '' }))}>{t === 'commercial' ? 'Commercial' : 'Residential'}</button>
                ))}
              </div>
              <label className="v2-field">
                <span>Street address</span>
                <PlacesAutocompleteInput value={form.project_street} onChange={v => set('project_street', v)} autoFocus
                  onPlaceSelected={p => setForm(f => ({ ...f, project_street: p.street || f.project_street, project_city: p.city || f.project_city, project_state: p.state || f.project_state, project_zip: p.zip || f.project_zip }))} />
              </label>
              {field('project_unit', 'Unit or suite')}
              <div className="v2-field-row">
                {field('project_city', 'City')}
                {field('project_state', 'State', { maxLength: 2 })}
                {field('project_zip', 'ZIP', { inputMode: 'numeric' })}
              </div>
              {commercial && field('property_name', 'Property name')}
              {here.length > 0 && (
                <div className="v2-note" role="status">
                  Already on file at this address:
                  {here.slice(0, 3).map(j => <button key={j.id} type="button" className="v2-link" onClick={() => router.push(jobHref(j.id))}>{j.customer_name || 'Open job'}</button>)}
                </div>
              )}
            </>
          )}

          {step === 1 && (
            <>
              {commercial && field('company', 'Company', { autoFocus: true })}
              <div className="v2-field-row two">
                <label className="v2-field"><span>First name</span><input value={form.first_name} onChange={e => person('first_name', e.target.value)} autoComplete="off" autoFocus={!commercial} /></label>
                <label className="v2-field"><span>Last name</span><input value={form.last_name} onChange={e => person('last_name', e.target.value)} autoComplete="off" /></label>
              </div>
              {matches.length > 0 && (
                <div className="v2-matches">
                  <div className="v2-muted">Already in your contacts:</div>
                  {matches.map(c => <button key={c.id} type="button" className="v2-sheet-row" onClick={() => useContact(c)}><b>{c.name}</b><small>{[c.contact_email, c.contact_phone].filter(Boolean).join(' · ')}</small></button>)}
                </div>
              )}
              {contact && <div className="v2-muted" role="status">Linked to {contact.name}.</div>}
              <label className="v2-field"><span>Phone</span><input type="tel" inputMode="tel" value={form.customer_phone} onChange={e => set('customer_phone', formatPhone(e.target.value))} /></label>
              {field('customer_email', 'Email', { type: 'email', inputMode: 'email' })}
              <div className="v2-field">
                <span>Job type</span>
                <div className="v2-chips" role="group" aria-label="Job type">
                  {(commercial ? COMMERCIAL_JOB_TYPES : RESIDENTIAL_TYPES).map(t => (
                    <button key={t} type="button" className={`v2-chip ${form.job_type === t ? 'active' : ''}`} aria-pressed={form.job_type === t} onClick={() => set('job_type', form.job_type === t ? '' : t)}>{t}</button>
                  ))}
                </div>
              </div>
              <label className="v2-field"><span>What do they want done?</span><textarea rows={3} value={form.description} onChange={e => set('description', e.target.value)} /></label>
              {field('referral_name', 'Referred by')}
            </>
          )}

          {step === 2 && (
            <>
              <p className="v2-muted">Put the walkthrough on the calendar now, or leave both blank and book it later.</p>
              <div className="v2-field-row two">
                {field('walkDate', 'Date', { type: 'date' })}
                {field('walkTime', 'Time', { type: 'time' })}
              </div>
              <div className="v2-summary">
                <b>{commercial ? form.company : `${form.first_name} ${form.last_name}`}</b>
                <span>{[form.project_street, form.project_unit, form.project_city, form.project_state].filter(Boolean).join(', ')}</span>
                {form.job_type && <span>{form.job_type}</span>}
              </div>
            </>
          )}

          {error && <div className="v2-error" role="alert">{error}</div>}
          <div className="v2-flow-actions">
            {step > 0 && <button type="button" className="v2-btn" onClick={() => { setStep(step - 1); setError(''); }}>Back</button>}
            <button type="submit" className="v2-btn v2-primary" disabled={saving}>{step < STEPS.length - 1 ? 'Next' : saving ? 'Creating…' : 'Create job'}</button>
          </div>
          <p className="v2-muted">Nothing gets sent. No portal invite and no email until you choose.</p>
        </form>
      </div>
    </AppShell>
  );
}
