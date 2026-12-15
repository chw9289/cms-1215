import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'app-roles' },
  {
    path: 'app-roles',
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
  { path: '**', redirectTo: 'app-roles' },
];
