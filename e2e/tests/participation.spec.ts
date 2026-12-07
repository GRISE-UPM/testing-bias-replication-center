// Acceptance criteria of user story #4 (validate participation requests), with a substitute for Cognito.
// Assigning the role in Cognito is also replaced (see e2e_server.py); what is checked is that the portal
// asks for it and that the researcher sees the new role once the session is renewed.
import { Browser, Page, expect, test } from '@playwright/test';
import { fakeMetadata, fakeTokens, signIn } from '../auth';
import { resetRequests } from '../data';

const account = (page: Page) => page.getByRole('region', { name: 'Account area' });
const requestOf = (page: Page, email: string) =>
  page.getByTestId('request').filter({ hasText: email });

/** An organizer in a browser of their own, with the page of the requests open. */
async function organizerOnRequests(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await signIn(page, 'oscar@upm.es', 'organizer');
  await page.goto('/');
  await page.getByRole('link', { name: 'Requests' }).click();
  return page;
}

test.afterEach(() => resetRequests([]));

test('AC15: an organizer sees the pending requests from the menu', async ({ page }) => {
  resetRequests([
    { email: 'ana@uni.org', message: 'Please let me in' },
    { email: 'bea@uni.org', message: 'Hello' },
    { email: 'carl@uni.org', message: 'Already decided', status: 'approved' },
  ]);
  await signIn(page, 'oscar@upm.es', 'organizer');
  await page.goto('/');

  await page.getByRole('link', { name: 'Requests' }).click();

  await expect(page.getByTestId('request')).toHaveCount(2);
  await expect(requestOf(page, 'ana@uni.org')).toContainText('Please let me in');
  await expect(requestOf(page, 'bea@uni.org')).toContainText('Hello');
  await expect(page.getByText('carl@uni.org')).toHaveCount(0);
});

async function approvedWhileLoggedIn(page: Page, browser: Browser): Promise<void> {
  resetRequests([{ email: 'ana@uni.org', message: 'hi' }]);
  await fakeMetadata(page);
  await fakeTokens(page, 'ana@uni.org', 'participant'); // what Cognito issues once the group is assigned
  await signIn(page, 'ana@uni.org', 'interested', { refreshToken: 'e2e-refresh' });
  await page.goto('/');
  await expect(account(page)).toContainText('interested');

  const organizer = await organizerOnRequests(browser);
  await requestOf(organizer, 'ana@uni.org').getByRole('button', { name: 'Approve' }).click();
  await expect(organizer.getByTestId('request')).toHaveCount(0);
}

test('AC16: approving a request makes the researcher a participant', async ({ page, browser }) => {
  await approvedWhileLoggedIn(page, browser);

  // The researcher does not log in again: moving to another page of the portal renews the session.
  await page.getByRole('link', { name: 'Participation' }).click();

  await expect(account(page)).toContainText('participant');
  await expect(account(page)).not.toContainText('interested');
});

test('AC16: the new role is also shown when the page is reloaded', async ({ page, browser }) => {
  await approvedWhileLoggedIn(page, browser);

  await page.reload();

  await expect(account(page)).toContainText('participant');
});

test('AC17: rejecting a request leaves the researcher as interested', async ({ page, browser }) => {
  resetRequests([{ email: 'ana@uni.org', message: 'hi' }]);
  await signIn(page, 'ana@uni.org', 'interested', { refreshToken: 'e2e-refresh' });

  const organizer = await organizerOnRequests(browser);
  await requestOf(organizer, 'ana@uni.org').getByRole('button', { name: 'Reject' }).click();
  await expect(organizer.getByTestId('request')).toHaveCount(0);

  await page.goto('/join');
  await expect(account(page)).toContainText('interested');
  await expect(page.getByTestId('my-requests')).toContainText('rejected');
});

for (const role of ['interested', 'participant']) {
  test(`AC18: ${role} researchers cannot validate requests`, async ({ page }) => {
    resetRequests([{ email: 'bea@uni.org', message: 'hi' }]);
    await signIn(page, 'ana@uni.org', role);
    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Requests' })).toHaveCount(0);
    await page.goto('/requests');
    await expect(page).toHaveURL('/');

    const api = await page.request.get('/api/participation-requests', {
      headers: { Authorization: `Bearer e2e:ana@uni.org:${role}` },
    });
    expect(api.status()).toBe(403);
    const decision = await page.request.post('/api/participation-requests/1/decision', {
      headers: { Authorization: `Bearer e2e:ana@uni.org:${role}` },
      data: { approve: true },
    });
    expect(decision.status()).toBe(403);
  });
}
