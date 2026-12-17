import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { CourseRequest } from './course.model';
import { CourseService } from './course.service';
import { sampleCourse } from './course.testing';

describe('CourseService', () => {
  const url = `${environment.apiUrl}/courses`;
  const course = sampleCourse();
  const request: CourseRequest = { ...course, pkid: 0, title: 'Kubernetes' };

  let service: CourseService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CourseService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getAll() GETs /courses', () => {
    service.getAll().subscribe((r) => expect(r).toEqual([course]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([course]);
  });

  it('query() POSTs the filter to /courses/query', () => {
    const query = { keyword: 'az', partnerPkid: 1, canRepeat: false, scheduleOnFrom: '2026-01-01' };
    service.query(query).subscribe((r) => expect(r).toEqual([course]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([course]);
  });

  it('getById() GETs /courses/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(course));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(course);
  });

  it('downloadPdf() GETs /courses/{pkid}/pdf as a blob', () => {
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    let received: Blob | undefined;
    service.downloadPdf(3).subscribe((r) => (received = r));
    const req = http.expectOne(`${url}/3/pdf`);
    expect(req.request.method).toBe('GET');
    expect(req.request.responseType).toBe('blob');
    req.flush(pdf);
    expect(received).toBe(pdf);
  });

  it('create() POSTs the request and returns the created course (with its new pkid)', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(4));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...course, pkid: 4 });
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

  it('delete() DELETEs /courses/{pkid}', () => {
    service.delete(3).subscribe();
    const req = http.expectOne(`${url}/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
