import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { AuthService, AuthUser } from '@core/services/auth.service';
import { fakeAuthUser } from '@core/testing/auth-testing';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { Login, loginErrorMessage, safeReturnUrl } from './login';

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let el: HTMLElement;
  let auth: jasmine.SpyObj<AuthService>;
  let router: Router;

  async function create(returnUrl?: string): Promise<void> {
    fixture = TestBed.createComponent(Login);
    if (returnUrl !== undefined) fixture.componentRef.setInput('returnUrl', returnUrl);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function fillAndSubmit(userId = 'helen', password = 'pw'): void {
    type('#userId', userId);
    type('#password', password);
    fixture.detectChanges();
    clickPButton(el, 'login-btn');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['login']);
    auth.login.and.returnValue(of(fakeAuthUser()));

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [...provideTestingDefaults(), { provide: AuthService, useValue: auth }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigateByUrl').and.resolveTo(true);
  });

  it('renders the user id and password fields and a login button', async () => {
    await create();
    expect(el.querySelector('#userId')).not.toBeNull();
    expect(el.querySelector<HTMLInputElement>('#password')?.type).toBe('password');
    expect(el.querySelector('[data-testid="login-btn"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="login-error"]')).toBeNull();
  });

  it('requires both fields and does not call the API when empty', async () => {
    await create();
    clickPButton(el, 'login-btn');
    fixture.detectChanges();

    expect(auth.login).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="userId-error"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="password-error"]')).not.toBeNull();
  });

  it('logs in with the exact (untrimmed) user id and goes to the returnUrl', async () => {
    await create('/courses/5');
    fillAndSubmit(' helen ', 'S3cret!');

    expect(auth.login).toHaveBeenCalledOnceWith(' helen ', 'S3cret!');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/courses/5');
  });

  it('goes to the home page when there is no or an unsafe returnUrl', async () => {
    await create('//evil.example.com');
    fillAndSubmit();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/');
  });

  it('shows a generic message on 401 and clears the password', async () => {
    auth.login.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401, error: { message: 'Invalid credentials' } })));
    await create();
    fillAndSubmit();

    expect(el.querySelector('[data-testid="login-error"]')?.textContent).toContain('帳號或密碼錯誤');
    expect(fixture.componentInstance.form.controls.password.value).toBe('');
    expect(fixture.componentInstance.form.controls.userId.value).toBe('helen');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows the wait from a 429 (too many attempts) instead of the wrong-password message', async () => {
    auth.login.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 429, error: { message: '嘗試次數過多，請 42 秒後再試 (Too many attempts.)' },
    })));
    await create();
    fillAndSubmit();

    const shown = el.querySelector('[data-testid="login-error"]')?.textContent;
    expect(shown).toContain('嘗試次數過多，請 42 秒後再試');
    expect(shown).not.toContain('帳號或密碼錯誤');
    expect(fixture.componentInstance.form.controls.password.value).toBe('');
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('ignores repeated submits while a login is in flight', async () => {
    const pending = new Subject<AuthUser>();
    auth.login.and.returnValue(pending);
    await create();
    fillAndSubmit();
    clickPButton(el, 'login-btn');

    expect(auth.login).toHaveBeenCalledTimes(1);
    pending.next(fakeAuthUser());
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('loginErrorMessage() covers connection and server errors', () => {
    expect(loginErrorMessage(new HttpErrorResponse({ status: 0 }))).toBe('無法連線至伺服器');
    expect(loginErrorMessage(new HttpErrorResponse({ status: 500, error: { title: 'boom' } }))).toBe('boom');
    expect(loginErrorMessage(new Error('x'))).toBe('登入失敗，請稍後再試');
  });

  it('safeReturnUrl() only allows in-app paths', () => {
    expect(safeReturnUrl('/courses?page=2')).toBe('/courses?page=2');
    expect(safeReturnUrl(undefined)).toBe('/');
    expect(safeReturnUrl('')).toBe('/');
    expect(safeReturnUrl('https://evil.example.com')).toBe('/');
    expect(safeReturnUrl('//evil.example.com')).toBe('/');
    expect(safeReturnUrl('/\\evil.example.com')).toBe('/');
    expect(safeReturnUrl('/login?returnUrl=%2Fx')).toBe('/');
  });
});
