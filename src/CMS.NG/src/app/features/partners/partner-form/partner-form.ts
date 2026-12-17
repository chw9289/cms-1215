import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { PARTNER_MAX, PartnerRequest } from '../partner.model';
import { PartnerService } from '../partner.service';

@Component({
  selector: 'app-partner-form',
  imports: [ReactiveFormsModule, ButtonModule, InputNumberModule, InputTextModule],
  templateUrl: './partner-form.html',
})
export class PartnerForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(PartnerService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid) — absent on /partners/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => this.id() !== undefined);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly max = PARTNER_MAX;

  readonly form = this.fb.nonNullable.group({
    name: ['', requiredText(PARTNER_MAX.name)],
    appKey: ['', requiredText(PARTNER_MAX.appKey)],
    nameOnPartnerMenu: ['', requiredText(PARTNER_MAX.nameOnPartnerMenu)],
    nameOnCourseDetailPage: ['', requiredText(PARTNER_MAX.nameOnCourseDetailPage)],
    displayOrder: this.fb.control<number | null>(0, Validators.required),
    imageFilename: ['', Validators.maxLength(PARTNER_MAX.imageFilename)],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) return;

    this.loading.set(true);
    this.service.getById(+id).subscribe({
      next: (p) => {
        this.form.patchValue({ ...p, imageFilename: p.imageFilename ?? '' });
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
    const image = v.imageFilename.trim();
    const request: PartnerRequest = {
      pkid: this.isEdit() ? +this.id()! : 0,
      name: v.name.trim(),
      appKey: v.appKey.trim(),
      nameOnPartnerMenu: v.nameOnPartnerMenu.trim(),
      nameOnCourseDetailPage: v.nameOnCourseDetailPage.trim(),
      displayOrder: v.displayOrder!,
      imageFilename: image ? image : null,
    };

    this.saving.set(true);
    const done = (pkid: number) => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: request.name });
      void this.router.navigate(['/partners', pkid]);
    };
    const failed = () => this.saving.set(false); // error toast comes from httpErrorInterceptor

    if (this.isEdit()) {
      this.service.update(request).subscribe({ next: () => done(request.pkid), error: failed });
    } else {
      this.service.create(request).subscribe({ next: (created) => done(created.pkid), error: failed });
    }
  }

  protected cancel(): void {
    const id = this.id();
    void this.router.navigate(id !== undefined ? ['/partners', id] : ['/partners']);
  }
}

/** Required, not whitespace-only, and within the column length. */
function requiredText(maxLength: number) {
  return [Validators.required, Validators.maxLength(maxLength), notBlank];
}

/** Rejects whitespace-only text (Validators.required only rejects ''). */
function notBlank(c: AbstractControl<string>): ValidationErrors | null {
  return c.value && !c.value.trim() ? { required: true } : null;
}
