import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { CourseGroupLookup, LookupService, PartnerLookup, PublishStatusLookup } from '@core/services/lookup.service';
import { parseIsoDate, toIsoDate } from '@core/utils/date.util';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { Course, CourseQuery } from '../course.model';
import { CourseService } from '../course.service';

export const FILTERS_KEY = 'course-list-filters';
export const SORT_KEY = 'course-list-sort';
export const PAGE_KEY = 'course-list-page';

/** Query params accepted from parent pages (Partner / CourseGroup / PublishStatus 查看課程). */
export const INCOMING_PARAMS = ['partnerPkid', 'courseGroupPkid', 'publishStatusPkid'] as const;

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

/** Drawer model: same as CourseQuery but with Date objects for the datepickers. */
interface FilterModel {
  keyword: string | null;
  partnerPkid: number | null;
  courseGroupPkid: number | null;
  publishStatusPkid: number | null;
  canRepeat: boolean | null;
  scheduleOnFrom: Date | null;
  scheduleOnTo: Date | null;
  scheduleOffFrom: Date | null;
  scheduleOffTo: Date | null;
}

const DATE_KEYS = ['scheduleOnFrom', 'scheduleOnTo', 'scheduleOffFrom', 'scheduleOffTo'] as const;

const emptyFilters = (): FilterModel => ({
  keyword: null, partnerPkid: null, courseGroupPkid: null, publishStatusPkid: null, canRepeat: null,
  scheduleOnFrom: null, scheduleOnTo: null, scheduleOffFrom: null, scheduleOffTo: null,
});

/** Options for the tri-state bool filter; clearing the select (null) means 全部. */
export const BOOL_OPTIONS = [
  { label: '是', value: true },
  { label: '否', value: false },
];

@Component({
  selector: 'app-course-list',
  imports: [
    DecimalPipe, NgTemplateOutlet, FormsModule, RouterLink, ButtonModule, DatePickerModule, DrawerModule,
    InputTextModule, SelectModule, TableModule, TooltipModule,
  ],
  templateUrl: './course-list.html',
  styleUrl: './course-list.scss',
})
export class CourseList implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly courses = signal<Course[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);
  protected readonly boolOptions = BOOL_OPTIONS;

  protected readonly partners = signal<PartnerLookup[]>([]);
  protected readonly courseGroups = signal<CourseGroupLookup[]>([]);
  protected readonly publishStatuses = signal<PublishStatusLookup[]>([]);

  /** Editable filter values bound in the drawer. */
  protected filters: FilterModel = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<CourseQuery>(toQuery(emptyFilters()));
  protected readonly activeFilterCount = computed(
    () => Object.values(this.appliedFilters()).filter((v) => v !== null && v !== undefined && v !== '').length,
  );

  protected first = 0;
  protected rows = 20;
  protected sortField = 'displayOrder';
  protected sortOrder = 1;

  ngOnInit(): void {
    const page = sessionState.get<PageState>(PAGE_KEY);
    if (page) ({ first: this.first, rows: this.rows } = page);

    const sort = sessionState.get<SortState>(SORT_KEY);
    if (sort) ({ sortField: this.sortField, sortOrder: this.sortOrder } = sort);

    const orEmpty = <T>(o: Observable<T[]>) => o.pipe(catchError(() => of([] as T[])));
    forkJoin({
      partners: orEmpty(this.lookups.partners()),
      courseGroups: orEmpty(this.lookups.courseGroups()),
      publishStatuses: orEmpty(this.lookups.publishStatuses()),
    }).subscribe(({ partners, courseGroups, publishStatuses }) => {
      this.partners.set(partners);
      this.courseGroups.set(courseGroups);
      this.publishStatuses.set(publishStatuses);

      // Restore filters after lookups load; a parent page's query param replaces them.
      const incoming = this.incomingFilters();
      if (incoming) {
        this.filters = { ...emptyFilters(), ...incoming };
        this.first = 0;
        sessionState.set<PageState>(PAGE_KEY, { first: 0, rows: this.rows });
      } else {
        this.filters = fromQuery(sessionState.get<CourseQuery>(FILTERS_KEY));
      }
      this.load(false);
    });
  }

  /** `?partnerPkid=1` etc. from the Partner / CourseGroup / PublishStatus 查看課程 buttons. */
  private incomingFilters(): Partial<FilterModel> | null {
    const params = this.route.snapshot.queryParamMap;
    const result: Partial<FilterModel> = {};
    for (const key of INCOMING_PARAMS) {
      const raw = params.get(key);
      if (raw !== null && raw.trim() !== '' && Number.isInteger(+raw)) result[key] = +raw;
    }
    return Object.keys(result).length ? result : null;
  }

  protected search(): void {
    this.first = 0;
    sessionState.set<PageState>(PAGE_KEY, { first: 0, rows: this.rows });
    this.load(true);
  }

  protected clearFilters(): void {
    this.filters = emptyFilters();
    this.search();
  }

  private load(closeDrawer: boolean): void {
    const query = toQuery(this.filters);
    sessionState.set(FILTERS_KEY, query);
    this.appliedFilters.set(query);
    this.loading.set(true);

    this.service.query(query).subscribe({
      next: (courses) => {
        this.courses.set(courses);
        this.loading.set(false);
        if (closeDrawer) this.filterVisible.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected onPage(e: TablePageEvent): void {
    this.first = e.first;
    this.rows = e.rows;
    sessionState.set<PageState>(PAGE_KEY, { first: e.first, rows: e.rows });
  }

  protected onSort(e: SortEvent): void {
    if (!e.field) return;
    this.sortField = e.field;
    this.sortOrder = e.order ?? 1;
    sessionState.set<SortState>(SORT_KEY, { sortField: this.sortField, sortOrder: this.sortOrder });
  }

  protected add(): void {
    this.router.navigate(['/courses/new']);
  }

  protected view(c: Course): void {
    this.router.navigate(['/courses', c.pkid]);
  }

  protected edit(c: Course): void {
    this.router.navigate(['/courses', c.pkid, 'edit']);
  }

  protected remove(c: Course): void {
    const name = `${c.courseId} ${c.title}`;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${c.pkid}</b>「${escapeHtml(name)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(c.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: name });
            this.load(false);
          },
          error: () => {},
        }),
    });
  }
}

/** Drawer model → API query: trims the keyword, blanks → null, dates → 'yyyy-MM-dd'. `false` is kept. */
function toQuery(f: FilterModel): CourseQuery {
  const keyword = f.keyword?.trim();
  const iso = (d: Date | null) => (d instanceof Date ? toIsoDate(d) : null);
  return {
    keyword: keyword ? keyword : null,
    partnerPkid: f.partnerPkid ?? null,
    courseGroupPkid: f.courseGroupPkid ?? null,
    publishStatusPkid: f.publishStatusPkid ?? null,
    canRepeat: f.canRepeat ?? null,
    scheduleOnFrom: iso(f.scheduleOnFrom),
    scheduleOnTo: iso(f.scheduleOnTo),
    scheduleOffFrom: iso(f.scheduleOffFrom),
    scheduleOffTo: iso(f.scheduleOffTo),
  };
}

/** Saved query (session storage) → drawer model. */
function fromQuery(q: CourseQuery | null): FilterModel {
  const f = { ...emptyFilters() };
  if (!q) return f;
  f.keyword = q.keyword ?? null;
  f.partnerPkid = q.partnerPkid ?? null;
  f.courseGroupPkid = q.courseGroupPkid ?? null;
  f.publishStatusPkid = q.publishStatusPkid ?? null;
  f.canRepeat = q.canRepeat ?? null;
  for (const k of DATE_KEYS) f[k] = parseIsoDate(q[k]);
  return f;
}
