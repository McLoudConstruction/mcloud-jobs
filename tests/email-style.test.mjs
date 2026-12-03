import test from 'node:test';
import assert from 'node:assert/strict';
import * as templates from '../lib/emailTemplates.js';

// Every outbound template uses the letter layout with the wordmark footer.
const sample = {
  customerName: 'Pat', companyName: 'Acme, LLC', contactName: 'Pat', fullName: 'Pat', recipientName: 'Pat', senderName: 'Pat',
  docType: 'invoice', url: 'https://x.test/a', applyUrl: 'https://x.test/a', actionLink: 'https://x.test/a', portalUrl: 'https://x.test/a',
  ctaUrl: 'https://x.test/a', ctaLabel: 'Open', headline: 'Notice', message: 'Something <b>happened</b>', roleLabel: 'Admin',
  title: 'Roof', rfpTitle: 'Roof', senderLabel: 'McLoud Construction', portalLabel: 'project portal', description: 'Work <script>',
  notes: 'one\ntwo', reason: 'r', jobNumber: '1', projectNumber: '1', reviewUrl: 'https://x.test/a', estimateUrl: 'https://x.test/a',
  scheduledStartDate: '2026-12-10', daysOut: 1, followupNumber: 1, whenLabel: 'Monday', daysLeft: 2,
};

test('every email template uses the current layout', () => {
  const builders = Object.entries(templates).filter(([name]) => /^build.*Email$/.test(name));
  assert.ok(builders.length > 20);
  for (const [name, build] of builders) {
    for (const input of [sample, { ...sample, portalLabel: 'subcontractor portal', ctaUrl: 'https://x.test/sub-portal' }]) {
      const { subject, html, text } = build(input);
      assert.ok(subject && text, name);
      assert.ok(html.includes('{{COMPANY_CONTACT}}') && html.includes('mcloud-wordmark.png'), name);
      assert.ok(!html.includes('{{BRAND_COLOR}}') && !html.includes('<script>') && !html.includes('<b>happened'), name);
    }
  }
});
