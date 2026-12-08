// Acceptance criteria of user story #42 (update my profile data), with a substitute for Cognito.
// The attributes of the user are kept by the backend of the tests (see e2e_server.py) instead of Cognito;
// what is checked is that the portal shows, saves and refuses data, and that the account area
// shows the name once the session is renewed.
import { Page, expect, test } from '@playwright/test';
import { fakeMetadata, fakeTokens, signIn } from '../auth';

const account = (page: Page) => page.getByRole('region', { name: 'Account area' });
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

async function openProfile(page: Page, email: string) {
  await fakeMetadata(page);
  await fakeTokens(page, email, 'interested');
  await signIn(page, email, 'interested', { refreshToken: 'e2e-refresh' });
  await page.goto('/');
  await account(page).getByRole('link', { name: 'Profile' }).click();
}

test('AC33: a researcher can open their profile', async ({ page }) => {
  await openProfile(page, 'ac33@uni.org');

  await expect(page).toHaveURL('/profile');
  await expect(field(page, 'Email')).toHaveValue('ac33@uni.org');
  await expect(field(page, 'Email')).not.toBeEditable();
  for (const label of ['First name', 'Last name', 'Position', 'University']) {
    await expect(field(page, label)).toBeEditable();
    await expect(field(page, label)).toHaveValue('');
  }
});

test('AC34: a researcher can save their data', async ({ page }) => {
  await openProfile(page, 'ac34@uni.org');

  await field(page, 'First name').fill('Ana');
  await field(page, 'Last name').fill('Pérez');
  await field(page, 'Position').fill('Lecturer');
  await field(page, 'University').fill('Universidad A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Your data were saved.');

  // Opening the profile again, with a fresh load of the page, shows the saved data.
  await page.goto('/profile');
  await expect(field(page, 'First name')).toHaveValue('Ana');
  await expect(field(page, 'Last name')).toHaveValue('Pérez');
  await expect(field(page, 'Position')).toHaveValue('Lecturer');
  await expect(field(page, 'University')).toHaveValue('Universidad A');
});

test('AC35: the account area shows the name', async ({ page }) => {
  await openProfile(page, 'ac35@uni.org');
  await expect(account(page).getByTestId('account-name')).toHaveCount(0);

  await field(page, 'First name').fill('Ana');
  await field(page, 'Last name').fill('Pérez');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  // Moving inside the portal: the session is not started again, so the name comes from the renewed one.
  await page.getByRole('link', { name: 'Experiment' }).click();
  await expect(account(page)).toContainText('Ana Pérez');
  await expect(account(page)).toContainText('ac35@uni.org');
  await expect(page.getByRole('link', { name: 'Log in' })).toHaveCount(0);
});

test('AC36: data that are too long are not saved', async ({ page }) => {
  await openProfile(page, 'ac36@uni.org');
  await field(page, 'First name').fill('Ana');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await field(page, 'First name').fill('x'.repeat(101));
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('alert')).toContainText('too long');
  await expect(page.getByRole('status')).toHaveCount(0);

  // The previous data are kept.
  await page.goto('/profile');
  await expect(field(page, 'First name')).toHaveValue('Ana');
});
