import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import { authGuard, guestGuard } from './auth.guard';

describe('auth guards', () => {
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['isAuthenticated', 'logout']);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }] });
  });

  const runAuthGuard = (url: string) =>
    TestBed.runInInjectionContext(() => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
  const runGuestGuard = () =>
    TestBed.runInInjectionContext(() => guestGuard({} as ActivatedRouteSnapshot, { url: '/login' } as RouterStateSnapshot));
  const serialize = (r: unknown) => TestBed.inject(Router).serializeUrl(r as UrlTree);

  it('authGuard lets a signed-in user through', () => {
    auth.isAuthenticated.and.returnValue(true);
    expect(runAuthGuard('/courses')).toBeTrue();
  });

  it('authGuard sends a signed-out user to /login with returnUrl, dropping any expired session', () => {
    auth.isAuthenticated.and.returnValue(false);
    const result = runAuthGuard('/courses/5?tab=x');
    expect(serialize(result)).toBe('/login?returnUrl=%2Fcourses%2F5%3Ftab%3Dx');
    expect(auth.logout).toHaveBeenCalled();
  });

  it('guestGuard shows /login only to signed-out users', () => {
    auth.isAuthenticated.and.returnValue(false);
    expect(runGuestGuard()).toBeTrue();
    auth.isAuthenticated.and.returnValue(true);
    expect(serialize(runGuestGuard())).toBe('/');
  });
});
