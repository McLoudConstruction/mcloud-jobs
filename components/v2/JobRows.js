'use client';
// The job table used on Projects and Leads.
import Link from 'next/link';
import { ActionLink } from './NextAction';
import { stageLabel } from '../../lib/redesign/stages';
import { isDatedEarly } from '../../lib/jobBoard';
import { jobHref } from '../../lib/links';
import { fmtMoney } from '../../lib/format';
import { dayLabel } from '../../lib/later';

export function ago(value, today) {
  if (!value) return '';
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${String(value).slice(0, 10)}T00:00:00Z`)) / 86400000);
  if (days <= 0) return 'Today';
  return days < 60 ? `${days}d` : new Date(value).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export const rowLabel = row => (row.view === 'hold' ? 'On hold' : row.view === 'waiting' ? 'Estimate sent' : isDatedEarly(row.job) && row.view === 'approved' ? 'Scheduled' : stageLabel(row.stage));
const tone = row => (row.view === 'lost' ? 'red' : row.view === 'hold' ? 'amber' : ['approved', 'progress', 'completed'].includes(row.view) ? 'green' : '');
const happened = row => (row.view === 'lost' ? row.job.loss_reason || '' : !row.step?.needsYou && row.later?.length ? `Coming back ${dayLabel(row.later[0].until)}.` : row.step?.sentence || '');

export default function JobRows({ rows, builder, today }) {
  return (
    <div className="v2-table">
      <div className="v2-row v2-row-head" aria-hidden="true">
        <span>Client</span><span>Job type</span><span>Status</span><span className="v2-row-money">Value</span><span>What is happening</span><span>Next up</span><span>Updated</span>
      </div>
      {rows.map((row, i) => (
        <div key={row.id} className="v2-row v2-jobrow">
          <Link href={jobHref(row.id)} className="v2-row-who">
            <b>{row.job.customer_name || 'Unnamed customer'}</b>
            <small>{[row.job.project_number, row.job.project_address || row.job.property_name].filter(Boolean).join(' · ') || 'No address yet'}</small>
          </Link>
          <span className="v2-row-type">{row.job.job_type || ''}</span>
          <span className="v2-row-status"><span className={`v2-pill ${tone(row)}`}>{rowLabel(row)}</span></span>
          <span className="v2-row-money">{row.value ? fmtMoney(row.value) : ''}</span>
          <span className="v2-row-what">{happened(row)}</span>
          <span className="v2-row-next">{row.view !== 'lost' && <ActionLink job={row.job} step={row.step} builder={builder} primary={i === 0 && row.step?.needsYou} />}</span>
          <span className="v2-row-when">{ago(row.updated, today)}</span>
        </div>
      ))}
    </div>
  );
}
