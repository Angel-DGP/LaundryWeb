require('./ts-loader.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requestProgress, groupActivity, serviceQuantity } = require('../src/features/orders/model/requestPresentation.ts');
const order = (status, extra = {}) => ({ status, timeline: [], itemCount: 3, pricing: { paymentStatus: 'PENDING' }, ...extra });

test('el progreso no inicia recogida por un pago pendiente ni vuelve a confirmación por un ajuste en planta', () => {
  assert.equal(requestProgress(order('PAYMENT_PENDING')).index, 0);
  assert.equal(requestProgress(order('CONFIRMED')).index, 1);
  assert.equal(requestProgress(order('PICKUP_ASSIGNED')).index, 1);
  assert.equal(requestProgress(order('IN_PROCESS')).index, 2);
  assert.equal(requestProgress(order('READY_FOR_PICKUP')).index, 3);
  assert.equal(requestProgress(order('DELIVERED')).closed, false);
  assert.equal(requestProgress(order('COMPLETED')).closed, true);
  assert.equal(requestProgress(order('CANCELLED')).index, null);
});

test('una incidencia utiliza la etapa previa registrada sin inventar etapas completadas', () => {
  assert.equal(requestProgress(order('INCIDENT', { previousStatus: 'IN_PROCESS' })).index, 2);
  assert.equal(requestProgress(order('INCIDENT', { timeline: [{ status: 'HEADING_TO_PICKUP' }] })).index, 1);
  assert.equal(requestProgress(order('INCIDENT')).index, null);
});

test('el historial agrupa eventos contiguos en la zona operativa y conserva retornos y registros repetidos', () => {
  const events = [
    { id: '1', status: 'CONFIRMED', createdAt: '2026-12-12T01:00:00Z' },
    { id: '2', status: 'PICKUP_ASSIGNED', createdAt: '2026-12-12T01:01:00Z' },
    { id: '3', status: 'CONFIRMED', createdAt: '2026-12-12T01:02:00Z' },
    { id: '4', status: 'CONFIRMED', createdAt: '2026-12-12T01:02:00Z' },
    { id: '5', status: 'COMPLETED', createdAt: '2026-12-12T06:00:00Z' },
  ];
  const groups = groupActivity(events, 'America/Guayaquil');
  assert.equal(groups[0].date, '2026-12-11');
  assert.equal(groups.at(-1).date, '2026-12-12');
  assert.deepEqual(groups.flatMap(g => g.events), events);
  assert.equal(groups.length, 4);
  assert.equal(groupActivity([{ id: 'old', status: 'CONFIRMED', timestamp: '11:00' }], 'UTC')[0].date, '');
});

test('el servicio por peso no se presenta como un número de prendas', () => {
  assert.equal(serviceQuantity(order('CONFIRMED')), '3 prendas');
  assert.equal(serviceQuantity(order('CONFIRMED', { pricing: { pricingModel: 'PER_WEIGHT' } })), 'Servicio por peso');
  assert.equal(serviceQuantity(order('CONFIRMED', { pricing: { pricingModel: 'PER_WEIGHT', measuredWeight: 12, weightUnit: 'LB' } })), '12 LB');
});
