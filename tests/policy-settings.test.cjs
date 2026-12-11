require('./ts-loader.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const store = new Map();
global.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
  removeItem: (k) => store.delete(k),
};
const {
  formFromPolicy,
  inputFromForm,
  validatePolicyForm,
  NUMBER_FIELDS,
} = require('../src/services/api/policyApi.ts');
const {
  CATEGORIES,
  ALL_FIELDS,
  POLICY_PARAMETERS,
  draftFromPolicy,
  policyChanges,
  durationLabel,
  displayValue,
  loyaltyExample,
} = require('../src/features/settings/policy/settingsModel.ts');
const { basePolicy } = require('./support/policyFixture.cjs');
const policy = () => ({
  ...basePolicy,
  ...Object.fromEntries(
    NUMBER_FIELDS.map((k) => [
      k,
      basePolicy[k] === null ? null : Number(basePolicy[k]),
    ]),
  ),
});

test('el inventario de categorías conserva cada parámetro del contrato una sola vez', () => {
  assert.equal(CATEGORIES.length, 6);
  assert.deepEqual(
    ALL_FIELDS.map((f) => f.key).sort(),
    [...POLICY_PARAMETERS].sort(),
  );
  assert.equal(new Set(ALL_FIELDS.map((f) => f.key)).size, ALL_FIELDS.length);
});
test('el conteo ignora formato numérico, pero distingue vacío, cero, booleanos y null', () => {
  const original = draftFromPolicy(policy());
  assert.deepEqual(
    policyChanges(original, {
      ...original,
      pickupFee: '1.5',
      taxRate: '15.00',
      timezone: ' America/Guayaquil ',
    }),
    [],
  );
  assert.equal(
    policyChanges(original, { ...original, driverLimit: '0' }).length,
    1,
  );
  assert.equal(
    policyChanges(original, { ...original, pickupFee: '', taxIncluded: null })
      .length,
    2,
  );
  assert.equal(
    policyChanges(original, { ...original, driverMayReorder: true }).length,
    1,
  );
  assert.equal(
    policyChanges(original, { ...original, reason: 'Solo motivo' }).length,
    0,
  );
});
test('la publicación completa conserva el parámetro oculto y los valores opcionales', () => {
  const draft = draftFromPolicy({ ...policy(), taxIncluded: null });
  const input = inputFromForm({
    ...draft,
    pickupFee: '2.50',
    reason: 'Ajuste',
  });
  assert.equal(input.pricePerPound, 0.8);
  assert.equal(input.taxIncluded, null);
  assert.equal('driverLimit' in input, false);
  assert.equal(input.pickupFee, 2.5);
  assert.equal(input.taxRate, 0.15);
  assert.equal(input.walletTopUpMax, 500);
  assert.equal(
    formFromPolicy({ ...policy(), taxIncluded: null }).taxIncluded,
    null,
  );
});
test('las validaciones existentes se aplican a campos de todas las categorías', () => {
  const errors = validatePolicyForm({
    ...draftFromPolicy(policy()),
    reason: '',
    taxRate: '150',
    deliveryFee: '2.555',
    enforceDriverLimit: true,
    driverLimit: '',
    walletTopUpMin: '600',
    kycMaxResubmissions: '11',
  });
  for (const key of [
    'reason',
    'taxRate',
    'deliveryFee',
    'driverLimit',
    'walletTopUpMax',
    'kycMaxResubmissions',
  ])
    assert.ok(errors[key]);
});
test('los valores de revisión y equivalencias no mutan el borrador', () => {
  const money = ALL_FIELDS.find((f) => f.key === 'pickupFee');
  assert.equal(displayValue(money, null), 'Sin configurar');
  assert.equal(displayValue(money, false), 'Desactivado');
  assert.match(displayValue(money, '0'), /0[.,]00/);
  assert.equal(durationLabel('90'), '1 hora y 30 minutos');
  assert.equal(durationLabel('120'), '2 horas');
  assert.equal(durationLabel(''), '');
});
test('el ejemplo de puntos redondea hacia abajo como el servidor y se omite si la tasa no es válida', () => {
  assert.deepEqual(loyaltyExample('1', '1'), { amount: 20, points: 20 });
  assert.deepEqual(loyaltyExample('1.5', '1'), { amount: 20, points: 30 });
  assert.deepEqual(loyaltyExample('0.33', '1'), { amount: 20, points: 6 });
  assert.deepEqual(loyaltyExample('0.04', '1'), { amount: 20, points: 0 });
  assert.deepEqual(loyaltyExample('10', '5'), { amount: 20, points: 40 });
  for (const base of ['', '0', '-5', 'abc', '0.001']) assert.equal(loyaltyExample('10', base), null);
  for (const raw of ['', '0', '-1', 'abc', '1.234'])
    assert.equal(loyaltyExample(raw, '1'), null);
});
