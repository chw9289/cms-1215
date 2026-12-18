import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { PKID_MAX, PKID_MIN, PublishStatusRequest } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';

@Component({
  selector: 'app-publish-status-form',
  imports: [ReactiveFormsModule, ButtonModule, CheckboxModule, InputNumberModule, InputTextModule],
  templateUrl: './publish-status-form.html',
  styleUrl: './publish-status-form.scss',
})
export class PublishStatusForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(PublishStatusService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid) — absent on /publish-statuses/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => this.id() !== undefined);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly pkidMin = PKID_MIN;
  protected readonly pkidMax = PKID_MAX;

  readonly form = this.fb.nonNullable.group({
    // tinyint, not IDENTITY: the user picks the key on create; it is locked on edit (FK target).
    pkid: this.fb.control<number | null>(null, [Validators.required, Validators.min(PKID_MIN), Validators.max(PKID_MAX)]),
    description: ['', [Validators.required, Validators.maxLength(50), notBlank]],
    isDraft: false,
    isPublished: false,
    isDiscontinued: false,
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) return;

    this.form.controls.pkid.disable(); // natural key: immutable once created
    this.loading.set(true);
    this.service.getById(+id).subscribe({
      next: (s) => {
        this.form.patchValue(s);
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
    const request: PublishStatusRequest = {
      pkid: v.pkid!,
      description: v.description.trim(),
      isDraft: v.isDraft,
      isPublished: v.isPublished,
      isDiscontinued: v.isDiscontinued,
    };

    this.saving.set(true);
    const done = () => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: request.description });
      void this.router.navigate(['/publish-statuses', request.pkid]);
    };
    const failed = () => this.saving.set(false); // error toast comes from httpErrorInterceptor

    const call: Observable<unknown> = this.isEdit() ? this.service.update(request) : this.service.create(request);
    call.subscribe({ next: done, error: failed });
  }

  protected cancel(): void {
    const id = this.id();
    void this.router.navigate(id !== undefined ? ['/publish-statuses', id] : ['/publish-statuses']);
  }
}

/** Rejects whitespace-only text (Validators.required only rejects ''). */
function notBlank(c: { value: string }) {
  return c.value && !c.value.trim() ? { required: true } : null;
}
