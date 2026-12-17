import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { PublishStatus } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';
import { PublishStatusForm } from './publish-status-form';

describe('PublishStatusForm', () => {
  const existing: PublishStatus = { pkid: 2, description: '已發布', isDraft: false, isPublished: true, isDiscontinued: false };

  let fixture: ComponentFixture<PublishStatusForm>;
  let component: PublishStatusForm;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PublishStatusService>;
  let router: Router;

  async function create(id?: string): Promise<void> {
    fixture = TestBed.createComponent(PublishStatusForm);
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
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['getById', 'create', 'update']);
    service.getById.and.returnValue(of(existing));
    service.create.and.callFake((r) => of({ ...r }));
    service.update.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PublishStatusForm],
      providers: [...provideTestingDefaults(), { provide: PublishStatusService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  describe('add mode', () => {
    beforeEach(() => create());

    it('shows the add title, does not load, starts blank with flags off and pkid editable', () => {
      expect(el.querySelector('h1')?.textContent).toContain('新增發布狀態');
      expect(service.getById).not.toHaveBeenCalled();
      expect(component.form.getRawValue()).toEqual({
        pkid: null, description: '', isDraft: false, isPublished: false, isDiscontinued: false,
      });
      expect(component.form.controls.pkid.enabled).toBeTrue();
    });

    it('does not submit an empty form and shows required errors', () => {
      clickPButton(el, 'save-btn');
      fixture.detectChanges();

      expect(service.create).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="pkid-error"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="description-error"]')).not.toBeNull();
    });

    it('enforces the tinyint range on pkid', () => {
      const pkid = component.form.controls.pkid;
      pkid.setValue(256);
      expect(pkid.hasError('max')).toBeTrue();
      pkid.setValue(-1);
      expect(pkid.hasError('min')).toBeTrue();
      pkid.setValue(0);
      expect(pkid.valid).toBeTrue();
    });

    it('rejects a whitespace-only or too-long description', () => {
      const d = component.form.controls.description;
      d.setValue('   ');
      expect(d.hasError('required')).toBeTrue();
      d.setValue('x'.repeat(51));
      expect(d.hasError('maxlength')).toBeTrue();
    });

    it('creates with the user-supplied pkid and a trimmed payload, then opens the detail page', () => {
      component.form.controls.pkid.setValue(10);
      type('#description', '  待審核 ');
      component.form.controls.isDraft.setValue(true);

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith({
        pkid: 10, description: '待審核', isDraft: true, isPublished: false, isDiscontinued: false,
      });
      expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', 10]);
    });

    it('allows pkid 0', () => {
      component.form.patchValue({ pkid: 0, description: '未設定' });

      clickPButton(el, 'save-btn');

      expect(service.create).toHaveBeenCalledOnceWith(jasmine.objectContaining({ pkid: 0 }));
      expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', 0]);
    });

    it('stays on the page when the API rejects the create (duplicate pkid)', () => {
      service.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      component.form.patchValue({ pkid: 1, description: 'Dup' });

      clickPButton(el, 'save-btn');

      expect(router.navigate).not.toHaveBeenCalled();
      expect(component['saving']()).toBeFalse();
    });

    it('cancel returns to the list', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses']);
    });
  });

  describe('edit mode', () => {
    beforeEach(() => create('2'));

    it('loads the status into the form and locks pkid', () => {
      expect(el.querySelector('h1')?.textContent).toContain('編輯發布狀態');
      expect(service.getById).toHaveBeenCalledOnceWith(2);
      expect(component.form.getRawValue()).toEqual({
        pkid: 2, description: '已發布', isDraft: false, isPublished: true, isDiscontinued: false,
      });
      expect(component.form.controls.pkid.disabled).toBeTrue();
      expect(el.querySelector<HTMLInputElement>('#pkid')!.disabled).toBeTrue();
    });

    it('updates with pkid in the body and opens the detail page', () => {
      type('#description', ' 上架中 ');
      component.form.controls.isDiscontinued.setValue(true);

      clickPButton(el, 'save-btn');

      expect(service.update).toHaveBeenCalledOnceWith({
        pkid: 2, description: '上架中', isDraft: false, isPublished: true, isDiscontinued: true,
      });
      expect(service.create).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', 2]);
    });

    it('does not update when the description is cleared', () => {
      type('#description', '');
      clickPButton(el, 'save-btn');
      expect(service.update).not.toHaveBeenCalled();
    });

    it('cancel returns to the detail page', () => {
      clickPButton(el, 'cancel-btn');
      expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', '2']);
    });
  });

  it('edit mode works for pkid 0', async () => {
    service.getById.and.returnValue(of({ ...existing, pkid: 0 }));
    await create('0');

    expect(component['isEdit']()).toBeTrue();
    expect(service.getById).toHaveBeenCalledOnceWith(0);
    expect(component.form.controls.pkid.disabled).toBeTrue();
  });
});
