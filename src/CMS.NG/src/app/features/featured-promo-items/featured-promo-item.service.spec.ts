import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { FeaturedPromoItem, FeaturedPromoItemRequest } from './featured-promo-item.model';
import { FeaturedPromoItemService } from './featured-promo-item.service';

describe('FeaturedPromoItemService', () => {
  const url = `${environment.apiUrl}/featured-promo-items`;
  const item: FeaturedPromoItem = {
    pkid: 1, scheduleOn: '2026-03-16', trainingCenterPkid: 1, slot: 1, promotionPkid: 3,
    promoCode: '20251215_n8n', topic: 'n8n自動化三部曲', description: '從自動化新手到企業級AI架構師',
  };
  const request: FeaturedPromoItemRequest = {
    pkid: 0, scheduleOn: '2026-03-17', trainingCenterPkid: 1, slot: 2, promotionPkid: 3,
    topic: 'n8n', description: 'desc',
  };

  let service: FeaturedPromoItemService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FeaturedPromoItemService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('query() POSTs the training center and week to /featured-promo-items/query', () => {
    const query = { trainingCenterPkid: 1, weekOf: '2026-03-16' };
    service.query(query).subscribe((r) => expect(r).toEqual([item]));
    const req = http.expectOne(`${url}/query`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(query);
    req.flush([item]);
  });

  it('getById() GETs /featured-promo-items/{pkid}', () => {
    service.getById(1).subscribe((r) => expect(r).toEqual(item));
    const req = http.expectOne(`${url}/1`);
    expect(req.request.method).toBe('GET');
    req.flush(item);
  });

  it('create() POSTs the request and returns the created item (with its new pkid)', () => {
    service.create(request).subscribe((r) => expect(r.pkid).toBe(9));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush({ ...item, ...request, pkid: 9 });
  });

  it('update() PUTs the request (pkid in body, no route param)', () => {
    let completed = false;
    service.update({ ...request, pkid: 2 }).subscribe({ complete: () => (completed = true) });
    const req = http.expectOne(url);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.pkid).toBe(2);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(completed).toBeTrue();
  });

  it('delete() DELETEs /featured-promo-items/{pkid}', () => {
    service.delete(3).subscribe();
    const req = http.expectOne(`${url}/3`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('moveUp() POSTs /featured-promo-items/{pkid}/move-up', () => {
    service.moveUp(2).subscribe();
    const req = http.expectOne(`${url}/2/move-up`);
    expect(req.request.method).toBe('POST');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('moveDown() POSTs /featured-promo-items/{pkid}/move-down', () => {
    service.moveDown(1).subscribe();
    const req = http.expectOne(`${url}/1/move-down`);
    expect(req.request.method).toBe('POST');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });
});
