const { test, expect } = require('./support/fixtures.cjs');

// Estas pruebas simulan la API de verificación de identidad; el producto no trae datos.
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const cors = { 'access-control-allow-origin': '*' };

const request = (id, name, status, extra = {}) => ({
  id,
  kycStatus: status,
  kycDocumentType: 'CEDULA',
  kycDocumentNumber: '******5675',
  kycSubmissions: 1,
  kycRejectionReason: null,
  kycReviewedAt: null,
  updatedAt: '2026-11-10T14:00:00.000Z',
  user: {
    name,
    email: `${name.split(' ')[0].toLowerCase()}@correo.test`,
    phone: '+593991234567',
    createdAt: '2026-11-10T13:00:00.000Z',
  },
  ...extra,
});

const DOCUMENTS = ['SELFIE', 'ID_FRONT', 'ID_BACK'].map((type) => ({
  type,
  mimeType: 'image/png',
  sizeBytes: PIXEL_PNG.length,
  createdAt: '2026-11-10T14:00:00.000Z',
  purgedAt: null,
}));

// API de KYC con estado en memoria: aprobar o rechazar mueve la solicitud de lista.
async function mockKycApi(page, { failList = false, purged = [] } = {}) {
  const state = {
    PENDING: [request('c-ana', 'Ana Pérez', 'PENDING'), request('c-luis', 'Luis Mora', 'PENDING')],
    APPROVED: [request('c-eva', 'Eva Soto', 'APPROVED')],
    REJECTED: [
      request('c-rita', 'Rita Paz', 'REJECTED', { kycRejectionReason: 'Foto borrosa' }),
    ],
  };
  const calls = { reviews: [], documents: [], lists: 0 };
  await page.route('**/api/v1/kyc**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const json = (status, body) =>
      route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (path === '/kyc' && req.method() === 'GET') {
      calls.lists += 1;
      if (failList) return json(500, { message: 'Error interno del servidor.' });
      return json(200, state[url.searchParams.get('status')] ?? []);
    }
    const doc = path.match(/^\/kyc\/([^/]+)\/documents\/(\w+)$/);
    if (doc) {
      calls.documents.push(`${doc[1]}:${doc[2]}`);
      return route.fulfill({ status: 200, headers: { ...cors, 'cache-control': 'no-store' }, contentType: 'image/png', body: PIXEL_PNG });
    }
    const review = path.match(/^\/kyc\/([^/]+)\/review$/);
    if (review && req.method() === 'POST') {
      const body = req.postDataJSON();
      calls.reviews.push({ id: review[1], ...body });
      const from = ['PENDING', 'APPROVED', 'REJECTED'].find((s) => state[s].some((r) => r.id === review[1]));
      const item = state[from].find((r) => r.id === review[1]);
      state[from] = state[from].filter((r) => r.id !== review[1]);
      const to = body.approve ? 'APPROVED' : 'REJECTED';
      state[to].push({ ...item, kycStatus: to, kycRejectionReason: body.reason ?? null });
      return json(201, { customerId: review[1], status: to });
    }
    const one = path.match(/^\/kyc\/([^/]+)$/);
    if (one) {
      const item = Object.values(state).flat().find((r) => r.id === one[1]);
      const documents = DOCUMENTS.map((d) =>
        purged.includes(d.type) ? { ...d, purgedAt: '2026-11-30T10:00:00.000Z' } : d,
      );
      return item
        ? json(200, { ...item, kycDocumentNumber: '0912345675', retentionDays: 90, documents })
        : json(404, { message: 'Verificación no encontrada.' });
    }
    return json(404, { message: 'No encontrado.' });
  });
  return calls;
}

// Fila de la tabla de solicitudes y el botón que abre su expediente.
const rowOf = (page, name) => page.locator('tbody tr').filter({ hasText: name });
const openReview = (page, name) => rowOf(page, name).getByRole('button').click();
const tab = (page, label, count) =>
  page.getByRole('tab', { name: new RegExp(`^${label}\\s*${count}$`) });

test('el administrador ve la cola, las tres imágenes y los datos declarados', async ({ page }) => {
  await mockKycApi(page);
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await expect(rowOf(page, 'Ana Pérez')).toBeVisible();
  await expect(rowOf(page, 'Luis Mora')).toBeVisible();
  await expect(tab(page, 'Pendientes', 2)).toBeVisible();
  await expect(tab(page, 'Aprobadas', 1)).toBeVisible();
  await expect(tab(page, 'Rechazadas', 1)).toBeVisible();

  await openReview(page, 'Ana Pérez');
  const dialog = page.getByRole('dialog', { name: 'Revisión de Solicitud KYC' });
  for (const title of ['Selfie de verificación facial', 'Cédula, lado frontal', 'Cédula, lado posterior']) {
    const image = dialog.getByAltText(title);
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute('src', /^blob:/);
  }
  await expect(dialog.getByText('0912345675').first()).toBeVisible();
  await expect(dialog.getByText('ana@correo.test')).toBeVisible();
  // Nada inventado: no hay métricas fijas ni datos de otros módulos.
  await expect(page.getByText(/3\.5 min|Liveness OK/)).toHaveCount(0);
});

test('una imagen eliminada por retención se informa y no se pide al servidor', async ({ page }) => {
  const calls = await mockKycApi(page, { purged: ['SELFIE'] });
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: /Aprobadas/ }).click();
  await openReview(page, 'Eva Soto');
  const dialog = page.getByRole('dialog', { name: 'Revisión de Solicitud KYC' });
  await expect(dialog.getByText('Imagen eliminada por la política de retención de 90 días.')).toBeVisible();
  await expect(dialog.getByAltText('Cédula, lado frontal')).toBeVisible();
  await expect(dialog.getByAltText('Selfie de verificación facial')).toHaveCount(0);
  await expect(dialog.getByText(/se eliminan 90 días después de la revisión/)).toBeVisible();
  expect(calls.documents).toEqual(expect.not.arrayContaining(['c-eva:SELFIE']));
});

test('el buscador de la cola filtra por nombre, correo y cédula', async ({ page }) => {
  await mockKycApi(page);
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  const search = page.getByRole('textbox', { name: 'Buscar verificación' });
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await search.fill('luis');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Luis Mora');
  await search.fill('ana@correo');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ana Pérez');
  await search.fill('5675');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('******5675');
  await search.fill('nadie');
  await expect(page.getByText('No se encontraron resultados con ese criterio de búsqueda.')).toBeVisible();
});

test('aprobar exige completar el checklist y mueve al cliente a aprobadas', async ({ page }) => {
  const calls = await mockKycApi(page);
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await openReview(page, 'Ana Pérez');
  const approve = page.getByRole('button', { name: 'Aprobar verificación' });
  await expect(approve).toBeDisabled();
  for (const check of await page.getByRole('checkbox').all()) await check.check();
  await expect(approve).toBeEnabled();
  await approve.click();
  await expect(tab(page, 'Pendientes', 1)).toBeVisible();
  await expect(tab(page, 'Aprobadas', 2)).toBeVisible();
  expect(calls.reviews).toEqual([{ id: 'c-ana', approve: true }]);
});

test('rechazar exige un motivo y lo envía al servidor', async ({ page }) => {
  const calls = await mockKycApi(page);
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await openReview(page, 'Luis Mora');
  await page.getByRole('button', { name: 'Rechazar', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Confirmar rechazo' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Motivo del rechazo *').fill('   ');
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Motivo del rechazo *').fill('La cédula está cortada');
  await confirm.click();
  await expect(tab(page, 'Rechazadas', 2)).toBeVisible();
  expect(calls.reviews).toEqual([
    { id: 'c-luis', approve: false, reason: 'La cédula está cortada' },
  ]);
});

test('una solicitud rechazada muestra su motivo y no ofrece decidir otra vez', async ({ page }) => {
  await mockKycApi(page);
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: /Rechazadas/ }).click();
  await expect(rowOf(page, 'Rita Paz')).toContainText('Foto borrosa');
  await openReview(page, 'Rita Paz');
  const dialog = page.getByRole('dialog', { name: 'Revisión de Solicitud KYC' });
  await expect(dialog.getByText('Foto borrosa')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aprobar verificación' })).toHaveCount(0);
});

test('un error al cargar la cola se informa y permite reintentar', async ({ page }) => {
  await mockKycApi(page, { failList: true });
  await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('alert').filter({ hasText: 'Error interno del servidor.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
});

test('la insignia del menú cuenta las verificaciones pendientes reales', async ({ page }) => {
  await mockKycApi(page);
  await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
  const sidebar = page.locator('#app-sidebar');
  await sidebar.getByRole('button', { name: 'CLIENTES', exact: true }).click();
  await expect(sidebar.getByRole('link', { name: /^Validaciones KYC/ })).toContainText('2');
});

test.describe('Supervisor', () => {
  test.use({ role: 'SUPERVISOR' });
  test('ve el directorio de clientes pero no el acceso a validaciones KYC', async ({ page }) => {
    await page.route('**/api/v1/customers', (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
        : route.fulfill({
            status: 200,
            headers: cors,
            contentType: 'application/json',
            body: JSON.stringify([directoryEntry('c-eva', 'Eva Soto', null)]),
          }),
    );
    await page.goto('/customers', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr').first()).toContainText('Eva Soto');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Validaciones KYC Pendientes' })).toHaveCount(0);
    const sidebar = page.locator('#app-sidebar');
    await expect(sidebar.getByRole('link', { name: 'Clientes', exact: true })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: /^Validaciones KYC/ })).toHaveCount(0);
  });

  test('no accede a la revisión ni consulta documentos', async ({ page }) => {
    const calls = await mockKycApi(page);
    await page.goto('/customers/kyc', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Acceso No Autorizado')).toBeVisible();
    expect(calls.lists).toBe(0);
    expect(calls.documents).toEqual([]);
  });
});

const directoryEntry = (id, name, plan) => ({
  id,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@correo.test`,
  phone: '+593991234567',
  kycStatus: 'APPROVED',
  membershipPlan: plan,
  kycDocumentType: 'CEDULA',
  kycDocumentNumber: '0912345675',
  kycRejectionReason: null,
  kycReviewedAt: '2026-11-10T14:00:00.000Z',
  addresses: [],
  totalOrders: 0,
  createdAt: '2026-11-10T13:00:00.000Z',
});

test('las tablas muestran 15 filas por página y la búsqueda vuelve a la primera', async ({ page }) => {
  const many = Array.from({ length: 20 }, (_, i) =>
    directoryEntry(`c-${i}`, `Cliente ${String(i + 1).padStart(2, '0')} Prueba`, null),
  );
  await page.route('**/api/v1/customers', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(many) }),
  );
  await page.goto('/customers', { waitUntil: 'domcontentloaded' });
  const rows = page.locator('tbody tr');
  const nav = page.getByRole('navigation', { name: 'Paginación de clientes' });
  const next = page.getByRole('button', { name: 'Página siguiente de clientes' });
  const prev = page.getByRole('button', { name: 'Página anterior de clientes' });
  await expect(rows).toHaveCount(15);
  await expect(nav).toContainText('1–15 de 20');
  await expect(nav).toContainText('Página 1 de 2');
  await expect(prev).toBeDisabled();
  await next.click();
  await expect(rows).toHaveCount(5);
  await expect(nav).toContainText('16–20 de 20');
  await expect(next).toBeDisabled();
  await expect(rows.first()).toContainText('Cliente 16 Prueba');
  // Buscar vuelve a la página 1 con los resultados filtrados.
  await page.getByPlaceholder('Buscar por nombre, documento, correo o teléfono...').fill('Cliente 0');
  await expect(rows).toHaveCount(9);
  await expect(nav).toContainText('Página 1 de 1');
});

test('el directorio muestra solo lo que entrega el servidor y no inventa membresías', async ({ page }) => {
  await page.route('**/api/v1/customers', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : route.fulfill({
          status: 200,
          headers: cors,
          contentType: 'application/json',
          body: JSON.stringify([
            directoryEntry('c-eva', 'Eva Soto', null),
            directoryEntry('c-leo', 'Leo Cruz', { id: 'p-1', name: 'Plan Mensual' }),
          ]),
        }),
  );
  await page.goto('/customers', { waitUntil: 'domcontentloaded' });
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Eva Soto' })).toContainText('Sin membresía');
  await expect(rows.filter({ hasText: 'Leo Cruz' })).toContainText('Plan Mensual');
  await expect(page.getByText('María Torres')).toHaveCount(0);
  await expect(page.getByText(/ESTANDAR|PREMIUM/i)).toHaveCount(0);

  await page.locator('select').selectOption('NONE');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Eva Soto');

  // El buscador filtra por nombre y correo, sin importar mayúsculas ni espacios.
  await page.locator('select').selectOption('ALL');
  const search = page.getByPlaceholder('Buscar por nombre, documento, correo o teléfono...');
  await search.fill('  LEO ');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Leo Cruz');
  await search.fill('eva@correo');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Eva Soto');
});
