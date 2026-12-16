import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { TabsModule } from 'primeng/tabs';
import { TooltipModule } from 'primeng/tooltip';
import { Observable, Subscription } from 'rxjs';
import { LookupService, TrainingCenterLookup } from '@core/services/lookup.service';
import { addDays, parseIsoDate, startOfWeek, toIsoDate, today } from '@core/utils/date.util';
import { escapeHtml } from '@core/utils/html';
import { sessionState } from '@core/utils/session-state';
import { FeaturedPromoItemForm } from '../featured-promo-item-form/featured-promo-item-form';
import { FeaturedPromoContent, FeaturedPromoItem, MAX_SLOT } from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';

export const FILTERS_KEY = 'featured-promo-item-list-filters';
export const CLIPBOARD_KEY = 'featured-promo-item-clipboard';

/** Selected tab and week, kept for the browser session. */
export interface ListFilters {
  trainingCenterPkid: number | null;
  /** Monday of the shown week, `yyyy-MM-dd`. */
  weekOf: string;
}

/** The slot currently shown as the inline form. */
interface EditTarget {
  scheduleOn: string;
  slot: number;
  /** null = new item. */
  item: FeaturedPromoItem | null;
  /** Paste pre-fill for a new item. */
  initial: FeaturedPromoContent | null;
}

interface SlotRow { slot: number; item: FeaturedPromoItem | null; }
interface DayBlock { date: string; label: string; isToday: boolean; slots: SlotRow[]; }

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const SLOTS = Array.from({ length: MAX_SLOT }, (_, i) => i + 1);
const shortDate = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;

/** 上稿作業: one tab per training center, one Monday–Sunday week, MAX_SLOT slots per day. */
@Component({
  selector: 'app-featured-promo-item-list',
  imports: [ButtonModule, TabsModule, TooltipModule, FeaturedPromoItemForm],
  templateUrl: './featured-promo-item-list.html',
  styleUrl: './featured-promo-item-list.scss',
})
export class FeaturedPromoItemList implements OnInit {
  private readonly service = inject(FeaturedPromoItemService);
  private readonly lookups = inject(LookupService);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly maxSlot = MAX_SLOT;
  protected readonly centers = signal<TrainingCenterLookup[]>([]);
  protected readonly centerPkid = signal<number | null>(null);
  protected readonly weekStart = signal<Date>(startOfWeek(today()));
  protected readonly items = signal<FeaturedPromoItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly editing = signal<EditTarget | null>(null);
  protected readonly clipboard = signal<FeaturedPromoContent | null>(sessionState.get(CLIPBOARD_KEY));

  /** The query in flight; a newer load cancels it so a late answer can never replace the current tab or week. */
  private pending?: Subscription;
  /** Tab + week the shown items belong to ("pkid#weekOf"). */
  private shownFor = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pending?.unsubscribe());
  }

  protected readonly weekLabel = computed(
    () => `${shortDate(this.weekStart())} – ${shortDate(addDays(this.weekStart(), 6))}`,
  );

  protected readonly days = computed<DayBlock[]>(() => {
    const todayIso = toIsoDate(today());
    const byKey = new Map(this.items().map((i) => [`${i.scheduleOn.slice(0, 10)}#${i.slot}`, i]));
    return Array.from({ length: 7 }, (_, n) => {
      const d = addDays(this.weekStart(), n);
      const date = toIsoDate(d);
      return {
        date,
        label: `${shortDate(d)} (${WEEKDAYS[d.getDay()]})`,
        isToday: date === todayIso,
        slots: SLOTS.map((slot) => ({ slot, item: byKey.get(`${date}#${slot}`) ?? null })),
      };
    });
  });

  ngOnInit(): void {
    const saved = sessionState.get<ListFilters>(FILTERS_KEY);
    const week = parseIsoDate(saved?.weekOf);
    if (week) this.weekStart.set(startOfWeek(week));

    this.lookups.trainingCenters().subscribe((centers) => {
      this.centers.set(centers);
      const keep = centers.find((c) => c.pkid === saved?.trainingCenterPkid);
      this.centerPkid.set(keep?.pkid ?? centers[0]?.pkid ?? null);
      this.load();
    });
  }

  protected selectCenter(value: string | number | undefined): void {
    const pkid = value === undefined ? null : +value;
    if (pkid === this.centerPkid()) return;
    this.centerPkid.set(pkid);
    this.load();
  }

  protected prevWeek(): void { this.shiftWeek(-7); }
  protected nextWeek(): void { this.shiftWeek(7); }

  protected thisWeek(): void {
    this.weekStart.set(startOfWeek(today()));
    this.load();
  }

  private shiftWeek(days: number): void {
    this.weekStart.update((w) => addDays(w, days));
    this.load();
  }

  private load(): void {
    const filters: ListFilters = { trainingCenterPkid: this.centerPkid(), weekOf: toIsoDate(this.weekStart()) };
    sessionState.set(FILTERS_KEY, filters);
    this.editing.set(null);
    this.pending?.unsubscribe();

    // Another tab or week: drop the old items now, so none can be edited or deleted under the wrong heading.
    // A reload of the same tab and week (after a save) keeps the grid until the answer arrives.
    const key = `${filters.trainingCenterPkid}#${filters.weekOf}`;
    if (key !== this.shownFor) this.items.set([]);
    this.shownFor = key;

    if (filters.trainingCenterPkid === null) {
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.pending = this.service.query(filters).subscribe({
      next: (items) => {
        this.items.set(items);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  // ---------- Row actions ----------

  protected isEditing(date: string, slot: number): boolean {
    const e = this.editing();
    return e !== null && e.scheduleOn === date && e.slot === slot;
  }

  /** Edit: an existing item, or a new one in an empty slot. */
  protected edit(date: string, row: SlotRow): void {
    this.editing.set({ scheduleOn: date, slot: row.slot, item: row.item, initial: null });
  }

  protected copy(item: FeaturedPromoItem): void {
    const content: FeaturedPromoContent = {
      promotionPkid: item.promotionPkid,
      promoCode: item.promoCode,
      topic: item.topic,
      description: item.description,
    };
    this.clipboard.set(content);
    sessionState.set(CLIPBOARD_KEY, content);
    this.messages.add({ severity: 'info', summary: '已複製', detail: item.promoCode });
  }

  /** Paste: a new item in an empty slot, pre-filled with the copied values. */
  protected paste(date: string, slot: number): void {
    const initial = this.clipboard();
    if (initial) this.editing.set({ scheduleOn: date, slot, item: null, initial });
  }

  protected moveUp(item: FeaturedPromoItem): void {
    this.reloadAfter(this.service.moveUp(item.pkid));
  }

  protected moveDown(item: FeaturedPromoItem): void {
    this.reloadAfter(this.service.moveDown(item.pkid));
  }

  protected remove(item: FeaturedPromoItem): void {
    this.confirm.confirm({
      header: '刪除確認',
      message: `確定要刪除主代碼 <b>${item.pkid}</b>「${escapeHtml(item.promoCode)}」？`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        this.service.delete(item.pkid).subscribe({
          next: () => {
            this.messages.add({ severity: 'success', summary: '已刪除', detail: item.promoCode });
            this.load();
          },
          error: () => {},
        }),
    });
  }

  protected onSaved(): void {
    this.load();
  }

  protected onCancelled(): void {
    this.editing.set(null);
  }

  /** Errors are toasted by httpErrorInterceptor; reload either way so the grid matches the server. */
  private reloadAfter(call: Observable<void>): void {
    call.subscribe({ next: () => this.load(), error: () => this.load() });
  }
}
