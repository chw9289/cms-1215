import { Routes } from '@angular/router';
import { authGuard, guestGuard } from '@core/guards/auth.guard';
import { landingGuard, menuGuard } from '@core/guards/menu.guard';
import { MenuRouteData } from '@core/services/menu-routes';
import { ADMIN_ROLE } from '@core/services/auth.service';

/** Pages that belong to no menu item: open to every signed-in user (menuGuard). */
const menuFree: MenuRouteData = { menuFree: true };

/** Menu maintenance pages: Admin only, whatever the menu grants say. */
const adminOnly: MenuRouteData = { requiredRole: ADMIN_ROLE };

/**
 * Everything behind the login. menuGuard opens a page only when its first URL segment is an item of the user's
 * menu (Admin opens all); pages that are in no menu are marked `menuFree`.
 */
const protectedRoutes: Routes = [
  // Home = the first item of the user's menu (My Profile when the menu is empty).
  { path: '', pathMatch: 'full', data: menuFree, canActivate: [landingGuard], children: [] },
  {
    // Assigning roles is Admin only (the API refuses others too).
    path: 'app-roles',
    data: adminOnly,
    children: [
      {
        path: '',
        title: '角色 AppRole',
        loadComponent: () => import('@features/app-roles/app-role-list/app-role-list').then((m) => m.AppRoleList),
      },
      {
        path: 'new',
        title: '新增角色',
        loadComponent: () => import('@features/app-roles/app-role-form/app-role-form').then((m) => m.AppRoleForm),
      },
      {
        path: ':id',
        title: '角色明細',
        loadComponent: () => import('@features/app-roles/app-role-detail/app-role-detail').then((m) => m.AppRoleDetail),
      },
      {
        path: ':id/edit',
        title: '編輯角色',
        loadComponent: () => import('@features/app-roles/app-role-form/app-role-form').then((m) => m.AppRoleForm),
      },
    ],
  },
  {
    path: 'app-users',
    data: adminOnly,
    children: [
      {
        path: '',
        title: '使用者 AppUser',
        loadComponent: () => import('@features/app-users/app-user-list/app-user-list').then((m) => m.AppUserList),
      },
      {
        path: 'new',
        title: '新增使用者',
        loadComponent: () => import('@features/app-users/app-user-form/app-user-form').then((m) => m.AppUserForm),
      },
      {
        path: ':id',
        title: '使用者明細',
        loadComponent: () => import('@features/app-users/app-user-detail/app-user-detail').then((m) => m.AppUserDetail),
      },
      {
        path: ':id/edit',
        title: '編輯使用者',
        loadComponent: () => import('@features/app-users/app-user-form/app-user-form').then((m) => m.AppUserForm),
      },
    ],
  },
  {
    path: 'publish-statuses',
    children: [
      {
        path: '',
        title: '發布狀態 PublishStatus',
        loadComponent: () =>
          import('@features/publish-statuses/publish-status-list/publish-status-list').then((m) => m.PublishStatusList),
      },
      {
        path: 'new',
        title: '新增發布狀態',
        loadComponent: () =>
          import('@features/publish-statuses/publish-status-form/publish-status-form').then((m) => m.PublishStatusForm),
      },
      {
        path: ':id',
        title: '發布狀態明細',
        loadComponent: () =>
          import('@features/publish-statuses/publish-status-detail/publish-status-detail').then((m) => m.PublishStatusDetail),
      },
      {
        path: ':id/edit',
        title: '編輯發布狀態',
        loadComponent: () =>
          import('@features/publish-statuses/publish-status-form/publish-status-form').then((m) => m.PublishStatusForm),
      },
    ],
  },
  {
    path: 'partners',
    children: [
      {
        path: '',
        title: '合作廠商 Partner',
        loadComponent: () => import('@features/partners/partner-list/partner-list').then((m) => m.PartnerList),
      },
      {
        path: 'new',
        title: '新增合作廠商',
        loadComponent: () => import('@features/partners/partner-form/partner-form').then((m) => m.PartnerForm),
      },
      {
        path: ':id',
        title: '合作廠商明細',
        loadComponent: () => import('@features/partners/partner-detail/partner-detail').then((m) => m.PartnerDetail),
      },
      {
        path: ':id/edit',
        title: '編輯合作廠商',
        loadComponent: () => import('@features/partners/partner-form/partner-form').then((m) => m.PartnerForm),
      },
    ],
  },
  {
    path: 'course-groups',
    children: [
      {
        path: '',
        title: '課程群組 Course Group',
        loadComponent: () =>
          import('@features/course-groups/course-group-list/course-group-list').then((m) => m.CourseGroupList),
      },
      {
        path: 'new',
        title: '新增課程群組',
        loadComponent: () =>
          import('@features/course-groups/course-group-form/course-group-form').then((m) => m.CourseGroupForm),
      },
      {
        path: ':id',
        title: '課程群組明細',
        loadComponent: () =>
          import('@features/course-groups/course-group-detail/course-group-detail').then((m) => m.CourseGroupDetail),
      },
      {
        path: ':id/edit',
        title: '編輯課程群組',
        loadComponent: () =>
          import('@features/course-groups/course-group-form/course-group-form').then((m) => m.CourseGroupForm),
      },
    ],
  },
  {
    path: 'courses',
    children: [
      {
        path: '',
        title: '課程 Course',
        loadComponent: () => import('@features/courses/course-list/course-list').then((m) => m.CourseList),
      },
      {
        path: 'new',
        title: '新增課程',
        loadComponent: () => import('@features/courses/course-form/course-form').then((m) => m.CourseForm),
      },
      {
        path: ':id',
        title: '課程明細',
        loadComponent: () => import('@features/courses/course-detail/course-detail').then((m) => m.CourseDetail),
      },
      {
        path: ':id/edit',
        title: '編輯課程',
        loadComponent: () => import('@features/courses/course-form/course-form').then((m) => m.CourseForm),
      },
    ],
  },
  {
    // Single weekly page: Edit / New / Paste happen inline, so there are no new / :id routes.
    path: 'featured-promo-items',
    title: '上稿作業 FeaturedPromoItem',
    loadComponent: () =>
      import('@features/featured-promo-items/featured-promo-item-list/featured-promo-item-list').then(
        (m) => m.FeaturedPromoItemList,
      ),
  },
  {
    // 選單管理: one page (tree + dialog), not the list / detail / form set.
    path: 'menu-groups',
    title: '選單管理 Menu',
    data: adminOnly,
    loadComponent: () => import('@features/menu-groups/menu-editor/menu-editor').then((m) => m.MenuEditor),
  },
  {
    // 選單權限: pick a role, tick the menu items it may see.
    path: 'menu-authorizations',
    title: '選單權限 Menu Auth',
    data: adminOnly,
    loadComponent: () =>
      import('@features/menu-authorizations/menu-authorization/menu-authorization').then((m) => m.MenuAuthorization),
  },
  {
    // Token 使用量總覽: KPIs, charts and insights over the same usage as Token 使用量 (same own-data rule).
    path: 'token-dashboard',
    title: 'Token 使用量總覽 Token usage overview',
    loadComponent: () =>
      import('@features/token-usages/token-dashboard/token-dashboard').then((m) => m.TokenDashboard),
  },
  {
    // Token 使用量: read-only daily Claude Code usage (Admins see everyone; the API limits others to themselves).
    path: 'token-usages',
    title: 'Token 使用量 Token usage',
    loadComponent: () =>
      import('@features/token-usages/token-usage-list/token-usage-list').then((m) => m.TokenUsageList),
  },
  {
    // 我的 API 金鑰: the signed-in user's own keys for the token report hook.
    path: 'api-keys',
    title: '我的 API 金鑰 My API keys',
    loadComponent: () => import('@features/api-keys/api-key-list/api-key-list').then((m) => m.ApiKeyList),
  },
  {
    // The signed-in user's own profile (every role).
    path: 'profile',
    title: '個人資料 My Profile',
    data: menuFree,
    loadComponent: () => import('@features/auth/my-profile/my-profile').then((m) => m.MyProfile),
  },
  // Unknown URLs: the landing page, like ''.
  { path: '**', data: menuFree, canActivate: [landingGuard], children: [] },
];

export const routes: Routes = [
  {
    path: 'login',
    title: '登入',
    canActivate: [guestGuard],
    loadComponent: () => import('@features/auth/login/login').then((m) => m.Login),
  },
  { path: '', canActivateChild: [authGuard, menuGuard], children: protectedRoutes },
];
