const fs = require('node:fs');
const { test, expect } = require('./support/fixtures.cjs');

// Servidor simulado de reportes: registra los parámetros de cada consulta.
const cors = { 'access-control-allow-origin': '*' };
const json = (route, status, body) =>
  route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });

const FAC_NORTE = '11111111-1111-4111-8111-111111111111';

function summary(params) {
  const from = params.get('from');
  const to = params.get('to');
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
  const one = params.get('facilityId') === FAC_NORTE;
  return {
    range: { from, to, timezone: 'America/Guayaquil' },
    facilityId: params.get('facilityId'),
    generatedAt: '2026-12-02T15:00:00.000Z',
    orders: {
      total: one ? 4 : 12,
      delivered: 5,
      cancelled: 1,
      held: 1,
      inProgress: 5,
      byStage: { PAYMENT: 1, PICKUP: 2, PLANT: 1, DELIVERY: 1, DELIVERED: 5, HELD: 1, CANCELLED: 1 },
      byMode: { HOME_HOME: 9, HOME_STORE: 3 },
      daily: Array.from({ length: days }, (_, i) => ({
        date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10),
        created: 1,
        delivered: 0,
      })),
    },
    punctuality: {
      pickup: { completed: 6, onTime: 5, late: 1, withoutSlot: 0 },
      delivery: { completed: 5, onTime: 3, late: 1, withoutSlot: 1 },
      overdueNow: { pickup: 2, delivery: 0 },
      averageCycleHours: 30.5,
    },
    revenue: {
      paidOrders: 8,
      collected: 245.6,
      refunds: 10,
      net: 235.6,
      averageTicket: 30.7,
      discounts: 12,
      logisticsFees: 20,
      tax: 26.3,
      unpaid: { orders: 2, amount: 40 },
      pendingAmount: 1,
    },
    incidents: {
      total: 3,
      open: 2,
      resolved: 1,
      bySeverity: { LOW: 1, MEDIUM: 0, HIGH: 2, CRITICAL: 0 },
      ordersWithIncidents: 2,
      averageResolutionHours: 4,
    },
    plant: { weighedOrders: 4, weighedLb: 38.5, averagePlantHours: 18 },
    customers: { active: 7, firstTime: 3, returning: 4 },
    current: { inPlant: 3, pendingWeighing: 1, adjustmentsPending: 2, chargesPending: { count: 1, amount: 5 } },
    byFacility: params.get('facilityId')
      ? []
      : [
          { facilityId: FAC_NORTE, name: 'Sede Norte', orders: 4, delivered: 2, cancelled: 0, collected: 90 },
          { facilityId: 'x', name: 'Sede Sur', orders: 8, delivered: 3, cancelled: 1, collected: 155.6 },
        ],
  };
}

async function mockReports(page, { failFirst = false } = {}) {
  const calls = [];
  let failures = failFirst ? 1 : 0;
  await page.route(/\/api\/v1\/(reports\/(summary|orders)|facilities)(\?.*)?$/, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    const url = new URL(req.url());
    if (url.pathname.endsWith('/facilities'))
      return json(route, 200, [{ id: FAC_NORTE, name: 'Sede Norte' }, { id: 'x', name: 'Sede Sur' }]);
    calls.push({ path: url.pathname, params: Object.fromEntries(url.searchParams) });
    if (url.pathname.endsWith('/summary')) {
      if (failures > 0) {
        failures--;
        return json(route, 500, { message: 'El servidor no respondió.' });
      }
      return json(route, 200, summary(url.searchParams));
    }
    return json(route, 200, {
      range: { from: url.searchParams.get('from'), to: url.searchParams.get('to'), timezone: 'America/Guayaquil' },
      truncated: false,
      rows: [
        {
          number: 12,
          createdAt: '2026-11-30T14:00:00.000Z',
          customerName: 'Cliente Uno',
          facilityName: 'Sede Norte',
          mode: 'HOME_HOME',
          status: 'DELIVERED',
          pricingStatus: 'FINAL',
          paymentStatus: 'PAID',
          total: 30.7,
          deliveredAt: '2026-12-01T20:00:00.000Z',
        },
      ],
    });
  });
  return calls;
}

const summaries = (calls) => calls.filter((c) => c.path.endsWith('/summary'));

test('muestra los datos del servidor y los filtros cambian la consulta', async ({ page }) => {
  const calls = await mockReports(page);
  await page.goto('/reports');

  await expect(page.getByRole('region', { name: 'Solicitudes y entregas' })).toBeVisible({ timeout: 20000 });
  const first = summaries(calls)[0].params;
  expect(first.facilityId).toBeUndefined();
  // Últimos 30 días por defecto: el rango incluye hoy.
  const span = (Date.parse(first.to) - Date.parse(first.from)) / 86400000 + 1;
  expect(span).toBe(30);
  await expect(page.getByRole('region', { name: 'Comparativo por sede' })).toContainText('Sede Sur');

  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('LAST_7');
  await expect.poll(() => summaries(calls).at(-1).params.from).not.toBe(first.from);
  const week = summaries(calls).at(-1).params;
  expect((Date.parse(week.to) - Date.parse(week.from)) / 86400000 + 1).toBe(7);

  await page.getByRole('combobox', { name: 'Sede', exact: true }).selectOption(FAC_NORTE);
  await expect.poll(() => summaries(calls).at(-1).params.facilityId).toBe(FAC_NORTE);
  await expect(page.getByRole('region', { name: 'Comparativo por sede' })).toHaveCount(0);
  await expect(page.getByText(/ · Sede Norte$/)).toBeVisible();

  // Rango personalizado inválido: avisa y no consulta.
  // Al elegirlo parte de los últimos 30 días (una consulta válida); luego la fecha final queda
  // antes de la inicial.
  await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('CUSTOM');
  await expect(page.getByLabel('Hasta')).toBeVisible();
  await page.waitForTimeout(300);
  const before = summaries(calls).length;
  await page.getByLabel('Hasta').fill('2026-10-01');
  await page.getByLabel('Desde').fill('2026-10-15');
  await expect(page.getByRole('alert')).toContainText('posterior');
  await page.waitForTimeout(300);
  expect(summaries(calls).length).toBe(before);
});

test('las pestañas muestran cada sección y la exportación usa las filas del servidor', async ({ page }) => {
  const calls = await mockReports(page);
  await page.goto('/reports');
  await expect(page.getByRole('region', { name: 'Solicitudes y entregas' })).toBeVisible({ timeout: 20000 });

  await page.getByRole('tab', { name: 'Puntualidad' }).click();
  await expect(page.getByRole('region', { name: 'Recogidas' })).toContainText('83% a tiempo');
  await expect(page.getByRole('region', { name: 'Entregas' })).toContainText('no tenía');
  await page.getByRole('tab', { name: 'Ingresos' }).click();
  await expect(page.getByRole('region', { name: 'Cobrado en el período' })).toContainText('$235.60');
  await page.getByRole('tab', { name: 'Planta e incidencias' }).click();
  await expect(page.getByRole('region', { name: 'Planta' })).toContainText('38.5 lb');
  await page.getByRole('tab', { name: 'Clientes' }).click();
  await expect(page.getByRole('region', { name: 'Clientes con solicitudes' })).toContainText('Recurrentes');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar solicitudes (CSV)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^solicitudes_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = fs.readFileSync(await file.path(), 'utf8');
  expect(csv).toContain('"SOL-0012"');
  expect(csv).toContain('"Cliente Uno","Sede Norte","Domicilio completo","Entregada"');
  expect(calls.some((c) => c.path.endsWith('/reports/orders'))).toBe(true);
});

test('si falla la consulta se puede reintentar', async ({ page }) => {
  await mockReports(page, { failFirst: true });
  await page.goto('/reports');
  await expect(page.getByRole('alert')).toContainText('El servidor no respondió.');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('region', { name: 'Solicitudes y entregas' })).toBeVisible({ timeout: 20000 });
});

test.describe('supervisor', () => {
  test.use({ role: 'SUPERVISOR' });

  test('ve solo su sede y no puede elegir otra', async ({ page }) => {
    const calls = await mockReports(page);
    await page.goto('/reports');
    await expect(page.getByRole('region', { name: 'Solicitudes y entregas' })).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole('combobox', { name: 'Sede', exact: true })).toHaveCount(0);
    await expect(page.getByText('Solo tu sede')).toBeVisible();
    expect(summaries(calls).every((c) => c.params.facilityId === undefined)).toBe(true);
  });
});
