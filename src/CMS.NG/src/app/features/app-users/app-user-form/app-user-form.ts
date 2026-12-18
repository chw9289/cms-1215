import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { ADMIN_ROLE, AuthService } from '@core/services/auth.service';
import { AppRoleLookup, LookupService, appRoleLabel } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { escapeHtml } from '@core/utils/html';
import { AppUserRequest } from '../app-user.model';
import { AppUserService } from '../app-user.service';

@Component({
  selector: 'app-app-user-form',
  imports: [ReactiveFormsModule, ButtonModule, CheckboxModule, InputTextModule, MultiSelectModule],
  templateUrl: './app-user-form.html',
  styleUrl: './app-user-form.scss',
})
export class AppUserForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(AppUserService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly menu = inject(MenuService);
  private readonly confirm = inject(ConfirmationService);
  private readonly auth = inject(AuthService);

  /** Route param `:id` (pkid) — absent on /app-users/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly roles = signal<AppRoleLookup[]>([]);
  protected readonly roleOptions = computed(() =>
    this.roles().map((r) => ({ roleId: r.roleId, label: appRoleLabel(r) })),
  );
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly resetting = signal(false);
  private pkid = 0;
  /** UserId of the user loaded for editing (the form control is disabled, so keep the loaded value). */
  private readonly loadedUserId = signal<string | null>(null);

  /** 重設為預設密碼: edit mode, user loaded, and the signed-in user is an Admin (the API enforces this too). */
  /** Admins reset other users' passwords; their own goes through 變更密碼 (a reset would end their session). */
  protected readonly canResetPassword = computed(
    () =>
      this.isEdit() &&
      !!this.loadedUserId() &&
      this.auth.hasRole(ADMIN_ROLE) &&
      this.loadedUserId()!.toLowerCase() !== this.auth.user()?.userId.toLowerCase(),
  );

  /** No password field by design: the server sets the default password on create. */
  readonly form = this.fb.nonNullable.group({
    userId: ['', [Validators.required, Validators.maxLength(200)]],
    userName: ['', [Validators.required, Validators.maxLength(200)]],
    isActive: [true],
    roleIds: this.fb.nonNullable.control<string[]>([]),
  });

  ngOnInit(): void {
    const id = this.id();
    if (id) this.form.controls.userId.disable(); // natural key: immutable once created

    forkJoin({
      roles: this.lookups.appRoles(),
      user: id ? this.service.getById(+id) : of(null),
    }).subscribe({
      next: ({ roles, user }) => {
        this.roles.set(roles);
        if (user) {
          this.pkid = user.pkid;
          this.loadedUserId.set(user.userId);
          this.form.patchValue({
            userId: user.userId,
            userName: user.userName,
            isActive: user.isActive,
            roleIds: user.roleIds,
          });
        }
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected isInvalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const request: AppUserRequest = {
      pkid: this.pkid,
      userId: v.userId.trim(),
      userName: v.userName.trim(),
      isActive: v.isActive,
      roleIds: v.roleIds,
    };

    this.saving.set(true);
    const done = (pkid: number) => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: request.userId });
      // The save may have changed the signed-in user's own roles: reload the menu (it brings the current roles)
      // before navigating, so the sidebar and page guard follow at once.
      this.menu.reload();
      void this.router.navigate(['/app-users', pkid]);
    };
    const failed = () => this.saving.set(false);

    if (this.isEdit()) {
      this.service.update(request).subscribe({ next: () => done(this.pkid), error: failed });
    } else {
      this.service.create(request).subscribe({ next: (created) => done(created.pkid), error: failed });
    }
  }

  /**
   * Resets the edited user's password to the system default after confirmation. Sends only the UserId;
   * unsaved form edits are left as they are (the reset does not save the form).
   */
  protected resetPassword(): void {
    const userId = this.loadedUserId();
    if (!userId || !this.canResetPassword()) return;
    this.confirm.confirm({
      header: '重設為預設密碼',
      message: `確定要將「${escapeHtml(userId)}」的密碼重設為系統預設密碼？`,
      icon: 'pi pi-key',
      acceptLabel: '重設',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'warn' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => {
        this.resetting.set(true);
        this.service.resetPassword(userId).subscribe({
          next: () => {
            this.resetting.set(false);
            this.messages.add({ severity: 'success', summary: '已重設為預設密碼', detail: userId });
          },
          // 403 / 404 / 500 toasts come from httpErrorInterceptor
          error: () => this.resetting.set(false),
        });
      },
    });
  }

  protected cancel(): void {
    const id = this.id();
    void this.router.navigate(id ? ['/app-users', id] : ['/app-users']);
  }
}
