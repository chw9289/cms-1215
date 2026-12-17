import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, AuthUser } from '@core/services/auth.service';
import { MenuService, UserMenuGroup } from '@core/services/menu.service';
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

  beforeEach(async () => {
    user = signal<AuthUser | null>(fakeAuthUser({ userId: 'helen', userName: 'Helen Lin', roles: ['Admin'] }));
    logout = jasmine.createSpy('logout').and.callFake(() => user.set(null));
    groups = signal<UserMenuGroup[]>(adminMenu);
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        ...provideTestingDefaults(),
        { provide: AuthService, useValue: { user, logout } },
        { provide: MenuService, useValue: { groups } },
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
});
