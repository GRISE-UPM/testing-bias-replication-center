import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Unauthorized } from './unauthorized';

describe('Unauthorized', () => {
  it('says that the page is not for the user and offers a way back to the landing page', async () => {
    await TestBed.configureTestingModule({ imports: [Unauthorized], providers: [provideRouter([])] }).compileComponents();
    const fixture = TestBed.createComponent(Unauthorized);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="unauthorized"]')?.textContent).toContain('not available');
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/');
  });
});
