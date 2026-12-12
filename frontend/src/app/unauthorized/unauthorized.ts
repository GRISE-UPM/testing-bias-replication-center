import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Shown to a user who is logged in and opens a page that is reserved for another role (#47). */
@Component({
  selector: 'app-unauthorized',
  imports: [RouterLink],
  templateUrl: './unauthorized.html',
})
export class Unauthorized {}
