import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { LookupService, appUserLabel, certificationLabel, courseLabel } from './lookup.service';

describe('LookupService', () => {
  let service: LookupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LookupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('appUsers() GETs /lookups/app-users', () => {
    const users = [{ pkid: 1, userId: 'helen', userName: 'Helen' }];
    service.appUsers().subscribe((r) => expect(r).toEqual(users));

    const req = http.expectOne(`${environment.apiUrl}/lookups/app-users`);
    expect(req.request.method).toBe('GET');
    req.flush(users);
  });

  it('publishStatuses() GETs /lookups/publish-statuses', () => {
    const items = [{ pkid: 1, description: '草稿' }];
    service.publishStatuses().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/publish-statuses`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('partners() GETs /lookups/partners', () => {
    const items = [{ pkid: 2, name: 'Cisco' }];
    service.partners().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/partners`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('courseGroups() GETs /lookups/course-groups', () => {
    const items = [{ pkid: 1, description: '雲端運算 Cloud' }];
    service.courseGroups().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/course-groups`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('courses() GETs /lookups/courses', () => {
    const items = [{ pkid: 1, courseId: 'AZ-900', title: 'Azure' }];
    service.courses().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/courses`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('certifications() GETs /lookups/certifications', () => {
    const items = [{ pkid: 3, title: 'CCNA', partnerName: 'Cisco' }];
    service.certifications().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/certifications`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('jobCategories() GETs /lookups/job-categories', () => {
    const items = [{ pkid: 1, description: '雲端工程' }];
    service.jobCategories().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/job-categories`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('courseLabel() shows "CourseId Title"', () => {
    expect(courseLabel({ pkid: 1, courseId: 'AZ-900', title: 'Azure 基礎' })).toBe('AZ-900 Azure 基礎');
  });

  it('certificationLabel() appends the partner name when known', () => {
    expect(certificationLabel({ pkid: 1, title: 'CCNA', partnerName: 'Cisco' })).toBe('CCNA（Cisco）');
    expect(certificationLabel({ pkid: 2, title: 'X', partnerName: '' })).toBe('X');
  });

  it('appUserLabel() shows "UserName (UserId)", or just the id when they match', () => {
    expect(appUserLabel({ pkid: 1, userId: 'miles@uuu.com.tw', userName: 'Miles Sun' })).toBe('Miles Sun (miles@uuu.com.tw)');
    expect(appUserLabel({ pkid: 2, userId: 'helen', userName: 'helen' })).toBe('helen');
  });
});
