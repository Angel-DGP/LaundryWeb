require('./ts-loader.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  chartSeries,
  onTimeRate,
  ordersCsv,
  periodRange,
  rangeError,
  todayIn,
} = require('../src/features/reports/reportModel.ts');

test('hoy se calcula en la zona horaria de la operación', () => {
  // 03:00 UTC del 2 de diciembre todavía es 1 de diciembre en Guayaquil.
  assert.equal(todayIn('America/Guayaquil', new Date('2026-12-02T03:00:00Z')), '2026-12-01');
});

test('los períodos predefinidos terminan hoy', () => {
  assert.deepEqual(periodRange('TODAY', '2026-12-02'), { from: '2026-12-02', to: '2026-12-02' });
  assert.deepEqual(periodRange('LAST_7', '2026-12-02'), { from: '2026-11-26', to: '2026-12-02' });
  assert.deepEqual(periodRange('LAST_30', '2026-12-02'), { from: '2026-11-03', to: '2026-12-02' });
  assert.deepEqual(periodRange('THIS_MONTH', '2026-12-02'), { from: '2026-12-01', to: '2026-12-02' });
  assert.deepEqual(periodRange('LAST_90', '2026-12-02'), { from: '2026-09-04', to: '2026-12-02' });
});

test('el rango personalizado se valida antes de pedirlo', () => {
  assert.equal(rangeError('2026-12-01', '2026-12-02'), null);
  assert.match(rangeError('2026-12-03', '2026-12-02'), /posterior/);
  assert.match(rangeError('2025-01-01', '2026-12-02'), /366/);
  assert.match(rangeError('', '2026-12-02'), /Elige/);
});

test('el gráfico agrupa por semana cuando el rango supera un mes', () => {
  const daily = (n) =>
    Array.from({ length: n }, (_, i) => ({
      date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
      created: 1,
      delivered: i % 2,
    }));
  assert.equal(chartSeries(daily(31)).length, 31);
  const weeks = chartSeries(daily(90));
  assert.equal(weeks.length, 13);
  assert.equal(weeks[0].created, 7);
  assert.equal(weeks.at(-1).created, 6);
  assert.equal(weeks.reduce((n, w) => n + w.created, 0), 90);
});

test('la puntualidad solo mide tramos con franja', () => {
  assert.equal(onTimeRate({ completed: 4, onTime: 3, late: 1, withoutSlot: 0 }), 75);
  assert.equal(onTimeRate({ completed: 2, onTime: 0, late: 0, withoutSlot: 2 }), null);
});

test('el CSV escapa comillas y comas, usa etiquetas en español y la hora local', () => {
  const csv = ordersCsv(
    [
      {
        number: 7,
        createdAt: '2026-11-20T15:30:00.000Z',
        customerName: 'Ana "Anita", Pérez',
        facilityName: 'Norte',
        mode: 'HOME_STORE',
        status: 'DELIVERED',
        pricingStatus: 'FINAL',
        paymentStatus: 'PAID',
        total: 12.5,
        deliveredAt: null,
      },
    ],
    'America/Guayaquil',
  );
  assert.ok(csv.startsWith('﻿"Solicitud"'));
  const row = csv.split('\r\n')[1];
  assert.ok(row.startsWith('"SOL-0007","20/11/2026'));
  assert.ok(row.includes('10:30'));
  assert.ok(row.includes('"Ana ""Anita"", Pérez"'));
  assert.ok(row.includes('"Retiro en sede","Entregada","Final","Pagado","12.50",""'));
});
