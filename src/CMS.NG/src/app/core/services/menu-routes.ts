import { Routes } from '@angular/router';

/**
 * Route `data` keys read by {@link menuGuard}:
 * - `menuFree: true` — a page that belongs to no menu item (e.g. My Profile): open to every signed-in user.
 * - `requiredRole` — only users holding this role may open it, whatever their menu grants say.
 * Componentless parents pass their `data` down to their children.
 */
export interface MenuRouteData {
  menuFree?: boolean;
  requiredRole?: string;
}

/**
 * Menu routes ("/segment") whose pages need a role, read from the route table's `requiredRole` data
 * (e.g. { '/menu-groups' => 'Admin' }). Granting such an item to other roles has no effect.
 */
export function roleLockedRoutes(routes: Routes, prefix = ''): Map<string, string> {
  const locked = new Map<string, string>();
  for (const route of routes) {
    const path = route.path ?? '';
    const first = prefix || path.split('/')[0];
    const role = (route.data as MenuRouteData | undefined)?.requiredRole;
    if (role && first && first !== '**') locked.set(`/${first}`, role);
    if (route.children) roleLockedRoutes(route.children, first).forEach((r, p) => locked.set(p, r));
  }
  return locked;
}
