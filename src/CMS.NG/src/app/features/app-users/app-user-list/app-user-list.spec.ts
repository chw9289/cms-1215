import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { AppUser } from '../app-user.model';
import { AppUserService } from '../app-user.service';
import { AppUserList, FILTERS_KEY, PAGE_KEY, SORT_KEY } from './app-user-list';

describe('AppUserList', () => {
  const users: AppUser[] = [
    { pkid: 1, userId: 'admin@example.com', userName: 'System Admin', isActive: true,
      passwordUpdatedTime: '2026-01-10T08:00:00', roleCount: 1, roleIds: [] },
    { pkid: 3, userId: 'jenny', userName: 'Jenny Tsao', isActive: false,
      passwordUpdatedTime: null, roleCount: 2, roleIds: [] },
  ];
  const emptyQuery = { keyword: null, isActive: null, roleId: null, passwordUpdatedFrom: null, passwordUpdatedTo: null };

  let fixture: ComponentFixture<AppUserList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<AppUserService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  async function create(url = '/'): Promise<void> {
    await router.navigateByUrl(url); // sets the root ActivatedRoute's query params
    fixture = TestBed.createComponent(AppUserList);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function openDrawer(): Promise<void> {
    clickPButton(el, 'filter-btn');
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const table = () => fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
  const rows = () => el.querySelectorAll<HTMLElement>('[data-testid="user-row"]');

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<AppUserService>('AppUserService', ['query', 'delete']);
    service.query.and.returnValue(of(users));
    service.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['appRoles']);
    lookups.appRoles.and.returnValue(of([
      { pkid: 1, roleId: 'Admin', roleName: 'Administrator' },
      { pkid: 2, roleId: 'User', roleName: 'User' },
    ]));

    await TestBed.configureTestingModule({
      imports: [AppUserList],
      providers: [
        ...provideTestingDefaults(),
        { provide: AppUserService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  afterEach(() => sessionStorage.clear());

  it('loads roles, queries with empty filters and renders a row per user', async () => {
    await create();

    expect(lookups.appRoles).toHaveBeenCalled();
    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    expect(rows().length).toBe(2);
    expect(rows()[0].textContent).toContain('admin@example.com');
    expect(rows()[0].textContent).toContain('System Admin');
    expect(rows()[1].textContent).toContain('Jenny Tsao');
  });

  it('renders the title, active flag, UTC password time as local and a dash when null', async () => {
    await create();

    expect(el.querySelector('h1')?.textContent).toContain('使用者 AppUser');
    expect(rows()[0].querySelector('[data-testid="active-on"]')).not.toBeNull();
    expect(rows()[1].querySelector('[data-testid="active-on"]')).toBeNull();

    const local = new Date('2026-01-10T08:00:00Z');
    const pad = (n: number) => String(n).padStart(2, '0');
    const expected = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())} ${pad(local.getHours())}:${pad(local.getMinutes())}`;
    expect(rows()[0].textContent).toContain(expected);
    expect(rows()[1].textContent).toContain('—');
  });

  it('never renders a password hash column', async () => {
    await create();
    expect(el.textContent).not.toContain('密碼雜湊');
  });

  it('restores filters, sort and page from session storage', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...emptyQuery, keyword: 'jen', isActive: false, passwordUpdatedFrom: '2026-01-01' }));
    sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'userName', sortOrder: -1 }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

    await create();

    expect(service.query).toHaveBeenCalledOnceWith({ ...emptyQuery, keyword: 'jen', isActive: false, passwordUpdatedFrom: '2026-01-01' });
    expect(table().sortField).toBe('userName');
    expect(table().sortOrder).toBe(-1);
    expect(table().rows).toBe(50);
  });

  it('a ?roleId= query param (AppRole 查看使用者) replaces saved filters and resets paging', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...emptyQuery, keyword: 'old' }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 40, rows: 20 }));

    await create('/?roleId=Admin');

    expect(service.query).toHaveBeenCalledOnceWith({ ...emptyQuery, roleId: 'Admin' });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
  });

  it('searches from the filter drawer: trims keyword, persists filters, resets paging', async () => {
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
    keyword.value = '  jen  ';
    keyword.dispatchEvent(new Event('input'));
    fixture.componentInstance['filters'].isActive = true;
    fixture.componentInstance['filters'].passwordUpdatedTo = new Date(2026, 2, 5);
    clickPButton(document.body, 'search-btn');
    fixture.detectChanges();

    const expected = { ...emptyQuery, keyword: 'jen', isActive: true, passwordUpdatedTo: '2026-03-05' };
    expect(service.query).toHaveBeenCalledOnceWith(expected);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
    expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('3'); // active filter badge
  });

  it('clear resets every filter and re-queries', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...emptyQuery, keyword: 'x', roleId: 'User', isActive: true }));
    await create();
    service.query.calls.reset();

    await openDrawer();
    clickPButton(document.body, 'clear-btn');

    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(emptyQuery);
  });

  it('a slower answer to an older search never replaces the newer one', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...emptyQuery, roleId: 'Editor' }));
    await create();
    const replies: Subject<AppUser[]>[] = [];
    service.query.and.callFake(() => {
      const reply = new Subject<AppUser[]>();
      replies.push(reply);
      return reply;
    });

    fixture.componentInstance['search'](); // #1: role = Editor (slow)
    await openDrawer();
    clickPButton(document.body, 'clear-btn'); // #2: no filters (fast)
    replies[1].next(users);
    replies[0].next([users[0]]);
    fixture.detectChanges();

    expect(rows().length).toBe(users.length);
  });

  it('persists sort and page changes', async () => {
    await create();

    table().onSort.emit({ field: 'userName', order: -1 });
    table().onPage.emit({ first: 10, rows: 10 });

    expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'userName', sortOrder: -1 });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
  });

  describe('navigation and delete', () => {
    beforeEach(() => spyOn(router, 'navigate').and.resolveTo(true));

    it('navigates to add / view / edit pages', async () => {
      await create();

      clickPButton(el, 'add-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/app-users/new']);

      clickPButton(el, 'view-btn', 1);
      expect(router.navigate).toHaveBeenCalledWith(['/app-users', 3]);

      clickPButton(el, 'edit-btn', 0);
      expect(router.navigate).toHaveBeenCalledWith(['/app-users', 1, 'edit']);
    });

    it('deletes after confirmation (message shows pkid and UserId) and reloads the list', async () => {
      await create();
      const confirm = TestBed.inject(ConfirmationService);
      let options: Confirmation | undefined;
      spyOn(confirm, 'confirm').and.callFake((c: Confirmation) => {
        options = c;
        c.accept?.();
        return confirm;
      });
      service.query.calls.reset();

      clickPButton(el, 'delete-btn', 1);

      expect(options?.message).toContain('<b>3</b>「jenny」');
      expect(service.delete).toHaveBeenCalledOnceWith(3);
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
});
