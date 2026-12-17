import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { fakeJwt, fakeLoginResponse } from '@core/testing/auth-testing';
import { AUTH_STORAGE_KEY, AuthService, AuthUser, decodeJwtPayload, toAuthUser } from './auth.service';

describe('AuthService', () => {
  let ctrl: HttpTestingController;

  function create(): AuthService {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    return TestBed.inject(AuthService);
  }

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.removeItem(AUTH_STORAGE_KEY);
  });
  afterEach(() => {
    ctrl?.verify();
    sessionStorage.clear();
  });

  it('starts signed out with empty storage', () => {
    const auth = create();
    expect(auth.user()).toBeNull();
    expect(auth.isAuthenticated()).toBeFalse();
    expect(auth.token()).toBeNull();
  });

  it('login() posts the credentials, then stores and exposes the user', () => {
    const auth = create();
    const res = fakeLoginResponse({ roles: ['Admin', 'Editor'] });
    let result: AuthUser | undefined;

    auth.login('helen', 'pw').subscribe((u) => (result = u));
    const req = ctrl.expectOne(`${environment.apiUrl}/auth/login`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ userId: 'helen', password: 'pw' });
    req.flush(res);

    expect(result?.userId).toBe('helen');
    expect(result?.roles).toEqual(['Admin', 'Editor']);
    expect(auth.user()?.userName).toBe('Helen Lin');
    expect(auth.isAuthenticated()).toBeTrue();
    expect(auth.token()).toBe(res.accessToken);
    expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!)).toEqual(res);
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull(); // session storage only
  });

  it('login() takes the expiry from the token exp claim', () => {
    const auth = create();
    const res = fakeLoginResponse({ hours: 24 });
    auth.login('helen', 'pw').subscribe();
    ctrl.expectOne(`${environment.apiUrl}/auth/login`).flush(res);

    const hoursLeft = (auth.user()!.expiresAt - Date.now()) / 3_600_000;
    expect(hoursLeft).toBeGreaterThan(23.9);
    expect(hoursLeft).toBeLessThanOrEqual(24);
  });

  it('login() fails and stays signed out on 401', () => {
    const auth = create();
    let error: unknown;
    auth.login('helen', 'bad').subscribe({ error: (e) => (error = e) });
    ctrl.expectOne(`${environment.apiUrl}/auth/login`)
      .flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect((error as HttpErrorResponse).status).toBe(401);
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  });

  it('login() fails when the token cannot be decoded', () => {
    const auth = create();
    let error: unknown;
    auth.login('helen', 'pw').subscribe({ error: (e) => (error = e) });
    ctrl.expectOne(`${environment.apiUrl}/auth/login`).flush({ userId: 'helen', userName: 'H', accessToken: 'garbage' });

    expect(error).toEqual(jasmine.any(Error));
    expect(auth.user()).toBeNull();
  });

  it('restores a still-valid session from storage', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ userId: 'jenny' })));
    const auth = create();
    expect(auth.user()?.userId).toBe('jenny');
    expect(auth.isAuthenticated()).toBeTrue();
  });

  it('discards an expired or corrupt stored session', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ hours: -1 })));
    expect(create().user()).toBeNull();
    expect(sessionStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();

    TestBed.resetTestingModule();
    sessionStorage.setItem(AUTH_STORAGE_KEY, '{not json');
    expect(create().user()).toBeNull();
  });

  it('logout() clears the user and all of session storage', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse()));
    sessionStorage.setItem('course-list-filters', '{}');
    const auth = create();
    auth.logout();
    expect(auth.user()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  describe('updateProfile()', () => {
    it('PUTs only userName, then updates the user and session storage, keeping id, roles and token', () => {
      const login = fakeLoginResponse({ userId: 'helen', userName: 'Helen Lin', roles: ['Admin', 'Editor'] });
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(login));
      const auth = create();
      let result: AuthUser | undefined;

      auth.updateProfile('Helen Wang').subscribe((u) => (result = u));
      const req = ctrl.expectOne(`${environment.apiUrl}/auth/profile`);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ userName: 'Helen Wang' });
      req.flush({ userId: 'helen', userName: 'Helen Wang' });

      expect(result?.userName).toBe('Helen Wang');
      expect(auth.user()).toEqual(jasmine.objectContaining({
        userId: 'helen', userName: 'Helen Wang', roles: ['Admin', 'Editor'], accessToken: login.accessToken,
      }));
      expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!)).toEqual({ ...login, userName: 'Helen Wang' });
      expect(auth.isAuthenticated()).toBeTrue();
    });

    it('survives a reload: the restored session carries the new name', () => {
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ userName: 'Helen Lin' })));
      create().updateProfile('Helen Wang').subscribe();
      ctrl.expectOne(`${environment.apiUrl}/auth/profile`).flush({ userId: 'helen', userName: 'Helen Wang' });

      TestBed.resetTestingModule();
      expect(create().user()?.userName).toBe('Helen Wang');
    });

    it('leaves the user and storage untouched when the API rejects the name', () => {
      const login = fakeLoginResponse({ userName: 'Helen Lin' });
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(login));
      const auth = create();
      let error: HttpErrorResponse | undefined;

      auth.updateProfile(' ').subscribe({ error: (e) => (error = e) });
      ctrl.expectOne(`${environment.apiUrl}/auth/profile`).flush({}, { status: 400, statusText: 'Bad Request' });

      expect(error?.status).toBe(400);
      expect(auth.user()?.userName).toBe('Helen Lin');
      expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!)).toEqual(login);
    });
  });

  describe('updateRoles()', () => {
    it("replaces the signed-in user's roles (as the API now sees them), in memory only", () => {
      const login = fakeLoginResponse({ userId: 'helen', roles: ['Admin'] });
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(login));
      const auth = create();

      auth.updateRoles(['Editor']);

      expect(auth.hasRole('Admin')).toBeFalse();
      expect(auth.hasRole('editor')).toBeTrue();
      expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!)).toEqual(login);
    });

    it('does nothing while signed out', () => {
      const auth = create();
      auth.updateRoles(['Admin']);
      expect(auth.user()).toBeNull();
    });
  });

  describe('changePassword()', () => {
    const URL = `${environment.apiUrl}/auth/change-password`;
    const body = { currentPassword: 'S3cret!pw', newPassword: 'N3w-Passw0rd', confirmPassword: 'N3w-Passw0rd' };

    it('POSTs only the three password fields and keeps the new token the API returns (the old one is revoked)', () => {
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ userId: 'helen' })));
      const auth = create();
      const renewed = fakeLoginResponse({ userId: 'helen', roles: ['Admin'] });
      let done = false;

      auth.changePassword(body).subscribe({ complete: () => (done = true) });
      const req = ctrl.expectOne(URL);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(body);
      req.flush(renewed);

      expect(done).toBeTrue();
      expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!)).toEqual(renewed);
      expect(auth.token()).toBe(renewed.accessToken);
      expect(auth.isAuthenticated()).toBeTrue();
    });

    it('passes a 400 through to the caller', () => {
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse()));
      const auth = create();
      let error: HttpErrorResponse | undefined;

      auth.changePassword({ ...body, currentPassword: 'wrong' }).subscribe({ error: (e) => (error = e) });
      ctrl.expectOne(URL).flush({ errors: { CurrentPassword: ['x'] } }, { status: 400, statusText: 'Bad Request' });

      expect(error?.status).toBe(400);
      expect(auth.isAuthenticated()).toBeTrue();
    });
  });

  it('isAuthenticated() turns false when the stored token is removed from session storage', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse()));
    const auth = create();
    expect(auth.isAuthenticated()).toBeTrue();
    sessionStorage.clear();
    expect(auth.isAuthenticated()).toBeFalse();
    expect(auth.token()).toBeNull();
  });

  it('hasRole() reads the role claims, case-insensitively', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ roles: ['Admin', 'Editor'] })));
    const auth = create();
    expect(auth.hasRole('Admin')).toBeTrue();
    expect(auth.hasRole('admin')).toBeTrue();
    expect(auth.hasRole('User')).toBeFalse();
    auth.logout();
    expect(auth.hasRole('Admin')).toBeFalse();
  });

  it('isAuthenticated() / token() turn false once the token expires', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ hours: 1 })));
    const auth = create();
    const later = Date.now() + 2 * 3_600_000;
    expect(auth.isAuthenticated(later)).toBeFalse();
    expect(auth.token(later)).toBeNull();
    expect(auth.user()).not.toBeNull(); // pure check: the guard / interceptor decide when to sign out
  });

  describe('token decoding', () => {
    it('decodes UTF-8 claim values and a single role string', () => {
      const user = toAuthUser({
        userId: 'u', userName: '王小明',
        accessToken: fakeJwt({ userName: '王小明', role: 'Admin', exp: 2_000_000_000 }),
      });
      expect(user?.roles).toEqual(['Admin']);
      expect(user?.expiresAt).toBe(2_000_000_000_000);
      expect(decodeJwtPayload(user!.accessToken)?.['userName']).toBe('王小明');
    });

    it('treats a token without roles as having none', () => {
      expect(toAuthUser({ userId: 'u', userName: 'U', accessToken: fakeJwt({ exp: 2_000_000_000 }) })?.roles).toEqual([]);
    });

    it('rejects malformed tokens and tokens without exp', () => {
      expect(decodeJwtPayload('abc')).toBeNull();
      expect(decodeJwtPayload('a.!!!.c')).toBeNull();
      expect(decodeJwtPayload(fakeJwt({}).replace(/\.[^.]+\./, '.WzFd.'))).toBeNull(); // payload "[1]"
      expect(toAuthUser({ userId: 'u', userName: 'U', accessToken: fakeJwt({ sub: 'u' }) })).toBeNull();
      expect(toAuthUser(null)).toBeNull();
    });
  });
});
