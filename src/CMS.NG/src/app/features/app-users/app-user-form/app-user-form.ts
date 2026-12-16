import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { AppRoleLookup, LookupService, appRoleLabel } from '@core/services/lookup.service';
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

  /** Route param `:id` (pkid) — absent on /app-users/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly roles = signal<AppRoleLookup[]>([]);
  protected readonly roleOptions = computed(() =>
    this.roles().map((r) => ({ roleId: r.roleId, label: appRoleLabel(r) })),
  );
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  private pkid = 0;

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
      this.router.navigate(['/app-users', pkid]);
    };
    const failed = () => this.saving.set(false);

    if (this.isEdit()) {
      this.service.update(request).subscribe({ next: () => done(this.pkid), error: failed });
    } else {
      this.service.create(request).subscribe({ next: (created) => done(created.pkid), error: failed });
    }
  }

  protected cancel(): void {
    const id = this.id();
    this.router.navigate(id ? ['/app-users', id] : ['/app-users']);
  }
}
