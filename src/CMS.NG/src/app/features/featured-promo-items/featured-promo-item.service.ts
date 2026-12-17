import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { FeaturedPromoItem, FeaturedPromoItemQuery, FeaturedPromoItemRequest } from './featured-promo-item.model';

@Injectable({ providedIn: 'root' })
export class FeaturedPromoItemService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/featured-promo-items`;

  /** Items of one week (Monday–Sunday), ordered by ScheduleOn, Slot. */
  query(query: FeaturedPromoItemQuery): Observable<FeaturedPromoItem[]> {
    return this.http.post<FeaturedPromoItem[]>(`${this.baseUrl}/query`, query);
  }

  getById(pkid: number): Observable<FeaturedPromoItem> {
    return this.http.get<FeaturedPromoItem>(`${this.baseUrl}/${pkid}`);
  }

  create(request: FeaturedPromoItemRequest): Observable<FeaturedPromoItem> {
    return this.http.post<FeaturedPromoItem>(this.baseUrl, request);
  }

  update(request: FeaturedPromoItemRequest): Observable<void> {
    return this.http.put<void>(this.baseUrl, request);
  }

  delete(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${pkid}`);
  }

  /** 「−」: Slot − 1, swapping with the item above. */
  moveUp(pkid: number): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${pkid}/move-up`, null);
  }

  /** 「+」: Slot + 1, swapping with the item below. */
  moveDown(pkid: number): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/${pkid}/move-down`, null);
  }
}
