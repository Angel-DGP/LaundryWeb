const { test, expect } = require('./support/fixtures.cjs');
const { mockPolicyApi, basePolicy } = require('./support/policyFixture.cjs');
const fs = require('node:fs');
const panel = (page) =>
  page.getByRole('region', {
    name: 'Políticas globales del sistema',
    exact: true,
  });
const labels = {
  general: 'General',
  pricing: 'Precios y tarifas',
  cancellations: 'Cambios y cancelaciones',
  logistics: 'Logística y custodia',
  wallet: 'Billetera y fidelización',
  verification: 'Clientes y verificación',
  history: 'Historial de versiones',
};
async function category(page, key) {
  const nav = panel(page).getByRole('navigation', {
    name: 'Categorías de configuración',
  });
  const select = nav.getByRole('combobox');
  if (await select.isVisible()) await select.selectOption(key);
  else
    await nav
      .getByRole('button', { name: new RegExp(`^${labels[key]}`) })
      .click();
}
async function open(page) {
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await expect(
    panel(page).getByLabel('Zona horaria', { exact: true }),
  ).toBeVisible();
}
async function editPickup(page, value = '2.50') {
  await category(page, 'pricing');
  await panel(page)
    .getByLabel('Cargo de recogida', { exact: true })
    .fill(value);
}
const reviewDialog = (page) =>
  page.getByRole('dialog', { name: 'Publicar configuración', exact: true });
async function review(page) {
  await panel(page)
    .getByRole('button', { name: 'Revisar cambios', exact: true })
    .click();
  return reviewDialog(page);
}

test('categorías, versión e historial conservan un único borrador sin publicaciones automáticas', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await expect(
    panel(page).getByText('Versión 1 vigente', { exact: true }),
  ).toBeVisible();
  await expect(
    panel(page).getByRole('button', { name: 'Revisar cambios', exact: true }),
  ).toBeDisabled();
  await editPickup(page);
  await category(page, 'logistics');
  await panel(page)
    .getByLabel('Vigencia del código de entrega', { exact: true })
    .fill('90');
  await expect(
    panel(page).getByText('Equivalente a 1 hora y 30 minutos.'),
  ).toBeVisible();
  await category(page, 'wallet');
  await panel(page)
    .getByLabel('Recarga mínima de billetera', { exact: true })
    .fill('10');
  await expect(
    panel(page).getByText('3 cambios pendientes', { exact: true }),
  ).toBeVisible();
  await category(page, 'history');
  await expect(
    panel(page)
      .getByRole('table', { name: 'Historial de la política de negocio' })
      .locator('tbody tr'),
  ).toHaveCount(1);
  await expect(
    panel(page).getByRole('button', { name: 'Revisar cambios', exact: true }),
  ).toBeEnabled();
  await category(page, 'pricing');
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('2.50');
  expect(state.posts).toEqual([]);
  expect(state.gets).toBe(1);
  expect(state.histories).toBe(1);
});

test('el conteo refleja valores reales, formatos equivalentes y cambios revertidos', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await category(page, 'pricing');
  const pickup = panel(page).getByLabel('Cargo de recogida', { exact: true });
  await expect(pickup).toHaveValue('1.50');
  await pickup.fill('1.5');
  await expect(panel(page).getByText('Sin cambios pendientes')).toBeVisible();
  await pickup.fill('0');
  await expect(
    panel(page).getByText('1 cambio pendiente', { exact: true }),
  ).toBeVisible();
  await pickup.fill('1.50');
  await expect(
    panel(page).getByRole('button', { name: 'Descartar', exact: true }),
  ).toBeDisabled();
  await panel(page)
    .getByRole('switch', { name: 'Los precios ya incluyen IVA' })
    .check();
  await panel(page)
    .getByRole('switch', { name: 'Los precios ya incluyen IVA' })
    .uncheck();
  await expect(panel(page).getByText('Sin cambios pendientes')).toBeVisible();
  expect(state.posts).toHaveLength(0);
});

test('revisión agrupada, motivo obligatorio y publicación completa con versión del servidor', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await editPickup(page);
  await category(page, 'logistics');
  await panel(page)
    .getByLabel('Vigencia del código de entrega', { exact: true })
    .fill('90');
  await category(page, 'wallet');
  await panel(page)
    .getByLabel('Recarga mínima de billetera', { exact: true })
    .fill('10');
  const dialog = await review(page);
  await expect(
    dialog.getByRole('table', { name: 'Resumen de cambios' }),
  ).toContainText('Cargo de recogida');
  await expect(dialog.getByRole('table')).toContainText(
    'Vigencia del código de entrega',
  );
  await expect(dialog.getByRole('table')).toContainText(
    'Recarga mínima de billetera',
  );
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog.getByText('Explica el motivo del cambio.')).toBeVisible();
  expect(state.posts).toHaveLength(0);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Ajuste global de operación');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    panel(page).getByText('Versión 2 vigente', { exact: true }),
  ).toBeVisible();
  await expect(panel(page).getByText('Sin cambios pendientes')).toBeVisible();
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0]).toMatchObject({
    reason: 'Ajuste global de operación',
    timezone: 'America/Guayaquil',
    pickupFee: 2.5,
    deliveryFee: 1.5,
    taxRate: 0.15,
    handoffTtlMinutes: 90,
    walletTopUpMin: 10,
    walletTopUpMax: 500,
    pricePerPound: 0.8,
    taxIncluded: false,
  });
  expect(state.posts[0]).not.toHaveProperty('driverLimit');
  await category(page, 'history');
  await expect(panel(page).getByRole('table').locator('tbody tr')).toHaveCount(
    2,
  );
});

test('validación de categorías ocultas, dependencias y foco en el primer error', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await editPickup(page);
  await panel(page).getByLabel('IVA (%)', { exact: true }).fill('150');
  await category(page, 'logistics');
  await panel(page)
    .getByRole('switch', { name: 'Aplicar el límite de carga del chofer' })
    .check();
  await category(page, 'wallet');
  await panel(page)
    .getByLabel('Recarga mínima de billetera', { exact: true })
    .fill('600');
  await panel(page)
    .getByRole('button', { name: 'Revisar cambios', exact: true })
    .click();
  await expect(
    panel(page).getByLabel('IVA (%)', { exact: true }),
  ).toBeFocused();
  await expect(
    panel(page).getByText('El IVA no puede superar el 100 %.'),
  ).toBeVisible();
  await panel(page).getByLabel('IVA (%)', { exact: true }).fill('15');
  await category(page, 'logistics');
  await expect(
    panel(page).getByText('Define el límite para poder exigirlo.'),
  ).toBeVisible();
  await panel(page)
    .getByLabel('Límite de carga por chofer', { exact: true })
    .fill('6');
  await panel(page)
    .getByRole('switch', { name: 'Aplicar el límite de carga del chofer' })
    .uncheck();
  await expect(
    panel(page).getByLabel('Límite de carga por chofer', { exact: true }),
  ).toHaveValue('6');
  await expect(
    panel(page).getByLabel('Límite de carga por chofer', { exact: true }),
  ).toBeEnabled();
  await category(page, 'wallet');
  await expect(
    panel(page).getByText(
      'La recarga máxima no puede ser menor que la mínima.',
    ),
  ).toBeVisible();
  expect(state.posts).toHaveLength(0);
});

test('IVA incluido null y valores opcionales vacíos se conservan al publicar otro campo', async ({
  page,
}) => {
  const state = await mockPolicyApi(page, {
    policy: {
      taxIncluded: null,
      minimumOrderAmount: null,
      pointsPerCurrencyUnit: 0,
    },
  });
  await open(page);
  await editPickup(page);
  await expect(
    panel(page).getByText('Sin configurar', { exact: true }),
  ).toBeVisible();
  await expect(
    panel(page).getByLabel('Monto mínimo de la solicitud', { exact: true }),
  ).toHaveValue('');
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Conservar valores opcionales');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.posts[0].taxIncluded).toBeNull();
  expect(state.posts[0]).not.toHaveProperty('minimumOrderAmount');
  expect(state.posts[0].pointsPerCurrencyUnit).toBe(0);
});

test('descartar requiere confirmación, mantiene categoría y no escribe en el servidor', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await editPickup(page);
  await panel(page)
    .getByRole('button', { name: 'Descartar', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: '¿Descartar los cambios?',
    exact: true,
  });
  await dialog.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('2.50');
  await panel(page)
    .getByRole('button', { name: 'Descartar', exact: true })
    .click();
  await page
    .getByRole('button', { name: 'Descartar cambios', exact: true })
    .click();
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('1.50');
  await expect(panel(page).getByText('Sin cambios pendientes')).toBeVisible();
  expect(state.posts).toEqual([]);
});

test('un fallo de publicación conserva el borrador, el motivo y la versión vigente', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  state.failPublish = true;
  await open(page);
  await editPickup(page);
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Reintento de publicación');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog.getByRole('alert')).toContainText('No se pudo publicar');
  await expect(
    dialog.getByLabel('Motivo del cambio', { exact: true }),
  ).toHaveValue('Reintento de publicación');
  await expect(
    panel(page).getByText('Versión 1 vigente', { exact: true }),
  ).toBeVisible();
  state.failPublish = false;
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    panel(page).getByText('Versión 2 vigente', { exact: true }),
  ).toBeVisible();
});

test('publicación duplicada bloqueada y datos confirmados solo tras respuesta', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  state.delay = 700;
  await open(page);
  await editPickup(page);
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Publicación única');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Publicando...' }),
  ).toBeDisabled();
  await expect(
    panel(page).getByText('Versión 1 vigente', { exact: true }),
  ).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(state.posts).toHaveLength(1);
});

test('una versión concurrente detiene la escritura y permite cargar la vigente con confirmación', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await editPickup(page);
  state.versions[0].active = false;
  state.versions.push({
    ...basePolicy,
    id: 'p9',
    version: 9,
    pickupFee: '7.00',
  });
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Edición concurrente');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'cambió durante tu edición',
  );
  expect(state.posts).toHaveLength(0);
  await expect(
    dialog.getByRole('button', { name: 'Confirmar publicación' }),
  ).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cargar versión vigente' }).click();
  await page
    .getByRole('dialog', { name: '¿Descartar los cambios?', exact: true })
    .getByRole('button', { name: 'Descartar cambios' })
    .click();
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('7.00');
  await expect(
    panel(page).getByText('Versión 9 vigente', { exact: true }),
  ).toBeVisible();
});

test('salida a otro módulo y cierre de sesión requieren confirmación sin perder el borrador', async ({
  page,
}) => {
  await mockPolicyApi(page);
  await open(page);
  await editPickup(page);
  await page.getByRole('link', { name: 'Reportes', exact: true }).click();
  let dialog = page.getByRole('dialog', {
    name: 'Tienes cambios sin publicar',
  });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Permanecer aquí' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('2.50');
  await page
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  dialog = page.getByRole('dialog', { name: 'Tienes cambios sin publicar' });
  await dialog.getByRole('button', { name: 'Permanecer aquí' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page
    .getByRole('button', { name: 'Cerrar sesión', exact: true })
    .click();
  await page.getByRole('button', { name: 'Salir sin publicar' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('volver con el navegador conserva la ruta hasta confirmar la salida', async ({
  page,
}) => {
  await mockPolicyApi(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'GESTIÓN', exact: true }).click();
  await page.getByRole('link', { name: 'Configuración', exact: true }).click();
  await expect(
    panel(page).getByLabel('Zona horaria', { exact: true }),
  ).toBeVisible();
  await editPickup(page);
  await expect(panel(page).getByText('1 cambio pendiente', { exact: true })).toBeVisible();
  await page.evaluate(() => window.history.back());
  const dialog = page.getByRole('dialog', {
    name: 'Tienes cambios sin publicar',
  });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/settings$/);
  await dialog.getByRole('button', { name: 'Permanecer aquí' }).click();
  const prevented = await page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await page.evaluate(() => window.history.back());
  await page.getByRole('button', { name: 'Salir sin publicar' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('errores de carga e historial se pueden reintentar sin usar valores inventados', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  state.failActive = true;
  await page.goto('/settings');
  await expect(panel(page).getByRole('alert')).toContainText(
    'No se pudo cargar la configuración.',
  );
  await expect(
    panel(page).getByLabel('Zona horaria', { exact: true }),
  ).toHaveCount(0);
  state.failActive = false;
  await panel(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(
    panel(page).getByLabel('Zona horaria', { exact: true }),
  ).toHaveValue('America/Guayaquil');
  state.failHistory = true;
  // El historial inicial se cargó correctamente: provoca un fallo tras publicar y permite reintento.
  await editPickup(page);
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Historial temporalmente fuera de línea');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  await category(page, 'history');
  await expect(panel(page).getByRole('alert')).toContainText(
    'No se pudo cargar el historial.',
  );
  state.failHistory = false;
  await panel(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(panel(page).getByRole('table').locator('tbody tr')).toHaveCount(
    2,
  );
});

test('primera política: mantiene opcionales vacíos y valida la zona horaria', async ({
  page,
}) => {
  const state = await mockPolicyApi(page, { empty: true });
  await open(page);
  await expect(
    panel(page).getByText(/Todavía no hay una política publicada/),
  ).toBeVisible();
  await panel(page)
    .getByLabel('Zona horaria', { exact: true })
    .fill('Marte/Base');
  await panel(page)
    .getByRole('button', { name: 'Revisar cambios', exact: true })
    .click();
  await expect(
    panel(page).getByText('Zona horaria inválida. Ej: America/Guayaquil.'),
  ).toBeVisible();
  await panel(page)
    .getByLabel('Zona horaria', { exact: true })
    .fill('America/Guayaquil');
  await category(page, 'pricing');
  await panel(page).getByLabel('IVA (%)', { exact: true }).fill('15');
  const dialog = await review(page);
  await dialog
    .getByLabel('Motivo del cambio', { exact: true })
    .fill('Inicio de operación');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.posts[0]).toEqual({
    timezone: 'America/Guayaquil',
    reason: 'Inicio de operación',
    requireRescheduleExpiredSlots: true,
    taxRate: 0.15,
    taxIncluded: false,
    blockNewOrdersOnCharges: false,
    enforceDriverLimit: false,
    driverMayReorder: false,
    requireStorePickupSlot: false,
  });
  await expect(
    panel(page).getByText(
      /Falta configurar: Cargo de recogida, Cargo de entrega/,
    ),
  ).toBeVisible();
});

test('historial paginado y detalle completo de solo lectura mantienen los cambios pendientes', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  state.versions = Array.from({ length: 17 }, (_, i) => ({
    ...basePolicy,
    id: `v${i + 1}`,
    version: i + 1,
    active: i === 16,
    pickupFee: String(i + 1),
  }));
  await open(page);
  await editPickup(page);
  await category(page, 'history');
  await expect(panel(page).getByRole('table').locator('tbody tr')).toHaveCount(
    15,
  );
  await panel(page)
    .getByRole('button', { name: 'Ver detalle de versión 17' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Versión 17', exact: true });
  await expect(
    dialog.getByText('Solo lectura', { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  await expect(
    dialog.getByText('Precio por libra de la política', { exact: true }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar detalle' }).click();
  await panel(page)
    .getByRole('button', { name: 'Página siguiente de versiones' })
    .click();
  await expect(panel(page).getByRole('table').locator('tbody tr')).toHaveCount(
    2,
  );
  await category(page, 'pricing');
  await expect(
    panel(page).getByLabel('Cargo de recogida', { exact: true }),
  ).toHaveValue('2.50');
  expect(state.posts).toHaveLength(0);
});

test('diseño responsive y modales accesibles sin desbordamiento horizontal', async ({
  page,
}) => {
  await mockPolicyApi(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page);
  await editPickup(page);
  fs.mkdirSync('.tmp/policy-preview', { recursive: true });
  await page.screenshot({
    path: '.tmp/policy-preview/desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await category(page, 'logistics');
  await panel(page)
    .getByLabel('Vigencia del código de entrega', { exact: true })
    .fill('90');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: '.tmp/policy-preview/mobile.png',
    fullPage: true,
  });
  const dialog = await review(page);
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(390);
  await expect(dialog.getByRole('table')).toContainText('Cargo de recogida');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    panel(page).getByRole('button', { name: 'Revisar cambios', exact: true }),
  ).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('el límite de chofer se agrupa con su interruptor y el ejemplo de puntos sigue la tasa sin escribir al servidor', async ({
  page,
}) => {
  const state = await mockPolicyApi(page);
  await open(page);
  await category(page, 'logistics');
  const limit = panel(page).getByLabel('Límite de carga por chofer', {
    exact: true,
  });
  const block = panel(page).locator('[data-dependent]');
  await expect(block).toHaveAttribute('data-dependent', 'inactive');
  await expect(block).toContainText('El límite no se está aplicando.');
  await expect(limit).toBeEnabled();
  await panel(page)
    .getByRole('switch', { name: 'Aplicar el límite de carga del chofer' })
    .check();
  await expect(block).toHaveAttribute('data-dependent', 'active');
  await category(page, 'wallet');
  const example = panel(page).getByLabel('Ejemplo de acumulación', {
    exact: true,
  });
  await panel(page).getByLabel('Puntos a acumular', { exact: true }).fill('1.5');
  await expect(example).toContainText('30 puntos');
  await expect(example).toContainText('ilustrativa');
  await panel(page).getByLabel('Puntos a acumular', { exact: true }).fill('');
  await expect(example).toHaveCount(0);
  expect(state.posts).toEqual([]);
});
