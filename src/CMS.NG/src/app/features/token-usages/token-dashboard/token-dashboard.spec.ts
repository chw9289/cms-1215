import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AuthService } from '@core/services/auth.service';
import { LookupService } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { addDays, toIsoDate } from '@core/utils/date.util';
import { TokenDashboardQuery, TokenDashboardResult } from '../token-dashboard.model';
import { TokenDashboardService } from '../token-dashboard.service';
import { DASHBOARD_NOW, matchPreset, presetRange, TokenDashboard } from './token-dashboard';

@Component({ template: 'detail' })
class DetailPage {}

/** 2026-12-17 at noon in Taipei. */
const DEC_17 = new Date(Date.UTC(2026, 11, 17, 4, 0));

function sample(): TokenDashboardResult {
  const days = Array.from({ length: 17 }, (_, i) => toIsoDate(new Date(2026, 11, 1 + i)));
  return {
    from: '2026-12-01', to: '2026-12-17', effectiveTo: '2026-12-17', prevFrom: '2026-11-14', prevTo: '2026-11-30',
    kpis: {
      costUsd: 187.4, prevCostUsd: 158.8, costChangeRatio: 0.18, tokensIn: 46_900_000, outputTokens: 1_300_000,
      cacheHitRate: 0.92, prevCacheHitRate: 0.88, cacheHitRateDelta: 0.04, cacheSavingsUsd: 412.8, noCacheCostUsd: 600.2,
      forecast: { monthEndCostUsd: 341, lastMonthCostUsd: 243, changeRatio: 0.4 },
    },
    series: {
      byModel: [
        { date: '2026-12-01', key: 'claude-opus-5-5', costUsd: 4.2 }, { date: '2026-12-02', key: 'claude-haiku-5-5', costUsd: 1 },
      ],
      byProject: [{ date: '2026-12-01', key: 'cms', costUsd: 5.2 }],
      byAgentType: [{ date: '2026-12-01', key: 'main', costUsd: 3 }, { date: '2026-12-01', key: 'Explore', costUsd: 2.2 }],
      byUser: [{ date: '2026-12-01', key: 'dev1', costUsd: 5.2 }],
    },
    dailyAvg7: days.map((date) => ({ date, costUsd: 1 })),
    breakdowns: {
      byModel: [
        { key: 'claude-opus-5-5', costUsd: 4.2, tokens: 100, share: 0.81 },
        { key: 'claude-haiku-5-5', costUsd: 1, tokens: 50, share: 0.19 },
      ],
      byProject: [{ key: 'cms', costUsd: 5.2, tokens: 150, share: 1 }],
      byAgentType: [
        { key: 'main', costUsd: 3, tokens: 120, share: 0.58, tokenShare: 0.8, costShare: 0.58 },
        { key: 'Explore', costUsd: 2.2, tokens: 30, share: 0.42, tokenShare: 0.2, costShare: 0.42 },
      ],
      byUser: [{ key: 'dev1', costUsd: 5.2, tokens: 150, share: 1, cacheHitRate: 0.9 }],
    },
    heatmap: Array.from({ length: 365 }, (_, i) => ({
      date: toIsoDate(addDays(new Date(2026, 11, 17), i - 364)), costUsd: i === 364 ? 4 : i === 360 ? 1 : 0,
    })),
    insights: [
      { kind: 'spike', severity: 'warning', message: '12/09 花費 $28.40，是前 28 天中位數的 4.2 倍',
        link: { from: '2026-12-09', to: '2026-12-09', userId: null, project: 'cms', model: null } },
      { kind: 'modelConcentration', severity: 'info', message: 'claude-opus-5-5 佔了本期 81% 的花費', link: null },
    ],
    missingPriceModels: [],
  };
}

const empty = (): TokenDashboardResult => ({
  ...sample(),
  kpis: { ...sample().kpis, costUsd: 0, prevCostUsd: 0, costChangeRatio: null, tokensIn: 0, outputTokens: 0, cacheHitRate: null,
    prevCacheHitRate: null, cacheHitRateDelta: null, cacheSavingsUsd: 0, noCacheCostUsd: 0, forecast: null },
  series: { byModel: [], byProject: [], byAgentType: [], byUser: [] },
  breakdowns: { byModel: [], byProject: [], byAgentType: [], byUser: [] },
  insights: [],
});

describe('TokenDashboard', () => {
  let service: jasmine.SpyObj<TokenDashboardService>;
  let auth: jasmine.SpyObj<AuthService>;
  let canOpen: jasmine.Spy;
  let now: Date;
  let harness: RouterTestingHarness;
  let page: TokenDashboard;
  let el: HTMLElement;

  beforeEach(async () => {
    now = DEC_17;
    service = jasmine.createSpyObj<TokenDashboardService>('TokenDashboardService', ['get']);
    service.get.and.callFake(() => of(sample()));
    const lookups = jasmine.createSpyObj<LookupService>('LookupService', ['models', 'appUsers']);
    lookups.models.and.returnValue(of([{ model: 'claude-opus-5-5' }]));
    lookups.appUsers.and.returnValue(of([{ pkid: 1, userId: 'dev1', userName: 'Dev One' }]));
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['hasRole']);
    auth.hasRole.and.returnValue(false);
    canOpen = jasmine.createSpy('canOpen').and.returnValue(true);

    TestBed.configureTestingModule({
      providers: [
        ...provideTestingDefaults(),
        provideRouter([
          { path: 'token-dashboard', component: TokenDashboard },
          { path: 'token-usages', component: DetailPage },
          { path: 'api-keys', component: DetailPage },
        ]),
        { provide: TokenDashboardService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: AuthService, useValue: auth },
        { provide: MenuService, useValue: { canOpen } },
        { provide: DASHBOARD_NOW, useValue: () => now },
      ],
    });
  });

  async function open(url = '/token-dashboard', isAdmin = false): Promise<void> {
    auth.hasRole.and.returnValue(isAdmin);
    harness = await RouterTestingHarness.create();
    page = await harness.navigateByUrl(url, TokenDashboard);
    el = harness.routeNativeElement!;
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  const query = (n = 0): TokenDashboardQuery => service.get.calls.argsFor(n)[0];
  const testId = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`);
  const router = () => TestBed.inject(Router);
  /** Reaches protected members the template uses. */
  const p = () => page as unknown as Record<string, any>;

  // ---- presets and URL ----

  describe('presets', () => {
    const today = new Date(2026, 11, 17);
    it('all end today', () => {
      const range = (preset: Parameters<typeof presetRange>[0]) => {
        const r = presetRange(preset, today);
        return `${toIsoDate(r.from)}..${toIsoDate(r.to)}`;
      };
      expect(range('month')).toBe('2026-12-01..2026-12-17');
      expect(range('30d')).toBe('2026-11-18..2026-12-17');
      expect(range('90d')).toBe('2026-09-19..2026-12-17');
      expect(range('ytd')).toBe('2026-01-01..2026-12-17');
    });

    it('marks the first matching preset, so January\'s 本月 wins over 今年, and anything else as 自訂', () => {
      const jan10 = new Date(2027, 0, 10);
      expect(matchPreset(new Date(2027, 0, 1), jan10, jan10)).toBe('month');
      expect(matchPreset(new Date(2026, 10, 18), today, today)).toBe('30d');
      expect(matchPreset(new Date(2026, 11, 1), new Date(2026, 11, 31), today)).toBe('custom');
    });
  });

  it('starts with 本月 (to = today) and no filters when the URL has none', async () => {
    await open();

    expect(query()).toEqual({ from: '2026-12-01', to: '2026-12-17', userId: null, project: null, model: null });
    expect(p()['filters'].range).toBe('month');
    expect(testId('date-line')!.textContent).toContain('2026-12-01 ~ 2026-12-17（台北日期）・與上期 2026-11-14 ~ 2026-11-30 比較');
  });

  it('recomputes a preset from today, so a link reopened the next day moves with it', async () => {
    now = new Date(Date.UTC(2026, 11, 18, 4, 0));
    await open('/token-dashboard?preset=month&project=cms');

    expect(query()).toEqual({ from: '2026-12-01', to: '2026-12-18', userId: null, project: 'cms', model: null });
  });

  it('takes the preset over dates in the URL', async () => {
    await open('/token-dashboard?preset=30d&from=2026-01-01&to=2026-01-31');

    expect(query().from).toBe('2026-11-18');
    expect(p()['filters'].range).toBe('30d');
  });

  it('marks URL dates as a preset when they match one, otherwise 自訂 (dates still used)', async () => {
    await open('/token-dashboard?from=2026-12-01&to=2026-12-31&model=claude-opus-5-5');

    expect(query()).toEqual({ from: '2026-12-01', to: '2026-12-31', userId: null, project: null, model: 'claude-opus-5-5' });
    expect(p()['filters'].range).toBe('custom');
    expect(testId('kpi-forecast')!.textContent).toContain('$341.00'); // to is after today: still forecast
  });

  for (const url of ['/token-dashboard?from=2026-12-01', '/token-dashboard?from=2026-12-01&to=2026-02-31&project=x']) {
    it(`falls back to 本月 and no filters unless both dates are valid: ${url}`, async () => {
      await open(url);

      expect(query()).toEqual({ from: '2026-12-01', to: '2026-12-17', userId: null, project: null, model: null });
    });
  }

  it('ignores userId in the URL for non-admins', async () => {
    await open('/token-dashboard?preset=month&userId=dev2');

    expect(query().userId).toBeNull();
  });

  it('writes a preset to the URL without dates, and 自訂 as from/to', async () => {
    await open('/token-dashboard?project=cms');
    p()['filters'].project = 'cms';

    p()['onRangeChange']('90d');
    await harness.fixture.whenStable();
    expect(router().url).toBe('/token-dashboard?preset=90d&project=cms');
    expect(query(1).from).toBe('2026-09-19');

    p()['onRangeChange']('custom');
    p()['filters'].from = new Date(2026, 10, 1);
    p()['filters'].to = new Date(2026, 10, 30);
    p()['apply']();
    await harness.fixture.whenStable();
    expect(router().url).toBe('/token-dashboard?from=2026-11-01&to=2026-11-30&project=cms');
    expect(query(2).to).toBe('2026-11-30');
  });

  it('sends a custom range the API will refuse, leaving the error to it', async () => {
    await open('/token-dashboard?from=2026-12-10&to=2026-12-01');

    expect(query()).toEqual(jasmine.objectContaining({ from: '2026-12-10', to: '2026-12-01' }));
  });

  // ---- admin and non-admin ----

  it('shows the user filter, the 人員 dimension and the user ranking to admins', async () => {
    await open('/token-dashboard', true);
    expect(testId('user-filter')).not.toBeNull();
    expect(testId('users')).not.toBeNull();
    expect(p()['dimensionOptions'].map((o: { value: string }) => o.value)).toContain('user');
  });

  it('shows no user filter, 人員 dimension or user ranking to others', async () => {
    service.get.and.callFake(() => of({ ...sample(), series: { ...sample().series, byUser: null },
      breakdowns: { ...sample().breakdowns, byUser: null } }));
    await open('/token-dashboard', false);
    expect(testId('user-filter')).toBeNull();
    expect(testId('users')).toBeNull();
    expect(p()['dimensionOptions'].map((o: { value: string }) => o.value)).not.toContain('user');
  });

  it('passes an admin\'s user filter to the API and to links', async () => {
    await open('/token-dashboard?preset=month&userId=dev1', true);

    expect(query().userId).toBe('dev1');
    expect(page.linkFor(0, null)!.queryParams).toEqual({ from: '2026-12-01', to: '2026-12-01', userId: 'dev1' });
  });

  // ---- KPIs and states ----

  it('shows the KPIs with 估算 labels', async () => {
    await open();

    expect(testId('kpi-savings')!.textContent).toContain('$412.80');
    expect(testId('kpi-cost')!.textContent).toContain('$187.40');
    expect(testId('kpi-cost-change')!.textContent).toContain('▲+18%');
    expect(testId('kpi-forecast')!.textContent).toContain('$341.00');
    expect(testId('kpi-tokens')!.textContent).toContain('48.2M');
    expect(testId('kpis')!.textContent).toContain('估算');
  });

  it('explains a negative saving', async () => {
    service.get.and.returnValue(of({ ...sample(), kpis: { ...sample().kpis, cacheSavingsUsd: -10 } }));
    await open();

    expect(testId('kpi-savings')!.textContent).toContain('−$10.00');
    expect(testId('kpis')!.textContent).toContain('cache 寫入成本高於節省');
  });

  it('keeps the forecast slot with a hint when there is no forecast', async () => {
    service.get.and.returnValue(of({ ...sample(), kpis: { ...sample().kpis, forecast: null } }));
    await open();

    expect(testId('kpi-forecast')!.textContent).toContain('—');
    expect(testId('forecast-hint')!.textContent).toContain('選含今天的區間才會預測');
  });

  it('shows no price warning when every model has a price', async () => {
    await open();
    expect(testId('missing-prices')).toBeNull();
  });

  it('warns about models without a price', async () => {
    service.get.and.returnValue(of({ ...sample(), missingPriceModels: ['mystery', 'other'] }));
    await open();
    expect(testId('missing-prices')!.textContent).toContain('以下模型沒有牌價，節省以 $0 計：mystery、other');
  });

  it('shows the empty state with the API key hint when there is no usage', async () => {
    service.get.and.returnValue(of(empty()));
    await open();

    expect(testId('empty')!.textContent).toContain('這段期間沒有用量');
    expect(testId('api-keys-link')).not.toBeNull();
    expect(testId('no-insights')!.textContent).toContain('這段期間沒有值得注意的事');
    expect(testId('kpi-cost')!.textContent).toContain('$0.00');
  });

  it('hides the API key hint when the user may not open that page', async () => {
    canOpen.and.callFake((url: string) => url !== '/api-keys');
    service.get.and.returnValue(of(empty()));
    await open();

    expect(testId('empty')).not.toBeNull();
    expect(testId('api-keys-link')).toBeNull();
  });

  it('shows skeletons first, then fades the old figures while a new query loads', async () => {
    const first = new Subject<TokenDashboardResult>();
    service.get.and.returnValue(first);
    await open();
    expect(testId('skeleton')).not.toBeNull();

    first.next(sample());
    harness.detectChanges();
    expect(testId('skeleton')).toBeNull();

    const second = new Subject<TokenDashboardResult>();
    service.get.and.returnValue(second);
    p()['apply']();
    harness.detectChanges();
    expect(testId('dashboard')!.classList).toContain('refetching');
    expect(testId('dashboard')!.getAttribute('aria-busy')).toBe('true');
    expect(testId('kpi-cost')!.textContent).toContain('$187.40');
  });

  it('never lets an older, slower answer replace a newer one', async () => {
    const older = new Subject<TokenDashboardResult>();
    const newer = new Subject<TokenDashboardResult>();
    service.get.and.returnValues(older as Observable<TokenDashboardResult>, newer as Observable<TokenDashboardResult>);
    await open();
    p()['apply']();

    newer.next({ ...sample(), kpis: { ...sample().kpis, costUsd: 2 } });
    older.next({ ...sample(), kpis: { ...sample().kpis, costUsd: 1 } });
    harness.detectChanges();

    expect(testId('kpi-cost')!.textContent).toContain('$2.00');
  });

  it('shows an error card with 重試 when the first load fails, and keeps old figures when a later one does', async () => {
    service.get.and.returnValue(throwError(() => new Error('500')));
    await open();
    expect(testId('load-error')!.textContent).toContain('無法載入用量資料');

    service.get.and.returnValue(of(sample()));
    clickPButton(el, 'retry-btn');
    harness.detectChanges();
    expect(testId('load-error')).toBeNull();
    expect(testId('kpi-cost')!.textContent).toContain('$187.40');

    service.get.and.returnValue(throwError(() => new Error('500')));
    p()['apply']();
    harness.detectChanges();
    expect(testId('load-error')).toBeNull();
    expect(testId('dashboard')!.classList).not.toContain('refetching');
    expect(testId('kpi-cost')!.textContent).toContain('$187.40');
  });

  it('shows the range asked for in the date line before the first answer', async () => {
    service.get.and.returnValue(new Subject<TokenDashboardResult>());
    await open('/token-dashboard?from=2026-11-01&to=2026-11-30');

    expect(testId('date-line')!.textContent).toBe('2026-11-01 ~ 2026-11-30（台北日期）');
  });

  it('keeps 看明細 →, chart and heatmap links and 自訂 on the figures shown when a query is refused (e.g. over 366 days)', async () => {
    await open('/token-dashboard?preset=month&project=cms');
    service.get.and.returnValue(throwError(() => new Error('400')));

    p()['onRangeChange']('custom');
    p()['filters'].from = new Date(2024, 0, 1);
    p()['filters'].project = 'shop';
    p()['apply']();
    harness.detectChanges();

    expect(testId('detail-link')!.getAttribute('href')).toBe('/token-usages?from=2026-12-01&to=2026-12-17&project=cms');
    expect(page.linkFor(1, null)!.queryParams).toEqual({ from: '2026-12-02', to: '2026-12-02', project: 'cms' });
    expect(p()['dayLink']('2026-12-03').queryParams).toEqual({ from: '2026-12-03', to: '2026-12-03', project: 'cms' });
    p()['onRangeChange']('custom');
    expect(toIsoDate(p()['filters'].from)).toBe('2026-12-01');
  });

  // ---- chart, links, insights ----

  describe('linkFor()', () => {
    beforeEach(async () => open('/token-dashboard?preset=month&project=cms&model=claude-opus-5-5'));

    it('opens the day with the current filters for a blank part of the day', () => {
      expect(page.linkFor(1, null)).toEqual({
        path: '/token-usages', queryParams: { from: '2026-12-02', to: '2026-12-02', project: 'cms', model: 'claude-opus-5-5' },
      });
    });

    it('adds the model of a model segment', () => {
      expect(page.linkFor(0, 'claude-haiku-5-5')!.queryParams['model']).toBe('claude-haiku-5-5');
    });

    it('adds the agent type, split by agent, for an agent segment', () => {
      p()['dimension'].set('agentType');
      expect(page.linkFor(0, 'Explore')!.queryParams).toEqual(jasmine.objectContaining({ agentType: 'Explore', groupByAgent: 'true' }));
    });

    it('adds the user of a user segment', () => {
      p()['dimension'].set('user');
      expect(page.linkFor(0, 'dev9')!.queryParams['userId']).toBe('dev9');
    });

    it('adds nothing for a project segment or 其他', () => {
      p()['dimension'].set('project');
      expect(page.linkFor(0, 'shop')!.queryParams).toEqual({ from: '2026-12-01', to: '2026-12-01', project: 'cms', model: 'claude-opus-5-5' });
      p()['dimension'].set('model');
      expect(page.linkFor(0, '__other')!.queryParams['model']).toBe('claude-opus-5-5');
    });

    it('is null outside the chart\'s days', () => {
      expect(page.linkFor(99, null)).toBeNull();
    });
  });

  it('adds a tooltip line for project segments only', async () => {
    await open();
    const footer = () => p()['chartOptions']().plugins.tooltip.callbacks.footer([{ dataset: { key: 'cms' } }]);

    expect(footer()).toBe('');
    p()['dimension'].set('project');
    expect(footer()).toBe('點擊會顯示當天全部專案的明細');
  });

  it('stacks the top keys by rank with a 7-day average line, filling days without usage with 0', async () => {
    await open();
    const data = p()['chartData']();

    expect(data.datasets.map((d: { label: string }) => d.label)).toEqual(['7 日平均', 'claude-opus-5-5', 'claude-haiku-5-5']);
    expect(data.datasets[1].data.slice(0, 3)).toEqual([4.2, 0, 0]);
    expect(data.datasets[2].data.slice(0, 3)).toEqual([0, 1, 0]);
    expect(data.labels.length).toBe(17);

    p()['dimension'].set('agentType');
    expect(p()['chartData']().datasets.map((d: { label: string }) => d.label)).toEqual(['7 日平均', '主對話', 'Explore']);
  });

  it('links 看明細 → and the insights to the Token usage page, with the current filters', async () => {
    await open('/token-dashboard?preset=month&project=cms');

    const detail = testId('detail-link') as HTMLAnchorElement;
    expect(detail.getAttribute('href')).toBe('/token-usages?from=2026-12-01&to=2026-12-17&project=cms');

    const insights = all('insight');
    expect(insights.length).toBe(2);
    expect(insights[0].textContent).toContain('注意');
    expect((testId('insight-link') as HTMLAnchorElement).getAttribute('href'))
      .toBe('/token-usages?from=2026-12-09&to=2026-12-09&project=cms');
    expect(insights[1].querySelector('a')).toBeNull(); // no link
  });

  it('shows no links to the Token usage page when the user may not open it', async () => {
    canOpen.and.callFake((url: string) => url !== '/token-usages');
    await open();

    expect(testId('detail-link')).toBeNull();
    expect(testId('insight-link')).toBeNull();
    expect(page.linkFor(0, null)).toBeNull();
    expect(el.querySelector('.cell.clickable')).toBeNull();
  });

  it('lists the chart as a table on request', async () => {
    await open();
    expect(testId('series-table')).toBeNull();

    testId('table-toggle')!.click();
    harness.detectChanges();

    expect(testId('series-table')!.textContent).toContain('2026-12-01');
    expect(testId('series-table')!.textContent).toContain('$4.20');
  });

  it('marks every table header cell as a column header, and labels the link column 明細', async () => {
    await open();
    testId('table-toggle')!.click();
    harness.detectChanges();

    const headers = Array.from(el.querySelectorAll('th'));
    expect(headers.length).toBeGreaterThan(0);
    expect(headers.filter((th) => th.getAttribute('scope') !== 'col').map((th) => th.textContent?.trim())).toEqual([]);
    const seriesHeaders = testId('series-table')!.querySelectorAll('th');
    expect(seriesHeaders[seriesHeaders.length - 1].textContent?.trim()).toBe('明細');
  });

  // ---- heatmap ----

  it('draws 365 days with labels, the tab stop on today, and moves by keyboard', async () => {
    await open('/token-dashboard?preset=month&model=claude-opus-5-5');
    const cells = el.querySelectorAll<HTMLElement>('[role="gridcell"]');

    expect(cells.length).toBe(365);
    expect(cells[364].getAttribute('aria-label')).toBe('2026-12-17，$4.00');
    expect(cells[364].getAttribute('tabindex')).toBe('0');
    expect(cells[0].getAttribute('tabindex')).toBe('-1');
    expect(cells[364].classList).toContain('level-4');
    expect(cells[360].classList).toContain('level-1');

    cells[364].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    harness.detectChanges();
    expect(cells[357].getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(cells[357]);

    cells[357].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await harness.fixture.whenStable();
    expect(router().url).toBe('/token-usages?from=2026-12-10&to=2026-12-10&model=claude-opus-5-5');
  });
});
