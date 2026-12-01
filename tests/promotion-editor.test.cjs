require('./ts-loader.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const {
  INITIAL_CROP,
  clampCrop,
  cropPlacement,
  cropRect,
  imageFileError,
  visibleFraction,
} = require('../src/features/commercial/promotions/imageCrop.ts');
const {
  formatPromoDate,
  promoBenefit,
  promoConditions,
  promoDescription,
  promoMainCondition,
  promoRestrictions,
} = require('../src/features/commercial/promotions/promotionPresentation.ts');

const landscape = { width: 2000, height: 1000 };
const portrait = { width: 1000, height: 2000 };

test('con zoom 1 la imagen cubre el marco como cover', () => {
  // Marco cuadrado sobre imagen horizontal: se usa todo el alto y la mitad del ancho.
  assert.deepEqual(visibleFraction(landscape, 1, 1), { w: 0.5, h: 1 });
  // Marco panorámico sobre imagen vertical: todo el ancho.
  const f = visibleFraction(portrait, 2.7, 1);
  assert.equal(f.w, 1);
  assert.ok(Math.abs(f.h - 0.5 / 2.7) < 1e-9);
});

test('el recorte centrado conserva la proporción del formato', () => {
  const rect = cropRect(INITIAL_CROP, landscape, 1);
  assert.deepEqual(rect, { x: 500, y: 0, width: 1000, height: 1000 });
  const card = cropRect({ zoom: 2, cx: 0.5, cy: 0.5 }, landscape, 378 / 140);
  assert.ok(Math.abs(card.width / card.height - 378 / 140) < 0.02);
});

test('el marco nunca sale de la imagen ni deja bordes vacíos', () => {
  const c = clampCrop({ zoom: 1, cx: 0, cy: 2 }, landscape, 1);
  assert.equal(c.cx, 0.25);
  assert.equal(c.cy, 0.5);
  const tooFar = clampCrop({ zoom: 10, cx: 0.5, cy: 0.5 }, landscape, 1);
  assert.equal(tooFar.zoom, 4);
  const tooClose = clampCrop({ zoom: 0.2, cx: 0.5, cy: 0.5 }, landscape, 1);
  assert.equal(tooClose.zoom, 1);
  const rect = cropRect({ zoom: 2, cx: 1, cy: 1 }, landscape, 1);
  assert.equal(rect.x + rect.width, 2000);
  assert.equal(rect.y + rect.height, 1000);
});

test('solo se aceptan los formatos y el peso que admite el servidor', () => {
  assert.equal(imageFileError({ type: 'image/webp', size: 1000 }), null);
  assert.match(imageFileError({ type: 'image/gif', size: 1000 }), /Formato no admitido/);
  assert.match(imageFileError({ type: 'image/png', size: 6 * 1024 * 1024 }), /5 MB/);
});

const base = {
  name: 'Navidad Clean & Fresh',
  code: 'NAVIDAD2026',
  description: '',
  discountType: 'PERCENTAGE',
  discountValue: 20,
  minOrderAmount: 20,
  endDate: '2026-12-25',
  maxUsesPerCustomer: 2,
  firstOrderOnly: false,
  imageUrl: null,
};

test('los textos de la vista previa coinciden con los de LaundryApp', () => {
  assert.equal(promoBenefit(base), '20% de descuento');
  assert.equal(promoBenefit({ ...base, discountType: 'FIXED', discountValue: 5 }), '$5.00 de descuento');
  assert.equal(promoMainCondition(base), 'En pedidos desde $20.00');
  assert.equal(promoMainCondition({ ...base, minOrderAmount: 0 }), null);
  assert.equal(formatPromoDate('2026-12-25'), '25 dic. 2026');
  assert.deepEqual(promoConditions(base), [
    'Pedido mínimo de $20.00',
    'Válido hasta el 25 dic. 2026',
    'Hasta 2 usos por cliente',
  ]);
  assert.deepEqual(promoRestrictions({ ...base, maxUsesPerCustomer: 1, firstOrderOnly: true }), [
    'Solo en tu primera solicitud',
    'Un uso por cliente',
  ]);
});

test('los datos incompletos no generan textos inválidos', () => {
  const empty = { ...base, name: '', code: '', discountValue: Number.NaN, minOrderAmount: 0, endDate: '' };
  assert.equal(promoBenefit(empty), 'Descuento especial');
  assert.deepEqual(promoConditions({ ...empty, maxUsesPerCustomer: 0 }), []);
  // Sin descripción se guarda el nombre, como hace el formulario.
  assert.equal(promoDescription(base), 'Navidad Clean & Fresh');
});

test('la posición del encuadre en un marco es la misma que calcula la app', () => {
  // Zoom 1 centrado = cover: imagen 2:1 en un marco de 100x100 -> 200x100 desplazada 50 px.
  assert.deepEqual(cropPlacement(INITIAL_CROP, landscape, { width: 100, height: 100 }), {
    width: 200,
    height: 100,
    left: -50,
    top: 0,
  });
  // Con zoom 2 mirando el borde derecho, la imagen termina justo en el borde del marco.
  const p = cropPlacement({ zoom: 2, cx: 1, cy: 0.5 }, landscape, { width: 100, height: 100 });
  assert.equal(p.left + p.width, 100);
});
