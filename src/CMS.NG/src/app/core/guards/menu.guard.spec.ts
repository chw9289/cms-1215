import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MessageService } from 'primeng/api';
import { ADMIN_ROLE, AuthService, AuthUser } from '@core/services/auth.service';
import { MY_MENU_URL, MenuService, UserMenuGroup } from '@core/services/menu.service';
import { fakeAuthUser } from '@core/testing/auth-testing';
import { MenuRouteData, roleLockedRoutes } from '@core/services/menu-routes';
import { landingGuard, menuGuard } from './menu.guard';

@Component({ template: 'page' })
class Page {}

const menuFree: MenuRouteData = { menuFree: true };

/** Same shape as app.routes.ts: componentless feature parents with list / :id / :id/edit children. */
const routes: Routes = [
  {
    path: '',
    canActivateChild: [menuGuard],
    children: [
      { path: '', pathMatch: 'full', data: menuFree, canActivate: [landingGuard], children: [] },
      { path: 'courses', children: [{ path: '', component: Page }, { path: ':id/edit', component: Page }] },
      { path: 'partners', component: Page },
      { path: 'app-roles', component: Page },
      { path: 'menu-groups', data: { requiredRole: ADMIN_ROLE } satisfies MenuRouteData, component: Page },
      { path: 'profile', data: menuFree, component: Page },
      { path: '**', data: menuFree, canActivate: [landingGuard], children: [] },
    ],
  },
];

const item = (pkid: number, route: string) => ({ pkid, labelZh: route, labelEn: route, route, icon: null });

describe('menuGuard / landingGuard', () => {
  /** A non-Admin menu: /courses and /menu-groups granted; /partners, /app-roles not. */
  const userMenu: UserMenuGroup[] = [
    { pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: null, items: [item(5, '/courses')] },
    { pkid: 2, labelZh: '系統管理', labelEn: 'Admin', icon: null, items: [item(9, '/menu-groups')] },
  ];

  let user: ReturnType<typeof signal<AuthUser | null>>;
  let http: HttpTestingController;
  let harness: RouterTestingHarness;
  let toast: jasmine.Spy;

  async function setup(roles: string[] | null): Promise<void> {
    user = signal<AuthUser | null>(roles ? fakeAuthUser({ roles }) : null);
    const hasRole = (role: string) => user()?.roles.some((r) => r.toLowerCase() === role.toLowerCase()) ?? false;
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            user, hasRole, isAuthenticated: () => user() !== null,
            updateRoles: (roles: string[]) => user.update((u) => (u ? { ...u, roles } : u)),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    toast = spyOn(TestBed.inject(MessageService), 'add');
    harness = await RouterTestingHarness.create();
  }

  /** Navigates; answers the menu request if the navigation is the one that starts it. */
  async function go(url: string, menu: UserMenuGroup[] | 'fail' = userMenu, currentRoles?: string[]): Promise<string> {
    const nav = harness.navigateByUrl(url);
    await new Promise((r) => setTimeout(r));
    for (const req of http.match(MY_MENU_URL)) {
      if (menu === 'fail') req.flush({ message: 'boom' }, { status: 500, statusText: 'Server Error' });
      else req.flush({ roles: currentRoles ?? user()?.roles ?? [], groups: menu });
    }
    await nav;
    return TestBed.inject(Router).url;
  }

  const deniedToast = () => jasmine.objectContaining({ severity: 'warn', summary: '無權限' });

  afterEach(() => http.verify());

  describe('a non-Admin user', () => {
    beforeEach(() => setup(['User']));

    it('opens a page in their menu, and its sub-routes', async () => {
      expect(await go('/courses')).toBe('/courses');
      expect(await go('/courses/5/edit')).toBe('/courses/5/edit');
      expect(toast).not.toHaveBeenCalled();
    });

    it('typing the URL of a page not in their menu lands them on their first menu item with a 「無權限」 toast', async () => {
      expect(await go('/partners')).toBe('/courses');
      expect(toast).toHaveBeenCalledOnceWith(deniedToast());
    });

    it('waits for the menu on the first navigation (app start) instead of blocking', async () => {
      expect(TestBed.inject(MenuService).status()).not.toBe('loaded');
      expect(await go('/courses/7/edit')).toBe('/courses/7/edit');
    });

    it('matches the first URL segment exactly: an item for /course does not open /courses', async () => {
      const prefixMenu = [{ ...userMenu[0], items: [item(5, '/course'), item(6, '/partners')] }];
      expect(await go('/courses/5/edit', prefixMenu)).toBe('/profile'); // /course has no page here: landing falls back to My Profile
      expect(toast).toHaveBeenCalledWith(deniedToast());
    });

    it('opens menu-free pages (My Profile) without a menu item', async () => {
      expect(await go('/profile', [])).toBe('/profile');
      expect(toast).not.toHaveBeenCalled();
    });

    it('is refused an Admin-only page even when it is in their menu', async () => {
      expect(await go('/menu-groups')).toBe('/courses');
      expect(toast).toHaveBeenCalledOnceWith(deniedToast());
    });

    it('an Admin-only item granted to them is left out of their menu, so it is never their landing page', async () => {
      const adminFirst = [userMenu[1], userMenu[0]];
      expect(await go('/', adminFirst)).toBe('/courses');
      expect(TestBed.inject(MenuService).groups().flatMap((g) => g.items.map((i) => i.route))).toEqual(['/courses']);
    });

    it('when their only item is Admin-only, both landing and the refused page end on My Profile (no loop)', async () => {
      expect(await go('/', [userMenu[1]])).toBe('/profile');
      expect(await go('/menu-groups')).toBe('/profile');
      expect(toast).toHaveBeenCalledOnceWith(deniedToast());
    });

    it('promoted to Admin since login: opens Admin-only pages without signing in again', async () => {
      expect(await go('/menu-groups', userMenu, ['User', 'Admin'])).toBe('/menu-groups');
      expect(toast).not.toHaveBeenCalled();
    });

    it('with an empty menu, lands on My Profile', async () => {
      expect(await go('/courses', [])).toBe('/profile');
      expect(toast).toHaveBeenCalledOnceWith(deniedToast());
    });

    it('fails closed when the menu cannot be loaded: menu pages blocked, My Profile still opens', async () => {
      expect(await go('/courses', 'fail')).toBe('/profile');
      expect(toast).toHaveBeenCalledWith(deniedToast());
      expect(await go('/profile')).toBe('/profile');
    });
  });

  describe('landing page', () => {
    beforeEach(() => setup(['User']));

    it("'' goes to the first item of the user's menu, without a toast", async () => {
      expect(await go('/')).toBe('/courses');
      expect(toast).not.toHaveBeenCalled();
    });

    it("'' goes to My Profile when the menu is empty", async () => {
      expect(await go('/', [])).toBe('/profile');
    });

    it('a first menu item whose route has no page lands on My Profile instead of looping', async () => {
      const broken = [{ ...userMenu[0], items: [item(5, '/no-page-yet'), item(6, '/courses')] }];
      expect(await go('/', broken)).toBe('/profile');
    });

    it('unknown URLs go to the landing page too', async () => {
      expect(await go('/no-such-page/1')).toBe('/courses');
      expect(toast).not.toHaveBeenCalled();
    });
  });

  describe('an Admin demoted since login (the token still says Admin)', () => {
    beforeEach(() => setup(['Admin']));

    it('is refused Admin-only pages and pages outside their menu, as the API now sees them', async () => {
      expect(await go('/menu-groups', userMenu, ['User'])).toBe('/courses');
      expect(await go('/partners')).toBe('/courses');
      expect(toast).toHaveBeenCalledTimes(2);
    });
  });

  describe('an Admin', () => {
    beforeEach(() => setup(['Editor', 'admin']));

    it('opens every page, also ones not in their menu (e.g. an inactive item) and Admin-only pages', async () => {
      expect(await go('/partners', [userMenu[0]])).toBe('/partners');
      expect(await go('/app-roles')).toBe('/app-roles');
      expect(await go('/menu-groups')).toBe('/menu-groups');
      expect(toast).not.toHaveBeenCalled();
    });

    it('still opens pages when the menu failed to load', async () => {
      expect(await go('/courses', 'fail')).toBe('/courses');
    });
  });

  it('stays quiet for a signed-out user (authGuard handles them)', async () => {
    await setup(null);
    const result = await TestBed.runInInjectionContext(() =>
      menuGuard({ data: {} } as ActivatedRouteSnapshot, { url: '/courses' } as RouterStateSnapshot),
    );
    expect(result).toBeTrue();
    expect(toast).not.toHaveBeenCalled();
  });

  it('stays quiet when the session is rejected while the menu loads (authInterceptor handles it)', async () => {
    await setup(['User']);
    const result = TestBed.runInInjectionContext(() =>
      menuGuard({ data: {} } as ActivatedRouteSnapshot, { url: '/partners' } as RouterStateSnapshot),
    );
    // What authInterceptor does on the 401: sign out, then the menu call fails.
    user.set(null);
    http.expectOne(MY_MENU_URL).flush({ message: 'expired' }, { status: 401, statusText: 'Unauthorized' });

    expect(await result).toBeFalse();
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('roleLockedRoutes', () => {
  it('maps the first segment of every route with requiredRole to that role, at any depth', () => {
    const locked = roleLockedRoutes([
      { path: 'login' },
      {
        path: '',
        children: [
          { path: '', children: [] },
          { path: 'courses', children: [{ path: ':id/edit' }] },
          { path: 'menu-groups', data: { requiredRole: 'Admin' } },
          { path: 'reports', children: [{ path: 'secret', data: { requiredRole: 'Auditor' } }] },
          { path: '**', data: { requiredRole: 'Admin' } },
        ],
      },
    ]);

    expect([...locked]).toEqual([['/menu-groups', 'Admin'], ['/reports', 'Auditor']]);
  });

  it('reads the real route table: the menu, role and user pages are Admin-only', async () => {
    const { routes } = await import('../../app.routes');
    const locked = roleLockedRoutes(routes);

    expect(locked.get('/menu-groups')).toBe('Admin');
    expect(locked.get('/menu-authorizations')).toBe('Admin');
    expect(locked.get('/app-roles')).toBe('Admin');
    expect(locked.get('/app-users')).toBe('Admin');
    expect(locked.has('/courses')).toBeFalse();
  });
});
