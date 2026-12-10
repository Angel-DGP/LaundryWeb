const { test, expect } = require('./support/fixtures.cjs');

// Servidor simulado del dashboard: registra las consultas y permite vaciar o romper cada fuente.
const cors = { 'access-control-allow-origin': '*' };
const json = (route, status, body) =>
  route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });

const FAC_NORTE = '11111111-1111-4111-8111-111111111111';
const TODAY = '2026-12-02';

const dayList = (n) =>
  Array.from({ length: n }, (_, i) => new Date(Date.parse(`${TODAY}T00:00:00Z`) - (n - 1 - i) * 86400000).toISOString().slice(0, 10));

const summaryBody = ({ empty = false } = {}) => ({
  range: { from: dayList(30)[0], to: TODAY, timezone: 'America/Guayaquil' },
  facilityId: null,
  generatedAt: `${TODAY}T15:00:00.000Z`,
  orders: {
    total: 40,
    delivered: 20,
    cancelled: 1,
    held: 1,
    inProgress: 18,
    byStage: {},
    byMode: {},
    daily: dayList(30).map((date, i) => ({
      date,
      created: empty ? 0 : i === 29 ? 11 : 1,
      delivered: empty ? 0 : i % 3 === 0 ? 2 : 0,
    })),
  },
  punctuality: empty
    ? {
        pickup: { completed: 2, onTime: 0, late: 0, withoutSlot: 2 },
        delivery: { completed: 0, onTime: 0, late: 0, withoutSlot: 0 },
        overdueNow: { pickup: 0, delivery: 0 },
        averageCycleHours: null,
      }
    : {
        pickup: { completed: 6, onTime: 5, late: 1, withoutSlot: 0 },
        delivery: { completed: 5, onTime: 3, late: 1, withoutSlot: 1 },
        overdueNow: { pickup: 1, delivery: 0 },
        averageCycleHours: 30.5,
      },
  revenue: {},
  incidents: {},
  plant: {},
  customers: {},
  current: {},
  byFacility: [],
});

const liveBody = ({ empty = false } = {}) =>
  empty
    ? {
        facilityId: null,
        generatedAt: `${TODAY}T15:00:00.000Z`,
        timezone: 'America/Guayaquil',
        date: TODAY,
        open: {
          byStage: {},
          byStatus: {},
          queues: { pickup: { count: 0, first: [] }, delivery: { count: 0, first: [] } },
        },
        facilities: [],
        fleet: { total: 0, byStatus: { AVAILABLE: 0, ON_SERVICE: 0, BREAK: 0, OFFLINE: 0 } },
        recent: [],
      }
    : {
        facilityId: null,
        generatedAt: `${TODAY}T15:00:00.000Z`,
        timezone: 'America/Guayaquil',
        date: TODAY,
        open: {
          byStage: { PAYMENT: 2, PICKUP: 4, PLANT: 5, DELIVERY: 2, HELD: 1 },
          byStatus: {
            CONFIRMED: 2,
            HEADING_TO_PICKUP: 2,
            IN_PROCESS: 3,
            QUALITY_CONTROL: 2,
            READY_FOR_DELIVERY: 1,
            OUT_FOR_DELIVERY: 1,
          },
          queues: {
            pickup: { count: 2, first: [{ id: 'o1', number: 1042 }] },
            delivery: { count: 1, first: [{ id: 'o2', number: 1050 }] },
          },
        },
        facilities: [
          { facilityId: FAC_NORTE, name: 'Sede Norte', active: true, capacityKg: 25, receivedOrders: 3, unweighedOrders: 1, receivedKg: 23 },
          { facilityId: 'b', name: 'Sede Centro', active: true, capacityKg: 40, receivedOrders: 4, unweighedOrders: 0, receivedKg: 34 },
          { facilityId: 'c', name: 'Sede Sur', active: true, capacityKg: 30, receivedOrders: 2, unweighedOrders: 0, receivedKg: 18 },
          { facilityId: 'd', name: 'Sede Sin Tope', active: true, capacityKg: null, receivedOrders: 1, unweighedOrders: 0, receivedKg: 9 },
          { facilityId: 'e', name: 'Sede Llena', active: true, capacityKg: 20, receivedOrders: 5, unweighedOrders: 0, receivedKg: 24 },
        ],
        fleet: { total: 18, byStatus: { AVAILABLE: 8, ON_SERVICE: 5, BREAK: 2, OFFLINE: 3 } },
        recent: [
          {
            id: 'e1',
            at: `${TODAY}T13:42:00.000Z`,
            status: 'PICKUP_ASSIGNED',
            title: 'Chofer asignado',
            description: null,
            orderId: 'o1',
            orderNumber: 1042,
            facilityName: 'Sede Norte',
            actorName: 'Carlos Mendoza',
            actorRole: 'ADMIN',
          },
        ],
      };

const kycRequest = () => ({
  id: 'k1',
  kycStatus: 'PENDING',
  kycDocumentType: 'CEDULA',
  kycDocumentNumber: '******5675',
  kycSubmissions: 1,
  kycRejectionReason: null,
  kycReviewedAt: null,
  updatedAt: TODAY + 'T10:00:00.000Z',
  user: { name: 'Ana Pérez', email: 'ana@correo.test', phone: null, createdAt: TODAY + 'T09:00:00.000Z' },
});

const incidentList = () => [
  { id: 'i1', orderId: 'o1', type: 'DAMAGE', severity: 'HIGH', status: 'OPEN', description: 'x', createdAt: `${TODAY}T10:00:00Z` },
  { id: 'i2', orderId: 'o2', type: 'DAMAGE', severity: 'LOW', status: 'IN_REVIEW', description: 'x', createdAt: `${TODAY}T09:00:00Z` },
  { id: 'i3', orderId: 'o3', type: 'DAMAGE', severity: 'LOW', status: 'RESOLVED', description: 'x', createdAt: `${TODAY}T08:00:00Z` },
];

async function mockDashboard(page, opts = {}) {
  const calls = [];
  // Mientras `liveFailing` sea verdadero, el estado actual responde con error (la prueba lo libera).
  const state = { liveFailing: !!opts.failLive };
  calls.state = state;
  await page.route(/\/api\/v1\/(reports\/(summary|live)|facilities|kyc|incidents)(\?.*)?$/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    calls.push({ path, params: Object.fromEntries(url.searchParams) });
    if (path === '/facilities')
      return json(route, 200, [{ id: FAC_NORTE, name: 'Sede Norte' }, { id: 'b', name: 'Sede Centro' }]);
    if (path === '/kyc') return json(route, 200, opts.empty ? [] : [kycRequest()]);
    if (path === '/incidents') return json(route, 200, opts.empty ? [] : incidentList());
    if (path === '/reports/summary') return json(route, 200, summaryBody({ empty: opts.empty }));
    if (state.liveFailing) return json(route, 500, { message: 'El servidor no respondió.' });
    return json(route, 200, liveBody({ empty: opts.empty }));
  });
  return calls;
}

const region = (page, name) => page.getByRole('region', { name, exact: true });
const ready = (page) => expect(region(page, 'Ciclo operativo')).toContainText('Total de solicitudes activas', { timeout: 20000 });

test('muestra el estado real: resumen, atención, ciclo, flota, capacidad y actividad', async ({ page }) => {
  const calls = await mockDashboard(page);
  await page.goto('/dashboard');
  await ready(page);

  const summary = region(page, 'Resumen operativo');
  await expect(summary).toContainText('Solicitudes del día');
  await expect(summary).toContainText('11');
  // 8 de 10 servicios con franja se cumplieron.
  await expect(summary).toContainText('80%');
  await expect(summary).toContainText('Atención requerida');
  // 3 sin chofer + 1 franja vencida + 2 incidencias activas (no la resuelta) + 1 KYC.
  await expect(summary).toContainText('7');

  const alerts = region(page, 'Atención requerida');
  await expect(alerts).toContainText('7 pendientes');
  await expect(alerts).toContainText('Solicitudes sin chofer asignado (3)');
  await expect(alerts).toContainText('2 recogidas · 1 entrega · Más antigua: SOL-1042');
  await expect(alerts).toContainText('Servicios con la franja vencida (1)');
  await expect(alerts).toContainText('Incidencias por resolver (2)');
  await expect(alerts).toContainText('Verificaciones de identidad pendientes (1)');
  await expect(alerts.getByRole('link', { name: /Solicitudes sin chofer/ })).toHaveAttribute('href', '/operations/dispatch');

  const flow = region(page, 'Ciclo operativo');
  await expect(flow.getByRole('link', { name: /Recogida y despacho: 4/ })).toHaveAttribute('href', '/operations/dispatch');
  await expect(flow).toContainText('2 sin chofer · 2 en recogida');
  await expect(flow).toContainText('3 en lavado · 2 en control de calidad');
  await expect(flow).toContainText('1 listas para entrega · 1 en reparto');
  await expect(flow.getByText('Total de solicitudes activas').locator('..')).toContainText('11');
  await expect(flow).toContainText('2 con pago pendiente · 1 retenidas por incidencia');
  await expect(flow.getByRole('link', { name: 'Ver solicitudes' })).toHaveAttribute('href', '/operations/orders');

  const fleet = region(page, 'Disponibilidad de flota');
  await expect(fleet).toContainText('18');
  await expect(fleet).toContainText('15 conectados');
  await expect(fleet.getByRole('img')).toHaveAccessibleName(/18 conductores: 8 disponibles, 5 en servicio, 2 en pausa, 3 desconectados/);

  const capacity = region(page, 'Capacidad de sedes');
  // Más cargadas primero.
  const names = await capacity.locator('li > div > span:first-child').allInnerTexts();
  expect(names.slice(0, 2)).toEqual(['Sede Llena', 'Sede Norte']);
  await expect(capacity).toContainText('120% utilizado · 4 kg sobre la capacidad');
  await expect(capacity).toContainText('92% utilizado · 2 kg disponibles · 1 solicitud sin pesar');
  await expect(capacity).toContainText('Capacidad diaria sin configurar');
  await expect(capacity.getByRole('progressbar', { name: 'Uso de Sede Llena' })).toHaveAttribute('aria-valuenow', '100');

  const recent = region(page, 'Actividad reciente');
  await expect(recent).toContainText('Chofer asignado');
  await expect(recent).toContainText('SOL-1042 · Sede Norte · Carlos Mendoza');
  await expect(recent).toContainText('08:42');
  await expect(recent.getByRole('link').first()).toHaveAttribute('href', '/operations/orders/o1');

  // Sin parámetros de fecha: el servidor decide los últimos 30 días.
  expect(calls.find((c) => c.path === '/reports/summary').params).toEqual({});
  // Cada fuente se consulta una vez al abrir.
  expect(calls.filter((c) => c.path === '/reports/live')).toHaveLength(1);
  expect(calls.filter((c) => c.path === '/reports/summary')).toHaveLength(1);
});

test('la gráfica cambia de 7 a 30 días y permite ocultar una serie', async ({ page }) => {
  await mockDashboard(page);
  await page.goto('/dashboard');
  await ready(page);

  const chart = region(page, 'Actividad de solicitudes');
  const table = chart.getByRole('table', { name: /Solicitudes por día, últimos 7 días/ });
  await expect(table.locator('tbody tr')).toHaveCount(7);
  await chart.getByRole('tab', { name: 'Últimos 30 días' }).click();
  await expect(chart.getByRole('table', { name: /últimos 30 días/ }).locator('tbody tr')).toHaveCount(30);

  const finished = chart.getByRole('button', { name: /Solicitudes finalizadas/ });
  await expect(finished).toHaveAttribute('aria-pressed', 'true');
  await finished.click();
  await expect(finished).toHaveAttribute('aria-pressed', 'false');
  // Siempre queda una serie visible.
  const received = chart.getByRole('button', { name: /Solicitudes recibidas/ });
  await received.click();
  await expect(received).toHaveAttribute('aria-pressed', 'true');
});

test('sin datos: guion en el SLA, estados vacíos y "Todo al día"', async ({ page }) => {
  await mockDashboard(page, { empty: true });
  await page.goto('/dashboard');
  await expect(region(page, 'Ciclo operativo')).toContainText('No hay solicitudes activas actualmente.', { timeout: 20000 });

  const summary = region(page, 'Resumen operativo');
  await expect(summary).toContainText('Sin servicios con franja en los últimos 30 días');
  await expect(summary.getByText('100%')).toHaveCount(0);
  await expect(summary).toContainText('Sin casos pendientes');
  await expect(page.getByText('Todo al día.')).toBeVisible();
  await expect(region(page, 'Actividad de solicitudes')).toContainText('No hay información para el período seleccionado.');
  await expect(region(page, 'Disponibilidad de flota')).toContainText('No hay conductores registrados en este alcance.');
  await expect(region(page, 'Capacidad de sedes')).toContainText('No hay sedes disponibles o configuradas.');
  await expect(region(page, 'Actividad reciente')).toContainText('No hay eventos operativos recientes registrados.');
});

test('si falla una consulta no se afirma "Todo al día" y se puede reintentar', async ({ page }) => {
  const calls = await mockDashboard(page, { empty: true, failLive: true });
  await page.goto('/dashboard');
  await expect(region(page, 'Ciclo operativo').getByRole('alert')).toContainText('El servidor no respondió.', { timeout: 20000 });
  await expect(page.getByText('Todo al día.')).toHaveCount(0);
  await expect(page.getByText('No se pudo consultar: solicitudes sin chofer.')).toBeVisible();

  calls.state.liveFailing = false;
  await region(page, 'Ciclo operativo').getByRole('button', { name: 'Reintentar' }).click();
  await expect(region(page, 'Ciclo operativo')).toContainText('No hay solicitudes activas actualmente.');
  await expect(page.getByText('Todo al día.')).toBeVisible();
  await expect(page.getByText(/Datos actualizados a las/)).toBeVisible();
});

test('el administrador filtra por sede y las consultas cambian de alcance', async ({ page }) => {
  const calls = await mockDashboard(page);
  await page.goto('/dashboard');
  await ready(page);
  await page.getByLabel('Sede', { exact: true }).selectOption(FAC_NORTE);
  await expect.poll(() => calls.filter((c) => c.path === '/reports/live').at(-1).params.facilityId).toBe(FAC_NORTE);
  expect(calls.filter((c) => c.path === '/reports/summary').at(-1).params.facilityId).toBe(FAC_NORTE);
  // Incidencias y verificaciones no se filtran por sede: se avisa.
  await expect(region(page, 'Atención requerida')).toContainText('Incluye todas las sedes');
});

test.describe('supervisor', () => {
  test.use({ role: 'SUPERVISOR' });

  test('ve solo su sede y no consulta verificaciones de identidad', async ({ page }) => {
    const calls = await mockDashboard(page);
    await page.goto('/dashboard');
    await ready(page);
    await expect(page.getByLabel('Sede', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Solo tu sede')).toBeVisible();
    expect(calls.some((c) => c.path === '/kyc')).toBe(false);
    expect(calls.some((c) => c.path === '/facilities')).toBe(false);
    await expect(region(page, 'Atención requerida')).not.toContainText('Verificaciones de identidad');
  });
});
