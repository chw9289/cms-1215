import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { TokenDashboardService } from './token-dashboard.service';

describe('TokenDashboardService', () => {
  let service: TokenDashboardService;
  let http: HttpTestingController;
  const url = `${environment.apiUrl}/token-usages/dashboard`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(TokenDashboardService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('GETs the dashboard with the range and the filters that are set, trimmed', () => {
    service.get({ from: '2026-12-01', to: '2026-12-17', userId: ' dev1 ', project: 'cms', model: 'claude-opus-5-5' })
      .subscribe();

    const req = http.expectOne((r) => r.url === url);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('from')).toBe('2026-12-01');
    expect(req.request.params.get('to')).toBe('2026-12-17');
    expect(req.request.params.get('userId')).toBe('dev1');
    expect(req.request.params.get('project')).toBe('cms');
    expect(req.request.params.get('model')).toBe('claude-opus-5-5');
    req.flush({});
  });

  it('leaves blank filters out', () => {
    service.get({ from: '2026-12-01', to: '2026-12-17', userId: null, project: '  ', model: null }).subscribe();

    const req = http.expectOne((r) => r.url === url);
    expect(req.request.params.keys()).toEqual(['from', 'to']);
    req.flush({});
  });
});
