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

/** The signed-in user, with fields decoded from the JWT for display only (the API does the real checks). */
export interface AuthUser {
  userId: string;
  userName: string;
  roles: string[];
  /** Token expiry, epoch milliseconds. */
  expiresAt: number;
  accessToken: string;
}

export const AUTH_STORAGE_KEY = 'cms-auth';
export const LOGIN_URL = `${environment.apiUrl}/auth/login`;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly _user = signal<AuthUser | null>(restoreUser());

  /** Current user, or null when signed out. */
  readonly user = this._user.asReadonly();

  login(userId: string, password: string): Observable<AuthUser> {
    return this.http.post<LoginResponse>(LOGIN_URL, { userId, password }).pipe(
      map((res) => {
        const user = toAuthUser(res);
        if (!user) throw new Error('Login response carried an unreadable access token');
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(res));
        this._user.set(user);
        return user;
      }),
    );
  }

  logout(): void {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    this._user.set(null);
  }

  /** True while a user is signed in and the token has not expired. Pure: does not sign out. */
  isAuthenticated(now = Date.now()): boolean {
    const user = this._user();
    return !!user && user.expiresAt > now;
  }

  /** The bearer token to send, or null when signed out or expired. */
  token(now = Date.now()): string | null {
    return this.isAuthenticated(now) ? this._user()!.accessToken : null;
  }
}

function restoreUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    const user = raw ? toAuthUser(JSON.parse(raw) as LoginResponse) : null;
    if (user && user.expiresAt > Date.now()) return user;
  } catch {
    // corrupt entry → treated as signed out
  }
  localStorage.removeItem(AUTH_STORAGE_KEY);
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
