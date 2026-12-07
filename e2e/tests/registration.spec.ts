// User story #24 (register in the portal). AC11 and AC12 are NOT strictly end to end: Cognito needs
// AWS credentials and a real mailbox, so it is replaced by a substitute that answers like the real
// one. These tests check the portal's side only; the sign-up form and the confirmation are checked by hand.
import { expect, Page, test } from '@playwright/test';
import { fakeMetadata, fakeTokens } from '../auth';
import { COGNITO } from '../environment';

const ORIGIN = () => new URL(test.info().project.use.baseURL!).origin;

/** Substitute for the Cognito pages and token endpoint used when registering. */
async function fakeCognito(page: Page, email: string, role: string): Promise<void> {
  await fakeMetadata(page);
  // After the sign-up form, Cognito sends the browser back to the portal with an authorization code.
  await page.route(`${COGNITO.domain}/signup**`, (route) => {
    const state = new URL(route.request().url()).searchParams.get('state')!;
    return route.fulfill({
      status: 302,
      headers: { location: `${ORIGIN()}/?code=e2e-code&state=${state}` },
    });
  });
  await fakeTokens(page, email, role);
}

test('AC11: a visitor can start registering from the portal', async ({ page }) => {
  // The sign-up page of Cognito is replaced by a blank one.
  await page.route(`${COGNITO.domain}/**`, (route) => route.fulfill({ body: 'sign up' }));
  await page.goto('/login');

  const signUp = page.waitForRequest(`${COGNITO.domain}/signup**`);
  await page.getByRole('button', { name: 'Register' }).click();
  const params = new URL((await signUp).url()).searchParams;

  expect(params.get('client_id')).toBe(COGNITO.clientId);
  expect(params.get('response_type')).toBe('code');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('redirect_uri')).toBe(ORIGIN());
});

test('AC12: registering turns a researcher into an interested researcher', async ({ page }) => {
  await fakeCognito(page, 'eva@uni.org', 'interested');
  await page.goto('/login');

  await page.getByRole('button', { name: 'Register' }).click();

  await expect(page.getByText('eva@uni.org (interested)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log out' })).toBeVisible();
});
