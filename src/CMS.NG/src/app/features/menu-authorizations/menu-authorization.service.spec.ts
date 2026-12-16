import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { MenuAuthorizationService } from './menu-authorization.service';

describe('MenuAuthorizationService', () => {
  let service: MenuAuthorizationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MenuAuthorizationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('getGrants() GETs /app-roles/{pkid}/menu-items', () => {
    service.getGrants(2).subscribe((r) => expect(r).toEqual([1, 5]));

    const req = http.expectOne(`${environment.apiUrl}/app-roles/2/menu-items`);
    expect(req.request.method).toBe('GET');
    req.flush([1, 5]);
  });

  it('saveGrants() PUTs the item pkids to /app-roles/{pkid}/menu-items', () => {
    service.saveGrants(3, [5, 6]).subscribe();

    const req = http.expectOne(`${environment.apiUrl}/app-roles/3/menu-items`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual([5, 6]);
    req.flush(null);
  });
});
