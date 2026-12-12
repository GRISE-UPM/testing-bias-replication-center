import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthConfig, AuthService } from './auth.service';
import { authGuard, onlyRolesGuard, roleGuard } from './auth.guard';
import { authInterceptor } from './auth.interceptor';

const COGNITO: AuthConfig = {
  mode: 'cognito',
  issuer: 'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_TEST',
  clientId: 'client123',
  domain: 'https://example.auth.us-east-1.amazoncognito.com',
};

describe('auth', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  async function init(cfg: AuthConfig | 'fail'): Promise<void> {
    const done = auth.init();
    const req = http.expectOne('/api/auth-config');
    if (cfg === 'fail') req.flush('x', { status: 503, statusText: 'Unavailable' });
    else req.flush(cfg);
    await done;
  }

  const runGuard = () =>
    TestBed.runInInjectionContext(() => authGuard({} as never, {} as never));

  describe('cognito mode', () => {
    beforeEach(() => init(COGNITO));

    it('starts signed out and shows the Cognito mode', () => {
      expect(auth.mode()).toBe('cognito');
      expect(auth.user()).toBeNull();
      expect(auth.accessToken()).toBeNull();
    });

    it('sends the access token as Bearer to /api only, never to other hosts', () => {
      (auth as unknown as { token: string }).token = 'abc.def.ghi';
      const client = TestBed.inject(HttpClient);

      client.get('/api/experiment').subscribe();
      expect(http.expectOne('/api/experiment').request.headers.get('Authorization')).toBe('Bearer abc.def.ghi');

      client.get('https://other.example/x').subscribe();
      expect(http.expectOne('https://other.example/x').request.headers.has('Authorization')).toBe(false);

      client.get('/api/auth-config').subscribe();
      expect(http.expectOne('/api/auth-config').request.headers.has('Authorization')).toBe(false);
    });

    it('ends the session when the API rejects the token', () => {
      const router = TestBed.inject(Router);
      const go = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
      (auth as unknown as { token: string }).token = 'abc.def.ghi';
      auth.user.set({ email: 'ana@uni.org', role: 'interested' });

      TestBed.inject(HttpClient).get('/api/experiment').subscribe({ error: () => undefined });
      http.expectOne('/api/experiment').flush('x', { status: 401, statusText: 'Unauthorized' });

      expect(auth.user()).toBeNull();
      expect(auth.accessToken()).toBeNull();
      expect(go).toHaveBeenCalledWith('/');
    });

    it('the role guard lets in only users with the role or a higher one', () => {
      const router = TestBed.inject(Router);
      const run = (min: 'organizer' | 'participant') =>
        TestBed.runInInjectionContext(() => roleGuard(min)({} as never, {} as never));
      expect(router.serializeUrl(run('organizer') as never)).toBe('/');
      auth.user.set({ email: 'ana@uni.org', role: 'interested' });
      expect(router.serializeUrl(run('organizer') as never)).toBe('/unauthorized');
      auth.user.set({ email: 'oscar@upm.es', role: 'organizer' });
      expect(run('organizer')).toBe(true);
      expect(run('participant')).toBe(true);
    });

    describe('after an approval', () => {
      const session = (groups: string[]) =>
        ({ access_token: 't', profile: { sub: 'a', email: 'a@uni.org', 'cognito:groups': groups } }) as never;
      const open = async (groups: string[], requests: { status: string }[] | 'fail') => {
        const manager = (auth as unknown as { manager: { signinSilent: () => Promise<unknown> } }).manager;
        const renew = vi.spyOn(manager, 'signinSilent').mockResolvedValue(null);
        (auth as unknown as { setSession: (u: never) => void }).setSession(session(groups));
        const mine = http.match('/api/participation-requests/mine');
        if (requests === 'fail') mine[0]?.flush('x', { status: 500, statusText: 'Error' });
        else mine[0]?.flush(requests);
        await Promise.resolve();
        await Promise.resolve();
        return renew;
      };

      it('renews the session once when an interested user has an approved request', async () => {
        expect(await open([], [{ status: 'approved' }])).toHaveBeenCalledTimes(1);
      });
      it('does not renew it while the request is pending or rejected', async () => {
        expect(await open([], [{ status: 'pending' }, { status: 'rejected' }])).not.toHaveBeenCalled();
      });
      it('does not ask anything of a user who already is a participant', async () => {
        expect(await open(['participant'], [])).not.toHaveBeenCalled();
      });
      it('checks again on each navigation while a request is pending, and renews once it is approved', async () => {
        const renew = await open([], [{ status: 'pending' }]);
        expect(renew).not.toHaveBeenCalled();

        const next = auth.renewIfApproved();
        http.expectOne('/api/participation-requests/mine').flush([{ status: 'approved' }]);
        await next;

        expect(renew).toHaveBeenCalledTimes(1);
      });
      it('stops checking when the user has no pending request', async () => {
        await open([], []);
        await auth.renewIfApproved();
        http.expectNone('/api/participation-requests/mine');
      });
      it('keeps the session when the requests cannot be loaded', async () => {
        const renew = await open([], 'fail');
        expect(renew).not.toHaveBeenCalled();
        expect(auth.user()?.role).toBe('interested');
      });
    });

    it('the guard of exact roles lets in only those roles, not the ones above them', () => {
      const router = TestBed.inject(Router);
      const run = () => TestBed.runInInjectionContext(() => onlyRolesGuard('interested')({} as never, {} as never));
      expect(router.serializeUrl(run() as never)).toBe('/');
      auth.user.set({ email: 'ana@uni.org', role: 'interested' });
      expect(run()).toBe(true);
      auth.user.set({ email: 'pau@uni.org', role: 'participant' });
      expect(router.serializeUrl(run() as never)).toBe('/unauthorized');
      auth.user.set({ email: 'oscar@upm.es', role: 'organizer' });
      expect(router.serializeUrl(run() as never)).toBe('/unauthorized');
    });

    it('guard sends visitors to the landing page and lets users through', () => {
      expect(TestBed.inject(Router).serializeUrl(runGuard() as never)).toBe('/');
      auth.user.set({ email: 'ana@uni.org', role: 'interested' });
      expect(runGuard()).toBe(true);
    });
  });

  it('falls back to signed-out when the backend has no sign-in configuration', async () => {
    await init('fail');
    expect(auth.mode()).toBe('off');
    expect(auth.user()).toBeNull();
  });
});
