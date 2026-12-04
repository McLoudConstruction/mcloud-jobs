'use client';
// The parts of an estimate with several scopes: each scope with its ways of
// doing it and its add-ons, then what applies to the whole project.
export default function ScopeParts({ layout, targets, chip, locked, busy, general, onRename, onAddScope, onDeleteScope, onAddWay, onAddAddon, onAddGeneral }) {
  const chipFor = (row, label) => {
    const t = targets.find(x => x.id === row.id);
    return t ? chip(t, label) : null;
  };
  return (
    <div className="card">
      {layout.list.map((entry, i) => (
        <div key={entry.scope.id} className="eb-scope">
          <div className="eb-title">
            <input className="eb-name" aria-label={`Scope ${i + 1} name`} value={entry.scope.label} disabled={locked}
              onChange={e => onRename(entry, e.target.value)} />
            {!locked && layout.list.length > 1 && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => onDeleteScope(entry)}>Delete scope</button>}
          </div>
          <div className="eb-chips" role="tablist" aria-label={`Parts of ${entry.scope.label}`}>
            {entry.choices.map(row => chipFor(row, entry.choices.length > 1 ? row.label : 'Scope and costs'))}
            {!locked && <button type="button" className="eb-chip eb-chip-add" disabled={busy} onClick={() => onAddWay(entry)}>+ Choice</button>}
            {entry.addons.map(row => chipFor(row, `Add-on: ${row.label}`))}
            {!locked && <button type="button" className="eb-chip eb-chip-add" disabled={busy} onClick={() => onAddAddon(entry)}>+ Add-on</button>}
          </div>
        </div>
      ))}
      {!locked && <div className="eb-actions"><button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={onAddScope}>+ Scope</button></div>}
      <div className="eb-group">Whole project</div>
      <div className="eb-chips" role="tablist" aria-label="Whole project">
        {layout.project.map(row => chipFor(row, `Add-on: ${row.label}`))}
        {!locked && <button type="button" className="eb-chip eb-chip-add" disabled={busy} onClick={() => onAddAddon(null)}>+ Add-on</button>}
        {general ? chip(general) : !locked && <button type="button" className="eb-chip eb-chip-add" disabled={busy} onClick={onAddGeneral}>+ General Conditions</button>}
      </div>
    </div>
  );
}
