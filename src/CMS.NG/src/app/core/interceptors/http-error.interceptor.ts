import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { catchError, throwError } from 'rxjs';

/**
 * Shows a toast for every failed API call, then rethrows so callers can react (e.g. reset a saving flag).
 * 401 is left to authInterceptor (session expired → /login) and the login page (inline message).
 */
export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const messages = inject(MessageService);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status !== 401) {
        messages.add({ severity: 'error', summary: '錯誤', detail: describeError(err), life: 6000 });
      }
      return throwError(() => err);
    }),
  );
};

export function describeError(err: HttpErrorResponse): string {
  const body = err.error as { message?: string; title?: string; errors?: Record<string, string[]> } | null;
  if (err.status === 0) return '無法連線至伺服器';
  if (body?.message) return body.message;
  if (body?.errors) return Object.values(body.errors).flat().join('；');
  if (err.status === 404) return '找不到資料';
  // The API sends its own message with the wait; this covers a 429 without one (e.g. from a proxy).
  if (err.status === 429) return '嘗試次數過多，請稍後再試';
  return body?.title ?? `伺服器錯誤 (${err.status})`;
}
