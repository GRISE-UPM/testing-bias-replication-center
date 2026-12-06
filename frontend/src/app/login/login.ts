import { Component, inject } from '@angular/core';
import { AuthService } from '../auth/auth.service';

@Component({
  selector: 'app-login',
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  protected readonly auth = inject(AuthService);

  protected register(): void {
    void this.auth.register();
  }

  protected signIn(): void {
    void this.auth.login();
  }
}
