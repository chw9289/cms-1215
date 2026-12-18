import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { environment } from '@env/environment';
import { AUTH_STORAGE_KEY, AuthService } from '@core/services/auth.service';
import { fakeLoginResponse } from '@core/testing/auth-testing';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import {
  ChangePassword,
  CONFIRM_PASSWORD_REQUIRED_MESSAGE,
  CURRENT_PASSWORD_REQUIRED_MESSAGE,
  isPasswordComplex,
  PASSWORD_COMPLEXITY_MESSAGE,
  PASSWORD_MISMATCH_MESSAGE,
  passwordComplexity,
  passwordsMatch,
} from './change-password';

describe('ChangePassword', () => {
  const URL = `${environment.apiUrl}/auth/change-password`;
  const VALID = 'N3w-Passw0rd';

  let fixture: ComponentFixture<ChangePassword>;
  let el: HTMLElement;
  let ctrl: HttpTestingController;

  function render(): void {
    fixture = TestBed.createComponent(ChangePassword);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  function type(id: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(`#${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  function fill(current: string, next: string, confirm: string): void {
    type('currentPassword', current);
    type('newPassword', next);
    type('confirmPassword', confirm);
  }

  function submit(): void {
    clickPButton(el, 'change-password-btn');
    fixture.detectChanges();
  }

  const errorText = (field: string) =>
    el.querySelector(`[data-testid="${field}-error"]`)?.textContent?.trim() ?? null;

  beforeEach(async () => {
    sessionStorage.clear();
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fakeLoginResponse({ userId: 'helen' })));
    await TestBed.configureTestingModule({
      imports: [ChangePassword],
      providers: [...provideTestingDefaults(), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    ctrl.verify();
    sessionStorage.clear();
  });

  it('renders three password inputs and the policy hint, no errors before input', () => {
    render();

    const inputs = Array.from(el.querySelectorAll<HTMLInputElement>('input'));
    expect(inputs.map((i) => i.id)).toEqual(['currentPassword', 'newPassword', 'confirmPassword']);
    expect(inputs.every((i) => i.type === 'password')).toBeTrue();
    expect(el.querySelector('[data-testid="newPassword-hint"]')?.textContent?.trim()).toBe(PASSWORD_COMPLEXITY_MESSAGE);
    expect(el.querySelectorAll('.error').length).toBe(0);
  });

  it('submitting an empty form shows required errors and sends nothing', () => {
    render();
    submit();

    ctrl.expectNone(URL);
    expect(errorText('currentPassword')).toBe(CURRENT_PASSWORD_REQUIRED_MESSAGE);
    expect(errorText('newPassword')).toBe(PASSWORD_COMPLEXITY_MESSAGE);
    expect(errorText('confirmPassword')).toBe(CONFIRM_PASSWORD_REQUIRED_MESSAGE);
  });

  for (const weak of ['Ab1!xyz', 'abcdefgh', 'abcdefgh123', 'ABCDEFGH!!', 'abcdEFGH', '12345678!@', 'abcd 1234']) {
    it(`rejects a new password that fails the policy (${JSON.stringify(weak)}) with the bilingual message`, () => {
      render();
      fill('S3cret!pw', weak, weak);
      submit();

      ctrl.expectNone(URL);
      expect(errorText('newPassword')).toBe(PASSWORD_COMPLEXITY_MESSAGE);
      expect(errorText('newPassword')).toContain('密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號');
      expect(errorText('newPassword')).toContain('Password must be at least 8 characters');
    });
  }

  it('rejects a confirmation that does not match and sends nothing', () => {
    render();
    fill('S3cret!pw', VALID, `${VALID}x`);

    expect(errorText('confirmPassword')).toBe(PASSWORD_MISMATCH_MESSAGE);
    submit();
    ctrl.expectNone(URL);

    type('confirmPassword', VALID);
    expect(errorText('confirmPassword')).toBeNull();
  });

  it('re-checks the confirmation when the new password changes', () => {
    render();
    fill('S3cret!pw', VALID, VALID);
    expect(errorText('confirmPassword')).toBeNull();

    type('newPassword', 'An0ther-Passw0rd');
    expect(errorText('confirmPassword')).toBe(PASSWORD_MISMATCH_MESSAGE);
  });

  it('posts the three plain-text fields (no hash, no userId) and clears the form on success', () => {
    const toast = spyOn(TestBed.inject(MessageService), 'add');
    render();
    fill('S3cret!pw', VALID, VALID);
    submit();

    const req = ctrl.expectOne(URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ currentPassword: 'S3cret!pw', newPassword: VALID, confirmPassword: VALID });
    const renewed = fakeLoginResponse({ userId: 'helen', roles: ['Editor'] });
    req.flush(renewed); // the API revokes the old token and returns a new one
    fixture.detectChanges();

    expect(TestBed.inject(AuthService).token()).toBe(renewed.accessToken);
    expect(fixture.componentInstance.form.getRawValue())
      .toEqual({ currentPassword: '', newPassword: '', confirmPassword: '' });
    expect(fixture.componentInstance.form.pristine).toBeTrue();
    expect(el.querySelectorAll('.error').length).toBe(0);
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
    expect(TestBed.inject(AuthService).isAuthenticated()).toBeTrue();
  });

  it('shows the API message under Current Password on a 400, keeps the input and stays signed in', () => {
    render();
    fill('wrong-pw', VALID, VALID);
    submit();

    ctrl.expectOne(URL).flush(
      { title: 'One or more validation errors occurred.', errors: { CurrentPassword: ['目前密碼不正確 (Current password is incorrect.)'] } },
      { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();

    expect(errorText('currentPassword')).toBe('目前密碼不正確 (Current password is incorrect.)');
    expect(fixture.componentInstance.form.controls.newPassword.value).toBe(VALID);
    expect(TestBed.inject(AuthService).isAuthenticated()).toBeTrue();

    type('currentPassword', 'S3cret!pw'); // editing clears the server error
    expect(errorText('currentPassword')).toBeNull();
  });

  it('on a 429 (too many attempts) marks no field, keeps the input and lets the user try again later', () => {
    render();
    fill('wrong-pw', VALID, VALID);
    submit();

    ctrl.expectOne(URL).flush(
      { message: '嘗試次數過多，請 42 秒後再試 (Too many attempts.)' }, // toasted by httpErrorInterceptor
      { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(el.querySelectorAll('.error').length).toBe(0);
    expect(fixture.componentInstance.form.getRawValue())
      .toEqual({ currentPassword: 'wrong-pw', newPassword: VALID, confirmPassword: VALID });
    expect(TestBed.inject(AuthService).isAuthenticated()).toBeTrue();

    submit(); // not stuck saving: a second try is sent
    ctrl.expectOne(URL);
  });

  describe('validators', () => {
    it('isPasswordComplex: length >= 8 and at least 3 of upper / lower / digit / symbol', () => {
      for (const ok of ['abcdef1!', 'ABCDEF1!', 'Abcdefgh1', 'Abcdefg!', 'Ab1!Ab1!Ab1!', 'pass word 1A', 'a~b{c}D9'])
        expect(isPasswordComplex(ok)).withContext(ok).toBeTrue();
      for (const bad of ['', 'Ab1!xyz', 'abcdefgh', 'abcdefgh123', 'ABCDEFGH!!', 'abcdEFGH', '12345678!@', 'abcd 1234', '密碼密碼abc123'])
        expect(isPasswordComplex(bad)).withContext(bad).toBeFalse();
      expect(isPasswordComplex(null)).toBeFalse();
      expect(isPasswordComplex(undefined)).toBeFalse();
    });

    it('passwordComplexity leaves empty values to Validators.required', () => {
      expect(passwordComplexity(new FormControl(''))).toBeNull();
      expect(passwordComplexity(new FormControl('weak'))).toEqual({ complexity: true });
      expect(passwordComplexity(new FormControl(VALID))).toBeNull();
    });

    it('passwordsMatch flags only a filled-in, different confirmation (case-sensitive)', () => {
      const group = (next: string, confirm: string) =>
        new FormGroup({ newPassword: new FormControl(next), confirmPassword: new FormControl(confirm) });
      expect(passwordsMatch(group(VALID, VALID))).toBeNull();
      expect(passwordsMatch(group(VALID, ''))).toBeNull();
      expect(passwordsMatch(group(VALID, VALID.toLowerCase()))).toEqual({ mismatch: true });
      expect(passwordsMatch(group(VALID, `${VALID} `))).toEqual({ mismatch: true });
    });
  });
});
