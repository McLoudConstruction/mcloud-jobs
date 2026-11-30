// Price book rules: reading pasted or imported rows and working out what they
// change. Pure functions.
import { priceLine, LINE_TYPES } from './redesign/pricing.js';

export const nameKey = name => String(name ?? '').trim().toLowerCase();
const itemKey = (type, name) => `${type}|${nameKey(name)}`;

// "$1,234.50" or "25%" to a number. Blank is null. Anything else is NaN.
export function parseAmount(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const cleaned = text.replace(/^\$\s*/, '').replace(/\s*%$/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  return /^\d+(\.\d+)?$|^\.\d+$/.test(cleaned) ? Number(cleaned) : NaN;
}

const TYPE_WORDS = {
  material: 'material', materials: 'material', mat: 'material',
  labor: 'labor', labour: 'labor',
  supervision: 'supervision', super: 'supervision',
  subcontractor: 'subcontractor', sub: 'subcontractor', subcontract: 'subcontractor',
};
export function parseType(value, fallback = 'material') {
  const text = String(value ?? '').trim().toLowerCase();
  return text ? TYPE_WORDS[text] || null : fallback;
}

const HEADINGS = {
  name: ['name', 'item', 'item name', 'description'],
  cost_type: ['type', 'cost type'],
  unit: ['unit', 'units', 'uom'],
  unit_cost: ['cost', 'unit cost', 'price', 'unit price', 'rate'],
  margin_percent: ['margin', 'margin %', 'margin percent'],
  trade: ['trade'],
};
const DEFAULT_ORDER = ['name', 'unit', 'unit_cost', 'cost_type', 'margin_percent', 'trade'];

// Comma separated text, with quoted cells.
function splitCsvLine(line) {
  const cells = [''];
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cells[cells.length - 1] += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cells[cells.length - 1] += c;
    } else if (c === '"' && cells[cells.length - 1] === '') quoted = true;
    else if (c === ',') cells.push('');
    else cells[cells.length - 1] += c;
  }
  return cells;
}

export function textToRows(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter(l => l.trim());
  const tabs = lines.some(l => l.includes('\t'));
  return lines.map(l => (tabs ? l.split('\t') : splitCsvLine(l)));
}

// rows: arrays of cells. A first row naming the columns is used when present,
// otherwise the order is Name, Unit, Cost, Type, Margin, Trade.
export function readRows(rows, defaultType = 'material') {
  if (!rows.length) return [];
  const first = rows[0].map(c => String(c ?? '').trim().toLowerCase());
  const found = first.map(h => Object.keys(HEADINGS).find(k => HEADINGS[k].includes(h)) || null);
  const hasHeader = found.includes('name') && found.includes('unit_cost');
  const columns = hasHeader ? found : DEFAULT_ORDER;
  return rows.slice(hasHeader ? 1 : 0)
    .map((cells, i) => {
      const raw = {};
      columns.forEach((key, n) => { if (key) raw[key] = String(cells[n] ?? '').trim(); });
      const line = i + (hasHeader ? 2 : 1);
      const type = parseType(raw.cost_type, defaultType);
      const cost = parseAmount(raw.unit_cost);
      const margin = parseAmount(raw.margin_percent);
      let error = '';
      if (!raw.name) error = 'No name';
      else if (!type) error = `Unknown type "${raw.cost_type}"`;
      else if (cost === null) error = 'No cost';
      else if (Number.isNaN(cost)) error = `Cost "${raw.unit_cost}" is not a number`;
      else if (margin !== null && !(margin >= 0 && margin < 100)) error = 'Margin must be 0 to under 100';
      return {
        line, error, name: raw.name || '', cost_type: type, unit_cost: cost,
        // Only columns that have a value are written, so a short paste never blanks anything.
        ...(raw.unit ? { unit: raw.unit } : {}),
        ...(margin !== null && !Number.isNaN(margin) ? { margin_percent: margin } : {}),
        ...(raw.trade ? { trade: raw.trade } : {}),
      };
    })
    .filter(r => r.name || r.unit_cost !== null);
}

// What an import would do. Later rows for the same item replace earlier ones.
export function planImport(rows, existing) {
  const errors = rows.filter(r => r.error);
  const wanted = new Map();
  for (const r of rows) if (!r.error) wanted.set(itemKey(r.cost_type, r.name), r);
  const have = new Map(existing.map(e => [itemKey(e.cost_type, e.name), e]));
  const add = [];
  const update = [];
  let same = 0;
  for (const [key, row] of wanted) {
    const { line, error, ...fields } = row;
    const old = have.get(key);
    if (!old) { add.push(fields); continue; }
    const patch = {};
    for (const f of ['unit_cost', 'margin_percent']) if (f in fields && (old[f] === null || old[f] === undefined || Number(old[f]) !== fields[f])) patch[f] = fields[f];
    for (const f of ['unit', 'trade']) if (f in fields && (old[f] || '') !== fields[f]) patch[f] = fields[f];
    if (old.active === false) patch.active = true;
    if (Object.keys(patch).length) update.push({ id: old.id, name: old.name, from: old, patch });
    else same += 1;
  }
  return { add, update, same, errors };
}

// What one unit of an item sells for, in cents, with its cost after tax.
export function itemPrice(item, defaults = {}) {
  if (!LINE_TYPES.includes(item.cost_type)) return null;
  const cents = Math.round(Number(item.unit_cost || 0) * 100);
  try {
    return priceLine({
      type: item.cost_type, quantity: 1, unitCostCents: cents, flatCents: cents,
      priceBookMarginPercent: item.margin_percent,
    }, { companyMarginPercent: defaults.marginPercent, companyTaxPercent: defaults.taxPercent });
  } catch {
    return null;
  }
}
