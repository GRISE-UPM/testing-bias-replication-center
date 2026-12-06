// User story #1 (experiment details), with a substitute for Cognito.
import { expect, test } from '@playwright/test';
import { signIn } from '../auth';
import { publishExperiment } from '../data';
import { COGNITO } from '../environment';

test.beforeAll(() => publishExperiment());

test('a visitor is sent to the login page', async ({ page }) => {
  await page.goto('/experiment');

  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('an interested researcher sees the experiment details and can log out', async ({ page }) => {
  // The sign-out page of Cognito is replaced by a blank one.
  await page.route(`${COGNITO.domain}/**`, (route) => route.fulfill({ body: 'signed out' }));
  await signIn(page, 'ana@uni.org', 'interested');

  await page.goto('/experiment');
  await expect(page.getByRole('heading', { level: 1, name: 'E2E experiment' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'E2E paper' })).toBeVisible();

  const signOut = page.waitForRequest(`${COGNITO.domain}/logout**`);
  await page.getByRole('button', { name: 'Log out' }).click();
  await signOut;
  await page.goto('/experiment');
  await expect(page).toHaveURL('/login');
});
