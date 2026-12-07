// Acceptance criteria of user story #1 (experiment details), with a substitute for Cognito.
import { Page, expect, test } from '@playwright/test';
import { signIn } from '../auth';
import { publishExperiment, unpublishExperiment } from '../data';

const account = (page: Page) => page.getByRole('region', { name: 'Account area' });

async function openFromMenu(page: Page) {
  await signIn(page, 'ana@uni.org', 'interested');
  await page.goto('/');
  await page.getByRole('link', { name: 'Experiment' }).click();
}

// Leaves the sample details in place for the other tests.
test.afterAll(() => publishExperiment());

test('AC30: an interested researcher sees the experiment details', async ({ page }) => {
  publishExperiment();

  await openFromMenu(page);

  await expect(page.getByRole('heading', { level: 1, name: 'E2E experiment' })).toBeVisible();
  await expect(page.getByText('E2E summary')).toBeVisible();
  await expect(page.getByText('E2E description')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Demo D1' })).toBeVisible();
  await expect(account(page)).toContainText('interested');
});

test('AC31: the papers appear prominently, newest first', async ({ page }) => {
  publishExperiment();

  await openFromMenu(page);

  const papers = page.getByRole('link', { name: /^Paper P/ });
  await expect(papers).toHaveText(['Paper P2', 'Paper P1']);
  // The papers come before the description in the page.
  const [p2, description] = await Promise.all([
    page.getByRole('link', { name: 'Paper P2' }).boundingBox(),
    page.getByText('E2E description').boundingBox(),
  ]);
  expect(p2!.y).toBeLessThan(description!.y);
});

test('AC32: the page tells when the details are not published yet', async ({ page }) => {
  unpublishExperiment();

  await openFromMenu(page);

  await expect(page.getByRole('alert')).toHaveText(/not available right now/);
  // No technical error is shown.
  await expect(page.getByText(/404|500|not found|error/i)).toHaveCount(0);
});

test('AC32: the page tells when the details cannot be retrieved', async ({ page }) => {
  publishExperiment();
  await page.route('**/api/experiment', (route) => route.fulfill({ status: 500, body: 'boom' }));

  await openFromMenu(page);

  await expect(page.getByRole('alert')).toHaveText(/not available right now/);
  await expect(page.getByText(/404|500|boom|error/i)).toHaveCount(0);
});
