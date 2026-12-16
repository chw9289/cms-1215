import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { RESET_PASSWORD_URL } from '@core/services/auth.service';
import { AppUser, AppUserQuery, AppUserRequest } from './app-user.model';

@Injectable({ providedIn: 'root' })
export class AppUserService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/app-users`;

  getAll(): Observable<AppUser[]> {
    return this.http.get<AppUser[]>(this.baseUrl);
  }

  query(query: AppUserQuery): Observable<AppUser[]> {
    return this.http.post<AppUser[]>(`${this.baseUrl}/query`, query);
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
