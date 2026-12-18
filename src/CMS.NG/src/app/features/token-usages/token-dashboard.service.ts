import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TokenDashboardQuery, TokenDashboardResult } from './token-dashboard.model';

@Injectable({ providedIn: 'root' })
export class TokenDashboardService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/token-usages/dashboard`;

  /** The dashboard for from..to; blank filters are left out of the query string. */
  get(query: TokenDashboardQuery): Observable<TokenDashboardResult> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    for (const key of ['userId', 'project', 'model'] as const) {
      const value = query[key]?.trim();
      if (value) params = params.set(key, value);
    }
    return this.http.get<TokenDashboardResult>(this.url, { params });
  }
}
