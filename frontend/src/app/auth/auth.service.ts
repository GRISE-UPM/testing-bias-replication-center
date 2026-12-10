import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AccountService } from '../account/account.service';
import { User as OidcUser, UserManager, UserManagerSettings, WebStorageStateStore } from 'oidc-client-ts';

export type Role = 'interested' | 'participant' | 'organizer';
export const ROLE_RANK: Record<Role, number> = { interested: 1, participant: 2, organizer: 3 };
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
 * Components depend only on `user()`, built from the ID token (email and Cognito groups). The role
 * is only used to choose what to show: the API checks the groups of the Access Token on every request.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly account = inject(AccountService);
  private welcomedFor = '';
  private config: AuthConfig = { mode: 'off' };
  private manager: UserManager | null = null;
  private token: string | null = null;
  private approvalChecked = false;
  private hasPendingRequest = false;
  private lastRenewal = 0;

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
    // Also runs after a silent renewal: the new ID token carries the current groups.
    this.manager.events.addUserLoaded((u) => this.setSession(u));
    this.manager.events.addAccessTokenExpired(() => this.endSession());
    // The session can no longer be renewed, e.g. Cognito has disabled the user.
    this.manager.events.addSilentRenewError(() => this.endSession());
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
        this.setSession(oidcUser);
      }
    } catch {
      this.clearSession(); // invalid callback or backend refusal: stay signed out
    }
  }

  /** Remembers the Access Token and the user described by the ID token. */
  private setSession(u: OidcUser): void {
    const groups = (u.profile['cognito:groups'] as string[] | undefined) ?? [];
    const role: Role = groups.includes('organizer') ? 'organizer' : groups.includes('participant') ? 'participant' : 'interested';
    this.token = u.access_token;
    this.user.set({ email: u.profile.email ?? u.profile.sub, role });
    this.welcome();
    void this.renewIfApproved();
  }

  /**
   * Tells the portal that this account has a session, once per account and page load: the first time it
   * happens the portal sends the confirmation with the drop-out link (#36). A failure is not shown.
   */
  private welcome(): void {
    const email = this.user()?.email;
    if (!email || email === this.welcomedFor) return;
    this.welcomedFor = email;
    this.account.welcome().subscribe({ error: () => (this.welcomedFor = '') });
  }

  /**
   * An organizer may have approved the request of this user (#4). The new group reaches the portal only
   * in a renewed token, so the session is renewed when there is an approval: when the page loads and
   * on each navigation while the user has a pending request. It is not tried more than once a minute.
   */
  async renewIfApproved(): Promise<void> {
    if (this.user()?.role !== 'interested' || !this.manager) return;
    if (this.approvalChecked && !this.hasPendingRequest) return;
    this.approvalChecked = true;
    try {
      const mine = await firstValueFrom(this.http.get<{ status: string }[]>('/api/participation-requests/mine'));
      this.hasPendingRequest = mine.some((r) => r.status === 'pending');
      if (mine.some((r) => r.status === 'approved') && Date.now() - this.lastRenewal > 60_000) {
        this.lastRenewal = Date.now();
        await this.manager.signinSilent();
      }
    } catch {
      // The session stays as it is; the next login brings the new role.
    }
  }

  /**
   * Ends a session that Cognito no longer accepts (renewal refused, token expired) or that the API
   * has rejected: the user goes back to the landing page as a plain researcher.
   */
  endSession(): void {
    if (!this.user()) return;
    this.clearSession();
    void this.manager?.removeUser();
    void this.router.navigateByUrl('/');
  }

  /** Forgets the session without leaving the page: its account was deleted (#36). */
  forgetSession(): void {
    if (!this.user()) return;
    this.clearSession();
    void this.manager?.removeUser();
  }

  private clearSession(): void {
    this.token = null;
    this.user.set(null);
  }
}
