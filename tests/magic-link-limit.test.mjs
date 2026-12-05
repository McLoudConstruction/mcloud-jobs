import test from 'node:test';
import assert from 'node:assert/strict';
import { tooManyLinks, LINKS_PER_HOUR } from '../lib/magicLinkLimit.js';

const client = result => {
  const seen = {};
  const q = { from: () => q, select: () => q, eq: () => q, ilike: (_, v) => { seen.pattern = v; return q; }, gte: async (_, v) => { seen.since = v; return result; } };
  return { q, seen };
};

test('sign in links stop at the hourly limit', async () => {
  assert.equal(await tooManyLinks(client({ count: LINKS_PER_HOUR - 1 }).q, 'a@x.com'), false);
  assert.equal(await tooManyLinks(client({ count: LINKS_PER_HOUR }).q, 'a@x.com'), true);
});

test('wildcards in an address are matched literally, and a log error never blocks', async () => {
  const c = client({ count: 99, error: { message: 'down' } });
  assert.equal(await tooManyLinks(c.q, ' a_b%@x.com ', { now: Date.parse('2026-12-03T12:00:00Z') }), false);
  assert.equal(c.seen.pattern, 'a\\_b\\%@x.com');
  assert.equal(c.seen.since, '2026-12-03T11:00:00.000Z');
});
