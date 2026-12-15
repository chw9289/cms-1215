import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { LookupService } from '@core/services/lookup.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { CourseService } from '../course.service';
import { sampleCourse } from '../course.testing';
import { CourseDetail } from './course-detail';

describe('CourseDetail', () => {
  const course = sampleCourse({ pkid: 3 });

  let fixture: ComponentFixture<CourseDetail>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<CourseService>;
  let lookups: jasmine.SpyObj<LookupService>;
  let router: Router;

  const node = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const text = (id: string) => node(id)?.textContent?.trim();
  const chips = (id: string) => Array.from(node(id)?.querySelectorAll('.chip') ?? []).map((c) => c.textContent?.trim());

  async function create(id = '3'): Promise<void> {
    fixture = TestBed.createComponent(CourseDetail);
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
    service = jasmine.createSpyObj<CourseService>('CourseService', ['getById', 'delete']);
    service.getById.and.returnValue(of(course));
    service.delete.and.returnValue(of(undefined));
    lookups = jasmine.createSpyObj<LookupService>('LookupService', ['certifications', 'jobCategories']);
    lookups.certifications.and.returnValue(of([
      { pkid: 1, title: 'Azure Fundamentals', partnerName: 'Microsoft' },
      { pkid: 2, title: 'CCNA', partnerName: 'Cisco' },
    ]));
    lookups.jobCategories.and.returnValue(of([
      { pkid: 1, description: '雲端工程' },
      { pkid: 2, description: '系統管理' },
    ]));

    await TestBed.configureTestingModule({
      imports: [CourseDetail],
      providers: [
        ...provideTestingDefaults(),
        { provide: CourseService, useValue: service },
        { provide: LookupService, useValue: lookups },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
  });

  it('loads the course by the route id and shows every scalar field', async () => {
    await create('3');

    expect(service.getById).toHaveBeenCalledOnceWith(3);
    expect(text('pkid')).toBe('3');
    expect(text('title')).toBe('Azure 雲端基礎');
    expect(text('officialTitle')).toBe('Microsoft Azure Fundamentals');
    expect(text('courseId')).toBe('AZ-900');
    expect(text('prodCourseId')).toBe('MSAZ900');
    expect(text('friendlyUrl')).toBe('az-900');
    expect(text('displayOrder')).toBe('10');
    expect(text('scheduleOn')).toBe('2026-01-01');
    expect(text('scheduleOff')).toBe('2036-01-01');
    expect(text('hour')).toBe('7');
    expect(text('listPrice')).toBe('9,000');
    expect(text('learningCredit')).toBe('1.5');
    expect(text('canRepeat')).toBe('是');
  });

  it('shows the FK labels as links to their detail pages', async () => {
    await create();

    const href = (id: string) => node(id)?.querySelector('a')?.getAttribute('href');
    expect(text('partner')).toBe('Microsoft');
    expect(href('partner')).toBe('/partners/1');
    expect(text('courseGroup')).toBe('雲端運算 Cloud');
    expect(href('courseGroup')).toBe('/course-groups/5');
    expect(text('publishStatus')).toBe('已發布');
    expect(href('publishStatus')).toBe('/publish-statuses/2');
  });

  it('shows dashes for empty optional values and keeps line breaks in long text', async () => {
    service.getById.and.returnValue(of({
      ...course, officialTitle: null, courseGroupPkid: null, courseGroup: null, canRepeat: false,
      certificationPkids: [], jobCategoryPkids: [],
    }));
    await create();

    expect(text('officialTitle')).toBe('—');
    expect(text('courseGroup')).toBe('—');
    expect(node('courseGroup')?.querySelector('a')).toBeNull();
    expect(text('canRepeat')).toBe('否');
    expect(text('target')).toBe('—');
    expect(text('certifications')).toBe('—');
    expect(text('jobCategories')).toBe('—');
    expect(node('outline')?.querySelector('.long-text')?.textContent).toBe('1. 雲端概念\n2. Azure 架構');
    expect(text('objective')).toBe('了解雲端概念');
  });

  it('shows N-N relations as labelled chips (unknown ids fall back to #pkid)', async () => {
    service.getById.and.returnValue(of({ ...course, certificationPkids: [1, 9], jobCategoryPkids: [2, 1] }));
    await create();

    expect(lookups.certifications).toHaveBeenCalledTimes(1);
    expect(chips('certifications')).toEqual(['Azure Fundamentals（Microsoft）', '#9']);
    expect(chips('jobCategories')).toEqual(['系統管理', '雲端工程']);
  });

  it('still shows the course when a lookup fails', async () => {
    lookups.jobCategories.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await create();

    expect(text('title')).toBe('Azure 雲端基礎');
    expect(chips('jobCategories')).toEqual(['#2', '#1']);
  });

  it('shows a not-found message when the course does not exist', async () => {
    service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    await create('99');

    expect(node('not-found')).not.toBeNull();
    expect(node('edit-btn')).toBeNull();
    expect(node('delete-btn')).toBeNull();
  });

  it('navigates back to the list and to the edit page', async () => {
    await create('3');

    clickPButton(el, 'edit-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/courses', '3', 'edit']);

    clickPButton(el, 'back-btn');
    expect(router.navigate).toHaveBeenCalledWith(['/courses']);
  });

  it('deletes after confirmation and returns to the list', async () => {
    service.getById.and.returnValue(of({ ...course, title: 'A<b>&Co' }));
    await create('3');
    let options: Confirmation | undefined;
    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      options = c;
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    clickPButton(el, 'delete-btn');

    expect(options?.message).toContain('<b>3</b>「AZ-900 A&lt;b&gt;&amp;Co」');
    expect(service.delete).toHaveBeenCalledOnceWith(3);
    expect(router.navigate).toHaveBeenCalledWith(['/courses']);
  });

  it('stays on the page when the API refuses the delete (still in use)', async () => {
    service.delete.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    await create('3');
    acceptConfirm();

    clickPButton(el, 'delete-btn');

    expect(router.navigate).not.toHaveBeenCalled();
  });
});
