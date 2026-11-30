'use client';
// The top of the new job page (name, status, stage track, money) and the rail of
// things on the job.
import { useEffect, useRef, useState } from 'react';
import MapLinkMenu from '../MapLinkMenu';
import { AREAS, itemsFor, areaFor, notYet } from '../../lib/jobRail';
import { STAGES, stageLabel } from '../../lib/redesign/stages';
import { STAGE_LABELS, formattedProjectNumber } from '../../lib/constants';
import { fmtMoney } from '../../lib/format';

export function JobHeader({ job, row, money, menu, onMessage, onPhoto }) {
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
  const status = job.stage === 'lost' ? 'Lost' : row?.view === 'hold' ? 'On hold' : row?.view === 'waiting' ? 'Estimate sent' : stage ? stageLabel(stage) : STAGE_LABELS[job.stage];
  const tone = job.stage === 'lost' ? 'red' : row?.view === 'hold' ? 'amber' : '';

  return (
    <>
      <div className="v2-head v2-job-head">
        <div>
          <div className="v2-kicker tan">{[formattedProjectNumber(job), job.job_type].filter(Boolean).join(' · ')}</div>
          <h1 className="v2-title">{job.customer_name || 'Unnamed customer'}</h1>
          <div className="v2-muted">
            {job.property_name && <b>{job.property_name} · </b>}
            {job.project_address
              ? <MapLinkMenu address={job.project_address} style={{ color: 'inherit', textDecoration: 'underline' }}>{job.project_address}</MapLinkMenu>
              : 'No address yet'}
            {job.customer_email ? ` · ${job.customer_email}` : ''}
          </div>
        </div>
        <div className="v2-job-actions">
          <button type="button" className="v2-btn" onClick={onMessage}>Message</button>
          <button type="button" className="v2-btn" onClick={onPhoto}>Photo</button>
          <div ref={box} style={{ position: 'relative' }}>
            <button type="button" className={`v2-btn v2-status ${tone}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>{status} ▾</button>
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
        <ol className="v2-track" aria-label={`Stage: ${stageLabel(stage)}`}>
          {STAGES.map((s, i) => (
            <li key={s.key} className={i < at ? 'done' : i === at ? 'now' : ''} aria-current={i === at ? 'step' : undefined}><span />{s.label}</li>
          ))}
        </ol>
      )}

      <dl className="v2-money">
        <div><dt>{job.contract_finalized_at ? 'Contract' : 'Estimate'}</dt><dd>{money.price ? fmtMoney(money.price) : 'Not priced'}</dd></div>
        {money.margin !== null && <div><dt>Margin</dt><dd className={money.margin > 0 ? 'good' : 'bad'}>{money.margin.toFixed(1)}%</dd></div>}
        <div><dt>Paid</dt><dd>{fmtMoney(money.paid)}</dd></div>
        <div><dt>Next payment</dt><dd className="plain">{money.next || 'None scheduled'}</dd></div>
      </dl>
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
    <nav className="v2-rail" aria-label="Job">
      {AREAS.map(area => {
        const first = itemsFor(area, job)[0];
        const count = countFor(area.key, facts, extra);
        const waitingFor = notYet(area.key, job);
        return (
          <button key={area.key} type="button" title={waitingFor || undefined} aria-current={current.key === area.key ? 'page' : undefined}
            className={`v2-rail-item ${current.key === area.key ? 'active' : ''} ${waitingFor ? 'dim' : ''}`}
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
    <div className="v2-area-tabs" role="group" aria-label={`${area.label} pages`}>
      {items.map(i => {
        const active = i.tab === tab && (!i.section || i.section === section || (area.key === 'home' && section === 'overview' && i.section === 'summary'));
        return <button key={i.label} type="button" className={`v2-chip ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => onSelect(i.tab, i.section)}>{i.label}</button>;
      })}
    </div>
  );
}
