import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { AppRole, AppRoleRequest } from './app-role.model';
import { AppRoleService } from './app-role.service';

describe('AppRoleService', () => {
  const url = `${environment.apiUrl}/app-roles`;
  const role: AppRole = {
    pkid: 1, roleId: 'Admin', roleName: 'Administrator', permissionLevel: 1,
    description: '系統管理員', userCount: 1, userIds: ['helen'],
  };
  const request: AppRoleRequest = {
    pkid: 0, roleId: 'Auditor', roleName: '稽核', permissionLevel: 80, description: null, userIds: ['helen'],
  };

  let service: AppRoleService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AppRoleService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /app-roles', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([role]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([role]);
  });

  it('query() POSTs the filter to /app-roles/query', () => {
    const query = { keyword: 'adm', permissionLevelFrom: 1, permissionLevelTo: null };
    service.query(query).subscribe((r) => expect(r).toEqual([role]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([role]);
  });

  it('getById() GETs /app-roles/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(role));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(role);
  });

  it('create() POSTs the request and returns the created role', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(7));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...role, pkid: 7 });
  });

  it('update() PUTs the request (pkid in body, no route param)', () => {
    const update = { ...request, pkid: 3 };
    let completed = false;
    service.update(update).subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.pkid).toBe(3);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /app-roles/{pkid}', () => {
    service.delete(4).subscribe();
    const req = http.expectOne(`${url}/4`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
