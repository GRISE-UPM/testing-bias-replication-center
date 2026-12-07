import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** One row of the simplified dashboard: no materials, results or repository locations. */
export interface ReplicationSummary {
  responsible: string;
  institution: string;
  subjects: number;
}

@Injectable({ providedIn: 'root' })
export class ReplicationsService {
  private readonly http = inject(HttpClient);

  getReplications(): Observable<ReplicationSummary[]> {
    return this.http.get<ReplicationSummary[]>('/api/replications');
  }
}
