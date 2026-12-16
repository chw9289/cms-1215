/** 選單項目 Menu item — GET /api/menu-groups (Admin): every item, active or not. */
export interface MenuItem {
  pkid: number;
  menuGroupPkid: number;
  labelZh: string;
  labelEn: string;
  /** One path segment with a leading slash, e.g. "/courses"; covers its sub-routes too. */
  route: string;
  /** PrimeIcons class, e.g. "pi pi-book"; null = none. */
  icon: string | null;
  displayOrder: number;
  isActive: boolean;
}

/** 選單群組 Menu group with all its items, in display order. */
export interface MenuGroup {
  pkid: number;
  labelZh: string;
  labelEn: string;
  icon: string | null;
  displayOrder: number;
  isActive: boolean;
  items: MenuItem[];
}

/** POST / PUT /api/menu-groups body. New groups go last; the order is changed by reordering. */
export interface MenuGroupRequest {
  labelZh: string;
  labelEn: string;
  icon: string | null;
  isActive: boolean;
}

/** POST / PUT /api/menu-items body. New items, and items moved to another group, go last in their group. */
export interface MenuItemRequest {
  menuGroupPkid: number;
  labelZh: string;
  labelEn: string;
  route: string;
  icon: string | null;
  isActive: boolean;
}

/** Same rule as the API (MenuMessages.RoutePattern): a leading slash and one segment of letters, digits, '-' or '_'. */
export const ROUTE_PATTERN = /^\/[A-Za-z0-9_-]+$/;
