import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Join } from './join';
import { Requests } from './requests';

const REQUEST = { id: 1, email: 'ana@uni.org', message: 'hi', status: 'pending', decided_by: null };

describe('participation', () => {
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Requests, Join],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  describe('Requests', () => {
    it('lists each pending request with the email and the message', async () => {
      const fixture = TestBed.createComponent(Requests);
      http.expectOne('/api/participation-requests?status=pending').flush([REQUEST]);
      await fixture.whenStable();
      fixture.detectChanges();
      const row = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="request"]');
      expect(row?.textContent).toContain('ana@uni.org');
      expect(row?.textContent).toContain('hi');
    });

    it('sends the decision and loads the list again', async () => {
      const fixture = TestBed.createComponent(Requests);
      http.expectOne('/api/participation-requests?status=pending').flush([REQUEST]);
      await fixture.whenStable();
      fixture.detectChanges();

      (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
      const post = http.expectOne('/api/participation-requests/1/decision');
      expect(post.request.body).toEqual({ approve: true });
      post.flush({ ...REQUEST, status: 'approved' });
      http.expectOne('/api/participation-requests?status=pending').flush([]);
      await fixture.whenStable();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="request"]')).toBeNull();
    });

    it('shows an error when the requests cannot be loaded', async () => {
      const fixture = TestBed.createComponent(Requests);
      http.expectOne('/api/participation-requests?status=pending').flush('x', { status: 500, statusText: 'Error' });
      await fixture.whenStable();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')).not.toBeNull();
    });
  });

  describe('Join', () => {
    const open = async (mine: unknown[]) => {
      const fixture = TestBed.createComponent(Join);
      http.expectOne('/api/participation-requests/mine').flush(mine);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture;
    };
    const el = (f: { nativeElement: unknown }) => f.nativeElement as HTMLElement;

    it('offers the form to someone who has not asked', async () => {
      const f = await open([]);
      expect(el(f).querySelector('form')).not.toBeNull();
      expect(el(f).textContent).not.toContain('You have not asked');
    });

    it('shows the status and no form while a request is pending', async () => {
      const f = await open([REQUEST]);
      expect(el(f).querySelector('.status')?.textContent?.trim()).toBe('pending');
      expect(el(f).querySelector('form')).toBeNull();
    });

    it('offers the form again after a rejection and keeps showing the rejected request', async () => {
      const f = await open([{ ...REQUEST, status: 'rejected' }]);
      expect(el(f).querySelector('.status')?.textContent?.trim()).toBe('rejected');
      expect(el(f).querySelector('form')).not.toBeNull();
    });

    it('sends the message and shows the new request', async () => {
      const f = await open([]);
      el(f).querySelector('textarea')!.value = 'let me in';
      el(f).querySelector('form')!.dispatchEvent(new Event('submit'));
      const post = http.expectOne('/api/participation-requests');
      expect(post.request.body).toEqual({ message: 'let me in' });
      post.flush(REQUEST);
      http.expectOne('/api/participation-requests/mine').flush([REQUEST]);
      await f.whenStable();
      f.detectChanges();
      expect(el(f).querySelector('.status')?.textContent?.trim()).toBe('pending');
      expect(el(f).querySelector('form')).toBeNull();
    });

    it('shows why the request was refused', async () => {
      const f = await open([]);
      el(f).querySelector('form')!.dispatchEvent(new Event('submit'));
      http.expectOne('/api/participation-requests').flush({ detail: 'You already have a pending request' }, { status: 409, statusText: 'Conflict' });
      await f.whenStable();
      f.detectChanges();
      expect(el(f).querySelector('[role="alert"]')?.textContent).toContain('already have a pending request');
    });
  });
});
