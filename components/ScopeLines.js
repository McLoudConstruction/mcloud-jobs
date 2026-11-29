'use client';
import { useState } from 'react';
import PhotoTagger from './PhotoTagger';
import { useLineMedia, removeMedia, uploadSwatch } from '../lib/lineMedia';
import { newLineId } from '../lib/scopeItems';
import { CHANGE_TYPES, changeTypeLabel } from '../lib/changeTypes';

// The scope line editor, shared by the base scope, each Choice, each Option
// and the job type kits. Each line has a short title and optional details.
// Pass jobId (with sourceKind and sourceId) to allow photos and swatches.
export default function ScopeLines({ lines, onChange, disabled, jobId, sourceKind, sourceId, showPrivacyHint = true }) {
  if (jobId) {
    return <ScopeLinesWithMedia {...{ lines, onChange, disabled, jobId, sourceKind, sourceId, showPrivacyHint }} />;
  }
  return <LineList lines={lines} onChange={onChange} disabled={disabled} />;
}

function ScopeLinesWithMedia(props) {
  const { media } = useLineMedia(props.jobId);
  const [tagging, setTagging] = useState(null);
  const [error, setError] = useState('');
  const { jobId, sourceKind, sourceId } = props;

  async function attempt(fn) {
    setError('');
    try { await fn(); } catch (err) { setError(err.message); }
  }

  return (
    <>
      <LineList
        {...props}
        media={media}
        onPhotos={setTagging}
        onRemoveMedia={id => attempt(() => removeMedia(id))}
        onSwatch={(line, file) => attempt(() => uploadSwatch({ file, jobId, sourceKind, sourceId, lineId: line.id, caption: line.swatch_label }))}
      />
      {error && <div className="error-text">{error}</div>}
      <PhotoTagger open={!!tagging} onClose={() => setTagging(null)} jobId={jobId} sourceKind={sourceKind} sourceId={sourceId}
        line={props.lines.find(l => l.id === tagging) || null} media={media} />
    </>
  );
}

function LineList({ lines, onChange, disabled, media, onPhotos, onRemoveMedia, onSwatch }) {
  const [openIds, setOpenIds] = useState({});
  const set = (id, field, value) => onChange(lines.map(l => (l.id === id ? { ...l, [field]: value } : l)));
  const remove = id => onChange(lines.filter(l => l.id !== id));
  function move(index, dir) {
    const next = [...lines];
    const [row] = next.splice(index, 1);
    next.splice(index + dir, 0, row);
    onChange(next);
  }
  function add() {
    onChange([...lines, { id: newLineId(), text: '' }]);
  }

  return (
    <div>
      {lines.length === 0 && <div className="empty-state" style={{ padding: '8px 0' }}>No scope items yet.</div>}
      {lines.map((line, i) => {
        const open = !!openIds[line.id];
        const mine = media ? media.filter(m => m.line_id === line.id) : [];
        const extras = [line.detail && 'detail', line.note && 'note', line.amount != null && line.amount !== '' && 'amount', changeTypeLabel(line.change_type)].filter(Boolean);
        return (
          <div key={line.id} className="scope-line">
            <div className="list-row" style={{ marginBottom: 4 }}>
              <textarea value={line.text} onChange={e => set(line.id, 'text', e.target.value)} disabled={disabled} placeholder="What we will do" aria-label={`Scope line ${i + 1}`} />
              <button type="button" className="row-remove" onClick={() => remove(line.id)} disabled={disabled} aria-label="Remove line">×</button>
            </div>
            <div className="scope-line-tools">
              <button type="button" className="scope-line-link" aria-expanded={open} onClick={() => setOpenIds(o => ({ ...o, [line.id]: !open }))}>
                {open ? 'Hide details' : extras.length ? `Details: ${extras.join(', ')}` : 'Add details'}
              </button>
              {media && !disabled && (
                <button type="button" className="scope-line-link" onClick={() => onPhotos(line.id)}>
                  {mine.some(m => m.photo_id) ? `Photos (${mine.filter(m => m.photo_id).length})` : 'Tag photo'}
                </button>
              )}
              {!disabled && lines.length > 1 && (
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                  <button type="button" className="scope-line-link" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move line up">↑</button>
                  <button type="button" className="scope-line-link" onClick={() => move(i, 1)} disabled={i === lines.length - 1} aria-label="Move line down">↓</button>
                </span>
              )}
            </div>
            {mine.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {mine.map(m => (
                  <span key={m.id} style={{ position: 'relative', display: 'inline-block' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {m.url && <img src={m.url} alt={m.caption || (m.kind === 'swatch' ? 'Material swatch' : 'Before photo')} style={{ width: 54, height: 54, objectFit: 'cover', borderRadius: 4, border: m.kind === 'swatch' ? '2px solid #9b773d' : '1px solid var(--line)', display: 'block' }} />}
                    {!disabled && <button type="button" onClick={() => onRemoveMedia(m.id)} aria-label="Remove picture" style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: 0, background: '#1c1b19', color: '#fff', fontSize: 12, lineHeight: '20px', padding: 0, cursor: 'pointer' }}>×</button>}
                  </span>
                ))}
              </div>
            )}
            {open && (
              <div className="scope-line-details">
                <label>Detail the customer can expand</label>
                <textarea rows={2} value={line.detail || ''} onChange={e => set(line.id, 'detail', e.target.value)} disabled={disabled} />
                <label>Note (protection, assumption, selection)</label>
                <input value={line.note || ''} onChange={e => set(line.id, 'note', e.target.value)} disabled={disabled} />
                <div className="scope-line-grid">
                  <div>
                    <label>Line amount (optional)</label>
                    <input inputMode="decimal" value={line.amount ?? ''} onChange={e => set(line.id, 'amount', e.target.value)} disabled={disabled} placeholder="Leave blank to hide" />
                  </div>
                  <div>
                    <label>Type of change</label>
                    <select value={line.change_type || ''} onChange={e => set(line.id, 'change_type', e.target.value)} disabled={disabled}>
                      <option value="">None</option>
                      {CHANGE_TYPES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Compare group (match lines across Choices)</label>
                    <input value={line.compare_key || ''} onChange={e => set(line.id, 'compare_key', e.target.value)} disabled={disabled} placeholder="e.g. shower" />
                  </div>
                  <div>
                    <label>Material swatch name</label>
                    <input value={line.swatch_label || ''} onChange={e => set(line.id, 'swatch_label', e.target.value)} disabled={disabled} placeholder="e.g. Floor tile" />
                  </div>
                </div>
                {onSwatch && !disabled && (
                  <label className="btn btn-sm" style={{ display: 'inline-block', marginTop: 8 }}>
                    Add swatch picture
                    <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onSwatch(line, f); }} />
                  </label>
                )}
              </div>
            )}
          </div>
        );
      })}
      {!disabled && (
        <button type="button" className="btn btn-sm" onClick={add} style={{ marginTop: 4 }}>+ Add item</button>
      )}
    </div>
  );
}
