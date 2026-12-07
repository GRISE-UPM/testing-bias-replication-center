import { Component, inject, signal } from '@angular/core';
import { JoinRequest, ParticipationService } from './participation.service';

/** What happened to the participation requests of the current user. The form to ask arrives with #7. */
@Component({
  selector: 'app-join',
  templateUrl: './join.html',
  styleUrl: './participation.css',
})
export class Join {
  private readonly service = inject(ParticipationService);
  protected readonly requests = signal<JoinRequest[] | null>(null);

  constructor() {
    this.service.mine().subscribe({
      next: (r) => this.requests.set(r),
      error: () => this.requests.set([]),
    });
  }
}
