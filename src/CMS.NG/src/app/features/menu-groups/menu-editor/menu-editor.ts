import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Observable } from 'rxjs';
import { ConfirmationService, MessageService, TreeNode } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { TagModule } from 'primeng/tag';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { TreeTableModule } from 'primeng/treetable';
import { MenuService, menuLabel } from '@core/services/menu.service';
import { escapeHtml } from '@core/utils/html';
import { MenuGroup, MenuGroupRequest, MenuItem, MenuItemRequest, ROUTE_PATTERN } from '../menu-group.model';
import { MenuGroupService } from '../menu-group.service';

/** A row of the tree table: a group, or an item inside its group. */
export type MenuRow = { kind: 'group'; group: MenuGroup } | { kind: 'item'; group: MenuGroup; item: MenuItem };

/** What the dialog is editing; pkid null = creating. */
type Editing = { kind: 'group' | 'item'; pkid: number | null };

/** `pkids` with `pkid` swapped one place up (-1) or down (+1); null when it is already at that end. */
export function moved(pkids: number[], pkid: number, delta: -1 | 1): number[] | null {
  const from = pkids.indexOf(pkid);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= pkids.length) return null;
  const order = [...pkids];
  [order[from], order[to]] = [order[to], order[from]];
  return order;
}

/** Required, and not just whitespace (the API trims). */
export function notBlank(c: AbstractControl<string>): ValidationErrors | null {
  return (c.value ?? '').trim() ? null : { required: true };
}

/** One path segment with a leading slash, e.g. /courses (checked after trimming; blank is left to notBlank). */
export function routeFormat(c: AbstractControl<string>): ValidationErrors | null {
  const v = (c.value ?? '').trim();
  return !v || ROUTE_PATTERN.test(v) ? null : { routeFormat: true };
}

/**
 * 選單管理 Menu editor (Admin only): every menu group and item as one tree, inactive ones included.
 * Add / edit in a dialog, delete with confirmation. After each change the Admin's own sidebar reloads.
 */
@Component({
  selector: 'app-menu-editor',
  imports: [
    ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule, SelectModule, TagModule,
    ToggleSwitchModule, TooltipModule, TreeTableModule,
  ],
  templateUrl: './menu-editor.html',
  styleUrl: './menu-editor.scss',
})
export class MenuEditor implements OnInit {
  private readonly service = inject(MenuGroupService);
  private readonly menu = inject(MenuService);
  private readonly fb = inject(FormBuilder);
  private readonly confirm = inject(ConfirmationService);
  private readonly messages = inject(MessageService);

  protected readonly menuLabel = menuLabel;
  protected readonly tree = signal<MenuGroup[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly editing = signal<Editing | null>(null);

  protected readonly nodes = computed<TreeNode<MenuRow>[]>(() =>
    this.tree().map((group) => ({
      key: `g${group.pkid}`,
      data: { kind: 'group', group },
      expanded: true,
      children: group.items.map((item) => ({ key: `i${item.pkid}`, data: { kind: 'item', group, item }, leaf: true })),
    })),
  );

  protected readonly groupOptions = computed(() => this.tree().map((g) => ({ label: menuLabel(g), value: g.pkid })));

  protected readonly dialogTitle = computed(() => {
    const e = this.editing();
    if (!e) return '';
    return `${e.pkid === null ? '新增' : '編輯'}${e.kind === 'group' ? '選單群組' : '選單項目'}`;
  });

  readonly form = this.fb.nonNullable.group({
    menuGroupPkid: this.fb.control<number | null>(null, Validators.required),
    labelZh: ['', [notBlank, Validators.maxLength(100)]],
    labelEn: ['', [notBlank, Validators.maxLength(100)]],
    route: ['', [notBlank, routeFormat, Validators.maxLength(200)]],
    icon: ['', Validators.maxLength(100)],
    isActive: [true],
  });

  ngOnInit(): void {
    this.load();
  }

  protected get dialogVisible(): boolean {
    return this.editing() !== null;
  }

  protected set dialogVisible(visible: boolean) {
    if (!visible) this.editing.set(null);
  }

  protected isInvalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.enabled && c.invalid && (c.touched || c.dirty);
  }

  protected newGroup(): void {
    this.open({ kind: 'group', pkid: null }, { labelZh: '', labelEn: '', icon: '', isActive: true });
  }

  protected editGroup(group: MenuGroup): void {
    this.open({ kind: 'group', pkid: group.pkid }, {
      labelZh: group.labelZh, labelEn: group.labelEn, icon: group.icon ?? '', isActive: group.isActive,
    });
  }

  protected newItem(group: MenuGroup): void {
    this.open({ kind: 'item', pkid: null }, {
      menuGroupPkid: group.pkid, labelZh: '', labelEn: '', route: '', icon: '', isActive: true,
    });
  }

  protected editItem(item: MenuItem): void {
    this.open({ kind: 'item', pkid: item.pkid }, {
      menuGroupPkid: item.menuGroupPkid, labelZh: item.labelZh, labelEn: item.labelEn, route: item.route,
      icon: item.icon ?? '', isActive: item.isActive,
    });
  }

  protected save(): void {
    const editing = this.editing();
    if (!editing) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const common = { labelZh: v.labelZh.trim(), labelEn: v.labelEn.trim(), icon: v.icon.trim() || null, isActive: v.isActive };
    const call: Observable<unknown> =
      editing.kind === 'group'
        ? editing.pkid === null
          ? this.service.createGroup(common satisfies MenuGroupRequest)
          : this.service.updateGroup(editing.pkid, common)
        : this.saveItem(editing.pkid, { ...common, menuGroupPkid: v.menuGroupPkid!, route: v.route.trim() });

    this.saving.set(true);
    call.subscribe({
      next: () => {
        this.saving.set(false);
        this.editing.set(null);
        this.messages.add({ severity: 'success', summary: '已儲存', detail: `${common.labelZh} ${common.labelEn}` });
        this.changed();
      },
      // The error toast comes from the HTTP interceptor (e.g. 409 路徑已存在); the dialog stays open to fix it.
      error: () => this.saving.set(false),
    });
  }

  protected remove(row: MenuRow): void {
    const isGroup = row.kind === 'group';
    const entry = isGroup ? row.group : row.item;
    this.confirm.confirm({
      header: '刪除確認',
      message: isGroup
        ? `確定要刪除選單群組「${escapeHtml(menuLabel(entry))}」？`
        : `確定要刪除選單項目「${escapeHtml(menuLabel(entry))}」？<br>已授權給角色的設定也會一併刪除。`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: '刪除',
      rejectLabel: '取消',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () =>
        (isGroup ? this.service.deleteGroup(entry.pkid) : this.service.deleteItem(entry.pkid)).subscribe(() => {
          this.messages.add({ severity: 'success', summary: '已刪除', detail: menuLabel(entry) });
          this.changed();
        }),
    });
  }

  /** True while a reorder is being saved: the up / down buttons wait for it. */
  protected readonly moving = signal(false);

  /** Moves a group (delta -1 = up, +1 = down) and saves the whole group order. */
  protected moveGroup(group: MenuGroup, delta: -1 | 1): void {
    const order = moved(this.tree().map((g) => g.pkid), group.pkid, delta);
    if (order) this.saveOrder(this.service.reorderGroups(order));
  }

  /** Moves an item within its group (delta -1 = up, +1 = down) and saves that group's item order. */
  protected moveItem(group: MenuGroup, item: MenuItem, delta: -1 | 1): void {
    const order = moved(group.items.map((i) => i.pkid), item.pkid, delta);
    if (order) this.saveOrder(this.service.reorderItems(group.pkid, order));
  }

  protected isFirst(row: MenuRow): boolean {
    return row.kind === 'group' ? this.tree()[0] === row.group : row.group.items[0] === row.item;
  }

  protected isLast(row: MenuRow): boolean {
    return row.kind === 'group' ? this.tree().at(-1) === row.group : row.group.items.at(-1) === row.item;
  }

  /**
   * Move buttons stay disabled from the click until the reloaded tree is shown (`moving` until the PUT
   * returns, then `loading` until the tree reloads): a click in between would build its order from the old tree.
   */
  protected readonly busy = computed(() => this.moving() || this.loading());

  private saveOrder(call: Observable<void>): void {
    this.moving.set(true);
    call.subscribe({
      next: () => {
        this.moving.set(false);
        this.changed();
      },
      error: () => this.moving.set(false),
    });
  }

  private saveItem(pkid: number | null, request: MenuItemRequest): Observable<unknown> {
    return pkid === null ? this.service.createItem(request) : this.service.updateItem(pkid, request);
  }

  private open(editing: Editing, value: Partial<ReturnType<typeof this.form.getRawValue>>): void {
    this.form.reset({ menuGroupPkid: null, labelZh: '', labelEn: '', route: '', icon: '', isActive: true, ...value });
    const itemOnly = [this.form.controls.menuGroupPkid, this.form.controls.route];
    itemOnly.forEach((c) => (editing.kind === 'item' ? c.enable() : c.disable()));
    this.editing.set(editing);
  }

  /** Reload the tree here and the Admin's own sidebar. */
  private changed(): void {
    this.load();
    this.menu.reload();
  }

  private load(): void {
    this.loading.set(true);
    this.service.getTree().subscribe({
      next: (tree) => {
        this.tree.set(tree);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
