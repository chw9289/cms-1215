import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { AppUser } from '../app-user.model';
import { AppUserService } from '../app-user.service';
import { AppUserDetail } from './app-user-detail';

describe('AppUserDetail', () => {
  const user: AppUser = {
    pkid: 2, userId: 'helen', userName: 'Helen Lin', isActive: true,
    passwordUpdatedTime: null, roleCount: 2, roleIds: ['Admin', 'Ghost'],
  };

  let fixture: ComponentFixture<AppUserDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppUserService>;
  let router: Router;

  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  async function create(id = '2'): Promise<void> {
    fixture = TestBed.createComponent(AppUserDetail);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function acceptConfirm(): jasmine.Spy {
    const confirm = TestBed.inject(ConfirmationService);
    return spyOn(confirm, 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return confirm;
    });
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['getById', 'delete', 'resetPassword']);
    service.getById.and.returnValue(of(user));
    service.delete.and.returnValue(of(undefined));
    service.resetPassword.and.returnValue(of(undefined));
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appRoles']);
    lookups.appRoles.and.returnValue(of([{ pkid: 1, roleId: 'Admin', roleName: 'Administrator' }]));

    await TestBed.configureTestingModule({
      imports: [AppUserDetail],
      providers: [
        ...provideTestingDefaults(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the user by the route id and shows its fields (no password hash)', async () => {
    await create('2');

    expect(service.getById).toHaveBeenCalledOnceWith(2);
    expect(text('pkid')).toBe('2');
    expect(text('userId')).toBe('helen');
    expect(text('userName')).toBe('Helen Lin');
    expect(text('isActive')).toBe('是');
    expect(text('passwordUpdatedTime')).toBe('—');
    expect(el.textContent).not.toContain('雜湊');
  });

  it('shows assigned roles by label, falling back to the raw RoleId', async () => {
    await create();

    const chips = Array.from(el.querySelectorAll('[data-testid="role-chip"]')).map((c) => c.textContent?.trim());
    expect(chips).toEqual(['Administrator (Admin)', 'Ghost']);
  });

  it('shows a not-found message when the user does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('999');

    expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="reset-password-btn"]')).toBeNull();
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('2');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/app-users', '2', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/app-users']);
  });

  it('resets the password after confirmation and refreshes the update time', async () => {
    await create('2');
    const spy = acceptConfirm();
    service.getById.and.returnValue(of({ ...user, passwordUpdatedTime: '2026-12-15T02:00:00' }));

    clickPButton(el, 'reset-password-btn');
    fixture.detectChanges();

    expect((spy.calls.mostRecent().args[0] as Confirmation).message).toContain('helen');
    expect(service.resetPassword).toHaveBeenCalledOnceWith(2);
    expect(service.getById).toHaveBeenCalledTimes(2);
    expect(text('passwordUpdatedTime')).not.toBe('—');
  });

  it('does not reset the password when the confirmation is rejected', async () => {
    await create('2');
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.reject?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'reset-password-btn');

    expect(service.resetPassword).not.toHaveBeenCalled();
  });

  it('deletes after confirmation and returns to the list', async () => {
    await create('2');
    acceptConfirm();

    clickPButton(el, 'delete-btn');

    expect(service.delete).toHaveBeenCalledOnceWith(2);
    expect(router.navigate).toHaveBeenCalledWith(['/app-users']);
  });
});
