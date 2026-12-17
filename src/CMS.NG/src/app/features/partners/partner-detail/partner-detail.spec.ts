import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { Partner } from '../partner.model';
import { PartnerService } from '../partner.service';
import { PartnerDetail } from './partner-detail';

describe('PartnerDetail', () => {
  const partner: Partner = {
    pkid: 3, name: 'Amazon Web Services', appKey: 'AWS', nameOnPartnerMenu: 'AWS 雲端課程',
    nameOnCourseDetailPage: 'AWS', displayOrder: 20, imageFilename: 'aws.svg',
  };

  let fixture: ComponentFixture<PartnerDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PartnerService>;
  let router: Router;

  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  async function create(id = '3'): Promise<void> {
    fixture = TestBed.createComponent(PartnerDetail);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function acceptConfirm(): void {
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<PartnerService>('PartnerService', ['getById', 'delete']);
    service.getById.and.returnValue(of(partner));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PartnerDetail],
      providers: [...provideTestingDefaults(), { provide: PartnerService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the partner by the route id and shows every field', async () => {
    await create('3');

    expect(service.getById).toHaveBeenCalledOnceWith(3);
    expect(text('pkid')).toBe('3');
    expect(text('name')).toBe('Amazon Web Services');
    expect(text('appKey')).toBe('AWS');
    expect(text('nameOnPartnerMenu')).toBe('AWS 雲端課程');
    expect(text('nameOnCourseDetailPage')).toBe('AWS');
    expect(text('displayOrder')).toBe('20');
    expect(text('imageFilename')).toBe('aws.svg');
  });

  it('shows a dash when there is no image file name', async () => {
    service.getById.and.returnValue(of({ ...partner, imageFilename: null }));
    await create();
    expect(text('imageFilename')).toBe('—');
  });

  it('shows a not-found message when the partner does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('99');

    expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-btn"]')).toBeNull();
  });

  it('查看課程 opens the course list filtered by this record', async () => {
    await create('3');

    clickPButton(el, 'courses-btn');

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { partnerPkid: 3 } });
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('3');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/partners', '3', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/partners']);
  });

  it('deletes after confirmation and returns to the list', async () => {
    await create('3');
    let options: Confirmation | undefined;
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      options = c;
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(options?.message).toContain('<b>3</b>「Amazon Web Services」');
    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(router.navigate).toHaveBeenCalledWith(['/partners']);
  });

  it('stays on the page when the API refuses the delete (still in use)', async () => {
    service.delete.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    await create('3');
    acceptConfirm();

    clickPButton(el, 'delete-btn');

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
