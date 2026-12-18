import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TagModule } from 'primeng/tag';
import { escapeHtml } from '@core/utils/html';
import { PublishStatus } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';

@Component({
  selector: 'app-publish-status-detail',
  imports: [ButtonModule, TagModule],
  templateUrl: './publish-status-detail.html',
})
export class PublishStatusDetail implements OnInit {
  private readonly service = inject(PublishStatusService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly status = signal<PublishStatus | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  ngOnInit(): void {
    this.service.getById(+this.id()).subscribe({
      next: (s) => {
        this.status.set(s);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected back(): void {
    void this.router.navigate(['/publish-statuses']);
  }

  /** 查看課程 — Course list filtered by this record. */
  protected courses(): void {
    void this.router.navigate(['/courses'], { queryParams: { publishStatusPkid: +this.id() } });
  }

  protected edit(): void {
    void this.router.navigate(['/publish-statuses', this.id(), 'edit']);
  }

  protected remove(): void {
    const s = this.status();
    if (!s) return;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${s.pkid}</b>「${escapeHtml(s.description)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(s.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: s.description });
            this.back();
          },
          error: () => {},
        }),
    });
  }
}
