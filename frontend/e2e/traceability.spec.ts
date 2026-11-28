import { expect } from '@playwright/test';
import { test } from './fixtures';

test('consulta de trazabilidad muestra grafo y resultados con un lote real', async ({ analystPage }) => {
  await analystPage.getByRole('link', { name: 'Trazabilidad', exact: true }).first().click();
  await expect(analystPage.getByRole('heading', { name: 'Trazabilidad' })).toBeVisible();

  const lotSelect = analystPage.getByLabel('Lote origen');
  await expect.poll(() => lotSelect.locator('option').count()).toBeGreaterThan(1);
  await lotSelect.selectOption({ index: 1 });
  await analystPage.getByLabel('Máximo de niveles').fill('1');
  await analystPage.getByRole('button', { name: 'Consultar' }).click();

  await expect(analystPage.getByRole('heading', { name: 'Resultados' })).toBeVisible();
  await expect(analystPage.locator('.graph-canvas')).toBeVisible();
  await expect(analystPage.getByText(/Completo|Parcial|Vacío|No disponible/).first()).toBeVisible();
});

test('el analista ve la modalidad de orígenes comunes', async ({ analystPage }) => {
  await analystPage.getByRole('link', { name: 'Trazabilidad', exact: true }).first().click();
  await expect(analystPage.getByRole('button', { name: 'Buscar orígenes comunes', exact: true })).toBeVisible();
});

test('cinco lotes permanecen vinculados a la consulta ejecutada', async ({ analystPage }) => {
  await analystPage.getByRole('link', { name: 'Trazabilidad', exact: true }).first().click();
  await analystPage.getByRole('button', { name: 'Buscar orígenes comunes' }).click();
  for (let i = 0; i < 3; i++) await analystPage.getByRole('button', { name: 'Añadir otro lote' }).click();
  const ids: string[] = [];
  for (const [i, label] of ['Lote origen', 'Segundo lote', 'Lote 3', 'Lote 4', 'Lote 5'].entries()) {
    const select = analystPage.getByRole('combobox', { name: label, exact: true });
    await expect.poll(() => select.locator('option').count()).toBeGreaterThan(i + 1);
    ids.push(...await select.selectOption({ index: i + 1 }));
  }
  const depth = analystPage.getByLabel('Máximo de niveles');
  await depth.fill('10');
  const executedDepth = await depth.inputValue();
  const response = analystPage.waitForResponse(r => r.url().endsWith('/traceability/common-origins') && r.request().method() === 'POST');
  await analystPage.getByRole('button', { name: 'Consultar' }).click();
  const executed = await response;
  expect(executed.ok()).toBeTruthy();
  expect(executed.request().postDataJSON().lotIds).toEqual(ids);
  await expect(analystPage.getByRole('heading', { name: 'Resultados' })).toBeVisible();
  await depth.fill('3');
  await expect(analystPage.getByText('Selección modificada.', { exact: false })).toBeVisible();
  await expect(analystPage.getByText(`máximo ${executedDepth} niveles`, { exact: false })).toBeVisible();
});
