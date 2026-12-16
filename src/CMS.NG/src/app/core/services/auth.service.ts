import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { environment } from '@env/environment';

/** POST /api/auth/login response. */
export interface LoginResponse {
  userId: string;
  userName: string;
  accessToken: string;
}

/** PUT /api/auth/profile response: the JWT user's identity after the update. */
export interface ProfileResponse {
  userId: string;
  userName: string;
}

/** The signed-in user, with fields decoded from the JWT for display only (the API does the real checks). */
export interface AuthUser {
  userId: string;
  userName: string;
  roles: string[];
  /** Token expiry, epoch milliseconds. */
  expiresAt: number;
  accessToken: string;
}

/** sessionStorage key holding the LoginResponse (per browser tab; gone when the tab closes). */
export const AUTH_STORAGE_KEY = 'cms-auth';
export const LOGIN_URL = `${environment.apiUrl}/auth/login`;
export const PROFILE_URL = `${environment.apiUrl}/auth/profile`;
export const CHANGE_PASSWORD_URL = `${environment.apiUrl}/auth/change-password`;
export const RESET_PASSWORD_URL = `${environment.apiUrl}/auth/reset-password`;

/** RoleId for admin-only menus and actions; the API enforces the same role (AuthPolicies.Admin). */
export const ADMIN_ROLE = 'Admin';

/** POST /api/auth/change-password body: plain-text passwords only (never a hash). */
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly _user = signal<AuthUser | null>(restoreUser());

  /** Current user, or null when signed out. */
  readonly user = this._user.asReadonly();

  login(userId: string, password: string): Observable<AuthUser> {
    return this.http.post<LoginResponse>(LOGIN_URL, { userId, password }).pipe(
      map((res) => this.signIn(res)),
    );
  }

  private signIn(res: LoginResponse): AuthUser {
    const user = toAuthUser(res);
    if (!user) throw new Error('Login response carried an unreadable access token');
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(res));
    this._user.set(user);
    return user;
  }

  /**
   * Renames the signed-in user. The API identifies the user from the bearer token, so only userName is sent.
   * On success the new name replaces the one in sessionStorage and in `user()` (so the shell updates);
   * userId, roles and the token itself are unchanged.
   */
  updateProfile(userName: string): Observable<AuthUser> {
    return this.http.put<ProfileResponse>(PROFILE_URL, { userName }).pipe(
      map((res) => {
        const current = this._user();
        if (!current) throw new Error('Signed out while saving the profile');
        const updated: AuthUser = { ...current, userName: res.userName };
        const stored: LoginResponse = { userId: current.userId, userName: res.userName, accessToken: current.accessToken };
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(stored));
        this._user.set(updated);
        return updated;
      }),
    );
  }

  /**
   * Changes the signed-in user's password (the API takes the user from the bearer token).
   * A wrong current password is a 400 (not 401), so it never signs the user out.
   */
  changePassword(request: ChangePasswordRequest): Observable<AuthUser> {
    // The change ends every session holding the old password stamp, this one included; the API answers with a
    // new token for this tab, kept like a login.
    return this.http.post<LoginResponse>(CHANGE_PASSWORD_URL, request).pipe(map((res) => this.signIn(res)));
  }

  /**
   * The user's current roles as the API reads them now (GET /menu-groups/mine). The token's roles are frozen at
   * login; this keeps role checks (hasRole, page guards) in step with a promotion or demotion. Memory only:
   * a reload starts from the token again until the menu reloads.
   */
  updateRoles(roles: string[]): void {
    const current = this._user();
    if (!current) return;
    const same = current.roles.length === roles.length && current.roles.every((r, i) => r === roles[i]);
    if (!same) this._user.set({ ...current, roles: [...roles] });
  }

  /** Signs out and clears all of sessionStorage (also the saved list filters of this tab). */
  logout(): void {
    sessionStorage.clear();
    this._user.set(null);
  }

  /** True when the signed-in user has `role` (case-insensitive, like SQL Server RoleIds). */
  hasRole(role: string): boolean {
    const wanted = role.toLowerCase();
    return this._user()?.roles.some((r) => r.toLowerCase() === wanted) ?? false;
  }

  /**
   * True while a token is stored in sessionStorage and has not expired. Pure: does not sign out.
   * Checks storage too, so clearing sessionStorage elsewhere (another logout path, devtools) signs out.
   */
  isAuthenticated(now = Date.now()): boolean {
    const user = this._user();
    return !!user && user.expiresAt > now && sessionStorage.getItem(AUTH_STORAGE_KEY) !== null;
  }

  /** The bearer token to send, or null when signed out or expired. */
  token(now = Date.now()): string | null {
    return this.isAuthenticated(now) ? this._user()!.accessToken : null;
  }
}

function restoreUser(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    const user = raw ? toAuthUser(JSON.parse(raw) as LoginResponse) : null;
    if (user && user.expiresAt > Date.now()) return user;
  } catch {
    // corrupt entry → treated as signed out
  }
  sessionStorage.removeItem(AUTH_STORAGE_KEY);
  return null;
}

export function toAuthUser(res: LoginResponse | null | undefined): AuthUser | null {
  if (!res?.accessToken || !res.userId) return null;
  const payload = decodeJwtPayload(res.accessToken);
  if (!payload || typeof payload['exp'] !== 'number') return null;
  const role = payload['role'];
  const roles = Array.isArray(role) ? role.map(String) : typeof role === 'string' ? [role] : [];
  return {
    userId: res.userId,
    userName: res.userName,
    roles,
    expiresAt: payload['exp'] * 1000,
    accessToken: res.accessToken,
  };
}

/** Decodes (does not verify) a JWT payload; null when malformed. Handles UTF-8 claim values. */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
