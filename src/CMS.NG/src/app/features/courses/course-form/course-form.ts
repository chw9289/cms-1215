import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators,
} from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { SelectModule } from 'primeng/select';
import { TextareaModule } from 'primeng/textarea';
import {
  CertificationLookup, CourseGroupLookup, JobCategoryLookup, LookupService, PartnerLookup, PublishStatusLookup,
  certificationLabel,
} from '@core/services/lookup.service';
import { addYears, parseIsoDate, toIsoDate, today } from '@core/utils/date.util';
import { COURSE_MAX, Course, CourseRequest } from '../course.model';
import { CourseService } from '../course.service';

/** ScheduleOff defaults to ScheduleOn + this many years. */
export const DEFAULT_SCHEDULE_YEARS = 10;

@Component({
  selector: 'app-course-form',
  imports: [
    ReactiveFormsModule, ButtonModule, CheckboxModule, DatePickerModule, InputNumberModule, InputTextModule,
    MultiSelectModule, SelectModule, TextareaModule,
  ],
  templateUrl: './course-form.html',
  styleUrl: './course-form.scss',
})
export class CourseForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** Route param `:id` (pkid) — absent on /courses/new. */
  readonly id = input<string>();
  protected readonly isEdit = computed(() => this.id() !== undefined);

  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly max = COURSE_MAX;

  protected readonly partners = signal<PartnerLookup[]>([]);
  protected readonly courseGroups = signal<CourseGroupLookup[]>([]);
  protected readonly publishStatuses = signal<PublishStatusLookup[]>([]);
  protected readonly certificationOptions = signal<{ pkid: number; label: string }[]>([]);
  protected readonly jobCategories = signal<JobCategoryLookup[]>([]);

  readonly form = this.fb.group(
    {
      title: this.fb.nonNullable.control('', requiredText(COURSE_MAX.title)),
      officialTitle: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.officialTitle)),
      courseId: this.fb.nonNullable.control('', requiredText(COURSE_MAX.courseId)),
      prodCourseId: this.fb.nonNullable.control('', requiredText(COURSE_MAX.prodCourseId)),
      friendlyUrl: this.fb.nonNullable.control('', requiredText(COURSE_MAX.friendlyUrl)),
      displayOrder: this.fb.control<number | null>(0, Validators.required),
      partnerPkid: this.fb.control<number | null>(null, Validators.required),
      courseGroupPkid: this.fb.control<number | null>(null),
      publishStatusPkid: this.fb.control<number | null>(null, Validators.required),
      scheduleOn: this.fb.control<Date | null>(today(), Validators.required),
      scheduleOff: this.fb.control<Date | null>(addYears(today(), DEFAULT_SCHEDULE_YEARS), Validators.required),
      hour: this.fb.control<number | null>(0, range(COURSE_MAX.hour)),
      listPrice: this.fb.control<number | null>(0, range(COURSE_MAX.listPrice)),
      learningCredit: this.fb.control<number | null>(0, range(COURSE_MAX.learningCredit)),
      canRepeat: this.fb.nonNullable.control(false),
      material: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.material)),
      objective: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.objective)),
      target: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.target)),
      prerequisites: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.prerequisites)),
      outline: this.fb.nonNullable.control(''),
      towardCertOrExam: this.fb.nonNullable.control(''),
      note: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.note)),
      otherInfo: this.fb.nonNullable.control('', Validators.maxLength(COURSE_MAX.otherInfo)),
      certificationPkids: this.fb.nonNullable.control<number[]>([]),
      jobCategoryPkids: this.fb.nonNullable.control<number[]>([]),
    },
    { validators: scheduleOrder },
  );

  ngOnInit(): void {
    const id = this.id();
    if (id === undefined) this.autoDefaultScheduleOff();

    const orEmpty = <T>(o: Observable<T[]>) => o.pipe(catchError(() => of([] as T[])));
    this.loading.set(true);
    forkJoin({
      partners: orEmpty(this.lookups.partners()),
      courseGroups: orEmpty(this.lookups.courseGroups()),
      publishStatuses: orEmpty(this.lookups.publishStatuses()),
      certifications: orEmpty(this.lookups.certifications()),
      jobCategories: orEmpty(this.lookups.jobCategories()),
      course: id === undefined ? of(null) : this.service.getById(+id),
    }).subscribe({
      next: (r) => {
        this.partners.set(r.partners);
        this.courseGroups.set(r.courseGroups);
        this.publishStatuses.set(r.publishStatuses);
        this.certificationOptions.set(r.certifications.map((c: CertificationLookup) => ({ pkid: c.pkid, label: certificationLabel(c) })));
        this.jobCategories.set(r.jobCategories);
        if (r.course) this.patch(r.course);
        this.loading.set(false);
      },
      error: () => this.loading.set(false), // error toast comes from httpErrorInterceptor
    });
  }

  /** Add mode: ScheduleOff follows ScheduleOn + 10 years until the user edits ScheduleOff. */
  private autoDefaultScheduleOff(): void {
    const { scheduleOn, scheduleOff } = this.form.controls;
    scheduleOn.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((on) => {
      if (on instanceof Date && !scheduleOff.dirty) {
        scheduleOff.setValue(addYears(on, DEFAULT_SCHEDULE_YEARS), { emitEvent: false });
      }
    });
  }

  private patch(c: Course): void {
    this.form.patchValue(
      {
        ...c,
        officialTitle: c.officialTitle ?? '',
        scheduleOn: parseIsoDate(c.scheduleOn),
        scheduleOff: parseIsoDate(c.scheduleOff),
        material: c.material ?? '',
        objective: c.objective ?? '',
        target: c.target ?? '',
        prerequisites: c.prerequisites ?? '',
        outline: c.outline ?? '',
        towardCertOrExam: c.towardCertOrExam ?? '',
        note: c.note ?? '',
        otherInfo: c.otherInfo ?? '',
      },
      { emitEvent: false },
    );
  }

  protected isInvalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || c.dirty);
  }

  protected scheduleOrderInvalid(): boolean {
    const off = this.form.controls.scheduleOff;
    return this.form.hasError('scheduleOrder') && (off.touched || off.dirty || this.form.controls.scheduleOn.dirty);
  }

  protected save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const request: CourseRequest = {
      pkid: this.isEdit() ? +this.id()! : 0,
      title: v.title.trim(),
      officialTitle: blankToNull(v.officialTitle),
      courseId: v.courseId.trim(),
      prodCourseId: v.prodCourseId.trim(),
      friendlyUrl: v.friendlyUrl.trim(),
      displayOrder: v.displayOrder!,
      partnerPkid: v.partnerPkid!,
      courseGroupPkid: v.courseGroupPkid ?? null,
      publishStatusPkid: v.publishStatusPkid!,
      scheduleOn: toIsoDate(v.scheduleOn!),
      scheduleOff: toIsoDate(v.scheduleOff!),
      hour: v.hour!,
      listPrice: v.listPrice!,
      learningCredit: v.learningCredit!,
      canRepeat: v.canRepeat,
      material: blankToNull(v.material),
      objective: blankToNull(v.objective),
      target: blankToNull(v.target),
      prerequisites: blankToNull(v.prerequisites),
      outline: blankToNull(v.outline),
      towardCertOrExam: blankToNull(v.towardCertOrExam),
      note: blankToNull(v.note),
      otherInfo: blankToNull(v.otherInfo),
      certificationPkids: [...v.certificationPkids],
      jobCategoryPkids: [...v.jobCategoryPkids],
    };

    this.saving.set(true);
    const done = (pkid: number) => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: `${request.courseId} ${request.title}` });
      void this.router.navigate(['/courses', pkid]);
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
    void this.router.navigate(id !== undefined ? ['/courses', id] : ['/courses']);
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

/** Required number within 0..max. */
function range(max: number) {
  return [Validators.required, Validators.min(0), Validators.max(max)];
}

/** ScheduleOff must not be before ScheduleOn. */
const scheduleOrder: ValidatorFn = (g) => {
  const on = g.get('scheduleOn')?.value;
  const off = g.get('scheduleOff')?.value;
  return on instanceof Date && off instanceof Date && off < on ? { scheduleOrder: true } : null;
};

/** Trims; blank → null. */
function blankToNull(s: string): string | null {
  const t = s.trim();
  return t ? t : null;
}
