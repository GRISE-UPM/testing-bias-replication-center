import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors, HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthConfig, AuthService } from './auth.service';
import { authGuard } from './auth.guard';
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

    it('guard sends visitors to the login page and lets users through', () => {
      expect(TestBed.inject(Router).serializeUrl(runGuard() as never)).toBe('/login');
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
