// Estimate pricing rules (redesign decisions 5, 9, 23 to 25, 27). Pure functions.
// All money is integer cents. Percentages are plain numbers: 25 means 25%.

export const COMPANY_MARGIN_PERCENT = 25;
export const LINE_TYPES = ['material', 'labor', 'supervision', 'subcontractor'];

const isBlank = (v) => v === null || v === undefined || v === '';

function percent(value, name, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= max) {
    throw new RangeError(`${name} must be at least 0 and under ${max}, got ${value}`);
  }
  return n;
}

function amount(value, name) {
  if (isBlank(value)) return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${name} must be 0 or more, got ${value}`);
  return n;
}

const round = (n) => Math.round(n + 1e-7);

// Hand set line, then estimate, then price book item, then company default. 0 counts as set.
export function resolveMargin({ line, estimate, priceBook, company } = {}) {
  const found = [line, estimate, priceBook, company].find((v) => !isBlank(v));
  return percent(found ?? COMPANY_MARGIN_PERCENT, 'margin', 100);
}

export function resolveTaxRate({ line, job, company } = {}) {
  const found = [line, job, company].find((v) => !isBlank(v));
  return percent(found ?? 0, 'tax rate', 100);
}

// sell = cost / (1 - margin)
export function sellFromCost(costCents, marginPercent) {
  return round(amount(costCents, 'cost') / (1 - percent(marginPercent, 'margin', 100) / 100));
}

// Material, labor and supervision: quantity x unit cost (for labor, hours x rate).
// Subcontractor: one flat amount. Sales tax applies to material only, before margin.
export function priceLine(line, defaults = {}) {
  if (!LINE_TYPES.includes(line.type)) throw new RangeError(`unknown line type ${line.type}`);
  const base = line.type === 'subcontractor'
    ? round(amount(line.flatCents, 'flat amount'))
    : round(amount(line.quantity, 'quantity') * amount(line.unitCostCents, 'unit cost'));
  const taxRate = line.type === 'material'
    ? resolveTaxRate({ line: line.taxPercent, job: defaults.jobTaxPercent, company: defaults.companyTaxPercent })
    : 0;
  const taxCents = round(base * taxRate / 100);
  const costCents = base + taxCents;
  const marginPercent = resolveMargin({
    line: line.marginPercent,
    estimate: defaults.estimateMarginPercent,
    priceBook: line.priceBookMarginPercent,
    company: defaults.companyMarginPercent,
  });
  return { baseCents: base, taxCents, costCents, marginPercent, sellCents: sellFromCost(costCents, marginPercent) };
}

export function sumLines(lines = [], defaults = {}) {
  return lines.reduce((t, line) => {
    const p = priceLine(line, defaults);
    return { costCents: t.costCents + p.costCents, sellCents: t.sellCents + p.sellCents };
  }, { costCents: 0, sellCents: 0 });
}

export function marginPercentOf({ costCents, sellCents }) {
  return sellCents > 0 ? (sellCents - costCents) / sellCents * 100 : null;
}

// green: at or above target. amber: within 3 points under. red: further under.
export function marginStatus(actual, target = COMPANY_MARGIN_PERCENT) {
  if (actual === null) return { level: 'none', label: 'No price yet' };
  if (actual >= target - 0.05) return { level: 'green', label: 'On target' };
  if (actual >= target - 3) return { level: 'amber', label: 'Close to target' };
  return { level: 'red', label: 'Below target' };
}

// Options start selected when marked recommended; the client's picks replace that.
export function defaultOptionIds(options = []) {
  return options.filter((o) => o.recommended).map((o) => o.id);
}

// shared lines + one Choice + selected Options + General Conditions once.
export function estimateTotals(estimate, { choiceId, optionIds, defaults = {} } = {}) {
  const { shared = [], choices = [], options = [], generalConditions = [] } = estimate;
  let choice = null;
  if (choices.length) {
    const wanted = choiceId ?? choices.find((c) => c.recommended)?.id;
    choice = choices.find((c) => c.id === wanted) ?? null;
    if (wanted !== undefined && !choice) throw new RangeError(`unknown Choice ${wanted}`);
  }
  const picked = new Set(optionIds ?? defaultOptionIds(options));
  for (const id of picked) {
    if (!options.some((o) => o.id === id)) throw new RangeError(`unknown Option ${id}`);
  }
  const needsChoice = choices.length > 0 && !choice;
  const lines = [
    ...shared,
    ...(choice?.lines ?? []),
    ...options.filter((o) => picked.has(o.id)).flatMap((o) => o.lines ?? []),
  ];
  const generalApplied = lines.length > 0 && generalConditions.length > 0;
  const totals = sumLines(generalApplied ? [...lines, ...generalConditions] : lines, defaults);
  return {
    ...totals,
    profitCents: totals.sellCents - totals.costCents,
    marginPercent: marginPercentOf(totals),
    choiceId: choice?.id ?? null,
    optionIds: [...picked],
    generalApplied,
    needsChoice,
  };
}

export function depositCents(totalCents, terms = {}) {
  if (!isBlank(terms.depositAmountCents)) {
    return Math.min(round(amount(terms.depositAmountCents, 'deposit')), totalCents);
  }
  if (!isBlank(terms.depositPercent)) {
    return round(totalCents * percent(terms.depositPercent, 'deposit percent', 100.000001) / 100);
  }
  return 0;
}
