import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { Table } from 'primeng/table';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { Course, CourseQuery } from '../course.model';
import { CourseService } from '../course.service';
import { sampleCourse } from '../course.testing';
import { CourseList, FILTERS_KEY, PAGE_KEY, SORT_KEY } from './course-list';

describe('CourseList', () => {
  const EMPTY: CourseQuery = {
    keyword: null, partnerPkid: null, courseGroupPkid: null, publishStatusPkid: null, canRepeat: null,
    scheduleOnFrom: null, scheduleOnTo: null, scheduleOffFrom: null, scheduleOffTo: null,
  };
  const courses: Course[] = [
    sampleCourse(),
    sampleCourse({
      pkid: 2, courseId: 'CCNA', prodCourseId: 'CSCCNA', title: 'A<b>&Co', displayOrder: 20, partnerPkid: 2,
      partner: { pkid: 2, name: 'Cisco' }, courseGroupPkid: null, courseGroup: null, publishStatusPkid: 1,
      publishStatus: { pkid: 1, description: '草稿' }, canRepeat: false, listPrice: 45000, learningCredit: 4,
    }),
  ];

  let fixture: ComponentFixture<CourseList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  async function create(url = '/'): Promise<void> {
    await router.navigateByUrl(url); // sets the root ActivatedRoute's query params
    fixture = TestBed.createComponent(CourseList);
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
  const rows = () => el.querySelectorAll<HTMLElement>('[data-testid="course-row"]');
  const filters = () => fixture.componentInstance['filters'];

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<CourseService>('CourseService', ['query', 'delete']);
    service.query.and.returnValue(of(courses));
    service.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['partners', 'courseGroups', 'publishStatuses']);
    lookups.partners.and.returnValue(of([{ pkid: 1, name: 'Microsoft' }, { pkid: 2, name: 'Cisco' }]));
    lookups.courseGroups.and.returnValue(of([{ pkid: 5, description: '雲端運算 Cloud' }]));
    lookups.publishStatuses.and.returnValue(of([{ pkid: 1, description: '草稿' }, { pkid: 2, description: '已發布' }]));

    await TestBed.configureTestingModule({
      imports: [CourseList],
      providers: [
        ...provideTestingDefaults(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  afterEach(() => sessionStorage.clear());

  describe('with navigation spied', () => {
    beforeEach(() => spyOn(router, 'navigate').and.resolveTo(true));

    it('loads the lookups, queries with an empty filter and renders a row per course', async () => {
      await create();

      expect(lookups.partners).toHaveBeenCalledTimes(1);
      expect(lookups.courseGroups).toHaveBeenCalledTimes(1);
      expect(lookups.publishStatuses).toHaveBeenCalledTimes(1);
      expect(service.query).toHaveBeenCalledOnceWith(EMPTY);
      expect(rows().length).toBe(2);
      expect(el.querySelector('h1')?.textContent).toContain('課程 Course');
      expect(el.textContent).toContain('1–2 筆，共 2 筆');

      const first = rows()[0].textContent!;
      for (const text of ['AZ-900', 'MSAZ900', 'Azure 雲端基礎', 'Microsoft', '雲端運算 Cloud', '已發布',
        '2026-01-01', '2036-01-01', '9,000', '1.5']) {
        expect(first).withContext(text).toContain(text);
      }
      expect(rows()[0].querySelector('[data-testid="flag-on"]')).not.toBeNull();
      expect(rows()[1].querySelector('[data-testid="flag-on"]')).toBeNull();
      expect(rows()[1].textContent).toContain('45,000');
    });

    it('links the FK labels to their detail pages and shows a dash for no course group', async () => {
      await create();

      const link = (row: number, id: string) =>
        rows()[row].querySelector<HTMLAnchorElement>(`[data-testid="${id}"]`)?.getAttribute('href');
      expect(link(0, 'partner-link')).toBe('/partners/1');
      expect(link(0, 'course-group-link')).toBe('/course-groups/5');
      expect(link(0, 'publish-status-link')).toBe('/publish-statuses/2');
      expect(link(1, 'course-group-link')).toBeUndefined();
      expect(rows()[1].textContent).toContain('—');
    });

    it('defaults to displayOrder ascending and sorts FK columns by their label', async () => {
      await create();
      expect(table().sortField).toBe('displayOrder');
      expect(table().sortOrder).toBe(1);
      const sortable = Array.from(el.querySelectorAll('th[psortablecolumn]')).map((th) => th.getAttribute('psortablecolumn'));
      expect(sortable).toContain('partner.name');
      expect(sortable).toContain('courseGroup.description');
      expect(sortable).toContain('publishStatus.description');
    });

    it('still queries when a lookup fails', async () => {
      lookups.partners.and.returnValue(throwError(() => new Error('down')));
      await create();
      expect(service.query).toHaveBeenCalledOnceWith(EMPTY);
    });

    it('restores filters (dates as Date objects), sort and page from session storage', async () => {
      const saved: CourseQuery = { ...EMPTY, keyword: 'az', partnerPkid: 1, canRepeat: false, scheduleOnFrom: '2026-01-01' };
      sessionStorage.setItem(FILTERS_KEY, JSON.stringify(saved));
      sessionStorage.setItem(SORT_KEY, JSON.stringify({ sortField: 'partner.name', sortOrder: -1 }));
      sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 0, rows: 50 }));

      await create();

      expect(service.query).toHaveBeenCalledOnceWith(saved);
      const from = filters().scheduleOnFrom!;
      expect(from instanceof Date).toBeTrue();
      expect([from.getFullYear(), from.getMonth(), from.getDate()]).toEqual([2026, 0, 1]);
      expect(table().sortField).toBe('partner.name');
      expect(table().sortOrder).toBe(-1);
      expect(table().rows).toBe(50);
      expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('4');
    });

    it('a parent query param replaces the saved filters and resets paging', async () => {
      sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...EMPTY, keyword: 'x', canRepeat: true }));
      sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 40, rows: 20 }));

      await create('/?courseGroupPkid=5');

      const expected = { ...EMPTY, courseGroupPkid: 5 };
      expect(service.query).toHaveBeenCalledOnceWith(expected);
      expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(expected);
      expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
    });

    it('accepts partnerPkid and publishStatusPkid query params and ignores non-numeric ones', async () => {
      await create('/?partnerPkid=2&publishStatusPkid=abc');
      expect(service.query).toHaveBeenCalledOnceWith({ ...EMPTY, partnerPkid: 2 });
    });

    it('searches from the drawer: normalizes, sends ISO dates, persists, resets paging, shows badge', async () => {
      sessionStorage.setItem(PAGE_KEY, JSON.stringify({ first: 20, rows: 20 }));
      await create();
      service.query.calls.reset();
      await openDrawer();

      const keyword = document.querySelector<HTMLInputElement>('#f-keyword')!;
      keyword.value = '  az  ';
      keyword.dispatchEvent(new Event('input'));
      Object.assign(filters(), {
        partnerPkid: 1, publishStatusPkid: 2, canRepeat: false,
        scheduleOnFrom: new Date(2026, 0, 1), scheduleOffTo: new Date(2030, 0, 31),
      });
      clickPButton(document.body, 'search-btn');
      fixture.detectChanges();

      const expected: CourseQuery = {
        ...EMPTY, keyword: 'az', partnerPkid: 1, publishStatusPkid: 2, canRepeat: false,
        scheduleOnFrom: '2026-01-01', scheduleOffTo: '2030-01-31',
      };
      expect(service.query).toHaveBeenCalledOnceWith(expected);
      expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(expected);
      expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 0, rows: 20 });
      expect(el.querySelector('[data-testid="filter-btn"]')?.textContent).toContain('6');
    });

    it('treats a whitespace-only keyword as no filter', async () => {
      await create();
      service.query.calls.reset();
      await openDrawer();

      filters().keyword = '   ';
      clickPButton(document.body, 'search-btn');

      expect(service.query).toHaveBeenCalledOnceWith(EMPTY);
    });

    it('clear resets every filter and re-queries', async () => {
      sessionStorage.setItem(FILTERS_KEY, JSON.stringify({ ...EMPTY, keyword: 'x', scheduleOffFrom: '2026-01-01' }));
      await create();
      service.query.calls.reset();
      await openDrawer();

      clickPButton(document.body, 'clear-btn');

      expect(service.query).toHaveBeenCalledOnceWith(EMPTY);
      expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!)).toEqual(EMPTY);
    });

    it('persists sort and page changes', async () => {
      await create();

      table().onSort.emit({ field: 'title', order: -1 });
      table().onPage.emit({ first: 10, rows: 10 });

      expect(JSON.parse(sessionStorage.getItem(SORT_KEY)!)).toEqual({ sortField: 'title', sortOrder: -1 });
      expect(JSON.parse(sessionStorage.getItem(PAGE_KEY)!)).toEqual({ first: 10, rows: 10 });
    });

    it('navigates to add / view / edit pages', async () => {
      await create();

      clickPButton(el, 'add-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/courses/new']);

      clickPButton(el, 'view-btn', 0);
      expect(router.navigate).toHaveBeenCalledWith(['/courses', 1]);

      clickPButton(el, 'edit-btn', 1);
      expect(router.navigate).toHaveBeenCalledWith(['/courses', 2, 'edit']);
    });

    it('deletes after confirmation (message shows pkid + escaped courseId/title) and reloads', async () => {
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

      expect(options?.message).toContain('<b>2</b>「CCNA A&lt;b&gt;&amp;Co」');
      expect(service.delete).toHaveBeenCalledOnceWith(2);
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
