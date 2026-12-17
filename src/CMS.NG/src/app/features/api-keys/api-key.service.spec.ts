import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '@env/environment';
import { ApiKey, ApiKeyCreated } from './api-key.model';
import { ApiKeyService, cmsApiRoot } from './api-key.service';

describe('ApiKeyService', () => {
  const url = `${environment.apiUrl}/api-keys`;
  const key: ApiKey = {
    pkid: 1, name: 'work laptop', keyPrefix: 'cms_abcdefgh', createdAt: '2026-12-17T01:00:00', lastUsedAt: null, revokedAt: null,
  };

  let service: ApiKeyService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ApiKeyService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('list() GETs /api-keys', () => {
    service.list().subscribe((r) => expect(r).toEqual([key]));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('GET');
    req.flush([key]);
  });

  it('create() POSTs the name and returns the full key', () => {
    const created: ApiKeyCreated = { ...key, key: 'cms_full-key' };
    service.create('work laptop').subscribe((r) => expect(r.key).toBe('cms_full-key'));
    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ name: 'work laptop' });
    req.flush(created);
  });

  it('revoke() DELETEs /api-keys/{pkid}', () => {
    service.revoke(7).subscribe();
    const req = http.expectOne(`${url}/7`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
  });

  it('cmsApiRoot() strips /api and makes a relative URL absolute', () => {
    expect(cmsApiRoot('http://localhost:5000/api', 'http://localhost:4200')).toBe('http://localhost:5000');
    expect(cmsApiRoot('http://localhost:5000/api/', 'http://x')).toBe('http://localhost:5000');
    expect(cmsApiRoot('/api', 'https://cms.example.com')).toBe('https://cms.example.com');
  });
});
