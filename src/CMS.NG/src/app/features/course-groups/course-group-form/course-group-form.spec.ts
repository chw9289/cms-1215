import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';
import { CourseGroupForm } from './course-group-form';

describe('CourseGroupForm', () => {
  const existing: CourseGroup = { pkid: 2, description: '資訊安全 Security' };

  let fixture: ComponentFixture<CourseGroupForm>;
  let component: CourseGroupForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseGroupService>;
  let router: Router;

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(CourseGroupForm);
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

  beforeEach(async () => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) => of({ ...r, pkid: 4 }));
    service.update.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [CourseGroupForm],
      providers: [...provideTestingDefaults(), { provide: CourseGroupService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, does not load, starts blank with no pkid field', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增課程群組');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.getRawValue()).toEqual({ description: '' });
      expect(el.querySelector('#pkid')).toBeNull();
    });

    it('does not submit an empty form and shows the required error', () => {
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="description-error"]')).not.toBeNull();
    });

    it('rejects whitespace-only text', () => {
      type('#description', '   ');
      clickPButton(el, 'save-btn');

      expect(component.form.controls.description.hasError('required')).toBeTrue();
      expect(service.create).not.toHaveBeenCalled();
    });

    it('enforces the column length (100)', () => {
      const c = component.form.controls.description;
      c.setValue('x'.repeat(101));
      expect(c.hasError('maxlength')).toBeTrue();
      c.setValue('x'.repeat(100));
      expect(c.valid).toBeTrue();
    });

    it('creates with a trimmed payload and opens the new detail page', () => {
      type('#description', '  資料科學 Data ');

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({ pkid: 0, description: '資料科學 Data' });
      expect(router.navigate).toHaveBeenCalledWith(['/course-groups', 4]);
    });

    it('stays on the page when the API rejects the create', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
      type('#description', '資料科學 Data');

      clickPButton(el, 'save-btn');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel returns to the list', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/course-groups']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('2'));

    it('loads the course group into the form and shows the read-only pkid', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯課程群組');
      expect(service.getById).toHaveBeenCalledOnceWith(2);
      expect(component.form.getRawValue()).toEqual({ description: '資訊安全 Security' });
      const pkid = el.querySelector<HTMLInputElement>('#pkid')!;
      expect(pkid.value).toBe('2');
      expect(pkid.disabled).toBeTrue();
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#description', ' 網路安全 Cyber Security ');

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({ pkid: 2, description: '網路安全 Cyber Security' });
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/course-groups', 2]);
    });

    it('does not update when the description is cleared', () => {
      type('#description', '');
      clickPButton(el, 'save-btn');
      expect(service.update).not.toHaveBeenCalled();
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/course-groups', '2']);
    });
  });
});
