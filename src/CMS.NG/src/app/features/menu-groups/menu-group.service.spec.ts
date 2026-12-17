import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { MenuGroupRequest, MenuItemRequest, ROUTE_PATTERN } from './menu-group.model';
import { MenuGroupService } from './menu-group.service';

describe('MenuGroupService', () => {
  const groups = `${environment.apiUrl}/menu-groups`;
  const items = `${environment.apiUrl}/menu-items`;
  const groupBody: MenuGroupRequest = { labelZh: '報表', labelEn: 'Reports', icon: null, isActive: true };
  const itemBody: MenuItemRequest = {
    menuGroupPkid: 3, labelZh: '銷售', labelEn: 'Sales', route: '/sales', icon: 'pi pi-dollar', isActive: false,
  };

  let service: MenuGroupService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MenuGroupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectCall(method: string, url: string, body: unknown = null, response: object | null = null): void {
    const req = http.expectOne(url);
    expect(req.request.method).toBe(method);
    expect(req.request.body).toEqual(body);
    req.flush(response);
  }

  it('getTree() GETs /menu-groups', () => {
    service.getTree().subscribe((r) => expect(r).toEqual([]));
    expectCall('GET', groups, null, []);
  });

  it('createGroup() POSTs /menu-groups', () => {
    service.createGroup(groupBody).subscribe();
    expectCall('POST', groups, groupBody, { pkid: 4 });
  });

  it('updateGroup() PUTs /menu-groups/{pkid}', () => {
    service.updateGroup(3, groupBody).subscribe();
    expectCall('PUT', `${groups}/3`, groupBody);
  });

  it('deleteGroup() DELETEs /menu-groups/{pkid}', () => {
    service.deleteGroup(3).subscribe();
    expectCall('DELETE', `${groups}/3`);
  });

  it('createItem() POSTs /menu-items', () => {
    service.createItem(itemBody).subscribe();
    expectCall('POST', items, itemBody, { pkid: 9 });
  });

  it('updateItem() PUTs /menu-items/{pkid}', () => {
    service.updateItem(9, itemBody).subscribe();
    expectCall('PUT', `${items}/9`, itemBody);
  });

  it('deleteItem() DELETEs /menu-items/{pkid}', () => {
    service.deleteItem(9).subscribe();
    expectCall('DELETE', `${items}/9`);
  });

  it('reorderGroups() PUTs the full ordered pkid list to /menu-groups/order', () => {
    service.reorderGroups([3, 1, 2]).subscribe();
    expectCall('PUT', `${groups}/order`, [3, 1, 2]);
  });

  it('reorderItems() PUTs the ordered item pkids to /menu-groups/{pkid}/item-order', () => {
    service.reorderItems(3, [7, 5, 6]).subscribe();
    expectCall('PUT', `${groups}/3/item-order`, [7, 5, 6]);
  });

  it('ROUTE_PATTERN accepts one lowercase segment with a leading slash only (Angular routes are lowercase)', () => {
    for (const ok of ['/x', '/courses', '/sales_reports-2']) expect(ROUTE_PATTERN.test(ok)).withContext(ok).toBeTrue();
    for (const bad of ['/Courses', 'courses', '/', '/a/b', '/a?b=1', '/課程', '/a b'])
      expect(ROUTE_PATTERN.test(bad)).withContext(bad).toBeFalse();
  });
});
