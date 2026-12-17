import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ADMIN_ROLE } from '@core/services/auth.service';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { MenuGroup } from '@features/menu-groups/menu-group.model';
import { MenuGroupService } from '@features/menu-groups/menu-group.service';
import { MenuAuthorizationService } from '../menu-authorization.service';
import { MenuAuthorization } from './menu-authorization';

@Component({ template: '' })
class Blank {}

describe('MenuAuthorization', () => {
  const roles = [
    { pkid: 1, roleId: 'Admin', roleName: 'Administrator' },
    { pkid: 2, roleId: 'User', roleName: 'User' },
    { pkid: 3, roleId: 'Editor', roleName: 'Content Editor' },
  ];
  const item = (pkid: number, group: number, route: string, labelEn: string, isActive = true) =>
    ({ pkid, menuGroupPkid: group, labelZh: labelEn, labelEn, route, icon: null, displayOrder: pkid, isActive });
  const tree: MenuGroup[] = [
    {
      pkid: 2, labelZh: '系統管理', labelEn: 'Admin', icon: 'pi pi-shield', displayOrder: 1, isActive: true,
      items: [item(2, 2, '/app-roles', 'AppRole'), item(8, 2, '/menu-groups', 'Menu')],
    },
    {
      pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: 'pi pi-book', displayOrder: 2, isActive: true,
      items: [item(5, 3, '/courses', 'Course'), item(6, 3, '/partners', 'Partner', false), item(7, 3, '/course-groups', 'CourseGroup')],
    },
  ];

  let fixture: ComponentFixture<MenuAuthorization>;
  let el: HTMLElement;
  let grants: jasmine.SpyObj<MenuAuthorizationService>;
  let toast: jasmine.Spy;

  const items = () => Array.from(el.querySelectorAll<HTMLElement>('[data-testid="item"]'));
  const itemRow = (route: string) => items().find((r) => r.textContent?.includes(route))!;
  const groupRow = (label: string) =>
    Array.from(el.querySelectorAll<HTMLElement>('[data-testid="group"]')).find((g) => g.textContent?.includes(label))!;
  const box = (root: HTMLElement, testId: string) =>
    root.querySelector<HTMLInputElement>(`[data-testid="${testId}"] input`)!;
  const checkedRoutes = () =>
    items().filter((r) => box(r, 'item-checkbox').checked).map((r) => r.querySelector('.route')!.textContent!.trim());
  const saveButton = () => el.querySelector<HTMLButtonElement>('[data-testid="save-btn"] button')!;

  async function pickRole(pkid: number | null): Promise<void> {
    (fixture.componentInstance as unknown as { selectRole(p: number | null): void }).selectRole(pkid);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function click(input: HTMLInputElement): Promise<void> {
    input.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    grants = jasmine.createSpyObj<MenuAuthorizationService>('MenuAuthorizationService', ['getGrants', 'saveGrants']);
    grants.getGrants.and.callFake((pkid) => of(pkid === 2 ? [5, 7] : []));
    grants.saveGrants.and.returnValue(of(undefined));
    const menuApi = jasmine.createSpyObj<MenuGroupService>('MenuGroupService', ['getTree']);
    menuApi.getTree.and.returnValue(of(tree));
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appRoles']);
    lookups.appRoles.and.returnValue(of(roles));

    await TestBed.configureTestingModule({
      imports: [MenuAuthorization],
      providers: [
        ...provideTestingDefaults(),
        // The route table marks /menu-groups Admin-only: its item is locked here.
        provideRouter([
          { path: '', children: [
            { path: 'menu-groups', data: { requiredRole: ADMIN_ROLE }, component: Blank },
            { path: 'courses', component: Blank },
          ] },
        ]),
        { provide: MenuAuthorizationService, useValue: grants },
        { provide: MenuGroupService, useValue: menuApi },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();
    toast = spyOn(TestBed.inject(MessageService), 'add');

    fixture = TestBed.createComponent(MenuAuthorization);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('shows no tree until a role is picked', () => {
    expect(el.querySelector('[data-testid="grant-tree"]')).toBeNull();
    expect(saveButton().disabled).toBeTrue();
  });

  it("picking a role loads its grants and ticks them", async () => {
    await pickRole(2);

    expect(grants.getGrants).toHaveBeenCalledOnceWith(2);
    expect(checkedRoutes()).toEqual(['/courses', '/course-groups']);
    expect(saveButton().disabled).toBeTrue(); // nothing changed yet
  });

  it('marks inactive items 停用 and locks items whose page needs Admin', async () => {
    await pickRole(2);

    expect(itemRow('/partners').querySelector('[data-testid="inactive-tag"]')).not.toBeNull();
    expect(itemRow('/menu-groups').querySelector('[data-testid="locked"]')?.textContent).toContain('僅限 Admin');
    expect(box(itemRow('/menu-groups'), 'item-checkbox').disabled).toBeTrue();
    expect(box(itemRow('/app-roles'), 'item-checkbox').disabled).toBeFalse();
  });

  it('ticking an item marks the page unsaved; 儲存 replaces the grants with the sorted set', async () => {
    await pickRole(2);
    await click(box(itemRow('/app-roles'), 'item-checkbox'));
    expect(el.querySelector('[data-testid="unsaved"]')).not.toBeNull();

    clickPButton(el, 'save-btn');
    fixture.detectChanges();

    expect(grants.saveGrants).toHaveBeenCalledOnceWith(2, [2, 5, 7]);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: '已儲存' }));
    expect(el.querySelector('[data-testid="unsaved"]')).toBeNull();
  });

  it('unticking an item removes it from the saved set', async () => {
    await pickRole(2);
    await click(box(itemRow('/courses'), 'item-checkbox'));

    clickPButton(el, 'save-btn');

    expect(grants.saveGrants).toHaveBeenCalledOnceWith(2, [7]);
  });

  it('a group checkbox is partial when some items are ticked, and ticks every grantable item', async () => {
    await pickRole(2);
    const course = groupRow('課程管理');
    const partial = () => course.querySelector('[data-testid="group-checkbox"] svg[data-p-icon="minus"]');
    expect(partial()).not.toBeNull();
    expect(groupRow('系統管理').querySelector('[data-testid="group-checkbox"] svg[data-p-icon="minus"]')).toBeNull();

    await click(box(course, 'group-checkbox'));

    expect(checkedRoutes()).toEqual(['/courses', '/partners', '/course-groups']);
    expect(partial()).toBeNull();
  });

  it('the group checkbox never ticks a locked item', async () => {
    await pickRole(3);

    await click(box(groupRow('系統管理'), 'group-checkbox'));
    clickPButton(el, 'save-btn');

    expect(grants.saveGrants).toHaveBeenCalledOnceWith(3, [2]);
  });

  it('還原 goes back to the loaded grants', async () => {
    await pickRole(2);
    await click(box(itemRow('/app-roles'), 'item-checkbox'));

    clickPButton(el, 'revert-btn');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(checkedRoutes()).toEqual(['/courses', '/course-groups']);
    expect(el.querySelector('[data-testid="unsaved"]')).toBeNull();
  });

  it('a failed save keeps the changes unsaved', async () => {
    grants.saveGrants.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    await pickRole(2);
    await click(box(itemRow('/app-roles'), 'item-checkbox'));

    clickPButton(el, 'save-btn');
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="unsaved"]')).not.toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('the Admin role is read-only: built-in notice, every active item ticked, nothing to load or save', async () => {
    await pickRole(1);

    expect(grants.getGrants).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="admin-notice"]')?.textContent).toContain('不需授權');
    expect(checkedRoutes()).toEqual(['/app-roles', '/menu-groups', '/courses', '/course-groups']);
    expect(items().every((r) => box(r, 'item-checkbox').disabled)).toBeTrue();
    expect(saveButton().disabled).toBeTrue();
  });

  it('the role picker is disabled while saving, and a save that ends after a role change never counts for the new role', async () => {
    const reply = new Subject<void>();
    grants.saveGrants.and.returnValue(reply);
    await pickRole(2);
    await click(box(itemRow('/app-roles'), 'item-checkbox'));
    clickPButton(el, 'save-btn');
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="role-select"] .p-disabled, [data-testid="role-select"].p-disabled')).not.toBeNull();

    await pickRole(3); // e.g. programmatically, despite the disabled picker
    reply.next();
    reply.complete();
    fixture.detectChanges();

    expect(checkedRoutes()).toEqual([]); // role 3's own grants (none)
    expect(el.querySelector('[data-testid="unsaved"]')).toBeNull(); // role 2's save did not become role 3's baseline
  });

  it('switching roles while grants load ignores the late answer', async () => {
    const late = new Subject<number[]>();
    grants.getGrants.and.callFake((pkid) => (pkid === 2 ? late : of([2])));

    await pickRole(2);
    await pickRole(3);
    late.next([5, 6, 7]);
    fixture.detectChanges();

    expect(checkedRoutes()).toEqual(['/app-roles']);
  });
});
