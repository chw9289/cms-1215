import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ToastModule } from 'primeng/toast';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { AuthService } from '@core/services/auth.service';
import { MenuService, UserMenuGroup, menuLabel } from '@core/services/menu.service';
import { NARROW_SCREEN } from '@core/services/narrow-screen';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastModule, ConfirmDialogModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: { '(document:keydown.escape)': 'closeDrawer(true)' },
})
export class App {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  /**
   * Phone-narrow window: the sidebar becomes a drawer over the page, opened from the top bar's menu button,
   * so pages get the full width. Wider windows keep the side-by-side layout.
   */
  protected readonly narrow = inject(NARROW_SCREEN);
  /** The drawer is open (narrow windows only). */
  protected readonly drawerOpen = signal(false);
  /** The wide sidebar shrunk to icons (wide windows only: the drawer always shows labels). */
  protected readonly collapsed = signal(false);
  protected readonly iconsOnly = computed(() => this.collapsed() && !this.narrow());

  /** The signed-in user's menu, filtered by the API (see MenuService). */
  protected readonly menu = inject(MenuService);
  protected readonly menuLabel = menuLabel;

  /** Pkids of the menu groups the user has collapsed (local only, not saved; groups start expanded). */
  private readonly collapsedGroups = signal<ReadonlySet<number>>(new Set());

  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  constructor() {
    // Picking a page in the drawer (or any navigation) closes it.
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => this.closeDrawer(false));
    // Widening the window leaves no drawer behind.
    effect(() => {
      if (!this.narrow()) untracked(() => this.drawerOpen.set(false));
    });
  }

  protected logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }

  protected toggleSidebar(): void {
    this.collapsed.update((c) => !c);
  }

  protected openDrawer(): void {
    this.drawerOpen.set(true);
    // The drawer is inert until this change renders: move focus into it once it has.
    afterNextRender(() => this.closeButton()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Closes the drawer; `returnFocus` puts focus back on the menu button (Esc, close button, backdrop). */
  protected closeDrawer(returnFocus: boolean): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    if (returnFocus) this.menuButton()?.nativeElement.focus();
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
