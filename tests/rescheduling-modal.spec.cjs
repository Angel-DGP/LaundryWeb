const { test, expect } = require('./support/fixtures.cjs');
const ORDER = 'SOL-HOME-001';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const json = (route, status, body) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
async function setup(page, options = {}) {
  await page.clock.setFixedTime(new Date('2026-12-11T15:00:00Z'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dashboard');
  const facilityId = await page.evaluate(id => JSON.parse(localStorage.getItem('lw_workflow_v2')).orders.find(o => o.id === id).facilityId, ORDER);
  const leg = options.leg || 'INBOUND';
  const order = { id: ORDER, number: 3001, status: 'CONFIRMED', mode: 'HOME_HOME', facilityId, paymentStatus: 'PAID', version: 5, pricingStatus: 'ESTIMATED', total: '15.00', createdAt: '2026-12-08T13:00:00Z', items: [], events: [], incidents: [],
    scheduling: { requiresReschedule: true, expiredLegs: [leg], timezone: 'America/Guayaquil', cutoffMinutes: 120 },
    legs: [{ id: 'leg', kind: leg, method: 'DRIVER', status: 'SCHEDULED', slotId: 'old', scheduledDate: '2026-12-09', addressText: 'Dirección', latitude: 0, longitude: 0,
      slot: { id: 'old', date: '2026-12-09', startTime: '08:00', endTime: '10:00', capacity: 2, reservedCount: 1 } }],
  };
  const slot = (id, date, startTime, extra = {}) => ({ id, date, startTime, endTime: startTime === '14:00' ? '16:00' : '18:00', capacity: 2, reservedCount: 0, active: true, facilityId, context: leg === 'INBOUND' ? 'DRIVER_PICKUP' : 'DRIVER_DELIVERY', ...extra });
  const state = { order, posts: [], gets: 0, failQuery: false, conflict: false, failSave: false, delay: 0,
    slots: [slot('first', '2026-12-11', '14:00'), slot('full', '2026-12-11', '16:00', { reservedCount: 2 }), slot('second', '2026-12-12', '14:00', { capacity: 1 })] };
  for (let i = 13; i <= 19; i++) state.slots.push(slot(`day-${i}`, `2026-12-${i}`, '14:00'));
  await page.route(/\/api\/v1\/(orders|incidents|slots)(\/[^?]*)?(\?.*)?$/, async route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname.replace(/^.*\/api\/v1/, '');
    if (path === '/slots') {
      state.gets++;
      return state.failQuery ? json(route, 503, { message: 'Consulta temporalmente no disponible.' }) : json(route, 200, state.slots);
    }
    if (path === `/orders/${ORDER}/reschedule`) {
      const body = req.postDataJSON(); state.posts.push(body);
      if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
      if (state.conflict) {
        state.slots = state.slots.map(s => s.id === body.slotId ? { ...s, reservedCount: s.capacity } : s);
        return json(route, 409, { message: 'La franja ya no tiene cupo disponible.' });
      }
      if (state.failSave) return json(route, 503, { message: 'No se pudo guardar el horario.' });
      order.version++;
      order.scheduling = { ...order.scheduling, requiresReschedule: false, expiredLegs: [] };
      return json(route, 200, order);
    }
    if (path === `/orders/${ORDER}`) return json(route, 200, order);
    return json(route, 200, []);
  });
  await page.goto(`/operations/orders/${ORDER}`);
  const panel = page.getByRole('region', { name: 'Horario vencido', exact: true });
  await expect(panel).toBeVisible({ timeout: 20000 });
  const open = async () => { await panel.getByRole('button', { name: `Reprogramar ${leg === 'INBOUND' ? 'recogida' : 'entrega'}`, exact: true }).click(); return page.getByRole('dialog', { name: `Reprogramar ${leg === 'INBOUND' ? 'recogida' : 'entrega'}`, exact: true }); };
  return { state, panel, open };
}

test('alerta compacta, consulta diferida, selección por fecha y cancelar sin cambios', async ({ page }) => {
  const { state, panel, open } = await setup(page);
  expect(state.gets).toBe(0);
  await expect(panel.getByRole('combobox')).toHaveCount(0);
  await expect(panel).toContainText('9 de diciembre de 2026');
  const dialog = await open();
  const confirm = dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('radio', { name: '14:00 – 16:00, 2 cupos disponibles', exact: true }).check();
  await expect(dialog.getByRole('status', { name: 'Resumen de selección' })).toContainText('11 de diciembre de 2026');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
  }
  await page.screenshot({ path: 'test-results/rescheduling-desktop.png' });
  await dialog.getByRole('radio', { name: /sábado, 12 de diciembre/ }).check();
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByRole('status', { name: 'Resumen de selección' })).toHaveCount(0);
  await expect(dialog.getByText('Último cupo disponible', { exact: true })).toBeVisible();
  expect(state.gets).toBe(1);
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByRole('button')).toBeFocused();
  expect(state.posts).toHaveLength(0);
  expect(state.order.paymentStatus).toBe('PAID');
});

test('confirma una sola vez con los identificadores originales y bloquea el cierre durante el envío', async ({ page }) => {
  const { state, panel, open } = await setup(page);
  const dialog = await open();
  await dialog.getByRole('radio', { name: '14:00 – 16:00, 2 cupos disponibles', exact: true }).check();
  await expect(dialog.getByRole('radio', { name: /0 cupos disponibles/ })).toBeDisabled();
  state.delay = 700;
  await dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Cerrar modal' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  expect(state.posts).toEqual([{ expectedVersion: 5, leg: 'INBOUND', slotId: 'first' }]);
  expect(state.order.paymentStatus).toBe('PAID');
});

test('un cupo ocupado refresca la agenda, invalida la selección y mantiene el modal abierto', async ({ page }) => {
  const { state, panel, open } = await setup(page);
  const dialog = await open();
  await dialog.getByRole('radio', { name: '14:00 – 16:00, 2 cupos disponibles', exact: true }).check();
  state.conflict = true;
  await dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('La franja ya no tiene cupo disponible.');
  await expect(dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true })).toBeDisabled();
  await expect(dialog.getByRole('radio', { name: '14:00 – 16:00, 0 cupos disponibles', exact: true })).toBeDisabled();
  await expect(panel).toBeVisible();
  expect(state.gets).toBe(2);
  expect(state.order.version).toBe(5);
});

test('los errores de consulta se recuperan y los de confirmación no ocultan la alerta', async ({ page }) => {
  const { state, panel, open } = await setup(page);
  state.failQuery = true;
  const dialog = await open();
  await expect(dialog.getByRole('alert')).toContainText('No se pudieron consultar');
  state.failQuery = false;
  await dialog.getByRole('button', { name: 'Reintentar consulta' }).click();
  await dialog.getByRole('radio', { name: '14:00 – 16:00, 2 cupos disponibles', exact: true }).check();
  state.failSave = true;
  await dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('No se pudo guardar el horario.');
  await expect(dialog).toBeVisible();
  await expect(panel).toBeVisible();
});

test('sin disponibilidad no se crean franjas ni se habilita la confirmación', async ({ page }) => {
  const { state, open } = await setup(page);
  state.slots = [];
  const dialog = await open();
  await expect(dialog.getByText('No se encontraron franjas de recogida disponibles')).toBeVisible();
  await expect(dialog.getByRole('radio')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true })).toBeDisabled();
  expect(state.posts).toHaveLength(0);
});

test('fechas navegables, teclado, footer visible y diseño móvil sin desbordamiento', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { state, panel, open } = await setup(page, { leg: 'OUTBOUND' });
  const dialog = await open();
  await expect(dialog.getByRole('radio', { name: /viernes, 11 de diciembre/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Fechas siguientes' }).click();
  await expect(dialog.getByRole('radio', { name: /jueves, 17 de diciembre/ })).toBeVisible();
  expect(state.gets).toBe(1);
  await dialog.getByRole('radio', { name: /jueves, 17 de diciembre/ }).focus();
  await page.keyboard.press('Space');
  await expect(dialog.getByRole('radio', { name: /jueves, 17 de diciembre/ })).toBeChecked();
  await dialog.getByRole('radio', { name: '14:00 – 16:00, 2 cupos disponibles', exact: true }).focus();
  await page.keyboard.press('Space');
  const confirm = dialog.getByRole('button', { name: 'Confirmar reprogramación', exact: true });
  await expect(confirm).toBeInViewport();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/rescheduling-mobile.png' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByRole('button')).toBeFocused();
});
