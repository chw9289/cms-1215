import { TestBed } from '@angular/core/testing';
import { provideTestingDefaults } from '@core/testing/test-providers';
import { App } from './app';

describe('App', () => {
  const adminGroup = (el: HTMLElement) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.nav-group')).find((g) => g.textContent?.includes('系統管理 Admin'));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: provideTestingDefaults(),
    }).compileComponents();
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
