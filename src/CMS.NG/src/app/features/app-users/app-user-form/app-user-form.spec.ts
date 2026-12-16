import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { AppUser } from '../app-user.model';
import { AppUserService } from '../app-user.service';
import { AppUserForm } from './app-user-form';

describe('AppUserForm', () => {
  const existing: AppUser = {
    pkid: 3, userId: 'jenny', userName: 'Jenny Tsao', isActive: false,
    passwordUpdatedTime: '2026-01-10T08:00:00', roleCount: 1, roleIds: ['User'],
  };
  const roles = [
    { pkid: 1, roleId: 'Admin', roleName: 'Administrator' },
    { pkid: 2, roleId: 'User', roleName: 'User' },
  ];

  let fixture: ComponentFixture<AppUserForm>;
  let component: AppUserForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppUserService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(AppUserForm);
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
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) =>
      of({ ...r, pkid: 9, passwordUpdatedTime: '2026-12-15T00:00:00', roleCount: r.roleIds.length }));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appRoles']);
    lookups.appRoles.and.returnValue(of(roles));

    await TestBed.configureTestingModule({
      imports: [AppUserForm],
      providers: [
        ...provideTestingDefaults(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, loads role options, defaults IsActive to true, has no password field', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增使用者');
      expect(lookups.appRoles).toHaveBeenCalled();
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.controls.isActive.value).toBeTrue();
      expect(component.form.controls.userId.enabled).toBeTrue();
      expect(Object.keys(component.form.controls)).toEqual(['userId', 'userName', 'isActive', 'roleIds']);
      expect(el.querySelector('input[type="password"]')).toBeNull();
      expect(el.querySelector('[data-testid="default-password-hint"]')).not.toBeNull();
    });

    it('does not submit an invalid form and shows required errors', () => {
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="userId-error"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="userName-error"]')).not.toBeNull();
    });

    it('rejects values longer than the column size', () => {
      component.form.patchValue({ userId: 'x'.repeat(201), userName: 'y'.repeat(201) });
      expect(component.form.controls.userId.hasError('maxlength')).toBeTrue();
      expect(component.form.controls.userName.hasError('maxlength')).toBeTrue();
      expect(component.form.invalid).toBeTrue();
    });

    it('creates the user with a trimmed payload (no password) and opens its detail page', () => {
      type('#userId', '  miles ');
      type('#userName', ' Miles Sun ');
      component.form.controls.roleIds.setValue(['Admin', 'User']);

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0, userId: 'miles', userName: 'Miles Sun', isActive: true, roleIds: ['Admin', 'User'],
      });
      expect(router.navigate).toHaveBeenCalledWith(['/app-users', 9]);
    });

    it('stays on the page when the API rejects the create (e.g. duplicate UserId)', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      component.form.patchValue({ userId: 'helen', userName: 'Dup' });

      clickPButton(el, 'save-btn');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel returns to the list', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/app-users']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('3'));

    it('loads the user into the form and locks UserId', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯使用者');
      expect(service.getById).toHaveBeenCalledOnceWith(3);
      expect(component.form.getRawValue()).toEqual({
        userId: 'jenny', userName: 'Jenny Tsao', isActive: false, roleIds: ['User'],
      });
      expect(component.form.controls.userId.disabled).toBeTrue();
      expect(el.querySelector<HTMLInputElement>('#userId')!.disabled).toBeTrue();
      expect(el.querySelector('[data-testid="default-password-hint"]')).toBeNull();
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#userName', ' 曹珍妮 ');
      component.form.controls.isActive.setValue(true);
      component.form.controls.roleIds.setValue([]);

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 3, userId: 'jenny', userName: '曹珍妮', isActive: true, roleIds: [],
      });
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/app-users', 3]);
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/app-users', '3']);
    });
  });
});
