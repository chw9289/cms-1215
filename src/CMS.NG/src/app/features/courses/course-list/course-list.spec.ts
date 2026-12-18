import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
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

  /** What getById returns: the list row plus the long text / N-N the list query leaves out. */
  const full = (pkid: number): Course => ({
    ...courses.find((c) => c.pkid === pkid)!,
    material: '完整教材', outline: '完整大綱', certificationPkids: [1], jobCategoryPkids: [2, 1],
  });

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
    service = jasmine.createSpyObj<CourseService>('CourseService', ['query', 'delete', 'getById', 'update']);
    service.query.and.returnValue(of(courses));
    service.delete.and.returnValue(of(undefined));
    service.getById.and.callFake((pkid: number) => of(full(pkid)));
    service.update.and.returnValue(of(undefined));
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
      // 上架狀態 is edited in place (double-click), so it is plain text rather than a link.
      expect(link(0, 'publish-status-link')).toBeUndefined();
      expect(rows()[0].querySelector('[data-testid="publish-status-label"]')?.textContent).toBe('已發布');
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

    it('a slower answer to an older search never replaces the newer one', async () => {
      await create();
      const replies: Subject<Course[]>[] = [];
      service.query.and.callFake(() => {
        const reply = new Subject<Course[]>();
        replies.push(reply);
        return reply;
      });

      fixture.componentInstance['search'](); // #1 (slow)
      fixture.componentInstance['search'](); // #2 (fast)
      replies[1].next(courses);
      replies[0].next([courses[0]]);
      fixture.detectChanges();

      expect(el.querySelectorAll('[data-testid="course-row"]').length).toBe(courses.length);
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

  describe('in-place editing', () => {
    const EDITABLE = [
      'displayOrder', 'courseId', 'prodCourseId', 'title', 'publishStatusPkid',
      'scheduleOn', 'scheduleOff', 'hour', 'listPrice', 'learningCredit', 'canRepeat',
    ];
    const READ_ONLY = ['pkid', 'partnerPkid', 'courseGroupPkid'];

    const cell = (field: string, row = 0) =>
      rows()[row].querySelector<HTMLTableCellElement>(`td[data-field="${field}"]`)!;
    const editor = (field: string, row = 0) => cell(field, row).querySelector('[data-testid="cell-editor"]');
    const input = (field: string, row = 0) => cell(field, row).querySelector<HTMLInputElement>('input')!;
    const error = (field: string, row = 0) => cell(field, row).querySelector('[data-testid="cell-error"]')?.textContent;
    const comp = () => fixture.componentInstance as unknown as {
      editing: () => { draft: unknown } | null;
      commitEdit: () => void;
      cancelEdit: () => void;
      onOverlayBlur: (visible: boolean) => void;
    };

    async function dblclick(field: string, row = 0): Promise<void> {
      cell(field, row).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** Types into the cell's <input> and blurs it. */
    async function typeAndBlur(field: string, value: string, row = 0): Promise<void> {
      const box = input(field, row);
      box.value = value;
      box.dispatchEvent(new Event('input'));
      box.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** Sets the editor's value directly (datepicker / select) and commits as a blur would. */
    async function setDraftAndCommit(draft: unknown): Promise<void> {
      comp().editing()!.draft = draft;
      comp().commitEdit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    beforeEach(async () => {
      spyOn(router, 'navigate').and.resolveTo(true);
      await create();
    });

    it('enters edit mode on double-click, not on single click', async () => {
      cell('title').click();
      fixture.detectChanges();
      expect(editor('title')).toBeNull();

      await dblclick('title');
      expect(editor('title')).not.toBeNull();
      expect(input('title').value).toBe('Azure 雲端基礎');
    });

    it('every column except 主代碼 / 原廠 / 課程群組 opens an editor', async () => {
      for (const field of EDITABLE) {
        await dblclick(field);
        expect(editor(field)).withContext(field).not.toBeNull();
        comp().cancelEdit();
        fixture.detectChanges();
      }
    });

    it('主代碼, 原廠 and 課程群組 cannot be edited', async () => {
      for (const field of READ_ONLY) {
        await dblclick(field);
        expect(editor(field)).withContext(field).toBeNull();
        expect(comp().editing()).withContext(field).toBeNull();
      }
      expect(cell('partnerPkid').querySelector('a')?.textContent).toBe('Microsoft');
    });

    it('uses an editor matching the column type', async () => {
      await dblclick('title');
      expect(input('title').type).toBe('text');
      comp().cancelEdit();

      await dblclick('hour');
      expect(input('hour').type).toBe('number');
      comp().cancelEdit();

      await dblclick('scheduleOn');
      expect(cell('scheduleOn').querySelector('p-datepicker')).not.toBeNull();
      comp().cancelEdit();

      await dblclick('publishStatusPkid');
      expect(cell('publishStatusPkid').querySelector('p-select')).not.toBeNull();
      comp().cancelEdit();

      await dblclick('canRepeat');
      expect(cell('canRepeat').querySelector('p-checkbox')).not.toBeNull();
    });

    it('on blur, merges the change into the full record and calls the update endpoint', async () => {
      await dblclick('title');
      await typeAndBlur('title', '  Azure 新版  ');

      expect(service.getById).toHaveBeenCalledOnceWith(1);
      const { partner: _p, courseGroup: _g, publishStatus: _s, ...expected } = { ...full(1), title: 'Azure 新版' };
      expect(service.update).toHaveBeenCalledOnceWith(expected);
      // Long text and N-N links from getById survive the PUT.
      expect(service.update.calls.mostRecent().args[0].material).toBe('完整教材');
      expect(service.update.calls.mostRecent().args[0].jobCategoryPkids).toEqual([2, 1]);
      expect(editor('title')).toBeNull();
      expect(cell('title').textContent).toContain('Azure 新版');
    });

    it('saves numbers as numbers', async () => {
      await dblclick('learningCredit');
      await typeAndBlur('learningCredit', '2.5');

      expect(service.update).toHaveBeenCalledTimes(1);
      expect(service.update.calls.mostRecent().args[0].learningCredit).toBe(2.5);
      expect(cell('learningCredit').textContent).toContain('2.5');
    });

    it('saves 上架狀態 from the dropdown and shows the new label', async () => {
      await dblclick('publishStatusPkid');
      await setDraftAndCommit(1);

      expect(service.update.calls.mostRecent().args[0].publishStatusPkid).toBe(1);
      expect(cell('publishStatusPkid').textContent).toContain('草稿');
    });

    it('saves 允許重聽 from the checkbox on blur', async () => {
      await dblclick('canRepeat');
      const box = input('canRepeat');
      box.click(); // true → false
      box.dispatchEvent(new Event('blur'));
      fixture.detectChanges();

      expect(service.update).toHaveBeenCalledTimes(1);
      expect(service.update.calls.mostRecent().args[0].canRepeat).toBeFalse();
    });

    it('saves a valid date as yyyy-MM-dd', async () => {
      await dblclick('scheduleOn');
      await setDraftAndCommit(new Date(2027, 2, 5));

      expect(service.update.calls.mostRecent().args[0].scheduleOn).toBe('2027-03-05');
      expect(cell('scheduleOn').textContent).toContain('2027-03-05');
    });

    it('does not save while the datepicker / dropdown popup is open', async () => {
      await dblclick('scheduleOff');
      comp().onOverlayBlur(true);
      expect(service.update).not.toHaveBeenCalled();
      expect(editor('scheduleOff')).not.toBeNull();
    });

    it('does not call the API when the value is unchanged', async () => {
      await dblclick('courseId');
      await typeAndBlur('courseId', 'AZ-900');

      expect(service.getById).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(editor('courseId')).toBeNull();
    });

    it('Escape cancels without saving', async () => {
      await dblclick('title');
      input('title').value = 'x';
      input('title').dispatchEvent(new Event('input'));
      input('title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();

      expect(editor('title')).toBeNull();
      expect(cell('title').textContent).toContain('Azure 雲端基礎');
      expect(service.update).not.toHaveBeenCalled();
    });

    describe('validation blocks the save and keeps the cell in edit mode', () => {
      afterEach(() => {
        expect(service.getById).not.toHaveBeenCalled();
        expect(service.update).not.toHaveBeenCalled();
      });

      for (const field of ['title', 'courseId', 'prodCourseId']) {
        it(`required text: ${field}`, async () => {
          await dblclick(field);
          await typeAndBlur(field, '   ');
          expect(editor(field)).not.toBeNull();
          expect(error(field)).toContain('必填');
        });
      }

      for (const field of ['hour', 'listPrice', 'learningCredit']) {
        it(`non-negative number: ${field}`, async () => {
          await dblclick(field);
          await typeAndBlur(field, '-1');
          expect(editor(field)).not.toBeNull();
          expect(error(field)).toContain('不可為負數');
        });

        it(`required number: ${field}`, async () => {
          await dblclick(field);
          await typeAndBlur(field, '');
          expect(error(field)).toContain('必填');
        });
      }

      it('whole numbers for 時數 / 定價, one decimal for 點數', async () => {
        await dblclick('hour');
        await typeAndBlur('hour', '1.5');
        expect(error('hour')).toContain('整數');
        comp().cancelEdit();

        await dblclick('learningCredit');
        await typeAndBlur('learningCredit', '1.25');
        expect(error('learningCredit')).toContain('1 位小數');
      });

      it('valid dates: empty and invalid dates are rejected', async () => {
        await dblclick('scheduleOn');
        await setDraftAndCommit(null);
        expect(error('scheduleOn')).toContain('必填');

        await setDraftAndCommit(new Date('not a date'));
        expect(error('scheduleOn')).toContain('有效日期');
      });

      it('上架日期 must not be after 下架日期', async () => {
        await dblclick('scheduleOn');
        await setDraftAndCommit(new Date(2036, 0, 2)); // row's scheduleOff is 2036-01-01
        expect(editor('scheduleOn')).not.toBeNull();
        expect(error('scheduleOn')).toContain('上架日期不可晚於下架日期');
      });

      it('下架日期 must not be before 上架日期', async () => {
        await dblclick('scheduleOff');
        await setDraftAndCommit(new Date(2025, 11, 31)); // row's scheduleOn is 2026-01-01
        expect(error('scheduleOff')).toContain('下架日期不可早於上架日期');
      });

      it('other cells cannot be opened until the invalid value is fixed or cancelled', async () => {
        await dblclick('title');
        await typeAndBlur('title', '');
        await dblclick('courseId');
        expect(editor('courseId')).toBeNull();
        expect(editor('title')).not.toBeNull();
      });
    });

    it('an invalid edit can be corrected and then saved', async () => {
      await dblclick('hour');
      await typeAndBlur('hour', '-3');
      expect(error('hour')).toBeTruthy();

      await typeAndBlur('hour', '12');
      expect(editor('hour')).toBeNull();
      expect(service.update.calls.mostRecent().args[0].hour).toBe(12);
    });

    it('same date range check allows equal dates', async () => {
      await dblclick('scheduleOff');
      await setDraftAndCommit(new Date(2026, 0, 1));
      expect(service.update.calls.mostRecent().args[0].scheduleOff).toBe('2026-01-01');
    });

    it('reverts the cell to its previous value when the save fails', async () => {
      service.update.and.returnValue(throwError(() => new Error('400')));

      await dblclick('listPrice');
      await typeAndBlur('listPrice', '12000');

      expect(service.update).toHaveBeenCalledTimes(1);
      expect(editor('listPrice')).toBeNull();
      expect(cell('listPrice').textContent).toContain('9,000');
      expect(cell('listPrice').textContent).not.toContain('12,000');
    });

    it('reverts when loading the full record fails', async () => {
      service.getById.and.returnValue(throwError(() => new Error('404')));

      await dblclick('title');
      await typeAndBlur('title', '新名稱');

      expect(service.update).not.toHaveBeenCalled();
      expect(cell('title').textContent).toContain('Azure 雲端基礎');
    });

    describe('when a search answers during an edit or a save (#14)', () => {
      let replies: Subject<Course[]>[];
      let saved: Subject<void>;

      beforeEach(() => {
        replies = [];
        service.query.and.callFake(() => {
          const reply = new Subject<Course[]>();
          replies.push(reply);
          return reply;
        });
        saved = new Subject<void>();
        service.update.and.returnValue(saved);
      });

      async function search(): Promise<void> {
        (fixture.componentInstance as unknown as { search: () => void }).search();
        fixture.detectChanges();
      }

      async function answer(list: Course[]): Promise<void> {
        replies[replies.length - 1].next(list);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      }

      /** The rows as the server had them before the save committed, with another column changed meanwhile. */
      const readBeforeTheSave = () => [{ ...courses[0], title: '別人改的標題' }, courses[1]];

      it('a search read before the save committed does not bring the old value back', async () => {
        await dblclick('listPrice');
        await typeAndBlur('listPrice', '12000');
        await search();
        await answer(readBeforeTheSave());

        expect(cell('listPrice').textContent).toContain('12,000');
        expect(cell('title').textContent).toContain('別人改的標題');

        saved.next();
        saved.complete();
        fixture.detectChanges();
        expect(cell('listPrice').textContent).toContain('12,000');
      });

      it('a failed save puts back only its own field, keeping what the search brought', async () => {
        await dblclick('listPrice');
        await typeAndBlur('listPrice', '12000');
        await search();
        await answer(readBeforeTheSave());

        saved.error(new Error('400'));
        fixture.detectChanges();

        expect(cell('listPrice').textContent).toContain('9,000');
        expect(cell('title').textContent).toContain('別人改的標題');
      });

      it('after the save settles, the next search shows the server value again', async () => {
        await dblclick('listPrice');
        await typeAndBlur('listPrice', '12000');
        saved.next();
        saved.complete();
        await search();
        await answer([{ ...courses[0], listPrice: 15000 }, courses[1]]);

        expect(cell('listPrice').textContent).toContain('15,000');
      });

      it('an edit opened while a search loads keeps its draft when the answer arrives, and saves it', async () => {
        await search();
        await dblclick('title');
        input('title').value = '打到一半';
        input('title').dispatchEvent(new Event('input'));
        await answer(courses);

        expect(editor('title')).not.toBeNull();
        expect(input('title').value).toBe('打到一半');

        await typeAndBlur('title', '打到一半的新名稱');
        expect(service.update.calls.mostRecent().args[0].title).toBe('打到一半的新名稱');
      });

      it('closes the edit when the search no longer lists its row', async () => {
        await dblclick('title', 0);
        await search();
        await answer([courses[1]]);

        expect(comp().editing()).toBeNull();
      });
    });
  });
});
