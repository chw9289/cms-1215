import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';
import { PartnerForm } from './partner-form';

describe('PartnerForm', () => {
  const existing: Partner = {
    pkid: 2, name: 'Cisco', appKey: 'CISCO', nameOnPartnerMenu: '思科課程',
    nameOnCourseDetailPage: '思科', displayOrder: 10, imageFilename: null,
  };

  let fixture: ComponentFixture<PartnerForm>;
  let component: PartnerForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PartnerService>;
  let router: Router;

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(PartnerForm);
    component = fixture.componentInstance;
    if (id !== undefined) fixture.componentRef.setInput('id', id);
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

  function fillValid(): void {
    type('#name', '  Oracle ');
    type('#appKey', ' ORA ');
    type('#nameOnPartnerMenu', ' 甲骨文課程 ');
    type('#nameOnCourseDetailPage', ' 甲骨文 ');
    component.form.controls.displayOrder.setValue(30);
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) => of({ ...r, pkid: 4 }));
    service.update.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PartnerForm],
      providers: [...provideTestingDefaults(), { provide: PartnerService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, does not load, starts blank with displayOrder 0 and no pkid field', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增合作廠商');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.getRawValue()).toEqual({
        name: '', appKey: '', nameOnPartnerMenu: '', nameOnCourseDetailPage: '', displayOrder: 0, imageFilename: '',
      });
      expect(el.querySelector('#pkid')).toBeNull();
    });

    it('does not submit an empty form and shows every required error', () => {
      component.form.controls.displayOrder.setValue(null);
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      for (const f of ['name', 'appKey', 'nameOnPartnerMenu', 'nameOnCourseDetailPage', 'displayOrder']) {
        expect(el.querySelector(`[data-testid="${f}-error"]`)).withContext(f).not.toBeNull();
      }
      expect(el.querySelector('[data-testid="imageFilename-error"]')).toBeNull(); // optional
    });

    it('rejects whitespace-only required text', () => {
      const c = component.form.controls.name;
      c.setValue('   ');
      expect(c.hasError('required')).toBeTrue();
    });

    it('enforces the column lengths', () => {
      const cases: [keyof typeof component.form.controls, number][] = [
        ['name', 50], ['appKey', 10], ['nameOnPartnerMenu', 200], ['nameOnCourseDetailPage', 50], ['imageFilename', 50],
      ];
      for (const [name, max] of cases) {
        const c = component.form.controls[name];
        c.setValue('x'.repeat(max + 1) as never);
        expect(c.hasError('maxlength')).withContext(name).toBeTrue();
        c.setValue('x'.repeat(max) as never);
        expect(c.valid).withContext(name).toBeTrue();
      }
    });

    it('creates with a trimmed payload (blank image → null) and opens the new detail page', () => {
      fillValid();
      type('#imageFilename', '   ');

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 0, name: 'Oracle', appKey: 'ORA', nameOnPartnerMenu: '甲骨文課程',
        nameOnCourseDetailPage: '甲骨文', displayOrder: 30, imageFilename: null,
      });
      expect(router.navigate).toHaveBeenCalledWith(['/partners', 4]);
    });

    it('sends a trimmed image file name when given', () => {
      fillValid();
      type('#imageFilename', ' oracle.png ');

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith(jasmine.objectContaining({ imageFilename: 'oracle.png' }));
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
      expect(router.navigate).toHaveBeenCalledWith(['/partners']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('2'));

    it('loads the partner into the form (null image → empty) and shows the read-only pkid', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯合作廠商');
      expect(service.getById).toHaveBeenCalledOnceWith(2);
      expect(component.form.getRawValue()).toEqual({
        name: 'Cisco', appKey: 'CISCO', nameOnPartnerMenu: '思科課程',
        nameOnCourseDetailPage: '思科', displayOrder: 10, imageFilename: '',
      });
      const pkid = el.querySelector<HTMLInputElement>('#pkid')!;
      expect(pkid.value).toBe('2');
      expect(pkid.disabled).toBeTrue();
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#name', ' Cisco Systems ');
      type('#imageFilename', 'cisco.png');

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 2, name: 'Cisco Systems', appKey: 'CISCO', nameOnPartnerMenu: '思科課程',
        nameOnCourseDetailPage: '思科', displayOrder: 10, imageFilename: 'cisco.png',
      });
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/partners', 2]);
    });

    it('does not update when a required field is cleared', () => {
      type('#appKey', '');
      clickPButton(el, 'save-btn');
      expect(service.update).not.toHaveBeenCalled();
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/partners', '2']);
    });
  });
});
