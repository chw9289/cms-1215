import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { ApiKey, ApiKeyCreated } from '../api-key.model';
import { ApiKeyService } from '../api-key.service';
import { ApiKeyList, SHOWN_ONCE_WARNING } from './api-key-list';

describe('ApiKeyList', () => {
  const active: ApiKey = {
    pkid: 2, name: 'work laptop', keyPrefix: 'cms_abcdefgh', createdAt: '2026-12-17T01:00:00',
    lastUsedAt: '2026-12-17T02:30:00', revokedAt: null,
  };
  const revoked: ApiKey = {
    pkid: 1, name: 'old desktop', keyPrefix: 'cms_zyxwvuts', createdAt: '2026-11-01T01:00:00',
    lastUsedAt: null, revokedAt: '2026-12-01T03:00:00',
  };
  const created: ApiKeyCreated = { ...active, pkid: 3, name: 'home pc', key: 'cms_FULL-SECRET-KEY' };

  let fixture: ComponentFixture<ApiKeyList>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<ApiKeyService>;
  let confirmation: Confirmation | undefined;

  async function create(): Promise<void> {
    fixture = TestBed.createComponent(ApiKeyList);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const rows = () => el.querySelectorAll<HTMLElement>('[data-testid="key-row"]');

  beforeEach(async () => {
    service = jasmine.createSpyObj<ApiKeyService>('ApiKeyService', ['list', 'create', 'revoke']);
    service.list.and.returnValue(of([active, revoked]));
    service.create.and.returnValue(of(created));
    service.revoke.and.returnValue(of(undefined));
    confirmation = undefined;

    await TestBed.configureTestingModule({
      imports: [ApiKeyList],
      providers: [...provideTestingDefaults(), { provide: ApiKeyService, useValue: service }],
    }).compileComponents();

    spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      confirmation = c;
      return TestBed.inject(ConfirmationService);
    });
  });

  it('lists keys with prefix, times and status, never a full key', async () => {
    await create();

    expect(rows().length).toBe(2);
    expect(rows()[0].textContent).toContain('work laptop');
    expect(rows()[0].textContent).toContain('cms_abcdefgh');
    expect(rows()[0].textContent).toContain('使用中');
    expect(rows()[1].querySelector('[data-testid="revoked-tag"]')!.textContent).toContain('已撤銷');
    expect(el.querySelector('[data-testid="full-key"]')).toBeNull();
  });

  it('offers revoke only on active keys', async () => {
    await create();

    expect(rows()[0].querySelector('[data-testid="revoke-btn"]')).not.toBeNull();
    expect(rows()[1].querySelector('[data-testid="revoke-btn"]')).toBeNull();
  });

  it('creates a key and shows it once with the warning and the environment variables', async () => {
    await create();
    clickPButton(el, 'add-btn');
    await settle();

    const input = el.querySelector<HTMLInputElement>('.p-dialog #key-name')!;
    input.value = '  home pc  ';
    input.dispatchEvent(new Event('input'));
    await settle();
    clickPButton(el, 'save-btn');
    await settle();

    expect(service.create).toHaveBeenCalledOnceWith('home pc');
    expect(el.querySelector('[data-testid="full-key"]')!.textContent).toBe('cms_FULL-SECRET-KEY');
    expect(el.querySelector('[data-testid="shown-once"]')!.textContent).toContain(SHOWN_ONCE_WARNING);
    const env = el.querySelector('[data-testid="env-vars"]')!.textContent!;
    expect(env).toContain('CMS_API_KEY=cms_FULL-SECRET-KEY');
    expect(env).toMatch(/CMS_API_URL=https?:\/\/\S+/);
    expect(env).not.toMatch(/CMS_API_URL=\S+\/api\b/);
    expect(service.list).toHaveBeenCalledTimes(2);  // reloaded after create
  });

  it('forgets the key once the dialog is closed', async () => {
    await create();
    const component = fixture.componentInstance as unknown as { newName: string; save(): void };
    component.newName = 'home pc';
    component.save();
    await settle();
    expect(el.querySelector('[data-testid="full-key"]')).not.toBeNull();

    clickPButton(el, 'done-btn');
    await settle();
    await new Promise((r) => setTimeout(r, 400));  // dialog close animation
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="full-key"]')).toBeNull();
  });

  it('does not create a key with a blank name', async () => {
    await create();
    const component = fixture.componentInstance as unknown as { newName: string; save(): void };
    component.newName = '   ';

    component.save();

    expect(service.create).not.toHaveBeenCalled();
  });

  it('revokes after confirmation and reloads', async () => {
    await create();
    clickPButton(el, 'revoke-btn');

    expect(confirmation!.message).toContain('work laptop');
    expect(confirmation!.message).toContain('無法回報');
    expect(service.revoke).not.toHaveBeenCalled();

    confirmation!.accept!();

    expect(service.revoke).toHaveBeenCalledOnceWith(2);
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('escapes the key name in the confirmation', async () => {
    service.list.and.returnValue(of([{ ...active, name: '<b>x</b>' }]));
    await create();

    clickPButton(el, 'revoke-btn');

    expect(confirmation!.message).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
