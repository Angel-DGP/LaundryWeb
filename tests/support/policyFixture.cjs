const basePolicy = {
  id: 'p1',
  version: 1,
  active: true,
  timezone: 'America/Guayaquil',
  reason: 'Política comercial base',
  createdAt: '2026-11-16T15:00:00.000Z',
  taxRate: '0.1500',
  taxIncluded: false,
  pickupFee: '1.50',
  deliveryFee: '1.50',
  pricePerPound: '0.8000',
  cutoffMinutes: 120,
  lateCancellationFee: '3.00',
  noShowFee: '3.00',
  failedPickupFee: '3.00',
  minimumOrderAmount: '5.00',
  driverLimit: null,
  kycMaxResubmissions: 3,
  handoffMaxAttempts: 3,
  handoffTtlMinutes: 60,
  pointsPerCurrencyUnit: '1.00',
  pointsCurrencyAmount: '1.00',
  walletTopUpMin: '5.00',
  walletTopUpMax: '500.00',
  blockNewOrdersOnCharges: false,
  enforceDriverLimit: false,
  driverMayReorder: false,
  requireStorePickupSlot: false,
  requireRescheduleExpiredSlots: true,
};
async function mockPolicyApi(page, options = {}) {
  const cors = { 'access-control-allow-origin': '*' };
  const preflight = {
    ...cors,
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
  const state = {
    versions: options.empty ? [] : [{ ...basePolicy, ...options.policy }],
    posts: [],
    gets: 0,
    histories: 0,
    failActive: false,
    failHistory: false,
    failPublish: false,
    delay: 0,
  };
  const json = (route, status, body) =>
    route.fulfill({
      status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  await page.route(
    /\/api\/v1\/(facilities|slots|slot-templates)(\?.*)?$/,
    (route) =>
      route.request().method() === 'OPTIONS'
        ? route.fulfill({ status: 204, headers: preflight })
        : json(route, 200, []),
  );
  await page.route(/\/api\/v1\/policy(\/history)?$/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: preflight });
    if (req.method() === 'GET') {
      if (req.url().endsWith('/history')) {
        state.histories++;
        return state.failHistory
          ? json(route, 503, { message: 'Historial no disponible.' })
          : json(
              route,
              200,
              [...state.versions].sort((a, b) => b.version - a.version),
            );
      }
      state.gets++;
      if (state.failActive)
        return json(route, 503, { message: 'Servidor no disponible.' });
      const active = state.versions.find((v) => v.active);
      return active
        ? json(route, 200, active)
        : json(route, 404, { message: 'No hay política configurada.' });
    }
    const body = req.postDataJSON();
    state.posts.push(body);
    if (state.delay) await new Promise((r) => setTimeout(r, state.delay));
    if (state.failPublish)
      return json(route, 503, {
        message: 'No se pudo publicar; inténtalo de nuevo.',
      });
    state.versions.forEach((v) => {
      v.active = false;
    });
    const version = Math.max(0, ...state.versions.map((v) => v.version)) + 1;
    const optional = Object.fromEntries(
      Object.keys(basePolicy)
        .filter(
          (k) =>
            ![
              'id',
              'version',
              'active',
              'timezone',
              'reason',
              'createdAt',
            ].includes(k),
        )
        .map((k) => [k, null]),
    );
    const created = {
      ...optional,
      kycMaxResubmissions: 3,
      pointsCurrencyAmount: 1,
      ...body,
      id: `p${version}`,
      version,
      active: true,
      createdAt: new Date().toISOString(),
    };
    state.versions.push(created);
    return json(route, 201, created);
  });
  return state;
}
module.exports = { basePolicy, mockPolicyApi };
