'use client';
// Writes itself from the Choices' scope lines.
import { money } from './CostLines';

export default function CompareCard({ compare }) {
  if (!compare) return null;
  const { base, shared, others } = compare;
  return (
    <div className="card eb-compare">
      <h3>Compare</h3>
      <details>
        <summary>In every Choice: {shared.length} line{shared.length === 1 ? '' : 's'}</summary>
        {shared.length ? <ul className="eb-list">{shared.map(t => <li key={t}>{t}</li>)}</ul> : <div className="eb-sub">No line is worded the same in every Choice.</div>}
      </details>
      {others.map(c => (
        <div key={c.id} className="eb-compare-choice">
          <b>{c.label} against {base.label}</b>
          {c.difference !== null && <span className="eb-sub"> {c.difference === 0 ? 'same price' : `${money(Math.abs(c.difference))} ${c.difference > 0 ? 'more' : 'less'}`}</span>}
          {c.empty ? <div className="eb-sub">No scope lines yet.</div> : c.changes === 0 ? <div className="eb-sub">The scope lines are the same.</div> : (
            <ul className="eb-list">
              {c.added.map(t => <li key={`a${t}`}><span className="eb-tag add">Adds</span> {t}</li>)}
              {c.removed.map(t => <li key={`r${t}`}><span className="eb-tag remove">Leaves out</span> {t}</li>)}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
