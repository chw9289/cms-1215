import { Component, ElementRef, afterRenderEffect, input, viewChild } from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { QRCodeRenderersOptions, toCanvas } from 'qrcode';

/** Rendering options shared by the on-screen QR and anything that must reproduce it (specs). */
export const QR_OPTIONS: QRCodeRenderersOptions = { width: 200, margin: 2, errorCorrectionLevel: 'M' };

/** Height (px) of the title band drawn above the QR in the downloaded PNG. */
const TITLE_BAND = 40;

/** Strips characters that are not allowed in Windows / macOS file names. */
export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\s]+/g, '_') || 'qrcode';
}

/**
 * Shows a QR code for `value` with `title` as its caption and offers a PNG download
 * (title band + QR, white background) named `<title>.png`.
 */
@Component({
  selector: 'app-qr-code',
  imports: [ButtonModule],
  templateUrl: './qr-code.html',
  styleUrl: './qr-code.scss',
})
export class QrCode {
  /** Text encoded into the QR code (typically a URL). */
  readonly value = input.required<string>();
  /** Caption shown above the QR code and printed on the downloaded image. */
  readonly title = input.required<string>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    afterRenderEffect(() => {
      // The callback form renders synchronously, so the canvas is ready right after change detection.
      toCanvas(this.canvas().nativeElement, this.value(), QR_OPTIONS, (err) => {
        if (err) console.error('QR code render failed', err);
      });
    });
  }

  /** PNG data URL of the QR code with the title printed above it. */
  toPngDataUrl(): string {
    const qr = this.canvas().nativeElement;
    const out = document.createElement('canvas');
    out.width = qr.width;
    out.height = qr.height + TITLE_BAND;

    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.title(), out.width / 2, TITLE_BAND / 2 + 4, out.width - 16);
    ctx.drawImage(qr, 0, TITLE_BAND);

    return out.toDataURL('image/png');
  }

  protected download(): void {
    const a = document.createElement('a');
    a.href = this.toPngDataUrl();
    a.download = `${safeFileName(this.title())}.png`;
    a.click();
  }
}
