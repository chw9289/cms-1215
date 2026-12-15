import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { CourseGroup, CourseGroupRequest } from './course-group.model';
import { CourseGroupService } from './course-group.service';

describe('CourseGroupService', () => {
  const url = `${environment.apiUrl}/course-groups`;
  const group: CourseGroup = { pkid: 1, description: '雲端運算 Cloud' };
  const request: CourseGroupRequest = { pkid: 0, description: '資料科學 Data' };

  let service: CourseGroupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CourseGroupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /course-groups', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([group]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([group]);
  });

  it('query() POSTs the filter to /course-groups/query', () => {
    const query = { keyword: 'cloud' };
    service.query(query).subscribe((r) => expect(r).toEqual([group]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([group]);
  });

  it('getById() GETs /course-groups/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(group));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(group);
  });

  it('create() POSTs the request and returns the created group (with its new pkid)', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(4));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...request, pkid: 4 });
  });

  it('update() PUTs the request (pkid in body, no route param)', () => {
    let completed = false;
    service.update({ ...request, pkid: 2 }).subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ pkid: 2, description: '資料科學 Data' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /course-groups/{pkid}', () => {
    service.delete(3).subscribe();
    const req = http.expectOne(`${url}/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
