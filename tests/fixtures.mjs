// The four sample estimates, as rows.
let n = 0;
const line = (text, amount, extra = {}) => ({ id: `l${++n}`, text, amount, detail: `${text}: what is included, in a sentence or two so the table wraps the way a real one does.`, note: 'Selected from the standard line.', ...extra });
const base = extra => ({
  id: 'job', customer_name: 'Pat Example', customer_contact: 'Pat Example', project_address: '123 Example Street, Kansas City, MO 64106',
  billing_street: '123 Example Street', billing_city: 'Kansas City', billing_state: 'MO', billing_zip: '64106',
  project_type: 'residential', estimate_mode: 'single', scope_items: [], additional_terms: [], estimate_timeline: [{ label: 'Week 1', detail: 'Demolition', duration_days: 5 }],
  payment_terms: {}, projected_cost: 999, estimate_margin_percent: 35, proposal_sent_at: '2026-11-18T18:00:00Z', ...extra,
});
const settings = { company_phone: '(816) 434-0517', company_email: 'info@mcloudconstruction.com', company_website: 'mcloudconstruction.com', warranty_default_months: 12 };
const now = new Date('2026-11-29T18:00:00Z');

export function kitchen() {
  const items = ['Demolition and disposal', 'Cabinets and hardware', 'Countertops and sink', 'Tile backsplash', 'Flooring', 'Lighting and electrical', 'Plumbing fixtures', 'Paint and close-out'];
  const amounts = [1850, 8400, 4200, 1650, 2150, 1850, 780, 1120];
  return { now, settings, contractPrice: 22000, job: base({ project_number: 'MC-2026-0142', job_type: 'Kitchen Remodel', description: 'Remodel of the existing kitchen in a single-family home, approximately 150 square feet.', scope_items: items.map((t, i) => line(t, amounts[i])) }) };
}

export function bathChoices() {
  const make = (id, label, price, keys, recommended) => ({
    id, label, price, description: 'A complete scope.', sort_order: recommended ? 0 : price === 12750 ? 1 : 2, estimate_margin_percent: 40, projected_cost: 5,
    scope_items: keys.map(([k, t]) => line(t, Math.round(price / keys.length), { compare_key: k })),
  });
  return {
    now, settings, contractPrice: null,
    job: base({ project_number: 'MC-2026-0143', job_type: 'Primary Bathroom Remodel', description: 'Remodel of the primary bathroom to make it safer and easier to use.', estimate_mode: 'multi', recommended_scope_option_id: 'cA', recommendation_note: 'Pat, we recommend Choice A because it removes the step into the shower.' }),
    choices: [
      make('cA', 'Choice A: Full aging-in-place remodel', 18500, [['demo', 'Selective demolition and haul-off'], ['shower', 'Curbless walk-in shower'], ['toilet', 'Comfort-height toilet'], ['door', 'Widened doorway']], true),
      make('cB', 'Choice B: Low-threshold shower conversion', 12750, [['demo', 'Tub removal and conversion'], ['shower', 'Low-threshold shower'], ['toilet', 'Comfort-height toilet']]),
      make('cC', 'Choice C: Budget safety refresh', 7250, [['safety', 'Grab bars'], ['toilet', 'Comfort-height toilet']]),
    ],
  };
}

const gcRow = { id: 'gc', label: 'General conditions', price: 2750, is_general_conditions: true, sort_order: 0, description: 'Mobilization, site protection, dumpster, and supervision.', scope_items: [line('Mobilization', null), line('Dumpster', null)] };
const option = (id, label, price, sort) => ({ id, label, price, sort_order: sort, included: false, description: 'An independent option.', projected_cost: 7, scope_items: [line('Selective demolition', Math.round(price / 3)), line('Tiled shower', Math.round(price / 3)), line('Vanity, top, and faucet', price - 2 * Math.round(price / 3))] });

export function multiBath() {
  return { now, settings, contractPrice: 0, job: base({ project_number: 'MC-2026-0144', job_type: 'Multi-Bathroom Remodel', description: 'Remodel of three bathrooms.' }), groups: [gcRow, option('o1', 'Primary Bathroom', 19850, 1), option('o2', 'Hall Bathroom', 12450, 2), option('o3', 'Basement Half-Bath', 6950, 3)] };
}

export function commercial() {
  return {
    now, settings, contractPrice: 12400,
    job: base({ project_number: 'MC-2026-0145', project_type: 'commercial', job_type: 'Tenant Finish', property_name: 'Example Plaza', description: 'Suite refresh.', scope_items: [line('Demolition', 2400), line('Framing and drywall', 6000), line('Paint', 4000)] }),
    groups: [option('a1', 'Flooring upgrade', 4850, 1), option('a2', 'Ceiling and lighting', 3250, 2), option('a3', 'Door hardware', 1850, 3)],
  };
}

export function multiScope() {
  const row = (id, label, price, sort, scope, role, included = false) => ({
    id, label, price, sort_order: sort, scope_id: scope, role, included, description: `${label} in a sentence.`,
    scope_items: [line(`${label} demolition`, null), line(`${label} install`, null)],
  });
  return {
    now, settings, contractPrice: 0,
    job: base({ project_number: 'MC-2026-0145', job_type: 'Bath and Kitchen', description: 'Shower, hall floor and kitchen counters.', estimate_mode: 'scopes' }),
    scopes: [{ id: 's1', label: 'Shower', sort_order: 0 }, { id: 's2', label: 'Hall floor', sort_order: 1 }, { id: 's3', label: 'Kitchen counters', sort_order: 2 }],
    groups: [
      row('tile', 'Tile', 9000, 1, 's1', 'choice'), row('acrylic', 'Acrylic', 7000, 2, 's1', 'choice'), row('niche', 'Niche', 450, 3, 's1', 'addon'),
      row('floor', 'Hall floor', 3000, 4, 's2', 'choice'), row('counter', 'Kitchen counters', 5000, 5, 's3', 'choice'), row('paint', 'Paint', 800, 6, null, 'addon'),
      { id: 'gc', label: 'General Conditions', is_general_conditions: true, sort_order: 999, price: 0, gc_config: { percent: 5, minimum: 250, flat_price: 650 }, description: 'Dumpster and site protection.', scope_items: [line('Dumpster', null)] },
    ],
  };
}
