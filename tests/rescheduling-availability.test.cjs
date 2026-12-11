require('./ts-loader.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { eligibleSlots, remaining, operationalTime, scheduleDate } = require('../src/features/orders/rescheduling/availability.ts');

test('la presentación conserva el anticipo, zona horaria, cronología e identificadores del servidor', () => {
  const now = Date.parse('2026-12-11T15:00:00Z');
  const earliest = operationalTime('America/Guayaquil', 120, now);
  assert.equal(earliest, '2026-12-11 12:00');
  const slot = (id, startTime, extra = {}) => ({ id, date: '2026-12-11', startTime, endTime: '18:00', active: true, capacity: 2, reservedCount: 0, ...extra });
  const rows = [slot('late', '16:00'), slot('full', '14:00', { reservedCount: 2 }), slot('early', '11:00'), slot('inactive', '15:00', { active: false }), slot('first', '12:00')];
  assert.deepEqual(eligibleSlots(rows, earliest, '', 'INBOUND').map(s => s.id), ['first', 'full', 'late']);
  assert.deepEqual(eligibleSlots(rows, earliest, '2026-12-11 15:00', 'OUTBOUND').map(s => s.id), ['late']);
  assert.equal(remaining(rows[1]), 0);
  assert.match(scheduleDate('2026-12-11T00:00:00Z'), /11.*diciembre.*2026/);
  assert.deepEqual(rows.map(s => s.id), ['late', 'full', 'early', 'inactive', 'first']);
});
