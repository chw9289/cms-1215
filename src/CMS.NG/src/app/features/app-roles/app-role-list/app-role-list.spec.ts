import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { AppRole } from '../app-role.model';
import { AppRoleService } from '../app-role.service';
import { AppRoleList, FILTERS_KEY, PAGE_KEY, SORT_KEY } from './app-role-list';

describe('AppRoleList', () => {
  const roles: AppRole[] = [
    { pkid: 1, roleId: 'Admin', roleName: 'Administrator', permissionLevel: 1, description: '系統管理員', userCount: 3, userIds: [] },
    { pkid: 2, roleId: 'User', roleName: 'User', permissionLevel: 100, description: '一般使用者', userCount: 9, userIds: [] },
  ];
  const emptyQuery = { keyword: null, permissionLevelFrom: null, permissionLevelTo: null };

  let fixture: ComponentFixture<AppRoleList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppRoleService>;
  let router: Router;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(AppRoleList);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppRoleService>('AppRoleService', ['query', 'delete']);
    service.query.and.returnValue(of(roles));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [AppRoleList],
      providers: [...provideTestingDefaults(), { provide: AppRoleService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => sessionStorage.clear());

  it('queries with empty filters on init and renders a row per role', async () => {
    await create();

    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    const rows = el.querySelectorAll('[data-testid="role-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Admin');
    expect(rows[0].textContent).toContain('Administrator');
    expect(rows[1].textContent).toContain('一般使用者');
  });

  it('renders the page title and paging report', async () => {
    await create();

    expect(el.querySelector('h1')?.textContent).toContain('角色 AppRole');
    expect(el.textContent).toContain('1–2 筆，共 2 筆');
  });

  it('restores filters, sort and page from session storage', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'adm', permissionLevelFrom: 1, permissionLevelTo: null }));
    sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'permissionLevel', sortOrder: -1 }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

    await create();

    expect(service.query).toHaveBeenCalledWith({ keyword: 'adm', permissionLevelFrom: 1, permissionLevelTo: null });
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
    expect(table.sortField).toBe('permissionLevel');
    expect(table.sortOrder).toBe(-1);
    expect(table.rows).toBe(50);
  });

  it('searches from the filter drawer: trims keyword, persists filters, resets paging', async () => {
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
    await create();
    service.query.calls.reset();

    clickPButton(el, 'filter-btn');
    fixture.detectChanges();
    await fixture.whenStable();

    const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
    keyword.value = '  adm  ';
    keyword.dispatchEvent(new Event('input'));
    clickPButton(document.body, 'search-btn');
    fixture.detectChanges();

    const expected = { keyword: 'adm', permissionLevelFrom: null, permissionLevelTo: null };
    expect(service.query).toHaveBeenCalledOnceWith(expected);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
    expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('1'); // active filter badge
  });

  it('clear resets every filter and re-queries', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'x', permissionLevelFrom: 5, permissionLevelTo: 9 }));
    await create();
    service.query.calls.reset();

    clickPButton(el, 'filter-btn');
    fixture.detectChanges();
    await fixture.whenStable();
    clickPButton(document.body, 'clear-btn');

    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(emptyQuery);
  });

  it('a slower answer to an older search never replaces the newer one', async () => {
    await create();
    const replies: Subject<AppRole[]>[] = [];
    service.query.and.callFake(() => {
      const reply = new Subject<AppRole[]>();
      replies.push(reply);
      return reply;
    });

    fixture.componentInstance['search'](); // #1 (slow)
    fixture.componentInstance['search'](); // #2 (fast)
    replies[1].next(roles);
    replies[0].next([roles[0]]);
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="role-row"]').length).toBe(roles.length);
  });

  it('persists sort and page changes', async () => {
    await create();
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;

    table.onSort.emit({ field: 'roleName', order: -1 });
    table.onPage.emit({ first: 10, rows: 10 });

    expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'roleName', sortOrder: -1 });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
  });

  it('navigates to add / view / edit pages', async () => {
    await create();

    clickPButton(el, 'add-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles/new']);

    clickPButton(el, 'view-btn', 1);
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles', 2]);

    clickPButton(el, 'edit-btn', 0);
    expect(router.navigate).toHaveBeenCalledWith(['/app-roles', 1, 'edit']);
  });

  it('deletes after confirmation and reloads the list', async () => {
    await create();
    const confirm = TestBed.inject(ConfirmationService);
    let options: Confirmation | undefined;
    spyOn(confirm, 'confirm').and.callFake((c: Confirmation) => {
      options = c;
      c.accept?.();
      return confirm;
    });
    service.query.calls.reset();

    clickPButton(el, 'delete-btn', 0);

    expect(options?.message).toContain('<b>1</b>「Admin」');
    expect(service.delete).toHaveBeenCalledOnceWith(1);
    expect(service.query).toHaveBeenCalledTimes(1);
  });

  it('does not delete when the confirmation is rejected', async () => {
    await create();
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.reject?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn', 0);

    expect(service.delete).not.toHaveBeenCalled();
  });
});
