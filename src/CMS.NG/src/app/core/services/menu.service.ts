import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Injectable, Signal, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { environment } from '@env/environment';
import { ADMIN_ROLE, AuthService } from './auth.service';
import { roleLockedRoutes } from './menu-routes';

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

/** GET /menu-groups/mine: the user's current roles (read by the API on this request) and their menu. */
export interface UserMenu {
  roles: string[];
  groups: UserMenuGroup[];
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
 * sign-out; the API decides what the user may see (role grants, Admin sees all). Items whose page needs a role
 * the user lacks (route data `requiredRole`) are dropped too: granted or not, that page would refuse them.
 * Grant changes reach a user on their next page reload, or on `reload()`.
 */
@Injectable({ providedIn: 'root' })
export class MenuService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private readonly _groups = signal<UserMenuGroup[]>([]);
  private readonly _status = signal<MenuStatus>('idle');
  private request?: Subscription;
  /** Token the current menu was (or is being) loaded for; null when cleared. */
  private loadedFor: string | null = null;
  private waiters: (() => void)[] = [];

  readonly groups: Signal<UserMenuGroup[]> = this._groups.asReadonly();
  readonly status: Signal<MenuStatus> = this._status.asReadonly();

  constructor() {
    // Keyed on the token, so renaming the user (same token) does not reload the menu.
    const token = computed(() => this.auth.user()?.accessToken ?? null);
    effect(() => {
      const current = token();
      untracked(() => {
        if (current === null) this.clear();
        else if (current !== this.loadedFor) this.reload();
      });
    });
  }

  /**
   * Resolves once the menu for the signed-in user has loaded or failed (at once when signed out).
   * Starts the load if it has not started yet, e.g. for the first navigation on app start, which runs before
   * the sign-in effect does. Never rejects: check `status()` afterwards.
   */
  whenSettled(): Promise<void> {
    const token = this.auth.user()?.accessToken ?? null;
    if (token !== null && token !== this.loadedFor) this.reload();
    if (this._status() !== 'loading') return Promise.resolve();
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  /** Where a signed-in user lands: the first item of their menu, or My Profile when the menu is empty. */
  landingUrl(): string {
    return this._groups()[0]?.items[0]?.route ?? '/profile';
  }

  /**
   * Whether the signed-in user may open the page at `url` (any path or query: only its first segment counts):
   * Admins open every page; anyone else only pages of their loaded menu. menuGuard and cross-page links both use it,
   * so a link is never shown to a page the guard would refuse. Pages marked `menuFree` are not known here.
   */
  canOpen(url: string): boolean {
    if (this.auth.hasRole(ADMIN_ROLE)) return true;
    const path = `/${firstSegment(url)}`;
    return this._status() === 'loaded' && this._groups().some((g) => g.items.some((i) => i.route === path));
  }

  /** Fetches the menu again; a request still in flight is dropped. Errors leave an empty menu (status failed). */
  reload(): void {
    this.request?.unsubscribe();
    this.loadedFor = this.auth.user()?.accessToken ?? null;
    this._status.set('loading');
    this.request = this.http.get<UserMenu>(MY_MENU_URL).subscribe({
      next: ({ roles, groups }) => {
        this.auth.updateRoles(roles); // before openable(): it checks roles
        this._groups.set(this.openable(groups));
        this.settle('loaded');
      },
      error: () => {
        this._groups.set([]);
        this.settle('failed');
      },
    });
  }

  private openable(groups: UserMenuGroup[]): UserMenuGroup[] {
    const locked = roleLockedRoutes(this.router.config);
    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => !locked.has(i.route) || this.auth.hasRole(locked.get(i.route)!)) }))
      .filter((g) => g.items.length > 0);
  }

  private clear(): void {
    this.request?.unsubscribe();
    this.loadedFor = null;
    this._groups.set([]);
    this.settle('idle');
  }

  private settle(status: MenuStatus): void {
    this._status.set(status);
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach((resolve) => resolve());
  }
}

/** "courses" for "/courses/5/edit?x=1"; "" for "/". */
export function firstSegment(url: string): string {
  return url.split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? '';
}
