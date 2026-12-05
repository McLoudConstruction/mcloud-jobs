import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forecastDate, forecastWeekday, localDate, fromToday } from '../lib/forecastDays.js';

const day = d => ({ at: Date.parse(`${d}T00:00:00Z`) });
process.env.TZ = 'America/Chicago';

test('a forecast day is named for its own date, not the evening before', () => {
  assert.equal(forecastWeekday(day('2026-12-05').at), 'Sat');
  assert.equal(forecastWeekday(day('2026-12-06').at, 'long'), 'Sunday');
  assert.equal(forecastDate(day('2026-12-05').at), '2026-12-05');
});

test('today is the Missouri date, so Saturday evening still starts on Saturday', () => {
  const evening = new Date('2026-12-06T02:00:00Z'); // 8 PM Saturday in Kansas City
  assert.equal(localDate(evening), '2026-12-05');
  const kept = fromToday([day('2026-12-04'), day('2026-12-05'), day('2026-12-06')], evening);
  assert.deepEqual(kept.map(d => forecastDate(d.at)), ['2026-12-05', '2026-12-06']);
});

test('screens and the forecast fetch use the shared date reading', () => {
  const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.match(read('app/today/page.js'), /forecastWeekday/);
  assert.match(read('components/dashboard/WeatherWidgets.js'), /forecastDate/);
  assert.match(read('lib/integrations/weatherClient.js'), /fromToday/);
});
