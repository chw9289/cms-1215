import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';
import { FILTERS_KEY, PAGE_KEY, PartnerList, SORT_KEY } from './partner-list';

describe('PartnerList', () => {
  const partners: Partner[] = [
    { pkid: 2, name: 'Cisco', appKey: 'CISCO', nameOnPartnerMenu: '思科課程', nameOnCourseDetailPage: '思科', displayOrder: 10, imageFilename: null },
    { pkid: 1, name: 'A<b>&Co', appKey: 'MS', nameOnPartnerMenu: '微軟課程', nameOnCourseDetailPage: '微軟', displayOrder: 20, imageFilename: 'ms.png' },
  ];

  let fixture: ComponentFixture<PartnerList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PartnerService>;
  let router: Router;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(PartnerList);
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
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['query', 'delete']);
    service.query.and.returnValue(of(partners));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PartnerList],
      providers: [...provideTestingDefaults(), { provide: PartnerService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  afterEach(() => sessionStorage.clear());

  it('queries with an empty filter on init and renders a row per partner', async () => {
    await create();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: null });
    const rows = el.querySelectorAll('[data-testid="partner-row"]');
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('Cisco');
    expect(rows[0].textContent).toContain('思科課程');
    expect(rows[1].textContent).toContain('ms.png');
    expect(el.querySelector('h1')?.textContent).toContain('合作廠商 Partner');
    expect(el.textContent).toContain('1–2 筆，共 2 筆');
  });

  it('defaults to displayOrder ascending', async () => {
    await create();
    expect(table().sortField).toBe('displayOrder');
    expect(table().sortOrder).toBe(1);
  });

  it('restores filters, sort and page from session storage', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ keyword: 'ms' }));
    sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'name', sortOrder: -1 }));
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

    await create();

    expect(service.query).toHaveBeenCalledWith({ keyword: 'ms' });
    expect(table().sortField).toBe('name');
    expect(table().sortOrder).toBe(-1);
    expect(table().rows).toBe(50);
  });

  it('searches from the drawer: trims keyword, persists, resets paging, shows badge', async () => {
    sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
    await create();
    service.query.calls.reset();
    await openDrawer();

    const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
    keyword.value = '  cisco  ';
    keyword.dispatchEvent(new Event('input'));
    clickPButton(document.body, 'search-btn');
    fixture.detectChanges();

    expect(service.query).toHaveBeenCalledOnceWith({ keyword: 'cisco' });
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual({ keyword: 'cisco' });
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
    const replies: Subject<Partner[]>[] = [];
    service.query.and.callFake(() => {
      const reply = new Subject<Partner[]>();
      replies.push(reply);
      return reply;
    });

    fixture.componentInstance['search'](); // #1 (slow)
    fixture.componentInstance['search'](); // #2 (fast)
    replies[1].next(partners);
    replies[0].next([partners[0]]);
    fixture.detectChanges();

    expect(el.querySelectorAll('[data-testid="partner-row"]').length).toBe(partners.length);
  });

  it('persists sort and page changes', async () => {
    await create();

    table().onSort.emit({ field: 'name', order: -1 });
    table().onPage.emit({ first: 10, rows: 10 });

    expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'name', sortOrder: -1 });
    expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
  });

  it('查看課程 opens the course list filtered by the row', async () => {
    await create();

    clickPButton(el, 'courses-btn', 0);

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { partnerPkid: 2 } });
  });

  it('navigates to add / view / edit pages', async () => {
    await create();

    clickPButton(el, 'add-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/partners/new']);

    clickPButton(el, 'view-btn', 0);
    expect(router.navigate).toHaveBeenCalledWith(['/partners', 2]);

    clickPButton(el, 'edit-btn', 1);
    expect(router.navigate).toHaveBeenCalledWith(['/partners', 1, 'edit']);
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
