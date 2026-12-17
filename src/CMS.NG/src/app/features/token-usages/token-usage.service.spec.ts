import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { TokenUsageResult } from './token-usage.model';
import { TokenUsageService } from './token-usage.service';

describe('TokenUsageService', () => {
  const url = `${environment.apiUrl}/token-usages`;
  const result: TokenUsageResult = {
    rows: [],
    totals: {
      inputTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0, cacheReadTokens: 0,
      tokensIn: 0, outputTokens: 0, costUsd: 0,
    },
  };

  let service: TokenUsageService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TokenUsageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('query() GETs /token-usages with every filter', () => {
    service
      .query({
        from: '2026-12-01', to: '2026-12-31', userId: 'dev1', project: ' cms ', model: 'claude-opus-5-5',
        agentType: ' Explore ', groupByAgent: true,
      })
      .subscribe((r) => expect(r).toEqual(result));

    const req = http.expectOne((r) => r.url === url);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.get('to')).toBe('2026-12-31');
    expect(req.request.params.get('userId')).toBe('dev1');
    expect(req.request.params.get('project')).toBe('cms');
    expect(req.request.params.get('model')).toBe('claude-opus-5-5');
    expect(req.request.params.get('agentType')).toBe('Explore');
    expect(req.request.params.get('groupByAgent')).toBe('true');
    req.flush(result);
  });

  it('query() leaves blank filters and groupByAgent=false out', () => {
    service
      .query({ from: '2026-12-01', to: '2026-12-31', userId: null, project: '  ', model: null, agentType: ' ', groupByAgent: false })
      .subscribe();

    const req = http.expectOne((r) => r.url === url);
    expect(req.request.params.keys()).toEqual(['from', 'to']);
    req.flush(result);
  });
});
