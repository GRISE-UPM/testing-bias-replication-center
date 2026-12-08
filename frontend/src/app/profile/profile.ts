import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { MAX_LENGTH, ProfileData, ProfileService } from './profile.service';

const FIELDS = ['given_name', 'family_name', 'position', 'university'] as const;
type Field = (typeof FIELDS)[number];

/** Where a registered researcher sees and changes their personal data (#42). */
@Component({
  selector: 'app-profile',
  templateUrl: './profile.html',
  styleUrl: './profile.css',
})
export class Profile {
  private readonly service = inject(ProfileService);
  private readonly auth = inject(AuthService);

  protected readonly maxLength = MAX_LENGTH;
  protected readonly email = signal('');
  protected readonly data = signal<ProfileData | null>(null);
  protected readonly tooLong = signal<Field[]>([]);
  protected readonly saved = signal(false);
  protected readonly error = signal('');

  constructor() {
    this.service.get().subscribe({
      next: (p) => {
        this.email.set(p.email);
        this.data.set({ given_name: p.given_name, family_name: p.family_name, position: p.position, university: p.university });
      },
      error: () => this.error.set('Your data could not be loaded.'),
    });
  }

  protected submit(values: ProfileData): void {
    this.saved.set(false);
    this.error.set('');
    const tooLong = FIELDS.filter((f) => values[f].length > MAX_LENGTH);
    this.tooLong.set([...tooLong]);
    // Nothing is sent, so the previous data are kept.
    if (tooLong.length) return;
    this.service.save(values).subscribe({
      next: (p) => {
        this.data.set({ given_name: p.given_name, family_name: p.family_name, position: p.position, university: p.university });
        this.saved.set(true);
        // The account area shows the new name once the session carries it, without logging in again.
        void this.auth.renewSession();
      },
      error: (e: HttpErrorResponse) =>
        e.status === 422
          ? this.tooLong.set([...FIELDS])
          : this.error.set('Your data could not be saved. Try again later.'),
    });
  }
}
