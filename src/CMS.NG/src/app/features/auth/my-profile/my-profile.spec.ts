import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { MessageService } from 'primeng/api';
import { environment } from '@env/environment';
import { AUTH_STORAGE_KEY, AuthService } from '@core/services/auth.service';
import { MY_MENU_URL } from '@core/services/menu.service';
import { fakeLoginResponse } from '@core/testing/auth-testing';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { App } from '../../../app';
import { MyProfile, notBlank } from './my-profile';

describe('MyProfile', () => {
  const PROFILE_URL = `${environment.apiUrl}/auth/profile`;

  let fixture: ComponentFixture<MyProfile>;
  let el: HTMLElement;
  let ctrl: HttpTestingController;

  function render(): void {
    fixture = TestBed.createComponent(MyProfile);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  function typeName(value: string): void {
    const input = el.querySelector<HTMLInputElement>('#userName')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function save(): void {
    clickPButton(el, 'save-btn');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.clear();
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(
      fakeLoginResponse({ userId: 'helen', userName: 'Helen Lin', roles: ['Admin', 'Editor'] })));

    // Real AuthService (restores the session above) with the HTTP backend mocked.
    await TestBed.configureTestingModule({
      imports: [MyProfile],
      providers: [...provideTestingDefaults(), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    ctrl.verify();
    sessionStorage.clear();
  });

  it('shows UserId and roles read-only, UserName as the only input', () => {
    render();

    expect(el.querySelector('[data-testid="userId"]')?.textContent?.trim()).toBe('helen');
    const chips = Array.from(el.querySelectorAll('[data-testid="role-chip"]')).map((c) => c.textContent?.trim());
    expect(chips).toEqual(['Admin', 'Editor']);

    const profileForm = el.querySelector('form:not([data-testid="change-password-form"])')!;
    const inputs = Array.from(profileForm.querySelectorAll<HTMLInputElement>('input, select, textarea'));
    expect(inputs.map((i) => i.id)).toEqual(['userName']);
    expect(inputs[0].value).toBe('Helen Lin');
    expect(el.querySelector('p-multiselect, p-checkbox')).toBeNull();
  });

  it('shows the separate Change Password form below the profile', () => {
    render();

    const form = el.querySelector('app-change-password [data-testid="change-password-form"]');
    expect(form).not.toBeNull();
    expect(form?.closest('form:not([data-testid="change-password-form"])')).toBeNull(); // not nested
    expect(Array.from(form!.querySelectorAll<HTMLInputElement>('input')).map((i) => i.id))
      .toEqual(['currentPassword', 'newPassword', 'confirmPassword']);
  });

  it('says so when the user has no roles', () => {
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ roles: [] })));
    TestBed.inject(AuthService); // not yet created: restores the role-less session
    render();

    expect(el.querySelectorAll('[data-testid="role-chip"]').length).toBe(0);
    expect(el.querySelector('[data-testid="no-roles"]')).not.toBeNull();
  });

  it('saves the trimmed UserName (only) and updates the session and the toast', () => {
    const toast = spyOn(TestBed.inject(MessageService), 'add');
    render();

    typeName('  Helen Wang  ');
    save();
    const req = ctrl.expectOne(PROFILE_URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ userName: 'Helen Wang' });
    req.flush({ userId: 'helen', userName: 'Helen Wang' });
    fixture.detectChanges();

    expect(TestBed.inject(AuthService).user()?.userName).toBe('Helen Wang');
    expect(JSON.parse(sessionStorage.getItem(AUTH_STORAGE_KEY)!).userName).toBe('Helen Wang');
    expect(el.querySelector<HTMLInputElement>('#userName')!.value).toBe('Helen Wang');
    expect(fixture.componentInstance.form.pristine).toBeTrue();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'Helen Wang' }));
  });

  for (const blank of ['', '   ']) {
    it(`blocks saving a blank UserName (${JSON.stringify(blank)})`, () => {
      render();
      typeName(blank);
      save();

      ctrl.expectNone(PROFILE_URL);
      expect(el.querySelector('[data-testid="userName-error"]')).not.toBeNull();
      expect(TestBed.inject(AuthService).user()?.userName).toBe('Helen Lin');
    });
  }

  it('keeps the edit and the old session name when the API fails', () => {
    render();
    typeName('Helen Wang');
    save();
    ctrl.expectOne(PROFILE_URL).flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(TestBed.inject(AuthService).user()?.userName).toBe('Helen Lin');
    expect(el.querySelector<HTMLInputElement>('#userName')!.value).toBe('Helen Wang');
    expect(fixture.componentInstance.form.dirty).toBeTrue();
  });

  it('revert restores the current UserName', () => {
    render();
    typeName('Something else');
    clickPButton(el, 'revert-btn');
    fixture.detectChanges();

    expect(el.querySelector<HTMLInputElement>('#userName')!.value).toBe('Helen Lin');
    expect(fixture.componentInstance.form.pristine).toBeTrue();
  });

  it('saving updates the name shown in the app shell', () => {
    @Component({ selector: 'app-shell-host', imports: [App, MyProfile], template: '<app-root /><app-my-profile />' })
    class ShellHost {}

    const host = TestBed.createComponent(ShellHost);
    host.detectChanges();
    ctrl.expectOne(MY_MENU_URL).flush({ roles: [], groups: [] }); // the shell loads the signed-in user's menu once
    const root = host.nativeElement as HTMLElement;
    const shellName = () => root.querySelector('[data-testid="current-user"] .user-name')?.textContent?.trim();
    expect(shellName()).toBe('Helen Lin');

    const input = root.querySelector<HTMLInputElement>('app-my-profile #userName')!;
    input.value = 'Helen Wang';
    input.dispatchEvent(new Event('input'));
    host.detectChanges();
    clickPButton(root.querySelector('app-my-profile')!, 'save-btn');
    ctrl.expectOne(PROFILE_URL).flush({ userId: 'helen', userName: 'Helen Wang' });
    host.detectChanges();

    expect(shellName()).toBe('Helen Wang');
  });

  it('notBlank treats whitespace-only as missing', () => {
    expect(notBlank({ value: ' \t' } as never)).toEqual({ required: true });
    expect(notBlank({ value: ' x ' } as never)).toBeNull();
  });
});
