import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { escapeHtml } from '@core/utils/html';
import { ApiKey, ApiKeyCreated } from '../api-key.model';
import { ApiKeyService, cmsApiRoot } from '../api-key.service';

export const SHOWN_ONCE_WARNING = '此金鑰只會顯示一次，請立即複製保存。';

/** 我的 API 金鑰: create (key shown once) and revoke the signed-in user's keys for the token report hook. */
@Component({
  selector: 'app-api-key-list',
  imports: [DatePipe, FormsModule, ButtonModule, DialogModule, InputTextModule, TableModule, TagModule, TooltipModule],
  templateUrl: './api-key-list.html',
  styleUrl: './api-key-list.scss',
})
export class ApiKeyList implements OnInit {
  private readonly service = inject(ApiKeyService);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly keys = signal<ApiKey[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly apiRoot = cmsApiRoot();
  protected readonly warning = SHOWN_ONCE_WARNING;

  protected createVisible = false;
  protected newName = '';
  /** The key just created; the dialog that shows it is open while this is set. */
  protected readonly created = signal<ApiKeyCreated | null>(null);

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (keys) => {
        this.keys.set(keys);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected openCreate(): void {
    this.newName = '';
    this.createVisible = true;
  }

  protected save(): void {
    const name = this.newName.trim();
    if (!name || this.saving()) return;
    this.saving.set(true);
    this.service.create(name).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.createVisible = false;
        this.created.set(created);
        this.load();
      },
      error: () => this.saving.set(false),  // the error interceptor shows the message (e.g. 10-key limit)
    });
  }

  protected closeCreated(): void {
    this.created.set(null);
  }

  protected copy(text: string): void {
    navigator.clipboard?.writeText(text).then(
      () => this.messages.add({ severity: 'success', summary: '已複製' }),
      () => this.messages.add({ severity: 'warn', summary: '無法複製，請手動選取' }),
    );
  }

  protected revoke(k: ApiKey): void {
    this.confirm.confirm({
      header: '撤銷確認',
      message: `確定要撤銷金鑰「${escapeHtml(k.name)}」？撤銷後使用此金鑰的電腦將無法回報。`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '撤銷',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.revoke(k.pkid).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已撤銷', detail: k.name });
          this.load();
        }),
    });
  }
}
