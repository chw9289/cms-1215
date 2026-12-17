import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { escapeHtml } from '@core/utils/html';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';

@Component({
  selector: 'app-partner-detail',
  imports: [ButtonModule],
  templateUrl: './partner-detail.html',
})
export class PartnerDetail implements OnInit {
  private readonly service = inject(PartnerService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  /** Route param `:id` (pkid). */
  readonly id = input.required<string>();

  protected readonly partner = signal<Partner | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);

  ngOnInit(): void {
    this.service.getById(+this.id()).subscribe({
      next: (p) => {
        this.partner.set(p);
        this.loading.set(false);
      },
      error: () => {
        this.notFound.set(true);
        this.loading.set(false);
      },
    });
  }

  protected back(): void {
    void this.router.navigate(['/partners']);
  }

  /** 查看課程 — Course list filtered by this record. */
  protected courses(): void {
    void this.router.navigate(['/courses'], { queryParams: { partnerPkid: +this.id() } });
  }

  protected edit(): void {
    void this.router.navigate(['/partners', this.id(), 'edit']);
  }

  protected remove(): void {
    const p = this.partner();
    if (!p) return;
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${p.pkid}</b>「${escapeHtml(p.name)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        // Errors (e.g. 409 still in use) are toasted by httpErrorInterceptor.
        this.service.delete(p.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: p.name });
            this.back();
          },
          error: () => {},
        }),
    });
  }
}
