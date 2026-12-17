import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { PublishStatus, PublishStatusRequest } from './publish-status.model';
import { PublishStatusService } from './publish-status.service';

describe('PublishStatusService', () => {
  const url = `${environment.apiUrl}/publish-statuses`;
  const status: PublishStatus = { pkid: 1, description: '草稿', isDraft: true, isPublished: false, isDiscontinued: false };
  const request: PublishStatusRequest = { pkid: 10, description: '待審核', isDraft: true, isPublished: false, isDiscontinued: false };

  let service: PublishStatusService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PublishStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /publish-statuses', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([status]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([status]);
  });

  it('query() POSTs the filter to /publish-statuses/query', () => {
    const query = { keyword: '草', isDraft: true, isPublished: false, isDiscontinued: null };
    service.query(query).subscribe((r) => expect(r).toEqual([status]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([status]);
  });

  it('getById() GETs /publish-statuses/{pkid}, including pkid 0', () => {
    service.getById(0).subscribe((r) => expect(r).toEqual(status));
    const req = http.expectOne(`${url}/0`);
    expect(req.request.method).toBe('GET');
    req.flush(status);
  });

  it('create() POSTs the request (with the user-supplied pkid)', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(10));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...status, pkid: 10 });
  });

  it('update() PUTs the request (pkid in body, no route param)', () => {
    let completed = false;
    service.update(request).subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.pkid).toBe(10);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /publish-statuses/{pkid}', () => {
    service.delete(3).subscribe();
    const req = http.expectOne(`${url}/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
