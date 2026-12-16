import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '@core/services/auth.service';

/** Protected pages: signed-out (or expired) users go to /login?returnUrl=<requested url>. */
export const authGuard: CanActivateFn & CanActivateChildFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true;
  auth.logout(); // drop an expired session
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** /login: an already signed-in user goes to the home page instead. */
export const guestGuard: CanActivateFn = () =>
  inject(AuthService).isAuthenticated() ? inject(Router).createUrlTree(['/']) : true;
