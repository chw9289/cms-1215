import { saveBlob } from './download';

describe('saveBlob', () => {
  it('clicks a temporary download link to the blob, then releases the object URL', () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const createUrl = spyOn(URL, 'createObjectURL').and.returnValue('blob:cms/1');
    const revokeUrl = spyOn(URL, 'revokeObjectURL');
    const clicked: { href: string; download: string; revokedBefore: boolean }[] = [];
    spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download, revokedBefore: revokeUrl.calls.any() });
    });

    saveBlob(blob, '課程.pdf');

    expect(createUrl).toHaveBeenCalledOnceWith(blob);
    expect(clicked).toEqual([{ href: 'blob:cms/1', download: '課程.pdf', revokedBefore: false }]);
    expect(revokeUrl).toHaveBeenCalledOnceWith('blob:cms/1');
  });
});
