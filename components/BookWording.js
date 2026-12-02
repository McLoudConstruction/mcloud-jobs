'use client';
// The words the client reads when a price book item is put on an estimate.
import { useState } from 'react';
import { CHANGE_TYPES } from '../lib/changeTypes';

const FIELDS = [
  ['scope_text', 'What the client reads'],
  ['scope_detail', 'More detail'],
  ['scope_note', 'Note'],
  ['swatch_label', 'Finish name'],
];

// Nothing to show until the wording columns exist (migration 207).
export const hasWording = item => !!item && 'scope_text' in item;

export default function BookWording({ item, onSave }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, item[k] || ''])));
  const [problem, setProblem] = useState('');
  const save = async patch => setProblem((await onSave(patch)) || '');
  return (
    <div className="pb-wording">
      {FIELDS.map(([key, label]) => (
        <label key={key}><span>{label}</span>
          <input value={draft[key]} onChange={e => setDraft(d => ({ ...d, [key]: e.target.value }))}
            onBlur={() => { const v = draft[key].trim() || null; if (v !== (item[key] || null)) save({ [key]: v }); }} />
        </label>
      ))}
      <label><span>Type of change</span>
        <select value={item.change_type || ''} onChange={e => save({ change_type: e.target.value || null })}>
          <option value="">None</option>
          {CHANGE_TYPES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
        </select>
      </label>
      {problem && <div role="alert" className="error-text">{problem}</div>}
    </div>
  );
}
