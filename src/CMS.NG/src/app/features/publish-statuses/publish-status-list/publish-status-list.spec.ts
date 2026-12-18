import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { PublishStatus, PublishStatusQuery } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';
import { FILTERS_KEY, PAGE_KEY, PublishStatusList, SORT_KEY } from './publish-status-list';

describe('PublishStatusList', () => {
  const statuses: PublishStatus[] = [
    { pkid: 1, description: '草稿', isDraft: true, isPublished: false, isDiscontinued: false },
    { pkid: 2, description: '已發布', isDraft: false, isPublished: true, isDiscontinued: false },
  ];
  const emptyQuery: PublishStatusQuery = { keyword: null, isDraft: null, isPublished: null, isDiscontinued: null };

  let fixture: ComponentFixture<PublishStatusList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PublishStatusService>;
  let router: Router;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(PublishStatusList);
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

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['query', 'delete']);
    service.query.and.returnValue(of(statuses));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PublishStatusList],
      providers: [...provideTestingDefaults(), { provide: PublishStatusService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => sessionStorage.clear());

  it('queries with empty filters on init and renders a row per status', async () => {
    await create();

    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    const rows = el.querySelectorAll('[data-testid="status-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('草稿');
    expect(rows[1].textContent).toContain('已發布');
    expect(el.querySelector('h1')?.textContent).toContain('發布狀態 PublishStatus');
    expect(el.textContent).toContain('1–2 筆，共 2 筆');
  });

  it('renders bool flags as check icons only where true', async () => {
    await create();

    const rows = el.querySelectorAll('[data-testid="status-row"]');
    expect(rows[0].querySelectorAll('[data-testid="flag-on"]').length).toBe(1);
    expect(rows[1].querySelectorAll('[data-testid="flag-on"]').length).toBe(1);
  });

  it('defaults to pkid ascending', async () => {
    await create();
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
    expect(table.sortField).toBe('pkid');
    expect(table.sortOrder).toBe(1);
  });

  it('restores filters, sort and page from session storage', async () => {
    const saved = { keyword: '草', isDraft: true, isPublished: false, isDiscontinued: null };
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(saved));
    sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'description', sortOrder: -1 }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

    await create();

    expect(service.query).toHaveBeenCalledWith(saved);
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
    expect(table.sortField).toBe('description');
    expect(table.sortOrder).toBe(-1);
    expect(table.rows).toBe(50);
  });

  it('searches from the drawer: trims keyword, keeps false flags, persists, resets paging', async () => {
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
    keyword.value = '  發布  ';
    keyword.dispatchEvent(new Event('input'));
    fixture.componentInstance['filters'].isDiscontinued = false;
    clickPButton(document.body, 'search-btn');
    fixture.detectChanges();

    const expected = { keyword: '發布', isDraft: null, isPublished: null, isDiscontinued: false };
    expect(service.query).toHaveBeenCalledOnceWith(expected);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(expected);
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
    expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('2'); // active filter badge
  });

  it('clear resets every filter and re-queries', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'x', isDraft: true, isPublished: true, isDiscontinued: false }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    clickPButton(document.body, 'clear-btn');

    expect(service.query).toHaveBeenCalledOnceWith(emptyQuery);
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(emptyQuery);
  });

  it('a slower answer to an older search never replaces the newer one', async () => {
    await create();
    const replies: Subject<PublishStatus[]>[] = [];
    service.query.and.callFake(() => {
      const reply = new Subject<PublishStatus[]>();
      replies.push(reply);
      return reply;
    });

    fixture.componentInstance['search'](); // #1 (slow)
    fixture.componentInstance['search'](); // #2 (fast)
    replies[1].next(statuses);
    replies[0].next([statuses[0]]);
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="status-row"]').length).toBe(statuses.length);
  });

  it('persists sort and page changes', async () => {
    await create();
    const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;

    table.onSort.emit({ field: 'description', order: -1 });
    table.onPage.emit({ first: 10, rows: 10 });

    expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'description', sortOrder: -1 });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
  });

  it('查看課程 opens the course list filtered by the row', async () => {
    await create();

    clickPButton(el, 'courses-btn', 0);

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { publishStatusPkid: 1 } });
  });

  it('navigates to add / view / edit pages', async () => {
    await create();

    clickPButton(el, 'add-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses/new']);

    clickPButton(el, 'view-btn', 1);
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', 2]);

    clickPButton(el, 'edit-btn', 0);
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', 1, 'edit']);
  });

  it('deletes after confirmation (message shows pkid + description) and reloads', async () => {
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

    expect(options?.message).toContain('<b>1</b>「草稿」');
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
