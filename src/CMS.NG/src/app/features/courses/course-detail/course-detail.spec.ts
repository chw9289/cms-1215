import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { LookupService } from '@core/services/lookup.service';
import { loadImage, referenceQrDataUrl } from '@core/testing/qr-testing';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { CourseService } from '../course.service';
import { sampleCourse } from '../course.testing';
import { CourseDetail, courseShowUrl } from './course-detail';

/**
 * Shared example links for the public course page. The same list, character for character, is in
 * src/CMS.API.Tests/Courses/CourseLinkTests.cs (Examples): change both together.
 */
const COURSE_LINK_EXAMPLES: [pkid: number, courseId: string, url: string][] = [
  [3, 'AZ-900', 'https://www.uuu.com.tw/Course/Show/3/AZ-900'],
  [7, 'C# 101/A', 'https://www.uuu.com.tw/Course/Show/7/C%23%20101%2FA'],
  [12, "A!'(B)*", "https://www.uuu.com.tw/Course/Show/12/A!'(B)*"],
  [15, '雲端-1+2&3', 'https://www.uuu.com.tw/Course/Show/15/%E9%9B%B2%E7%AB%AF-1%2B2%263'],
];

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
    service = jasmine.createSpyObj<CourseService>('CourseService', ['getById', 'delete', 'downloadPdf']);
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

  describe('QR code (基本資料)', () => {
    const qrCard = () => node('qr')?.closest('section')?.querySelector('h2')?.textContent?.trim();
    const canvasUrl = () => el.querySelector<HTMLCanvasElement>('[data-testid="qr-canvas"]')!.toDataURL('image/png');

    it('builds the public course URL from pkid and CourseId (the same links as the API)', () => {
      for (const [pkid, courseId, url] of COURSE_LINK_EXAMPLES) {
        expect(courseShowUrl({ pkid, courseId })).toBe(url);
      }
    });

    it('encodes the course URL and is placed in the 基本資料 card', async () => {
      await create('3');

      const expected = 'https://www.uuu.com.tw/Course/Show/3/AZ-900';
      expect(qrCard()).toBe('基本資料');
      expect(text('qr-url')).toBe(expected);
      expect(canvasUrl()).toBe(referenceQrDataUrl(expected));
    });

    it('uses the record pkid/CourseId, not the route param', async () => {
      service.getById.and.returnValue(of({ ...course, pkid: 42, courseId: 'MS-102' }));
      await create('42');

      expect(canvasUrl()).toBe(referenceQrDataUrl('https://www.uuu.com.tw/Course/Show/42/MS-102'));
      expect(text('qr-title')).toBe('MS-102');
    });

    it('shows CourseId as the QR title', async () => {
      await create();

      expect(text('qr-title')).toBe('AZ-900');
    });

    it('downloads the QR code as a PNG image named after the CourseId', async () => {
      await create();
      const captured: { link?: HTMLAnchorElement } = {};
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        if (this.hasAttribute('download')) captured.link = this;
      });

      clickPButton(el, 'qr-download-btn');

      expect(captured.link?.download).toBe('AZ-900.png');
      expect(captured.link?.href).toMatch(/^data:image\/png;base64,/);
      const img = await loadImage(captured.link!.href);
      expect(img.width).toBeGreaterThan(0);
      expect(img.height).toBeGreaterThan(img.width);
    });

    it('is not shown when the course is not found', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await create('99');

      expect(node('qr')).toBeNull();
    });
  });

  describe('下載 PDF (課程簡章)', () => {
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const button = () => node('pdf-btn')?.querySelector('button');
    let saved: { href: string; download: string }[];

    beforeEach(() => {
      saved = [];
      spyOn(URL, 'createObjectURL').and.returnValue('blob:cms/sheet');
      spyOn(URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        if (this.hasAttribute('download')) saved.push({ href: this.href, download: this.download });
      });
    });

    it('is shown once a course is loaded', async () => {
      await create('3');

      expect(button()?.textContent).toContain('下載 PDF');
      expect(button()?.disabled).toBeFalse();
    });

    it('is not shown when the course is not found', async () => {
      service.getById.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await create('99');

      expect(node('pdf-btn')).toBeNull();
    });

    it('fetches the PDF of the loaded course and saves it under the course title', async () => {
      service.downloadPdf.and.returnValue(of(pdf));
      await create('3');

      clickPButton(el, 'pdf-btn');

      expect(service.downloadPdf).toHaveBeenCalledOnceWith(3);
      expect(URL.createObjectURL).toHaveBeenCalledOnceWith(pdf);
      expect(saved).toEqual([{ href: 'blob:cms/sheet', download: 'Azure_雲端基礎.pdf' }]);
      expect(URL.revokeObjectURL).toHaveBeenCalledOnceWith('blob:cms/sheet');
    });

    it('names the file after the title only: no course code, no characters a file name cannot hold', async () => {
      service.getById.and.returnValue(of({ ...course, courseId: 'ZQX-CODE', title: 'C#/.NET: 入門 <進階>?' }));
      service.downloadPdf.and.returnValue(of(pdf));
      await create('3');

      clickPButton(el, 'pdf-btn');

      expect(saved.map((s) => s.download)).toEqual(['C#_.NET_入門_進階_.pdf']);
    });

    it('is disabled while the download is in progress, so a second click does nothing', async () => {
      const response = new Subject<Blob>();
      service.downloadPdf.and.returnValue(response);
      await create('3');

      clickPButton(el, 'pdf-btn');
      fixture.detectChanges();
      expect(button()?.disabled).toBeTrue();
      clickPButton(el, 'pdf-btn');
      expect(service.downloadPdf).toHaveBeenCalledTimes(1);
      expect(saved).toEqual([]);

      response.next(pdf);
      response.complete();
      fixture.detectChanges();
      expect(button()?.disabled).toBeFalse();
      expect(saved.length).toBe(1);
    });

    it('re-enables the button when the API fails, saves nothing and adds no message of its own', async () => {
      service.downloadPdf.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      const messages = spyOn(TestBed.inject(MessageService), 'add');
      await create('3');

      clickPButton(el, 'pdf-btn');
      fixture.detectChanges();

      expect(button()?.disabled).toBeFalse();
      expect(saved).toEqual([]);
      expect(messages).not.toHaveBeenCalled();  // httpErrorInterceptor already shows the toast

      service.downloadPdf.and.returnValue(of(pdf));
      clickPButton(el, 'pdf-btn');
      expect(saved.length).toBe(1);
    });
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
