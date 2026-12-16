import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { MenuGroup, MenuGroupRequest, MenuItem, MenuItemRequest } from './menu-group.model';

/** Menu editor API (Admin only): the full menu tree, and create / update / delete for groups and items. */
@Injectable({ providedIn: 'root' })
export class MenuGroupService {
  private readonly http = inject(HttpClient);
  private readonly groupsUrl = `${environment.apiUrl}/menu-groups`;
  private readonly itemsUrl = `${environment.apiUrl}/menu-items`;

  /** Every group and item, inactive included, in display order. */
  getTree(): Observable<MenuGroup[]> {
    return this.http.get<MenuGroup[]>(this.groupsUrl);
  }

  createGroup(request: MenuGroupRequest): Observable<MenuGroup> {
    return this.http.post<MenuGroup>(this.groupsUrl, request);
  }

  updateGroup(pkid: number, request: MenuGroupRequest): Observable<void> {
    return this.http.put<void>(`${this.groupsUrl}/${pkid}`, request);
  }

  /** 409 while the group still has items. */
  deleteGroup(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.groupsUrl}/${pkid}`);
  }

  createItem(request: MenuItemRequest): Observable<MenuItem> {
    return this.http.post<MenuItem>(this.itemsUrl, request);
  }

  updateItem(pkid: number, request: MenuItemRequest): Observable<void> {
    return this.http.put<void>(`${this.itemsUrl}/${pkid}`, request);
  }

  /** Also removes the item's menu grants. */
  deleteItem(pkid: number): Observable<void> {
    return this.http.delete<void>(`${this.itemsUrl}/${pkid}`);
  }

  /** New order of all groups: every group pkid exactly once (400 otherwise). */
  reorderGroups(groupPkids: number[]): Observable<void> {
    return this.http.put<void>(`${this.groupsUrl}/order`, groupPkids);
  }

  /** New order of one group's items: each of its item pkids exactly once (400 otherwise). */
  reorderItems(groupPkid: number, itemPkids: number[]): Observable<void> {
    return this.http.put<void>(`${this.groupsUrl}/${groupPkid}/item-order`, itemPkids);
  }
}
