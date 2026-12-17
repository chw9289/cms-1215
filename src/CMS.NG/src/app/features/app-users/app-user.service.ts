import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { RESET_PASSWORD_URL } from '@core/services/auth.service';
import { addDays, parseIsoDate } from '@core/utils/date.util';
import { AppUser, AppUserQuery, AppUserRequest } from './app-user.model';

/**
 * Body of POST /app-users/query. PasswordUpdatedTime is stored in UTC, so the local days the user picked
 * go as instants: [start of the first day, start of the day after the last day).
 */
interface AppUserQueryBody {
  keyword?: string | null;
  isActive?: boolean | null;
  roleId?: string | null;
  passwordUpdatedFrom: string | null;
  passwordUpdatedBefore: string | null;
}

/** Local midnight of a 'yyyy-MM-dd' day (+ days), as an ISO instant. */
function startOfLocalDay(day: string | null | undefined, plusDays = 0): string | null {
  const date = parseIsoDate(day);
  return date ? addDays(date, plusDays).toISOString() : null;
}

@Injectable({ providedIn: 'root' })
export class AppUserService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/app-users`;

  getAll(): Observable<AppUser[]> {
    return this.http.get<AppUser[]>(this.baseUrl);
  }

  query(query: AppUserQuery): Observable<AppUser[]> {
    const { passwordUpdatedFrom, passwordUpdatedTo, ...rest } = query;
    const body: AppUserQueryBody = {
      ...rest,
      passwordUpdatedFrom: startOfLocalDay(passwordUpdatedFrom),
      passwordUpdatedBefore: startOfLocalDay(passwordUpdatedTo, 1),
    };
    return this.http.post<AppUser[]>(`${this.baseUrl}/query`, body);
  }

  getById(pkid: number): Observable<AppUser> {
    return this.http.get<AppUser>(`${this.baseUrl}/${pkid}`);
  }

  /** The server assigns the default password (SysConfig appConfig.defaultPassword). */
  create(request: AppUserRequest): Observable<AppUser> {
    return this.http.post<AppUser>(this.baseUrl, request);
  }

  /** Never changes the password. */
  update(request: AppUserRequest): Observable<void> {
    return this.http.put<void>(this.baseUrl, request);
  }

  /**
   * Admin only: resets the user's password to the system default (SysConfig). Sends only the UserId;
   * the API answers 204 with no body, so no password or hash is ever sent or received. Non-Admin → 403.
   */
  resetPassword(userId: string): Observable<void> {
    return this.http.post<void>(RESET_PASSWORD_URL, { userId });
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${pkid}`);
  }
}
