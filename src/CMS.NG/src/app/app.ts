import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { AuthService } from '@core/services/auth.service';
import { MenuService, UserMenuGroup, menuLabel } from '@core/services/menu.service';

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

  /** The signed-in user's menu, filtered by the API (see MenuService). */
  protected readonly menu = inject(MenuService);
  protected readonly menuLabel = menuLabel;

  /** Pkids of the menu groups the user has collapsed (local only, not saved; groups start expanded). */
  private readonly collapsedGroups = signal<ReadonlySet<number>>(new Set());

  protected logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }

  protected toggleSidebar(): void {
    this.collapsed.update((c) => !c);
  }

  protected isExpanded(group: UserMenuGroup): boolean {
    return !this.collapsedGroups().has(group.pkid);
  }

  protected toggleGroup(group: UserMenuGroup): void {
    this.collapsedGroups.update((set) => {
      const next = new Set(set);
      if (!next.delete(group.pkid)) next.add(group.pkid);
      return next;
    });
    if (this.collapsed()) this.collapsed.set(false);
  }
}
