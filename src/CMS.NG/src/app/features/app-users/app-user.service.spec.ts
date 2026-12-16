import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { RESET_PASSWORD_URL } from '@core/services/auth.service';
import { AppUser, AppUserRequest } from './app-user.model';
import { AppUserService } from './app-user.service';

describe('AppUserService', () => {
  const url = `${environment.apiUrl}/app-users`;
  const user: AppUser = {
    pkid: 1, userId: 'helen', userName: 'Helen Lin', isActive: true,
    passwordUpdatedTime: '2026-03-05T23:30:00', roleCount: 1, roleIds: ['Admin'],
  };
  const request: AppUserRequest = { pkid: 0, userId: 'miles', userName: 'Miles', isActive: true, roleIds: ['User'] };

  let service: AppUserService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AppUserService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /app-users', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([user]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([user]);
  });

  it('query() POSTs the filter to /app-users/query', () => {
    const query = { keyword: 'hel', isActive: true, roleId: 'Admin', passwordUpdatedFrom: null, passwordUpdatedTo: null };
    service.query(query).subscribe((r) => expect(r).toEqual([user]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      keyword: 'hel', isActive: true, roleId: 'Admin', passwordUpdatedFrom: null, passwordUpdatedBefore: null,
    });
    req.flush([user]);
  });

  it("query() sends the password-date range as instants: the user's local days, From inclusive, To through its end", () => {
    service.query({ passwordUpdatedFrom: '2026-03-06', passwordUpdatedTo: '2026-03-08' }).subscribe();
    const body = http.expectOne(`${url}/query`).request.body;

    // Local midnight of 3/6, and local midnight of 3/9 (the day after To) — whatever the test machine's zone
    expect(body.passwordUpdatedFrom).toBe(new Date(2026, 2, 6).toISOString());
    expect(body.passwordUpdatedBefore).toBe(new Date(2026, 2, 9).toISOString());
    expect(body.passwordUpdatedTo).toBeUndefined();
  });

  it('query() sends one-sided ranges with the other bound null', () => {
    service.query({ passwordUpdatedTo: '2026-12-31' }).subscribe();
    const body = http.expectOne(`${url}/query`).request.body;

    expect(body.passwordUpdatedFrom).toBeNull();
    expect(body.passwordUpdatedBefore).toBe(new Date(2027, 0, 1).toISOString());
  });

  it('getById() GETs /app-users/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(user));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(user);
  });

  it('create() POSTs the request without any password field', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(7));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    expect(Object.keys(req.request.body)).not.toContain('passwordHash');
    req.flush({ ...user, pkid: 7 });
  });

  it('update() PUTs the request (pkid in body, no route param)', () => {
    let completed = false;
    service.update({ ...request, pkid: 3 }).subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.pkid).toBe(3);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('resetPassword() POSTs only the UserId to /auth/reset-password', () => {
    let completed = false;
    service.resetPassword('jenny').subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(`${environment.apiUrl}/auth/reset-password`);
    expect(RESET_PASSWORD_URL).toBe(`${environment.apiUrl}/auth/reset-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ userId: 'jenny' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /app-users/{pkid}', () => {
    service.delete(4).subscribe();
    const req = http.expectOne(`${url}/4`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
