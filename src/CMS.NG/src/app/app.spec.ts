import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService, AuthUser } from '@core/services/auth.service';
import { fakeAuthUser } from '@core/testing/auth-testing';
import { provideTestingDefaults } from '@core/testing/test-providers';
import { App } from './app';

describe('App', () => {
  const adminGroup = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.nav-group')).find((g) => g.textContent?.includes('系統管理 Admin'));

  let user: ReturnType<typeof signal<AuthUser | null>>;
  let logout: jasmine.Spy;

  beforeEach(async () => {
    user = signal<AuthUser | null>(fakeAuthUser({ userId: 'helen', userName: 'Helen Lin', roles: ['Admin'] }));
    logout = jasmine.createSpy('logout').and.callFake(() => user.set(null));
    const hasRole = (role: string) => user()?.roles.some((r) => r.toLowerCase() === role.toLowerCase()) ?? false;
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [...provideTestingDefaults(), { provide: AuthService, useValue: { user, logout, hasRole } }],
    }).compileComponents();
  });

  describe('系統管理 Admin menu group', () => {
    function render(roles: string[]): HTMLElement {
      user.set(fakeAuthUser({ roles }));
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('shows for a user whose roles include Admin', () => {
      const el = render(['Editor', 'Admin']);
      expect(adminGroup(el)).toBeDefined();
      expect(el.querySelector('a.nav-item[href="/app-users"]')).not.toBeNull();
    });

    it('is hidden for users without the Admin role, other groups stay', () => {
      const el = render(['Editor', 'User']);
      expect(adminGroup(el)).toBeUndefined();
      expect(el.querySelector('a.nav-item[href="/app-roles"]')).toBeNull();
      expect(el.querySelector('a.nav-item[href="/app-users"]')).toBeNull();
      expect(el.querySelector('a.nav-item[href="/publish-statuses"]')).toBeNull();
      expect(el.querySelector('a.nav-item[href="/featured-promo-items"]')).not.toBeNull();
      expect(el.querySelector('a.nav-item[href="/courses"]')).not.toBeNull();
    });

    it('is hidden for a user with no roles', () => {
      expect(adminGroup(render([]))).toBeUndefined();
    });

    it('follows the signed-in user when it changes', () => {
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(adminGroup(el)).toBeDefined();

      user.set(fakeAuthUser({ roles: ['User'] }));
      fixture.detectChanges();
      expect(adminGroup(el)).toBeUndefined();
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

  it('renders the 系統管理 Admin group with the 角色 AppRole menu item', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(adminGroup(el)).toBeDefined();
    const link = el.querySelector<HTMLAnchorElement>('a.nav-item[href="/app-roles"]');
    expect(link?.textContent).toContain('角色 AppRole');
    expect(link?.getAttribute('href')).toBe('/app-roles');
  });

  it('renders the 課程管理 Course group with the 合作廠商 Partner menu item', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const groups = Array.from(el.querySelectorAll('.nav-group')).map((g) => g.textContent?.trim());
    expect(groups).toContain('課程管理 Course');
    const link = el.querySelector<HTMLAnchorElement>('a.nav-item[href="/partners"]');
    expect(link?.textContent).toContain('合作廠商 Partner');
    const groupLink = el.querySelector<HTMLAnchorElement>('a.nav-item[href="/course-groups"]');
    expect(groupLink?.textContent).toContain('課程群組 Course Group');
    const courseLink = el.querySelector<HTMLAnchorElement>('a.nav-item[href="/courses"]');
    expect(courseLink?.textContent).toContain('課程 Course');
  });

  it('renders the 首頁 Home group first, with the 上稿作業 FeaturedPromoItem menu item', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.nav-group')?.textContent).toContain('首頁 Home');
    const link = el.querySelector<HTMLAnchorElement>('a.nav-item[href="/featured-promo-items"]');
    expect(link?.textContent).toContain('上稿作業 FeaturedPromoItem');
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
