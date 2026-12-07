import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SimplifiedDashboard } from './simplified-dashboard';

describe('SimplifiedDashboard', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SimplifiedDashboard],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  const open = async (flush: (r: ReturnType<HttpTestingController['expectOne']>) => void) => {
    const fixture = TestBed.createComponent(SimplifiedDashboard);
    flush(http.expectOne('/api/replications'));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };

  it('lists each replication with its responsible researcher, institution and number of subjects', async () => {
    const el = await open((r) =>
      r.flush([
        { responsible: 'R1', institution: 'A', subjects: 10 },
        { responsible: 'R2', institution: 'B', subjects: 5 },
      ]),
    );
    const rows = Array.from(el.querySelectorAll('[data-testid="replication"]')).map((tr) =>
      Array.from(tr.querySelectorAll('td')).map((td) => td.textContent?.trim()),
    );
    expect(rows).toEqual([
      ['R1', 'A', '10'],
      ['R2', 'B', '5'],
    ]);
  });

  it('shows no dashboard and no error when there are no replications', async () => {
    const el = await open((r) => r.flush([]));
    expect(el.querySelector('[data-testid="simplified-dashboard"]')).toBeNull();
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows no dashboard and no error when the list cannot be loaded', async () => {
    const el = await open((r) => r.flush('boom', { status: 500, statusText: 'Server Error' }));
    expect(el.querySelector('[data-testid="simplified-dashboard"]')).toBeNull();
    expect(el.querySelector('[role="alert"]')).toBeNull();
    expect(el.textContent).not.toContain('Loading replications');
  });
});
