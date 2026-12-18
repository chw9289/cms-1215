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
import { Partner, PartnerQuery } from '../partner.model';
import { PartnerService } from '../partner.service';

export const FILTERS_KEY = 'partner-list-filters';
export const SORT_KEY = 'partner-list-sort';
export const PAGE_KEY = 'partner-list-page';

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

const emptyFilters = (): PartnerQuery => ({ keyword: null });

@Component({
  selector: 'app-partner-list',
  imports: [FormsModule, ButtonModule, DrawerModule, InputTextModule, TableModule, TooltipModule],
  templateUrl: './partner-list.html',
  styleUrl: './partner-list.scss',
})
export class PartnerList implements OnInit {
  private readonly service = inject(PartnerService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly partners = signal<Partner[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);

  /** Editable filter values bound in the drawer. */
  protected filters: PartnerQuery = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<PartnerQuery>(emptyFilters());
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

    this.filters = { ...emptyFilters(), ...sessionState.get<PartnerQuery>(FILTERS_KEY) };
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
      next: (partners) => {
        this.partners.set(partners);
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
    void this.router.navigate(['/partners/new']);
  }

  protected view(p: Partner): void {
    void this.router.navigate(['/partners', p.pkid]);
  }

  /** 查看課程 — Course list filtered by this row. */
  protected courses(x: { pkid: number }): void {
    void this.router.navigate(['/courses'], { queryParams: { partnerPkid: x.pkid } });
  }

  protected edit(p: Partner): void {
    void this.router.navigate(['/partners', p.pkid, 'edit']);
  }

  protected remove(p: Partner): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${p.pkid}</b>「${escapeHtml(p.name)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(p.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: p.name });
            this.load(false);
          },
          error: () => {},
        }),
    });
  }
}

/** Trims the keyword and turns blanks into null so it is not sent / counted. */
function normalize(f: PartnerQuery): PartnerQuery {
  const keyword = f.keyword?.trim();
  return { keyword: keyword ? keyword : null };
}
