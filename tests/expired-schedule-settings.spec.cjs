const { test, expect } = require('./support/fixtures.cjs');
const { mockPolicyApi } = require('./support/policyFixture.cjs');

test('la regla de horarios vencidos se revisa y publica en la política', async ({ page }) => {
  const state = await mockPolicyApi(page);
  await page.goto('/settings');
  const panel = page.getByRole('region', { name: 'Políticas globales del sistema', exact: true });
  await panel.getByRole('navigation', { name: 'Categorías de configuración' })
    .getByRole('button', { name: /^Cambios y cancelaciones/ }).click();
  const toggle = panel.getByRole('switch', { name: 'Exigir reprogramación de franjas vencidas', exact: true });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await panel.getByRole('button', { name: 'Revisar cambios', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Publicar configuración', exact: true });
  await expect(dialog.getByRole('table')).toContainText('Exigir reprogramación de franjas vencidas');
  await dialog.getByLabel('Motivo del cambio', { exact: true }).fill('Cambio de regla operativa');
  await dialog.getByRole('button', { name: 'Confirmar publicación' }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.posts[0].requireRescheduleExpiredSlots).toBe(false);
  await expect(toggle).not.toBeChecked();
});
