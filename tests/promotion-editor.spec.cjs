const { randomUUID } = require('node:crypto');
const { test, expect } = require('./support/fixtures.cjs');

// Servidor simulado de promociones: registra lo que envía el formulario para comprobar que los
// datos (incluido 0 = sin límite) siguen siendo los mismos que antes del rediseño.
const cors = { 'access-control-allow-origin': '*' };
async function mockPromotions(page, initial = []) {
  const promos = [...initial];
  const calls = [];
  const json = (route, status, body) =>
    route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(/\/api\/v1\/catalog\/promotions(\/[^?]*)?(\?.*)?$/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: { ...cors, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      });
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET' && path.endsWith('/promotions')) return json(route, 200, promos);
    if (req.method() === 'POST') {
      const body = req.postDataJSON();
      calls.push({ method: 'POST', body });
      const promo = { id: randomUUID(), active: true, usedCount: 0, ...body };
      promos.unshift(promo);
      return json(route, 201, promo);
    }
    const id = path.split('/promotions/')[1].split('/')[0];
    const promo = promos.find((p) => p.id === id);
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON();
      calls.push({ method: 'PATCH', body });
      Object.assign(promo, body);
      return json(route, 200, promo);
    }
    if (req.method() === 'PUT') {
      const size = req.postDataBuffer()?.length ?? 0;
      calls.push({ method: 'PUT', size, contentType: req.headers()['content-type'] });
      Object.assign(promo, { hasImage: true, imageUrl: `/api/v1/catalog/promotions/${id}/image?v=1` });
      return json(route, 200, promo);
    }
    return json(route, 404, { message: 'No encontrado.' });
  });
  return { calls, promos };
}

// Imagen de prueba dibujada en el navegador (sin fotos de stock): franjas de colores para ver
// el encuadre.
async function testImage(page, width, height) {
  const dataUrl = await page.evaluate(
    ({ width, height }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const colors = ['#143F73', '#61BFC7', '#A5CD39', '#F59E0B', '#E11D48'];
      colors.forEach((color, i) => {
        ctx.fillStyle = color;
        ctx.fillRect((i * width) / colors.length, 0, width / colors.length, height);
      });
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.min(width, height) / 5, 0, Math.PI * 2);
      ctx.fill();
      return canvas.toDataURL('image/png');
    },
    { width, height },
  );
  return { name: `prueba-${width}x${height}.png`, mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

async function openCreate(page) {
  await page.goto('/commercial/promotions');
  await page.getByRole('button', { name: 'Nueva Promoción', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Nueva promoción comercial' });
  await expect(modal).toBeVisible();
  return modal;
}

test('crear: dos columnas, vista previa en vivo, imagen ajustada y mismos datos enviados', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await mockPromotions(page);
  const modal = await openCreate(page);
  await page.screenshot({ path: 'test-results/promo-editor-empty.png' });

  // Sin imagen: área de carga, sin controles de encuadre.
  await expect(modal.getByText('Arrastra y suelta tu imagen')).toBeVisible();
  await expect(modal.getByRole('button', { name: /Ajustar imagen/ })).toHaveCount(0);
  // "0 = ∞" ya no aparece: hay "Sin límite".
  await expect(modal.getByText('0 = ∞')).toHaveCount(0);
  await expect(modal.getByRole('checkbox', { name: 'Sin límite' })).toHaveCount(2);

  // La vista previa se actualiza mientras se escribe.
  await modal.getByLabel('Nombre de la campaña *').fill('Navidad Clean & Fresh');
  await modal.getByLabel('Código promocional *').fill('navidad2026');
  await modal.getByLabel('Porcentaje de descuento *').fill('20');
  const preview = modal.getByRole('group', { name: /Vista previa del formato Banner/ });
  await expect(preview).toContainText('Navidad Clean & Fresh');
  await expect(preview).toContainText('20% de descuento');
  await expect(preview).toContainText('En pedidos desde $20.00');
  await expect(preview).not.toContainText('NAVIDAD2026');
  await expect(modal.getByLabel('Código promocional *')).toHaveValue('NAVIDAD2026');

  // Límite por cliente: quitar "Sin límite" habilita el número.
  const perCustomer = modal.getByLabel('Usos por cliente');
  await expect(perCustomer).toBeDisabled();
  await modal.getByRole('checkbox', { name: 'Sin límite' }).nth(1).uncheck();
  await perCustomer.fill('2');

  // Imagen horizontal: ajustar con zoom y aplicar.
  await modal.locator('input[type=file]').setInputFiles(await testImage(page, 1600, 900));
  await expect(modal.getByText('prueba-1600x900.png')).toBeVisible();
  await expect(modal.getByText('1600 × 900 px')).toBeVisible();
  await modal.getByRole('button', { name: /Ajustar imagen/ }).click();
  const editor = page.getByRole('dialog', { name: 'Ajustar imagen' });
  await expect(editor).toBeVisible();
  await editor.getByRole('radio', { name: 'Promoción' }).click();
  await editor.getByRole('button', { name: 'Acercar' }).click();
  await editor.getByRole('button', { name: 'Acercar' }).click();
  await expect(editor.getByText('120 %')).toBeVisible();
  const area = editor.getByRole('application');
  const box = await area.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.screenshot({ path: 'test-results/promo-editor-crop.png' });
  // Cancelar no cambia nada.
  await editor.getByRole('button', { name: 'Cancelar' }).click();
  await expect(modal.getByText(/Encuadre:/)).toHaveCount(0);

  // Ajustar solo Promoción: Banner y Detalle siguen centrados.
  const imageIn = (name) =>
    modal.getByRole('group', { name: new RegExp(`Vista previa del formato ${name}`) }).locator('img');
  await modal.getByRole('radio', { name: 'Promoción' }).first().click();
  await modal.getByRole('button', { name: /Ajustar imagen/ }).click();
  // El editor abre en el formato que se está previsualizando.
  await expect(editor.getByRole('radio', { name: 'Promoción' })).toHaveAttribute('aria-checked', 'true');
  for (let i = 0; i < 5; i++) await editor.getByRole('button', { name: 'Acercar' }).click();
  await expect(editor.getByText('Ajustados: Promoción')).toBeVisible();
  // Banner conserva su propio encuadre (sin cambios).
  await editor.getByRole('radio', { name: 'Banner' }).click();
  await expect(editor.getByText('100 %')).toBeVisible();
  await editor.getByRole('radio', { name: 'Promoción' }).click();
  await expect(editor.getByText('150 %')).toBeVisible();
  await editor.getByRole('button', { name: 'Aplicar ajustes' }).click();
  await expect(editor).toHaveCount(0);
  await expect(modal.getByText('Encuadre: Promoción')).toBeVisible();
  // La imagen original no se recorta: se sigue subiendo el archivo adjuntado.
  await expect(modal.getByText('prueba-1600x900.png')).toBeVisible();
  await expect(imageIn('Promoción')).toHaveCSS('object-fit', 'fill');
  await modal.getByRole('radio', { name: 'Banner' }).first().click();
  await expect(imageIn('Banner')).toHaveCSS('object-fit', 'cover');
  await modal.getByRole('radio', { name: 'Detalle' }).first().click();
  await expect(imageIn('Detalle')).toHaveCSS('object-fit', 'cover');

  // Tres variantes, una a la vez, con la misma imagen.
  for (const [name, text] of [
    ['Promoción', 'Válido hasta el 31 dic. 2026'],
    ['Detalle', 'Hasta 2 usos por cliente'],
  ]) {
    await modal.getByRole('radio', { name }).first().click();
    const group = modal.getByRole('group', { name: new RegExp(`Vista previa del formato ${name}`) });
    await expect(group).toContainText(text);
    await expect(modal.getByRole('group', { name: /Vista previa del formato/ })).toHaveCount(1);
  }
  await page.screenshot({ path: 'test-results/promo-editor-filled.png' });

  // Ampliar usa el mismo formato y no pierde datos.
  await modal.getByRole('button', { name: 'Ampliar vista previa' }).click();
  const large = page.getByRole('dialog', { name: 'Vista previa' });
  await expect(large.getByRole('group', { name: /Vista previa del formato Detalle/ })).toContainText('NAVIDAD2026');
  await page.screenshot({ path: 'test-results/promo-editor-expanded.png' });
  await large.getByRole('button', { name: 'Cerrar modal' }).click();
  await expect(modal.getByLabel('Nombre de la campaña *')).toHaveValue('Navidad Clean & Fresh');

  // Las acciones de la vista previa no envían el formulario.
  await modal.getByRole('group', { name: /Vista previa del formato Detalle/ }).getByText('Usar promoción').click();
  expect(server.calls).toHaveLength(0);

  await modal.getByRole('button', { name: 'Guardar promoción' }).click();
  await expect(modal).toHaveCount(0);
  const post = server.calls.find((c) => c.method === 'POST');
  expect(post.body).toMatchObject({
    code: 'NAVIDAD2026',
    name: 'Navidad Clean & Fresh',
    description: 'Navidad Clean & Fresh',
    discountType: 'PERCENTAGE',
    discountValue: 20,
    minOrderAmount: 20,
    maxUsesPerCustomer: 2,
    firstOrderOnly: false,
  });
  // Límite total "Sin límite": igual que antes, no se envía.
  expect(post.body).not.toHaveProperty('maxUses');
  // Solo el formato ajustado lleva encuadre.
  expect(Object.keys(post.body.imageCrops)).toEqual(['card']);
  expect(post.body.imageCrops.card.zoom).toBeCloseTo(1.5, 5);
  const put = server.calls.find((c) => c.method === 'PUT');
  expect(put.size).toBeGreaterThan(0);
});

test('editar: misma estructura con datos precargados y sin volver a subir la imagen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const server = await mockPromotions(page, [
    {
      id: randomUUID(),
      code: 'FRESH15',
      name: 'Fresh 15',
      description: 'Quince por ciento en tu solicitud.',
      discountType: 'FIXED',
      discountValue: '5',
      minOrderAmount: '0',
      validFrom: '2026-12-01T00:00:00.000Z',
      validUntil: '2026-12-31T00:00:00.000Z',
      maxUses: 300,
      maxUsesPerCustomer: null,
      firstOrderOnly: true,
      active: true,
      usedCount: 3,
    },
  ]);
  await page.goto('/commercial/promotions');
  await page.getByRole('button', { name: 'Editar promoción FRESH15' }).click();
  const modal = page.getByRole('dialog', { name: 'Editar promoción' });
  await expect(modal).toBeVisible();
  await expect(modal.getByLabel('Código promocional *')).toHaveValue('FRESH15');
  await expect(modal.getByLabel('Monto del descuento *')).toHaveValue('5');
  await expect(modal.getByLabel('Límite total de usos')).toHaveValue('300');
  await expect(modal.getByLabel('Usos por cliente')).toBeDisabled();
  const preview = modal.getByRole('group', { name: /Vista previa del formato Banner/ });
  await expect(preview).toContainText('$5.00 de descuento');
  await modal.getByRole('radio', { name: 'Promoción' }).first().click();
  await expect(modal.getByRole('group', { name: /Promoción/ })).toContainText('Solo en tu primera solicitud');
  await page.screenshot({ path: 'test-results/promo-editor-edit.png' });

  await modal.getByLabel('Nombre de la campaña *').fill('Fresh 5');
  await modal.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(modal).toHaveCount(0);
  const patch = server.calls.find((c) => c.method === 'PATCH');
  expect(patch.body).toMatchObject({ name: 'Fresh 5', maxUses: 300, maxUsesPerCustomer: null, firstOrderOnly: true, active: true });
  expect(server.calls.some((c) => c.method === 'PUT')).toBe(false);
  // Sin imagen no hay encuadres que guardar.
  expect(patch.body.imageCrops).toBeNull();
});

test('imagen vertical, archivo no admitido y pantalla angosta', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockPromotions(page);
  const modal = await openCreate(page);
  const input = modal.locator('input[type=file]');
  await input.setInputFiles({ name: 'animacion.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
  await expect(modal.getByRole('alert')).toContainText('Formato no admitido');
  await input.setInputFiles(await testImage(page, 800, 1400));
  await expect(modal.getByText('800 × 1400 px')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(modal.getByRole('button', { name: 'Guardar promoción' })).toBeVisible();
  await page.screenshot({ path: 'test-results/promo-editor-390.png' });
  await modal.getByRole('button', { name: /Ajustar imagen/ }).click();
  const editor = page.getByRole('dialog', { name: 'Ajustar imagen' });
  await expect(editor.getByRole('application')).toBeVisible();
  await page.screenshot({ path: 'test-results/promo-editor-crop-390.png' });
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(modal).toBeVisible();
});
