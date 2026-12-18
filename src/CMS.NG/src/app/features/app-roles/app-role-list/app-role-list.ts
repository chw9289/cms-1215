import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DrawerModule } from 'primeng/drawer';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { AppRole, AppRoleQuery } from '../app-role.model';
import { AppRoleService } from '../app-role.service';

export const FILTERS_KEY = 'app-role-list-filters';
export const SORT_KEY = 'app-role-list-sort';
export const PAGE_KEY = 'app-role-list-page';

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

const emptyFilters = (): AppRoleQuery => ({ keyword: null, permissionLevelFrom: null, permissionLevelTo: null });

@Component({
  selector: 'app-app-role-list',
  imports: [FormsModule, ButtonModule, DrawerModule, InputNumberModule, InputTextModule, TableModule, TooltipModule],
  templateUrl: './app-role-list.html',
  styleUrl: './app-role-list.scss',
})
export class AppRoleList implements OnInit {
  private readonly service = inject(AppRoleService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly roles = signal<AppRole[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);

  /** Editable filter values bound in the drawer. */
  protected filters: AppRoleQuery = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<AppRoleQuery>(emptyFilters());
  protected readonly activeFilterCount = computed(
    () => Object.values(this.appliedFilters()).filter((v) => v !== null && v !== undefined && v !== '').length,
  );

  protected first = 0;
  protected rows = 20;
  protected sortField = 'roleId';
  protected sortOrder = 1;

  ngOnInit(): void {
    const page = sessionState.get<PageState>(PAGE_KEY);
    if (page) ({ first: this.first, rows: this.rows } = page);

    const sort = sessionState.get<SortState>(SORT_KEY);
    if (sort) ({ sortField: this.sortField, sortOrder: this.sortOrder } = sort);

    this.filters = { ...emptyFilters(), ...sessionState.get<AppRoleQuery>(FILTERS_KEY) };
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
      next: (roles) => {
        this.roles.set(roles);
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
    void this.router.navigate(['/app-roles/new']);
  }

  protected view(role: AppRole): void {
    void this.router.navigate(['/app-roles', role.pkid]);
  }

  protected edit(role: AppRole): void {
    void this.router.navigate(['/app-roles', role.pkid, 'edit']);
  }

  protected remove(role: AppRole): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${role.pkid}</b>「${escapeHtml(role.roleId)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.delete(role.pkid).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已刪除', detail: role.roleId });
          this.load(false);
        }),
    });
  }
}

/** Trims the keyword and turns blanks into null so they are not sent / counted. */
function normalize(f: AppRoleQuery): AppRoleQuery {
  const keyword = f.keyword?.trim();
  return {
    keyword: keyword ? keyword : null,
    permissionLevelFrom: f.permissionLevelFrom ?? null,
    permissionLevelTo: f.permissionLevelTo ?? null,
  };
}
