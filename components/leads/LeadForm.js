'use client';
// New lead and edit lead.
import { useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { formatPhone } from '../../lib/constants';
import OpportunityPhotosPanel from '../OpportunityPhotosPanel';

const empty = () => ({ project_type: '', company: '', project: '', contact_name: '', contact_email: '', contact_phone: '', anticipated_timeline: '', date_taken: new Date().toLocaleDateString('en-CA'), notes: '', referral_name: '', address: '' });

// Only the fields on this form are saved, so editing never writes back anything
// else on the lead.
const fieldsOf = lead => Object.fromEntries(Object.entries(empty()).map(([key, blank]) => [key, lead?.[key] ?? blank]));

export default function LeadForm({ lead, onSaved, onCancel }) {
  const editingId = lead?.id || null;
  const [form, setForm] = useState(() => fieldsOf(lead));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [autofillNote, setAutofillNote] = useState('');
  const timer = useRef(null);
  const update = (field, value) => setForm(prev => ({ ...prev, [field]: value }));

  function nameChange(value) {
    update('contact_name', value);
    clearTimeout(timer.current);
    if (!value.trim()) { setSuggestions([]); setShowSuggestions(false); return; }
    timer.current = setTimeout(async () => {
      const { data } = await supabase.from('contacts').select('*').ilike('name', `%${value.trim()}%`).limit(5);
      setSuggestions(data || []);
      setShowSuggestions((data || []).length > 0);
    }, 250);
  }

  function applySuggestion(contact) {
    setForm(prev => ({
      ...prev,
      contact_name: contact.name || prev.contact_name,
      contact_email: contact.contact_email || prev.contact_email,
      contact_phone: contact.contact_phone || prev.contact_phone,
      company: contact.management_company || prev.company,
      project_type: contact.management_company ? 'commercial' : prev.project_type,
    }));
    setShowSuggestions(false);
    const filled = [contact.contact_email && 'email', contact.contact_phone && 'phone', contact.management_company && 'company'].filter(Boolean);
    setAutofillNote(`Filled from ${contact.name}: ${filled.join(', ') || 'name only'}.`);
  }

  async function submit(e) {
    e.preventDefault();
    // Only a new lead needs a name. An edit is never blocked.
    if (!editingId && !form.company.trim() && !form.project.trim() && !form.contact_name.trim()) {
      setError('Enter a contact name, company or project.');
      return;
    }
    setSaving(true); setError('');
    const { error: failed } = editingId
      ? await supabase.from('opportunities').update(form).eq('id', editingId)
      : await supabase.from('opportunities').insert({ ...form, stage: 'prospecting' });
    if (failed) { setSaving(false); setError(failed.message); return; }

    if (!editingId && (form.contact_email.trim() || form.contact_name.trim())) {
      const { data: existing } = form.contact_email.trim()
        ? await supabase.from('contacts').select('id').eq('contact_email', form.contact_email.trim()).maybeSingle()
        : { data: null };
      if (!existing) {
        const [first, ...rest] = form.contact_name.trim().split(' ');
        await supabase.from('contacts').insert({
          name: form.contact_name.trim() || form.company.trim() || 'Unnamed',
          first_name: first || null,
          last_name: rest.join(' ') || null,
          contact_email: form.contact_email.trim() || null,
          contact_phone: form.contact_phone.trim() || null,
          management_company: form.project_type === 'commercial' ? form.company.trim() || null : null,
          contact_type: form.project_type === 'commercial' ? 'Commercial' : 'Residential - Homeowner',
        });
      }
    }
    setSaving(false);
    onSaved();
  }

  return (
    <form onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit lead' : 'New lead'}</h3>
      <div className="two-col">
        <div>
          <label>Project type</label>
          <select value={form.project_type || ''} onChange={e => update('project_type', e.target.value)}>
            <option value="">Select…</option>
            <option value="residential">Residential</option>
            <option value="commercial">Commercial</option>
          </select>
        </div>
        {form.project_type === 'commercial' && <div><label>Company</label><input value={form.company} onChange={e => update('company', e.target.value)} /></div>}
        <div><label>Project</label><input value={form.project} onChange={e => update('project', e.target.value)} /></div>
        <div><label>Address</label><input value={form.address} onChange={e => update('address', e.target.value)} placeholder="Street, city, state" /></div>
        <div style={{ position: 'relative' }}>
          <label>Contact name</label>
          <input value={form.contact_name} onChange={e => nameChange(e.target.value)} autoComplete="off"
            onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 150)} />
          {showSuggestions && (
            <div style={{ position: 'absolute', top: '100%', zIndex: 10, background: 'var(--card-bg)', border: '1px solid var(--panel-line)', borderRadius: 5, width: '100%', marginTop: 2 }}>
              {suggestions.map(s => (
                <div key={s.id} onMouseDown={() => applySuggestion(s)} style={{ padding: '8px 12px', fontSize: 13, cursor: 'pointer', borderBottom: '1px solid var(--line)' }}>
                  <b>{s.name}</b>{s.management_company ? `, ${s.management_company}` : ''}
                  <div style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                    {[s.contact_email, s.contact_phone ? formatPhone(s.contact_phone) : null].filter(Boolean).join(' · ') || 'Click to autofill'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div><label>Contact email</label><input type="email" value={form.contact_email} onChange={e => update('contact_email', e.target.value)} /></div>
        <div><label>Contact phone</label><input value={form.contact_phone} onChange={e => update('contact_phone', formatPhone(e.target.value))} /></div>
        <div><label>Anticipated timeline</label><input value={form.anticipated_timeline} onChange={e => update('anticipated_timeline', e.target.value)} placeholder="e.g. Q1 2027" /></div>
        <div><label>Referral name</label><input value={form.referral_name} onChange={e => update('referral_name', e.target.value)} placeholder="Who referred this lead to us?" /></div>
        <div><label>Date entered</label><input type="date" value={form.date_taken || ''} onChange={e => update('date_taken', e.target.value)} /></div>
      </div>
      {autofillNote && <div className="v2-muted" style={{ marginTop: 6 }}>{autofillNote}</div>}
      <label>Notes</label>
      <textarea value={form.notes} onChange={e => update('notes', e.target.value)} />
      {editingId && <OpportunityPhotosPanel opportunityId={editingId} />}
      {error && <div className="error-text" role="alert">{error}</div>}
      <div className="section-actions">
        <button className="btn btn-primary btn-sm" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create lead'}</button>
        <button className="btn btn-sm" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
