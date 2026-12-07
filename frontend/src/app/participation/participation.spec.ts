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
    it('shows the status of the requests of the user', async () => {
      const fixture = TestBed.createComponent(Join);
      http.expectOne('/api/participation-requests/mine').flush([{ ...REQUEST, status: 'rejected' }]);
      await fixture.whenStable();
      fixture.detectChanges();
      const status = (fixture.nativeElement as HTMLElement).querySelector('.status');
      expect(status?.textContent?.trim()).toBe('rejected');
    });

    it('says so when the user has not asked to join', async () => {
      const fixture = TestBed.createComponent(Join);
      http.expectOne('/api/participation-requests/mine').flush([]);
      await fixture.whenStable();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('You have not asked');
    });
  });
});
