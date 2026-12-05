// User story #24 (register in the portal). Cognito itself is not exercised.
import { expect, test } from '@playwright/test';
import { COGNITO } from '../environment';

test('AC25: a visitor can start registering from the portal', async ({ page }) => {
  // The sign-up page of Cognito is replaced by a blank one.
  await page.route(`${COGNITO.domain}/**`, (route) => route.fulfill({ body: 'sign up' }));
  await page.goto('/login');

  const signUp = page.waitForRequest(`${COGNITO.domain}/signup**`);
  await page.getByRole('button', { name: 'Register' }).click();
  const params = new URL((await signUp).url()).searchParams;

  expect(params.get('client_id')).toBe(COGNITO.clientId);
  expect(params.get('response_type')).toBe('code');
  expect(params.get('code_challenge_method')).toBe('S256');
  expect(params.get('redirect_uri')).toBe(new URL(test.info().project.use.baseURL!).origin);
});
