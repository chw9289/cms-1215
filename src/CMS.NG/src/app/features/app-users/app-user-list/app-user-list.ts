import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, of, Subscription } from 'rxjs';
import { ConfirmationService, MessageService, SortEvent } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DrawerModule } from 'primeng/drawer';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { AppRoleLookup, LookupService, appRoleLabel } from '@core/services/lookup.service';
import { parseIsoDate, toIsoDate } from '@core/utils/date.util';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { AppUser, AppUserQuery } from '../app-user.model';
import { AppUserService } from '../app-user.service';

export const FILTERS_KEY = 'app-user-list-filters';
export const SORT_KEY = 'app-user-list-sort';
export const PAGE_KEY = 'app-user-list-page';

interface SortState { sortField: string; sortOrder: number; }
interface PageState { first: number; rows: number; }

/** Drawer model: same as AppUserQuery but with Date objects for the datepickers. */
interface FilterModel {
  keyword: string | null;
  isActive: boolean | null;
  roleId: string | null;
  passwordUpdatedFrom: Date | null;
  passwordUpdatedTo: Date | null;
}

const emptyFilters = (): FilterModel => ({
  keyword: null, isActive: null, roleId: null, passwordUpdatedFrom: null, passwordUpdatedTo: null,
});

/** Options for the tri-state bool filter; clearing the select (null) means 全部. */
export const BOOL_OPTIONS = [
  { label: '是', value: true },
  { label: '否', value: false },
];

@Component({
  selector: 'app-app-user-list',
  imports: [
    DatePipe, FormsModule, ButtonModule, DatePickerModule, DrawerModule, InputTextModule, SelectModule,
    TableModule, TooltipModule,
  ],
  templateUrl: './app-user-list.html',
  styleUrl: './app-user-list.scss',
})
export class AppUserList implements OnInit {
  private readonly service = inject(AppUserService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly users = signal<AppUser[]>([]);
  protected readonly loading = signal(false);
  protected readonly filterVisible = signal(false);
  protected readonly boolOptions = BOOL_OPTIONS;

  protected readonly roles = signal<AppRoleLookup[]>([]);
  protected readonly roleOptions = computed(() =>
    this.roles().map((r) => ({ roleId: r.roleId, label: appRoleLabel(r) })),
  );

  /** Editable filter values bound in the drawer. */
  protected filters: FilterModel = emptyFilters();
  /** Filters actually applied to the current result. */
  protected readonly appliedFilters = signal<AppUserQuery>(toQuery(emptyFilters()));
  protected readonly activeFilterCount = computed(
    () => Object.values(this.appliedFilters()).filter((v) => v !== null && v !== undefined && v !== '').length,
  );

  protected first = 0;
  protected rows = 20;
  protected sortField = 'userId';
  protected sortOrder = 1;

  ngOnInit(): void {
    const page = sessionState.get<PageState>(PAGE_KEY);
    if (page) ({ first: this.first, rows: this.rows } = page);

    const sort = sessionState.get<SortState>(SORT_KEY);
    if (sort) ({ sortField: this.sortField, sortOrder: this.sortOrder } = sort);

    this.lookups
      .appRoles()
      .pipe(catchError(() => of([] as AppRoleLookup[])))
      .subscribe((roles) => {
        this.roles.set(roles);

        // Restore filters after lookups load; `?roleId=` from AppRole 查看使用者 replaces them.
        const roleId = this.route.snapshot.queryParamMap.get('roleId')?.trim();
        if (roleId) {
          this.filters = { ...emptyFilters(), roleId };
          this.first = 0;
          sessionState.set<PageState>(PAGE_KEY, { first: 0, rows: this.rows });
        } else {
          this.filters = fromQuery(sessionState.get<AppUserQuery>(FILTERS_KEY));
        }
        this.load(false);
      });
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
      next: (users) => {
        this.users.set(users);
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
    void this.router.navigate(['/app-users/new']);
  }

  protected view(u: AppUser): void {
    void this.router.navigate(['/app-users', u.pkid]);
  }

  protected edit(u: AppUser): void {
    void this.router.navigate(['/app-users', u.pkid, 'edit']);
  }

  protected remove(u: AppUser): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${u.pkid}</b>「${escapeHtml(u.userId)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.delete(u.pkid).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已刪除', detail: u.userId });
          this.load(false);
        }),
    });
  }
}

/** Drawer model → API query: trims strings, blanks → null, dates → 'yyyy-MM-dd'. `false` is kept. */
function toQuery(f: FilterModel): AppUserQuery {
  const keyword = f.keyword?.trim();
  const iso = (d: Date | null) => (d instanceof Date ? toIsoDate(d) : null);
  return {
    keyword: keyword ? keyword : null,
    isActive: f.isActive ?? null,
    roleId: f.roleId?.trim() || null,
    passwordUpdatedFrom: iso(f.passwordUpdatedFrom),
    passwordUpdatedTo: iso(f.passwordUpdatedTo),
  };
}

/** Saved query (session storage) → drawer model. */
function fromQuery(q: AppUserQuery | null): FilterModel {
  if (!q) return emptyFilters();
  return {
    keyword: q.keyword ?? null,
    isActive: q.isActive ?? null,
    roleId: q.roleId ?? null,
    passwordUpdatedFrom: parseIsoDate(q.passwordUpdatedFrom),
    passwordUpdatedTo: parseIsoDate(q.passwordUpdatedTo),
  };
}
