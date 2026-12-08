require('./ts-loader.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const values = new Map();
global.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
};
const {
  availability,
  availableSeats,
  occupancy,
  summarizeSlots,
  startOfWeek,
  weekDates,
  timeRanges,
} = require('../src/features/settings/schedule/scheduleModel.ts');

const base = {
  id: 'slot',
  facilityId: 'facility',
  context: 'DRIVER_PICKUP',
  date: '2026-12-09',
  startTime: '08:00',
  endTime: '10:00',
  capacity: 2,
  reservedCount: 0,
  available: 2,
  active: true,
};

test('la inactividad tiene prioridad, sin esconder las reservas', () => {
  assert.equal(availability(base), 'available');
  assert.equal(availability({ ...base, reservedCount: 1 }), 'partial');
  assert.equal(availability({ ...base, reservedCount: 2 }), 'full');
  const inactive = { ...base, reservedCount: 2, active: false };
  assert.equal(availability(inactive), 'inactive');
  assert.equal(availableSeats(inactive), 0);
  assert.equal(occupancy(inactive), 100);
});

test('el resumen conserva la semántica original de cupos y reservas activas', () => {
  const rows = [
    base,
    { ...base, reservedCount: 1 },
    { ...base, capacity: 12, reservedCount: 7, active: false },
  ];
  assert.deepEqual(summarizeSlots(rows), {
    count: 3,
    capacity: 4,
    reserved: 1,
    available: 3,
  });
  assert.deepEqual(summarizeSlots([]), {
    count: 0,
    capacity: 0,
    reserved: 0,
    available: 0,
  });
});

test('las semanas empiezan el lunes y cruzan meses y años sin usar la zona del navegador', () => {
  assert.equal(startOfWeek('2027-01-03'), '2026-12-28');
  assert.equal(startOfWeek('2027-01-04'), '2027-01-04');
  assert.deepEqual(weekDates('2027-01-01'), [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]);
});

test('los horarios con duraciones distintas permanecen separados y ordenados', () => {
  const rows = [
    base,
    { ...base, startTime: '09:00', endTime: '11:30' },
    { ...base, endTime: '09:00' },
    { ...base },
  ];
  assert.deepEqual(
    timeRanges(rows).map((r) => `${r.startTime}-${r.endTime}`),
    ['08:00-09:00', '08:00-10:00', '09:00-11:30'],
  );
  assert.equal(rows.length, 4);
});
