import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { CourseGroup } from '../course-group.model';
import { CourseGroupService } from '../course-group.service';
import { CourseGroupDetail } from './course-group-detail';

describe('CourseGroupDetail', () => {
  const group: CourseGroup = { pkid: 3, description: '程式開發 Development' };

  let fixture: ComponentFixture<CourseGroupDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseGroupService>;
  let router: Router;

  const text = (id: string) => el.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();

  async function create(id = '3'): Promise<void> {
    fixture = TestBed.createComponent(CourseGroupDetail);
    fixture.componentRef.setInput('id', id);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<CourseGroupService>('CourseGroupService', ['getById', 'delete']);
    service.getById.and.returnValue(of(group));
    service.delete.and.returnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [CourseGroupDetail],
      providers: [...provideTestingDefaults(), { provide: CourseGroupService, useValue: service }],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the course group by the route id and shows every field', async () => {
    await create('3');

    expect(service.getById).toHaveBeenCalledOnceWith(3);
    expect(text('pkid')).toBe('3');
    expect(text('description')).toBe('程式開發 Development');
    expect(el.querySelector('h1')?.textContent).toContain('課程群組明細');
  });

  it('shows a not-found message when the course group does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('99');

    expect(el.querySelector('[data-testid="not-found"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-btn"]')).toBeNull();
  });

  it('查看課程 opens the course list filtered by this record', async () => {
    await create('3');

    clickPButton(el, 'courses-btn');

    expect(router.navigate).toHaveBeenCalledWith(['/courses'], { queryParams: { courseGroupPkid: 3 } });
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('3');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups', '3', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups']);
  });

  it('deletes after confirmation (message shows pkid + escaped description) and returns to the list', async () => {
    service.getById.and.returnValue(of({ pkid: 3, description: 'A<b>&Co' }));
    await create('3');
    let options: Confirmation | undefined;
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      options = c;
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(options?.message).toContain('<b>3</b>「A&lt;b&gt;&amp;Co」');
    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(router.navigate).toHaveBeenCalledWith(['/course-groups']);
  });

  it('stays on the page when the API refuses the delete (still in use)', async () => {
    service.delete.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    await create('3');
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
