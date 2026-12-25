import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStallQr } from '../src/utils/checkin.ts';
import {
  parseRoad,
  formatMeters,
  separation,
} from '../src/utils/directions.ts';

test('scanner accepts only the selected stall and a usable code', () => {
  const raw = JSON.stringify({
    platform: 'Snackit',
    vendorId: 'stall-a',
    token: 'test-code',
  });
  assert.equal(readStallQr(raw, 'stall-a'), 'test-code');
  assert.equal(readStallQr(raw, 'stall-b'), null);
  for (const input of [
    'null',
    'wrong',
    JSON.stringify({ vendorId: 'stall-a', token: ' ' }),
    JSON.stringify({ vendorId: 'stall-a', token: 'a'.repeat(257) }),
    JSON.stringify({
      platform: 'Other',
      vendorId: 'stall-a',
      token: 'test-code',
    }),
  ]) {
    assert.equal(readStallQr(input, 'stall-a'), null);
  }
});
const data = {
  geometry: {
    coordinates: [
      [72.8746, 19.2063],
      [72.8765, 19.2085],
    ],
  },
  distance: 365,
  duration: 68,
  legs: [
    {
      steps: [
        {
          name: 'Thakur Village Road',
          distance: 173,
          maneuver: { type: 'depart', bearing_after: 92 },
        },
        {
          name: '',
          distance: 192,
          maneuver: { type: 'turn', modifier: 'left' },
        },
        { distance: 0, maneuver: { type: 'arrive' } },
      ],
    },
  ],
};
test('walking and driving follow road geometry, not straight-line distance', () => {
  const walk = parseRoad({ routes: [data] }, 'foot');
  assert.deepEqual(walk.line[0], { lat: 19.2063, lng: 72.8746 });
  assert.ok(separation(walk.line[0], walk.line[1]) < walk.meters);
  assert.equal(walk.minutes, 5);
  assert.equal(parseRoad({ routes: [data] }, 'car').minutes, 1);
  assert.deepEqual(
    walk.steps.map((s) => s.text),
    ['Head east on Thakur Village Road', 'Turn left', 'Arrive at the stall']
  );
  assert.equal(formatMeters(1520), '1.5 km');
});
test('missing or corrupt street routes cannot appear as valid routes', () => {
  assert.throws(() => parseRoad({ routes: [] }, 'foot'));
  assert.throws(() =>
    parseRoad(
      {
        routes: [
          {
            ...data,
            geometry: {
              coordinates: [
                [72, 95],
                [72, 18],
              ],
            },
          },
        ],
      },
      'car'
    )
  );
  assert.throws(() =>
    parseRoad({ routes: [{ ...data, duration: -1 }] }, 'car')
  );
});
