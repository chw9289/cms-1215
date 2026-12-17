import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { LookupService, appRoleLabel, appUserLabel, certificationLabel, courseLabel } from './lookup.service';

describe('LookupService', () => {
  let service: LookupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LookupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('agentTypes() GETs /lookups/agent-types', () => {
    const types = [{ agentType: 'main' }, { agentType: 'Explore' }];
    service.agentTypes().subscribe((r) => expect(r).toEqual(types));

    const req = http.expectOne(`${environment.apiUrl}/lookups/agent-types`);
    expect(req.request.method).toBe('GET');
    req.flush(types);
  });

  it('models() GETs /lookups/models', () => {
    const models = [{ model: 'claude-opus-5-5' }];
    service.models().subscribe((r) => expect(r).toEqual(models));

    const req = http.expectOne(`${environment.apiUrl}/lookups/models`);
    expect(req.request.method).toBe('GET');
    req.flush(models);
  });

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

  it('trainingCenters() GETs /lookups/training-centers', () => {
    const items = [{ pkid: 1, name: '台北' }];
    service.trainingCenters().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/training-centers`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('promotions() GETs /lookups/promotions with the trimmed keyword and take', () => {
    const items = [{ pkid: 4, promoCode: '240614_MSAI', topic: 'AI', description: 'Copilot' }];
    service.promotions('  MSAI ').subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne((r) => r.url === `${environment.apiUrl}/lookups/promotions`);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('keyword')).toBe('MSAI');
    expect(req.request.params.get('take')).toBe('20');
    req.flush(items);
  });

  it('promotions() passes a custom take', () => {
    service.promotions('', 5).subscribe();

    const req = http.expectOne((r) => r.url === `${environment.apiUrl}/lookups/promotions`);
    expect(req.request.params.get('keyword')).toBe('');
    expect(req.request.params.get('take')).toBe('5');
    req.flush([]);
  });

  it('courseLabel() shows "CourseId Title"', () => {
    expect(courseLabel({ pkid: 1, courseId: 'AZ-900', title: 'Azure 基礎' })).toBe('AZ-900 Azure 基礎');
  });

  it('certificationLabel() appends the partner name when known', () => {
    expect(certificationLabel({ pkid: 1, title: 'CCNA', partnerName: 'Cisco' })).toBe('CCNA（Cisco）');
    expect(certificationLabel({ pkid: 2, title: 'X', partnerName: '' })).toBe('X');
  });

  it('appRoles() GETs /lookups/app-roles', () => {
    const items = [{ pkid: 1, roleId: 'Admin', roleName: 'Administrator' }];
    service.appRoles().subscribe((r) => expect(r).toEqual(items));

    const req = http.expectOne(`${environment.apiUrl}/lookups/app-roles`);
    expect(req.request.method).toBe('GET');
    req.flush(items);
  });

  it('appRoleLabel() shows "RoleName (RoleId)", or just the id when they match', () => {
    expect(appRoleLabel({ pkid: 1, roleId: 'Admin', roleName: 'Administrator' })).toBe('Administrator (Admin)');
    expect(appRoleLabel({ pkid: 2, roleId: 'User', roleName: 'User' })).toBe('User');
  });

  it('appUserLabel() shows "UserName (UserId)", or just the id when they match', () => {
    expect(appUserLabel({ pkid: 1, userId: 'miles@uuu.com.tw', userName: 'Miles Sun' })).toBe('Miles Sun (miles@uuu.com.tw)');
    expect(appUserLabel({ pkid: 2, userId: 'helen', userName: 'helen' })).toBe('helen');
  });
});
