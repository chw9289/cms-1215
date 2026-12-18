import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router, UrlTree } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ADMIN_ROLE, AuthService } from '@core/services/auth.service';
import { MenuRouteData } from '@core/services/menu-routes';
import { firstSegment, MenuService } from '@core/services/menu.service';

export type { MenuRouteData } from '@core/services/menu-routes';

/**
 * Pages open only when they are in the signed-in user's menu (see ADR 0001: menu grants are UI authorization).
 * Fail closed: a page must match an item of the user's menu by its first URL segment (`/courses` covers
 * `/courses/5/edit`) unless its route is `menuFree`; while the menu has failed to load only `menuFree` pages open.
 * The Admin role opens every page. Roles are the user's current ones, refreshed by each menu load. Blocked users go to their landing page with a 「無權限」 toast.
 * Pair it with authGuard, which handles signed-out users.
 */
export const menuGuard: CanActivateFn & CanActivateChildFn = async (route, state) => {
  const auth = inject(AuthService);
  const menu = inject(MenuService);
  // Injected up front: inject() is not allowed after the await below.
  const router = inject(Router);
  const messages = inject(MessageService);
  const data = route.data as MenuRouteData;

  // Signed out: authGuard (run alongside) sends the user to /login; stay quiet here.
  if (!auth.isAuthenticated()) return true;
  if (data.menuFree && !data.requiredRole) return true;

  // The menu load also brings the user's current roles (a promotion or demotion since login), so wait for it
  // before any role check.
  await menu.whenSettled();
  // Signed out meanwhile (the menu call got a 401): authInterceptor has already shown 「請重新登入」 and sent the
  // user to /login, so cancel this navigation quietly; a UrlTree to /login here would navigate a second time.
  if (!auth.isAuthenticated()) return false;
  if (data.requiredRole && !auth.hasRole(data.requiredRole)) return await deny();
  if (auth.hasRole(ADMIN_ROLE) || data.menuFree) return true;
  return menu.canOpen(state.url) || (await deny());

  async function deny(): Promise<UrlTree> {
    await menu.whenSettled(); // the landing page comes from the menu
    messages.add({ severity: 'warn', summary: '無權限', detail: '您沒有權限開啟此頁面', life: 5000 });
    const landing = menu.landingUrl();
    // Never send the user back to the page just refused (that would loop).
    return router.parseUrl(firstSegment(landing) === firstSegment(state.url) ? '/profile' : landing);
  }
};

/** '' and unknown URLs: send the user to their landing page (first menu item, or My Profile). */
export const landingGuard: CanActivateFn = async (_route, state) => {
  const menu = inject(MenuService);
  const router = inject(Router);
  await menu.whenSettled();
  const landing = menu.landingUrl();
  // A menu item whose route has no page lands here as an unknown URL: go to My Profile instead of looping.
  return router.parseUrl(firstSegment(state.url) === firstSegment(landing) ? '/profile' : landing);
};

