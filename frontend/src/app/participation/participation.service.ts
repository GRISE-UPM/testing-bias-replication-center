import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

export interface JoinRequest {
  id: number;
  email: string;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  decided_by: string | null;
}

@Injectable({ providedIn: 'root' })
export class ParticipationService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/participation-requests';

  /** An interested researcher asks to join the project (#7). */
  create(message: string): Observable<JoinRequest> {
    return this.http.post<JoinRequest>(this.base, { message });
  }
  /** The requests of the current user (any logged-in user). */
  mine(): Observable<JoinRequest[]> {
    return this.http.get<JoinRequest[]>(`${this.base}/mine`);
  }
  /** The requests waiting for a decision (organizers only). */
  pending(): Observable<JoinRequest[]> {
    return this.http.get<JoinRequest[]>(`${this.base}?status=pending`);
  }
  decide(id: number, approve: boolean): Observable<JoinRequest> {
    return this.http.post<JoinRequest>(`${this.base}/${id}/decision`, { approve });
  }
}
