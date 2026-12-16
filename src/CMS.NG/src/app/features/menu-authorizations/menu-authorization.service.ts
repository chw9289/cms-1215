import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** Menu authorization API (Admin only): the menu grants of one AppRole. */
@Injectable({ providedIn: 'root' })
export class MenuAuthorizationService {
  private readonly http = inject(HttpClient);

  private url(rolePkid: number): string {
    return `${environment.apiUrl}/app-roles/${rolePkid}/menu-items`;
  }

  /** Pkids of the menu items granted to the role. */
  getGrants(rolePkid: number): Observable<number[]> {
    return this.http.get<number[]>(this.url(rolePkid));
  }

  /** Replaces the role's grants. 400 for the Admin role or unknown items. */
  saveGrants(rolePkid: number, menuItemPkids: number[]): Observable<void> {
    return this.http.put<void>(this.url(rolePkid), menuItemPkids);
  }
}
