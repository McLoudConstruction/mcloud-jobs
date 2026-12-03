import test from 'node:test';
import assert from 'node:assert/strict';
import { eventDetails } from '../lib/eventDetails.js';

const job = { customer_name: 'John Doe', project_street: '123 Example Ave', project_city: 'City', project_state: 'MO', project_address: '123 Example Ave, City, MO 64000' };

test('a walkthrough names the customer and address', () => {
  assert.deepEqual(eventDetails({ event_type: 'bid_walk', description: 'Walkthrough' }, job),
    { heading: 'Walkthrough - John Doe', address: '123 Example Ave, City, MO', note: '' });
});

test('a typed description is kept as a note', () => {
  assert.equal(eventDetails({ event_type: 'meeting', description: 'Pick tile' }, job).note, 'Pick tile');
});

test('a lead supplies the name and address', () => {
  const found = eventDetails({ event_type: 'bid_walk' }, undefined, { contact_name: 'Jane Roe', address: '9 Oak St' });
  assert.deepEqual([found.heading, found.address], ['Walkthrough - Jane Roe', '9 Oak St']);
});

test('an unlinked event keeps its description', () => {
  assert.equal(eventDetails({ event_type: 'internal', description: 'Shop day' }).heading, 'Shop day');
});
