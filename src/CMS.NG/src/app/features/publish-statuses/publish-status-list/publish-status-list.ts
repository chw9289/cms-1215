import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { PublishStatus, PublishStatusQuery } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';

export const FILTERS_KEY = 'publish-status-list-filters';
export const SORT_KEY = 'publish-status-list-sort';
export const PAGE_KEY = 'publish-status-list-page';

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

const emptyFilters = (): PublishStatusQuery => ({ keyword: null, isDraft: null, isPublished: null, isDiscontinued: null });

/** Options for tri-state bool filters; clearing the select (null) means 全部. */
export const BOOL_OPTIONS = [
  { label: '是', value: true },
  { label: '否', value: false },
];

@Component({
  selector: 'app-publish-status-list',
  imports: [NgTemplateOutlet, FormsModule, ButtonModule, DrawerModule, InputTextModule, SelectModule, TableModule, TooltipModule],
  templateUrl: './publish-status-list.html',
  styleUrl: './publish-status-list.scss',
})
export class PublishStatusList implements OnInit {
  private readonly service = inject(PublishStatusService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly statuses = signal<PublishStatus[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);
  protected readonly boolOptions = BOOL_OPTIONS;

  /** Editable filter values bound in the drawer. */
  protected filters: PublishStatusQuery = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<PublishStatusQuery>(emptyFilters());
  protected readonly activeFilterCount = computed(
    () => Object.values(this.appliedFilters()).filter((v) => v !== null && v !== undefined && v !== '').length,
  );

  protected first = 0;
  protected rows = 20;
  protected sortField = 'pkid';
  protected sortOrder = 1;

  ngOnInit(): void {
    const page = sessionState.get<PageState>(PAGE_KEY);
    if (page) ({ first: this.first, rows: this.rows } = page);

    const sort = sessionState.get<SortState>(SORT_KEY);
    if (sort) ({ sortField: this.sortField, sortOrder: this.sortOrder } = sort);

    this.filters = { ...emptyFilters(), ...sessionState.get<PublishStatusQuery>(FILTERS_KEY) };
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
      next: (statuses) => {
        this.statuses.set(statuses);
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
    void this.router.navigate(['/publish-statuses/new']);
  }

  protected view(s: PublishStatus): void {
    void this.router.navigate(['/publish-statuses', s.pkid]);
  }

  /** 查看課程 — Course list filtered by this row. */
  protected courses(x: { pkid: number }): void {
    void this.router.navigate(['/courses'], { queryParams: { publishStatusPkid: x.pkid } });
  }

  protected edit(s: PublishStatus): void {
    void this.router.navigate(['/publish-statuses', s.pkid, 'edit']);
  }

  protected remove(s: PublishStatus): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${s.pkid}</b>「${escapeHtml(s.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(s.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: s.description });
            this.load(false);
          },
          error: () => {},
        }),
    });
  }
}

/** Trims the keyword and turns blanks into null so they are not sent / counted. `false` is kept (it is a filter). */
function normalize(f: PublishStatusQuery): PublishStatusQuery {
  const keyword = f.keyword?.trim();
  return {
    keyword: keyword ? keyword : null,
    isDraft: f.isDraft ?? null,
    isPublished: f.isPublished ?? null,
    isDiscontinued: f.isDiscontinued ?? null,
  };
}
