// Acceptance criteria of user story #47 (unauthorized access).
// Logging in is done with a substitute for Cognito (see signIn), so only the portal is checked.
import { Page, expect, test } from '@playwright/test';
import { signIn } from '../auth';
import { INITIAL, publishExperiment, resetData } from '../data';

const account = (page: Page) => page.getByRole('region', { name: 'Account area' });

test.beforeAll(() => {
  publishExperiment();
  resetData(INITIAL);
});
test.afterAll(() => resetData([]));

test('AC26: a researcher who opens a page that requires login is taken to the basic dashboard', async ({ page }) => {
  for (const path of ['/experiment', '/join', '/requests']) {
    await page.goto(path);

    await expect(page).toHaveURL('/');
    await expect(page.getByTestId('dashboard')).toBeVisible();
    await expect(account(page)).toHaveCount(0);
    await expect(page.getByTestId('unauthorized')).toHaveCount(0);
  }
});

async function expectNotAuthorized(page: Page, path: string, email: string, role: string) {
  await page.goto(path);

  await expect(page.getByTestId('unauthorized')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to the landing page' })).toBeVisible();
  await expect(account(page)).toContainText(email);
  await expect(account(page).getByTestId('account-role')).toHaveText(role);

  // The way back leads to the landing page.
  await page.getByRole('link', { name: 'Back to the landing page' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByTestId('unauthorized')).toHaveCount(0);
}

test('AC27: an interested researcher is told that the participation requests are not for them', async ({ page }) => {
  await signIn(page, 'ana@uni.org', 'interested');
  await expectNotAuthorized(page, '/requests', 'ana@uni.org', 'interested');
});

for (const path of ['/requests', '/join']) {
  test(`AC28: a participant researcher is told that ${path} is not for them`, async ({ page }) => {
    await signIn(page, 'pau@uni.org', 'participant');
    await expectNotAuthorized(page, path, 'pau@uni.org', 'participant');
  });
}

test('AC29: an organizer is told that the participation page is not for them', async ({ page }) => {
  await signIn(page, 'oscar@upm.es', 'organizer');
  await expectNotAuthorized(page, '/join', 'oscar@upm.es', 'organizer');
});

test('the experiment details stay open to any logged-in user', async ({ page }) => {
  for (const role of ['interested', 'participant', 'organizer']) {
    await signIn(page, 'x@uni.org', role);
    await page.goto('/experiment');
    await expect(page.getByTestId('unauthorized')).toHaveCount(0);
    await expect(page).toHaveURL('/experiment');
  }
});
