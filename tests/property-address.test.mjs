import test from 'node:test';
import assert from 'node:assert/strict';
import { linkPropertyPatch } from '../lib/propertyAddress.js';
import { jobPayload, EMPTY_JOB } from '../lib/newJob.js';

const property = { id: 'p', property_name: 'Oak Flats', property_street: '1 Main St', property_city: 'Olathe', property_state: 'KS', property_zip: '66061' };

test('a job with no address takes the property address and keeps its unit', () => {
  const patch = linkPropertyPatch({ project_unit: '204' }, property);
  assert.deepEqual([patch.property_id, patch.project_street, patch.project_city, patch.project_unit], ['p', '1 Main St', 'Olathe', '204']);
});

test('a job that has an address keeps it', () => {
  assert.equal('project_street' in linkPropertyPatch({ project_address: '9 Elm' }, property), false);
});

test('a new commercial job keeps the property link and unit', () => {
  const row = jobPayload({ ...EMPTY_JOB, project_type: 'commercial', property_id: 'p', project_unit: '204', company: 'Co' }, { projectNumber: 'X' });
  assert.deepEqual([row.property_id, row.project_unit], ['p', '204']);
});
