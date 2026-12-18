import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { CourseGroup, CourseGroupQuery } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

export const FILTERS_KEY = 'course-group-list-filters';
export const SORT_KEY = 'course-group-list-sort';
export const PAGE_KEY = 'course-group-list-page';

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

const emptyFilters = (): CourseGroupQuery => ({ keyword: null });

@Component({
  selector: 'app-course-group-list',
  imports: [FormsModule, ButtonModule, DrawerModule, InputTextModule, TableModule, TooltipModule],
  templateUrl: './course-group-list.html',
  styleUrl: './course-group-list.scss',
})
export class CourseGroupList implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly courseGroups = signal<CourseGroup[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);

  /** Editable filter values bound in the drawer. */
  protected filters: CourseGroupQuery = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<CourseGroupQuery>(emptyFilters());
  protected readonly activeFilterCount = computed(
    () => Object.values(this.appliedFilters()).filter((v) => v !== null && v !== undefined && v !== '').length,
  );

  protected first = 0;
  protected rows = 20;
  protected sortField = 'pkid';
  protected sortOrder = -1;

  ngOnInit(): void {
    const page = sessionState.get<PageState>(PAGE_KEY);
    if (page) ({ first: this.first, rows: this.rows } = page);

    const sort = sessionState.get<SortState>(SORT_KEY);
    if (sort) ({ sortField: this.sortField, sortOrder: this.sortOrder } = sort);

    this.filters = { ...emptyFilters(), ...sessionState.get<CourseGroupQuery>(FILTERS_KEY) };
    this.load(false);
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
    const query = normalize(this.filters);
    sessionState.set(FILTERS_KEY, query);
    this.appliedFilters.set(query);
    this.loading.set(true);

    this.pending?.unsubscribe(); // a slower answer to an older search must not replace this one
    this.pending = this.service.query(query).subscribe({
      next: (groups) => {
        this.courseGroups.set(groups);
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
    void this.router.navigate(['/course-groups/new']);
  }

  protected view(g: CourseGroup): void {
    void this.router.navigate(['/course-groups', g.pkid]);
  }

  /** 查看課程 — Course list filtered by this row. */
  protected courses(x: { pkid: number }): void {
    void this.router.navigate(['/courses'], { queryParams: { courseGroupPkid: x.pkid } });
  }

  protected edit(g: CourseGroup): void {
    void this.router.navigate(['/course-groups', g.pkid, 'edit']);
  }

  protected remove(g: CourseGroup): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${g.pkid}</b>「${escapeHtml(g.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(g.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: g.description });
            this.load(false);
          },
          error: () => {},
        }),
    });
  }
}

/** Trims the keyword and turns blanks into null so it is not sent / counted. */
function normalize(f: CourseGroupQuery): CourseGroupQuery {
  const keyword = f.keyword?.trim();
  return { keyword: keyword ? keyword : null };
}
