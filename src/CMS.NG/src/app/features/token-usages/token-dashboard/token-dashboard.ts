import {
  AfterViewChecked, Component, ElementRef, InjectionToken, NgZone, OnDestroy, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { catchError, of, Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { ChartModule } from 'primeng/chart';
import { DatePickerModule } from 'primeng/datepicker';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { ADMIN_ROLE, AuthService } from '@core/services/auth.service';
import { AppUserLookup, LookupService, ModelLookup } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { addDays, parseIsoDate, parseIsoDateExact, taipeiToday, toIsoDate } from '@core/utils/date.util';
import { agentTypeLabel } from '../token-usage.model';
import {
  OTHER_KEY, TokenDailyCost, TokenDashboardQuery, TokenDashboardResult, TokenInsight, TokenInsightSeverity, TokenSeriesPoint,
} from '../token-dashboard.model';
import { TokenDashboardService } from '../token-dashboard.service';
import * as fmt from '../token-dashboard.format';

/** The clock the page reads today from (Taipei date); tests replace it. */
export const DASHBOARD_NOW = new InjectionToken<() => Date>('DASHBOARD_NOW', { factory: () => () => new Date() });

export type Preset = 'month' | '30d' | '90d' | 'ytd';
export type RangeChoice = Preset | 'custom';
/** The order presets are matched in when a URL brings dates (the first match is marked). */
export const PRESETS: readonly Preset[] = ['month', '30d', '90d', 'ytd'];
export const PRESET_LABELS: Record<RangeChoice, string> = {
  month: '本月', '30d': '近 30 天', '90d': '近 90 天', ytd: '今年', custom: '自訂',
};

/** Every preset ends today. */
export function presetRange(preset: Preset, today: Date): { from: Date; to: Date } {
  switch (preset) {
    case 'month': return { from: new Date(today.getFullYear(), today.getMonth(), 1), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case '90d': return { from: addDays(today, -89), to: today };
    case 'ytd': return { from: new Date(today.getFullYear(), 0, 1), to: today };
  }
}

/** The first preset (本月 → 近 30 天 → 近 90 天 → 今年) whose dates are from..to, or 'custom'. */
export function matchPreset(from: Date, to: Date, today: Date): RangeChoice {
  const key = `${toIsoDate(from)}..${toIsoDate(to)}`;
  return PRESETS.find((p) => { const r = presetRange(p, today); return `${toIsoDate(r.from)}..${toIsoDate(r.to)}` === key; })
    ?? 'custom';
}

export type Dimension = 'model' | 'project' | 'agentType' | 'user';
export const DIMENSION_LABELS: Record<Dimension, string> = { model: '模型', project: '專案', agentType: '代理', user: '人員' };

/** A link to the Token usage page: route plus query params. */
export interface DetailLink {
  path: string;
  queryParams: Params;
}

interface Filters {
  range: RangeChoice;
  from: Date | null;
  to: Date | null;
  userId: string | null;
  project: string | null;
  model: string | null;
}

/** Okabe-Ito, by rank; the same values as --chart-1..5 and --chart-other in token-dashboard.scss. */
const CHART_COLORS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7', '#56B4E9'];
const OTHER_COLOR = '#9CA3AF';
const AVERAGE_COLOR = '#1F2937';
const DETAIL_PATH = '/token-usages';
const API_KEYS_PATH = '/api-keys';
/** The 7 days of a week: heatmap rows. */
const WEEK = 7;

interface HeatCell {
  index: number;
  date: string;
  costUsd: number;
  level: number;
  label: string;
}

/**
 * Token 使用量總覽: KPIs, daily cost chart, insights, breakdowns and a year heatmap over the Token usage data.
 * The URL holds the filters (preset or from/to, project, model, userId): no session state. Admins may pick a user;
 * everyone else sees their own usage (the API enforces it).
 */
@Component({
  selector: 'app-token-dashboard',
  imports: [
    FormsModule, RouterLink, ButtonModule, ChartModule, DatePickerModule, InputTextModule, MessageModule, SelectModule,
    SelectButtonModule, SkeletonModule, TableModule,
  ],
  templateUrl: './token-dashboard.html',
  styleUrl: './token-dashboard.scss',
})
export class TokenDashboard implements OnInit, AfterViewChecked, OnDestroy {
  private readonly service = inject(TokenDashboardService);
  private readonly lookups = inject(LookupService);
  private readonly auth = inject(AuthService);
  private readonly menu = inject(MenuService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly now = inject(DASHBOARD_NOW);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly fmt = fmt;
  protected readonly isAdmin = this.auth.hasRole(ADMIN_ROLE);
  protected readonly rangeOptions = (Object.keys(PRESET_LABELS) as RangeChoice[]).map((value) => ({ value, label: PRESET_LABELS[value] }));
  protected readonly dimensionOptions = (['model', 'project', 'agentType', 'user'] as Dimension[])
    .filter((d) => d !== 'user' || this.isAdmin)
    .map((value) => ({ value, label: DIMENSION_LABELS[value] }));

  protected readonly data = signal<TokenDashboardResult | null>(null);
  protected readonly loading = signal(false);
  /** The first load failed: no figures to keep, so an error card with 重試 takes their place. */
  protected readonly loadFailed = signal(false);
  protected readonly dimension = signal<Dimension>('model');
  protected readonly showTable = signal(false);
  protected readonly users = signal<AppUserLookup[]>([]);
  protected readonly models = signal<ModelLookup[]>([]);
  protected readonly userOptions = computed(() => this.users().map((u) => ({ userId: u.userId, label: `${u.userId} ${u.userName}` })));

  protected filters: Filters = { range: 'month', from: null, to: null, userId: null, project: null, model: null };
  /**
   * The filters of the data on screen: links carry these, not the edited form. Set when the answer arrives, so a
   * refused query (e.g. a range over 366 days) leaves the links on the figures still shown.
   */
  private readonly applied = signal<TokenDashboardQuery | null>(null);
  /** The query last sent, answered or not: the date line shows it before the first answer. */
  private readonly requested = signal<TokenDashboardQuery | null>(null);
  private pending?: Subscription;

  protected readonly canOpenDetail = computed(() => this.menu.canOpen(DETAIL_PATH));
  protected readonly canOpenApiKeys = computed(() => this.menu.canOpen(API_KEYS_PATH));

  /** 'from ~ to' before the first answer; then the period, the compared period and whether future days were cut. */
  protected readonly dateLine = computed(() => {
    const d = this.data();
    const q = this.requested();
    if (!d) return q ? `${q.from} ~ ${q.to}（台北日期）` : '';
    const future = d.to > d.effectiveTo ? '（未來日期不計）' : '';
    return `${d.from} ~ ${d.effectiveTo}（台北日期）${future}・與上期 ${d.prevFrom} ~ ${d.prevTo} 比較`;
  });

  protected readonly isEmpty = computed(() => {
    const d = this.data();
    return !!d && d.kpis.costUsd === 0 && d.kpis.tokensIn === 0 && d.kpis.outputTokens === 0;
  });

  /** The keys of the chart's current dimension, by rank: the top 5, then OTHER_KEY when the series has one. */
  protected readonly seriesKeys = computed(() => {
    const d = this.data();
    if (!d) return [];
    const points = this.points(d);
    const top = this.breakdownKeys(d).slice(0, 5);
    return points.some((p) => p.key === OTHER_KEY) ? [...top, OTHER_KEY] : top;
  });

  /** Days of the chart: from..effectiveTo. */
  protected readonly days = computed(() => this.data()?.dailyAvg7.map((d) => d.date) ?? []);

  /** Cost per key per day (0 on days a key had no usage). */
  protected readonly seriesTable = computed(() => {
    const d = this.data();
    if (!d) return [];
    const cost = new Map(this.points(d).map((p) => [`${p.date}|${p.key}`, p.costUsd]));
    return this.days().map((date, index) => ({
      index, date, values: this.seriesKeys().map((key) => cost.get(`${date}|${key}`) ?? 0),
    }));
  });

  protected readonly chartData = computed(() => {
    const d = this.data();
    if (!d) return null;
    const keys = this.seriesKeys();
    const rows = this.seriesTable();
    return {
      labels: this.days().map((date) => date.slice(5)),
      datasets: [
        {
          type: 'line', label: '7 日平均', key: null, data: d.dailyAvg7.map((a) => a.costUsd), borderColor: this.color('--chart-average', AVERAGE_COLOR),
          borderDash: [4, 4], borderWidth: 2, pointRadius: 0, fill: false, order: 0,
        },
        ...keys.map((key, i) => ({
          type: 'bar', label: this.keyLabel(key), key, data: rows.map((r) => r.values[i]), stack: 'cost', order: 1,
          backgroundColor: key === OTHER_KEY ? this.color('--chart-other', OTHER_COLOR) : this.color(`--chart-${i + 1}`, CHART_COLORS[i]),
        })),
      ],
    };
  });

  protected readonly chartOptions = computed(() => {
    const dimension = this.dimension();
    return {
      maintainAspectRatio: false,
      animation: false,
      scales: { x: { stacked: true }, y: { stacked: true, ticks: { callback: (v: number) => `$${v}` } } },
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label: (ctx: { dataset: { label: string }; parsed: { y: number } }) => `${ctx.dataset.label}: ${fmt.usd(ctx.parsed.y)}`,
            footer: (items: { dataset: { key: string | null } }[]) =>
              dimension === 'project' && items.some((i) => i.dataset.key) ? '點擊會顯示當天全部專案的明細' : '',
          },
        },
      },
      onClick: (event: { x: number }, elements: { index: number; datasetIndex: number }[], chart: ChartLike) =>
        this.onChartClick(event, elements, chart),
    };
  });

  protected readonly chartSummary = computed(() => {
    const d = this.data();
    if (!d) return '';
    const top = this.breakdownKeys(d)[0];
    return `每日花費堆疊長條圖，${d.from} 至 ${d.effectiveTo}，共 ${fmt.usd(d.kpis.costUsd)}`
      + (top ? `，最高為 ${this.keyLabel(top)}` : '');
  });

  protected readonly donutData = computed(() => {
    const d = this.data();
    if (!d) return null;
    const items = d.breakdowns.byAgentType;
    return {
      labels: items.map((a) => agentTypeLabel(a.key)),
      datasets: [{
        data: items.map((a) => a.costUsd),
        backgroundColor: items.map((_, i) => (i < 5 ? this.color(`--chart-${i + 1}`, CHART_COLORS[i]) : this.color('--chart-other', OTHER_COLOR))),
      }],
    };
  });
  protected readonly donutOptions = { maintainAspectRatio: false, animation: false, plugins: { legend: { position: 'right' } } };

  /** 365 cells, Sunday-first weeks, 5 colour levels against the year's highest day. */
  protected readonly heatmap = computed(() => {
    const days = this.data()?.heatmap ?? [];
    const max = Math.max(0, ...days.map((d) => d.costUsd));
    const cells: HeatCell[] = days.map((d: TokenDailyCost, index) => ({
      index, date: d.date, costUsd: d.costUsd,
      level: d.costUsd <= 0 || max <= 0 ? 0 : Math.min(4, Math.ceil((d.costUsd / max) * 4)),
      label: `${d.date}，${fmt.usd(d.costUsd)}`,
    }));
    const lead = days.length ? parseIsoDate(days[0].date)!.getDay() : 0;
    return { lead: Array.from({ length: lead }), cells };
  });
  /** The heatmap cell holding the tab stop (roving tabindex); -1 = the last day. */
  protected readonly focusedCell = signal(-1);
  private readonly heatmapScroll = viewChild<ElementRef<HTMLElement>>('heatmapScroll');
  private scrolledHeatmap = false;

  ngOnInit(): void {
    this.lookups.models().pipe(catchError(() => of([] as ModelLookup[]))).subscribe((m) => this.models.set(m));
    if (this.isAdmin)
      this.lookups.appUsers().pipe(catchError(() => of([] as AppUserLookup[]))).subscribe((u) => this.users.set(u));
    this.filters = this.readUrl(this.route.snapshot.queryParamMap);
    this.load();
  }

  ngAfterViewChecked(): void {
    // Start the heatmap scrolled to the latest days (it scrolls sideways on narrow screens).
    const el = this.heatmapScroll()?.nativeElement;
    if (el && !this.scrolledHeatmap && this.data()) {
      el.scrollLeft = el.scrollWidth;
      this.scrolledHeatmap = true;
    }
  }

  ngOnDestroy(): void {
    this.pending?.unsubscribe();
  }

  // ---- filters and URL ----

  protected onRangeChange(range: RangeChoice): void {
    this.filters.range = range;
    if (range === 'custom') {
      // Start the custom dates from the range on screen (or the one asked for when nothing is shown yet).
      const q = this.applied() ?? this.requested();
      this.filters.from = parseIsoDate(q?.from);
      this.filters.to = parseIsoDate(q?.to);
      return;
    }
    this.apply();
  }

  /** Loads with the form's filters and writes them to the URL (preset, or from/to for 自訂). */
  protected apply(): void {
    if (!this.query()) return; // 自訂 without both dates
    this.writeUrl();
    this.load();
  }

  protected retry(): void {
    this.load();
  }

  private readUrl(params: { get(name: string): string | null }): Filters {
    const text = (name: string) => params.get(name)?.trim() || null;
    const common = { userId: this.isAdmin ? text('userId') : null, project: text('project'), model: text('model') };
    const preset = params.get('preset') as Preset | null;
    if (preset && PRESETS.includes(preset)) return { range: preset, from: null, to: null, ...common };
    const from = parseIsoDateExact(params.get('from'));
    const to = parseIsoDateExact(params.get('to'));
    if (from && to) return { range: matchPreset(from, to, this.today()), from, to, ...common };
    return { range: 'month', from: null, to: null, userId: null, project: null, model: null };
  }

  private writeUrl(): void {
    const f = this.filters;
    const dates: Params = f.range === 'custom'
      ? { from: f.from ? toIsoDate(f.from) : null, to: f.to ? toIsoDate(f.to) : null }
      : { preset: f.range };
    void this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: { ...dates, project: f.project?.trim() || null, model: f.model || null, userId: this.isAdmin ? f.userId || null : null },
    });
  }

  private today(): Date {
    return taipeiToday(this.now());
  }

  /** The query for the form: a preset's dates come from today, so a link reopened tomorrow moves with it. */
  private query(): TokenDashboardQuery | null {
    const f = this.filters;
    const range = f.range === 'custom' ? { from: f.from, to: f.to } : presetRange(f.range, this.today());
    if (!(range.from instanceof Date) || !(range.to instanceof Date)) return null;
    return {
      from: toIsoDate(range.from), to: toIsoDate(range.to),
      userId: this.isAdmin ? f.userId?.trim() || null : null,
      project: f.project?.trim() || null,
      model: f.model?.trim() || null,
    };
  }

  private load(): void {
    const query = this.query();
    if (!query) return;
    this.requested.set(query);
    this.loading.set(true);
    this.pending?.unsubscribe(); // a slower answer to an older query must not replace this one
    this.pending = this.service.get(query).subscribe({
      next: (result) => {
        this.applied.set(query);
        this.data.set(result);
        this.loadFailed.set(false);
        this.loading.set(false);
        if (result.series.byUser === null && this.dimension() === 'user') this.dimension.set('model');
      },
      error: () => {
        // The error toast comes from the HTTP interceptor; keep any figures already on screen.
        if (!this.data()) this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  // ---- links to the Token usage page ----

  /** The current filters as query params of the Token usage page. */
  private filterParams(): Params {
    const q = this.applied();
    const params: Params = {};
    if (q?.project) params['project'] = q.project;
    if (q?.model) params['model'] = q.model;
    if (q?.userId) params['userId'] = q.userId;
    return params;
  }

  /** 看明細 →: the range and filters on screen. */
  protected readonly detailLink = computed<DetailLink | null>(() => {
    const q = this.applied();
    if (!q || !this.canOpenDetail()) return null;
    return { path: DETAIL_PATH, queryParams: { from: q.from, to: q.to, ...this.filterParams() } };
  });

  /**
   * Where a click on the chart goes: that day with the current filters, plus the clicked segment's key for the model,
   * agent and user dimensions. A project segment adds nothing (the project filter matches part of a name, so it could
   * bring in other projects), nor does 其他 or a blank part of the day. Null when the page may not be opened.
   */
  linkFor(dateIndex: number, datasetKey: string | null): DetailLink | null {
    const date = this.days()[dateIndex];
    if (!date || !this.canOpenDetail()) return null;
    const params: Params = { from: date, to: date, ...this.filterParams() };
    if (datasetKey && datasetKey !== OTHER_KEY) {
      switch (this.dimension()) {
        case 'model': params['model'] = datasetKey; break;
        case 'agentType': params['agentType'] = datasetKey; params['groupByAgent'] = 'true'; break;
        case 'user': params['userId'] = datasetKey; break;
        case 'project': break;
      }
    }
    return { path: DETAIL_PATH, queryParams: params };
  }

  /** A heatmap day, with the current filters. */
  protected dayLink(date: string): DetailLink | null {
    if (!this.canOpenDetail()) return null;
    return { path: DETAIL_PATH, queryParams: { from: date, to: date, ...this.filterParams() } };
  }

  protected insightLink(insight: TokenInsight): DetailLink | null {
    const l = insight.link;
    if (!l || !this.canOpenDetail()) return null;
    const params: Params = { from: l.from, to: l.to };
    if (l.project) params['project'] = l.project;
    if (l.model) params['model'] = l.model;
    if (l.userId) params['userId'] = l.userId;
    return { path: DETAIL_PATH, queryParams: params };
  }

  private onChartClick(event: { x: number }, elements: { index: number; datasetIndex: number }[], chart: ChartLike): void {
    const hit = elements[0];
    const index = hit ? hit.index : Math.round(chart.scales['x'].getValueForPixel(event.x) ?? -1);
    const key = hit ? (chart.data.datasets[hit.datasetIndex] as { key?: string | null }).key ?? null : null;
    this.open(this.linkFor(index, key));
  }

  protected open(link: DetailLink | null): void {
    if (link) this.zone.run(() => void this.router.navigate([link.path], { queryParams: link.queryParams }));
  }

  // ---- heatmap keyboard ----

  protected tabIndexOf(index: number): number {
    const focused = this.focusedCell() < 0 ? this.heatmap().cells.length - 1 : this.focusedCell();
    return index === focused ? 0 : -1;
  }

  /** Arrow keys move a day (up/down) or a week (left/right); Enter opens the day's detail. */
  protected onHeatmapKey(event: KeyboardEvent, index: number, grid: HTMLElement): void {
    const cells = this.heatmap().cells;
    const step: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -WEEK, ArrowRight: WEEK };
    if (event.key === 'Enter') {
      this.open(this.dayLink(cells[index].date));
      event.preventDefault();
      return;
    }
    if (!(event.key in step)) return;
    event.preventDefault();
    const next = Math.max(0, Math.min(cells.length - 1, index + step[event.key]));
    this.focusedCell.set(next);
    grid.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus();
  }

  // ---- display helpers ----

  protected keyLabel(key: string): string {
    if (key === OTHER_KEY) return '其他';
    return this.dimension() === 'agentType' ? agentTypeLabel(key) : key;
  }

  protected readonly agentLabel = agentTypeLabel;

  protected severityIcon(severity: TokenInsightSeverity): string {
    return { warning: 'pi pi-exclamation-triangle', info: 'pi pi-info-circle', positive: 'pi pi-check-circle' }[severity];
  }

  protected severityLabel(severity: TokenInsightSeverity): string {
    return { warning: '注意', info: '資訊', positive: '好消息' }[severity];
  }

  protected rangeLabel(range: RangeChoice): string {
    return PRESET_LABELS[range];
  }

  private points(d: TokenDashboardResult): TokenSeriesPoint[] {
    const s = d.series;
    return { model: s.byModel, project: s.byProject, agentType: s.byAgentType, user: s.byUser ?? [] }[this.dimension()];
  }

  private breakdownKeys(d: TokenDashboardResult): string[] {
    const b = d.breakdowns;
    return { model: b.byModel, project: b.byProject, agentType: b.byAgentType, user: b.byUser ?? [] }[this.dimension()].map((i) => i.key);
  }

  /** A colour from the page's CSS variables, so the chart and the stylesheet agree. */
  private color(variable: string, fallback: string): string {
    const host = this.host.nativeElement;
    return getComputedStyle(host).getPropertyValue(variable).trim() || fallback;
  }

}

/** The parts of a Chart.js chart the click handler reads. */
interface ChartLike {
  scales: Record<string, { getValueForPixel(pixel: number): number | undefined }>;
  data: { datasets: unknown[] };
}
