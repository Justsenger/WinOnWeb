import { getAppIconSvg, UI_ICONS } from './icons';
import { getAppDisplayName, getAppRegistry, getManifestById, uninstallUserApp } from './registry';
import { type DesktopIconSize } from '../types';
import type { createContextMenu } from './context-menu';
import type { DesktopContext } from './desktop-context';
import type { ExpFsNode } from '../system/win11-fs-skeleton';
import {
  getExplorerClipboard,
  moveNodeToRecycleBin,
  pushUndo,
  setExplorerClipboard,
} from '../apps/explorer/explorer-store';
import {
  pasteOrMoveNodes,
  renameNodeInVfs,
  safeNodePath,
} from '../apps/explorer/explorer-vfs-helpers';
import { openExplorerPropertiesDialog } from '../apps/explorer/explorer-properties';

const VFS_ICON_PREFIX = 'vfs:';
interface GridMetrics {
  colW: number;
  rowH: number;
  iconPx: number;
  pad: number;
}

const GRID_METRICS: Record<DesktopIconSize, GridMetrics> = {
  large: { colW: 128, rowH: 156, iconPx: 96, pad: 12 },
  medium: { colW: 94, rowH: 108, iconPx: 48, pad: 12 },
  small: { colW: 80, rowH: 88, iconPx: 32, pad: 10 },
};

export function createDesktopLayout(root: HTMLElement) {
  function applyDesktopScale() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (vw < 1024 || vh < 580) {
      const rdpW = 1920;
      const rdpH = vw > vh ? Math.max(720, Math.round((vh * rdpW) / vw)) : 1080;
      const scale = Math.min(vw / rdpW, vh / rdpH);
      root.classList.add('is-rdp-scaled');
      root.style.setProperty('--w11-rdp-w', `${rdpW}px`);
      root.style.setProperty('--w11-rdp-h', `${rdpH}px`);
      root.style.setProperty('--w11-scale', String(scale));
      root.style.setProperty('--w11-shell-w', `${rdpW}px`);
      root.style.setProperty('--w11-shell-h', `${rdpH}px`);
    } else {
      root.classList.remove('is-rdp-scaled');
      root.style.removeProperty('--w11-rdp-w');
      root.style.removeProperty('--w11-rdp-h');
      root.style.removeProperty('--w11-scale');
      root.style.setProperty('--w11-shell-w', `${vw}px`);
      root.style.setProperty('--w11-shell-h', `${vh}px`);
    }
  }

  function getShellMetrics() {
    const rect = root.getBoundingClientRect();
    const width = root.offsetWidth || window.innerWidth;
    const height = root.offsetHeight || window.innerHeight;
    const scaleX = width > 0 ? rect.width / width : 1;
    const scaleY = height > 0 ? rect.height / height : 1;
    return { rect, width, height, scaleX: scaleX || 1, scaleY: scaleY || 1 };
  }

  function getViewport() {
    return {
      width: root.offsetWidth || window.innerWidth,
      height: root.offsetHeight || window.innerHeight,
    };
  }

  function toShellCoords(clientX: number, clientY: number) {
    const { rect, width, height, scaleX, scaleY } = getShellMetrics();
    return {
      x: (clientX - rect.left) / scaleX,
      y: (clientY - rect.top) / scaleY,
      width,
      height,
      scaleX,
      scaleY,
      rect,
    };
  }

  function getMaxGridRows(size: DesktopIconSize): number {
    const m = GRID_METRICS[size];
    const availH = Math.max(m.rowH, getViewport().height - 48 - m.pad * 2);
    return Math.max(1, Math.floor(availH / m.rowH));
  }

  function getMaxGridCols(size: DesktopIconSize): number {
    const m = GRID_METRICS[size];
    return Math.max(1, Math.floor((getViewport().width - m.pad * 2) / m.colW));
  }

  function resolveVisibleIconCell(
    rawCol: number,
    rawRow: number,
    size: DesktopIconSize,
    occupied: Set<string>,
  ) {
    const maxCols = getMaxGridCols(size);
    const maxRows = getMaxGridRows(size);
    let col = Math.max(0, rawCol);
    let row = Math.max(0, rawRow);

    if (row >= maxRows) {
      col += Math.floor(row / maxRows);
      row = row % maxRows;
    }
    col = Math.min(maxCols - 1, col);
    row = Math.min(maxRows - 1, row);

    const key = (c: number, r: number) => `${c},${r}`;
    if (!occupied.has(key(col, row))) {
      occupied.add(key(col, row));
      return { col, row };
    }

    for (let dc = 0; dc < maxCols; dc++) {
      const c = (col + dc) % maxCols;
      const startR = dc === 0 ? row : 0;
      for (let r = startR; r < maxRows; r++) {
        if (!occupied.has(key(c, r))) {
          occupied.add(key(c, r));
          return { col: c, row: r };
        }
      }
      for (let r = 0; r < startR; r++) {
        if (!occupied.has(key(c, r))) {
          occupied.add(key(c, r));
          return { col: c, row: r };
        }
      }
    }

    return { col, row };
  }

  return {
    applyDesktopScale,
    getShellMetrics,
    getViewport,
    toShellCoords,
    getMaxGridRows,
    getMaxGridCols,
    resolveVisibleIconCell,
  };
}
export function createDesktopSurface(
  context: DesktopContext,
  { closeContextMenu, openContextMenu }: ReturnType<typeof createContextMenu>,
) {
  const {
    store,
    desktopAreaEl,
    iconsLayerEl,
    marqueeEl,
    escapeHtml,
    getShellMetrics,
    getViewport,
    toShellCoords,
    getMaxGridRows,
    getMaxGridCols,
    resolveVisibleIconCell,
    launchShellItem,
  } = context;
  let showDesktopIcons = true;
  let inlineRenameNodeId: string | null = null;
  const iconElements = new Map<string, HTMLButtonElement>();
  const vfs = context.virtualStorage;

  function getDesktopVfsNodes(): ExpFsNode[] {
    const nodes = vfs.getSharedTree();
    const desktopNode = nodes['desktop'];
    if (!desktopNode) return [];
    vfs.hydrateFolder(nodes, 'desktop');
    return (desktopNode.children ?? [])
      .map((id) => nodes[id])
      .filter((n): n is ExpFsNode => Boolean(n && !(n.kind === 'file' && /\.lnk$/i.test(n.name))));
  }

  function isVfsIconId(id: string): boolean {
    return id.startsWith(VFS_ICON_PREFIX);
  }

  function vfsNodeIdFromIconId(id: string): string {
    return id.slice(VFS_ICON_PREFIX.length);
  }

  function openDesktopItem(id: string) {
    if (!isVfsIconId(id)) {
      launchShellItem(id);
      return;
    }
    const nodeId = vfsNodeIdFromIconId(id);
    const node = vfs.getSharedTree()[nodeId];
    if (!node) return;
    if (node.kind === 'folder') {
      launchShellItem('explorer', { nodeId });
      return;
    }
    const filePath = safeNodePath(vfs, nodeId);
    void context.shellApi.openFile(filePath);
  }

  function startDesktopInlineRename(nodeId: string) {
    const node = vfs.getSharedTree()[nodeId];
    if (!node) return;
    inlineRenameNodeId = nodeId;
    store.selectIcons([`${VFS_ICON_PREFIX}${nodeId}`]);
    renderDesktopIcons();
    requestAnimationFrame(() => {
      const input = iconsLayerEl.querySelector<HTMLInputElement>('[data-desktop-rename-input]');
      if (!input) return;
      input.focus();
      const val = input.value;
      const dot = val.lastIndexOf('.');
      if (node.kind === 'file' && dot > 0) {
        input.setSelectionRange(0, dot);
      } else {
        input.select();
      }
    });
  }

  async function commitDesktopInlineRename(nodeId: string, nextValue: string) {
    if (inlineRenameNodeId !== nodeId) return;
    inlineRenameNodeId = null;
    const res = await renameNodeInVfs(vfs, nodeId, nextValue);
    if (res.ok && res.oldName && res.oldName !== nextValue.trim()) {
      pushUndo({ kind: 'rename', nodeId, oldName: res.oldName, newName: nextValue.trim() });
    }
    renderDesktopIcons();
  }

  function cancelDesktopInlineRename() {
    if (!inlineRenameNodeId) return;
    inlineRenameNodeId = null;
    renderDesktopIcons();
  }

  async function createNewDesktopEntry(kind: 'folder' | 'file', desiredName?: string) {
    const created = await vfs.createEntryInNode('desktop', kind, desiredName);
    if (!created) return;
    startDesktopInlineRename(created.id);
  }

  function renderDesktopIcons() {
    const { iconSize, iconPositions, selectedIconIds, autoArrange, alignToGrid } = store.state;
    const m = GRID_METRICS[iconSize];
    iconsLayerEl.setAttribute('data-size', iconSize);

    const desktopApps = getAppRegistry().filter((app) => app.onDesktop);
    const vfsNodes = getDesktopVfsNodes();
    const isFullscreen = Boolean(document.fullscreenElement);

    type DesktopEntry =
      | { id: string; kind: 'app'; label: string; iconSig: string; iconHtml: string }
      | { id: string; kind: 'vfs'; node: ExpFsNode; label: string; iconSig: string; iconHtml: string };

    const entries: DesktopEntry[] = [
      ...desktopApps.map((app) => ({
        id: app.id,
        kind: 'app' as const,
        label: getAppDisplayName(app, { isFullscreen }),
        iconSig: `${app.iconKey}:${m.iconPx}`,
        iconHtml: getAppIconSvg(app.iconKey, m.iconPx),
      })),
      ...vfsNodes.map((node) => ({
        id: `${VFS_ICON_PREFIX}${node.id}`,
        kind: 'vfs' as const,
        node,
        label: node.name,
        iconSig: `vfs:${node.icon}:${m.iconPx}`,
        iconHtml: `<img src="${escapeHtml(node.icon)}" alt="" width="${m.iconPx}" height="${m.iconPx}" draggable="false" />`,
      })),
    ];

    const maxCols = getMaxGridCols(iconSize);
    const maxRows = getMaxGridRows(iconSize);
    const occupied = new Set<string>();
    const activeIds = new Set(entries.map((e) => e.id));

    for (const [id, el] of iconElements.entries()) {
      if (!activeIds.has(id)) {
        el.remove();
        iconElements.delete(id);
      }
    }

    const packedPositions = new Map<string, { col: number; row: number }>();
    if (autoArrange) {
      const ordered = [...entries].sort((a, b) => {
        const pa = iconPositions[a.id] ?? { col: 0, row: 0 };
        const pb = iconPositions[b.id] ?? { col: 0, row: 0 };
        if (pa.col !== pb.col) return pa.col - pb.col;
        if (pa.row !== pb.row) return pa.row - pb.row;
        return entries.indexOf(a) - entries.indexOf(b);
      });
      ordered.forEach((entry, idx) => {
        packedPositions.set(entry.id, {
          col: Math.min(maxCols - 1, Math.floor(idx / maxRows)),
          row: idx % maxRows,
        });
      });
    }

    entries.forEach((entry, idx) => {
      const fallbackPos = {
        col: Math.min(maxCols - 1, Math.floor(idx / maxRows)),
        row: idx % maxRows,
      };
      const rawPos = iconPositions[entry.id] ?? fallbackPos;
      let pos: { col: number; row: number };
      if (autoArrange) {
        pos = packedPositions.get(entry.id) ?? fallbackPos;
      } else if (!alignToGrid) {
        pos = {
          col: Math.max(0, Math.min(maxCols - 1, rawPos.col)),
          row: Math.max(0, Math.min(maxRows - 1, rawPos.row)),
        };
      } else {
        pos = resolveVisibleIconCell(Math.round(rawPos.col), Math.round(rawPos.row), iconSize, occupied);
      }
      const isSelected = selectedIconIds.includes(entry.id);
      const isRenaming = entry.kind === 'vfs' && inlineRenameNodeId === entry.node.id;

      let btn = iconElements.get(entry.id);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w11-desktop-icon';
        btn.dataset.appId = entry.id;
        btn.dataset.iconSig = entry.iconSig;
        btn.innerHTML = `
          <span class="w11-desktop-icon__glyph">${entry.iconHtml}</span>
          <span class="w11-desktop-icon__label">${escapeHtml(entry.label)}</span>
        `;
        iconsLayerEl.appendChild(btn);
        iconElements.set(entry.id, btn);
      } else if (btn.dataset.iconSig !== entry.iconSig) {
        btn.dataset.iconSig = entry.iconSig;
        const glyphEl = btn.querySelector<HTMLElement>('.w11-desktop-icon__glyph');
        if (glyphEl) glyphEl.innerHTML = entry.iconHtml;
      }

      const labelEl = btn.querySelector<HTMLElement>('.w11-desktop-icon__label');
      if (labelEl) {
        if (isRenaming) {
          if (!labelEl.querySelector('[data-desktop-rename-input]')) {
            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'w11-desktop-rename-input';
            input.dataset.desktopRenameInput = entry.node.id;
            input.value = entry.label;
            input.addEventListener('pointerdown', (ev) => ev.stopPropagation());
            input.addEventListener('click', (ev) => ev.stopPropagation());
            input.addEventListener('dblclick', (ev) => ev.stopPropagation());
            input.addEventListener('keydown', (ev) => {
              ev.stopPropagation();
              if (ev.key === 'Enter') {
                ev.preventDefault();
                void commitDesktopInlineRename(entry.node.id, input.value);
              } else if (ev.key === 'Escape') {
                ev.preventDefault();
                cancelDesktopInlineRename();
              }
            });
            input.addEventListener('blur', () => {
              void commitDesktopInlineRename(entry.node.id, input.value);
            });
            labelEl.innerHTML = '';
            labelEl.appendChild(input);
          }
        } else if (labelEl.querySelector('[data-desktop-rename-input]') || labelEl.textContent !== entry.label) {
          labelEl.textContent = entry.label;
        }
      }

      btn.classList.toggle('is-selected', isSelected);
      btn.style.left = `${m.pad + pos.col * m.colW}px`;
      btn.style.top = `${m.pad + pos.row * m.rowH}px`;
      btn.style.width = `${m.colW - 6}px`;
      btn.style.minHeight = `${m.rowH - 6}px`;
    });
  }

  vfs.subscribeFs(() => {
    renderDesktopIcons();
  });

  let refreshStartTimer = 0;
  let refreshEndTimer = 0;

  function triggerDesktopRefresh() {
    window.clearTimeout(refreshStartTimer);
    window.clearTimeout(refreshEndTimer);
    iconsLayerEl.classList.remove('is-refreshing');

    refreshStartTimer = window.setTimeout(() => {
      iconsLayerEl.classList.add('is-refreshing');
      renderDesktopIcons();
      refreshEndTimer = window.setTimeout(() => {
        iconsLayerEl.classList.remove('is-refreshing');
      }, 150);
    }, 65);
  }

  // --- Desktop Icon Selection, Drag-to-Cell, Double-click & Marquee ---
  let lastTouchTap: { appId: string; time: number } | null = null;
  let lastTouchLongPressAt = 0;

  window.addEventListener(
    'contextmenu',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
    },
    { capture: true },
  );

  desktopAreaEl.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
    },
    { passive: false },
  );

  function openIconContextMenu(appId: string, clientX: number, clientY: number) {
    if (!store.state.selectedIconIds.includes(appId)) {
      store.selectIcons([appId]);
    }
    if (isVfsIconId(appId)) {
      const nodeId = vfsNodeIdFromIconId(appId);
      const node = vfs.getSharedTree()[nodeId];
      if (!node) return;
      openContextMenu(clientX, clientY, [
        { label: '打开', onSelect: () => openDesktopItem(appId) },
        { type: 'divider' },
        {
          label: '剪切',
          shortcut: 'Ctrl+X',
          onSelect: () => setExplorerClipboard({ mode: 'cut', nodeIds: [nodeId] }),
        },
        {
          label: '复制',
          shortcut: 'Ctrl+C',
          onSelect: () => setExplorerClipboard({ mode: 'copy', nodeIds: [nodeId] }),
        },
        {
          label: '重命名',
          shortcut: 'F2',
          onSelect: () => startDesktopInlineRename(nodeId),
        },
        {
          label: '删除',
          shortcut: 'Del',
          onSelect: () => {
            const rbId = moveNodeToRecycleBin(vfs, nodeId);
            if (rbId) pushUndo({ kind: 'recycle', recycleNodeIds: [rbId] });
            store.selectIcons([]);
          },
        },
        { type: 'divider' },
        {
          label: '属性',
          shortcut: 'Alt+Enter',
          onSelect: () => {
            openExplorerPropertiesDialog({
              hostContainer: context.root,
              vfs,
              getHardware: () => context.virtualHw.getSnapshot(),
              getScanDelayMs: () => 180,
              node,
              onRenamed: () => renderDesktopIcons(),
            });
          },
        },
      ]);
      return;
    }

    const manifest = getManifestById(appId);
    const openLabel =
      manifest?.runtime === 'command'
        ? getAppDisplayName(manifest, { isFullscreen: Boolean(document.fullscreenElement) })
        : '打开';
    const pinned = store.state.pinnedTaskbarIds.includes(appId);
    openContextMenu(clientX, clientY, [
      { label: openLabel, onSelect: () => launchShellItem(appId) },
      {
        label: pinned ? '从任务栏取消固定' : '固定到任务栏',
        onSelect: () => store.togglePinToTaskbar(appId),
      },
      { type: 'divider' },
      {
        label: '重置图标排列',
        icon: UI_ICONS.refresh,
        onSelect: () => store.sortDesktopIcons('default', getMaxGridRows(store.state.iconSize)),
      },
    ]);
  }

  function openDesktopContextMenu(clientX: number, clientY: number) {
    openContextMenu(clientX, clientY, [
      {
        label: '查看',
        icon: UI_ICONS.view,
        submenu: [
          {
            label: '大图标',
            shortcut: 'Ctrl+Shift+2',
            icon: UI_ICONS.ctxLargeIcons,
            checked: store.state.iconSize === 'large',
            onSelect: () => store.setIconSize('large', getMaxGridRows('large')),
          },
          {
            label: '中等图标',
            shortcut: 'Ctrl+Shift+3',
            icon: UI_ICONS.ctxMediumIcons,
            checked: store.state.iconSize === 'medium',
            onSelect: () => store.setIconSize('medium', getMaxGridRows('medium')),
          },
          {
            label: '小图标',
            shortcut: 'Ctrl+Shift+4',
            icon: UI_ICONS.ctxSmallIcons,
            checked: store.state.iconSize === 'small',
            onSelect: () => store.setIconSize('small', getMaxGridRows('small')),
          },
          { type: 'divider' },
          {
            label: '自动排列图标',
            icon: UI_ICONS.ctxAutoArrange,
            checked: store.state.autoArrange,
            checkedType: 'check',
            onSelect: () => store.toggleAutoArrange(getMaxGridRows(store.state.iconSize)),
          },
          {
            label: '将图标与网格对齐',
            icon: UI_ICONS.ctxAlignGrid,
            checked: store.state.alignToGrid,
            checkedType: 'check',
            onSelect: () =>
              store.toggleAlignToGrid(
                getMaxGridCols(store.state.iconSize),
                getMaxGridRows(store.state.iconSize),
              ),
          },
          { type: 'divider' },
          {
            label: '显示桌面图标',
            icon: UI_ICONS.ctxShowIcons,
            checked: showDesktopIcons,
            checkedType: 'check',
            onSelect: () => {
              showDesktopIcons = !showDesktopIcons;
              iconsLayerEl.style.visibility = showDesktopIcons ? '' : 'hidden';
              iconsLayerEl.style.pointerEvents = showDesktopIcons ? '' : 'none';
            },
          },
        ],
      },
      {
        label: '排序方式',
        icon: UI_ICONS.sort,
        submenu: [
          {
            label: '名称',
            onSelect: () => store.sortDesktopIcons('name', getMaxGridRows(store.state.iconSize)),
          },
          {
            label: '大小',
            onSelect: () => store.sortDesktopIcons('default', getMaxGridRows(store.state.iconSize)),
          },
          {
            label: '项目类型',
            onSelect: () => store.sortDesktopIcons('default', getMaxGridRows(store.state.iconSize)),
          },
          {
            label: '修改日期',
            onSelect: () => store.sortDesktopIcons('default', getMaxGridRows(store.state.iconSize)),
          },
        ],
      },
      { label: '刷新', icon: UI_ICONS.refresh, onSelect: triggerDesktopRefresh },
      { type: 'divider' },
      ...(getExplorerClipboard()?.nodeIds.length
        ? [
            {
              label: '粘贴',
              shortcut: 'Ctrl+V',
              icon: UI_ICONS.paste,
              onSelect: () => {
                const clip = getExplorerClipboard();
                if (!clip?.nodeIds.length) return;
                void pasteOrMoveNodes(vfs, clip.nodeIds, 'desktop', clip.mode).then((res) => {
                  if (res.ok && clip.mode === 'cut') {
                    if (res.moves.length > 0) pushUndo({ kind: 'move', moves: res.moves });
                    setExplorerClipboard(null);
                  }
                });
              },
            },
          ]
        : []),
      {
        label: '新建',
        icon: UI_ICONS.plusCircle,
        submenu: [
          {
            label: '文件夹',
            icon: UI_ICONS.folder,
            onSelect: () => void createNewDesktopEntry('folder'),
          },
          {
            label: '文本文档',
            icon: UI_ICONS.shortcut,
            onSelect: () => void createNewDesktopEntry('file', '新建文本文档.txt'),
          },
        ],
      },
      {
        label: '在终端中打开',
        icon: getAppIconSvg('terminal', 15),
        onSelect: () => store.openApp('terminal', getViewport()),
      },
      { type: 'divider' },
      {
        label: '显示设置',
        icon: UI_ICONS.displaySettings,
        onSelect: () => {
          const wid = launchShellItem('settings', { page: 'system' });
          const view = store.state.windows.find((w) => w.wid === wid);
          if (view) context.sendToInstance(view.instanceId, 'navigate', 'system');
        },
      },
      {
        label: '个性化',
        icon: UI_ICONS.personalize,
        onSelect: () => {
          const wid = launchShellItem('settings', { page: 'personalization' });
          const view = store.state.windows.find((w) => w.wid === wid);
          if (view) context.sendToInstance(view.instanceId, 'navigate', 'personalization');
        },
      },
    ]);
  }

  desktopAreaEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const iconBtn = target.closest<HTMLElement>('.w11-desktop-icon');

    closeContextMenu();
    store.closeFlyouts();

    if (iconBtn) {
      const appId = iconBtn.dataset.appId!;
      if (e.ctrlKey || e.metaKey) {
        store.toggleIconSelection(appId);
      } else if (!store.state.selectedIconIds.includes(appId)) {
        store.selectIcons([appId]);
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(iconBtn.style.left);
      const origTop = parseFloat(iconBtn.style.top);
      let moved = false;
      let longPressed = false;
      let ghostEl: HTMLElement | null = null;
      let hoveredRecycleEl: HTMLElement | null = null;
      let hoveredWinEl: HTMLElement | null = null;
      const longPressTimer =
        e.pointerType === 'touch'
          ? window.setTimeout(() => {
              if (!moved) {
                longPressed = true;
                lastTouchLongPressAt = Date.now();
                openIconContextMenu(appId, startX, startY);
              }
            }, 550)
          : 0;

      const clearHoverStates = () => {
        hoveredRecycleEl?.classList.remove('is-drop-target');
        hoveredRecycleEl = null;
        hoveredWinEl?.classList.remove('is-drop-hover');
        hoveredWinEl = null;
      };

      const hitTestTarget = (clientX: number, clientY: number) => {
        const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
        const winEl = hit?.closest<HTMLElement>('.w11-window:not(.is-minimized)') ?? null;
        const recycleEl =
          !winEl && appId !== 'recycle-bin'
            ? hit?.closest<HTMLElement>('.w11-desktop-icon[data-app-id="recycle-bin"]') ?? null
            : null;
        return { winEl, recycleEl };
      };

      const onMove = (me: PointerEvent) => {
        if (me.pointerId !== e.pointerId || longPressed) return;
        if (!moved && Math.hypot(me.clientX - startX, me.clientY - startY) < 6) return;
        if (!moved) {
          moved = true;
          if (longPressTimer) window.clearTimeout(longPressTimer);
          iconBtn.classList.add('is-dragging');
          ghostEl = document.createElement('div');
          ghostEl.className = 'w11-icon-drag-ghost';
          ghostEl.style.width = iconBtn.style.width;
          ghostEl.innerHTML = iconBtn.innerHTML;
          context.root.appendChild(ghostEl);
        }
        if (ghostEl) {
          ghostEl.style.left = `${me.clientX}px`;
          ghostEl.style.top = `${me.clientY}px`;
        }
        const { winEl, recycleEl } = hitTestTarget(me.clientX, me.clientY);
        if (hoveredRecycleEl !== recycleEl) {
          hoveredRecycleEl?.classList.remove('is-drop-target');
          hoveredRecycleEl = recycleEl;
          hoveredRecycleEl?.classList.add('is-drop-target');
        }
        if (hoveredWinEl !== winEl) {
          hoveredWinEl?.classList.remove('is-drop-hover');
          hoveredWinEl = winEl;
          hoveredWinEl?.classList.add('is-drop-hover');
        }
      };

      const cleanup = () => {
        if (longPressTimer) window.clearTimeout(longPressTimer);
        ghostEl?.remove();
        ghostEl = null;
        clearHoverStates();
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };

      const onCancel = (ce: PointerEvent) => {
        if (ce.pointerId !== e.pointerId) return;
        cleanup();
        if (moved) {
          iconBtn.classList.remove('is-dragging');
        }
      };

      const onUp = (ue: PointerEvent) => {
        if (ue.pointerId !== e.pointerId) return;
        const { winEl, recycleEl } = moved ? hitTestTarget(ue.clientX, ue.clientY) : { winEl: null, recycleEl: null };
        cleanup();
        if (longPressed) return;
        if (!moved) {
          if (ue.pointerType !== 'mouse') {
            const now = Date.now();
            if (lastTouchTap && lastTouchTap.appId === appId && now - lastTouchTap.time < 450) {
              lastTouchTap = null;
              launchShellItem(appId);
            } else {
              lastTouchTap = { appId, time: now };
            }
          }
          return;
        }
        iconBtn.classList.remove('is-dragging');

        // 1. 拖入回收站
        if (recycleEl && appId !== 'recycle-bin') {
          if (isVfsIconId(appId)) {
            const nodeId = vfsNodeIdFromIconId(appId);
            const rbId = moveNodeToRecycleBin(vfs, nodeId);
            if (rbId) pushUndo({ kind: 'recycle', recycleNodeIds: [rbId] });
            store.selectIcons([]);
            return;
          }
          const manifest = getManifestById(appId);
          if (manifest?.source === 'user') {
            void uninstallUserApp(appId).then(() => {
              context.showDesktopToast('回收站', `已移除应用“${manifest.name}”`, '应用及其本地包文件已清理。');
            });
          } else {
            context.showDesktopToast(
              '回收站',
              `无法删除系统图标“${manifest?.name ?? appId}”`,
              '系统内置图标不可移入回收站。',
            );
          }
          return;
        }

        // 2. 落在前台窗口上：激活该窗口并通知其收到图标拖放，不把图标塞到窗口背后
        if (winEl) {
          const wid = Number(winEl.dataset.wid);
          if (Number.isFinite(wid)) {
            store.focusWindow(wid);
          }
          winEl.dispatchEvent(
            new CustomEvent('w11-desktop-icon-drop', {
              bubbles: true,
              detail: { appId, manifest: getManifestById(appId) },
            }),
          );
          return;
        }

        // 3. 落在桌面空白区域：正常移动到目标网格
        const m = GRID_METRICS[store.state.iconSize];
        const { scaleX, scaleY } = getShellMetrics();
        const targetLeft = origLeft + (ue.clientX - startX) / scaleX;
        const targetTop = origTop + (ue.clientY - startY) / scaleY;
        const rawCol = (targetLeft - m.pad) / m.colW;
        const rawRow = (targetTop - m.pad) / m.rowH;
        store.moveIconToCell(
          appId,
          rawCol,
          rawRow,
          getMaxGridCols(store.state.iconSize),
          getMaxGridRows(store.state.iconSize),
        );
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      return;
    }

    // Marquee selection on empty desktop
    if (!e.ctrlKey && !e.metaKey) {
      store.selectIcons([]);
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const startLocal = toShellCoords(startX, startY);
    let active = false;
    let longPressed = false;
    const longPressTimer =
      e.pointerType === 'touch'
        ? window.setTimeout(() => {
            if (!active) {
              longPressed = true;
              lastTouchLongPressAt = Date.now();
              openDesktopContextMenu(startX, startY);
            }
          }, 550)
        : 0;

    const onMove = (me: PointerEvent) => {
      if (me.pointerId !== e.pointerId || longPressed) return;
      const rawDx = me.clientX - startX;
      const rawDy = me.clientY - startY;
      if (!active && Math.hypot(rawDx, rawDy) < 6) return;
      active = true;
      if (longPressTimer) window.clearTimeout(longPressTimer);
      const curLocal = toShellCoords(me.clientX, me.clientY);
      const left = Math.min(startLocal.x, curLocal.x);
      const top = Math.min(startLocal.y, curLocal.y);
      const width = Math.abs(curLocal.x - startLocal.x);
      const height = Math.abs(curLocal.y - startLocal.y);
      marqueeEl.style.display = 'block';
      marqueeEl.style.left = `${left}px`;
      marqueeEl.style.top = `${top}px`;
      marqueeEl.style.width = `${width}px`;
      marqueeEl.style.height = `${height}px`;

      const vLeft = Math.min(startX, me.clientX);
      const vTop = Math.min(startY, me.clientY);
      const mRect = {
        left: vLeft,
        top: vTop,
        right: vLeft + Math.abs(rawDx),
        bottom: vTop + Math.abs(rawDy),
      };
      const hitIds: string[] = [];
      iconsLayerEl.querySelectorAll<HTMLElement>('.w11-desktop-icon').forEach((el) => {
        const r = el.getBoundingClientRect();
        const intersects = !(
          r.right < mRect.left ||
          r.left > mRect.right ||
          r.bottom < mRect.top ||
          r.top > mRect.bottom
        );
        if (intersects && el.dataset.appId) hitIds.push(el.dataset.appId);
      });
      store.selectIcons(hitIds);
    };

    const onUp = (ue: PointerEvent) => {
      if (ue.pointerId !== e.pointerId) return;
      if (longPressTimer) window.clearTimeout(longPressTimer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      marqueeEl.style.display = 'none';
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });

  desktopAreaEl.addEventListener('dblclick', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-desktop-rename-input]')) return;
    const iconBtn = target.closest<HTMLElement>('.w11-desktop-icon');
    if (!iconBtn?.dataset.appId) return;
    openDesktopItem(iconBtn.dataset.appId);
  });

  // --- Context Menus (Desktop, Icon, Taskbar) ---
  desktopAreaEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (Date.now() - lastTouchLongPressAt < 800) return;
    const iconBtn = (e.target as HTMLElement).closest<HTMLElement>('.w11-desktop-icon');
    if (iconBtn?.dataset.appId) {
      openIconContextMenu(iconBtn.dataset.appId, e.clientX, e.clientY);
      return;
    }
    openDesktopContextMenu(e.clientX, e.clientY);
  });

  const ICON_SIZE_ORDER: DesktopIconSize[] = ['small', 'medium', 'large'];
  let lastWheelZoomAt = 0;

  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.deltaY === 0) return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '.w11-window, [data-start-menu], [data-quick-settings], [data-calendar-flyout], [data-context-menu]',
        )
      ) {
        return;
      }

      const now = Date.now();
      if (now - lastWheelZoomAt < 120) return;
      lastWheelZoomAt = now;

      const idx = ICON_SIZE_ORDER.indexOf(store.state.iconSize);
      const nextIdx = e.deltaY < 0 ? Math.min(ICON_SIZE_ORDER.length - 1, idx + 1) : Math.max(0, idx - 1);
      if (nextIdx !== idx) {
        const nextSize = ICON_SIZE_ORDER[nextIdx];
        store.setIconSize(nextSize, getMaxGridRows(nextSize));
      }
    },
    { passive: false },
  );

  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.closest('.w11-window')) return;

    if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
      const map: Record<string, DesktopIconSize> = { Digit2: 'large', Digit3: 'medium', Digit4: 'small' };
      const nextSize = map[e.code];
      if (nextSize) {
        e.preventDefault();
        store.setIconSize(nextSize, getMaxGridRows(nextSize));
        return;
      }
    }

    const sel = store.state.selectedIconIds;
    if (sel.length === 0) return;

    if (e.key === 'F2' && sel.length === 1 && isVfsIconId(sel[0])) {
      e.preventDefault();
      startDesktopInlineRename(vfsNodeIdFromIconId(sel[0]));
    } else if (e.key === 'Delete') {
      const vfsSel = sel.filter(isVfsIconId);
      if (vfsSel.length > 0) {
        e.preventDefault();
        const recycled: string[] = [];
        for (const id of vfsSel) {
          const rbId = moveNodeToRecycleBin(vfs, vfsNodeIdFromIconId(id));
          if (rbId) recycled.push(rbId);
        }
        if (recycled.length > 0) pushUndo({ kind: 'recycle', recycleNodeIds: recycled });
        store.selectIcons([]);
      }
    } else if (e.key === 'Enter' && sel.length === 1) {
      e.preventDefault();
      openDesktopItem(sel[0]);
    }
  });

  return { renderDesktopIcons, triggerDesktopRefresh };
}
