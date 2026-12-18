import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { AutoCompleteCompleteEvent, AutoCompleteModule, AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { Observable, Subscription } from 'rxjs';
import { LookupService, PromotionLookup } from '@core/services/lookup.service';
import {
  FEATURED_PROMO_ITEM_MAX,
  FeaturedPromoContent,
  FeaturedPromoItem,
  FeaturedPromoItemRequest,
} from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';

/** The autocomplete holds the selected PromotionLookup, or the text being typed before a pick. */
type PromotionValue = PromotionLookup | string | null;

/**
 * Inline form for one slot of the weekly grid.
 * Edit: `item` set → PUT with the item's existing position. New: `item` null → POST at `scheduleOn` / `slot`,
 * optionally pre-filled from the clipboard via `initial` (Paste).
 */
@Component({
  selector: 'app-featured-promo-item-form',
  imports: [ReactiveFormsModule, AutoCompleteModule, ButtonModule, InputTextModule],
  templateUrl: './featured-promo-item-form.html',
  styleUrl: './featured-promo-item-form.scss',
})
export class FeaturedPromoItemForm implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(FeaturedPromoItemService);
  private readonly lookups = inject(LookupService);
  private readonly messages = inject(MessageService);

  /** The item being edited; null = new item. */
  readonly item = input<FeaturedPromoItem | null>(null);
  /** Pre-fill for a new item (Paste). */
  readonly initial = input<FeaturedPromoContent | null>(null);
  readonly scheduleOn = input.required<string>();
  readonly trainingCenterPkid = input.required<number>();
  readonly slot = input.required<number>();

  readonly saved = output<void>();
  readonly cancelled = output<void>();

  protected readonly isEdit = computed(() => this.item() !== null);
  protected readonly saving = signal(false);
  protected readonly suggestions = signal<PromotionLookup[]>([]);
  protected readonly max = FEATURED_PROMO_ITEM_MAX;

  readonly form = this.fb.group({
    promotion: this.fb.control<PromotionValue>(null, [Validators.required, selectedPromotion]),
    topic: this.fb.nonNullable.control('', requiredText(FEATURED_PROMO_ITEM_MAX.topic)),
    description: this.fb.nonNullable.control('', requiredText(FEATURED_PROMO_ITEM_MAX.description)),
  });

  ngOnInit(): void {
    const source = this.item() ?? this.initial();
    if (!source) return;
    this.form.setValue({
      promotion: { pkid: source.promotionPkid, promoCode: source.promoCode, topic: '', description: '' },
      topic: source.topic,
      description: source.description,
    });
  }

  private pendingSearch?: Subscription;

  protected search(e: AutoCompleteCompleteEvent): void {
    this.pendingSearch?.unsubscribe(); // a slower answer to an older lookup must not replace this one
    this.pendingSearch = this.lookups.promotions(e.query).subscribe({
      next: (items) => this.suggestions.set(items),
      error: () => this.suggestions.set([]),
    });
  }

  /** Picking a PromoCode fills Topic / Description when they are still blank. */
  protected onSelect(e: AutoCompleteSelectEvent): void {
    const p = e.value as PromotionLookup;
    const { topic, description } = this.form.controls;
    if (!topic.value.trim()) topic.setValue(p.topic);
    if (!description.value.trim()) description.setValue(p.description);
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
    const promotion = v.promotion as PromotionLookup;
    const item = this.item();
    const request: FeaturedPromoItemRequest = {
      pkid: item?.pkid ?? 0,
      scheduleOn: item?.scheduleOn ?? this.scheduleOn(),
      trainingCenterPkid: item?.trainingCenterPkid ?? this.trainingCenterPkid(),
      slot: item?.slot ?? this.slot(),
      promotionPkid: promotion.pkid,
      topic: v.topic.trim(),
      description: v.description.trim(),
    };

    this.saving.set(true);
    const done = () => {
      this.saving.set(false);
      this.messages.add({ severity: 'success', summary: '已儲存', detail: promotion.promoCode });
      this.saved.emit();
    };
    const failed = () => this.saving.set(false); // error toast comes from httpErrorInterceptor

    const call: Observable<unknown> = item ? this.service.update(request) : this.service.create(request);
    call.subscribe({ next: done, error: failed });
  }

  protected cancel(): void {
    this.cancelled.emit();
  }
}

/** Text typed without picking from the list is not a promotion. */
function selectedPromotion(c: AbstractControl<PromotionValue>): ValidationErrors | null {
  const v = c.value;
  return v === null || v === '' || (typeof v === 'object' && v.pkid > 0) ? null : { promotion: true };
}

/** Required, not whitespace-only, and within the column length. */
function requiredText(maxLength: number) {
  return [Validators.required, Validators.maxLength(maxLength), notBlank];
}

/** Rejects whitespace-only text (Validators.required only rejects ''). */
function notBlank(c: AbstractControl<string>): ValidationErrors | null {
  return c.value && !c.value.trim() ? { required: true } : null;
}
