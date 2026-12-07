// Acceptance criteria of user story #3 (basic dashboard).
import { Page, expect, test } from '@playwright/test';
import { INITIAL, addData, breakDatabase, resetData } from '../data';

async function expectFigures(
  page: Page,
  experiments: number,
  subjects: number,
  institutions: number,
) {
  await expect(page.getByTestId('experiments')).toHaveText(String(experiments));
  await expect(page.getByTestId('subjects')).toHaveText(String(subjects));
  await expect(page.getByTestId('institutions')).toHaveText(String(institutions));
}

/** Opens the landing page and waits until the request for the figures has been answered. */
async function openLandingPage(page: Page) {
  const response = page.waitForResponse('**/api/stats');
  await page.goto('/');
  return response;
}

// Leaves a usable database even if a test has broken it.
test.afterEach(() => resetData([]));

test('AC1: a researcher sees only the aggregated figures', async ({ page }) => {
  resetData(INITIAL);

  // Every response of the API is inspected, not only the one the page is expected to request.
  const received: Promise<string>[] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) received.push(r.text());
  });
  const response = await openLandingPage(page);

  await expectFigures(page, 3, 22, 2);
  await expect(page.getByTestId('dashboard').locator('dd')).toHaveCount(3);

  // Neither the page nor the data it receives disclose individual replications.
  expect(await response.json()).toEqual({ experiments: 3, subjects: 22, institutions: 2 });
  const disclosed = [await page.content(), ...(await Promise.all(received))].join('\n');
  for (const { title, responsible, institution } of INITIAL) {
    expect(disclosed).not.toContain(title);
    expect(disclosed).not.toContain(responsible);
    expect(disclosed).not.toContain(institution);
  }

  // No registration or authentication is requested.
  expect(response.request().headers()['authorization']).toBeUndefined();
  await expect(page).toHaveURL('/');
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('AC2: no dashboard is shown when there are no replications', async ({ page }) => {
  resetData([]);

  const response = await openLandingPage(page);
  expect(response.ok()).toBe(true);

  // The loading notice disappears once the page has processed the answer.
  await expect(page.getByText('Loading project figures')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Replication Center' })).toBeVisible();
  await expect(page.getByTestId('dashboard')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AC3: a researcher sees updated figures', async ({ page }) => {
  resetData(INITIAL);
  await openLandingPage(page);
  await expectFigures(page, 3, 22, 2);

  addData([{ title: 'Title-R4', responsible: 'Responsible-R4', institution: 'Institution-C', subjects: 4 }]);
  await page.reload();

  await expectFigures(page, 4, 26, 3);
});

test('AC4: no dashboard and no error are shown when the figures are unavailable', async ({
  page,
}) => {
  resetData(INITIAL);
  // A real failure: the backend keeps running but cannot read the figures.
  breakDatabase();

  const response = await openLandingPage(page);
  expect(response.status()).toBe(500);

  // The loading notice disappears once the page has processed the answer.
  await expect(page.getByText('Loading project figures')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Replication Center' })).toBeVisible();
  await expect(page.getByTestId('dashboard')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AC13: a researcher does not see the account area', async ({ page }) => {
  resetData(INITIAL);

  await openLandingPage(page);

  await expect(page.getByRole('region', { name: 'Account area' })).toHaveCount(0);
  await expect(page.getByText('@')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Log out' })).toHaveCount(0);
});
