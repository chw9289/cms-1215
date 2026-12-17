import { ComponentFixture, TestBed } from '@angular/core/testing';
import { loadImage, referenceQrDataUrl } from '@core/testing/qr-testing';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { QrCode, safeFileName } from './qr-code';

/** Captures the <a download> the component clicks instead of letting the browser download it. */
function captureDownload(): { link?: HTMLAnchorElement } {
  const captured: { link?: HTMLAnchorElement } = {};
  spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
    if (this.hasAttribute('download')) captured.link = this;
  });
  return captured;
}

describe('QrCode', () => {
  const url = 'https://www.uuu.com.tw/Course/Show/3/AZ-900';
  let fixture: ComponentFixture<QrCode>;
  let el: HTMLElement;

  const node = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`)!;

  function create(value = url, title = 'AZ-900'): void {
    fixture = TestBed.createComponent(QrCode);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('title', title);
    el = fixture.nativeElement;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QrCode],
      providers: provideTestingDefaults(),
    }).compileComponents();
  });

  it('shows the title and the encoded URL as a link', () => {
    create();

    expect(node('qr-title').textContent?.trim()).toBe('AZ-900');
    const link = node<HTMLAnchorElement>('qr-url');
    expect(link.textContent?.trim()).toBe(url);
    expect(link.getAttribute('href')).toBe(url);
  });

  it('draws a QR code of the value on the canvas', () => {
    create();

    const canvas = node<HTMLCanvasElement>('qr-canvas');
    expect(canvas.width).toBe(200);
    expect(canvas.toDataURL('image/png')).toBe(referenceQrDataUrl(url));
    expect(canvas.toDataURL('image/png')).not.toBe(referenceQrDataUrl(url + 'X'));
  });

  it('redraws when the value changes', () => {
    create();
    const other = 'https://www.uuu.com.tw/Course/Show/4/AZ-104';

    fixture.componentRef.setInput('value', other);
    fixture.detectChanges();

    expect(node<HTMLCanvasElement>('qr-canvas').toDataURL('image/png')).toBe(referenceQrDataUrl(other));
  });

  it('downloads a PNG named after the title with the title band above the QR', async () => {
    create();
    const captured = captureDownload();

    clickPButton(el, 'qr-download-btn');

    expect(captured.link).toBeDefined();
    expect(captured.link!.download).toBe('AZ-900.png');
    expect(captured.link!.href).toMatch(/^data:image\/png;base64,/);
    const img = await loadImage(captured.link!.href);
    expect(img.width).toBe(200);
    expect(img.height).toBe(240);
  });

  it('makes titles safe to use as file names', () => {
    expect(safeFileName('AZ-900')).toBe('AZ-900');
    expect(safeFileName('a/b:c d')).toBe('a_b_c_d');
    expect(safeFileName('')).toBe('qrcode');
  });
});
