// Acceptance criteria of user stories #37 (email to the organizers when a researcher asks to join) and #46
// (confirmation to the researcher).
// The sending of email is replaced (see e2e_server.py): the messages are read back from a test-only route.
import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { signIn } from '../auth';
import { resetRequests } from '../data';
import { BACKEND_PORT } from '../environment';

const backend = `http://127.0.0.1:${BACKEND_PORT}`;

interface Sent {
  to: string;
  subject: string;
  body: string;
}

const setMail = (request: APIRequestContext, fail: boolean) =>
  request.put(`${backend}/e2e/mail-failure?fail=${fail}`);
const outbox = async (request: APIRequestContext): Promise<Sent[]> =>
  (await request.get(`${backend}/e2e/outbox`)).json();
const toOrganizers = async (request: APIRequestContext) =>
  (await outbox(request)).filter((m) => m.to !== 'r@uni.org');

async function askToJoin(page: Page) {
  await signIn(page, 'r@uni.org', 'interested');
  await page.goto('/join');
  await page.getByRole('textbox').fill('I teach software testing');
  await page.getByRole('button', { name: 'Send request' }).click();
}

test.beforeEach(async ({ request }) => {
  resetRequests([]);
  await setMail(request, false);
});
test.afterEach(async ({ request }) => {
  resetRequests([]);
  await setMail(request, false);
});

test('AC37: each organizer receives one email when a researcher asks to join', async ({ page, request }) => {
  await askToJoin(page);
  await expect(page.getByTestId('my-request')).toContainText('pending');

  await expect.poll(async () => (await toOrganizers(request)).map((m) => m.to).sort()).toEqual([
    'o1@upm.es',
    'o2@upm.es',
  ]);
});

test('AC38: the email shows the email of the researcher and links to the pending requests', async ({
  page,
  request,
}) => {
  await askToJoin(page);

  await expect.poll(async () => (await toOrganizers(request)).length).toBe(2);
  const [first] = await toOrganizers(request);
  expect(first.body).toContain('r@uni.org');
  expect(first.body).toMatch(/https?:\/\/\S+\/requests/);
});

test('AC39: if the email cannot be sent, the request is pending and the researcher sees the same confirmation', async ({
  page,
  request,
  browser,
}) => {
  await setMail(request, true);
  await askToJoin(page);

  await expect(page.getByTestId('my-request')).toHaveCount(1);
  await expect(page.getByTestId('my-request')).toContainText('pending');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await outbox(request)).toEqual([]);

  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const organizer = await context.newPage();
  await signIn(organizer, 'oscar@upm.es', 'organizer');
  await organizer.goto('/requests');
  await expect(organizer.getByTestId('request').filter({ hasText: 'r@uni.org' })).toBeVisible();
});

test('AC40: the researcher receives one confirmation at the email of their identity', async ({ page, request }) => {
  await askToJoin(page);

  await expect.poll(async () => (await outbox(request)).filter((m) => m.to === 'r@uni.org').length).toBe(1);
  const mine = (await outbox(request)).find((m) => m.to === 'r@uni.org')!;
  expect(mine.body).toContain('received');
});

test('AC41: a failed email does not lose the request', async ({ page, request }) => {
  await setMail(request, true);
  await askToJoin(page);

  await expect(page.getByTestId('my-request')).toContainText('pending');
  expect(await outbox(request)).toEqual([]);
});
