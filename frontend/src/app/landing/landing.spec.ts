import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Landing } from './landing';

describe('Landing', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Landing],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  const text = (el: HTMLElement, id: string) =>
    el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  it('shows the three figures of the simplified dashboard', async () => {
    const fixture = TestBed.createComponent(Landing);
    http.expectOne('/api/stats').flush({ experiments: 3, subjects: 72, institutions: 3 });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(text(el, 'experiments')).toBe('3');
    expect(text(el, 'subjects')).toBe('72');
    expect(text(el, 'institutions')).toBe('3');
  });

  it('shows no dashboard when there are no replications', async () => {
    const fixture = TestBed.createComponent(Landing);
    http.expectOne('/api/stats').flush({ experiments: 0, subjects: 0, institutions: 0 });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="dashboard"]')).toBeNull();
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows no dashboard and no error when the figures cannot be loaded', async () => {
    const fixture = TestBed.createComponent(Landing);
    http.expectOne('/api/stats').flush('boom', { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="dashboard"]')).toBeNull();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).not.toContain('Loading project figures');
  });

  it('does not require authentication to request the figures', () => {
    TestBed.createComponent(Landing);
    const req = http.expectOne('/api/stats');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ experiments: 0, subjects: 0, institutions: 0 });
  });
});
