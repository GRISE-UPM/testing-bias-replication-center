import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { Profile } from './profile';

const EMPTY = { email: 'ana@uni.org', given_name: '', family_name: '', position: '', university: '' };
const SAVED = { email: 'ana@uni.org', given_name: 'Ana', family_name: 'Pérez', position: 'Lecturer', university: 'Universidad A' };

describe('Profile', () => {
  let http: HttpTestingController;
  let renew: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Profile],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    renew = vi.fn().mockResolvedValue(undefined);
    TestBed.inject(AuthService).renewSession = renew as never;
  });

  async function open(profile = EMPTY) {
    const fixture = TestBed.createComponent(Profile);
    http.expectOne('/api/profile').flush(profile);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const field = (el: HTMLElement, name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  const fill = (el: HTMLElement, values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) field(el, name).value = value;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
  };

  it('shows the email, which cannot be edited, and the four fields', async () => {
    const el = await open();
    const email = el.querySelector<HTMLInputElement>('[data-testid="email"]')!;
    expect(email.value).toBe('ana@uni.org');
    expect(email.readOnly).toBe(true);
    for (const name of ['given_name', 'family_name', 'position', 'university']) {
      expect(field(el, name).value).toBe('');
    }
  });

  it('shows the data that were saved', async () => {
    const el = await open(SAVED);
    expect(field(el, 'given_name').value).toBe('Ana');
    expect(field(el, 'university').value).toBe('Universidad A');
  });

  it('saves the data, confirms it and renews the session', async () => {
    const el = await open();
    fill(el, { given_name: 'Ana', family_name: 'Pérez', position: 'Lecturer', university: 'Universidad A' });
    const put = http.expectOne('/api/profile');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ given_name: 'Ana', family_name: 'Pérez', position: 'Lecturer', university: 'Universidad A' });
    put.flush(SAVED);
    await Promise.resolve();
    expect(renew).toHaveBeenCalled();
  });

  it('does not send values of more than 100 characters', async () => {
    const el = await open(SAVED);
    fill(el, { given_name: 'x'.repeat(101) });
    http.expectNone('/api/profile');
    await Promise.resolve();
    expect(renew).not.toHaveBeenCalled();
  });
});
