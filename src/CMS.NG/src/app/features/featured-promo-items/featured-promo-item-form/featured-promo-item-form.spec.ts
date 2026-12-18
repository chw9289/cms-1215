import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { MessageService } from 'primeng/api';
import { LookupService, PromotionLookup } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { FeaturedPromoContent, FeaturedPromoItem } from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';
import { FeaturedPromoItemForm } from './featured-promo-item-form';

describe('FeaturedPromoItemForm', () => {
  const promo: PromotionLookup = {
    pkid: 4, promoCode: '240614_MSAI', topic: '教你把AI變成實戰力', description: '用GitHub Copilot快速提升效率',
  };
  const existing: FeaturedPromoItem = {
    pkid: 7, scheduleOn: '2026-03-16', trainingCenterPkid: 1, slot: 2, promotionPkid: 2,
    promoCode: '251211_GoogleAI', topic: 'Google AI工具一次掌握', description: '不需技術基礎',
  };
  const copied: FeaturedPromoContent = {
    promotionPkid: 3, promoCode: '20251215_n8n', topic: 'n8n自動化三部曲', description: '從自動化新手到企業級AI架構師',
  };

  let fixture: ComponentFixture<FeaturedPromoItemForm>;
  let component: FeaturedPromoItemForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<FeaturedPromoItemService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let saved: jasmine.Spy;
  let cancelled: jasmine.Spy;

  async function create(opts: { item?: FeaturedPromoItem; initial?: FeaturedPromoContent } = {}): Promise<void> {
    fixture = TestBed.createComponent(FeaturedPromoItemForm);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('scheduleOn', '2026-03-18');
    fixture.componentRef.setInput('trainingCenterPkid', 1);
    fixture.componentRef.setInput('slot', 3);
    if (opts.item) fixture.componentRef.setInput('item', opts.item);
    if (opts.initial) fixture.componentRef.setInput('initial', opts.initial);
    saved = jasmine.createSpy('saved');
    cancelled = jasmine.createSpy('cancelled');
    component.saved.subscribe(saved);
    component.cancelled.subscribe(cancelled);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  const select = (p: PromotionLookup) => {
    component.form.controls.promotion.setValue(p);
    component['onSelect']({ originalEvent: new Event('click'), value: p });
  };

  const error = (field: string) => el.querySelector(`[data-testid="${field}-error"]`);

  beforeEach(async () => {
    service = jasmine.createSpyObj<FeaturedPromoItemService>('FeaturedPromoItemService', ['create', 'update']);
    service.create.and.callFake((r) => of({ ...r, pkid: 9, promoCode: 'x' }));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['promotions']);
    lookups.promotions.and.returnValue(of([promo]));

    await TestBed.configureTestingModule({
      imports: [FeaturedPromoItemForm],
      providers: [
        ...provideTestingDefaults(),
        { provide: FeaturedPromoItemService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();
  });

  describe('New (Edit on an empty slot)', () => {
    beforeEach(() => create());

    it('starts blank and is titled as a new item for the slot', () => {
      expect(component.form.getRawValue()).toEqual({ promotion: null, topic: '', description: '' });
      expect(el.querySelector('.form-title')?.textContent).toContain('新增上稿');
      expect(el.querySelector('.form-title')?.textContent).toContain('2026-03-18');
      expect(el.querySelector('.form-title')?.textContent).toContain('第 3 個位置');
    });

    it('does not submit an empty form and shows every required error', () => {
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      expect(saved).not.toHaveBeenCalled();
      for (const f of ['promotion', 'topic', 'description']) expect(error(f)).withContext(f).not.toBeNull();
    });

    it('rejects a PromoCode that was typed but not picked from the lookup', () => {
      component.form.controls.promotion.setValue('240614_MSAI');
      type('#topic', 'T');
      type('#description', 'D');
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(component.form.controls.promotion.hasError('promotion')).toBeTrue();
      expect(error('promotion')).not.toBeNull();
      expect(service.create).not.toHaveBeenCalled();
    });

    it('rejects whitespace-only topic / description', () => {
      select(promo);
      type('#topic', '   ');
      type('#description', '   ');
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(error('topic')).not.toBeNull();
      expect(error('description')).not.toBeNull();
      expect(service.create).not.toHaveBeenCalled();
    });

    it('looks up PromoCodes as the user types', () => {
      component['search']({ originalEvent: new Event('input'), query: 'MSAI' });

      expect(lookups.promotions).toHaveBeenCalledOnceWith('MSAI');
      expect(component['suggestions']()).toEqual([promo]);
    });

    it('a slower answer to an older lookup never replaces the newer suggestions', () => {
      const replies: Subject<PromotionLookup[]>[] = [];
      lookups.promotions.and.callFake(() => {
        const reply = new Subject<PromotionLookup[]>();
        replies.push(reply);
        return reply;
      });
      const older = { ...promo, pkid: 5, promoCode: '240601_MS' };

      component['search']({ originalEvent: new Event('input'), query: 'MS' }); // #1 (slow)
      component['search']({ originalEvent: new Event('input'), query: 'MSAI' }); // #2 (fast)
      replies[1].next([promo]);
      replies[0].next([older, promo]);

      expect(component['suggestions']()).toEqual([promo]);
    });

    it('picking a PromoCode fills a blank Topic and Description', () => {
      select(promo);

      expect(component.form.controls.topic.value).toBe(promo.topic);
      expect(component.form.controls.description.value).toBe(promo.description);
    });

    it('picking a PromoCode keeps a Topic / Description already entered', () => {
      type('#topic', '自訂主題');
      select(promo);

      expect(component.form.controls.topic.value).toBe('自訂主題');
      expect(component.form.controls.description.value).toBe(promo.description);
    });

    it('creates the item at the given date / center / slot with trimmed text, then emits saved', () => {
      select(promo);
      type('#topic', '  主題 ');
      type('#description', ' 說明  ');
      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0, scheduleOn: '2026-03-18', trainingCenterPkid: 1, slot: 3, promotionPkid: 4,
        topic: '主題', description: '說明',
      });
      expect(service.update).not.toHaveBeenCalled();
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('stays open and does not emit saved when the API fails (e.g. 409 slot taken)', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      select(promo);
      clickPButton(el, 'save-btn');

      expect(saved).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel emits cancelled without saving', () => {
      clickPButton(el, 'cancel-btn');

      expect(cancelled).toHaveBeenCalledTimes(1);
      expect(service.create).not.toHaveBeenCalled();
    });
  });

  describe('New from Paste', () => {
    beforeEach(() => create({ initial: copied }));

    it('is pre-filled with the copied values', () => {
      expect(component.form.controls.promotion.value).toEqual(jasmine.objectContaining({ pkid: 3, promoCode: '20251215_n8n' }));
      expect(component.form.controls.topic.value).toBe(copied.topic);
      expect(component.form.controls.description.value).toBe(copied.description);
      expect(el.querySelector<HTMLInputElement>('#promoCode')!.value).toBe('20251215_n8n');
      expect(el.querySelector('.form-title')?.textContent).toContain('新增上稿');
    });

    it('creates a new item with the copied values in this slot', () => {
      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0, scheduleOn: '2026-03-18', trainingCenterPkid: 1, slot: 3, promotionPkid: 3,
        topic: copied.topic, description: copied.description,
      });
      expect(saved).toHaveBeenCalledTimes(1);
    });
  });

  describe('Edit', () => {
    beforeEach(() => create({ item: existing }));

    it('shows the existing values, PromoCode included', () => {
      expect(el.querySelector('.form-title')?.textContent).toContain('編輯上稿');
      expect(el.querySelector<HTMLInputElement>('#promoCode')!.value).toBe('251211_GoogleAI');
      expect(el.querySelector<HTMLInputElement>('#topic')!.value).toBe(existing.topic);
      expect(el.querySelector<HTMLInputElement>('#description')!.value).toBe(existing.description);
      expect(component.form.valid).toBeTrue();
    });

    it('updates the item in its own position with the newly looked-up promotion', () => {
      select(promo); // topic / description are not blank, so they are kept
      type('#description', ' 新說明 ');
      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 7, scheduleOn: '2026-03-16', trainingCenterPkid: 1, slot: 2, promotionPkid: 4,
        topic: existing.topic, description: '新說明',
      });
      expect(service.create).not.toHaveBeenCalled();
      expect(saved).toHaveBeenCalledTimes(1);
    });

    it('shows a success toast after saving', () => {
      const messages = TestBed.inject(MessageService);
      spyOn(messages, 'add');
      clickPButton(el, 'save-btn');

      expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ summary: '已儲存', detail: '251211_GoogleAI' }));
    });

    it('requires a PromoCode again after it is cleared', () => {
      component.form.controls.promotion.setValue(null);
      component.form.controls.promotion.markAsTouched();
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(error('promotion')).not.toBeNull();
      expect(service.update).not.toHaveBeenCalled();
    });
  });
});
