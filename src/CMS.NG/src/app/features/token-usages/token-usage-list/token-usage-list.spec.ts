import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { AuthService } from '@core/services/auth.service';
import { LookupService } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { toIsoDate } from '@core/utils/date.util';
import { agentTypeLabel, TokenUsageResult } from '../token-usage.model';
import { TokenUsageService } from '../token-usage.service';
import { FILTERS_KEY, TokenUsageList, currentMonth, inputBreakdown } from './token-usage-list';

@Component({ template: '' })
class Blank {}

describe('TokenUsageList', () => {
  const result: TokenUsageResult = {
    rows: [
      { userId: 'dev1', agentType: null, usageDate: '2026-12-02', project: 'chw9289/cms-1215', model: 'claude-opus-5-5',
        inputTokens: 1200, cacheWrite5mTokens: 30000, cacheWrite1hTokens: 80000, cacheReadTokens: 2500000,
        tokensIn: 2611200, outputTokens: 45000, costUsd: 2.0068 },
      { userId: 'dev1', agentType: null, usageDate: '2026-12-01', project: 'chw9289/cms-1215', model: 'claude-haiku-5-5',
        inputTokens: 10, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0,
        tokensIn: 10, outputTokens: 5, costUsd: 0.000004 },
    ],
    totals: { inputTokens: 1210, cacheWrite5mTokens: 30000, cacheWrite1hTokens: 80000, cacheReadTokens: 2500000,
      tokensIn: 2611210, outputTokens: 45005, costUsd: 2.006804 },
  };

  let fixture: ComponentFixture<TokenUsageList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<TokenUsageService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let auth: jasmine.SpyObj<AuthService>;
  let canOpen: jasmine.Spy;

  async function create(isAdmin: boolean): Promise<void> {
    auth.hasRole.and.returnValue(isAdmin);
    fixture = TestBed.createComponent(TokenUsageList);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const month = () => currentMonth();
  const rows = () => el.querySelectorAll<HTMLElement>('[data-testid="usage-row"]');

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<TokenUsageService>('TokenUsageService', ['query']);
    service.query.and.returnValue(of(result));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['models', 'appUsers', 'agentTypes']);
    lookups.agentTypes.and.returnValue(of([{ agentType: 'main' }, { agentType: 'Explore' }, { agentType: 'unknown' }]));
    lookups.models.and.returnValue(of([{ model: 'claude-haiku-5-5' }, { model: 'claude-opus-5-5' }]));
    lookups.appUsers.and.returnValue(of([{ pkid: 1, userId: 'dev1', userName: 'Dev One' }]));
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['hasRole']);
    canOpen = jasmine.createSpy('canOpen').and.returnValue(true);

    await TestBed.configureTestingModule({
      imports: [TokenUsageList],
      providers: [
        ...provideTestingDefaults(),
        { provide: TokenUsageService, useValue: service },
        { provide: LookupService, useValue: lookups },
        { provide: AuthService, useValue: auth },
        { provide: MenuService, useValue: { canOpen } },
        provideRouter([{ path: 'token-usages', component: TokenUsageList }, { path: 'token-dashboard', component: Blank }]),
      ],
    }).compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  it('queries the current month by default and renders a row per day + project + model', async () => {
    await create(false);

    expect(service.query).toHaveBeenCalledOnceWith({
      from: toIsoDate(month().from), to: toIsoDate(month().to), userId: null, project: null, model: null,
      agentType: null, groupByAgent: false,
    });
    expect(rows().length).toBe(2);
    expect(rows()[0].textContent).toContain('2026-12-02');
    expect(rows()[0].textContent).toContain('chw9289/cms-1215');
    expect(rows()[0].textContent).toContain('2,611,200');
    expect(rows()[0].textContent).toContain('45,000');
    expect(rows()[0].textContent).toContain('2.0068');
  });

  it('currentMonth() runs from the 1st to the last day of the month', () => {
    const m = currentMonth(new Date(2024, 1, 15));
    expect(toIsoDate(m.from)).toBe('2024-02-01');
    expect(toIsoDate(m.to)).toBe('2024-02-29');
  });

  it('shows a totals row', async () => {
    await create(false);

    const totals = el.querySelector<HTMLElement>('[data-testid="totals-row"]')!;
    expect(totals.textContent).toContain('合計');
    expect(totals.textContent).toContain('2,611,210');
    expect(totals.textContent).toContain('45,005');
    expect(totals.textContent).toContain('2.0068');
  });

  it('hides the totals row when there are no rows', async () => {
    service.query.and.returnValue(of({ rows: [], totals: result.totals }));
    await create(false);

    expect(el.querySelector('[data-testid="totals-row"]')).toBeNull();
    expect(el.textContent).toContain('查無資料');
  });

  it('shows the user filter and loads users only for admins', async () => {
    await create(false);
    expect(el.querySelector('[data-testid="user-filter"]')).toBeNull();
    expect(lookups.appUsers).not.toHaveBeenCalled();

    fixture.destroy();
    await create(true);
    expect(el.querySelector('[data-testid="user-filter"]')).not.toBeNull();
    expect(lookups.appUsers).toHaveBeenCalled();
  });

  it('restores filters saved before agent types existed, with no agent filter and no split, and saves the ones searched', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(
      { from: '2026-11-01', to: '2026-11-30', userId: null, project: 'cms', model: 'claude-opus-5-5' }));
    await create(false);

    expect(service.query).toHaveBeenCalledOnceWith({
      from: '2026-11-01', to: '2026-11-30', userId: null, project: 'cms', model: 'claude-opus-5-5',
      agentType: null, groupByAgent: false,
    });
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!).project).toBe('cms');
  });

  it('本月 resets the filters to the current month', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(
      { from: '2026-11-01', to: '2026-11-30', userId: null, project: 'cms', model: null }));
    await create(false);
    service.query.calls.reset();

    clickPButton(el, 'reset-btn');

    expect(service.query).toHaveBeenCalledOnceWith({
      from: toIsoDate(month().from), to: toIsoDate(month().to), userId: null, project: null, model: null,
      agentType: null, groupByAgent: false,
    });
  });

  it('does not query when the end date is before the start date', async () => {
    await create(false);
    service.query.calls.reset();
    const component = fixture.componentInstance as unknown as { filters: { from: Date; to: Date }; search(): void };
    component.filters.from = new Date(2026, 11, 10);
    component.filters.to = new Date(2026, 11, 1);

    component.search();
    fixture.detectChanges();

    expect(service.query).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="range-error"]')!.textContent).toContain('結束日期不可早於起始日期');
  });

  // ---------- agent types (#28) ----------

  const splitResult: TokenUsageResult = {
    rows: [
      { ...result.rows[0], agentType: 'main', tokensIn: 100 },
      { ...result.rows[0], agentType: 'Explore', tokensIn: 50 },
      { ...result.rows[0], agentType: 'unknown', tokensIn: 5 },
    ],
    totals: result.totals,
  };
  const agentCells = () => [...el.querySelectorAll('[data-testid="agent-cell"]')].map((c) => c.textContent!.trim());
  const checkGroupByAgent = async () => {
    el.querySelector<HTMLElement>('[data-testid="group-by-agent"] input')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('has no 代理 column by default', async () => {
    await create(false);

    expect(el.querySelector('[data-testid="agent-header"]')).toBeNull();
    expect(agentCells()).toEqual([]);
  });

  it('依代理分組 searches again split by agent and shows the 代理 column, main as 主對話', async () => {
    await create(false);
    service.query.calls.reset();
    service.query.and.returnValue(of(splitResult));

    await checkGroupByAgent();

    expect(service.query).toHaveBeenCalledOnceWith(jasmine.objectContaining({ groupByAgent: true }));
    expect(el.querySelector('[data-testid="agent-header"]')!.textContent).toContain('代理');
    expect(agentCells()).toEqual(['主對話', 'Explore', '未知']);
  });

  it('the totals row is the same with or without the split', async () => {
    await create(false);
    const before = el.querySelector('[data-testid="totals-row"]')!.textContent!.replace(/\s+/g, '');
    service.query.and.returnValue(of(splitResult));

    await checkGroupByAgent();

    expect(el.querySelector('[data-testid="totals-row"]')!.textContent!.replace(/\s+/g, '')).toBe(before);
    expect(el.querySelector('[data-testid="totals-row"] td')!.getAttribute('colspan')).toBe('5');
  });

  it('loads agent types for the 代理 filter, with display labels', async () => {
    await create(false);

    const options = (fixture.componentInstance as unknown as { agentOptions(): { agentType: string; label: string }[] }).agentOptions();
    expect(lookups.agentTypes).toHaveBeenCalled();
    expect(options).toEqual([
      { agentType: 'main', label: '主對話' },
      { agentType: 'Explore', label: 'Explore' },
      { agentType: 'unknown', label: '未知' },
    ]);
  });

  it('restores and saves the agent filter and the split', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({
      from: '2026-11-01', to: '2026-11-30', userId: null, project: null, model: null, agentType: 'Explore', groupByAgent: true,
    }));
    service.query.and.returnValue(of(splitResult));
    await create(false);

    expect(service.query).toHaveBeenCalledOnceWith({
      from: '2026-11-01', to: '2026-11-30', userId: null, project: null, model: null, agentType: 'Explore', groupByAgent: true,
    });
    expect(el.querySelector('[data-testid="agent-header"]')).not.toBeNull();
    const saved = JSON.parse(sessionStorage.getItem(FILTERS_KEY)!);
    expect(saved.agentType).toBe('Explore');
    expect(saved.groupByAgent).toBeTrue();
  });

  it('agentTypeLabel() shows main as 主對話 and unknown as 未知', () => {
    expect(agentTypeLabel('main')).toBe('主對話');
    expect(agentTypeLabel('unknown')).toBe('未知');
    expect(agentTypeLabel('general-purpose')).toBe('general-purpose');
    expect(agentTypeLabel(null)).toBe('');
  });

  it('inputBreakdown() lists the four kinds of input tokens', () => {
    const text = inputBreakdown(result.rows[0]);
    expect(text).toContain('輸入 1,200');
    expect(text).toContain('快取寫入 (5 分鐘) 30,000');
    expect(text).toContain('快取寫入 (1 小時) 80,000');
    expect(text).toContain('快取讀取 2,500,000');
  });

  // ---------- links with the dashboard (#32) ----------

  /** Opens the page through the router, as a link from the dashboard would. */
  async function navigate(url: string, isAdmin = false): Promise<RouterTestingHarness> {
    auth.hasRole.and.returnValue(isAdmin);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, TokenUsageList);
    el = harness.routeNativeElement!;
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return harness;
  }

  it('takes filters from the URL over the saved ones, resets what the URL leaves out, and clears the URL', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify({
      from: '2026-11-01', to: '2026-11-30', userId: null, project: 'old', model: 'claude-haiku-5-5', agentType: 'Explore',
      groupByAgent: false,
    }));

    await navigate('/token-usages?from=2026-12-09&to=2026-12-09&agentType=Explore&groupByAgent=true');

    expect(service.query).toHaveBeenCalledOnceWith({
      from: '2026-12-09', to: '2026-12-09', userId: null, project: null, model: null, agentType: 'Explore', groupByAgent: true,
    });
    expect(TestBed.inject(Router).url).toBe('/token-usages');
    expect(JSON.parse(sessionStorage.getItem(FILTERS_KEY)!).from).toBe('2026-12-09');
  });

  it('restores the saved filters when the URL lacks a valid from or to, and still clears the URL', async () => {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(
      { from: '2026-11-01', to: '2026-11-30', userId: null, project: 'cms', model: null }));

    await navigate('/token-usages?from=2026-12-09&to=2026-02-31&project=x');

    expect(service.query).toHaveBeenCalledOnceWith(jasmine.objectContaining({ from: '2026-11-01', project: 'cms' }));
    expect(TestBed.inject(Router).url).toBe('/token-usages');
  });

  it('shows the range error for a URL whose to is before its from, without querying', async () => {
    await navigate('/token-usages?from=2026-12-10&to=2026-12-01');

    expect(service.query).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="range-error"]')!.textContent).toContain('結束日期不可早於起始日期');
  });

  it('links 看圖表 → to the dashboard with the searched range and filters', async () => {
    await navigate('/token-usages?from=2026-12-01&to=2026-12-31&userId=dev1&project=cms&model=claude-opus-5-5&agentType=main', true);

    expect(el.querySelector('[data-testid="chart-link"]')!.getAttribute('href'))
      .toBe('/token-dashboard?from=2026-12-01&to=2026-12-31&project=cms&model=claude-opus-5-5&userId=dev1');
  });

  it('leaves userId out of 看圖表 → for non-admins', async () => {
    await navigate('/token-usages?from=2026-12-01&to=2026-12-31&userId=dev1');
    expect(el.querySelector('[data-testid="chart-link"]')!.getAttribute('href')).toBe('/token-dashboard?from=2026-12-01&to=2026-12-31');
  });

  it('keeps 看圖表 → on the range of the rows shown when a search is rejected (e.g. over 366 days)', async () => {
    const harness = await navigate('/token-usages?from=2026-12-01&to=2026-12-31');
    service.query.and.returnValue(throwError(() => new Error('400')));
    const component = harness.routeDebugElement!.componentInstance as { filters: { from: Date; to: Date }; search(): void };
    component.filters.from = new Date(2024, 0, 1);
    component.filters.to = new Date(2026, 11, 31);

    component.search();
    harness.detectChanges();

    expect(rows().length).toBe(result.rows.length);
    expect(el.querySelector('[data-testid="chart-link"]')!.getAttribute('href')).toBe('/token-dashboard?from=2026-12-01&to=2026-12-31');
  });

  it('hides 看圖表 → when the dashboard may not be opened', async () => {
    canOpen.and.returnValue(false);
    await navigate('/token-usages');
    expect(el.querySelector('[data-testid="chart-link"]')).toBeNull();
  });

  describe('date range on a narrow screen (#36)', () => {
    /** Renders the page at the given width with real layout (global styles load in tests too). */
    async function createAt(width: number): Promise<void> {
      await create(false);
      el.style.display = 'block';
      el.style.width = `${width}px`;
      document.body.appendChild(el);
    }

    afterEach(() => el.remove());

    const box = (selector: string) => el.querySelector<HTMLElement>(selector)!.getBoundingClientRect();

    it('keeps both date fields inside a phone-width page (330px of content)', async () => {
      await createAt(330);

      const page = el.getBoundingClientRect();
      for (const id of ['f-from', 'f-to']) {
        const input = box(`#${id}`);
        expect(input.left).withContext(id).toBeGreaterThanOrEqual(page.left);
        expect(input.right).withContext(id).toBeLessThanOrEqual(page.right);
        expect(input.width).withContext(`${id} still wide enough to type a date`).toBeGreaterThanOrEqual(100);
      }
    });

    // The usual width depends on the font (Windows and Linux differ), so compare widths instead of fixing a number.
    it('keeps 起 ～ 迄 on one row at their usual width on a wide page', async () => {
      await createAt(1100);

      const from = box('#f-from');
      const to = box('#f-to');
      expect(Math.round(to.top)).toBe(Math.round(from.top));

      el.style.width = '4000px';
      expect(box('#f-to').width).withContext('not stretched by more room').toBeCloseTo(to.width, 0);

      el.style.width = '330px';
      expect(to.width).withContext('wider than when shrunk on a phone').toBeGreaterThan(box('#f-to').width);
    });
  });
});
