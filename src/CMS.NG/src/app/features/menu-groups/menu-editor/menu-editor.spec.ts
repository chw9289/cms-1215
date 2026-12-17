import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { MenuService } from '@core/services/menu.service';
import { clickPButton, provideTestingDefaults } from '@core/testing/test-providers';
import { MenuGroup } from '../menu-group.model';
import { MenuGroupService } from '../menu-group.service';
import { MenuEditor, moved } from './menu-editor';

describe('MenuEditor', () => {
  const tree = (): MenuGroup[] => [
    {
      pkid: 1, labelZh: '首頁', labelEn: 'Home', icon: 'pi pi-home', displayOrder: 1, isActive: true,
      items: [{ pkid: 1, menuGroupPkid: 1, labelZh: '上稿作業', labelEn: 'FeaturedPromoItem', route: '/featured-promo-items', icon: 'pi pi-megaphone', displayOrder: 1, isActive: true }],
    },
    {
      pkid: 3, labelZh: '課程管理', labelEn: 'Course', icon: 'pi pi-book', displayOrder: 2, isActive: false,
      items: [
        { pkid: 5, menuGroupPkid: 3, labelZh: '課程', labelEn: 'Course', route: '/courses', icon: null, displayOrder: 1, isActive: true },
        { pkid: 6, menuGroupPkid: 3, labelZh: '合作廠商', labelEn: 'Partner', route: '/partners', icon: 'pi pi-building', displayOrder: 2, isActive: false },
      ],
    },
  ];

  let fixture: ComponentFixture<MenuEditor>;
  let el: HTMLElement;
  let service: jasmine.SpyObj<MenuGroupService>;
  let menu: jasmine.SpyObj<MenuService>;
  let toast: jasmine.Spy;
  let confirm: jasmine.Spy;

  const dialog = () => el.querySelector<HTMLElement>('.p-dialog');
  const rows = (testId: string) => Array.from(el.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`));
  const rowFor = (label: string) => [...rows('group-row'), ...rows('item-row')].find((r) => r.textContent?.includes(label))!;

  function type(id: string, value: string): void {
    const input = el.querySelector<HTMLInputElement>(`.p-dialog #${id}`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function clickIn(root: HTMLElement, testId: string): void {
    clickPButton(root, testId);
    fixture.detectChanges();
  }

  /** The dialog closes with an animation: wait for it before looking. */
  async function expectDialogClosed(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    expect(dialog()).toBeNull();
  }

  function saveDialog(): void {
    clickIn(dialog()!, 'save-dialog-btn');
  }

  beforeEach(async () => {
    service = jasmine.createSpyObj<MenuGroupService>('MenuGroupService', [
      'getTree', 'createGroup', 'updateGroup', 'deleteGroup', 'createItem', 'updateItem', 'deleteItem',
      'reorderGroups', 'reorderItems',
    ]);
    service.reorderGroups.and.returnValue(of(undefined));
    service.reorderItems.and.returnValue(of(undefined));
    service.getTree.and.callFake(() => of(tree()));
    service.createGroup.and.returnValue(of(tree()[0]));
    service.updateGroup.and.returnValue(of(undefined));
    service.deleteGroup.and.returnValue(of(undefined));
    service.createItem.and.returnValue(of(tree()[0].items[0]));
    service.updateItem.and.returnValue(of(undefined));
    service.deleteItem.and.returnValue(of(undefined));
    menu = jasmine.createSpyObj<MenuService>('MenuService', ['reload']);

    await TestBed.configureTestingModule({
      imports: [MenuEditor],
      providers: [
        ...provideTestingDefaults(),
        { provide: MenuGroupService, useValue: service },
        { provide: MenuService, useValue: menu },
      ],
    }).compileComponents();
    toast = spyOn(TestBed.inject(MessageService), 'add');
    confirm = spyOn(TestBed.inject(ConfirmationService), 'confirm').and.callFake((c: Confirmation) => {
      c.accept?.();
      return TestBed.inject(ConfirmationService);
    });

    fixture = TestBed.createComponent(MenuEditor);
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  /** After a successful change: tree fetched again and the Admin's sidebar reloaded. */
  function expectRefreshed(): void {
    expect(service.getTree).toHaveBeenCalledTimes(2);
    expect(menu.reload).toHaveBeenCalledTimes(1);
  }

  describe('tree', () => {
    it('shows every group with its items, labelled "{Zh} {En}", with routes', () => {
      expect(rows('group-row').map((r) => r.querySelector('[data-testid="label"]')?.textContent?.trim()))
        .toEqual(['首頁 Home', '課程管理 Course']);
      expect(rows('item-row').map((r) => r.querySelector('[data-testid="route"]')?.textContent?.trim()))
        .toEqual(['/featured-promo-items', '/courses', '/partners']);
    });

    it('marks inactive groups and items as 停用', () => {
      expect(rowFor('課程管理').textContent).toContain('停用');
      expect(rowFor('合作廠商').textContent).toContain('停用');
      expect(rowFor('合作廠商').classList).toContain('inactive');
      expect(rowFor('上稿作業').textContent).toContain('啟用');
    });

    it('offers 新增項目 on group rows only', () => {
      expect(rowFor('首頁').querySelector('[data-testid="add-item-btn"]')).not.toBeNull();
      expect(rowFor('上稿作業').querySelector('[data-testid="add-item-btn"]')).toBeNull();
    });
  });

  describe('groups', () => {
    it('新增群組 creates a group with trimmed values and refreshes', async () => {
      clickIn(el, 'add-group-btn');
      expect(dialog()?.textContent).toContain('新增選單群組');
      expect(el.querySelector('.p-dialog #route')).toBeNull();

      type('labelZh', ' 報表 ');
      type('labelEn', ' Reports ');
      type('icon', '  ');
      saveDialog();

      expect(service.createGroup).toHaveBeenCalledOnceWith({ labelZh: '報表', labelEn: 'Reports', icon: null, isActive: true });
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', summary: '已儲存' }));
      await expectDialogClosed();
      expectRefreshed();
    });

    it('編輯 opens the group prefilled and saves it by pkid', () => {
      clickIn(rowFor('課程管理'), 'edit-btn');
      expect(dialog()?.textContent).toContain('編輯選單群組');
      expect(el.querySelector<HTMLInputElement>('.p-dialog #labelZh')!.value).toBe('課程管理');

      type('labelEn', 'Courses');
      saveDialog();

      expect(service.updateGroup).toHaveBeenCalledOnceWith(3, {
        labelZh: '課程管理', labelEn: 'Courses', icon: 'pi pi-book', isActive: false,
      });
      expectRefreshed();
    });

    it('blank labels show errors and nothing is sent', () => {
      clickIn(el, 'add-group-btn');
      type('labelZh', '   ');
      saveDialog();

      expect(service.createGroup).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="labelZh-error"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="labelEn-error"]')).not.toBeNull();
      expect(dialog()).not.toBeNull();
    });

    it('刪除 asks first, then deletes the group and refreshes', () => {
      clickIn(rowFor('首頁'), 'delete-btn');

      expect(confirm.calls.mostRecent().args[0].message).toContain('首頁 Home');
      expect(service.deleteGroup).toHaveBeenCalledOnceWith(1);
      expectRefreshed();
    });

    it('a refused delete (409, group not empty) changes nothing here', () => {
      service.deleteGroup.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

      clickIn(rowFor('課程管理'), 'delete-btn');

      expect(menu.reload).not.toHaveBeenCalled();
      expect(rows('group-row').length).toBe(2);
    });
  });

  describe('items', () => {
    it('新增項目 creates an item in that group', () => {
      clickIn(rowFor('課程管理'), 'add-item-btn');
      expect(dialog()?.textContent).toContain('新增選單項目');

      type('labelZh', '銷售');
      type('labelEn', 'Sales');
      type('route', ' /sales-reports ');
      type('icon', 'pi pi-dollar');
      saveDialog();

      expect(service.createItem).toHaveBeenCalledOnceWith({
        menuGroupPkid: 3, labelZh: '銷售', labelEn: 'Sales', route: '/sales-reports', icon: 'pi pi-dollar', isActive: true,
      });
      expectRefreshed();
    });

    it('a route that is not one segment shows the format error and nothing is sent', () => {
      clickIn(rowFor('課程管理'), 'add-item-btn');
      type('labelZh', '銷售');
      type('labelEn', 'Sales');
      type('route', '/sales/reports');
      saveDialog();

      expect(service.createItem).not.toHaveBeenCalled();
      expect(el.querySelector('[data-testid="route-error"]')?.textContent).toContain('/ 開頭的單一小寫路徑');
    });

    it('a missing route shows 請輸入路徑', () => {
      clickIn(rowFor('首頁'), 'add-item-btn');
      saveDialog();

      expect(el.querySelector('[data-testid="route-error"]')?.textContent?.trim()).toBe('請輸入路徑');
    });

    it('編輯 can deactivate an item and move it to another group', () => {
      clickIn(rowFor('合作廠商'), 'edit-btn');
      expect(el.querySelector<HTMLInputElement>('.p-dialog #route')!.value).toBe('/partners');

      const form = (fixture.componentInstance as unknown as { form: MenuEditor['form'] }).form;
      form.patchValue({ menuGroupPkid: 1, isActive: true });
      saveDialog();

      expect(service.updateItem).toHaveBeenCalledOnceWith(6, {
        menuGroupPkid: 1, labelZh: '合作廠商', labelEn: 'Partner', route: '/partners', icon: 'pi pi-building', isActive: true,
      });
      expectRefreshed();
    });

    it('an API error (409 route taken) keeps the dialog open and does not refresh', () => {
      service.updateItem.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      clickIn(rowFor('合作廠商'), 'edit-btn');
      type('route', '/courses');
      saveDialog();

      expect(dialog()).not.toBeNull();
      expect(menu.reload).not.toHaveBeenCalled();
      expect(service.getTree).toHaveBeenCalledTimes(1);
    });

    it('刪除 warns that grants go too, then deletes the item', () => {
      clickIn(rowFor('合作廠商'), 'delete-btn');

      expect(confirm.calls.mostRecent().args[0].message).toContain('授權');
      expect(service.deleteItem).toHaveBeenCalledOnceWith(6);
      expectRefreshed();
    });
  });

  describe('reorder', () => {
    const button = (label: string, testId: string) =>
      rowFor(label).querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`)!;

    it('下移 on a group saves the full group order and refreshes', () => {
      clickIn(rowFor('首頁'), 'move-down-btn');

      expect(service.reorderGroups).toHaveBeenCalledOnceWith([3, 1]);
      expectRefreshed();
    });

    it('move buttons stay disabled until the reloaded tree is shown, so a quick second click cannot use the old order', () => {
      const reloaded = new Subject<MenuGroup[]>();
      clickIn(rowFor('首頁'), 'move-down-btn'); // saved at once (of(undefined)); the tree reload is pending
      service.getTree.and.returnValue(reloaded);
      fixture.componentInstance['load']();
      fixture.detectChanges();

      expect(button('課程管理', 'move-up-btn').disabled).toBeTrue();
      expect(button('合作廠商', 'move-up-btn').disabled).toBeTrue();

      reloaded.next(tree());
      reloaded.complete();
      fixture.detectChanges();
      expect(button('合作廠商', 'move-up-btn').disabled).toBeFalse();
    });

    it('上移 on an item saves that group\'s item order', () => {
      clickIn(rowFor('合作廠商'), 'move-up-btn');

      expect(service.reorderItems).toHaveBeenCalledOnceWith(3, [6, 5]);
      expectRefreshed();
    });

    it('the first entry cannot move up and the last cannot move down (groups and items alike)', () => {
      expect(button('首頁', 'move-up-btn').disabled).toBeTrue();
      expect(button('首頁', 'move-down-btn').disabled).toBeFalse();
      expect(button('課程管理', 'move-down-btn').disabled).toBeTrue();
      expect(button('課程 Course', 'move-up-btn').disabled).toBeTrue();
      expect(button('合作廠商', 'move-down-btn').disabled).toBeTrue();
      expect(button('上稿作業', 'move-up-btn').disabled).toBeTrue();
      expect(button('上稿作業', 'move-down-btn').disabled).toBeTrue();
    });

    it('a failed reorder (e.g. 400) does not refresh, and the buttons work again', () => {
      service.reorderGroups.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400 })));

      clickIn(rowFor('首頁'), 'move-down-btn');

      expect(menu.reload).not.toHaveBeenCalled();
      expect(button('首頁', 'move-down-btn').disabled).toBeFalse();
    });

    it('moved() swaps with the neighbour, or returns null at the ends', () => {
      expect(moved([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
      expect(moved([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
      expect(moved([1, 2, 3], 1, -1)).toBeNull();
      expect(moved([1, 2, 3], 3, 1)).toBeNull();
      expect(moved([1, 2, 3], 9, 1)).toBeNull();
    });
  });

  it('previews the icon class while typing', () => {
    clickIn(el, 'add-group-btn');
    type('icon', 'pi pi-chart-bar');

    expect(el.querySelector('[data-testid="icon-preview"] i')!.className).toBe('pi pi-chart-bar');
  });

  it('取消 closes the dialog without saving', async () => {
    clickIn(el, 'add-group-btn');
    clickIn(dialog()!, 'cancel-dialog-btn');

    await expectDialogClosed();
    expect(service.createGroup).not.toHaveBeenCalled();
  });
});
