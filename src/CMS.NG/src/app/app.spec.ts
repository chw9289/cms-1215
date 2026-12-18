import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, AuthUser } from '@core/services/auth.service';
import { MenuService, UserMenuGroup } from '@core/services/menu.service';
import { NARROW_SCREEN } from '@core/services/narrow-screen';
import { fakeAuthUser } from '@core/testing/auth-testing';
import { provideTestingDefaults } from '@core/testing/test-providers';
import { App } from './app';

describe('App', () => {
  const adminGroup = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.nav-group')).find((g) => g.textContent?.includes('系統管理 Admin'));

  /** What GET /menu-groups/mine returned for an Admin (the API does the filtering). */
  const adminMenu: UserMenuGroup[] = [
    {
      pkid: 1, labelZh: '首頁', labelEn: 'Home', icon: 'pi pi-home',
      items: [{ pkid: 1, labelZh: '上稿作業', labelEn: 'FeaturedPromoItem', route: '/featured-promo-items', icon: 'pi pi-megaphone' }],
    },
    {
      pkid: 2, labelZh: '系統管理', labelEn: 'Admin', icon: 'pi pi-shield',
      items: [
        { pkid: 2, labelZh: '角色', labelEn: 'AppRole', route: '/app-roles', icon: 'pi pi-id-card' },
        { pkid: 3, labelZh: '使用者', labelEn: 'AppUser', route: '/app-users', icon: 'pi pi-user' },
      ],
    },
    {
      pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: 'pi pi-book',
      items: [
        { pkid: 5, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: 'pi pi-graduation-cap' },
        { pkid: 6, labelZh: '合作廠商', labelEn: 'Partner', route: '/partners', icon: null },
      ],
    },
  ];

  let user: ReturnType<typeof signal<AuthUser | null>>;
  let groups: ReturnType<typeof signal<UserMenuGroup[]>>;
  let logout: jasmine.Spy;
  let narrow: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    user = signal<AuthUser | null>(fakeAuthUser({ userId: 'helen', userName: 'Helen Lin', roles: ['Admin'] }));
    logout = jasmine.createSpy('logout').and.callFake(() => user.set(null));
    groups = signal<UserMenuGroup[]>(adminMenu);
    narrow = signal(false);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...provideTestingDefaults(),
        { provide: AuthService, useValue: { user, logout } },
        { provide: MenuService, useValue: { groups } },
        { provide: NARROW_SCREEN, useValue: narrow },
      ],
    }).compileComponents();
  });

  function render(): { fixture: ReturnType<typeof TestBed.createComponent<App>>; el: HTMLElement } {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  describe('sidebar menu (from MenuService)', () => {
    it('renders the groups and items in the order the API returned, labelled "{Zh} {En}"', () => {
      const { el } = render();

      const groupLabels = Array.from(el.querySelectorAll('.nav-group .nav-label')).map((g) => g.textContent?.trim());
      expect(groupLabels).toEqual(['首頁 Home', '系統管理 Admin', '課程管理 Course']);
      const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('a.nav-item'));
      expect(links.map((a) => a.getAttribute('href'))).toEqual([
        '/featured-promo-items', '/app-roles', '/app-users', '/courses', '/partners',
      ]);
      expect(links[1].textContent?.trim()).toBe('角色 AppRole');
      expect(links[4].textContent?.trim()).toBe('合作廠商 Partner');
    });

    it('shows each entry\'s icon, and none when the icon is null', () => {
      const { el } = render();

      expect(adminGroup(el)!.querySelector('i')!.className).toBe('pi pi-shield');
      expect(el.querySelector('a.nav-item[href="/app-roles"] i')!.className).toBe('pi pi-id-card');
      expect(el.querySelector('a.nav-item[href="/partners"] i')!.className).toBe('');
    });

    it('shows only what the API returned: no 系統管理 group for a non-Admin menu', () => {
      groups.set([adminMenu[0], adminMenu[2]]);
      const { el } = render();

      expect(adminGroup(el)).toBeUndefined();
      expect(el.querySelector('a.nav-item[href="/app-roles"]')).toBeNull();
      expect(el.querySelector('a.nav-item[href="/courses"]')).not.toBeNull();
    });

    it('renders no menu entries for an empty menu, but keeps the user panel', () => {
      groups.set([]);
      const { el } = render();

      expect(el.querySelectorAll('.nav-group').length).toBe(0);
      expect(el.querySelector('[data-testid="my-profile-link"]')).not.toBeNull();
    });

    it('follows the menu when it is reloaded', () => {
      const { fixture, el } = render();
      expect(adminGroup(el)).toBeDefined();

      groups.set([adminMenu[2]]);
      fixture.detectChanges();

      expect(adminGroup(el)).toBeUndefined();
      expect(el.querySelectorAll('.nav-group').length).toBe(1);
    });

    it('keeps a collapsed group collapsed when the menu reloads', () => {
      const { fixture, el } = render();
      adminGroup(el)!.click();
      fixture.detectChanges();

      groups.set(adminMenu.map((g) => ({ ...g, items: [...g.items] })));
      fixture.detectChanges();

      expect(el.querySelector('a.nav-item[href="/app-roles"]')).toBeNull();
      expect(adminGroup(el)!.getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('hides the sidebar when signed out (login page renders alone)', () => {
    user.set(null);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.sidebar')).toBeNull();
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });

  it('shows the signed-in user in the sidebar', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const panel = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="current-user"]');

    expect(panel?.textContent).toContain('Helen Lin');
    expect(panel?.textContent).toContain('helen');
  });

  it('links the user panel to My Profile, also when the sidebar is collapsed', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const link = () => el.querySelector<HTMLAnchorElement>('[data-testid="my-profile-link"]');

    expect(link()?.getAttribute('href')).toBe('/profile');
    expect(link()?.textContent).toContain('Helen Lin');

    el.querySelector<HTMLButtonElement>('.brand .icon-btn')!.click();
    fixture.detectChanges();
    expect(link()?.getAttribute('href')).toBe('/profile');
    expect(el.querySelector('[data-testid="current-user"]')).toBeNull();
  });

  it('shows the new name when the signed-in user is renamed', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    user.update((u) => ({ ...u!, userName: 'Helen Wang' }));
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="current-user"] .user-name')?.textContent?.trim()).toBe('Helen Wang');
  });

  it('logout signs out and goes to /login', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    el.querySelector<HTMLButtonElement>('[data-testid="logout-btn"]')!.click();
    fixture.detectChanges();

    expect(logout).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login']);
    expect(el.querySelector('.sidebar')).toBeNull();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('collapses and expands one menu group without affecting the others', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const adminLink = () => el.querySelector('a.nav-item[href="/app-roles"]');

    adminGroup(el)!.click();
    fixture.detectChanges();
    expect(adminLink()).toBeNull();
    expect(el.querySelector('a.nav-item[href="/partners"]')).not.toBeNull();

    adminGroup(el)!.click();
    fixture.detectChanges();
    expect(adminLink()).not.toBeNull();
  });

  describe('on a phone-narrow window (#34)', () => {
    const q = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const sidebar = (el: HTMLElement) => el.querySelector<HTMLElement>('.sidebar')!;

    function renderNarrow() {
      narrow.set(true);
      const r = render();
      document.body.appendChild(r.el); // focus needs the element in the document
      return r;
    }

    afterEach(() => document.querySelectorAll('app-root, [ng-version]').forEach((e) => e.remove()));

    it('keeps the side-by-side layout with no top bar on wider windows', () => {
      const { el } = render();

      expect(q(el, 'menu-btn')).toBeNull();
      expect(sidebar(el).hasAttribute('inert')).toBeFalse();
      expect(el.querySelector('.layout')!.classList).not.toContain('narrow');
    });

    it('hides the sidebar behind a menu button, out of the tab order', () => {
      const { el } = renderNarrow();

      expect(el.querySelector('.layout')!.classList).toContain('narrow');
      expect(q(el, 'menu-btn')!.getAttribute('aria-expanded')).toBe('false');
      expect(sidebar(el).hasAttribute('inert')).toBeTrue();
      expect(q(el, 'drawer-backdrop')).toBeNull();
    });

    it('opens the drawer with full labels and moves focus into it', () => {
      const { fixture, el } = renderNarrow();
      expect(q(el, 'collapse-btn')).toBeNull();

      q(el, 'menu-btn')!.click();
      fixture.detectChanges(); // renders the open drawer; afterNextRender then moves focus

      expect(q(el, 'menu-btn')!.getAttribute('aria-expanded')).toBe('true');
      expect(sidebar(el).hasAttribute('inert')).toBeFalse();
      expect(sidebar(el).getAttribute('aria-modal')).toBe('true');
      expect(q(el, 'drawer-backdrop')).not.toBeNull();
      expect(el.querySelector('.nav-group .nav-label')!.textContent).toContain('首頁 Home');
      expect(document.activeElement).toBe(q(el, 'drawer-close'));
    });

    for (const [how, close] of [
      ['the backdrop', (el: HTMLElement) => q(el, 'drawer-backdrop')!.click()],
      ['the close button', (el: HTMLElement) => q(el, 'drawer-close')!.click()],
      ['Esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))],
    ] as const) {
      it(`closes with ${how} and returns focus to the menu button`, () => {
        const { fixture, el } = renderNarrow();
        q(el, 'menu-btn')!.click();
        fixture.detectChanges();

        close(el);
        fixture.detectChanges();

        expect(sidebar(el).hasAttribute('inert')).toBeTrue();
        expect(q(el, 'drawer-backdrop')).toBeNull();
        expect(document.activeElement).toBe(q(el, 'menu-btn'));
      });
    }

    it('closes after navigating, e.g. picking a menu item', async () => {
      const { fixture, el } = renderNarrow();
      q(el, 'menu-btn')!.click();
      fixture.detectChanges();

      await TestBed.inject(Router).navigateByUrl('/');
      fixture.detectChanges();

      expect(sidebar(el).hasAttribute('inert')).toBeTrue();
    });

    it('shows full labels in the drawer even when the wide sidebar was collapsed to icons', () => {
      const { fixture, el } = render();
      q(el, 'collapse-btn')!.click();
      fixture.detectChanges();
      expect(el.querySelector('.nav-group .nav-label')).toBeNull();

      narrow.set(true);
      fixture.detectChanges();

      expect(el.querySelector('.nav-group .nav-label')).not.toBeNull();
      expect(el.querySelector('[data-testid="current-user"]')).not.toBeNull();
    });

    it('drops the drawer when the window widens', () => {
      const { fixture, el } = renderNarrow();
      q(el, 'menu-btn')!.click();
      fixture.detectChanges();

      narrow.set(false);
      fixture.detectChanges();

      expect(q(el, 'menu-btn')).toBeNull();
      expect(q(el, 'drawer-backdrop')).toBeNull();
      expect(el.querySelector('.layout')!.classList).not.toContain('drawer-open');
      expect(sidebar(el).hasAttribute('inert')).toBeFalse();
    });
  });
});
