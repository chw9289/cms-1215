import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { AppRole } from '../app-role.model';
import { AppRoleService } from '../app-role.service';
import { AppRoleDetail } from './app-role-detail';

describe('AppRoleDetail', () => {
  const role: AppRole = {
    pkid: 1, roleId: 'Admin', roleName: 'Administrator', permissionLevel: 1,
    description: null, userCount: 2, userIds: ['miles@uuu.com.tw', 'ghost'],
  };

  let fixture: ComponentFixture<AppRoleDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppRoleService>;
  let router: Router;

  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  async function create(id = '1'): Promise<void> {
    fixture = TestBed.createComponent(AppRoleDetail);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['getById', 'delete']);
    service.getById.and.returnValue(of(role));
    service.delete.and.returnValue(of(undefined));
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appUsers']);
    lookups.appUsers.and.returnValue(of([{ pkid: 3, userId: 'miles@uuu.com.tw', userName: 'Miles Sun' }]));

    await TestBed.configureTestingModule({
      imports: [AppRoleDetail],
      providers: [
        ...provideTestingDefaults(),
        { provide: AppRoleService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the role by the route id and shows its fields', async () => {
    await create('1');

    expect(service.getById).toHaveBeenCalledOnceWith(1);
    expect(text('pkid')).toBe('1');
    expect(text('roleId')).toBe('Admin');
    expect(text('roleName')).toBe('Administrator');
    expect(text('permissionLevel')).toBe('1');
    expect(text('description')).toBe('—');
  });

  it('shows assigned users by label, falling back to the raw UserId', async () => {
    await create();

    const chips = Array.from(el.querySelectorAll('[data-testid="user-chip"]')).map((c) => c.textContent?.trim());
    expect(chips).toEqual(['Miles Sun (miles@uuu.com.tw)', 'ghost']);
  });

  it('shows a not-found message when the role does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('999');

    expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-btn"]')).toBeNull();
  });

  it('查看使用者 opens the AppUser list filtered by this RoleId', async () => {
    await create('1');

    clickPButton(el, 'users-btn');

    expect(router.navigate).toHaveBeenCalledWith(['/app-users'], { queryParams: { roleId: 'Admin' } });
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('1');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles', '1', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles']);
  });

  it('deletes after confirmation and returns to the list', async () => {
    await create('1');
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(service.delete).toHaveBeenCalledOnceWith(1);
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles']);
  });
});
