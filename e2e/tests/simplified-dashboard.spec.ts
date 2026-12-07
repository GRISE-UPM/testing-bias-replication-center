// Acceptance criteria of user story #34 (simplified dashboard), with a substitute for Cognito.
import { Page, expect, test } from '@playwright/test';
import { fakeMetadata, signIn } from '../auth';
import { INITIAL, addData, breakDatabase, resetData } from '../data';
import { COGNITO } from '../environment';

const simplified = (page: Page) => page.getByTestId('simplified-dashboard');
const basic = (page: Page) => page.getByTestId('dashboard');
const accountArea = (page: Page) => page.getByRole('region', { name: 'Account area' });

/** Logs in as an interested researcher and opens the landing page once the list has been answered. */
async function openAsInterested(page: Page) {
  await signIn(page, 'ana@uni.org', 'interested');
  const response = page.waitForResponse('**/api/replications');
  await page.goto('/');
  return response;
}

// Leaves a usable database even if a test has broken it.
test.afterEach(() => resetData([]));

test('AC5: an interested researcher sees the list of replications', async ({ page }) => {
  resetData(INITIAL);
  // Every response of the API is inspected, not only the one the page is expected to request.
  const received: Promise<string>[] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) received.push(r.text());
  });

  const response = await openAsInterested(page);

  await expect(page.getByTestId('replication')).toHaveCount(3);
  for (const { responsible, institution, subjects } of INITIAL) {
    await expect(
      page.getByTestId('replication').filter({ hasText: responsible }).locator('td'),
    ).toHaveText([responsible, institution, String(subjects)]);
  }
  await expect(accountArea(page)).toContainText('ana@uni.org');
  await expect(accountArea(page)).toContainText('interested');

  // No title, materials, results or repository locations: the data hold only the three fields.
  for (const row of await response.json()) {
    expect(Object.keys(row).sort()).toEqual(['institution', 'responsible', 'subjects']);
  }
  const disclosed = [await page.content(), ...(await Promise.all(received))].join('\n').toLowerCase();
  for (const word of ['repository', 'material', 'github.com', ...INITIAL.map((r) => r.title.toLowerCase())]) {
    expect(disclosed).not.toContain(word);
  }
});

test('AC6: no dashboard is shown when there are no replications', async ({ page }) => {
  resetData([]);

  await openAsInterested(page);

  await expect(simplified(page)).toHaveCount(0);
  await expect(basic(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AC7: an interested researcher sees an updated list', async ({ page }) => {
  resetData(INITIAL);
  await openAsInterested(page);
  await expect(page.getByTestId('replication')).toHaveCount(3);

  addData([{ title: 'Title-R4', responsible: 'Responsible-R4', institution: 'Institution-C', subjects: 4 }]);
  await page.reload();

  await expect(page.getByTestId('replication')).toHaveCount(4);
  await expect(
    page.getByTestId('replication').filter({ hasText: 'Responsible-R4' }).locator('td'),
  ).toHaveText(['Responsible-R4', 'Institution-C', '4']);
});

test('AC8: no dashboard and no error are shown when the list is unavailable', async ({ page }) => {
  resetData(INITIAL);
  breakDatabase();

  await openAsInterested(page);

  await expect(simplified(page)).toHaveCount(0);
  await expect(basic(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('AC9: logging in replaces the basic dashboard with the simplified dashboard', async ({ page }) => {
  resetData(INITIAL);
  await page.goto('/');
  await expect(basic(page)).toBeVisible();

  // The login is a substitute: the session of Cognito is stored and the portal loads again.
  await signIn(page, 'ana@uni.org', 'interested');
  await page.reload();

  await expect(simplified(page)).toBeVisible();
  await expect(basic(page)).toHaveCount(0);
});

test('AC10: logging out restores the basic dashboard', async ({ page }) => {
  resetData(INITIAL);
  // The sign-out page of Cognito sends the browser back to the portal, as the real one does.
  await page.route(`${COGNITO.domain}/logout**`, (route) =>
    route.fulfill({ status: 302, headers: { location: new URL(page.url()).origin } }),
  );
  await openAsInterested(page);
  await expect(simplified(page)).toBeVisible();

  await accountArea(page).getByRole('link', { name: 'Log out' }).click();

  await expect(basic(page)).toBeVisible();
  await expect(simplified(page)).toHaveCount(0);
  await expect(accountArea(page)).toHaveCount(0);
});

test('AC20: a revoked session returns the researcher to the basic dashboard', async ({ page }) => {
  resetData(INITIAL);
  await fakeMetadata(page);
  // Cognito refuses to renew the session, as it does for a user that has been disabled.
  await page.route(`${COGNITO.domain}/oauth2/token`, (route) =>
    route.fulfill({ status: 400, json: { error: 'invalid_grant' } }),
  );
  await signIn(page, 'ana@uni.org', 'interested', { expiresIn: 30, refreshToken: 'revoked' });

  await page.goto('/');

  await expect(basic(page)).toBeVisible();
  await expect(simplified(page)).toHaveCount(0);
  await expect(accountArea(page)).toHaveCount(0);
});
