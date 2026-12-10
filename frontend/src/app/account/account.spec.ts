import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Dropout } from './dropout';

describe('Dropout', () => {
  let http: HttpTestingController;

  function open(params: Record<string, string>) {
    TestBed.configureTestingModule({
      imports: [Dropout],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    return TestBed.createComponent(Dropout);
  }
  const text = (f: { nativeElement: HTMLElement }) => f.nativeElement.textContent ?? '';

  it('sends the email and the token of the link and says that the person dropped out', async () => {
    const fixture = open({ email: 'a@uni.org', token: 't.s' });
    const req = http.expectOne('/api/account/dropout');
    expect(req.request.body).toEqual({ email: 'a@uni.org', token: 't.s' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text(fixture)).toContain('You have dropped out');
  });

  it('shows the error of the portal when the link is refused', async () => {
    const fixture = open({ email: 'a@uni.org', token: 'bad' });
    http.expectOne('/api/account/dropout').flush({ detail: 'This link is not valid or has expired' }, { status: 400, statusText: 'Bad Request' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text(fixture)).toContain('not valid or has expired');
    expect(text(fixture)).not.toContain('You have dropped out');
  });

  it('does not call the portal when the link lacks its token', async () => {
    const fixture = open({ email: 'a@uni.org' });
    http.expectNone('/api/account/dropout');
    fixture.detectChanges();
    expect(text(fixture)).toContain('not valid');
  });

  it('shows a generic error when the portal cannot be reached', async () => {
    const fixture = open({ email: 'a@uni.org', token: 't.s' });
    http.expectOne('/api/account/dropout').flush('x', { status: 502, statusText: 'Bad Gateway' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text(fixture)).toContain('could not be deleted');
  });
});
