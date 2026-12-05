import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_SECTIONS, OLD_SETTINGS_TABS, settingsSection } from '../lib/settingsSections.js';
import { settingsHref } from '../lib/links.js';
import { canAccessPath, ROLES } from '../lib/permissions.js';
import { locate } from '../lib/layoutNav.js';

test('nine sections, each with its own address', () => {
  assert.equal(SETTINGS_SECTIONS.length, 9);
  assert.equal(settingsHref('company'), '/settings/company');
  assert.equal(settingsHref(), '/settings');
  assert.equal(settingsHref('connections', { connected: 'google' }), '/settings/connections?connected=google');
});

test('every old tab leads somewhere that exists', () => {
  const old = ['Cosmetic', 'Client Documents', 'Dashboard', 'Automation', 'Integrations', 'Consultations', 'Email Templates', 'Communications Log', 'Users', 'Bots', 'Account'];
  assert.deepEqual(Object.keys(OLD_SETTINGS_TABS), old);
  for (const to of Object.values(OLD_SETTINGS_TABS)) {
    if (to.startsWith('/settings/')) assert.ok(settingsSection(to.split('/')[2]), to);
    else assert.ok(locate(to), to);
  }
});

test('only My account and the owner are open to everyone and everything', () => {
  const moved = ['/jobs/calendar/consultations', '/messages/website-chats', '/messages/sent', '/customers/portal-invites'];
  const closed = [...SETTINGS_SECTIONS.filter(s => s.key !== 'account').map(s => settingsHref(s.key)), '/settings', ...moved];
  for (const path of [...closed, '/settings/account']) assert.ok(canAccessPath('owner', path), path);
  for (const role of ROLES.filter(r => r !== 'owner')) {
    assert.ok(canAccessPath(role, '/settings/account'), role);
    for (const path of closed) assert.ok(!canAccessPath(role, path), `${role} ${path}`);
  }
  // The pages around the moved lists keep their old access.
  assert.ok(canAccessPath('estimator', '/messages'));
  assert.ok(canAccessPath('project_manager', '/customers'));
  assert.ok(canAccessPath('project_manager', '/jobs/calendar'));
});
