'use client';
// The Leads view on Projects: every lead with its next move, and who to follow up with.
import { useState } from 'react';
import Link from 'next/link';
import { LEAD_FILTERS, LEAD_LABELS, OPEN_LEAD_STAGES, filterLeads, leadCounts, leadName } from '../../lib/leads';
import { formatPhone } from '../../lib/constants';
import FollowUpPanel from '../FollowUpPanel';

const shortDay = value => {
  if (!value) return '';
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const walkTime = value => new Date(value).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
const sourceOf = l => (l.source === 'website' ? 'Website' : l.source) || (l.referral_name ? `Referred by ${l.referral_name}` : '');

export default function LeadsSection({ leads, search, desk, canManage, loaded = true }) {
  const [filter, setFilter] = useState('open');
  const counts = leadCounts(leads);
  const shown = filterLeads(leads, filter, search);

  return (
    <section className="ld" aria-label="Leads">
      <div className="ld-filters" role="group" aria-label="Lead stage">
        {LEAD_FILTERS.map(f => (
          <button key={f.key} type="button" className={`ld-filter ${filter === f.key ? 'active' : ''}`} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
            <b>{loaded ? counts[f.key] : ''}</b><span>{f.label}</span>
          </button>
        ))}
      </div>

      {loaded && !shown.length && <div className="ld-empty">{search ? 'No lead matches that search.' : 'No leads here.'}</div>}

      {shown.map(l => {
        const open = OPEN_LEAD_STAGES.includes(l.stage) && !l.job_id;
        const address = l.address || l.site_address;
        return (
          <article key={l.id} className="ld-row">
            <button type="button" className="ld-who" onClick={() => desk.open(l.id)}>
              <b>{leadName(l)}</b>
              <small>{[l.company && l.contact_name, l.project, address].filter(Boolean).join(' · ') || 'No details yet'}</small>
            </button>
            <div className="ld-contact">
              {l.contact_phone && <a href={`tel:${l.contact_phone}`}>{formatPhone(l.contact_phone)}</a>}
              {l.contact_email && <a href={`mailto:${l.contact_email}`}>{l.contact_email}</a>}
              {!l.contact_phone && !l.contact_email && <span>No contact details</span>}
            </div>
            <div className="ld-meta">
              <span>{[shortDay(l.date_taken || l.created_at), sourceOf(l)].filter(Boolean).join(' · ')}</span>
              <span>{l.bid_walk_scheduled_at ? `Walk ${walkTime(l.bid_walk_scheduled_at)}` : l.anticipated_timeline || ''}</span>
              {l.stage === 'lost' && <span>{l.loss_reason || 'No reason recorded'}</span>}
            </div>
            <div className="ld-actions">
              {l.stage === 'converted' || !canManage
                ? <span className="v2-pill green">{LEAD_LABELS[l.stage] || l.stage}</span>
                : (
                  <select className="ld-stage" value={l.stage} aria-label={`Stage for ${leadName(l)}`} onChange={e => desk.setStage(l.id, e.target.value)}>
                    {[...OPEN_LEAD_STAGES, 'lost'].map(s => <option key={s} value={s}>{LEAD_LABELS[s]}</option>)}
                  </select>
                )}
              {l.job_id && <Link className="btn btn-sm" href={`/jobs/${l.job_id}`}>View job</Link>}
              {canManage && open && !l.bid_walk_scheduled_at && <button type="button" className="btn btn-sm" onClick={() => desk.scheduleWalk(l.id)}>Book walk</button>}
              {canManage && open && <button type="button" className="btn btn-primary btn-sm" onClick={() => desk.convert(l.id)}>Make job</button>}
            </div>
          </article>
        );
      })}
    </section>
  );
}

export function LeadFollowUps() {
  return <div className="ld-follow"><FollowUpPanel /></div>;
}
