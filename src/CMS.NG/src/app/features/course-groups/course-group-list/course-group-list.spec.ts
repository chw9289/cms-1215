import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';
import { FILTERS_KEY, PAGE_KEY, CourseGroupList, SORT_KEY } from './course-group-list';

describe('CourseGroupList', () => {
  const groups: CourseGroup[] = [
    { pkid: 2, description: '資訊安全 Security' },
    { pkid: 1, description: 'A<b>&Co' },
  ];

  let fixture: ComponentFixture<CourseGroupList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseGroupService>;
  let router: Router;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(CourseGroupList);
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

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['query', 'delete']);
    service.query.and.returnValue(of(groups));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [CourseGroupList],
      providers: [...provideTestingDefaults(), { provide: CourseGroupService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => sessionStorage.clear());

  it('queries with an empty filter on init and renders a row per course group', async () => {
    await create();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
    const rows = el.querySelectorAll('[data-testid="course-group-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('資訊安全 Security');
    expect(rows[1].textContent).toContain('A<b>&Co');
    expect(el.querySelector('h1')?.textContent).toContain('課程群組 Course Group');
    expect(el.textContent).toContain('1–2 筆，共 2 筆');
  });

  it('defaults to pkid descending', async () => {
    await create();
    expect(table().sortField).toBe('pkid');
    expect(table().sortOrder).toBe(-1);
  });

  it('restores filters, sort and page from session storage', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'cloud' }));
    sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'description', sortOrder: 1 }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

    await create();

    expect(service.query).toHaveBeenCalledWith({ keyword: 'cloud' });
    expect(table().sortField).toBe('description');
    expect(table().sortOrder).toBe(1);
    expect(table().rows).toBe(50);
  });

  it('searches from the drawer: trims keyword, persists, resets paging, shows badge', async () => {
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
    keyword.value = '  security  ';
    keyword.dispatchEvent(new Event('input'));
    clickPButton(document.body, 'search-btn');
    fixture.detectChanges();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: 'security' });
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual({ keyword: 'security' });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
    expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('1');
  });

  it('treats a whitespace-only keyword as no filter', async () => {
    await create();
    service.query.calls.reset();
    await openDrawer();

    fixture.componentInstance['filters'].keyword = '   ';
    clickPButton(document.body, 'search-btn');

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
  });

  it('clear resets the filter and re-queries', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'x' }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    clickPButton(document.body, 'clear-btn');

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual({ keyword: null });
  });

  it('a slower answer to an older search never replaces the newer one', async () => {
    await create();
    const replies: Subject<CourseGroup[]>[] = [];
    service.query.and.callFake(() => {
      const reply = new Subject<CourseGroup[]>();
      replies.push(reply);
      return reply;
    });

    fixture.componentInstance['search'](); // #1 (slow)
    fixture.componentInstance['search'](); // #2 (fast)
    replies[1].next(groups);
    replies[0].next([groups[0]]);
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="course-group-row"]').length).toBe(groups.length);
  });

  it('persists sort and page changes', async () => {
    await create();

    table().onSort.emit({ field: 'description', order: -1 });
    table().onPage.emit({ first: 10, rows: 10 });

    expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'description', sortOrder: -1 });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
  });

  it('查看課程 opens the course list filtered by the row', async () => {
    await create();

    clickPButton(el, 'courses-btn', 0);

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { courseGroupPkid: 2 } });
  });

  it('navigates to add / view / edit pages', async () => {
    await create();

    clickPButton(el, 'add-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups/new']);

    clickPButton(el, 'view-btn', 0);
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups', 2]);

    clickPButton(el, 'edit-btn', 1);
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups', 1, 'edit']);
  });

  it('deletes after confirmation (message shows pkid + escaped name) and reloads', async () => {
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

    expect(options?.message).toContain('<b>1</b>「A&lt;b&gt;&amp;Co」');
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
