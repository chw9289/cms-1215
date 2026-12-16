import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { AuthService } from '@core/services/auth.service';

export interface NavItem {
  label: string;
  icon: string;
  route: string;
}

export interface NavGroup {
  label: string;
  icon: string;
  expanded: boolean;
  items: NavItem[];
  /** Shown only to users holding this role (from the token's role claims). Omit = everyone. */
  requiredRole?: string;
}

/** Role whose holders see the 系統管理 Admin menu group. */
export const ADMIN_ROLE = 'Admin';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastModule, ConfirmDialogModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly collapsed = signal(false);

  protected readonly navGroups = signal<NavGroup[]>([
    {
      label: '首頁 Home',
      icon: 'pi pi-home',
      expanded: true,
      items: [
        { label: '上稿作業 FeaturedPromoItem', icon: 'pi pi-megaphone', route: '/featured-promo-items' },
      ],
    },
    {
      label: '系統管理 Admin',
      icon: 'pi pi-shield',
      expanded: true,
      requiredRole: ADMIN_ROLE,
      items: [
        { label: '角色 AppRole', icon: 'pi pi-id-card', route: '/app-roles' },
        { label: '使用者 AppUser', icon: 'pi pi-user', route: '/app-users' },
        { label: '發布狀態 PublishStatus', icon: 'pi pi-flag', route: '/publish-statuses' },
      ],
    },
    {
      label: '課程管理 Course',
      icon: 'pi pi-book',
      expanded: true,
      items: [
        { label: '課程 Course', icon: 'pi pi-graduation-cap', route: '/courses' },
        { label: '合作廠商 Partner', icon: 'pi pi-building', route: '/partners' },
        { label: '課程群組 Course Group', icon: 'pi pi-sitemap', route: '/course-groups' },
      ],
    },
  ]);

  /** Menu groups the signed-in user may see (re-evaluated when the user changes). */
  protected readonly visibleNavGroups = computed(() => {
    this.auth.user(); // dependency: recompute on login / logout
    return this.navGroups().filter((g) => !g.requiredRole || this.auth.hasRole(g.requiredRole));
  });

  protected logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }

  protected toggleSidebar(): void {
    this.collapsed.update((c) => !c);
  }

  protected toggleGroup(group: NavGroup): void {
    this.navGroups.update((groups) =>
      groups.map((g) => (g === group ? { ...g, expanded: !g.expanded } : g)),
    );
    if (this.collapsed()) this.collapsed.set(false);
  }
}
