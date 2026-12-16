import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { forkJoin } from 'rxjs';
import { roleLockedRoutes } from '@core/services/menu-routes';
import { ADMIN_ROLE } from '@core/services/auth.service';
import { AppRoleLookup, LookupService, appRoleLabel } from '@core/services/lookup.service';
import { menuLabel } from '@core/services/menu.service';
import { MenuGroup, MenuItem } from '@features/menu-groups/menu-group.model';
import { MenuGroupService } from '@features/menu-groups/menu-group.service';
import { MenuAuthorizationService } from '../menu-authorization.service';

const isAdminRole = (roleId: string) => roleId.toLowerCase() === ADMIN_ROLE.toLowerCase();

/**
 * 選單權限 Menu authorization (Admin only): pick an AppRole, tick the menu items it may see, save.
 * Saving replaces the role's whole grant set; its users see the change on their next reload.
 * The Admin role sees every item without grants (read-only here). Items whose page needs a role
 * (route data requiredRole, e.g. the menu pages) are locked: granting them would have no effect.
 */
@Component({
  selector: 'app-menu-authorization',
  imports: [FormsModule, ButtonModule, CheckboxModule, SelectModule, TagModule],
  templateUrl: './menu-authorization.html',
  styleUrl: './menu-authorization.scss',
})
export class MenuAuthorization implements OnInit {
  private readonly grantsApi = inject(MenuAuthorizationService);
  private readonly menuApi = inject(MenuGroupService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);
  private readonly locked = roleLockedRoutes(inject(Router).config);

  protected readonly menuLabel = menuLabel;
  protected readonly roles = signal<AppRoleLookup[]>([]);
  protected readonly roleOptions = computed(() => this.roles().map((r) => ({ label: appRoleLabel(r), value: r.pkid })));
  protected readonly tree = signal<MenuGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadingGrants = signal(false);
  protected readonly saving = signal(false);

  protected readonly rolePkid = signal<number | null>(null);
  protected readonly role = computed(() => this.roles().find((r) => r.pkid === this.rolePkid()) ?? null);
  protected readonly isAdmin = computed(() => !!this.role() && isAdminRole(this.role()!.roleId));

  /** Ticked item pkids, and what was last loaded / saved (for "unsaved changes"). */
  protected readonly granted = signal<ReadonlySet<number>>(new Set());
  private readonly saved = signal<ReadonlySet<number>>(new Set());
  protected readonly dirty = computed(() => !sameSet(this.granted(), this.saved()));

  ngOnInit(): void {
    forkJoin({ roles: this.lookups.appRoles(), tree: this.menuApi.getTree() }).subscribe({
      next: ({ roles, tree }) => {
        this.roles.set(roles);
        this.tree.set(tree);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  /** Role whose page needs, e.g. 'Admin' for /menu-groups; null when grantable. */
  protected lockedTo(item: MenuItem): string | null {
    return this.locked.get(item.route) ?? null;
  }

  /** Admin: ticked when the item is actually shown (active, in an active group). Others: granted. */
  protected isChecked(group: MenuGroup, item: MenuItem): boolean {
    return this.isAdmin() ? group.isActive && item.isActive : this.granted().has(item.pkid);
  }

  protected isDisabled(item: MenuItem): boolean {
    return this.isAdmin() || !!this.lockedTo(item) || this.loadingGrants();
  }

  /** Items of the group the role can be granted (not locked). */
  private grantable(group: MenuGroup): MenuItem[] {
    return group.items.filter((i) => !this.lockedTo(i));
  }

  protected groupChecked(group: MenuGroup): boolean {
    const items = this.grantable(group);
    if (this.isAdmin()) return group.isActive && group.items.some((i) => i.isActive);
    return items.length > 0 && items.every((i) => this.granted().has(i.pkid));
  }

  protected groupIndeterminate(group: MenuGroup): boolean {
    if (this.isAdmin()) return false;
    const count = this.grantable(group).filter((i) => this.granted().has(i.pkid)).length;
    return count > 0 && count < this.grantable(group).length;
  }

  protected groupDisabled(group: MenuGroup): boolean {
    return this.isAdmin() || this.grantable(group).length === 0 || this.loadingGrants();
  }

  protected selectRole(pkid: number | null): void {
    this.rolePkid.set(pkid);
    this.granted.set(new Set());
    this.saved.set(new Set());
    const role = this.role();
    if (!role || isAdminRole(role.roleId)) return;

    this.loadingGrants.set(true);
    this.grantsApi.getGrants(role.pkid).subscribe({
      next: (pkids) => {
        if (this.rolePkid() !== role.pkid) return; // another role was picked meanwhile
        this.granted.set(new Set(pkids));
        this.saved.set(new Set(pkids));
        this.loadingGrants.set(false);
      },
      error: () => this.loadingGrants.set(false),
    });
  }

  protected toggleItem(item: MenuItem, checked: boolean): void {
    this.granted.update((set) => withAll(set, [item.pkid], checked));
  }

  /** Ticks / unticks every grantable item of the group (locked items are left as they are). */
  protected toggleGroup(group: MenuGroup, checked: boolean): void {
    this.granted.update((set) => withAll(set, this.grantable(group).map((i) => i.pkid), checked));
  }

  protected revert(): void {
    this.granted.set(this.saved());
  }

  protected save(): void {
    const role = this.role();
    if (!role || this.isAdmin()) return;
    const pkids = [...this.granted()].sort((a, b) => a - b);
    this.saving.set(true);
    this.grantsApi.saveGrants(role.pkid, pkids).subscribe({
      next: () => {
        this.saving.set(false);
        // The picker is disabled while saving; still, never record one role's grants as another's.
        if (this.rolePkid() === role.pkid) this.saved.set(new Set(pkids));
        this.messages.add({ severity: 'success', summary: '已儲存', detail: `${role.roleId} 的選單權限` });
      },
      error: () => this.saving.set(false),
    });
  }
}

function withAll(set: ReadonlySet<number>, pkids: number[], add: boolean): ReadonlySet<number> {
  const next = new Set(set);
  pkids.forEach((p) => (add ? next.add(p) : next.delete(p)));
  return next;
}

function sameSet(a: ReadonlySet<number>, b: ReadonlySet<number>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}
