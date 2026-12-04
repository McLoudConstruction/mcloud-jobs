import { SERVICES_OFFERED } from '../../../../lib/constants';
import { extractJson } from '../../../../lib/extractJson';
import { guardAI, logAI, callClaude, untrusted, UNTRUSTED_RULE, failure } from '../../../../lib/aiClient';
import { cleanDraft } from '../../../../lib/aiScope';

// "Write with AI" on the one screen estimate. A short sentence becomes one
// scope; a blurb about several areas becomes one scope each. Also suggests
// General Conditions items. Nothing is saved here and nothing is priced.
export const maxDuration = 120;

const system = items => `You write estimate scopes for McLoud Construction from a contractor's short note.

Scopes:
- Make one scope for each distinct area or piece of work a client could buy on its own (for example a shower, a bathroom floor and a kitchen are three). A note about one thing makes one scope.
- Give each a short title.
- Each scope has client facing lines: "text" is a short phase of work, "detail" is one plain sentence about it. Usually 5 to 10 lines, combining small steps. Use only what the note states or clearly requires. Never invent brands, sizes, counts or finishes.
- Do not write General Conditions work (mobilization, supervision, protection, dumpster, permits, cleanup) as scope lines.
- Each scope also has "trade_actions" for internal use: each task with description, trade (one of ${JSON.stringify(SERVICES_OFFERED)} or "Other"), unit_label and quantity. If a count is unknown use 1 and say "confirm on site" in the description.

General Conditions: for the whole job, list the items this work actually needs. Prefer these, by key: ${items.map(i => `${i.key} (${i.label})`).join(', ') || 'none'}. Add an item with only a "label" in contractor language when something needed is missing from that list. Give a short "why". Never give prices.

Never use em dashes or en dashes.
${UNTRUSTED_RULE}
Reply with ONLY a JSON object: {"scopes":[{"title":"","lines":[{"text":"","detail":""}],"trade_actions":[{"description":"","trade":"","unit_label":"","quantity":1}]}],"general_conditions":[{"key":"","label":"","why":""}]}`;

export async function POST(request) {
  const gate = await guardAI(request, 'estimate_scope', { hourlyLimit: 80 });
  if (gate.error) return Response.json({ error: gate.error }, { status: gate.status });
  let jobId = null;
  try {
    const body = await request.json();
    jobId = body.jobId || null;
    const note = String(body.note || '').trim().slice(0, 6000);
    if (!note) return Response.json({ error: 'Describe the work first.' }, { status: 400 });
    const { data: rows } = await gate.admin.from('gc_items').select('key, label').order('sort_order');
    const items = rows || [];
    const projectType = body.projectType === 'commercial' ? 'commercial' : 'residential';
    const existing = (Array.isArray(body.existing) ? body.existing : []).slice(0, 60).map(String);
    const content = `Project type: ${projectType}\n${existing.length ? `Already on this estimate, do not repeat:\n${untrusted('existing_scope', existing.join('\n'))}\n` : ''}\nContractor's note:\n${untrusted('note', note)}`;
    const result = await callClaude({ system: system(items), content, maxTokens: 12000, config: gate.config, noThinking: true });
    const draft = cleanDraft(extractJson(result.text), { trades: SERVICES_OFFERED, itemKeys: items.map(i => i.key) });
    await logAI(gate, { jobId, usage: result.usage });
    if (!draft.scopes.length) return Response.json({ error: 'Nothing usable came back. Add a little more detail and try again.' }, { status: 422 });
    return Response.json(draft);
  } catch (err) {
    await logAI(gate, { jobId, ok: false });
    return failure(err, 'Could not write the scope.');
  }
}
