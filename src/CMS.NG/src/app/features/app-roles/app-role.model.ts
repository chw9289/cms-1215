/** 角色 — response model (GET). */
export interface AppRole {
  pkid: number;
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  /** Number of assigned users (AppUserRole). */
  userCount: number;
  /** Assigned UserIds; populated by GET /api/app-roles/{id} only. */
  userIds: string[];
}

/** 角色 — write DTO (POST / PUT). */
export interface AppRoleRequest {
  pkid: number;
  roleId: string;
  roleName: string;
  permissionLevel: number;
  description: string | null;
  userIds: string[];
}

/** 角色 — search DTO (POST /query). */
export interface AppRoleQuery {
  keyword?: string | null;
  permissionLevelFrom?: number | null;
  permissionLevelTo?: number | null;
}

/** Default PermissionLevel (DB default constraint DF_AppRole_Privilege). */
export const DEFAULT_PERMISSION_LEVEL = 100;
