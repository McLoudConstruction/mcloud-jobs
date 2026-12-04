'use client';
// New job in three short steps: customer and address, job details, then the walkthrough.
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabaseClient';
import { useRequireAuth } from '../../lib/useAuth';
import AppShell from '../AppShell';
import PlacesAutocompleteInput from '../PlacesAutocompleteInput';
import { EMPTY_JOB, STEPS, RESIDENTIAL_TYPES, stepProblem, sameAddress, samePerson, addressFromContact } from '../../lib/newJob';
import { createJob } from '../../lib/createJob';
import { addressFromProperty, PROPERTY_ADDRESS_COLUMNS } from '../../lib/propertyAddress';
import { COMMERCIAL_JOB_TYPES, formatPhone } from '../../lib/constants';
import { jobHref } from '../../lib/links';
import { notify, askConfirm } from '../../lib/dialogs';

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
  const [found, setFound] = useState([]);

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
      if (data.property_id) {
        supabase.from('properties').select(PROPERTY_ADDRESS_COLUMNS).eq('id', data.property_id).maybeSingle()
          .then(({ data: property }) => { if (property) pickProperty(property); });
      }
    });
  }, [session]);

  // People already on file matching the name, email or phone being typed.
  const clean = v => String(v || '').replace(/[%,()*]/g, ' ').trim();
  const typed = clean(`${form.first_name} ${form.last_name}`);
  const typedEmail = clean(form.customer_email);
  const typedPhone = form.customer_phone.replace(/\D/g, '').length >= 10 ? form.customer_phone : '';
  const search = [
    typed.length >= 3 && `name.ilike.*${typed}*`,
    typedEmail.length >= 5 && `contact_email.ilike.*${typedEmail}*`,
    typedPhone && `contact_phone.eq."${typedPhone}"`,
  ].filter(Boolean).join(',');
  useEffect(() => {
    if (contact || !search) { setMatches([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      supabase.from('contacts').select('*').or(search).limit(5)
        .then(({ data }) => { if (live) setMatches(data || []); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [search, contact]);

  // Properties on file with a name like the one being typed.
  const propertyTerm = form.project_type === 'commercial' && !form.property_id ? form.property_name.replace(/[%,()*]/g, ' ').trim() : '';
  useEffect(() => {
    if (propertyTerm.length < 3) { setFound([]); return; }
    let live = true;
    const timer = setTimeout(() => {
      supabase.from('properties').select(PROPERTY_ADDRESS_COLUMNS).ilike('property_name', `%${propertyTerm}%`).order('property_name').limit(6)
        .then(({ data }) => { if (live) setFound(data || []); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [propertyTerm]);

  // Choosing a property links the job to it and brings its address along. A
  // property with no street on file leaves whatever is typed.
  function pickProperty(property) {
    const address = addressFromProperty(property);
    setFound([]);
    setError('');
    setForm(f => ({
      ...f, project_type: 'commercial', property_id: property.id, property_name: property.property_name || f.property_name,
      ...(address.project_street ? { ...address, project_unit: address.project_unit || f.project_unit } : {}),
    }));
  }

  if (loading || !session) return null;

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setError(''); };
  const person = (key, value) => { setContact(null); set(key, value); };
  const email = value => { setForm(f => ({ ...f, customer_email: value, shared_email: false })); setError(''); };
  const commercial = form.project_type === 'commercial';
  const here = sameAddress(jobs, form);

  function linkContact(c) {
    setContact(c);
    setMatches([]);
    setForm(f => ({
      ...f,
      first_name: c.first_name || f.first_name, last_name: c.last_name || f.last_name,
      company: c.management_company || f.company,
      customer_email: c.contact_email || f.customer_email, customer_phone: c.contact_phone || f.customer_phone,
      shared_email: false,
      ...addressFromContact(c, f),
    }));
    setError('');
  }

  // Before leaving the first step, settle who this is, so the job links to one
  // person in People. Returns false to stay on the step.
  async function settlePerson() {
    if (contact || form.shared_email) return true;
    let same = samePerson(matches, form);
    const typedAddress = form.customer_email.trim();
    if (!same && typedAddress) {
      const { data: found, error: findError } = await supabase.rpc('crm_find_people_by_email', { p_email: typedAddress });
      if (findError) throw new Error(`Could not check People for this email: ${findError.message}`);
      const owner = (found || [])[0];
      if (owner) {
        const { data: row, error: rowError } = await supabase.from('contacts').select('*').eq('id', owner.id).single();
        if (rowError) throw new Error(rowError.message);
        same = samePerson([row], form);
        if (!same) {
          if (await askConfirm(`${row.name || 'Someone'} in People already has the email ${typedAddress}.\n\nLink this job to ${row.name || 'that person'}?`)) {
            // Their details replace the name just typed.
            linkContact(row);
            return true;
          }
          if (!(await askConfirm(`Save ${form.first_name} ${form.last_name} as a separate person who shares that email?`))) return false;
          setForm(f => ({ ...f, shared_email: true }));
          return true;
        }
      }
    }
    if (same) { setContact(same); setMatches([]); }
    return true;
  }

  async function next(e) {
    e.preventDefault();
    const problem = stepProblem(step, form);
    if (problem) { setError(problem); return; }
    setError('');
    if (step === 0) {
      setSaving(true);
      try { if (await settlePerson()) setStep(1); }
      catch (err) { setError(err.message); }
      setSaving(false);
      return;
    }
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
                    onClick={() => setForm(f => ({ ...f, project_type: t, job_type: '', property_id: '' }))}>{t === 'commercial' ? 'Commercial' : 'Residential'}</button>
                ))}
              </div>
              {commercial && (
                <>
                  <label className="v2-field">
                    <span>Property</span>
                    <input value={form.property_name} autoComplete="off" placeholder="Search properties, or type a new name"
                      onChange={e => { setForm(f => ({ ...f, property_name: e.target.value, property_id: '' })); setError(''); }} />
                  </label>
                  {found.length > 0 && (
                    <div className="v2-matches">
                      <div className="v2-muted">Already in your properties:</div>
                      {found.map(p => <button key={p.id} type="button" className="v2-sheet-row" onClick={() => pickProperty(p)}><b>{p.property_name}</b><small>{[p.property_street, p.property_city, p.property_state].filter(Boolean).join(', ') || 'No address on file'}</small></button>)}
                    </div>
                  )}
                  {form.property_id && <div className="v2-muted" role="status">{form.project_street ? 'Linked to this property. Check the address below.' : 'Linked to this property. It has no address on file, so enter it below.'}</div>}
                </>
              )}
              {commercial && field('company', 'Company')}
              <div className="v2-field-row two">
                <label className="v2-field"><span>First name</span><input value={form.first_name} onChange={e => person('first_name', e.target.value)} autoComplete="off" autoFocus={!commercial} /></label>
                <label className="v2-field"><span>Last name</span><input value={form.last_name} onChange={e => person('last_name', e.target.value)} autoComplete="off" /></label>
              </div>
              {matches.length > 0 && (
                <div className="v2-matches">
                  <div className="v2-muted">Already in your contacts:</div>
                  {matches.map(c => <button key={c.id} type="button" className="v2-sheet-row" onClick={() => linkContact(c)}><b>{c.name}</b><small>{[c.contact_email, c.contact_phone].filter(Boolean).join(' · ')}</small></button>)}
                </div>
              )}
              {contact && <div className="v2-muted" role="status">Linked to {contact.name}.</div>}
              <label className="v2-field"><span>Phone</span><input type="tel" inputMode="tel" value={form.customer_phone} onChange={e => set('customer_phone', formatPhone(e.target.value))} /></label>
              <label className="v2-field"><span>Email</span><input type="email" inputMode="email" value={form.customer_email} onChange={e => email(e.target.value)} /></label>
              <label className="v2-field">
                <span>Street address</span>
                <PlacesAutocompleteInput value={form.project_street} onChange={v => set('project_street', v)}
                  onPlaceSelected={p => setForm(f => ({ ...f, project_street: p.street || f.project_street, project_city: p.city || f.project_city, project_state: p.state || f.project_state, project_zip: p.zip || f.project_zip }))} />
              </label>
              {field('project_unit', 'Unit or suite')}
              <div className="v2-field-row">
                {field('project_city', 'City')}
                {field('project_state', 'State', { maxLength: 2 })}
                {field('project_zip', 'ZIP', { inputMode: 'numeric' })}
              </div>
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
              <div className="v2-field">
                <span>Job type</span>
                <div className="v2-chips" role="group" aria-label="Job type">
                  {(commercial ? COMMERCIAL_JOB_TYPES : RESIDENTIAL_TYPES).map(t => (
                    <button key={t} type="button" className={`v2-chip ${form.job_type === t ? 'active' : ''}`} aria-pressed={form.job_type === t} onClick={() => set('job_type', form.job_type === t ? '' : t)}>{t}</button>
                  ))}
                </div>
              </div>
              {form.job_type === 'Multi-Family' && field('project_unit', 'Unit number')}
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
            <button type="submit" className="v2-btn v2-primary" disabled={saving}>{saving ? (step === 0 ? 'Checking…' : 'Creating…') : step < STEPS.length - 1 ? 'Next' : 'Create job'}</button>
          </div>
          <p className="v2-muted">Nothing gets sent. No portal invite and no email until you choose.</p>
        </form>
      </div>
    </AppShell>
  );
}
