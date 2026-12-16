import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService, AuthUser } from './auth.service';
import { MY_MENU_URL, MenuService, UserMenuGroup, menuLabel } from './menu.service';
import { fakeAuthUser } from '@core/testing/auth-testing';

describe('MenuService', () => {
  const menu: UserMenuGroup[] = [
    {
      pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: 'pi pi-book',
      items: [{ pkid: 5, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: 'pi pi-graduation-cap' }],
    },
  ];

  let user: ReturnType<typeof signal<AuthUser | null>>;
  let http: HttpTestingController;

  function create(initial: AuthUser | null): MenuService {
    user = signal<AuthUser | null>(initial);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: { user } }],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(MenuService);
    TestBed.tick(); // run the sign-in effect
    return service;
  }

  afterEach(() => http.verify());

  it('loads GET /menu-groups/mine when a session is already signed in', () => {
    const service = create(fakeAuthUser());
    expect(service.status()).toBe('loading');

    const req = http.expectOne(MY_MENU_URL);
    expect(req.request.method).toBe('GET');
    req.flush(menu);

    expect(service.groups()).toEqual(menu);
    expect(service.status()).toBe('loaded');
  });

  it('does not load while signed out', () => {
    const service = create(null);

    http.expectNone(MY_MENU_URL);
    expect(service.status()).toBe('idle');
    expect(service.groups()).toEqual([]);
  });

  it('loads on sign-in and clears on sign-out', () => {
    const service = create(null);

    user.set(fakeAuthUser());
    TestBed.tick();
    http.expectOne(MY_MENU_URL).flush(menu);
    expect(service.groups()).toEqual(menu);

    user.set(null);
    TestBed.tick();
    expect(service.groups()).toEqual([]);
    expect(service.status()).toBe('idle');
  });

  it('reloads when a different user signs in, but not when the same user is renamed', () => {
    const service = create(fakeAuthUser({ accessToken: 'token-a' }));
    http.expectOne(MY_MENU_URL).flush(menu);

    user.update((u) => ({ ...u!, userName: 'Renamed' }));
    TestBed.tick();
    http.expectNone(MY_MENU_URL);

    user.set(fakeAuthUser({ userId: 'bob', accessToken: 'token-b' }));
    TestBed.tick();
    http.expectOne(MY_MENU_URL).flush([]);
    expect(service.groups()).toEqual([]);
  });

  it('a failed load leaves an empty menu with status failed', () => {
    const service = create(fakeAuthUser());

    http.expectOne(MY_MENU_URL).flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });

    expect(service.groups()).toEqual([]);
    expect(service.status()).toBe('failed');
  });

  it('reload() fetches again and replaces the menu', () => {
    const service = create(fakeAuthUser());
    http.expectOne(MY_MENU_URL).flush([]);

    service.reload();
    expect(service.status()).toBe('loading');
    http.expectOne(MY_MENU_URL).flush(menu);

    expect(service.groups()).toEqual(menu);
    expect(service.status()).toBe('loaded');
  });

  it('reload() while a load is in flight drops the older response', () => {
    const service = create(fakeAuthUser());
    const first = http.expectOne(MY_MENU_URL);

    service.reload();

    expect(first.cancelled).toBeTrue();
    http.expectOne(MY_MENU_URL).flush(menu);
    expect(service.groups()).toEqual(menu);
  });

  it('menuLabel() shows Chinese then English', () => {
    expect(menuLabel({ labelZh: '課程群組', labelEn: 'Course Group' })).toBe('課程群組 Course Group');
  });
});
