const { test, expect } = require('./support/fixtures.cjs');

// Simula sedes y franjas del servidor con estado en memoria y reglas equivalentes a las reales.
const cors = { 'access-control-allow-origin': '*' };
const preflight = {
  ...cors,
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Guayaquil',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const plus = (days) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const ddmm = (ymd) => ymd.split('-').reverse().join('/');

async function mockSlotsApi(page, { failList = false } = {}) {
  const site = { id: 'f1', name: 'Local Samborondón', active: true };
  const state = {
    slots: [
      {
        id: 's1',
        facilityId: 'f1',
        context: 'DRIVER_PICKUP',
        date: plus(1),
        startTime: '08:00',
        endTime: '12:00',
        capacity: 10,
        reservedCount: 3,
        active: true,
      },
      {
        id: 's2',
        facilityId: 'f1',
        context: 'DRIVER_PICKUP',
        date: plus(1),
        startTime: '13:00',
        endTime: '17:00',
        capacity: 2,
        reservedCount: 2,
        active: true,
      },
      {
        id: 's3',
        facilityId: 'f1',
        context: 'DRIVER_DELIVERY',
        date: plus(2),
        startTime: '08:00',
        endTime: '12:00',
        capacity: 5,
        reservedCount: 0,
        active: true,
      },
    ],
  };
  const calls = { gets: [], writes: [], state, failList };
  const json = (route, status, body) =>
    route.fulfill({
      status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(body),
    });
  const view = (s) => ({
    ...s,
    available: s.active ? Math.max(s.capacity - s.reservedCount, 0) : 0,
  });

  await page.route(/\/api\/v1\/facilities(\?.*)?$/, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: preflight })
      : json(route, 200, [site]),
  );

  await page.route(/\/api\/v1\/slots(\/[^/?]+)?(\?.*)?$/, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers: preflight });
    const url = new URL(req.url());
    const id = url.pathname.match(/\/slots\/([^/]+)$/)?.[1];
    if (req.method() === 'GET') {
      const q = Object.fromEntries(url.searchParams);
      calls.gets.push(q);
      if (calls.failList)
        return json(route, 500, { message: 'Error interno del servidor.' });
      const rows = state.slots
        .filter((s) => s.facilityId === q.facilityId && s.context === q.context)
        .filter(
          (s) => (!q.from || s.date >= q.from) && (!q.to || s.date <= q.to),
        )
        .sort((a, b) =>
          (a.date + a.startTime).localeCompare(b.date + b.startTime),
        );
      return json(route, 200, rows.map(view));
    }
    const body = req.postDataJSON();
    calls.writes.push({ method: req.method(), id: id ?? null, body });
    if (req.method() === 'POST') {
      const clash = state.slots.find(
        (s) =>
          s.facilityId === body.facilityId &&
          s.context === body.context &&
          s.date === body.date &&
          body.startTime < s.endTime &&
          s.startTime < body.endTime,
      );
      if (clash)
        return json(route, 409, {
          message: `Se solapa con la franja ${clash.startTime}-${clash.endTime}.`,
        });
      const row = {
        id: `n${state.slots.length + 1}`,
        reservedCount: 0,
        active: true,
        ...body,
      };
      state.slots.push(row);
      return json(route, 201, view(row));
    }
    const target = state.slots.find((s) => s.id === id);
    if (calls.conflictNext) {
      calls.conflictNext = false;
      target.reservedCount = 8;
      return json(route, 409, {
        message: 'Cambió la ocupación de la franja; reintenta.',
      });
    }
    if (body.capacity !== undefined && body.capacity < target.reservedCount)
      return json(route, 409, {
        message: `La capacidad no puede ser menor que los cupos ya reservados (${target.reservedCount}).`,
      });
    Object.assign(target, body);
    return json(route, 200, view(target));
  });

  // Plantilla semanal con la misma generación que el servidor (28 días, sin duplicar ni solapar).
  state.templates = [];
  calls.templates = [];
  const generate = (facilityId) => {
    const r = {
      created: 0,
      existing: 0,
      conflicts: 0,
      horizonDays: 28,
      until: plus(27),
    };
    for (let i = 0; i < 28; i++) {
      const date = plus(i);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      for (const t of state.templates.filter(
        (x) => x.active && x.weekday === weekday && x.facilityId === facilityId,
      )) {
        const sameDay = state.slots.filter(
          (s) =>
            s.facilityId === t.facilityId &&
            s.context === t.context &&
            s.date === date,
        );
        if (
          sameDay.some(
            (s) => s.startTime === t.startTime && s.endTime === t.endTime,
          )
        )
          r.existing++;
        else if (
          sameDay.some(
            (s) => t.startTime < s.endTime && s.startTime < t.endTime,
          )
        )
          r.conflicts++;
        else {
          state.slots.push({
            id: `g${state.slots.length + 1}`,
            facilityId: t.facilityId,
            context: t.context,
            date,
            startTime: t.startTime,
            endTime: t.endTime,
            capacity: t.capacity,
            reservedCount: 0,
            active: true,
          });
          r.created++;
        }
      }
    }
    return r;
  };
  await page.route(
    /\/api\/v1\/slot-templates(\/[^/?]+)?(\?.*)?$/,
    async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: preflight });
      const url = new URL(req.url());
      const id = url.pathname.match(/\/slot-templates\/([^/]+)$/)?.[1];
      if (req.method() === 'GET') {
        const q = Object.fromEntries(url.searchParams);
        return json(
          route,
          200,
          state.templates.filter(
            (t) => t.facilityId === q.facilityId && t.context === q.context,
          ),
        );
      }
      const body = req.postDataJSON();
      calls.templates.push({ method: req.method(), id: id ?? null, body });
      if (id === 'generate') return json(route, 201, generate(body.facilityId));
      if (req.method() === 'POST') {
        const clash = state.templates.find(
          (t) =>
            t.facilityId === body.facilityId &&
            t.context === body.context &&
            t.weekday === body.weekday &&
            body.startTime < t.endTime &&
            t.startTime < body.endTime,
        );
        if (clash)
          return json(route, 409, {
            message: `Se solapa con la franja semanal ${clash.startTime}-${clash.endTime}.`,
          });
        const row = {
          id: `t${state.templates.length + 1}`,
          active: true,
          ...body,
        };
        state.templates.push(row);
        return json(route, 201, {
          ...row,
          generated: generate(row.facilityId),
        });
      }
      const target = state.templates.find((t) => t.id === id);
      Object.assign(target, body);
      return json(route, 200, {
        ...target,
        generated: target.active ? generate(target.facilityId) : null,
      });
    },
  );

  // Política vigente: el panel de política se carga en la misma pantalla.
  const policy = {
    id: 'p1',
    version: 1,
    active: true,
    timezone: 'America/Guayaquil',
    reason: 'Base',
    createdAt: new Date().toISOString(),
    taxRate: '0.15',
    pickupFee: '1.5',
    deliveryFee: '1.5',
    taxIncluded: false,
    blockNewOrdersOnCharges: false,
    enforceDriverLimit: false,
    driverMayReorder: false,
    requireStorePickupSlot: false,
  };
  await page.route(/\/api\/v1\/policy(\/history)?$/, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: preflight })
      : json(
          route,
          200,
          route.request().url().endsWith('/history') ? [policy] : policy,
        ),
  );
  return calls;
}

const panel = (page) =>
  page.getByRole('region', { name: 'Franjas horarias y cupos', exact: true });
const listRows = (page) =>
  panel(page)
    .getByRole('table', { name: 'Franjas horarias', exact: true })
    .locator('tbody tr')
    .filter({ has: page.getByRole('cell') });
const weekdayName = (ymd) =>
  ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][
    new Date(`${ymd}T00:00:00Z`).getUTCDay()
  ];
const weekStart = (date) => {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return plus(-(weekday === 0 ? 6 : weekday - 1));
};
async function range(page, from = today, to = plus(13)) {
  const section = panel(page);
  await section
    .getByRole('button', { name: 'Rango de fechas', exact: true })
    .click();
  await section.getByLabel('Desde', { exact: true }).fill(from);
  await section.getByLabel('Hasta', { exact: true }).fill(to);
  await section.getByRole('button', { name: 'Aplicar rango' }).click();
}
async function openSettings(page, list = true) {
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  await expect(
    panel(page).getByRole('tab', { name: 'Agenda y disponibilidad' }),
  ).toHaveAttribute('aria-selected', 'true');
  await range(page);
  if (list)
    await panel(page)
      .getByRole('button', { name: 'Lista', exact: true })
      .click();
}
const metric = (page, label) =>
  panel(page)
    .locator('dl > div')
    .filter({ has: page.getByText(label, { exact: true }) })
    .locator('dd');

test('calendario predeterminado, navegación semanal y filtros compartidos', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await page.goto('/settings');
  const section = panel(page);
  await expect(
    section.getByRole('button', { name: 'Calendario', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => calls.gets.length).toBeGreaterThan(0);
  expect(calls.gets[0]).toEqual({
    facilityId: 'f1',
    context: 'DRIVER_PICKUP',
    onlyAvailable: 'false',
    from: weekStart(today),
    to: (() => {
      const d = new Date(`${weekStart(today)}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 6);
      return d.toISOString().slice(0, 10);
    })(),
  });
  await section.getByRole('button', { name: 'Semana siguiente' }).click();
  await expect
    .poll(() => calls.gets.at(-1).from)
    .toBe(plus(7 - (new Date(`${today}T00:00:00Z`).getUTCDay() || 7) + 1));
  await section.getByRole('button', { name: 'Hoy', exact: true }).click();
  await expect.poll(() => calls.gets.at(-1).from).toBe(weekStart(today));
  await section
    .getByRole('combobox', { name: 'Tipo de tramo', exact: true })
    .selectOption('DRIVER_DELIVERY');
  await section
    .getByRole('tab', { name: 'Plantilla semanal', exact: true })
    .click();
  await expect(
    section.getByRole('combobox', { name: 'Tipo de tramo', exact: true }),
  ).toHaveValue('DRIVER_DELIVERY');
  await expect(
    section.getByRole('button', { name: 'Nueva franja', exact: true }),
  ).toHaveCount(0);
  await expect(
    section.getByRole('button', { name: 'Nueva franja semanal', exact: true }),
  ).toBeVisible();
  await expect(
    section.getByRole('button', { name: 'Rango de fechas', exact: true }),
  ).toHaveCount(0);
  await section.getByRole('tab', { name: 'Agenda y disponibilidad' }).click();
  await expect(
    section.getByRole('combobox', { name: 'Tipo de tramo', exact: true }),
  ).toHaveValue('DRIVER_DELIVERY');
});

test('lista agrupada y métricas del rango real, incluyendo llenas e inactivas', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  calls.state.slots.push({
    id: 'off',
    facilityId: 'f1',
    context: 'DRIVER_PICKUP',
    date: plus(1),
    startTime: '18:00',
    endTime: '19:00',
    capacity: 10,
    reservedCount: 4,
    active: false,
  });
  await openSettings(page);
  await expect(listRows(page)).toHaveCount(3);
  await expect(metric(page, 'Franjas')).toHaveText('3');
  await expect(metric(page, 'Cupos activos')).toHaveText('12');
  await expect(metric(page, 'Reservados')).toHaveText('5');
  await expect(metric(page, 'Disponibles')).toHaveText('7');
  await expect(listRows(page).first()).toContainText('Ocupación parcial');
  await expect(listRows(page).nth(1)).toContainText('Completa');
  await expect(listRows(page).nth(2)).toContainText('Inactiva');
  await panel(page)
    .getByRole('combobox', { name: 'Estado', exact: true })
    .selectOption('inactive');
  await expect(listRows(page)).toHaveCount(1);
  await expect(metric(page, 'Disponibles')).toHaveText('0');
});

test('crear valida campos y persiste el contrato actual', async ({ page }) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  await panel(page)
    .getByRole('button', { name: 'Nueva franja', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Nueva franja',
    exact: true,
  });
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('14:00');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('12:00');
  await dialog.getByRole('button', { name: 'Crear franja' }).click();
  await expect(
    dialog.getByText('Debe ser posterior a la hora de inicio.'),
  ).toBeVisible();
  await expect(
    dialog.getByText('Los cupos deben ser un número entero mayor a cero.'),
  ).toBeVisible();
  expect(calls.writes).toEqual([]);
  await dialog.getByLabel('Fecha', { exact: true }).fill(plus(3));
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('17:00');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('20:00');
  await dialog.getByLabel('Cupos por franja', { exact: true }).fill('8');
  await dialog.getByRole('button', { name: 'Crear franja' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.writes[0]).toEqual({
    method: 'POST',
    id: null,
    body: {
      facilityId: 'f1',
      context: 'DRIVER_PICKUP',
      date: plus(3),
      startTime: '17:00',
      endTime: '20:00',
      capacity: 8,
    },
  });
  await expect(listRows(page)).toHaveCount(3);
});

test('repetir conserva resultados parciales y errores de solapamiento del servidor', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  await panel(page)
    .getByRole('button', { name: 'Nueva franja', exact: true })
    .click();
  const dialog = page.getByRole('dialog', {
    name: 'Nueva franja',
    exact: true,
  });
  await dialog.getByLabel('Fecha', { exact: true }).fill(plus(1));
  await dialog
    .getByLabel('Repetir hasta (opcional)', { exact: true })
    .fill(plus(3));
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('09:00');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('11:00');
  await dialog.getByLabel('Cupos por franja', { exact: true }).fill('4');
  await dialog.getByRole('button', { name: 'Crear 3 franjas' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Se solapa con la franja 08:00-12:00.',
  );
  expect(calls.writes.map((w) => w.body.date)).toEqual([
    plus(1),
    plus(2),
    plus(3),
  ]);
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(listRows(page)).toHaveCount(4);
});

async function openFirstDrawer(page) {
  await panel(page).getByRole('button', { name: 'Lista', exact: true }).click();
  await panel(page)
    .getByLabel(`Acciones ${plus(1)} 08:00 - 12:00`, { exact: true })
    .click();
  await panel(page)
    .getByRole('button', { name: 'Modificar cupos', exact: true })
    .click();
  return page.getByRole('dialog', { name: 'Detalle de franja', exact: true });
}

test('drawer valida reservas y guarda capacidad y estado juntos en un PATCH', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  const dialog = await openFirstDrawer(page);
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('2');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(
    dialog.getByText('No puede ser menor que los cupos ya reservados (3).'),
  ).toBeVisible();
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('15');
  await dialog.getByRole('switch', { name: 'Franja habilitada' }).uncheck();
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.writes.at(-1)).toEqual({
    method: 'PATCH',
    id: 's1',
    body: { capacity: 15, active: false },
  });
  await expect(listRows(page).first()).toContainText('Inactiva');
});

test('un conflicto refresca las reservas y conserva los valores ingresados', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  const dialog = await openFirstDrawer(page);
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('5');
  calls.conflictNext = true;
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'La franja cambió' }),
  ).toBeVisible();
  await expect(
    dialog.getByLabel('Cupos de la franja', { exact: true }),
  ).toHaveValue('5');
  await expect(
    dialog.getByText('No puede ser menor que los cupos ya reservados (8).'),
  ).toBeVisible();
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('11');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog).toHaveCount(0);
});

test('la edición detecta cambios de otro operador antes de enviar un PATCH', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  const dialog = await openFirstDrawer(page);
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('15');
  calls.state.slots.find((s) => s.id === 's1').capacity = 14;
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'La franja cambió' }),
  ).toBeVisible();
  expect(calls.writes).toEqual([]);
  await expect(
    dialog.getByLabel('Cupos de la franja', { exact: true }),
  ).toHaveValue('15');
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.writes.at(-1)).toEqual({
    method: 'PATCH',
    id: 's1',
    body: { capacity: 15 },
  });
});

test('error y agenda vacía son estados distintos y se puede reintentar', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page, { failList: true });
  await page.goto('/settings');
  await expect(panel(page).getByRole('alert')).toContainText(
    'No se pudieron cargar las franjas.',
  );
  calls.failList = false;
  await panel(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
  await panel(page)
    .getByRole('combobox', { name: 'Tipo de tramo', exact: true })
    .selectOption('FACILITY_PICKUP');
  await expect(
    panel(page).getByText('No existen franjas para el período seleccionado.'),
  ).toBeVisible();
});

test('matriz semanal crea, genera sin duplicar y edita sin alterar franjas existentes', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  const section = panel(page);
  await section
    .getByRole('tab', { name: 'Plantilla semanal', exact: true })
    .click();
  await expect(
    section.getByText(
      'Esta sede todavía no tiene horarios recurrentes configurados para el tipo de tramo seleccionado.',
    ),
  ).toBeVisible();
  await section
    .getByRole('button', { name: 'Nueva franja semanal', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Nueva franja semanal' });
  await dialog.getByRole('button', { name: 'Guardar franja semanal' }).click();
  await expect(dialog.getByText('Elige al menos un día.')).toBeVisible();
  await dialog.getByLabel(weekdayName(plus(2)), { exact: true }).check();
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('18:00');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('20:00');
  await dialog.getByLabel('Cupos por franja', { exact: true }).fill('7');
  await dialog.getByRole('button', { name: 'Guardar franja semanal' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(metric(page, 'Franjas activas')).toHaveText('1');
  await expect(metric(page, 'Cupos semanales')).toHaveText('7');
  const before = calls.state.slots.map((s) => ({ ...s }));
  await section
    .getByRole('button', { name: 'Generar ahora', exact: true })
    .click();
  await expect(
    page.getByText('0 franjas creadas', { exact: true }),
  ).toBeVisible();
  expect(calls.state.slots).toEqual(before);
  await section
    .getByRole('button', {
      name: `${weekdayName(plus(2))} 18:00 - 20:00: 7 cupos, Activa`,
      exact: true,
    })
    .click();
  const editor = page.getByRole('dialog', { name: 'Configuración semanal' });
  await expect(editor.getByRole('progressbar')).toHaveCount(0);
  await editor.getByLabel('Cupos por franja', { exact: true }).fill('9');
  await editor.getByRole('switch', { name: 'Franja habilitada' }).uncheck();
  await editor.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(editor).toHaveCount(0);
  expect(calls.state.slots).toEqual(before);
  await expect(
    section.getByRole('button', {
      name: `${weekdayName(plus(2))} 18:00 - 20:00: 9 cupos, Inactiva`,
      exact: true,
    }),
  ).toBeVisible();
  const otherDay = weekdayName(plus(2)) === 'Lunes' ? 'Martes' : 'Lunes';
  await section
    .getByRole('button', {
      name: `Crear franja ${otherDay} 18:00 - 20:00`,
      exact: true,
    })
    .click();
  const contextual = page.getByRole('dialog', {
    name: 'Nueva franja semanal',
    exact: true,
  });
  await expect(contextual.getByLabel(otherDay, { exact: true })).toBeChecked();
  await expect(
    contextual.getByLabel('Hora de inicio', { exact: true }),
  ).toHaveValue('18:00');
  await contextual
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await expect(contextual).toHaveCount(0);
});

test('varios días y fallos parciales de plantilla conservan el flujo existente', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  await openSettings(page);
  const section = panel(page);
  await section
    .getByRole('tab', { name: 'Plantilla semanal', exact: true })
    .click();
  await section
    .getByRole('button', { name: 'Nueva franja semanal', exact: true })
    .click();
  let dialog = page.getByRole('dialog', { name: 'Nueva franja semanal' });
  await dialog.getByRole('button', { name: 'Lunes a viernes' }).click();
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('06:00');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('07:00');
  await dialog.getByLabel('Cupos por franja', { exact: true }).fill('3');
  await dialog.getByRole('button', { name: 'Guardar franja semanal' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(metric(page, 'Franjas activas')).toHaveText('5');
  await section
    .getByRole('button', { name: 'Nueva franja semanal', exact: true })
    .click();
  dialog = page.getByRole('dialog', { name: 'Nueva franja semanal' });
  await dialog.getByLabel('Lunes', { exact: true }).check();
  await dialog.getByLabel('Sábado', { exact: true }).check();
  await dialog.getByLabel('Hora de inicio', { exact: true }).fill('06:30');
  await dialog.getByLabel('Hora de fin', { exact: true }).fill('07:30');
  await dialog.getByLabel('Cupos por franja', { exact: true }).fill('3');
  await dialog.getByRole('button', { name: 'Guardar franja semanal' }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    'Lunes: Se solapa con la franja semanal 06:00-07:00.',
  );
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(metric(page, 'Franjas activas')).toHaveText('6');
  expect(calls.templates.filter((c) => c.method === 'POST')).toHaveLength(7);
});

test('drawer protege cambios y devuelve el foco; pestañas admiten teclado', async ({
  page,
}) => {
  await mockSlotsApi(page);
  await openSettings(page);
  const dialog = await openFirstDrawer(page);
  await dialog.getByLabel('Cupos de la franja', { exact: true }).fill('11');
  page.once('dialog', (prompt) => prompt.dismiss());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  page.once('dialog', (prompt) => prompt.accept());
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    panel(page).getByLabel(`Acciones ${plus(1)} 08:00 - 12:00`, {
      exact: true,
    }),
  ).toBeFocused();
  const section = panel(page);
  await section.getByRole('tab', { name: 'Agenda y disponibilidad' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(
    section.getByRole('tab', { name: 'Plantilla semanal', exact: true }),
  ).toBeFocused();
  await expect(
    section.getByRole('tab', { name: 'Plantilla semanal', exact: true }),
  ).toHaveAttribute('aria-selected', 'true');
});

test('responsive: las matrices desplazan dentro del panel y el drawer cabe en móvil', async ({
  page,
}) => {
  await mockSlotsApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page, false);
  await expect(
    panel(page).getByRole('button', { name: 'Calendario', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const dialog = await openFirstDrawer(page);
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(390);
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await panel(page)
    .getByRole('tab', { name: 'Plantilla semanal', exact: true })
    .click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('una respuesta tardía del tramo anterior no reemplaza el contexto actual', async ({
  page,
}) => {
  await mockSlotsApi(page);
  let release;
  let pending = false;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(/\/api\/v1\/slots\?/, async (route) => {
    if (
      new URL(route.request().url()).searchParams.get('context') ===
      'DRIVER_PICKUP'
    ) {
      pending = true;
      await gate;
    }
    await route.fallback();
  });
  await page.goto('/settings');
  await expect.poll(() => pending).toBe(true);
  await panel(page)
    .getByRole('combobox', { name: 'Tipo de tramo', exact: true })
    .selectOption('DRIVER_DELIVERY');
  // Rango explícito para que el día de entrega quede incluido incluso un domingo.
  await range(page);
  await expect(metric(page, 'Cupos activos')).toHaveText('5');
  const late = page.waitForResponse(
    (response) =>
      response.url().includes('/slots?') &&
      response.url().includes('DRIVER_PICKUP'),
  );
  release();
  await late;
  await expect(metric(page, 'Cupos activos')).toHaveText('5');
  await expect(
    panel(page).getByRole('combobox', { name: 'Tipo de tramo', exact: true }),
  ).toHaveValue('DRIVER_DELIVERY');
});

test('la lista pagina sin perder registros ni la agrupación por fecha', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  for (let i = 0; i < 20; i++)
    calls.state.slots.push({
      id: `p${i}`,
      facilityId: 'f1',
      context: 'DRIVER_PICKUP',
      date: plus(Math.floor(i / 2) + 1),
      startTime: i % 2 ? '20:00' : '18:00',
      endTime: i % 2 ? '21:00' : '19:00',
      capacity: 3,
      reservedCount: 0,
      active: true,
    });
  await openSettings(page);
  await expect(metric(page, 'Franjas')).toHaveText('22');
  await expect(listRows(page)).toHaveCount(15);
  await panel(page)
    .getByRole('button', { name: 'Página siguiente de franjas' })
    .click();
  await expect(listRows(page)).toHaveCount(7);
  await expect(panel(page).getByText('Página 2 de 2')).toBeVisible();
  await panel(page)
    .getByRole('button', { name: /^Acciones / })
    .last()
    .click();
  await panel(page)
    .getByRole('button', { name: 'Desactivar', exact: true })
    .click();
  const editor = page.getByRole('dialog', {
    name: 'Detalle de franja',
    exact: true,
  });
  await expect(
    editor.getByRole('switch', { name: 'Franja habilitada' }),
  ).not.toBeChecked();
  page.once('dialog', (prompt) => prompt.accept());
  await editor.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(editor).toHaveCount(0);
});

test('matrices con distintos horarios y estados: revisión visual en escritorio y móvil', async ({
  page,
}) => {
  const calls = await mockSlotsApi(page);
  const monday = weekStart(today);
  const dateAt = (i) => {
    const d = new Date(`${monday}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  };
  calls.state.slots = [];
  for (let day = 0; day < 7; day++)
    for (let h = 8; h < 18; h += 2) {
      const slot = {
        id: `visual-${day}-${h}`,
        facilityId: 'f1',
        context: 'DRIVER_PICKUP',
        date: dateAt(day),
        startTime: `${h}`.padStart(2, '0') + ':00',
        endTime: `${h + 2}`.padStart(2, '0') + ':00',
        capacity: 2,
        reservedCount:
          day === 2 && h === 10 ? 1 : day === 3 && h === 12 ? 2 : 0,
        active: !(day === 4 && h === 14),
      };
      calls.state.slots.push(slot);
      calls.state.templates.push({
        id: `template-${day}-${h}`,
        facilityId: 'f1',
        context: 'DRIVER_PICKUP',
        weekday: (day + 1) % 7,
        startTime: slot.startTime,
        endTime: slot.endTime,
        capacity: 2,
        active: slot.active,
      });
    }
  calls.state.slots.push({
    id: 'unusual',
    facilityId: 'f1',
    context: 'DRIVER_PICKUP',
    date: dateAt(2),
    startTime: '18:15',
    endTime: '19:45',
    capacity: 4,
    reservedCount: 1,
    active: true,
  });
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto('/settings');
  const section = panel(page);
  await expect(
    section
      .getByRole('table', { name: 'Calendario semanal de franjas' })
      .locator('tbody tr'),
  ).toHaveCount(6);
  await expect(
    section.getByRole('button', { name: /18:15 - 19:45: 3 de 4 disponibles/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  require('node:fs').mkdirSync('.tmp/schedule-preview', { recursive: true });
  await section.screenshot({
    path: '.tmp/schedule-preview/agenda-desktop.png',
  });
  await section
    .getByRole('button', { name: /18:15 - 19:45: 3 de 4 disponibles/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Detalle de franja' })
    .screenshot({ path: '.tmp/schedule-preview/drawer-desktop.png' });
  await page
    .getByRole('dialog', { name: 'Detalle de franja' })
    .getByRole('button', { name: 'Cancelar', exact: true })
    .click();
  await section
    .getByRole('tab', { name: 'Plantilla semanal', exact: true })
    .click();
  await expect(
    section
      .getByRole('table', { name: 'Plantilla semanal' })
      .locator('tbody tr'),
  ).toHaveCount(5);
  await section.screenshot({
    path: '.tmp/schedule-preview/template-desktop.png',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await section.screenshot({
    path: '.tmp/schedule-preview/template-mobile.png',
  });
});
