import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { catchError, of, Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { ADMIN_ROLE, AuthService } from '@core/services/auth.service';
import { AgentTypeLookup, AppUserLookup, LookupService, ModelLookup } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { parseIsoDate, parseIsoDateExact, toIsoDate } from '@core/utils/date.util';
import { sessionState } from '@core/utils/session-state';
import { agentTypeLabel, TokenUsageDaily, TokenUsageQuery, TokenUsageTotals } from '../token-usage.model';
import { TokenUsageService } from '../token-usage.service';

export const FILTERS_KEY = 'token-usage-list-filters';
const DASHBOARD_PATH = '/token-dashboard';

interface FilterModel {
  from: Date | null;
  to: Date | null;
  userId: string | null;
  project: string | null;
  model: string | null;
  agentType: string | null;
  groupByAgent: boolean;
}

/** The current month, first to last day (local time; the app's users are in Taipei). */
export function currentMonth(now = new Date()): { from: Date; to: Date } {
  return {
    from: new Date(now.getFullYear(), now.getMonth(), 1),
    to: new Date(now.getFullYear(), now.getMonth() + 1, 0),
  };
}

const defaultFilters = (): FilterModel => ({
  ...currentMonth(), userId: null, project: null, model: null, agentType: null, groupByAgent: false,
});

/** Tooltip for 輸入合計: the four kinds of input tokens. */
export function inputBreakdown(r: Pick<TokenUsageDaily, 'inputTokens' | 'cacheWrite5mTokens' | 'cacheWrite1hTokens' | 'cacheReadTokens'>): string {
  const n = (v: number) => v.toLocaleString('en-US');
  return `輸入 ${n(r.inputTokens)}\n快取寫入 (5 分鐘) ${n(r.cacheWrite5mTokens)}\n`
    + `快取寫入 (1 小時) ${n(r.cacheWrite1hTokens)}\n快取讀取 ${n(r.cacheReadTokens)}`;
}

/** Token 使用量: daily Claude Code usage. Admins pick any user; everyone else sees only their own rows (the API enforces it). */
@Component({
  selector: 'app-token-usage-list',
  imports: [
    DecimalPipe, FormsModule, RouterLink, ButtonModule, CheckboxModule, DatePickerModule, InputTextModule, SelectModule, TableModule,
    TooltipModule,
  ],
  templateUrl: './token-usage-list.html',
  styleUrl: './token-usage-list.scss',
})
export class TokenUsageList implements OnInit {
  private readonly service = inject(TokenUsageService);
  private readonly lookups = inject(LookupService);
  private readonly auth = inject(AuthService);
  private readonly menu = inject(MenuService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly isAdmin = this.auth.hasRole(ADMIN_ROLE);
  protected readonly rows = signal<TokenUsageDaily[]>([]);
  protected readonly totals = signal<TokenUsageTotals | null>(null);
  protected readonly loading = signal(false);
  protected readonly users = signal<AppUserLookup[]>([]);
  protected readonly models = signal<ModelLookup[]>([]);
  protected readonly userOptions = computed(() =>
    this.users().map((u) => ({ userId: u.userId, label: `${u.userId} ${u.userName}` })),
  );
  protected readonly breakdown = inputBreakdown;
  protected readonly agentTypes = signal<AgentTypeLookup[]>([]);
  protected readonly agentOptions = computed(() =>
    this.agentTypes().map((a) => ({ agentType: a.agentType, label: agentTypeLabel(a.agentType) })),
  );
  protected readonly agentLabel = agentTypeLabel;
  /** Whether the rows shown are split by agent (the 代理 column): set by the last search, not by the checkbox alone. */
  protected readonly splitByAgent = signal(false);

  protected filters: FilterModel = defaultFilters();
  /** Shown above the table: why 查詢 did nothing. */
  protected readonly rangeError = signal<string | null>(null);

  /** The filters of the last answered search (the rows on screen): 看圖表 → carries these to the dashboard. */
  private readonly searched = signal<TokenUsageQuery | null>(null);

  /** 看圖表 →: Token 使用量總覽 with the searched range and filters; null when the user may not open it. */
  protected readonly chartLink = computed<Params | null>(() => {
    const q = this.searched();
    if (!q || !this.menu.canOpen(DASHBOARD_PATH)) return null;
    const params: Params = { from: q.from, to: q.to };
    if (q.project) params['project'] = q.project;
    if (q.model) params['model'] = q.model;
    if (this.isAdmin && q.userId) params['userId'] = q.userId;
    return params;
  });
  protected readonly dashboardPath = DASHBOARD_PATH;

  ngOnInit(): void {
    // A link from the dashboard (or elsewhere) brings its filters once: they replace the saved ones, and the URL is
    // cleared so a reload or a later visit goes back to the saved filters.
    const params = this.route.snapshot.queryParamMap;
    this.filters = fromUrl(params) ?? fromQuery(sessionState.get<TokenUsageQuery>(FILTERS_KEY));
    if (params.keys.length) void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    this.lookups.models().pipe(catchError(() => of([] as ModelLookup[]))).subscribe((m) => this.models.set(m));
    this.lookups.agentTypes().pipe(catchError(() => of([] as AgentTypeLookup[]))).subscribe((a) => this.agentTypes.set(a));
    if (this.isAdmin)
      this.lookups.appUsers().pipe(catchError(() => of([] as AppUserLookup[]))).subscribe((u) => this.users.set(u));
    this.search();
  }

  protected resetFilters(): void {
    this.filters = defaultFilters();
    this.search();
  }

  private pending?: Subscription;

  protected search(): void {
    const { from, to } = this.filters;
    if (!(from instanceof Date) || !(to instanceof Date)) {
      this.rangeError.set('請選擇起訖日期。');
      return;
    }
    if (to < from) {
      this.rangeError.set('結束日期不可早於起始日期。');
      return;
    }
    this.rangeError.set(null);

    const query = toQuery(this.filters);
    sessionState.set(FILTERS_KEY, query);
    this.loading.set(true);
    this.pending?.unsubscribe(); // a slower answer to an older search must not replace this one
    this.pending = this.service.query(query).subscribe({
      next: (result) => {
        this.searched.set(query); // only now: after a rejected search (e.g. 400) the link follows the rows on screen
        this.rows.set(result.rows);
        this.splitByAgent.set(query.groupByAgent);
        this.totals.set(result.totals);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}

function toQuery(f: FilterModel): TokenUsageQuery {
  return {
    from: toIsoDate(f.from!),
    to: toIsoDate(f.to!),
    userId: f.userId?.trim() || null,
    project: f.project?.trim() || null,
    model: f.model?.trim() || null,
    agentType: f.agentType?.trim() || null,
    groupByAgent: f.groupByAgent,
  };
}

function fromQuery(q: TokenUsageQuery | null): FilterModel {
  if (!q) return defaultFilters();
  const month = currentMonth();
  return {
    from: parseIsoDate(q.from) ?? month.from,
    to: parseIsoDate(q.to) ?? month.to,
    userId: q.userId ?? null,
    project: q.project ?? null,
    model: q.model ?? null,
    // Filters saved before #28 have neither.
    agentType: q.agentType ?? null,
    groupByAgent: q.groupByAgent === true,
  };
}

/**
 * Filters from the URL when it has both from and to as real dates; every field the URL leaves out takes its default.
 * Null otherwise (the saved filters apply).
 */
function fromUrl(params: ParamMap): FilterModel | null {
  const from = parseIsoDateExact(params.get('from'));
  const to = parseIsoDateExact(params.get('to'));
  if (!from || !to) return null;
  const text = (name: string) => params.get(name)?.trim() || null;
  return {
    from, to, userId: text('userId'), project: text('project'), model: text('model'), agentType: text('agentType'),
    groupByAgent: params.get('groupByAgent') === 'true',
  };
}
