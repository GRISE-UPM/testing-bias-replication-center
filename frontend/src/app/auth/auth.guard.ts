import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, ROLE_RANK, Role } from './auth.service';

/** Where a user goes when the page is reserved for another role (#47). */
export const UNAUTHORIZED = '/unauthorized';

/** Allows only authenticated users; visitors are taken to the landing page, which shows the basic dashboard. */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.user() ? true : inject(Router).createUrlTree(['/']);
};

/**
 * Allows users with at least the given role. Visitors are taken to the landing page; a user who is logged in
 * but whose role is lower sees the not-authorized page.
 */
export const roleGuard =
  (minimum: Role): CanActivateFn =>
  () => {
    const user = inject(AuthService).user();
    const router = inject(Router);
    if (!user) return router.createUrlTree(['/']);
    return ROLE_RANK[user.role] >= ROLE_RANK[minimum] ? true : router.createUrlTree([UNAUTHORIZED]);
  };

/**
 * Allows only users with exactly one of the given roles, for pages that belong to a role and not to the ones above
 * it (the participation page is for interested researchers, not for participants or organizers).
 */
export const onlyRolesGuard =
  (...roles: Role[]): CanActivateFn =>
  () => {
    const user = inject(AuthService).user();
    const router = inject(Router);
    if (!user) return router.createUrlTree(['/']);
    return roles.includes(user.role) ? true : router.createUrlTree([UNAUTHORIZED]);
  };
