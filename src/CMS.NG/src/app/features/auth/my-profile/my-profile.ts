import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ChipModule } from 'primeng/chip';
import { InputTextModule } from 'primeng/inputtext';
import { AuthService } from '@core/services/auth.service';
import { ChangePassword } from '../change-password/change-password';

/** Required, ignoring surrounding whitespace (the API trims and rejects blank names). */
export function notBlank(control: AbstractControl<string>): ValidationErrors | null {
  return (control.value ?? '').trim() ? null : { required: true };
}

/**
 * 個人資料 My Profile: the signed-in user's UserId and roles (read-only, from the session)
 * and their own UserName, the only editable field; below it, the separate 變更密碼 form.
 */
@Component({
  selector: 'app-my-profile',
  imports: [ReactiveFormsModule, ButtonModule, ChipModule, InputTextModule, ChangePassword],
  templateUrl: './my-profile.html',
})
export class MyProfile {
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  protected readonly auth = inject(AuthService);

  protected readonly saving = signal(false);

  readonly form = this.fb.nonNullable.group({
    userName: [this.auth.user()?.userName ?? '', [notBlank, Validators.maxLength(200)]],
  });

  protected isInvalid(): boolean {
    const c = this.form.controls.userName;
    return c.invalid && (c.touched || c.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth.updateProfile(this.form.getRawValue().userName.trim()).subscribe({
      next: (user) => {
        this.saving.set(false);
        this.form.reset({ userName: user.userName });
        this.messages.add({ severity: 'success', summary: '已儲存', detail: user.userName });
      },
      error: () => this.saving.set(false), // httpErrorInterceptor shows the toast
    });
  }

  protected revert(): void {
    this.form.reset({ userName: this.auth.user()?.userName ?? '' });
  }
}
