import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { AppUserLookup, LookupService, appUserLabel } from '@core/services/lookup.service';
import { MenuService } from '@core/services/menu.service';
import { AppRoleRequest, DEFAULT_PERMISSION_LEVEL } from '../app-role.model';
import { AppRoleService } from '../app-role.service';

@Component({
  selector: 'app-app-role-form',
  imports: [ReactiveFormsModule, ButtonModule, InputNumberModule, InputTextModule, MultiSelectModule],
  templateUrl: './app-role-form.html',
  styleUrl: './app-role-form.scss',
})
export class AppRoleForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(AppRoleService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly menu = inject(MenuService);

  /** Route param `:id` (pkid) — absent on /app-roles/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => !!this.id());

  protected readonly users = signal<AppUserLookup[]>([]);
  protected readonly userOptions = computed(() =>
    this.users().map((u) => ({ userId: u.userId, label: appUserLabel(u) })),
  );
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  private pkid = 0;

  readonly form = this.fb.nonNullable.group({
    roleId: ['', [Validators.required, Validators.maxLength(200)]],
    roleName: ['', [Validators.required, Validators.maxLength(200)]],
    permissionLevel: this.fb.control<number | null>(DEFAULT_PERMISSION_LEVEL, Validators.required),
    description: ['', Validators.maxLength(400)],
    userIds: this.fb.nonNullable.control<string[]>([]),
  });

  ngOnInit(): void {
    const id = this.id();
    if (id) this.form.controls.roleId.disable(); // natural key: immutable once created

    forkJoin({
      users: this.lookups.appUsers(),
      role: id ? this.service.getById(+id) : of(null),
    }).subscribe({
      next: ({ users, role }) => {
        this.users.set(users);
        if (role) {
          this.pkid = role.pkid;
          this.form.patchValue({
            roleId: role.roleId,
            roleName: role.roleName,
            permissionLevel: role.permissionLevel,
            description: role.description ?? '',
            userIds: role.userIds,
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
    const request: AppRoleRequest = {
      pkid: this.pkid,
      roleId: v.roleId.trim(),
      roleName: v.roleName.trim(),
      permissionLevel: v.permissionLevel ?? DEFAULT_PERMISSION_LEVEL,
      description: v.description.trim() || null,
      userIds: v.userIds,
    };

    this.saving.set(true);
    const done = (pkid: number) => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: request.roleId });
      // The save may have changed the signed-in user's own roles: reload the menu (it brings the current roles)
      // before navigating, so the sidebar and page guard follow at once.
      this.menu.reload();
      void this.router.navigate(['/app-roles', pkid]);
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
    void this.router.navigate(id ? ['/app-roles', id] : ['/app-roles']);
  }
}
