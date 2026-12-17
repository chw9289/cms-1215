import { toCanvas } from 'qrcode';
import { QR_OPTIONS } from '@core/components/qr-code/qr-code';

/** Renders `value` exactly as QrCode does, for pixel comparison in specs. */
export function referenceQrDataUrl(value: string): string {
  const canvas = document.createElement('canvas');
  toCanvas(canvas, value, QR_OPTIONS, (err) => { if (err) throw err; });
  return canvas.toDataURL('image/png');
}

/** Decodes a data URL into an <img> so its real dimensions can be checked. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
