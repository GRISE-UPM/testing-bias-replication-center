import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { JoinRequest, ParticipationService } from './participation.service';

/** Where an interested researcher asks to join the project (#7) and sees what happened to the requests (#4). */
@Component({
  selector: 'app-join',
  templateUrl: './join.html',
  styleUrl: './participation.css',
})
export class Join {
  private readonly service = inject(ParticipationService);

  protected readonly requests = signal<JoinRequest[] | null>(null);
  protected readonly error = signal('');

  constructor() {
    this.refresh();
  }

  private refresh(): void {
    this.service.mine().subscribe({
      next: (r) => this.requests.set(r),
      error: () => this.requests.set([]),
    });
  }

  /** A pending or approved request stops the researcher from asking again; a rejected one does not. */
  protected open(): boolean {
    return (this.requests() ?? []).some((r) => r.status === 'pending' || r.status === 'approved');
  }

  protected submit(message: string): void {
    this.error.set('');
    this.service.create(message).subscribe({
      next: () => this.refresh(),
      error: (e: HttpErrorResponse) => this.error.set(e.error?.detail ?? 'The request could not be sent.'),
    });
  }
}
