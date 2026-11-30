'use client';
import { useState } from 'react';
import { showerTile } from '../../lib/redesign/quantities';

const WALLS = [['back', 'Back wall'], ['left', 'Left wall'], ['right', 'Right wall'], ['front', 'Front wall']];

// One total in square feet from the shower's size. The total can be typed over.
export default function ShowerCalc({ initial, onUse, onClose }) {
  const [v, setV] = useState(() => initial || {
    lengthFt: '5', widthFt: '3', heightFt: '8', walls: ['back', 'left', 'right'], includeFloor: true, openings: [], wastePercent: '10', typedTotalSqFt: '',
  });
  const set = patch => setV(prev => ({ ...prev, ...patch }));
  let result = null;
  let problem = '';
  try { result = showerTile(v); } catch (err) { problem = err.message; }

  const num = (key, label) => (
    <label>{label}<input inputMode="decimal" value={v[key]} onChange={e => set({ [key]: e.target.value })} /></label>
  );
  const setOpening = (i, patch) => set({ openings: v.openings.map((o, n) => (n === i ? { ...o, ...patch } : o)) });

  return (
    <div className="eb-calc">
      <div className="eb-grid3">{num('lengthFt', 'Length (ft)')}{num('widthFt', 'Width (ft)')}{num('heightFt', 'Tile height (ft)')}</div>
      <div className="eb-checks">
        <label><input type="checkbox" checked={v.includeFloor} onChange={e => set({ includeFloor: e.target.checked })} /> Floor</label>
        {WALLS.map(([key, label]) => (
          <label key={key}>
            <input type="checkbox" checked={v.walls.includes(key)} onChange={e => set({ walls: e.target.checked ? [...v.walls, key] : v.walls.filter(w => w !== key) })} /> {label}
          </label>
        ))}
      </div>
      {v.openings.map((o, i) => (
        <div className="eb-grid3" key={i}>
          <label>Opening width (ft)<input inputMode="decimal" value={o.widthFt} onChange={e => setOpening(i, { widthFt: e.target.value })} /></label>
          <label>Opening height (ft)<input inputMode="decimal" value={o.heightFt} onChange={e => setOpening(i, { heightFt: e.target.value })} /></label>
          <button type="button" className="btn btn-sm" onClick={() => set({ openings: v.openings.filter((_, n) => n !== i) })}>Remove opening</button>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => set({ openings: [...v.openings, { widthFt: '', heightFt: '' }] })}>Subtract an opening</button>
      <div className="eb-grid3">{num('wastePercent', 'Waste %')}{num('typedTotalSqFt', 'Or type the total')}</div>
      {problem && <div className="error-text">{problem}</div>}
      {result && (
        <div className="eb-calc-result">
          Floor {result.floorSqFt} sq ft, walls {result.wallSqFt} sq ft. <b>{result.totalSqFt} sq ft</b>{result.typed ? ' (typed)' : ''}
        </div>
      )}
      <div className="section-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!result || !(result.totalSqFt > 0)} onClick={() => onUse(result.totalSqFt, v)}>Use this quantity</button>
        <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
