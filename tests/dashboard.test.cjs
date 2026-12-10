require('./ts-loader.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  activitySeries,
  attentionItems,
  attentionTotal,
  actorLabel,
  capacityRows,
  eventTime,
  fleetModel,
  flowModel,
  requestsToday,
  slaCompliance,
  toneFor,
} = require('../src/features/dashboard/dashboardModel.ts');

const punctuality = (pickup, delivery) => ({
  pickup: { completed: 0, withoutSlot: 0, onTime: 0, late: 0, ...pickup },
  delivery: { completed: 0, withoutSlot: 0, onTime: 0, late: 0, ...delivery },
  overdueNow: { pickup: 0, delivery: 0 },
  averageCycleHours: null,
});

test('el SLA no es 100 % cuando no hay servicios con franja que evaluar', () => {
  assert.deepEqual(slaCompliance(punctuality({ withoutSlot: 3 }, {})), { rate: null, measured: 0, late: 0 });
  assert.equal(slaCompliance(punctuality({ onTime: 3, late: 1 }, { onTime: 4 })).rate, 88);
  assert.equal(slaCompliance(punctuality({ late: 2 }, {})).rate, 0);
});

test('las solicitudes de hoy son el último día de la serie, solo si termina hoy', () => {
  const summary = (to, last) => ({
    range: { from: '2026-12-01', to },
    orders: { daily: [{ date: '2026-12-01', created: 9, delivered: 0 }, { date: '2026-12-02', created: last, delivered: 0 }] },
  });
  assert.equal(requestsToday(summary('2026-12-02', 5)), 5);
  assert.equal(requestsToday(summary('2026-12-03', 5)), 0);
});

test('la serie del gráfico toma los últimos 7 o 30 días del servidor', () => {
  const daily = Array.from({ length: 30 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 3 + i)).toISOString().slice(0, 10),
    created: i,
    delivered: i % 2,
  }));
  const week = activitySeries(daily, '7');
  assert.equal(week.length, 7);
  assert.equal(week[0].created, 23);
  assert.equal(week.at(-1).created, 29);
  assert.equal(activitySeries(daily, '30').length, 30);
});

const open = (byStage, byStatus) => ({ byStage, byStatus, queues: { pickup: { count: 0, first: [] }, delivery: { count: 0, first: [] } } });

test('el ciclo operativo no cuenta ninguna solicitud dos veces y separa lo que no es una fase', () => {
  const flow = flowModel(
    open(
      { PAYMENT: 2, PICKUP: 4, PLANT: 5, DELIVERY: 2, HELD: 1 },
      { CONFIRMED: 2, HEADING_TO_PICKUP: 1, ARRIVED_FOR_PICKUP: 1, IN_PROCESS: 3, QUALITY_CONTROL: 2, READY_FOR_DELIVERY: 1, OUT_FOR_DELIVERY: 1 },
    ),
  );
  assert.deepEqual(flow.phases.map((p) => p.count), [4, 5, 2]);
  assert.equal(flow.total, 11);
  assert.equal(flow.max, 5);
  assert.equal(flow.paymentPending, 2);
  assert.equal(flow.held, 1);
  assert.deepEqual(flow.phases[0].parts, [
    { label: 'sin chofer', count: 2 },
    { label: 'en recogida', count: 2 },
  ]);
  assert.deepEqual(flow.phases[1].parts.map((p) => p.label), ['en lavado', 'en control de calidad']);
});

test('sin solicitudes activas el total es cero', () => {
  const flow = flowModel(open({}, {}));
  assert.equal(flow.total, 0);
  assert.equal(flow.max, 0);
});

test('la flota respeta los estados del servidor y distingue registrados de conectados', () => {
  const fleet = fleetModel({ total: 18, byStatus: { AVAILABLE: 8, ON_SERVICE: 5, BREAK: 2, OFFLINE: 3 } });
  assert.equal(fleet.total, 18);
  assert.equal(fleet.connected, 15);
  assert.deepEqual(fleet.segments.map((s) => s.count), [8, 5, 2, 3]);
});

const facility = (over) => ({
  facilityId: 'f', name: 'Sede', active: true, capacityKg: 100, receivedOrders: 1, unweighedOrders: 0, receivedKg: 50, ...over,
});

test('la capacidad calcula uso y restante, y distingue sin configurar de disponible', () => {
  const rows = capacityRows([
    facility({ facilityId: 'a', name: 'Norte', capacityKg: 30, receivedKg: 18 }),
    facility({ facilityId: 'b', name: 'Centro', capacityKg: 40, receivedKg: 44 }),
    facility({ facilityId: 'c', name: 'Sur', capacityKg: null, receivedKg: 12 }),
    facility({ facilityId: 'd', name: 'Este', capacityKg: 0, receivedKg: 0 }),
  ]);
  // Más cargadas primero; sin capacidad configurada, al final.
  assert.deepEqual(rows.map((r) => r.name), ['Centro', 'Norte', 'Este', 'Sur']);
  const centro = rows[0];
  assert.equal(centro.percent, 110);
  assert.equal(centro.remainingKg, -4);
  assert.equal(centro.tone, 'over');
  const norte = rows[1];
  assert.equal(norte.percent, 60);
  assert.equal(norte.remainingKg, 12);
  assert.equal(rows.find((r) => r.name === 'Sur').percent, null);
  // Capacidad 0 no divide: queda como sin configurar.
  assert.equal(rows.find((r) => r.name === 'Este').percent, null);
});

test('los umbrales de uso', () => {
  assert.equal(toneFor(null), 'normal');
  assert.equal(toneFor(79), 'normal');
  assert.equal(toneFor(80), 'high');
  assert.equal(toneFor(99), 'high');
  assert.equal(toneFor(100), 'over');
});

const live = (queues) => ({ open: { byStage: {}, byStatus: {}, queues } });
const summaryWith = (overdue) => ({ punctuality: { ...punctuality({}, {}), overdueNow: overdue } });

test('sin casos no hay alertas; con casos salen en el orden de siempre', () => {
  const none = attentionItems({
    live: live({ pickup: { count: 0, first: [] }, delivery: { count: 0, first: [] } }),
    summary: summaryWith({ pickup: 0, delivery: 0 }),
    activeIncidents: 0,
    pendingKyc: 0,
    facilityFiltered: false,
  });
  assert.deepEqual(none, []);

  const items = attentionItems({
    live: live({ pickup: { count: 2, first: [{ id: 'x', number: 1042 }] }, delivery: { count: 1, first: [{ id: 'y', number: 1050 }] } }),
    summary: summaryWith({ pickup: 1, delivery: 0 }),
    activeIncidents: 3,
    pendingKyc: 4,
    facilityFiltered: true,
  });
  assert.deepEqual(items.map((i) => i.id), ['unassigned', 'overdue', 'incidents', 'kyc']);
  assert.equal(attentionTotal(items), 3 + 1 + 3 + 4);
  assert.match(items[0].detail, /2 recogidas · 1 entrega · Más antigua: SOL-1042/);
  assert.match(items[2].detail, /todas las sedes/);
});

test('sin datos de una fuente no se inventan alertas', () => {
  const items = attentionItems({ live: null, summary: null, activeIncidents: null, pendingKyc: null, facilityFiltered: false });
  assert.deepEqual(items, []);
});

test('la hora de un evento usa la zona horaria de la política', () => {
  const now = new Date('2026-12-02T20:00:00Z');
  // 14:42 en Guayaquil (UTC-5), el mismo día.
  assert.equal(eventTime('2026-12-02T19:42:00Z', 'America/Guayaquil', now), '14:42');
  // Otro día: lleva la fecha.
  assert.match(eventTime('2026-12-01T19:42:00Z', 'America/Guayaquil', now), /1 dic/);
});

test('el responsable es el nombre, el rol o el sistema', () => {
  assert.equal(actorLabel({ actorName: 'Carlos Mendoza', actorRole: 'DRIVER' }), 'Carlos Mendoza');
  assert.equal(actorLabel({ actorName: null, actorRole: 'ADMIN' }), 'Administrador');
  assert.equal(actorLabel({ actorName: null, actorRole: null }), 'Sistema');
});
