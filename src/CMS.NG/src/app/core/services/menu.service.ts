import { HttpClient } from '@angular/common/http';
import { Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { environment } from '@env/environment';
import { AuthService } from './auth.service';

/** GET /api/menu-groups/mine: the signed-in user's menu, already filtered by the API. */
export const MY_MENU_URL = `${environment.apiUrl}/menu-groups/mine`;

/** A menu item the signed-in user may see. */
export interface UserMenuItem {
  pkid: number;
  labelZh: string;
  labelEn: string;
  /** One-segment route, e.g. "/courses". */
  route: string;
  /** PrimeIcons class, e.g. "pi pi-book"; null when none. */
  icon: string | null;
}

/** A menu group with the items the signed-in user may see (never empty). */
export interface UserMenuGroup {
  pkid: number;
  labelZh: string;
  labelEn: string;
  icon: string | null;
  items: UserMenuItem[];
}

/** idle: signed out. failed: the last load failed (the menu is then empty). */
export type MenuStatus = 'idle' | 'loading' | 'loaded' | 'failed';

/** Menu label as shown in the sidebar: "{Zh} {En}". */
export function menuLabel(entry: { labelZh: string; labelEn: string }): string {
  return `${entry.labelZh} ${entry.labelEn}`;
}

/**
 * The signed-in user's sidebar menu. Loads on sign-in and on app start with a restored session, and clears on
 * sign-out; the API decides what the user may see (role grants, Admin sees all).
 * Grant changes reach a user on their next page reload, or on `reload()`.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _groups = signal<UserMenuGroup[]>([]);
  private readonly _status = signal<MenuStatus>('idle');
  private request?: Subscription;

  readonly groups: Signal<UserMenuGroup[]> = this._groups.asReadonly();
  readonly status: Signal<MenuStatus> = this._status.asReadonly();

  constructor() {
    // Keyed on the token, so renaming the user (same token) does not reload the menu.
    const token = computed(() => this.auth.user()?.accessToken ?? null);
    effect(() => {
      const signedIn = token() !== null;
      untracked(() => (signedIn ? this.reload() : this.clear()));
    });
  }

  /** Fetches the menu again; a request still in flight is dropped. Errors leave an empty menu (status failed). */
  reload(): void {
    this.request?.unsubscribe();
    this._status.set('loading');
    this.request = this.http.get<UserMenuGroup[]>(MY_MENU_URL).subscribe({
      next: (groups) => {
        this._groups.set(groups);
        this._status.set('loaded');
      },
      error: () => {
        this._groups.set([]);
        this._status.set('failed');
      },
    });
  }

  private clear(): void {
    this.request?.unsubscribe();
    this._groups.set([]);
    this._status.set('idle');
  }
}
