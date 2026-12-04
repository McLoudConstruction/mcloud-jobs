'use client';
// The first question on an estimate: what the client gets to decide.
export const ESTIMATE_TYPES = [
  { key: 'single', label: 'Single scope', hint: 'One scope, one price.' },
  { key: 'choices', label: 'Choices', hint: 'Different ways to do the job. The client picks one.' },
  { key: 'scopes', label: 'Multiple scopes', hint: 'Separate scopes. The client picks any or all.' },
];

export default function EstimateType({ type, fixed, busy, onPick }) {
  return (
    <div className="card">
      <h3>What kind of estimate is this?</h3>
      <div className="eb-types" role="radiogroup" aria-label="Kind of estimate">
        {ESTIMATE_TYPES.map(t => (
          <button key={t.key} type="button" role="radio" aria-checked={type === t.key} className={`eb-type ${type === t.key ? 'active' : ''}`}
            disabled={busy || (!!fixed && type !== t.key)} onClick={() => onPick(t.key)}>
            <b>{t.label}</b><small>{t.hint}</small>
          </button>
        ))}
      </div>
      {fixed && <div className="eb-sub">{fixed}</div>}
    </div>
  );
}
