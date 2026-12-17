import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { TokenUsageQuery, TokenUsageResult } from './token-usage.model';

@Injectable({ providedIn: 'root' })
export class TokenUsageService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/token-usages`;

  /** Daily rows and their totals; blank filters are left out of the query string. */
  query(query: TokenUsageQuery): Observable<TokenUsageResult> {
    let params = new HttpParams().set('from', query.from).set('to', query.to);
    for (const key of ['userId', 'project', 'model', 'agentType'] as const) {
      const value = query[key]?.trim();
      if (value) params = params.set(key, value);
    }
    if (query.groupByAgent) params = params.set('groupByAgent', 'true');
    return this.http.get<TokenUsageResult>(this.baseUrl, { params });
  }
}
