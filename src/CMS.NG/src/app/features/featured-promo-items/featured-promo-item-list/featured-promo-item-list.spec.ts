import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { By } from '@angular/platform-browser';
import { Subject, of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { LookupService, TrainingCenterLookup } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { startOfWeek, toIsoDate, today } from '@core/utils/date.util';
import { FeaturedPromoItemForm } from '../featured-promo-item-form/featured-promo-item-form';
import { FeaturedPromoContent, FeaturedPromoItem } from '../featured-promo-item.model';
import { FeaturedPromoItemService } from '../featured-promo-item.service';
import { CLIPBOARD_KEY, FILTERS_KEY, FeaturedPromoItemList, ListFilters } from './featured-promo-item-list';

describe('FeaturedPromoItemList', () => {
  const centers: TrainingCenterLookup[] = [
    { pkid: 1, name: '台北' },
    { pkid: 2, name: '新竹' },
    { pkid: 54, name: '線上研討會' },
  ];
  const item = (pkid: number, scheduleOn: string, slot: number, promoCode: string): FeaturedPromoItem => ({
    pkid, scheduleOn, trainingCenterPkid: 1, slot, promotionPkid: pkid * 10, promoCode,
    topic: `Topic ${pkid}`, description: `Description ${pkid}`,
  });
  /** Week of Mon 2026-03-16: three slots on Monday, slot 2 on Tuesday, nothing else. */
  const items: FeaturedPromoItem[] = [
    item(1, '2026-03-16', 1, '20251204_SkillTrainAI'),
    item(2, '2026-03-16', 2, '251211_GoogleAI'),
    item(3, '2026-03-16', 3, 'A<b>&Co'),
    item(4, '2026-03-17', 2, '20251215_n8n'),
  ];
  const week = (weekOf: string, trainingCenterPkid: number | null = 1): ListFilters => ({ trainingCenterPkid, weekOf });

  let fixture: ComponentFixture<FeaturedPromoItemList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<FeaturedPromoItemService>;
  let lookups: jasmine.SpyObj<LookupService>;

  async function create(filters: ListFilters | null = week('2026-03-16')): Promise<void> {
    if (filters) sessionStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
    fixture = TestBed.createComponent(FeaturedPromoItemList);
    el = fixture.nativeElement;
    await render();
  }

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const row = (date: string, slot: number) =>
    el.querySelector<HTMLElement>(`[data-testid="slot-row"][data-date="${date}"][data-slot="${slot}"]`)!;
  const cell = (r: HTMLElement, name: string) => r.querySelector(`[data-testid="${name}"]`)?.textContent?.trim() ?? '';
  const button = (r: HTMLElement, testId: string) =>
    r.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`);
  const form = () => fixture.debugElement.query(By.directive(FeaturedPromoItemForm))?.componentInstance as
    FeaturedPromoItemForm | undefined;
  const savedFilters = () => JSON.parse(sessionStorage.getItem(FILTERS_KEY)!) as ListFilters;

  beforeEach(async () => {
    sessionStorage.clear();
    service = jasmine.createSpyObj<FeaturedPromoItemService>('FeaturedPromoItemService',
      ['query', 'create', 'update', 'delete', 'moveUp', 'moveDown']);
    service.query.and.returnValue(of(items));
    service.delete.and.returnValue(of(undefined));
    service.moveUp.and.returnValue(of(undefined));
    service.moveDown.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['trainingCenters', 'promotions']);
    lookups.trainingCenters.and.returnValue(of(centers));
    lookups.promotions.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [FeaturedPromoItemList],
      providers: [
        ...provideTestingDefaults(),
        { provide: FeaturedPromoItemService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();
  });

  afterEach(() => sessionStorage.clear());

  // ---------- Query: tabs + week ----------

  describe('query', () => {
    it('shows a tab per training center and, by default, queries the first center for the current week', async () => {
      await create(null);

      const tabs = Array.from(el.querySelectorAll('p-tab')).map((t) => t.textContent?.trim());
      expect(tabs).toEqual(['台北', '新竹', '線上研討會']);
      expect(service.query).toHaveBeenCalledOnceWith({
        trainingCenterPkid: 1, weekOf: toIsoDate(startOfWeek(today())),
      });
      expect(el.querySelector('h1')?.textContent).toContain('上稿作業 FeaturedPromoItem');
    });

    it('renders Monday–Sunday with three slots per day', async () => {
      await create();

      const headers = Array.from(el.querySelectorAll('.day-header')).map((h) => h.textContent?.trim());
      expect(headers).toEqual(['3/16 (一)', '3/17 (二)', '3/18 (三)', '3/19 (四)', '3/20 (五)', '3/21 (六)', '3/22 (日)']);
      expect(el.querySelectorAll('[data-testid="slot-row"]').length).toBe(21);
      expect(el.querySelector('[data-testid="week-label"]')?.textContent?.trim()).toBe('3/16 – 3/22');
    });

    it('puts each item in its day and slot, showing PromoCode, Topic and Description', async () => {
      await create();

      const r = row('2026-03-17', 2);
      expect(cell(r, 'promo-code')).toBe('20251215_n8n');
      expect(cell(r, 'topic')).toBe('Topic 4');
      expect(cell(r, 'description')).toBe('Description 4');
      expect(cell(row('2026-03-16', 3), 'promo-code')).toBe('A<b>&Co');
      expect(cell(row('2026-03-17', 1), 'promo-code')).toBe('');
    });

    it('filled slots offer Edit / Copy / Delete; empty slots offer Edit / Paste', async () => {
      await create();

      const filled = row('2026-03-16', 1);
      expect(button(filled, 'edit-btn')).not.toBeNull();
      expect(button(filled, 'copy-btn')).not.toBeNull();
      expect(button(filled, 'delete-btn')).not.toBeNull();
      expect(button(filled, 'paste-btn')).toBeNull();

      const empty = row('2026-03-18', 1);
      expect(button(empty, 'edit-btn')).not.toBeNull();
      expect(button(empty, 'paste-btn')).not.toBeNull();
      expect(button(empty, 'copy-btn')).toBeNull();
      expect(button(empty, 'delete-btn')).toBeNull();
    });

    it('restores the training center and week from session storage', async () => {
      await create(week('2026-04-08', 54)); // a Wednesday → week of Mon 04-06

      expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 54, weekOf: '2026-04-06' });
      expect(el.querySelector('[data-testid="week-label"]')?.textContent?.trim()).toBe('4/6 – 4/12');
    });

    it('falls back to the first training center when the saved one no longer exists', async () => {
      await create(week('2026-03-16', 99));

      expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 1, weekOf: '2026-03-16' });
    });

    it('activating a tab filters by that training center and remembers it', async () => {
      await create();
      service.query.calls.reset();

      el.querySelector<HTMLElement>('[data-testid="center-tab-2"]')!.click();
      await render();

      expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 2, weekOf: '2026-03-16' });
      expect(savedFilters()).toEqual(week('2026-03-16', 2));
    });

    it('re-activating the current tab does not re-query', async () => {
      await create();
      service.query.calls.reset();

      el.querySelector<HTMLElement>('[data-testid="center-tab-1"]')!.click();
      await render();

      expect(service.query).not.toHaveBeenCalled();
    });

    it('moves to the previous / next week and remembers it', async () => {
      await create();
      service.query.calls.reset();

      clickPButton(el, 'next-week-btn');
      fixture.detectChanges();
      expect(service.query).toHaveBeenCalledWith({ trainingCenterPkid: 1, weekOf: '2026-03-23' });
      expect(el.querySelector('[data-testid="week-label"]')?.textContent?.trim()).toBe('3/23 – 3/29');
      expect(savedFilters().weekOf).toBe('2026-03-23');

      clickPButton(el, 'prev-week-btn');
      clickPButton(el, 'prev-week-btn');
      fixture.detectChanges();
      expect(service.query).toHaveBeenCalledWith({ trainingCenterPkid: 1, weekOf: '2026-03-09' });
      expect(el.querySelector('.day-header')?.textContent?.trim()).toBe('3/9 (一)');
    });

    it('本週 returns to the current week', async () => {
      await create();
      service.query.calls.reset();

      clickPButton(el, 'this-week-btn');

      expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 1, weekOf: toIsoDate(startOfWeek(today())) });
    });

    describe('when responses arrive out of order', () => {
      const taipei = [item(1, '2026-03-16', 1, 'TAIPEI')];
      const taipeiNextWeek = [item(1, '2026-03-23', 1, 'TAIPEI')];
      const hsinchu = [{ ...item(7, '2026-03-23', 1, 'HSINCHU'), trainingCenterPkid: 2 }];
      let replies: Subject<FeaturedPromoItem[]>[];

      beforeEach(async () => {
        await create();
        replies = [];
        service.query.and.callFake(() => {
          const reply = new Subject<FeaturedPromoItem[]>();
          replies.push(reply);
          return reply;
        });
      });

      const settle = (reply: Subject<FeaturedPromoItem[]>, value: FeaturedPromoItem[]) => {
        reply.next(value);
        reply.complete();
      };

      it("a late answer for the previous tab never replaces the current tab's items", async () => {
        clickPButton(el, 'next-week-btn'); // query #1: tab 1, next week (slow)
        el.querySelector<HTMLElement>('[data-testid="center-tab-2"]')!.click(); // query #2: tab 2 (fast)
        await render();

        settle(replies[1], hsinchu);
        settle(replies[0], taipeiNextWeek);
        await render();

        expect(cell(row('2026-03-23', 1), 'promo-code')).toBe('HSINCHU');
        expect(el.textContent).not.toContain('TAIPEI');
      });

      it('a late answer for the previous week is ignored too', async () => {
        clickPButton(el, 'next-week-btn'); // #1: 3/23
        clickPButton(el, 'prev-week-btn'); // #2: 3/16
        settle(replies[1], [item(9, '2026-03-16', 1, 'THIS_WEEK')]);
        settle(replies[0], [item(8, '2026-03-23', 1, 'NEXT_WEEK')]);
        await render();

        expect(cell(row('2026-03-16', 1), 'promo-code')).toBe('THIS_WEEK');
        expect(el.textContent).not.toContain('NEXT_WEEK');
      });

      it("clears the previous tab's items while the new tab loads, so nothing stale can be edited or deleted", async () => {
        el.querySelector<HTMLElement>('[data-testid="center-tab-2"]')!.click();
        await render();

        expect(el.textContent).not.toContain('20251204_SkillTrainAI');
        expect(button(row('2026-03-16', 1), 'delete-btn')).toBeNull();
      });

      it('a reload of the same tab and week (after save) keeps the grid until the answer arrives', async () => {
        clickPButton(row('2026-03-16', 1), 'edit-btn');
        await render();
        form()!.saved.emit();
        await render();

        expect(cell(row('2026-03-16', 1), 'promo-code')).toBe('20251204_SkillTrainAI');
        settle(replies[0], taipei);
        await render();
        expect(cell(row('2026-03-16', 1), 'promo-code')).toBe('TAIPEI');
      });
    });

    it('does not query when there are no training centers', async () => {
      lookups.trainingCenters.and.returnValue(of([]));
      await create(null);

      expect(service.query).not.toHaveBeenCalled();
      expect(el.textContent).toContain('尚無訓練中心資料');
    });
  });

  // ---------- Slot + / − ----------

  describe('move slot', () => {
    it('「+」 moves the item down one slot (1 → 2) and reloads', async () => {
      await create();
      service.query.calls.reset();

      clickPButton(row('2026-03-16', 1), 'move-down-btn');

      expect(service.moveDown).toHaveBeenCalledOnceWith(1);
      expect(service.query).toHaveBeenCalledTimes(1);
    });

    it('「−」 moves the item up one slot (2 → 1) and reloads', async () => {
      await create();
      service.query.calls.reset();

      clickPButton(row('2026-03-17', 2), 'move-up-btn');

      expect(service.moveUp).toHaveBeenCalledOnceWith(4);
      expect(service.query).toHaveBeenCalledTimes(1);
    });

    it('disables − on slot 1, + on the last slot, and both on empty slots', async () => {
      await create();

      expect(button(row('2026-03-16', 1), 'move-up-btn')!.disabled).toBeTrue();
      expect(button(row('2026-03-16', 1), 'move-down-btn')!.disabled).toBeFalse();
      expect(button(row('2026-03-16', 3), 'move-down-btn')!.disabled).toBeTrue();
      expect(button(row('2026-03-16', 3), 'move-up-btn')!.disabled).toBeFalse();
      expect(button(row('2026-03-18', 2), 'move-up-btn')!.disabled).toBeTrue();
      expect(button(row('2026-03-18', 2), 'move-down-btn')!.disabled).toBeTrue();
    });

    it('still reloads when a move fails, so the grid matches the server', async () => {
      service.moveDown.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
      await create();
      service.query.calls.reset();

      clickPButton(row('2026-03-16', 1), 'move-down-btn');

      expect(service.query).toHaveBeenCalledTimes(1);
    });
  });

  // ---------- Edit / New ----------

  describe('edit', () => {
    it('Edit on a filled slot opens the inline form with the item, in place of that row', async () => {
      await create();

      clickPButton(row('2026-03-16', 2), 'edit-btn');
      fixture.detectChanges();

      const r = row('2026-03-16', 2);
      expect(r.querySelector('app-featured-promo-item-form')).not.toBeNull();
      expect(form()!.item()).toEqual(items[1]);
      expect(form()!.initial()).toBeNull();
      expect(form()!.scheduleOn()).toBe('2026-03-16');
      expect(form()!.slot()).toBe(2);
      expect(form()!.trainingCenterPkid()).toBe(1);
      expect(el.querySelectorAll('app-featured-promo-item-form').length).toBe(1);
    });

    it('Edit on an empty slot opens an empty New form for that day and slot', async () => {
      await create();

      clickPButton(row('2026-03-19', 3), 'edit-btn');
      fixture.detectChanges();

      expect(row('2026-03-19', 3).querySelector('app-featured-promo-item-form')).not.toBeNull();
      expect(form()!.item()).toBeNull();
      expect(form()!.initial()).toBeNull();
      expect(form()!.form.getRawValue()).toEqual({ promotion: null, topic: '', description: '' });
    });

    it('opening another slot closes the first form', async () => {
      await create();

      clickPButton(row('2026-03-16', 1), 'edit-btn');
      fixture.detectChanges();
      clickPButton(row('2026-03-20', 1), 'edit-btn');
      fixture.detectChanges();

      expect(el.querySelectorAll('app-featured-promo-item-form').length).toBe(1);
      expect(form()!.scheduleOn()).toBe('2026-03-20');
    });

    it('Cancel closes the form without reloading', async () => {
      await create();
      clickPButton(row('2026-03-16', 1), 'edit-btn');
      fixture.detectChanges();
      service.query.calls.reset();

      form()!.cancelled.emit();
      fixture.detectChanges();

      expect(el.querySelector('app-featured-promo-item-form')).toBeNull();
      expect(service.query).not.toHaveBeenCalled();
    });

    it('a saved form closes and the week is reloaded', async () => {
      await create();
      clickPButton(row('2026-03-16', 1), 'edit-btn');
      fixture.detectChanges();
      service.query.calls.reset();

      form()!.saved.emit();
      fixture.detectChanges();

      expect(el.querySelector('app-featured-promo-item-form')).toBeNull();
      expect(service.query).toHaveBeenCalledOnceWith({ trainingCenterPkid: 1, weekOf: '2026-03-16' });
    });

    it('changing week closes an open form', async () => {
      await create();
      clickPButton(row('2026-03-16', 1), 'edit-btn');
      fixture.detectChanges();

      clickPButton(el, 'next-week-btn');
      fixture.detectChanges();

      expect(el.querySelector('app-featured-promo-item-form')).toBeNull();
    });
  });

  // ---------- Copy / Paste ----------

  describe('copy / paste', () => {
    it('Paste is disabled until something is copied', async () => {
      await create();
      expect(button(row('2026-03-18', 1), 'paste-btn')!.disabled).toBeTrue();
    });

    it('Copy stores PromoCode / Topic / Description for the session and enables Paste', async () => {
      await create();
      const messages = TestBed.inject(MessageService);
      spyOn(messages, 'add');

      clickPButton(row('2026-03-17', 2), 'copy-btn');
      fixture.detectChanges();

      expect(JSON.parse(sessionStorage.getItem(CLIPBOARD_KEY)!)).toEqual({
        promotionPkid: 40, promoCode: '20251215_n8n', topic: 'Topic 4', description: 'Description 4',
      });
      expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ summary: '已複製', detail: '20251215_n8n' }));
      expect(button(row('2026-03-18', 1), 'paste-btn')!.disabled).toBeFalse();
    });

    it('Paste opens a New form for that slot pre-filled with the copied values', async () => {
      await create();
      clickPButton(row('2026-03-17', 2), 'copy-btn');
      fixture.detectChanges();

      clickPButton(row('2026-03-21', 3), 'paste-btn');
      fixture.detectChanges();

      expect(row('2026-03-21', 3).querySelector('app-featured-promo-item-form')).not.toBeNull();
      expect(form()!.item()).toBeNull();
      expect(form()!.initial()).toEqual({
        promotionPkid: 40, promoCode: '20251215_n8n', topic: 'Topic 4', description: 'Description 4',
      });
      expect(form()!.form.controls.topic.value).toBe('Topic 4');
    });

    it('the clipboard survives navigation (restored from session storage)', async () => {
      const copied: FeaturedPromoContent = { promotionPkid: 5, promoCode: 'P5', topic: 'T5', description: 'D5' };
      sessionStorage.setItem(CLIPBOARD_KEY, JSON.stringify(copied));
      await create();

      clickPButton(row('2026-03-18', 1), 'paste-btn');
      fixture.detectChanges();

      expect(form()!.initial()).toEqual(copied);
    });
  });

  // ---------- Delete ----------

  describe('delete', () => {
    it('deletes after confirmation (message shows pkid + escaped PromoCode) and reloads', async () => {
      await create();
      const confirm = TestBed.inject(ConfirmationService);
      let options: Confirmation | undefined;
      spyOn(confirm, 'confirm').and.callFake((c: Confirmation) => {
        options = c;
        c.accept?.();
        return confirm;
      });
      service.query.calls.reset();

      clickPButton(row('2026-03-16', 3), 'delete-btn');

      expect(options?.message).toContain('<b>3</b>「A&lt;b&gt;&amp;Co」');
      expect(service.delete).toHaveBeenCalledOnceWith(3);
      expect(service.query).toHaveBeenCalledTimes(1);
    });

    it('does not delete when the confirmation is rejected', async () => {
      await create();
      const confirm = TestBed.inject(ConfirmationService);
      spyOn(confirm, 'confirm').and.callFake((c: Confirmation) => {
        c.reject?.();
        return confirm;
      });

      clickPButton(row('2026-03-16', 1), 'delete-btn');

      expect(service.delete).not.toHaveBeenCalled();
    });
  });
});
