const { test, expect } = require('./support/fixtures.cjs');
const ORDER = '11111111-1111-4111-8111-111111111111';
const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const json = (route, status, body) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
async function setup(page, extra = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard');
  const facilityId = await page.evaluate(() => JSON.parse(localStorage.getItem('lw_workflow_v2')).orders[0].facilityId);
  const event = (id, status, time, description = '') => ({ id, status, title: `Estado: ${status}`, description, actorRole: 'ADMIN', createdAt: `2026-12-11T${time}:00Z` });
  const order = { id: ORDER, number: 401, status: 'PAYMENT_PENDING', mode: 'HOME_HOME', facilityId, facilityName: 'Sede del servidor', customerId: 'customer-live', customerName: 'Cliente del servidor', customerEmail: 'cliente@example.test', customerPhone: '0991111111', paymentMethodKind: 'TRANSFER', paymentStatus: 'PENDING', pricingStatus: 'ESTIMATED', pricingModel: 'FIXED', itemsSubtotal: '10.50', tax: '1.26', total: '11.76', amountPaid: '2.00', amountDue: '9.76', extrasTotal: '0.00', discount: '0.00', logisticsFee: '0.00', version: 3, createdAt: '2026-12-11T14:00:00Z',
    items: [{ id: 'item-real', garmentId: 'g', serviceId: 's', quantity: 3, unitPrice: '3.50', garment: { name: 'Camisas' }, service: { name: 'Lavado y secado' } }], extras: [],
    legs: [{ id: 'in', kind: 'INBOUND', method: 'DRIVER', status: 'SCHEDULED', driverId: null, slotId: 'slot-in', addressText: 'Dirección de recogida', latitude: -2.1, longitude: -79.8, scheduledDate: '2026-12-12', slot: { date: '2026-12-12', startTime: '08:00', endTime: '10:00' } }, { id: 'out', kind: 'OUTBOUND', method: 'DRIVER', status: 'SCHEDULED', driverId: null, slotId: 'slot-out', addressText: 'Dirección de entrega', latitude: -2.2, longitude: -79.9, scheduledDate: '2026-12-13', slot: { date: '2026-12-13', startTime: '14:00', endTime: '16:00' } }],
    scheduling: { requiresReschedule: false, expiredLegs: [], timezone: 'America/Guayaquil', cutoffMinutes: 120 }, events: [event('e1', extra.status || 'PAYMENT_PENDING', '14:00')], ...extra,
  };
  if (extra.paymentStatus === 'PAID' && extra.amountPaid === undefined) {
    order.amountPaid = order.total;
    order.amountDue = '0.00';
  }
  const state = { order, orderGets: 0, posts: [], incidents: [], adjustments: [], messages: [
    { id: 'm1', orderId: ORDER, senderId: 'client', senderRole: 'CLIENT', senderName: 'Cliente del servidor', text: 'Primer día', createdAt: '2026-12-11T15:00:00Z' },
    { id: 'm2', orderId: ORDER, senderId: 'client', senderRole: 'CLIENT', senderName: 'Cliente del servidor', text: 'Segundo día', createdAt: '2026-12-12T15:00:00Z' },
  ] };
  await page.route(/\/api\/v1\/(orders|incidents)(\/[^?]*)?(\?.*)?$/, route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, '');
    if (path === '/incidents') return json(route, 200, state.incidents);
    if (path === `/orders/${ORDER}`) { state.orderGets++; return json(route, 200, order); }
    if (path.endsWith('/adjustments')) return json(route, 200, state.adjustments);
    if (path.endsWith('/messages')) return json(route, 200, state.messages);
    if (path.endsWith('/confirm-payment')) {
      state.posts.push(req.postDataJSON());
      Object.assign(order, { status: 'CONFIRMED', paymentStatus: 'PAID', amountPaid: order.total, amountDue: '0.00', version: 4 });
      order.events.push(event('e-confirmed', 'CONFIRMED', '15:00'));
      return json(route, 201, order);
    }
    return json(route, 200, []);
  });
  return { state, event, open: () => page.goto(`/operations/orders/${ORDER}`) };
}

test('progreso único, pago revisable y saldos exactos del servidor sin tasa fija', async ({ page }) => {
  const { state, open } = await setup(page);
  await open();
  const progress = page.getByRole('region', { name: 'Progreso global', exact: true });
  await expect(progress.locator('[aria-current="step"]')).toHaveCount(1);
  await expect(progress.locator('[aria-current="step"]')).toContainText('Confirmación');
  await expect(progress).not.toContainText('Recogido');
  await page.getByRole('tab', { name: /^Pedido/ }).click();
  await expect(page.getByText('Camisas', { exact: true })).toBeVisible();
  await expect(page.getByText('Lavado y secado', { exact: true })).toBeVisible();
  await expect(page.getByText('$1.26', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Impuestos (IVA 15%):')).toHaveCount(0);
  await expect(page.getByText('$9.76', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar pago verificado', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirmar pago', exact: true });
  await expect(dialog).toContainText('$9.76');
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  expect(state.posts).toHaveLength(0);
  await page.getByRole('button', { name: 'Confirmar pago verificado', exact: true }).click();
  await dialog.getByRole('button', { name: 'Confirmar pago verificado', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.posts).toEqual([{ expectedVersion: 3, note: 'Pago verificado y aprobado por consola administrativa' }]);
  await page.getByRole('tab', { name: 'Operación', exact: true }).click();
  await expect(progress.locator('[aria-current="step"]')).toContainText('Recogida');
});

test('historial íntegro agrupado, códigos opcionales e incidencias cerradas sin alerta activa', async ({ page }) => {
  const { state, event, open } = await setup(page, { status: 'COMPLETED', paymentStatus: 'PAID' });
  state.order.events = [event('e1', 'PAYMENT_PENDING', '14:00'), event('e2', 'CONFIRMED', '14:02'), event('e3', 'PICKUP_ASSIGNED', '14:03'), event('e4', 'CONFIRMED', '14:04'), event('e5', 'COMPLETED', '16:00')];
  state.incidents = [{ id: 'closed', orderId: ORDER, type: 'OTHER', severity: 'HIGH', status: 'CLOSED', description: 'Incidencia histórica resuelta', resolution: 'Solución registrada', createdAt: '2026-12-11T15:00:00Z' }];
  await open();
  await expect(page.getByRole('tab', { name: 'Actividad', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Actividad', exact: true }).click();
  const history = page.getByRole('region', { name: 'Historial de actividad', exact: true });
  await expect(history).toContainText('5 eventos registrados');
  await history.getByRole('button', { name: 'Expandir todos', exact: true }).click();
  await expect(history.locator('li')).toHaveCount(5);
  await expect(history).not.toContainText('Código:');
  await history.getByRole('button', { name: 'Ver códigos técnicos', exact: true }).click();
  await expect(history).toContainText('Código: COMPLETED');
  const incident = page.getByRole('article').filter({ hasText: 'Incidencia histórica resuelta' });
  await expect(incident).toHaveClass(/border-slate-200/);
  await expect(incident).not.toHaveClass(/bg-rose|bg-amber/);
  await expect(incident).toContainText('Solución registrada');
  await expect(page.getByRole('region', { name: 'Incidencias y evidencias' })).toContainText('1 resueltas');
});

test('logística distingue selección de recorrido y conserva el tramo al volver de otra pestaña', async ({ page }) => {
  const { state, open } = await setup(page, { status: 'CONFIRMED', paymentStatus: 'PAID' });
  await open();
  await page.getByRole('tab', { name: 'Logística', exact: true }).click();
  await expect(page.getByRole('button', { name: /^1\. Recogida/ })).not.toContainText('En curso');
  await expect(page.getByRole('heading', { name: 'Logística de Recogida' })).toBeVisible();
  await page.getByRole('button', { name: /^2\. Entrega/ }).click();
  await expect(page.getByRole('heading', { name: 'Logística de Entrega' })).toBeVisible();
  await page.getByRole('tab', { name: 'Pedido', exact: false }).click();
  await page.getByRole('tab', { name: 'Logística', exact: true }).click();
  await expect(page.getByRole('button', { name: /^2\. Entrega/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Logística de Entrega' })).toBeVisible();
  expect(state.orderGets).toBe(1);
});

test('Chat agrupa fechas y no vuelve a consultar el pedido al cambiar de pestaña', async ({ page }) => {
  const { state, open } = await setup(page);
  await open();
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  const chat = page.locator('.detail-chat');
  await expect(chat.getByText('Primer día', { exact: true })).toBeVisible();
  await expect(chat.getByText('Segundo día', { exact: true })).toBeVisible();
  await expect(chat.getByText('11 de diciembre de 2026', { exact: true })).toBeVisible();
  await expect(chat.getByText('12 de diciembre de 2026', { exact: true })).toBeVisible();
  await expect(chat.getByRole('textbox', { name: 'Mensaje para el pedido' })).toBeVisible();
  expect(state.orderGets).toBe(1);
});

test('cinco pestañas adaptables entre 1920 y 390 px, con mapa y resumen sin desbordamiento global', async ({ page }) => {
  const { open } = await setup(page, { status: 'CONFIRMED', paymentStatus: 'PAID' });
  await open();
  for (const width of [1920, 1440, 1366, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Operación', 'Pedido', 'Logística', 'Actividad', 'Chat']) {
      await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
      await expect(page.getByRole('tabpanel')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Usar menú compacto', exact: true }).click();
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Operación', 'Pedido', 'Logística', 'Actividad', 'Chat']) {
      await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Fijar menú expandido', exact: true }).click();
  await page.getByRole('tab', { name: 'Operación', exact: true }).click();
  await page.screenshot({ path: 'test-results/request-detail-operation.png', fullPage: true });
  await page.getByRole('tab', { name: /^Pedido/ }).click();
  await page.screenshot({ path: 'test-results/request-detail-commerce.png', fullPage: true });
});

test('el servicio por peso muestra la tarifa del servidor sin inventar prendas individuales', async ({ page }) => {
  const { open } = await setup(page, { status: 'IN_PROCESS', pricingModel: 'PER_WEIGHT', pricingStatus: 'FINAL', paymentStatus: 'PAID', items: [], pricePerPound: '0.80' });
  await open();
  await expect(page.getByRole('region', { name: 'Progreso global' }).locator('[aria-current="step"]')).toContainText('En planta');
  await page.getByRole('tab', { name: 'Pedido', exact: true }).click();
  await expect(page.getByText('Detalle de Prendas y Servicios (Servicio por peso)', { exact: true })).toBeVisible();
  await expect(page.getByText('$0.80 por LB', { exact: true })).toBeVisible();
  await expect(page.getByText('Carga estándar', { exact: true })).toHaveCount(0);
});
