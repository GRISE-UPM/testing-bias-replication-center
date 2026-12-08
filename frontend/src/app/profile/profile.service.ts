import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Personal data of a researcher (#42), kept as attributes of the user in Amazon Cognito. */
export interface ProfileData {
  given_name: string;
  family_name: string;
  position: string;
  university: string;
}
export interface ProfileOut extends ProfileData {
  email: string;
}
export const MAX_LENGTH = 100;

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);

  get(): Observable<ProfileOut> {
    return this.http.get<ProfileOut>('/api/profile');
  }
  save(data: ProfileData): Observable<ProfileOut> {
    return this.http.put<ProfileOut>('/api/profile', data);
  }
}
