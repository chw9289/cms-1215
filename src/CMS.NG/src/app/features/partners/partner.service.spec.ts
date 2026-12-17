import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { Partner, PartnerRequest } from './partner.model';
import { PartnerService } from './partner.service';

describe('PartnerService', () => {
  const url = `${environment.apiUrl}/partners`;
  const partner: Partner = {
    pkid: 1, name: 'Microsoft', appKey: 'MS', nameOnPartnerMenu: '微軟課程',
    nameOnCourseDetailPage: '微軟', displayOrder: 10, imageFilename: 'ms.png',
  };
  const request: PartnerRequest = { ...partner, pkid: 0, name: 'Oracle', imageFilename: null };

  let service: PartnerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(PartnerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /partners', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([partner]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([partner]);
  });

  it('query() POSTs the filter to /partners/query', () => {
    const query = { keyword: 'micro' };
    service.query(query).subscribe((r) => expect(r).toEqual([partner]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([partner]);
  });

  it('getById() GETs /partners/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(partner));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(partner);
  });

  it('create() POSTs the request and returns the created partner (with its new pkid)', () => {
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
    expect(req.request.body.pkid).toBe(2);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /partners/{pkid}', () => {
    service.delete(3).subscribe();
    const req = http.expectOne(`${url}/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
