'use client';
// Subs who list the chosen trade come first.
export default function SubSelect({ subs, trade, value, onChange }) {
  const matching = trade ? subs.filter(s => (s.services_offered || []).includes(trade)) : [];
  const others = subs.filter(s => !matching.includes(s));
  const option = s => <option key={s.id} value={s.id}>{s.company_name}</option>;
  return (
    <select value={value} onChange={e => onChange(e.target.value)}>
      <option value="">None</option>
      {matching.length > 0 && <optgroup label={trade}>{matching.map(option)}</optgroup>}
      {matching.length > 0 ? <optgroup label="Other subs">{others.map(option)}</optgroup> : others.map(option)}
    </select>
  );
}
