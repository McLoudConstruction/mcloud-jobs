import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutContract } from '../lib/pdf/contractPdf.js';
import { contractClauses } from '../lib/contractText.js';
import { NOTICE_TEXT } from '../lib/noticeToOwner.js';
import { companyProfile } from '../lib/companyProfile.js';

const company = companyProfile({});
const job = {
  project_number: '103', project_type: 'residential', customer_name: 'Pat Example', governing_state: 'Missouri',
  contract_price: 18500, scope_items: [{ text: 'Curbless shower' }], milestones: [{ desc: 'Deposit', amount: '$9,250' }],
};
const words = pages => pages.flat().filter(m => m && m.type === 'text').map(m => m.text).join(' ').replace(/\s+/g, ' ');
const squash = t => t.replace(/\s+/g, ' ');

test('every clause and the exact Notice to Owner are printed', async () => {
  for (const type of ['residential', 'commercial']) {
    const j = { ...job, project_type: type };
    const { pages } = await layoutContract({ job: j, company });
    // Page furniture can fall between lines when a paragraph runs over.
    const body = pages.map(p => p.filter(m => m.type === 'text' && m.y > 130 && m.y < 705));
    const text = words(body);
    for (const [title, clause] of contractClauses(j)) {
      assert.ok(text.includes(title), title);
      assert.ok(text.includes(squash(clause)), `${type}: ${title}`);
    }
    assert.ok(text.includes(NOTICE_TEXT));
    const line = pages.flat().find(m => m.type === 'text' && m.text.startsWith('FAILURE OF THIS CONTRACTOR'));
    assert.ok(line.size >= 10 && line.font === 'bodyBold');
    assert.ok(!text.includes('License'));
  }
});

test('a Kansas contract keeps its own lien wording and no Missouri notice', async () => {
  const { pages } = await layoutContract({ job: { ...job, governing_state: 'Kansas' }, company });
  const text = words(pages);
  assert.ok(text.includes('Under Kansas law'));
  assert.ok(!text.includes('FAILURE OF THIS CONTRACTOR'));
});

test('the signing screen leaves the signature area off the pages', async () => {
  const { pages } = await layoutContract({ job, company, withSignature: false });
  assert.ok(!words(pages).includes('FAILURE OF THIS CONTRACTOR'));
});

test('a signed contract prints the signature and signer', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const signed = { ...job, contract_finalized_at: '2026-12-02T18:00:00Z', contract_signatures: { owner: { name: 'Pat Example', date: '2026-12-02', signature: png, notice_version: 'mo-429.012-v1' } } };
  const { pages } = await layoutContract({ job: signed, company });
  assert.ok(pages.flat().some(m => m.type === 'image' && m.src === png));
  assert.ok(words(pages).includes('Homeowner: Pat Example'));
});

test('long scopes and terms fill each page instead of leaving it half empty', async () => {
  const long = 'Repair walls at the removed surround, widened doorway and fixture rough ins, then prime ready for paint.';
  for (let n = 1; n <= 40; n += 3) {
    for (const extra of [0, 3, 14]) {
      const j = { ...job, scope_items: Array.from({ length: n }, () => ({ text: long })), additional_terms: Array.from({ length: extra }, () => ({ text: long })) };
      const { pages } = await layoutContract({ job: j, company, withSignature: false });
      pages.slice(0, -1).forEach((page, i) => {
        const lowest = Math.max(...page.filter(m => m.type === 'text' && m.y < 705).map(m => m.y));
        // The most that can be left is the price block, kept with its payments.
        assert.ok(698 - lowest < 180, `scope ${n}, terms ${extra}, page ${i + 1}: ${Math.round(698 - lowest)}pt blank`);
      });
    }
  }
});
