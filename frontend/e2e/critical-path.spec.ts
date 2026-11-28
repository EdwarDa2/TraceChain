import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { authToken } from './helpers';
import { test } from './fixtures';

const API = process.env.E2E_API_URL ?? 'http://localhost:3001/api/v1';

test('seleccionar no conformes abre la modalidad de orígenes comunes', async ({ analystPage }) => {
  const headers = { Authorization: `Bearer ${authToken(analystPage)}` };
  const lotsResponse = await analystPage.request.get(`${API}/lots?limit=100`, { headers });
  const lots = (await lotsResponse.json()).data as { id: string; productId: string }[];
  const inspected = lots.slice(0, 5);
  expect(inspected).toHaveLength(5);
  for (const { id: lotId, productId } of inspected) {
    const templateResponse = await analystPage.request.get(
      `${API}/inspection-templates/active?productId=${productId}`, { headers });
    const template = (await templateResponse.json()).data;
    const parameters = Object.fromEntries((template.parameters ?? []).map((parameter: {
      key: string; dataType: string; options?: string[];
    }) => [parameter.key, parameter.dataType === 'BOOLEANO' ? false
      : parameter.dataType === 'ENTERO' ? 0
        : parameter.dataType === 'DECIMAL' ? '0'
          : parameter.dataType === 'SELECCION' ? parameter.options?.[0] ?? '' : 'Auditoría E2E']));
    const created = await analystPage.request.post(`${API}/inspections`, {
      headers: { ...headers, 'Idempotency-Key': randomUUID() },
      data: { lotId, templateId: template.id, templateVersion: template.version,
        inspectedAt: new Date(Date.now() - 60_000).toISOString(), parameters,
        result: 'NO_CONFORME', findings: [{ type: 'OTRO', parameter: null,
          description: 'Hallazgo E2E para análisis de orígenes', severity: 'MEDIA' }], evidence: [] },
    });
    expect(created.ok()).toBeTruthy();
  }

  await analystPage.getByRole('link', { name: 'Inspecciones', exact: true }).first().click();
  await analystPage.getByLabel('Filtrar por resultado').selectOption('NO_CONFORME');
  for (const lot of inspected) {
    await analystPage.getByLabel(`Seleccionar lote ${lot.id}`, { exact: true }).first().check();
  }
  await analystPage.getByRole('button', { name: 'Analizar selección' }).click();
  await expect(analystPage).toHaveURL(/mode=COMMON_ORIGINS/);
  await expect(analystPage.getByRole('button', { name: 'Buscar orígenes comunes', exact: true }))
    .toHaveAttribute('data-active', 'true');
  const request = analystPage.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/traceability/common-origins'));
  await analystPage.getByRole('button', { name: 'Consultar' }).click();
  expect((await request).postDataJSON().lotIds).toEqual(inspected.map(lot => lot.id));
  await expect(analystPage.getByRole('heading', { name: 'Resultados' })).toBeVisible();
});

test('recorrido crítico: incidencia → impacto → trazabilidad → detalle de lote', async ({ analystPage }) => {
  await analystPage.getByRole('link', { name: 'Incidencias', exact: true }).first().click();
  await expect(analystPage.getByRole('heading', { name: 'Incidencias', exact: true })).toBeVisible();

  const firstIncident = analystPage.getByRole('link', { name: /^INC-/ }).first();
  await expect(firstIncident).toBeVisible();
  await firstIncident.click();
  await expect(analystPage.getByRole('link', { name: 'Ver impacto' })).toBeVisible();
  await analystPage.getByRole('link', { name: 'Ver impacto' }).click();
  await expect(analystPage.getByRole('heading', { name: 'Impacto potencial' })).toBeVisible();
  expect(analystPage.url()).toMatch(/\/incidents\/[^/]+\/impact$/);

  await analystPage.getByRole('link', { name: 'Trazabilidad', exact: true }).first().click();
  const origin = analystPage.getByLabel('Lote origen');
  await expect(origin).toBeVisible();
  await origin.selectOption({ index: 1 });
  await analystPage.getByRole('button', { name: 'Consultar' }).click();
  await expect(analystPage.getByRole('heading', { name: 'Resultados' })).toBeVisible();

  await analystPage.getByRole('link', { name: 'Inventario', exact: true }).first().click();
  const firstLot = analystPage.getByRole('link', { name: /^LOT-|^AUD-LOTE-/ }).first();
  await expect(firstLot).toBeVisible();
  await firstLot.click();
  await expect(analystPage).toHaveURL(/\/inventory\/[^/]+$/);
  await expect(analystPage.getByRole('heading', { name: 'Movimientos' })).toBeVisible();
});
