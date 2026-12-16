/**
 * 使用者 models. PasswordHash is intentionally absent everywhere: the API never sends it and never
 * accepts it — the server sets it on create (SysConfig default password) and on reset-password.
 */

/** 使用者 — response model (GET). */
export interface AppUser {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  /** UTC datetime without zone suffix (append 'Z' before parsing); null if never set. */
  passwordUpdatedTime: string | null;
  /** Number of assigned roles (AppUserRole). */
  roleCount: number;
  /** Assigned RoleIds; populated by GET /api/app-users/{id} only. */
  roleIds: string[];
}

/** 使用者 — write DTO (POST / PUT). */
export interface AppUserRequest {
  pkid: number;
  userId: string;
  userName: string;
  isActive: boolean;
  roleIds: string[];
}

/**
 * 使用者 — search filters, as the list keeps them (session storage). Dates are the user's local days,
 * 'yyyy-MM-dd', inclusive; AppUserService.query() turns them into the instants the API compares.
 */
export interface AppUserQuery {
  keyword?: string | null;
  isActive?: boolean | null;
  roleId?: string | null;
  passwordUpdatedFrom?: string | null;
  passwordUpdatedTo?: string | null;
}
