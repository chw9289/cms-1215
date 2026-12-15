import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { PublishStatus } from '../publish-status.model';
import { PublishStatusService } from '../publish-status.service';
import { PublishStatusDetail } from './publish-status-detail';

describe('PublishStatusDetail', () => {
  const status: PublishStatus = { pkid: 3, description: '已下架', isDraft: false, isPublished: false, isDiscontinued: true };

  let fixture: ComponentFixture<PublishStatusDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<PublishStatusService>;
  let router: Router;

  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  async function create(id = '3'): Promise<void> {
    fixture = TestBed.createComponent(PublishStatusDetail);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<PublishStatusService>('PublishStatusService', ['getById', 'delete']);
    service.getById.and.returnValue(of(status));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [PublishStatusDetail],
      providers: [...provideTestingDefaults(), { provide: PublishStatusService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the status by the route id and shows its fields', async () => {
    await create('3');

    expect(service.getById).toHaveBeenCalledOnceWith(3);
    expect(text('pkid')).toBe('3');
    expect(text('description')).toBe('已下架');
    expect(text('isDraft')).toBe('否');
    expect(text('isPublished')).toBe('否');
    expect(text('isDiscontinued')).toBe('是');
  });

  it('loads pkid 0', async () => {
    service.getById.and.returnValue(of({ ...status, pkid: 0 }));
    await create('0');

    expect(service.getById).toHaveBeenCalledOnceWith(0);
    expect(text('pkid')).toBe('0');
  });

  it('shows a not-found message when the status does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('99');

    expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-btn"]')).toBeNull();
  });

  it('查看課程 opens the course list filtered by this record', async () => {
    await create('3');

    clickPButton(el, 'courses-btn');

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { publishStatusPkid: 3 } });
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('3');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses', '3', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses']);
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

    expect(options?.message).toContain('<b>3</b>「已下架」');
    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(router.navigate).toHaveBeenCalledWith(['/publish-statuses']);
  });

  it('stays on the page when the API refuses the delete (still in use)', async () => {
    service.delete.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    await create('3');
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
