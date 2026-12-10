import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { AccountService } from './account.service';

/** Where the drop-out link of the confirmation email leads (#36). It deletes the account and says so. */
@Component({
  selector: 'app-dropout',
  imports: [RouterLink],
  templateUrl: './dropout.html',
  styleUrl: '../participation/participation.css',
})
export class Dropout {
  private readonly auth = inject(AuthService);

  protected readonly state = signal<'working' | 'done' | 'error'>('working');
  protected readonly message = signal('');

  constructor() {
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    const email = query.get('email') ?? '';
    const token = query.get('token') ?? '';
    if (!email || !token) {
      this.fail('This link is not valid or has expired.');
      return;
    }
    inject(AccountService)
      .dropOut(email, token)
      .subscribe({
        next: () => {
          this.auth.forgetSession(); // a session of the deleted account is of no use
          this.state.set('done');
        },
        error: (e: HttpErrorResponse) =>
          this.fail(e.error?.detail ?? 'The account could not be deleted. Try the link again later.'),
      });
  }

  private fail(text: string): void {
    this.message.set(text);
    this.state.set('error');
  }
}
