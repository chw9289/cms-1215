import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { COURSE_GROUP_MAX, CourseGroupRequest } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

@Component({
  selector: 'app-course-group-form',
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule],
  templateUrl: './course-group-form.html',
})
export class CourseGroupForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(CourseGroupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid) — absent on /course-groups/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => this.id() !== undefined);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly max = COURSE_GROUP_MAX;

  readonly form = this.fb.nonNullable.group({
    description: ['', [Validators.required, Validators.maxLength(COURSE_GROUP_MAX.description), notBlank]],
  });

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) return;

    this.loading.set(true);
    this.service.getById(+id).subscribe({
      next: (g) => {
        this.form.patchValue({ description: g.description });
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
    const request: CourseGroupRequest = {
      pkid: this.isEdit() ? +this.id()! : 0,
      description: this.form.getRawValue().description.trim(),
    };

    this.saving.set(true);
    const done = (pkid: number) => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: request.description });
      void this.router.navigate(['/course-groups', pkid]);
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
    void this.router.navigate(id !== undefined ? ['/course-groups', id] : ['/course-groups']);
  }
}

/** Rejects whitespace-only text (Validators.required only rejects ''). */
function notBlank(c: AbstractControl<string>): ValidationErrors | null {
  return c.value && !c.value.trim() ? { required: true } : null;
}
