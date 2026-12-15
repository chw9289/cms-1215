import { TestBed } from '@angular/core/testing';
import { provideTestingDefaults } from '@core/testing/test-providers';
import { App } from './app';

describe('App', () => {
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

    expect(el.querySelector('.nav-group')?.textContent).toContain('系統管理 Admin');
    const link = el.querySelector<HTMLAnchorElement>('a.nav-item');
    expect(link?.textContent).toContain('角色 AppRole');
    expect(link?.getAttribute('href')).toBe('/app-roles');
  });

  it('collapses and expands the menu group', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    el.querySelector<HTMLButtonElement>('.nav-group')!.click();
    fixture.detectChanges();
    expect(el.querySelector('a.nav-item')).toBeNull();

    el.querySelector<HTMLButtonElement>('.nav-group')!.click();
    fixture.detectChanges();
    expect(el.querySelector('a.nav-item')).not.toBeNull();
  });
});
