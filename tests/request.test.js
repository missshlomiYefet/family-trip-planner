import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readRequest } from '../js/request.js';

const today = '2027-01-01';
const filled = {
  from: ' מודיעין ', destination: 'גליל', startDate: '2027-04-13', days: '2', budget: '3000',
  birthYears: '1981, 1983 2016', sleeping: ['צימר'], activities: ['מסלולי הליכה'],
  food: { breakfast: 'מכינים מראש', lunch: 'מבשלים בטיול', dinner: 'אוכלים בחוץ' }, wishes: '',
};
const errorsFor = (change) => readRequest({ ...filled, ...change }, today).errors;

test('a filled form becomes a request', () => {
  const { errors, request } = readRequest(filled, today);
  assert.deepEqual(errors, []);
  assert.equal(request.from, 'מודיעין');
  assert.equal(request.days, 2);
  assert.equal(request.budgetNis, 3000);
  assert.deepEqual(request.birthYears, [1981, 1983, 2016]);
});

test('an empty form names every missing field in Hebrew', () => {
  const { errors, request } = readRequest({}, today);
  assert.equal(request, null);
  assert.equal(errors.length, 8);
  for (const message of errors) assert.match(message, /[א-ת]/);
});

test('each bad value is refused', () => {
  const bad = [
    { destination: 'שומרון' }, { startDate: '2026-12-31' }, { days: '6' }, { days: '1.5' }, { budget: '0' },
    { birthYears: '16' }, { birthYears: '2028' }, { birthYears: Array(16).fill('2000').join(',') },
    { sleeping: [] }, { activities: [] }, { food: { breakfast: 'מכינים מראש' } },
  ];
  for (const change of bad) assert.equal(errorsFor(change).length, 1, JSON.stringify(change));
});

test('a one day trip needs no place to sleep', () => {
  const { errors, request } = readRequest({ ...filled, days: '1', sleeping: [] }, today);
  assert.deepEqual(errors, []);
  assert.deepEqual(request.sleeping, []);
});
