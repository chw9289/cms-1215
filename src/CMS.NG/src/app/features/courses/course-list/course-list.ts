import { Component, Injector, OnInit, afterNextRender, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, forkJoin, of, switchMap, Subscription } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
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
import { Draft, INLINE_FIELDS, InlineField, fromDraft, toDraft, toRequest, validateDraft } from './course-inline-edit';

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

/** The one cell currently in edit mode. */
interface CellEdit {
  pkid: number;
  field: InlineField;
  /** Editor value, bound with ngModel. */
  draft: Draft;
  /** Validation message; while set the cell stays in edit mode. */
  error: string | null;
}

/** Focusable element inside a cell editor (p-select's combobox span, or an <input>). */
const EDITOR_FOCUS = '[role="combobox"], input:not([type="hidden"])';

/** Options for the tri-state bool filter; clearing the select (null) means 全部. */
export const BOOL_OPTIONS = [
  { label: '是', value: true },
  { label: '否', value: false },
];

@Component({
  selector: 'app-course-list',
  imports: [
    DecimalPipe, NgTemplateOutlet, FormsModule, RouterLink, ButtonModule, CheckboxModule, DatePickerModule, DrawerModule,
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
  private readonly injector = inject(Injector);

  protected readonly courses = signal<Course[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);
  protected readonly boolOptions = BOOL_OPTIONS;
  protected readonly fields = INLINE_FIELDS;

  /** In-place cell editing (double-click a cell; saved on blur). */
  protected readonly editing = signal<CellEdit | null>(null);
  /** Rows with a save in flight — not editable until it finishes, so saves never overlap. */
  protected readonly savingRows = signal<ReadonlySet<number>>(new Set());
  /**
   * The change each save in flight shows until it settles. A search can read the row before the save commits, so its
   * answer gets these laid over it instead of bringing the old value back.
   */
  private readonly unsaved = new Map<number, Partial<Course>>();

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

  private pending?: Subscription;

  private load(closeDrawer: boolean): void {
    const query = toQuery(this.filters);
    sessionState.set(FILTERS_KEY, query);
    this.appliedFilters.set(query);
    this.loading.set(true);

    this.pending?.unsubscribe(); // a slower answer to an older search must not replace this one
    this.pending = this.service.query(query).subscribe({
      next: (courses) => {
        this.courses.set(courses.map((c) => this.withUnsaved(c)));
        // An open edit (and its draft) stays while its row is still listed.
        const e = this.editing();
        if (e && !courses.some((c) => c.pkid === e.pkid)) this.editing.set(null);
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
    void this.router.navigate(['/courses/new']);
  }

  protected view(c: Course): void {
    void this.router.navigate(['/courses', c.pkid]);
  }

  protected edit(c: Course): void {
    void this.router.navigate(['/courses', c.pkid, 'edit']);
  }

  protected isEditing(c: Course, field: InlineField): boolean {
    const e = this.editing();
    return e !== null && e.pkid === c.pkid && e.field === field;
  }

  /** Double-click handler. Ignored while another cell holds an invalid value or this row is saving. */
  protected startEdit(c: Course, field: InlineField, event?: Event): void {
    const current = this.editing();
    if (current?.pkid === c.pkid && current.field === field) return;
    if (current?.error || this.savingRows().has(c.pkid)) return;
    this.editing.set({ pkid: c.pkid, field, draft: toDraft(field, c), error: null });

    const cell = event?.currentTarget as HTMLElement | undefined;
    if (cell) {
      afterNextRender(() => cell.querySelector<HTMLElement>(EDITOR_FOCUS)?.focus(), { injector: this.injector });
    }
  }

  /** Escape: leave edit mode without saving. */
  protected cancelEdit(): void {
    this.editing.set(null);
  }

  /** Blur of an editor with a popup: wait while the popup is open (e.g. picking a date). */
  protected onOverlayBlur(overlayVisible: boolean | null | undefined): void {
    if (!overlayVisible) this.commitEdit();
  }

  /** Popup closed: save unless focus returned to the editor (its own blur will save then). */
  protected onOverlayHide(editor: HTMLElement): void {
    if (!editor.contains(document.activeElement)) this.commitEdit();
  }

  /**
   * Blur: validate, then save through the existing update endpoint. The row shows the new value at once;
   * on failure it reverts (the error toast comes from httpErrorInterceptor).
   */
  protected commitEdit(): void {
    const e = this.editing();
    if (!e) return;
    const row = this.courses().find((c) => c.pkid === e.pkid);
    if (!row) {
      this.editing.set(null);
      return;
    }

    const error = validateDraft(e.field, e.draft, row);
    if (error) {
      this.editing.set({ ...e, error });
      return;
    }
    this.editing.set(null);

    const value = fromDraft(e.field, e.draft);
    if (value === row[e.field]) return; // unchanged — no request

    const change: Partial<Course> = { [e.field]: value };
    const undo: Partial<Course> = { [e.field]: row[e.field] };
    if (e.field === 'publishStatusPkid') {
      change.publishStatus = this.publishStatuses().find((s) => s.pkid === value) ?? row.publishStatus;
      undo.publishStatus = row.publishStatus;
    }
    this.unsaved.set(row.pkid, change);
    this.patchRow(row.pkid, change);
    this.setSaving(row.pkid, true);

    // PUT replaces every column and the N-N links, which list rows do not carry: merge into the full record.
    this.service
      .getById(row.pkid)
      .pipe(switchMap((full) => this.service.update(toRequest({ ...full, [e.field]: value }))))
      .subscribe({
        next: () => {
          this.unsaved.delete(row.pkid);
          this.setSaving(row.pkid, false);
          this.messages.add({
            severity: 'success', summary: '已儲存', detail: `${row.courseId} ${INLINE_FIELDS[e.field].label}`, life: 2000,
          });
        },
        error: () => {
          this.unsaved.delete(row.pkid);
          this.setSaving(row.pkid, false);
          // Only this field goes back: other columns may come from a search that answered meanwhile.
          this.patchRow(row.pkid, undo);
        },
      });
  }

  private patchRow(pkid: number, change: Partial<Course>): void {
    this.courses.update((list) => list.map((c) => (c.pkid === pkid ? { ...c, ...change } : c)));
  }

  private withUnsaved(c: Course): Course {
    const change = this.unsaved.get(c.pkid);
    return change ? { ...c, ...change } : c;
  }

  private setSaving(pkid: number, saving: boolean): void {
    this.savingRows.update((set) => {
      const next = new Set(set);
      if (saving) next.add(pkid);
      else next.delete(pkid);
      return next;
    });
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
