import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { catchError, throwError } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService, LOGIN_URL } from '@core/services/auth.service';

/** True for calls to our own API (never send the token to other origins). */
export function isApiRequest(url: string): boolean {
  return url === environment.apiUrl || url.startsWith(`${environment.apiUrl}/`);
}

/**
 * Adds `Authorization: Bearer <token>` to API calls. A 401 from any API call other than login
 * means the session is gone (expired / key rotated): sign out and go to /login, keeping the current URL.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!isApiRequest(req.url)) return next(req);

  const auth = inject(AuthService);
  const router = inject(Router);
  const messages = inject(MessageService);
  const isLogin = req.url === LOGIN_URL;

  const token = isLogin ? null : auth.token();
  const authed = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(authed).pipe(
    catchError((err: unknown) => {
      if (!isLogin && err instanceof HttpErrorResponse && err.status === 401) {
        // Only the first of several parallel 401s still sees a user: toast once.
        const wasSignedIn = auth.user() !== null;
        auth.logout();
        if (wasSignedIn) {
          messages.add({ severity: 'warn', summary: '請重新登入', detail: '登入已逾時或失效', life: 6000 });
        }
        if (!router.url.startsWith('/login')) {
          void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
        }
      }
      return throwError(() => err);
    }),
  );
};
