import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '@core/services/auth.service';
import {
  CLIENT_ERRORS_URL,
  ClientErrorService,
  DEDUPE_WINDOW_MS,
  MAX_MESSAGE_LENGTH,
  MAX_REPORTS_PER_PAGE,
  MAX_STACK_LENGTH,
  toReport,
} from './client-error.service';

describe('ClientErrorService', () => {
  let service: ClientErrorService;
  let http: HttpTestingController;
  let token: string | null;
  let intercepted: jasmine.Spy;

  beforeEach(() => {
    token = 'token-123';
    intercepted = jasmine.createSpy('interceptor');
    const spyInterceptor: HttpInterceptorFn = (req, next) => {
      intercepted(req.url);
      return next(req);
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([spyInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { token: () => token } },
      ],
    });
    spyOnProperty(TestBed.inject(Router), 'url').and.returnValue('/app-roles/3');
    service = TestBed.inject(ClientErrorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    jasmine.clock().uninstall();
  });

  it('POSTs the error, its stack and the current route with the bearer token', () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'roleName')");
    service.report(error);

    const req = http.expectOne(CLIENT_ERRORS_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-123');
    expect(req.request.body).toEqual({
      message: "TypeError: Cannot read properties of undefined (reading 'roleName')",
      stack: error.stack,
      url: '/app-roles/3',
    });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('bypasses the HTTP interceptors (no toast or sign-out when a report fails)', () => {
    service.report(new Error('boom'));

    http.expectOne(CLIENT_ERRORS_URL).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(intercepted).not.toHaveBeenCalled();
  });

  it('swallows a failed send', () => {
    service.report(new Error('boom'));

    expect(() => http.expectOne(CLIENT_ERRORS_URL).error(new ProgressEvent('error'))).not.toThrow();
  });

  it('sends nothing while signed out', () => {
    token = null;
    service.report(new Error('boom'));

    http.expectNone(CLIENT_ERRORS_URL);
  });

  it('sends nothing for failed API calls', () => {
    service.report(new HttpErrorResponse({ status: 500, url: '/api/app-roles' }));
    service.report({ rejection: new HttpErrorResponse({ status: 0 }) });

    http.expectNone(CLIENT_ERRORS_URL);
  });

  it('reports what a rejected promise was rejected with', () => {
    service.report({ rejection: new RangeError('bad index') });

    const req = http.expectOne(CLIENT_ERRORS_URL);
    expect(req.request.body.message).toBe('RangeError: bad index');
    req.flush(null);
  });

  it('sends the same error once per window, then again after it', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 11, 17, 9, 0, 0));

    service.report(new Error('boom'));
    http.expectOne(CLIENT_ERRORS_URL).flush(null);
    service.report(new Error('boom'));
    http.expectNone(CLIENT_ERRORS_URL);
    service.report(new Error('other'));
    http.expectOne(CLIENT_ERRORS_URL).flush(null);

    jasmine.clock().tick(DEDUPE_WINDOW_MS);
    service.report(new Error('boom'));
    http.expectOne(CLIENT_ERRORS_URL).flush(null);
  });

  it(`sends at most ${MAX_REPORTS_PER_PAGE} reports per page load`, () => {
    for (let i = 0; i < MAX_REPORTS_PER_PAGE + 5; i++) service.report(new Error(`boom ${i}`));

    const reqs = http.match(CLIENT_ERRORS_URL);
    expect(reqs.length).toBe(MAX_REPORTS_PER_PAGE);
    reqs.forEach((r) => r.flush(null));
  });
});

describe('toReport', () => {
  it('describes non-Error values', () => {
    expect(toReport('plain string', '/x')).toEqual({ message: 'plain string', url: '/x' });
    expect(toReport({ code: 42 }, '/x')).toEqual({ message: '{"code":42}', url: '/x' });
    expect(toReport(undefined, '/x')).toEqual({ message: 'undefined', url: '/x' });
    expect(toReport('', '/x')!.message).toBe('(empty error)');
  });

  it('survives values JSON cannot describe', () => {
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(toReport(circular, '/x')!.message).toBe('[object Object]');
  });

  it('cuts over-long messages and stacks', () => {
    const error = new Error('m'.repeat(5000));
    error.stack = 's'.repeat(20000);

    const report = toReport(error, '/x')!;
    expect(report.message.length).toBe(MAX_MESSAGE_LENGTH);
    expect(report.stack!.length).toBe(MAX_STACK_LENGTH);
  });
});
