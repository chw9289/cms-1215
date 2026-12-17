import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { MenuService } from '@core/services/menu.service';
import { AppRole } from '../app-role.model';
import { AppRoleService } from '../app-role.service';
import { AppRoleForm } from './app-role-form';

describe('AppRoleForm', () => {
  const existing: AppRole = {
    pkid: 2, roleId: 'User', roleName: 'User', permissionLevel: 100,
    description: '一般使用者', userCount: 1, userIds: ['helen'],
  };
  const users = [
    { pkid: 1, userId: 'helen', userName: 'helen' },
    { pkid: 2, userId: 'jenny', userName: 'Jenny Tsao' },
  ];

  let fixture: ComponentFixture<AppRoleForm>;
  let menu: jasmine.SpyObj<MenuService>;
  let component: AppRoleForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppRoleService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(AppRoleForm);
    component = fixture.componentInstance;
    if (id) fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  beforeEach(async () => {
    menu = jasmine.createSpyObj<MenuService>('MenuService', ['reload']);
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) => of({ ...r, pkid: 5, userCount: r.userIds.length }));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appUsers']);
    lookups.appUsers.and.returnValue(of(users));

    await TestBed.configureTestingModule({
      imports: [AppRoleForm],
      providers: [
        ...provideTestingDefaults(),
        { provide: MenuService, useValue: menu },
        { provide: AppRoleService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, loads user options, defaults PermissionLevel to 100', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增角色');
      expect(lookups.appUsers).toHaveBeenCalled();
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.controls.permissionLevel.value).toBe(100);
      expect(component.form.controls.roleId.enabled).toBeTrue();
    });

    it('does not submit an invalid form and shows required errors', () => {
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="roleId-error"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="roleName-error"]')).not.toBeNull();
    });

    it('rejects values longer than the column size', () => {
      component.form.patchValue({ roleId: 'x'.repeat(201), roleName: 'ok' });
      expect(component.form.controls.roleId.hasError('maxlength')).toBeTrue();
      expect(component.form.invalid).toBeTrue();
    });

    it('creates the role with a trimmed payload and opens its detail page', () => {
      type('#roleId', '  Auditor ');
      type('#roleName', ' 稽核人員 ');
      component.form.controls.permissionLevel.setValue(80);
      component.form.controls.userIds.setValue(['helen', 'jenny']);

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0, roleId: 'Auditor', roleName: '稽核人員', permissionLevel: 80, description: null, userIds: ['helen', 'jenny'],
      });
      expect(router.navigate).toHaveBeenCalledWith(['/app-roles', 5]);
    });

    it('stays on the page when the API rejects the create (e.g. duplicate RoleId)', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      component.form.patchValue({ roleId: 'Admin', roleName: 'Dup' });

      clickPButton(el, 'save-btn');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel returns to the list', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/app-roles']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('2'));

    it('loads the role into the form and locks RoleId', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯角色');
      expect(service.getById).toHaveBeenCalledOnceWith(2);
      expect(component.form.getRawValue()).toEqual({
        roleId: 'User', roleName: 'User', permissionLevel: 100, description: '一般使用者', userIds: ['helen'],
      });
      expect(component.form.controls.roleId.disabled).toBeTrue();
      expect(el.querySelector<HTMLInputElement>('#roleId')!.disabled).toBeTrue();
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#roleName', '一般會員');
      type('#description', '');
      component.form.controls.userIds.setValue([]);

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 2, roleId: 'User', roleName: '一般會員', permissionLevel: 100, description: null, userIds: [],
      });
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/app-roles', 2]);
      // the save may have changed the signed-in user's own roles: the menu (and roles) reload first
      expect(menu.reload).toHaveBeenCalledBefore(router.navigate as jasmine.Spy);
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/app-roles', '2']);
    });
  });
});
