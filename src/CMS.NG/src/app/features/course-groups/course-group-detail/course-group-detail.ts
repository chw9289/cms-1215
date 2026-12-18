import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { escapeHtml } from '@core/utils/html';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';

@Component({
  selector: 'app-course-group-detail',
  imports: [ButtonModule],
  templateUrl: './course-group-detail.html',
})
export class CourseGroupDetail implements OnInit {
  private readonly service = inject(CourseGroupService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly courseGroup = signal<CourseGroup | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  ngOnInit(): void {
    this.service.getById(+this.id()).subscribe({
      next: (g) => {
        this.courseGroup.set(g);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected back(): void {
    void this.router.navigate(['/course-groups']);
  }

  /** 查看課程 — Course list filtered by this record. */
  protected courses(): void {
    void this.router.navigate(['/courses'], { queryParams: { courseGroupPkid: +this.id() } });
  }

  protected edit(): void {
    void this.router.navigate(['/course-groups', this.id(), 'edit']);
  }

  protected remove(): void {
    const g = this.courseGroup();
    if (!g) return;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${g.pkid}</b>「${escapeHtml(g.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(g.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: g.description });
            this.back();
          },
          error: () => {},
        }),
    });
  }
}
