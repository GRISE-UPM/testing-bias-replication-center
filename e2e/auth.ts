import { Page } from '@playwright/test';
import { BACKEND_PORT, COGNITO } from './environment';

export const ISSUER = `https://cognito-idp.${COGNITO.region}.amazonaws.com/${COGNITO.userPoolId}`;

/** Groups of Cognito that give each role; an interested researcher has none. */
export const groupsOf = (role: string): string[] => (role === 'interested' ? [] : [role]);

/** Substitute for the discovery document of Cognito, which the web application reads to renew or complete a session. */
export async function fakeMetadata(page: Page): Promise<void> {
  await page.route(`${ISSUER}/.well-known/openid-configuration`, (route) =>
    route.fulfill({
      json: {
        issuer: ISSUER,
        authorization_endpoint: `${COGNITO.domain}/oauth2/authorize`,
        token_endpoint: `${COGNITO.domain}/oauth2/token`,
      },
    }),
  );
}

const base64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

/**
 * Substitute for the token endpoint of Cognito: it answers a code or a refresh token with the tokens
 * of the given user. The ID token carries the groups of the role and the saved name, as the real one does.
 */
export async function fakeTokens(page: Page, email: string, role: string): Promise<void> {
  await page.route(`${COGNITO.domain}/oauth2/token`, async (route) => {
    const now = Math.floor(Date.now() / 1000);
    // The attributes of the user, as the backend of the tests keeps them (Cognito keeps them itself).
    const saved: { given_name?: string; family_name?: string } = await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/profile`, {
      headers: { Authorization: `Bearer e2e:${email}:${role}` },
    }).then((r) => (r.ok ? r.json() : {}));
    const idToken = [
      base64({ alg: 'none' }),
      base64({ iss: ISSUER, aud: COGNITO.clientId, sub: email, email, given_name: saved.given_name || undefined, family_name: saved.family_name || undefined, 'cognito:groups': groupsOf(role), iat: now, exp: now + 3600 }),
      '',
    ].join('.');
    return route.fulfill({
      json: {
        access_token: `e2e:${email}:${role}`,
        id_token: idToken,
        refresh_token: 'e2e-refresh',
        token_type: 'Bearer',
        expires_in: 3600,
      },
    });
  });
}

/**
 * Opens the browser session that the web application keeps after signing in with Cognito.
 * The Access Token is only understood by the backend of the end-to-end tests (`e2e_server.py`);
 * the user shown by the portal comes from the profile, as in the ID token of Cognito.
 * With `expiresIn` below one minute and a refresh token, the portal tries to renew the session at once.
 */
export async function signIn(
  page: Page,
  email: string,
  role: string,
  options: { expiresIn?: number; refreshToken?: string } = {},
): Promise<void> {
  const key = `oidc.user:${ISSUER}:${COGNITO.clientId}`;
  const session = {
    access_token: `e2e:${email}:${role}`,
    refresh_token: options.refreshToken,
    token_type: 'Bearer',
    scope: 'openid email profile',
    profile: { sub: email, email, 'cognito:groups': groupsOf(role) },
    expires_at: Math.floor(Date.now() / 1000) + (options.expiresIn ?? 3600),
  };
  // Stored once, from a page of the portal, so that logging out is not undone on the next load.
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(session)]);
}
