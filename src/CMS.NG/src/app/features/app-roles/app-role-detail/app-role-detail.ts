import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ChipModule } from 'primeng/chip';
import { AppUserLookup, LookupService, appUserLabel } from '@core/services/lookup.service';
import { AppRole } from '../app-role.model';
import { AppRoleService } from '../app-role.service';
import { escapeHtml } from '@core/utils/html';

@Component({
  selector: 'app-app-role-detail',
  imports: [ButtonModule, ChipModule],
  templateUrl: './app-role-detail.html',
})
export class AppRoleDetail implements OnInit {
  private readonly service = inject(AppRoleService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly role = signal<AppRole | null>(null);
  protected readonly users = signal<AppUserLookup[]>([]);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  /** Assigned users as display labels; unknown ids fall back to the raw UserId. */
  protected readonly userLabels = computed(() => {
    const byId = new Map(this.users().map((u) => [u.userId.toLowerCase(), u]));
    return (this.role()?.userIds ?? []).map((id) => {
      const u = byId.get(id.toLowerCase());
      return u ? appUserLabel(u) : id;
    });
  });

  ngOnInit(): void {
    forkJoin({ role: this.service.getById(+this.id()), users: this.lookups.appUsers() }).subscribe({
      next: ({ role, users }) => {
        this.role.set(role);
        this.users.set(users);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected back(): void {
    void this.router.navigate(['/app-roles']);
  }

  protected edit(): void {
    void this.router.navigate(['/app-roles', this.id(), 'edit']);
  }

  /** 查看使用者 — AppUser list filtered by this role. */
  protected viewUsers(): void {
    const role = this.role();
    if (role) void this.router.navigate(['/app-users'], { queryParams: { roleId: role.roleId } });
  }

  protected remove(): void {
    const role = this.role();
    if (!role) return;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${role.pkid}</b>「${escapeHtml(role.roleId)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.delete(role.pkid).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已刪除', detail: role.roleId });
          this.back();
        }),
    });
  }
}
