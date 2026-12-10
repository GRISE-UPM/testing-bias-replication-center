// Acceptance criteria of user story #36 (confirmation email with a drop-out link).
// Cognito and the sending of email are replaced (see e2e_server.py): a deleted account is one that the
// substitute no longer accepts, and the messages are read back from a test-only route.
import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { signIn } from '../auth';
import { resetAccounts, resetRequests } from '../data';
import { BACKEND_PORT } from '../environment';

const backend = `http://127.0.0.1:${BACKEND_PORT}`;

interface Sent {
  to: string;
  subject: string;
  body: string;
}

const outbox = async (request: APIRequestContext): Promise<Sent[]> => (await request.get(`${backend}/e2e/outbox`)).json();
const welcomes = async (request: APIRequestContext, email: string) =>
  (await outbox(request)).filter((m) => m.to === email && m.subject.includes('you are registered'));

/** The path and query of the drop-out link of a message, to open it in the portal of the tests. */
const linkOf = (m: Sent): string => {
  const url = new URL(m.body.match(/https?:\/\/\S+\/dropout\?\S+/)![0]);
  return url.pathname + url.search;
};

/** The account still exists when the (substitute of) Cognito accepts its token. */
const exists = async (request: APIRequestContext, email: string) =>
  (await request.get(`${backend}/api/participation-requests/mine`, { headers: { Authorization: `Bearer e2e:${email}:interested` } }))
    .status() === 200;

async function register(page: Page, email: string) {
  await signIn(page, email, 'interested');
  await page.goto('/');
}

test.beforeEach(async ({ request }) => {
  resetRequests([]);
  resetAccounts();
  await request.put(`${backend}/e2e/mail-failure?fail=false`);
  await request.delete(`${backend}/e2e/deleted`);
});

test('AC44: registering sends one email with a confirmation and a drop-out link', async ({ page, request }) => {
  await register(page, 'a@uni.org');

  await expect.poll(async () => (await welcomes(request, 'a@uni.org')).length).toBe(1);
  expect(linkOf((await welcomes(request, 'a@uni.org'))[0])).toContain('/dropout?email=a%40uni.org&token=');

  await page.goto('/experiment'); // more sessions of the same account send nothing more
  await page.reload();
  await expect(page.getByTestId('account-email')).toHaveText('a@uni.org');
  expect((await welcomes(request, 'a@uni.org')).length).toBe(1);
});

test('AC45: the drop-out link deletes the account', async ({ page, request, browser }) => {
  resetRequests([{ email: 'a@uni.org', message: 'hi' }]);
  await register(page, 'a@uni.org');
  await expect.poll(async () => (await welcomes(request, 'a@uni.org')).length).toBe(1);
  const link = linkOf((await welcomes(request, 'a@uni.org'))[0]);

  // Opening the link needs no login: it works in a browser of its own.
  const anonymous = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await anonymous.goto(link);

  await expect(anonymous.getByTestId('dropped-out')).toContainText('You have dropped out');
  expect(await exists(request, 'a@uni.org')).toBe(false);
  expect(await exists(request, 'b@uni.org')).toBe(true);

  // R can no longer log in with that account: the portal does not accept it and returns to the landing page.
  const again = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await signIn(again, 'a@uni.org', 'interested');
  await again.goto('/join');
  await expect(again.getByRole('link', { name: 'Log in' })).toBeVisible();
  await expect(again.getByTestId('account-email')).toHaveCount(0);
});

test('AC46: the link only affects its own account', async ({ page, request, browser }) => {
  await register(page, 'a@uni.org');
  const other = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  await register(other, 'b@uni.org');
  await expect.poll(async () => (await welcomes(request, 'a@uni.org')).length).toBe(1);
  await expect.poll(async () => (await welcomes(request, 'b@uni.org')).length).toBe(1);
  const linkA = new URL(linkOf((await welcomes(request, 'a@uni.org'))[0]), 'http://x');
  const linkB = new URL(linkOf((await welcomes(request, 'b@uni.org'))[0]), 'http://x');

  const visitor = await (await browser.newContext({ baseURL: test.info().project.use.baseURL })).newPage();
  const tokenA = linkA.searchParams.get('token')!;
  const tokenB = linkB.searchParams.get('token')!;
  const attempts = [
    `/dropout?email=a%40uni.org&token=${tokenA.slice(0, -3)}xyz`, // modified
    `/dropout?email=a%40uni.org&token=${encodeURIComponent(tokenB)}`, // the token of B on the link of A
    `/dropout?email=b%40uni.org&token=${encodeURIComponent(tokenA)}`, // the token of A on the link of B
  ];
  for (const attempt of attempts) {
    await visitor.goto(attempt);
    await expect(visitor.getByTestId('dropout-error')).toBeVisible();
    await expect(visitor.getByTestId('dropped-out')).toHaveCount(0);
  }

  expect(await exists(request, 'a@uni.org')).toBe(true);
  expect(await exists(request, 'b@uni.org')).toBe(true);
});
