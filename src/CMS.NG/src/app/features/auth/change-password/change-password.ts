import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { PasswordModule } from 'primeng/password';
import { AuthService } from '@core/services/auth.service';

export const PASSWORD_MIN_LENGTH = 8;

/** Same text as the API's PasswordPolicy.ComplexityMessage. */
export const PASSWORD_COMPLEXITY_MESSAGE =
  '密碼長度至少需 8 碼，且內容須至少包含四種字元的其中三種：大寫英文／小寫英文／數字／符號 ' +
  '(Password must be at least 8 characters and contain at least 3 of the 4 classes: ' +
  'uppercase / lowercase / digit / symbol.)';
export const CURRENT_PASSWORD_REQUIRED_MESSAGE = '請輸入目前密碼 (Please enter your current password.)';
export const CONFIRM_PASSWORD_REQUIRED_MESSAGE = '請再次輸入新密碼 (Please confirm the new password.)';
export const PASSWORD_MISMATCH_MESSAGE = '新密碼與確認新密碼不一致 (New password and confirmation do not match.)';

/**
 * Mirrors the API's PasswordPolicy: length >= 8 and at least 3 of ASCII uppercase / ASCII lowercase /
 * digit / symbol (printable ASCII punctuation). Spaces and non-ASCII are allowed but count toward no class.
 */
export function isPasswordComplex(password: string | null | undefined): boolean {
  if (!password || password.length < PASSWORD_MIN_LENGTH) return false;
  const classes = [/[A-Z]/, /[a-z]/, /[0-9]/, /[!-\/:-@\[-`{-~]/].filter((re) => re.test(password)).length;
  return classes >= 3;
}

/** Field validator: `{ complexity: true }` unless the value meets the policy (empty → `required` from Validators). */
export function passwordComplexity(control: AbstractControl<string | null>): ValidationErrors | null {
  return !control.value || isPasswordComplex(control.value) ? null : { complexity: true };
}

/** Group validator: `{ mismatch: true }` when confirmPassword is filled in and differs from newPassword. */
export function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const next = group.get('newPassword')?.value as string | undefined;
  const confirm = group.get('confirmPassword')?.value as string | undefined;
  return confirm && next !== confirm ? { mismatch: true } : null;
}

/** API field name (CurrentPassword) → form control name (currentPassword). */
const SERVER_FIELDS = ['currentPassword', 'newPassword', 'confirmPassword'] as const;

/**
 * 變更密碼 Change Password, shown on My Profile. Validates on the client (same rules as the API),
 * then POSTs the three plain-text fields; the API identifies the user from the token. Passwords are
 * cleared after a success; on a 400 the API's message is shown under the offending field.
 */
@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule, ButtonModule, PasswordModule],
  templateUrl: './change-password.html',
})
export class ChangePassword {
  private readonly fb = inject(FormBuilder);
  private readonly messages = inject(MessageService);
  private readonly auth = inject(AuthService);

  protected readonly saving = signal(false);
  protected readonly messagesText = {
    currentRequired: CURRENT_PASSWORD_REQUIRED_MESSAGE,
    confirmRequired: CONFIRM_PASSWORD_REQUIRED_MESSAGE,
    complexity: PASSWORD_COMPLEXITY_MESSAGE,
    mismatch: PASSWORD_MISMATCH_MESSAGE,
  };

  readonly form = this.fb.nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, passwordComplexity]],
      confirmPassword: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  /** Show a control's errors once the user has touched or typed in it (or tried to submit). */
  protected shown(name: (typeof SERVER_FIELDS)[number]): boolean {
    const c = this.form.controls[name];
    return c.touched || c.dirty;
  }

  protected hasError(name: (typeof SERVER_FIELDS)[number], error: string): boolean {
    return this.shown(name) && this.form.controls[name].hasError(error);
  }

  protected mismatch(): boolean {
    return this.shown('confirmPassword') && this.form.hasError('mismatch');
  }

  protected serverError(name: (typeof SERVER_FIELDS)[number]): string | null {
    return (this.form.controls[name].getError('server') as string | undefined) ?? null;
  }

  protected invalid(name: (typeof SERVER_FIELDS)[number]): boolean {
    return this.shown(name) && (this.form.controls[name].invalid || (name === 'confirmPassword' && this.mismatch()));
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.auth.changePassword(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.reset();
        this.messages.add({ severity: 'success', summary: '密碼已變更', detail: 'Password changed.' });
      },
      error: (err: unknown) => {
        this.saving.set(false); // httpErrorInterceptor shows the toast
        this.applyServerErrors(err);
      },
    });
  }

  /** Puts the API's validation messages (keyed CurrentPassword / NewPassword / ConfirmPassword) under the fields. */
  private applyServerErrors(err: unknown): void {
    if (!(err instanceof HttpErrorResponse) || err.status !== 400) return;
    const errors = (err.error as { errors?: Record<string, string[]> } | null)?.errors ?? {};
    for (const [key, list] of Object.entries(errors)) {
      const name = SERVER_FIELDS.find((f) => f.toLowerCase() === key.toLowerCase());
      if (name && list?.length) {
        const control = this.form.controls[name];
        control.setErrors({ ...control.errors, server: list[0] });
        control.markAsTouched();
      }
    }
  }
}
