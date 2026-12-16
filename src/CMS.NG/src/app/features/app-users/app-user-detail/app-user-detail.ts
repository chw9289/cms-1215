import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ChipModule } from 'primeng/chip';
import { AppRoleLookup, LookupService, appRoleLabel } from '@core/services/lookup.service';
import { escapeHtml } from '@core/utils/html';
import { AppUser } from '../app-user.model';
import { AppUserService } from '../app-user.service';

@Component({
  selector: 'app-app-user-detail',
  imports: [DatePipe, ButtonModule, ChipModule],
  templateUrl: './app-user-detail.html',
})
export class AppUserDetail implements OnInit {
  private readonly service = inject(AppUserService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly user = signal<AppUser | null>(null);
  protected readonly roles = signal<AppRoleLookup[]>([]);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly resetting = signal(false);

  /** Assigned roles as display labels; unknown ids fall back to the raw RoleId. */
  protected readonly roleLabels = computed(() => {
    const byId = new Map(this.roles().map((r) => [r.roleId.toLowerCase(), r]));
    return (this.user()?.roleIds ?? []).map((id) => {
      const r = byId.get(id.toLowerCase());
      return r ? appRoleLabel(r) : id;
    });
  });

  ngOnInit(): void {
    forkJoin({
      user: this.service.getById(+this.id()),
      roles: this.lookups.appRoles().pipe(catchError(() => of([] as AppRoleLookup[]))),
    }).subscribe({
      next: ({ user, roles }) => {
        this.user.set(user);
        this.roles.set(roles);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected back(): void {
    this.router.navigate(['/app-users']);
  }

  protected edit(): void {
    this.router.navigate(['/app-users', this.id(), 'edit']);
  }

  /** 重設密碼 — server resets PasswordHash to the SysConfig default password. */
  protected resetPassword(): void {
    const user = this.user();
    if (!user) return;
    this.confirm.confirm({
      header: '重設密碼',
      message: `確定要將「${escapeHtml(user.userId)}」的密碼重設為系統預設密碼？`,
      icon: 'pi pi-key',
      acceptLabel: '重設',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'warn' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.resetting.set(true);
        this.service.resetPassword(user.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已重設密碼', detail: user.userId });
            // refresh PasswordUpdatedTime
            this.service.getById(user.pkid).subscribe({
              next: (u) => {
                this.user.set(u);
                this.resetting.set(false);
              },
              error: () => this.resetting.set(false),
            });
          },
          error: () => this.resetting.set(false),
        });
      },
    });
  }

  protected remove(): void {
    const user = this.user();
    if (!user) return;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${user.pkid}</b>「${escapeHtml(user.userId)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.delete(user.pkid).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已刪除', detail: user.userId });
          this.back();
        }),
    });
  }
}
