import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class AccountService {
  private readonly http = inject(HttpClient);

  /** Tells the portal that a session started, so that a new account is sent the confirmation (#36). */
  welcome(): Observable<{ status: string }> {
    return this.http.post<{ status: string }>('/api/account/welcome', {});
  }
  /** Deletes the account of a drop-out link. It needs no login: the token of the link is the proof. */
  dropOut(email: string, token: string): Observable<void> {
    return this.http.post<void>('/api/account/dropout', { email, token });
  }
}
