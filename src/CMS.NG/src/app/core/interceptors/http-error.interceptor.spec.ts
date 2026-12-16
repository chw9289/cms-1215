import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MessageService } from 'primeng/api';
import { describeError, httpErrorInterceptor } from './http-error.interceptor';

describe('httpErrorInterceptor', () => {
  it('toasts the server message and rethrows', () => {
    const messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([httpErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: MessageService, useValue: messages },
      ],
    });
    const http = TestBed.inject(HttpClient);
    const ctrl = TestBed.inject(HttpTestingController);
    let failed = false;

    http.post('/api/x', {}).subscribe({ error: () => (failed = true) });
    ctrl.expectOne('/api/x').flush({ message: '角色代碼已存在' }, { status: 409, statusText: 'Conflict' });

    expect(failed).toBeTrue();
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: '角色代碼已存在' }));
  });

  it('leaves 401 to the auth interceptor / login page (no toast)', () => {
    const messages = jasmine.createSpyObj<MessageService>('MessageService', ['add']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([httpErrorInterceptor])),
        provideHttpClientTesting(),
        { provide: MessageService, useValue: messages },
      ],
    });
    const http = TestBed.inject(HttpClient);
    let failed = false;

    http.get('/api/x').subscribe({ error: () => (failed = true) });
    TestBed.inject(HttpTestingController).expectOne('/api/x').flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(failed).toBeTrue();
    expect(messages.add).not.toHaveBeenCalled();
  });

  it('describeError() handles validation problem details and connection failures', () => {
    const validation = new HttpErrorResponse({ status: 400, error: { title: 'x', errors: { RoleId: ['必填'], RoleName: ['太長'] } } });
    expect(describeError(validation)).toBe('必填；太長');
    expect(describeError(new HttpErrorResponse({ status: 0 }))).toBe('無法連線至伺服器');
    expect(describeError(new HttpErrorResponse({ status: 404 }))).toBe('找不到資料');
  });
});
