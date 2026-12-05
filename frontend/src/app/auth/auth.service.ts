import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { User as OidcUser, UserManager, UserManagerSettings, WebStorageStateStore } from 'oidc-client-ts';

export type Role = 'interested' | 'participant' | 'organizer';
export interface SessionUser {
  email: string;
  role: Role;
}
/** How the backend wants users to sign in (GET /api/auth-config). */
export type AuthConfig =
  | { mode: 'off' }
  | { mode: 'cognito'; issuer: string; clientId: string; domain: string };

/**
 * Current session. The user signs in at the Amazon Cognito Hosted UI (authorization code + PKCE,
 * decision D6) and the Access Token is sent to the API as a Bearer token.
 * Components depend only on `user()`; the role always comes from the backend (`/api/me`).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private config: AuthConfig = { mode: 'off' };
  private manager: UserManager | null = null;
  private token: string | null = null;

  readonly mode = signal<AuthConfig['mode']>('off');
  readonly user = signal<SessionUser | null>(null);

  /** Runs before the first navigation: reads the sign-in mode and restores or completes the session. */
  async init(): Promise<void> {
    try {
      this.config = await firstValueFrom(this.http.get<AuthConfig>('/api/auth-config'));
    } catch {
      this.config = { mode: 'off' };
    }
    this.mode.set(this.config.mode);
    if (this.config.mode === 'cognito') {
      await this.initCognito(this.config);
    }
  }

  /** Access Token for the API, or null when nobody is signed in. */
  accessToken(): string | null {
    return this.token;
  }

  /** Redirects to the Cognito Hosted UI. */
  login(): Promise<void> {
    return this.manager ? this.manager.signinRedirect() : Promise.resolve();
  }

  /**
   * Redirects to the sign-up page of the Cognito Hosted UI (#24). After registering, Cognito
   * returns to the portal like after logging in, so the same callback completes the session.
   */
  register(): Promise<void> {
    if (this.config.mode !== 'cognito') return Promise.resolve();
    const { issuer, domain } = this.config;
    const signUp = new UserManager({
      ...this.settings(this.config),
      metadata: { issuer, authorization_endpoint: `${domain}/signup` },
    });
    return signUp.signinRedirect();
  }

  logout(): void {
    this.clearSession();
    if (this.manager && this.config.mode === 'cognito') {
      const { clientId, domain } = this.config;
      void this.manager.removeUser().finally(() => {
        const back = encodeURIComponent(window.location.origin);
        window.location.assign(`${domain}/logout?client_id=${clientId}&logout_uri=${back}`);
      });
    }
  }

  /** Client settings shared by logging in and registering. */
  private settings(c: Extract<AuthConfig, { mode: 'cognito' }>): UserManagerSettings {
    return {
      authority: c.issuer,
      client_id: c.clientId,
      redirect_uri: window.location.origin, // must equal the callback URL registered in the App Client (no trailing slash)
      response_type: 'code',
      scope: 'openid email profile',
      userStore: new WebStorageStateStore({ store: window.localStorage }),
      automaticSilentRenew: true,
    };
  }

  private async initCognito(c: Extract<AuthConfig, { mode: 'cognito' }>): Promise<void> {
    this.manager = new UserManager(this.settings(c));
    this.manager.events.addUserLoaded((u) => {
      this.token = u.access_token;
    });
    this.manager.events.addAccessTokenExpired(() => this.clearSession());
    this.manager.events.addUserUnloaded(() => this.clearSession());
    try {
      let oidcUser: OidcUser | null | undefined;
      const params = new URLSearchParams(window.location.search);
      if (params.has('code') && params.has('state')) {
        oidcUser = await this.manager.signinCallback();
        window.history.replaceState(null, '', '/experiment');
      } else {
        oidcUser = await this.manager.getUser();
      }
      if (oidcUser && !oidcUser.expired) {
        this.token = oidcUser.access_token;
        this.user.set(await firstValueFrom(this.http.get<SessionUser>('/api/me')));
      }
    } catch {
      this.clearSession(); // invalid callback or backend refusal: stay signed out
    }
  }

  private clearSession(): void {
    this.token = null;
    this.user.set(null);
  }
}
