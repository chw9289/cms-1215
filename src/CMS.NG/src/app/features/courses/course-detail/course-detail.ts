import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import {
  CertificationLookup, JobCategoryLookup, LookupService, certificationLabel,
} from '@core/services/lookup.service';
import { QrCode, safeFileName } from '@core/components/qr-code/qr-code';
import { saveBlob } from '@core/utils/download';
import { escapeHtml } from '@core/utils/html';
import { Course } from '../course.model';
import { CourseService } from '../course.service';

/**
 * Public course page encoded in the 基本資料 QR code. The API has its own copy of this rule for the course sheet
 * PDF (CMS.API/Services/CourseLink.cs); both are pinned to the same example links (COURSE_LINK_EXAMPLES in the
 * spec, CourseLinkTests in the API), so change them together.
 */
export function courseShowUrl(c: Pick<Course, 'pkid' | 'courseId'>): string {
  return `https://www.uuu.com.tw/Course/Show/${c.pkid}/${encodeURIComponent(c.courseId)}`;
}

/** Long-text fields shown in the 課程內容 card, in display order. */
export const CONTENT_FIELDS: { key: keyof Course; label: string }[] = [
  { key: 'objective', label: '課程目標' },
  { key: 'target', label: '適合對象' },
  { key: 'prerequisites', label: '預備知識' },
  { key: 'material', label: '教材' },
  { key: 'outline', label: '課程大綱' },
  { key: 'towardCertOrExam', label: '相關認證／考試' },
  { key: 'note', label: '備註' },
  { key: 'otherInfo', label: '其他資訊' },
];

@Component({
  selector: 'app-course-detail',
  imports: [DecimalPipe, RouterLink, ButtonModule, QrCode],
  templateUrl: './course-detail.html',
  styleUrl: './course-detail.scss',
})
export class CourseDetail implements OnInit {
  private readonly service = inject(CourseService);
  private readonly lookups = inject(LookupService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly course = signal<Course | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  /** True while the course sheet PDF is being fetched (the button is disabled). */
  protected readonly downloadingPdf = signal(false);
  protected readonly contentFields = CONTENT_FIELDS;
  protected readonly showUrl = courseShowUrl;

  private readonly certifications = signal<CertificationLookup[]>([]);
  private readonly jobCategories = signal<JobCategoryLookup[]>([]);

  /** N-N labels (falls back to `#pkid` when the lookup has no match). */
  protected readonly certificationLabels = computed(() => {
    const byId = new Map(this.certifications().map((c) => [c.pkid, certificationLabel(c)]));
    return (this.course()?.certificationPkids ?? []).map((id) => byId.get(id) ?? `#${id}`);
  });
  protected readonly jobCategoryLabels = computed(() => {
    const byId = new Map(this.jobCategories().map((j) => [j.pkid, j.description]));
    return (this.course()?.jobCategoryPkids ?? []).map((id) => byId.get(id) ?? `#${id}`);
  });

  ngOnInit(): void {
    forkJoin({
      course: this.service.getById(+this.id()),
      certifications: this.lookups.certifications().pipe(catchError(() => of([] as CertificationLookup[]))),
      jobCategories: this.lookups.jobCategories().pipe(catchError(() => of([] as JobCategoryLookup[]))),
    }).subscribe({
      next: ({ course, certifications, jobCategories }) => {
        this.certifications.set(certifications);
        this.jobCategories.set(jobCategories);
        this.course.set(course);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected text(c: Course, key: keyof Course): string | null {
    const v = c[key];
    return typeof v === 'string' && v.trim() ? v : null;
  }

  protected back(): void {
    void this.router.navigate(['/courses']);
  }

  protected edit(): void {
    void this.router.navigate(['/courses', this.id(), 'edit']);
  }

  /** 下載 PDF: the customer-ready course sheet, saved as `<課程名稱>.pdf` (no course code in the name). */
  protected downloadPdf(): void {
    const c = this.course();
    if (!c || this.downloadingPdf()) return;
    this.downloadingPdf.set(true);
    // Errors are toasted by httpErrorInterceptor.
    this.service.downloadPdf(c.pkid).subscribe({
      next: (pdf) => {
        saveBlob(pdf, `${safeFileName(c.title)}.pdf`);
        this.downloadingPdf.set(false);
      },
      error: () => this.downloadingPdf.set(false),
    });
  }

  protected remove(): void {
    const c = this.course();
    if (!c) return;
    const name = `${c.courseId} ${c.title}`;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${c.pkid}</b>「${escapeHtml(name)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(c.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: name });
            this.back();
          },
          error: () => {},
        }),
    });
  }
}
