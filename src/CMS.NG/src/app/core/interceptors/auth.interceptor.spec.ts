import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { MessageService } from 'primeng/api';
import { environment } from '@env/environment';
import { AUTH_STORAGE_KEY, AuthService, AuthUser } from '@core/services/auth.service';
import { fakeAuthUser, fakeLoginResponse } from '@core/testing/auth-testing';
import { authInterceptor, isApiRequest } from './auth.interceptor';

describe('authInterceptor', () => {
  const api = environment.apiUrl;
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let messages: jasmine.SpyObj<MessageService>;
  let router: Router;
  let user: ReturnType<typeof signal<AuthUser | null>>;
  let token: string | null;
  let auth: { user: () => AuthUser | null; token: () => string | null; logout: jasmine.Spy };

  beforeEach(() => {
    user = signal<AuthUser | null>(fakeAuthUser());
    token = 'token-123';
    auth = {
      user: () => user(),
      token: () => token,
      logout: jasmine.createSpy('logout').and.callFake(() => user.set(null)),
    };
    messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: MessageService, useValue: messages },
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    spyOnProperty(router, 'url').and.returnValue('/courses?page=2');
  });

  afterEach(() => ctrl.verify());

  it('adds the bearer token to API requests', () => {
    http.get(`${api}/app-roles`).subscribe();
    expect(ctrl.expectOne(`${api}/app-roles`).request.headers.get('Authorization')).toBe('Bearer token-123');
  });

  it('never sends the token to other origins', () => {
    http.get('https://example.com/data').subscribe();
    expect(ctrl.expectOne('https://example.com/data').request.headers.has('Authorization')).toBeFalse();
  });

  it('does not send a token with the login request', () => {
    http.post(`${api}/auth/login`, {}).subscribe();
    expect(ctrl.expectOne(`${api}/auth/login`).request.headers.has('Authorization')).toBeFalse();
  });

  it('sends no header when signed out or expired', () => {
    token = null;
    http.get(`${api}/app-roles`).subscribe();
    expect(ctrl.expectOne(`${api}/app-roles`).request.headers.has('Authorization')).toBeFalse();
  });

  it('on 401 signs out, toasts once and redirects to /login with the current URL', () => {
    let errors = 0;
    http.get(`${api}/a`).subscribe({ error: () => errors++ });
    http.get(`${api}/b`).subscribe({ error: () => errors++ });
    ctrl.expectOne(`${api}/a`).flush(null, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(`${api}/b`).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(errors).toBe(2);
    expect(auth.logout).toHaveBeenCalled();
    expect(messages.add).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/courses?page=2' } });
  });

  it('leaves a 401 from login to the login page', () => {
    let error: HttpErrorResponse | undefined;
    http.post(`${api}/auth/login`, {}).subscribe({ error: (e) => (error = e) });
    ctrl.expectOne(`${api}/auth/login`).flush({ message: 'Invalid credentials' }, { status: 401, statusText: 'Unauthorized' });

    expect(error?.status).toBe(401);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('passes other errors through untouched', () => {
    let error: HttpErrorResponse | undefined;
    http.get(`${api}/a`).subscribe({ error: (e) => (error = e) });
    ctrl.expectOne(`${api}/a`).flush(null, { status: 500, statusText: 'Server Error' });

    expect(error?.status).toBe(500);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('isApiRequest() matches only the API base', () => {
    expect(isApiRequest(`${api}/x`)).toBeTrue();
    expect(isApiRequest(api)).toBeTrue();
    expect(isApiRequest(`${api}x/evil`)).toBeFalse();
    expect(isApiRequest('https://example.com/api/x')).toBeFalse();
  });
});

describe('authInterceptor with the real AuthService and session storage', () => {
  const api = environment.apiUrl;
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse()));
    sessionStorage.setItem('course-list-filters', '{"keyword":"x"}');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => {
    ctrl.verify();
    sessionStorage.clear();
  });

  it('attaches the accessToken from session storage as a Bearer header', () => {
    const { accessToken } = JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!) as { accessToken: string };
    http.get(`${api}/courses`).subscribe();
    expect(ctrl.expectOne(`${api}/courses`).request.headers.get('Authorization')).toBe(`Bearer ${accessToken}`);
  });

  it('a 401 clears session storage and redirects to /login', () => {
    http.get(`${api}/courses`).subscribe({ error: () => undefined });
    ctrl.expectOne(`${api}/courses`).flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(sessionStorage.length).toBe(0);
    expect(TestBed.inject(AuthService).user()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/login'], jasmine.objectContaining({ queryParams: jasmine.any(Object) }));
  });
});
