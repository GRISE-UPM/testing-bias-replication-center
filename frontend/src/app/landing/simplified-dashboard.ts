import { Component, inject, signal } from '@angular/core';
import { ReplicationsService, ReplicationSummary } from './replications.service';

/** Dashboard of interested researchers (#34): the list of replications. */
@Component({
  selector: 'app-simplified-dashboard',
  templateUrl: './simplified-dashboard.html',
  styleUrl: './simplified-dashboard.css',
})
export class SimplifiedDashboard {
  private readonly service = inject(ReplicationsService);

  protected readonly replications = signal<ReplicationSummary[] | null>(null);
  protected readonly failed = signal(false);

  constructor() {
    this.service.getReplications().subscribe({
      next: (list) => this.replications.set(list),
      error: () => this.failed.set(true),
    });
  }
}
