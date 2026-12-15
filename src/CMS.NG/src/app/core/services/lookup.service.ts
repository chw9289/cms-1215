import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface AppUserLookup {
  pkid: number;
  userId: string;
  userName: string;
}

export interface PublishStatusLookup {
  pkid: number;
  description: string;
}

/** Slim lists for dropdowns: GET /api/lookups/{plural}. */
@Injectable({ providedIn: 'root' })
export class LookupService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/lookups`;

  appUsers(): Observable<AppUserLookup[]> {
    return this.http.get<AppUserLookup[]>(`${this.baseUrl}/app-users`);
  }

  /** Ordered by pkid. */
  publishStatuses(): Observable<PublishStatusLookup[]> {
    return this.http.get<PublishStatusLookup[]>(`${this.baseUrl}/publish-statuses`);
  }
}

/** Display label for a user option: `UserName (UserId)`. */
export function appUserLabel(u: AppUserLookup): string {
  return u.userName === u.userId ? u.userId : `${u.userName} (${u.userId})`;
}
