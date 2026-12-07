// Acceptance criteria of user story #24 (register in the portal): the account area.
// Logging in is done with a substitute for Cognito (see signIn), so only the portal is checked.
import { expect, test } from '@playwright/test';
import { fakeMetadata, signIn } from '../auth';
import { INITIAL, publishExperiment, resetData } from '../data';
import { COGNITO } from '../environment';

test.beforeAll(() => publishExperiment());

test('AC14: a logged-in researcher sees the account area', async ({ page }) => {
  await signIn(page, 'ana@uni.org', 'interested');

  // The area is shown on every page of the portal.
  for (const path of ['/', '/experiment']) {
    await page.goto(path);
    const area = page.getByRole('region', { name: 'Account area' });
    await expect(area).toContainText('ana@uni.org');
    await expect(area).toContainText('interested');
    await expect(area.getByRole('link', { name: 'Log out' })).toBeVisible();

    // At the top right of the page.
    const box = (await area.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(box.x + box.width / 2).toBeGreaterThan(width / 2);
    expect(box.y).toBeLessThan(120);
  }
});

test('AC19: a revoked session returns the researcher to the basic dashboard', async ({ page }) => {
  resetData(INITIAL);
  await fakeMetadata(page);
  // Cognito refuses to renew the session, as it does for a user that has been disabled.
  await page.route(`${COGNITO.domain}/oauth2/token`, (route) =>
    route.fulfill({ status: 400, json: { error: 'invalid_grant' } }),
  );
  await signIn(page, 'ana@uni.org', 'interested', { expiresIn: 30, refreshToken: 'revoked' });

  // The token is about to expire, so the portal tries to renew it as soon as it loads.
  await page.goto('/experiment');

  await expect(page).toHaveURL('/');
  await expect(page.getByTestId('dashboard')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Account area' })).toHaveCount(0);
});

test.afterAll(() => resetData([]));

test('AC21: logging out returns the researcher to the basic dashboard', async ({ page }) => {
  resetData(INITIAL);
  // The sign-out page of Cognito sends the browser back to the portal, as the real one does.
  await page.route(`${COGNITO.domain}/logout**`, (route) =>
    route.fulfill({ status: 302, headers: { location: new URL(page.url()).origin } }),
  );
  await signIn(page, 'ana@uni.org', 'interested');
  await page.goto('/experiment');

  await page.getByRole('region', { name: 'Account area' }).getByRole('link', { name: 'Log out' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByTestId('dashboard')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Account area' })).toHaveCount(0);
});
