import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { addYears, toIsoDate, today } from '@core/utils/date.util';
import { CourseRequest } from '../course.model';
import { CourseService } from '../course.service';
import { sampleCourse } from '../course.testing';
import { CourseForm } from './course-form';

describe('CourseForm', () => {
  const existing = sampleCourse({ pkid: 2, target: null, note: null });

  let fixture: ComponentFixture<CourseForm>;
  let component: CourseForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  const controls = () => component.form.controls;
  const iso = (d: Date | null) => (d ? toIsoDate(d) : null);

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(CourseForm);
    component = fixture.componentInstance;
    if (id !== undefined) fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function type(selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function fillValid(): void {
    type('#title', '  Kubernetes 管理 ');
    type('#courseId', ' CKA ');
    type('#prodCourseId', ' LFCKA ');
    type('#friendlyUrl', ' cka ');
    controls().displayOrder.setValue(30);
    controls().partnerPkid.setValue(1);
    controls().publishStatusPkid.setValue(2);
    controls().scheduleOn.setValue(new Date(2027, 0, 15));
    controls().hour.setValue(21);
    controls().listPrice.setValue(36000);
    controls().learningCredit.setValue(3.5);
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<CourseService>('CourseService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) => of({ ...sampleCourse(), ...r, pkid: 4 }));
    service.update.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService',
      ['partners', 'courseGroups', 'publishStatuses', 'certifications', 'jobCategories']);
    lookups.partners.and.returnValue(of([{ pkid: 1, name: 'Microsoft' }]));
    lookups.courseGroups.and.returnValue(of([{ pkid: 5, description: '雲端運算 Cloud' }]));
    lookups.publishStatuses.and.returnValue(of([{ pkid: 2, description: '已發布' }]));
    lookups.certifications.and.returnValue(of([{ pkid: 1, title: 'Azure Fundamentals', partnerName: 'Microsoft' }]));
    lookups.jobCategories.and.returnValue(of([{ pkid: 1, description: '雲端工程' }, { pkid: 2, description: '系統管理' }]));

    await TestBed.configureTestingModule({
      imports: [CourseForm],
      providers: [
        ...provideTestingDefaults(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('action toolbar', () => {
    for (const [mode, id] of [['add', undefined], ['edit', '2']] as const) {
      it(`is pinned (sticky, above the fields) with Save and Cancel in ${mode} mode`, async () => {
        await create(id);

        const toolbar = el.querySelector<HTMLElement>('[data-testid="form-toolbar"]')!;
        expect(toolbar).withContext('toolbar').not.toBeNull();
        expect(toolbar).toBe(el.querySelector('form')!.firstElementChild as HTMLElement);

        const style = getComputedStyle(toolbar);
        expect(style.position).toBe('sticky');
        expect(style.top).toBe('0px');
        expect(Number(style.zIndex)).toBeGreaterThan(0);

        expect(toolbar.querySelector('[data-testid="save-btn"]')).withContext('save').not.toBeNull();
        expect(toolbar.querySelector('[data-testid="cancel-btn"]')).withContext('cancel').not.toBeNull();
      });
    }
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, loads every lookup but no course, and has no pkid field', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增課程');
      expect(service.getById).not.toHaveBeenCalled();
      for (const name of ['partners', 'courseGroups', 'publishStatuses', 'certifications', 'jobCategories'] as const) {
        expect(lookups[name]).withContext(name).toHaveBeenCalledTimes(1);
      }
      expect(el.querySelector('#pkid')).toBeNull();
      expect(component['certificationOptions']()).toEqual([{ pkid: 1, label: 'Azure Fundamentals（Microsoft）' }]);
    });

    it('starts with defaults: today → today + 10 years, zeros, unchecked, empty relations', () => {
      const v = component.form.getRawValue();
      expect(iso(v.scheduleOn)).toBe(toIsoDate(today()));
      expect(iso(v.scheduleOff)).toBe(toIsoDate(addYears(today(), 10)));
      expect([v.displayOrder, v.hour, v.listPrice, v.learningCredit]).toEqual([0, 0, 0, 0]);
      expect(v.canRepeat).toBeFalse();
      expect(v.partnerPkid).toBeNull();
      expect(v.courseGroupPkid).toBeNull();
      expect(v.certificationPkids).toEqual([]);
      expect(v.jobCategoryPkids).toEqual([]);
    });

    it('sets ScheduleOff to ScheduleOn + 10 years while ScheduleOff is untouched', () => {
      controls().scheduleOn.setValue(new Date(2027, 0, 15));
      expect(iso(controls().scheduleOff.value)).toBe('2037-01-15');

      controls().scheduleOn.setValue(new Date(2024, 1, 29));
      expect(iso(controls().scheduleOff.value)).toBe('2034-02-28');
    });

    it('stops auto-defaulting once the user has edited ScheduleOff', () => {
      controls().scheduleOff.setValue(new Date(2030, 5, 30));
      controls().scheduleOff.markAsDirty();

      controls().scheduleOn.setValue(new Date(2027, 0, 15));

      expect(iso(controls().scheduleOff.value)).toBe('2030-06-30');
    });

    it('does not submit an empty form and shows every required error', () => {
      controls().displayOrder.setValue(null);
      controls().scheduleOn.setValue(null);
      controls().scheduleOff.setValue(null);
      controls().hour.setValue(null);
      controls().listPrice.setValue(null);
      controls().learningCredit.setValue(null);
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      for (const f of ['title', 'courseId', 'prodCourseId', 'friendlyUrl', 'displayOrder', 'partnerPkid',
        'publishStatusPkid', 'scheduleOn', 'scheduleOff', 'hour', 'listPrice', 'learningCredit']) {
        expect(el.querySelector(`[data-testid="${f}-error"]`)).withContext(f).not.toBeNull();
      }
      for (const f of ['officialTitle', 'objective', 'note']) {
        expect(el.querySelector(`[data-testid="${f}-error"]`)).withContext(f).toBeNull(); // optional
      }
    });

    it('rejects whitespace-only required text', () => {
      for (const name of ['title', 'courseId', 'prodCourseId', 'friendlyUrl'] as const) {
        const c = controls()[name];
        c.setValue('   ');
        expect(c.hasError('required')).withContext(name).toBeTrue();
      }
    });

    it('enforces the column lengths', () => {
      const cases: [keyof typeof component.form.controls, number][] = [
        ['title', 200], ['officialTitle', 300], ['courseId', 50], ['prodCourseId', 50], ['friendlyUrl', 100],
        ['material', 500], ['objective', 4000], ['target', 500], ['prerequisites', 4000], ['note', 4000], ['otherInfo', 4000],
      ];
      for (const [name, max] of cases) {
        const c = controls()[name];
        c.setValue('x'.repeat(max + 1) as never);
        expect(c.hasError('maxlength')).withContext(name).toBeTrue();
        c.setValue('x'.repeat(max) as never);
        expect(c.valid).withContext(name).toBeTrue();
      }
      controls().outline.setValue('x'.repeat(10_000));
      expect(controls().outline.valid).toBeTrue(); // nvarchar(max)
    });

    it('enforces numeric ranges', () => {
      const cases: [ 'hour' | 'listPrice' | 'learningCredit', number, number][] = [
        ['hour', -1, 32768], ['listPrice', -1, 1_000_000_000], ['learningCredit', -0.1, 100_000_000],
      ];
      for (const [name, low, high] of cases) {
        const c = controls()[name];
        c.setValue(low);
        expect(c.hasError('min')).withContext(name).toBeTrue();
        c.setValue(high);
        expect(c.hasError('max')).withContext(name).toBeTrue();
        c.setValue(0);
        expect(c.valid).withContext(name).toBeTrue();
      }
    });

    it('rejects a ScheduleOff before ScheduleOn and shows the error', () => {
      fillValid();
      controls().scheduleOff.setValue(new Date(2027, 0, 14));
      controls().scheduleOff.markAsDirty();
      fixture.detectChanges();

      expect(component.form.hasError('scheduleOrder')).toBeTrue();
      expect(el.querySelector('[data-testid="scheduleOrder-error"]')).not.toBeNull();
      clickPButton(el, 'save-btn');
      expect(service.create).not.toHaveBeenCalled();

      controls().scheduleOff.setValue(new Date(2027, 0, 15)); // same day is fine
      expect(component.form.valid).toBeTrue();
    });

    it('creates with a trimmed payload (blank optionals → null, ISO dates, relations) and opens the new detail page', () => {
      fillValid();
      type('#officialTitle', '   ');
      type('#objective', '  管理叢集\n部署應用  ');
      type('#note', ' \n ');
      controls().courseGroupPkid.setValue(5);
      controls().canRepeat.setValue(true);
      controls().certificationPkids.setValue([1]);
      controls().jobCategoryPkids.setValue([2, 1]);

      clickPButton(el, 'save-btn');

      const expected: CourseRequest = {
        pkid: 0, title: 'Kubernetes 管理', officialTitle: null, courseId: 'CKA', prodCourseId: 'LFCKA',
        friendlyUrl: 'cka', displayOrder: 30, partnerPkid: 1, courseGroupPkid: 5, publishStatusPkid: 2,
        scheduleOn: '2027-01-15', scheduleOff: '2037-01-15', hour: 21, listPrice: 36000, learningCredit: 3.5,
        canRepeat: true, material: null, objective: '管理叢集\n部署應用', target: null, prerequisites: null,
        outline: null, towardCertOrExam: null, note: null, otherInfo: null,
        certificationPkids: [1], jobCategoryPkids: [2, 1],
      };
      expect(service.create).toHaveBeenCalledOnceWith(expected);
      expect(router.navigate).toHaveBeenCalledWith(['/courses', 4]);
    });

    it('stays on the page when the API rejects the create', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
      fillValid();

      clickPButton(el, 'save-btn');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel returns to the list', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/courses']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('2'));

    it('loads the course into the form (ISO → Date, null → empty) and shows the read-only pkid', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯課程');
      expect(service.getById).toHaveBeenCalledOnceWith(2);

      const v = component.form.getRawValue();
      expect(v.title).toBe('Azure 雲端基礎');
      expect(v.courseId).toBe('AZ-900');
      expect(v.partnerPkid).toBe(1);
      expect(v.courseGroupPkid).toBe(5);
      expect(v.publishStatusPkid).toBe(2);
      expect(iso(v.scheduleOn)).toBe('2026-01-01');
      expect(iso(v.scheduleOff)).toBe('2036-01-01'); // stored value, not re-derived
      expect(v.learningCredit).toBe(1.5);
      expect(v.canRepeat).toBeTrue();
      expect(v.target).toBe('');
      expect(v.outline).toBe('1. 雲端概念\n2. Azure 架構');
      expect(v.certificationPkids).toEqual([1]);
      expect(v.jobCategoryPkids).toEqual([2, 1]);

      const pkid = el.querySelector<HTMLInputElement>('#pkid')!;
      expect(pkid.value).toBe('2');
      expect(pkid.disabled).toBeTrue();
    });

    it('does not overwrite the stored ScheduleOff when ScheduleOn changes', () => {
      controls().scheduleOn.setValue(new Date(2026, 5, 1));
      expect(iso(controls().scheduleOff.value)).toBe('2036-01-01');
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#title', ' Azure 基礎 ');
      controls().courseGroupPkid.setValue(null);
      controls().jobCategoryPkids.setValue([]);

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        pkid: 2, title: 'Azure 基礎', courseGroupPkid: null, scheduleOn: '2026-01-01', scheduleOff: '2036-01-01',
        objective: '了解雲端概念', target: null, jobCategoryPkids: [], certificationPkids: [1],
      }));
      expect(service.update.calls.mostRecent().args[0]).not.toEqual(jasmine.objectContaining({ partner: jasmine.anything() }));
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/courses', 2]);
    });

    it('does not update when a required field is cleared', () => {
      type('#courseId', '');
      clickPButton(el, 'save-btn');
      expect(service.update).not.toHaveBeenCalled();
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/courses', '2']);
    });
  });
});
