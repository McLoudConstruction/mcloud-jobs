'use client';
// The top of the new job page (name and the stage line) and the tabs for the
// things on the job.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import MapLinkMenu from '../MapLinkMenu';
import { AREAS, itemsFor, areaFor, notYet } from '../../lib/jobRail';
import { STAGES, stageLabel } from '../../lib/redesign/stages';
import { formattedProjectNumber } from '../../lib/constants';
import { appHref } from '../../lib/links';

export function JobHeader({ job, row, menu, onMessage, onPhoto }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = e => { if (e.key === 'Escape' || (e.type === 'mousedown' && !box.current?.contains(e.target))) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  const stage = row?.stage;
  const at = STAGES.findIndex(s => s.key === stage);
  const flag = job.stage === 'lost' ? 'Lost' : row?.view === 'hold' ? 'On hold' : '';
  const first = String(job.customer_name || '').split(' ')[0];

  return (
    <>
      <div className="lt-crumb"><Link href={appHref('jobs')}>Projects</Link> / {formattedProjectNumber(job)}</div>
      <div className="lt-head" style={{ marginTop: 6 }}>
        <div style={{ minWidth: 0, flex: '1 1 360px' }}>
          <h1 className="lt-title">{[job.customer_name || 'Unnamed customer', job.job_type].filter(Boolean).join(' · ')}</h1>
          <div className="lt-sub" style={{ fontSize: 14, marginTop: 6 }}>
            {flag && <span className={`lt-kind ${job.stage === 'lost' ? 'red' : 'amber'}`} style={{ display: 'inline-flex', marginRight: 12 }}>{flag}</span>}
            {job.property_name && <b>{job.property_name} · </b>}
            {job.project_address
              ? <MapLinkMenu address={job.project_address} style={{ color: 'inherit', textDecoration: 'underline' }}>{job.project_address}</MapLinkMenu>
              : 'No address yet'}
          </div>
        </div>
        <div className="lt-actions">
          <button type="button" className="v2-btn" onClick={onMessage}>{first ? `Message ${first}` : 'Message'}</button>
          <button type="button" className="v2-btn" onClick={onPhoto}>Photo</button>
          <div ref={box} className="lt-statusbtn">
            <button type="button" className="v2-btn" aria-label="Job actions" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>•••</button>
            {open && (
              <div className="v2-menu v2-status-menu" role="menu">
                {menu.map(item => (
                  <button key={item.label} type="button" role="menuitem" className={`more-sheet-link ${item.danger ? 'v2-danger' : ''}`} onClick={() => { setOpen(false); item.run(); }}>{item.label}</button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {job.stage !== 'lost' && at >= 0 && (
        <ol className="lt-status" aria-label={`Stage: ${stageLabel(stage)}`} data-step={`Step ${at + 1} of ${STAGES.length}`}>
          {STAGES.map((s, i) => (
            <li key={s.key} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span>{s.label}</span></li>
          ))}
        </ol>
      )}
    </>
  );
}

const countFor = (key, facts, extra) => {
  if (key === 'messages') return facts?.questions || 0;
  if (key === 'punch') return facts?.punchOpen || 0;
  if (key === 'photos') return extra.photos || 0;
  if (key === 'selections') return facts?.picksOverdue || 0;
  return 0;
};

export function JobRail({ job, tab, section, facts, extra = {}, onSelect }) {
  const current = areaFor(tab, section);
  return (
    <nav className="v2-tabbar v2-jobtabs" aria-label="Job">
      {AREAS.map(area => {
        const first = itemsFor(area, job)[0];
        const count = countFor(area.key, facts, extra);
        const waitingFor = notYet(area.key, job);
        return (
          <button key={area.key} type="button" title={waitingFor || undefined} aria-current={current.key === area.key ? 'page' : undefined}
            className={`v2-tab ${current.key === area.key ? 'active' : ''} ${waitingFor ? 'dim' : ''}`}
            onClick={() => onSelect(first.tab, first.section)}>
            <span>{area.label}</span>
            {count > 0 && <small>{count}</small>}
          </button>
        );
      })}
    </nav>
  );
}

export function AreaTabs({ job, tab, section, onSelect }) {
  const area = areaFor(tab, section);
  const items = itemsFor(area, job);
  if (items.length < 2) return null;
  return (
    <div className="tab-sections-pills v2-area-tabs" role="group" aria-label={`${area.label} pages`}>
      {items.map(i => {
        const active = i.tab === tab && (!i.section || i.section === section || (area.key === 'home' && section === 'overview' && i.section === 'summary'));
        return <button key={i.label} type="button" className={`tab-section-btn ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => onSelect(i.tab, i.section)}>{i.label}</button>;
      })}
    </div>
  );
}
