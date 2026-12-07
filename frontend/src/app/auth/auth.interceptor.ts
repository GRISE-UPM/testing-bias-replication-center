import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Sends the Access Token to our own API, never to other hosts. A 401 answer to a signed-in user
 * means that the token is no longer accepted (for example the user was disabled in Cognito).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api') || req.url === '/api/auth-config') return next(req);
  const auth = inject(AuthService);
  const token = auth.accessToken();
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((e: unknown) => {
      if (token && e instanceof HttpErrorResponse && e.status === 401) auth.endSession();
      return throwError(() => e);
    }),
  );
};
