import { Page } from '@playwright/test';
import { COGNITO } from './environment';

/**
 * Opens the browser session that the web application keeps after signing in with Cognito.
 * The token is only understood by the backend of the end-to-end tests (`e2e_server.py`).
 */
export async function signIn(page: Page, email: string, role: string): Promise<void> {
  const issuer = `https://cognito-idp.${COGNITO.region}.amazonaws.com/${COGNITO.userPoolId}`;
  const key = `oidc.user:${issuer}:${COGNITO.clientId}`;
  const session = {
    access_token: `e2e:${email}:${role}`,
    token_type: 'Bearer',
    scope: 'openid email profile',
    profile: { sub: email },
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  };
  // Stored once, from a page of the portal, so that logging out is not undone on the next load.
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(session)]);
}
