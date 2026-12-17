import { AuthUser, LoginResponse } from '@core/services/auth.service';

function base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** An unsigned JWT-shaped string with the given payload (the client never verifies signatures). */
export function fakeJwt(payload: Record<string, unknown>): string {
  return `${base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64Url(JSON.stringify(payload))}.sig`;
}

/** A login response whose token expires `hours` from now. */
export function fakeLoginResponse(
  overrides: Partial<{ userId: string; userName: string; roles: string[]; hours: number }> = {},
): LoginResponse {
  const { userId = 'helen', userName = 'Helen Lin', roles = ['Admin', 'Editor'], hours = 24 } = overrides;
  const now = Math.floor(Date.now() / 1000);
  return {
    userId,
    userName,
    accessToken: fakeJwt({ sub: userId, userId, userName, role: roles, iat: now, exp: now + hours * 3600 }),
  };
}

export function fakeAuthUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    userId: 'helen',
    userName: 'Helen Lin',
    roles: ['Admin'],
    expiresAt: Date.now() + 3_600_000,
    accessToken: 'token-123',
    ...overrides,
  };
}
