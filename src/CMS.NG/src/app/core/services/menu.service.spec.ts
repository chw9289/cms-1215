import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService, AuthUser } from './auth.service';
import { MY_MENU_URL, MenuService, UserMenuGroup, menuLabel } from './menu.service';
import { fakeAuthUser } from '@core/testing/auth-testing';
import { provideRouter } from '@angular/router';

describe('MenuService', () => {
  const menu: UserMenuGroup[] = [
    {
      pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: 'pi pi-book',
      items: [{ pkid: 5, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: 'pi pi-graduation-cap' }],
    },
  ];

  let user: ReturnType<typeof signal<AuthUser | null>>;

  /** AuthService stand-in: roles can be replaced by the menu response, like the real updateRoles(). */
  const auth = () => ({
    user,
    hasRole: (role: string) => user()?.roles.includes(role) ?? false,
    updateRoles: (roles: string[]) => user.update((u) => (u ? { ...u, roles } : u)),
  });
  /** The /mine body: the API's view of the user's roles (default: unchanged since login) and their menu. */
  const mine = (groups: UserMenuGroup[], roles?: string[]) => ({ roles: roles ?? user()?.roles ?? [], groups });
  let http: HttpTestingController;

  function create(initial: AuthUser | null): MenuService {
    user = signal<AuthUser | null>(initial);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth() }],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(MenuService);
    TestBed.tick(); // run the sign-in effect
    return service;
  }

  beforeEach(() => (http = undefined as unknown as HttpTestingController));
  afterEach(() => { if (http) http.verify(); }); // tests that never call create() have no backend

  it('loads GET /menu-groups/mine when a session is already signed in', () => {
    const service = create(fakeAuthUser());
    expect(service.status()).toBe('loading');

    const req = http.expectOne(MY_MENU_URL);
    expect(req.request.method).toBe('GET');
    req.flush(mine(menu));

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
    http.expectOne(MY_MENU_URL).flush(mine(menu));
    expect(service.groups()).toEqual(menu);

    user.set(null);
    TestBed.tick();
    expect(service.groups()).toEqual([]);
    expect(service.status()).toBe('idle');
  });

  it('reloads when a different user signs in, but not when the same user is renamed', () => {
    const service = create(fakeAuthUser({ accessToken: 'token-a' }));
    http.expectOne(MY_MENU_URL).flush(mine(menu));

    user.update((u) => ({ ...u!, userName: 'Renamed' }));
    TestBed.tick();
    http.expectNone(MY_MENU_URL);

    user.set(fakeAuthUser({ userId: 'bob', accessToken: 'token-b' }));
    TestBed.tick();
    http.expectOne(MY_MENU_URL).flush(mine([]));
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
    http.expectOne(MY_MENU_URL).flush(mine([]));

    service.reload();
    expect(service.status()).toBe('loading');
    http.expectOne(MY_MENU_URL).flush(mine(menu));

    expect(service.groups()).toEqual(menu);
    expect(service.status()).toBe('loaded');
  });

  it('reload() while a load is in flight drops the older response', () => {
    const service = create(fakeAuthUser());
    const first = http.expectOne(MY_MENU_URL);

    service.reload();

    expect(first.cancelled).toBeTrue();
    http.expectOne(MY_MENU_URL).flush(mine(menu));
    expect(service.groups()).toEqual(menu);
  });

it('whenSettled() starts the load if the sign-in effect has not run yet, without a second request later', async () => {
    user = signal<AuthUser | null>(fakeAuthUser());
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth() }],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(MenuService);

    let settled = false;
    const done = service.whenSettled().then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBeFalse();
    http.expectOne(MY_MENU_URL).flush(mine(menu));
    await done;

    expect(service.status()).toBe('loaded');
    TestBed.tick(); // the effect now sees the same token: no reload
    http.expectNone(MY_MENU_URL);
  });

  it('whenSettled() resolves after a failed load too', async () => {
    const service = create(fakeAuthUser());
    const done = service.whenSettled();
    http.expectOne(MY_MENU_URL).flush(null, { status: 500, statusText: 'Server Error' });
    await done;
    expect(service.status()).toBe('failed');
  });

  it('whenSettled() resolves at once when signed out or already loaded', async () => {
    const service = create(null);
    await service.whenSettled();
    http.expectNone(MY_MENU_URL);

    user.set(fakeAuthUser());
    TestBed.tick();
    http.expectOne(MY_MENU_URL).flush(mine(menu));
    await service.whenSettled();
    http.expectNone(MY_MENU_URL);
  });

  it('whenSettled() waiting during a sign-out resolves', async () => {
    const service = create(fakeAuthUser());
    const req = http.expectOne(MY_MENU_URL);
    const done = service.whenSettled();
    user.set(null);
    TestBed.tick();
    await done;
    expect(service.status()).toBe('idle');
    expect(req.cancelled).toBeTrue();
    expect(http.match(MY_MENU_URL).length).toBe(0);
  });

  it("landingUrl() is the first item's route, or /profile for an empty menu", () => {
    const service = create(fakeAuthUser());
    expect(service.landingUrl()).toBe('/profile');
    http.expectOne(MY_MENU_URL).flush(mine(menu));
    expect(service.landingUrl()).toBe('/courses');
  });

  it('drops items whose page needs a role the user lacks (route data requiredRole), and groups left empty', () => {
    user = signal<AuthUser | null>(fakeAuthUser({ roles: ['Editor'] }));
    const hasRole = (role: string) => user()!.roles.includes(role);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'menu-groups', data: { requiredRole: 'Admin' }, children: [] }, { path: 'courses', children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { ...auth(), hasRole } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(MenuService);
    TestBed.tick();

    http.expectOne(MY_MENU_URL).flush(mine([
      { pkid: 2, labelZh: '系統管理', labelEn: 'Admin', icon: null, items: [{ pkid: 8, labelZh: '選單管理', labelEn: 'Menu', route: '/menu-groups', icon: null }] },
      ...menu,
    ]));

    expect(service.groups()).toEqual(menu);
    expect(service.landingUrl()).toBe('/courses');
  });

  it('takes the roles the API reports (a promotion or demotion since login) before filtering the menu', () => {
    user = signal<AuthUser | null>(fakeAuthUser({ roles: ['Editor'] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'menu-groups', data: { requiredRole: 'Admin' }, children: [] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(MenuService);
    TestBed.tick();

    const adminGroup: UserMenuGroup = { pkid: 2, labelZh: '系統管理', labelEn: 'Admin', icon: null,
      items: [{ pkid: 8, labelZh: '選單管理', labelEn: 'Menu', route: '/menu-groups', icon: null }] };
    http.expectOne(MY_MENU_URL).flush(mine([adminGroup], ['Editor', 'Admin'])); // promoted since login

    expect(user()!.roles).toEqual(['Editor', 'Admin']);
    expect(service.groups()).toEqual([adminGroup]);
  });

  describe('canOpen()', () => {
    it('opens only pages of the loaded menu, by their first URL segment', () => {
      const service = create(fakeAuthUser({ roles: ['Editor'] }));
      expect(service.canOpen('/courses')).toBeFalse(); // still loading

      http.expectOne(MY_MENU_URL).flush(mine(menu));

      expect(service.canOpen('/courses')).toBeTrue();
      expect(service.canOpen('/courses/5/edit?tab=1')).toBeTrue();
      expect(service.canOpen('/token-usages')).toBeFalse();
    });

    it('opens nothing when the menu failed to load', () => {
      const service = create(fakeAuthUser({ roles: ['Editor'] }));
      http.expectOne(MY_MENU_URL).flush('boom', { status: 500, statusText: 'Server Error' });

      expect(service.canOpen('/courses')).toBeFalse();
    });

    it('opens every page for an Admin', () => {
      const service = create(fakeAuthUser({ roles: ['Admin'] }));

      expect(service.canOpen('/token-dashboard')).toBeTrue();
      http.expectOne(MY_MENU_URL).flush(mine([]));
      expect(service.canOpen('/token-dashboard')).toBeTrue();
    });
  });

  it('menuLabel() shows Chinese then English', () => {
    expect(menuLabel({ labelZh: '課程群組', labelEn: 'Course Group' })).toBe('課程群組 Course Group');
  });
});
