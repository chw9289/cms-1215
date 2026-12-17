import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { ApiKey, ApiKeyCreated } from './api-key.model';

/** The signed-in user's own API keys (for the Claude Code token report hook). */
@Injectable({ providedIn: 'root' })
export class ApiKeyService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api-keys`;

  list(): Observable<ApiKey[]> {
    return this.http.get<ApiKey[]>(this.baseUrl);
  }

  create(name: string): Observable<ApiKeyCreated> {
    return this.http.post<ApiKeyCreated>(this.baseUrl, { name });
  }

  revoke(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${pkid}`);
  }
}

/**
 * CMS_API_URL for the hook: the API's root (environment.apiUrl without its trailing "/api"), made absolute
 * against the page's origin when apiUrl is relative.
 */
export function cmsApiRoot(apiUrl = environment.apiUrl, origin = globalThis.location?.origin ?? ''): string {
  const root = apiUrl.replace(/\/+$/, '').replace(/\/api$/i, '');
  return /^https?:\/\//i.test(root) ? root : origin + root;
}
