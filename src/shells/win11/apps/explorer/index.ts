import './explorer.css';
import { createMenuController, showModal, type OverlayMenuItem } from '../../shared/overlays';
import { installPackage as installArchive } from '../../../../wow/kernel/package-security';
import { deployment } from '../../../../wow/hal/vhost';
import { registryChanged } from '../../shell/registry';
import type { ExpFsNode } from '../../system/virtual-storage';
import type { WinAppHostContext, WinAppLifecycle, WinAppModule } from '../../types';
import { EXP_GLYPHS } from './explorer-icons';
import type {
  ExplorerPrefs,
  ExplorerTab,
  FilterKind,
  GroupBy,
  RightPaneMode,
  SortDir,
  SortKey,
  ViewMode,
} from './explorer-types';
import {
  emptyRecycleBin,
  getDisplayName,
  getExplorerClipboard,
  getRecycleBinCount,
  getRecycledRecord,
  hasUndo,
  isFavoritePath,
  isPinnedFolder,
  loadExplorerPrefs,
  loadFavorites,
  loadRecentFiles,
  moveNodeToRecycleBin,
  permanentlyDeleteRecycledItem,
  popUndo,
  pushUndo,
  recordRecentFile,
  removeRecentFile,
  restoreFromRecycleBin,
  saveExplorerPrefs,
  setExplorerClipboard,
  subscribeExplorerStore,
  toggleFavorite,
  togglePinnedFolder,
} from './explorer-store';
import {
  downloadNodeToHost,
  formatBytes,
  formatSizeColumn,
  getGroupLabel,
  isDriveDNode,
  isImageFileName,
  matchesFilterKind,
  pasteOrMoveNodes,
  renameNodeInVfs,
  resolveUserPathToNodeId,
  safeNodePath,
  searchSubtree,
  type SearchHit,
} from './explorer-vfs-helpers';
import { ExplorerBlobUrlPool, renderRightPane } from './explorer-panes';
import { openExplorerLightbox, renderGalleryView } from './explorer-gallery';
import { openExplorerPropertiesDialog } from './explorer-properties';

export type ExpLocationId = string;

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderNodeIconHtml(node: ExpFsNode, size = 16): string {
  if (node.id === 'home') return EXP_GLYPHS.homeColored;
  if (node.id === 'gallery') return EXP_GLYPHS.galleryColored;
  return `<img src="${esc(node.icon)}" alt="" width="${size}" height="${size}" draggable="false" />`;
}

function resolveInitialNodeId(ctx: WinAppHostContext): string {
  if (ctx.appId === 'this-pc') return 'this-pc';
  if (ctx.appId === 'recycle-bin') return 'recycle-bin';
  const argNode = typeof ctx.launchArgs?.nodeId === 'string' ? ctx.launchArgs.nodeId : null;
  if (argNode && ctx.shell.getVirtualStorage().getSharedTree()[argNode]) return argNode;
  return 'home';
}

export const explorerApp: WinAppModule = {
  mount(ctx: WinAppHostContext): WinAppLifecycle {
    const { container, shell } = ctx;
    const vfs = shell.getVirtualStorage();
    const nodes = vfs.getSharedTree();
    let prefs: ExplorerPrefs = loadExplorerPrefs();

    const winEl = container.closest<HTMLElement>('.w11-window');
    const titlebarEl = winEl?.querySelector<HTMLElement>('.w11-win-titlebar') ?? null;

    let destroyed = false;
    let tabSeq = 1;
    let installing = false;
    let operationStatus = '';
    let operationTimer: number | null = null;
    let addressEditMode = false;
    let inlineRenameId: string | null = null;
    let lastClickSelect: { id: string; time: number } | null = null;
    let navWidth = 204;
    let searchWidth = 252;
    const colWidths = { name: 248, modified: 138, type: 118, size: 84, location: 190 };

    const expandedTree = new Set<string>(['this-pc']);
    const panePool = new ExplorerBlobUrlPool();
    const galleryPool = new ExplorerBlobUrlPool();
    const paneToken = { current: 0 };
    const galleryToken = { current: 0 };
    const openCleanups = new Set<() => void>();

    let virtItems: Array<{ node: ExpFsNode; location?: string }> = [];
    let virtLocationKey = '';
    let virtLastStart = -1;
    let virtLastEnd = -1;
    let currentVisibleIds: string[] = [];
    let draggingIds: string[] = [];
    let suppressNextMainClick = false;
    let externalDragDepth = 0;

    const createTab = (startNodeId: string): ExplorerTab => ({
      id: `tab-${tabSeq++}`,
      nodeId: nodes[startNodeId] ? startNodeId : 'home',
      history: [nodes[startNodeId] ? startNodeId : 'home'],
      historyIndex: 0,
      selectedIds: [],
      primarySelectedId: null,
      anchorId: null,
      searchQuery: '',
      filterKind: 'all',
      homeSubTab: 'recent',
      quickAccessCollapsed: false,
      activityCollapsed: false,
      devicesCollapsed: false,
    });

    const tabs: ExplorerTab[] = [createTab(resolveInitialNodeId(ctx))];
    let activeTabId = tabs[0].id;

    // Resolve optional launchArgs.path asynchronously
    if (typeof ctx.launchArgs?.path === 'string' && ctx.launchArgs.path.trim()) {
      void resolveUserPathToNodeId(vfs, ctx.launchArgs.path).then((resolved) => {
        if (resolved && !destroyed) {
          navigateTo(resolved, true);
        }
      });
    }

    const getActiveTab = (): ExplorerTab => tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    const getNode = (id: string): ExpFsNode => nodes[id] ?? nodes['home'];
    const getDetailRowHeight = () => (prefs.compactMode ? 24 : 30);

    // Mount static Explorer shell frame
    container.innerHTML = `
      <div class="w11-exp-shell" tabindex="0" data-exp-shell>
        <input type="file" multiple class="w11-exp-hidden-file" data-exp-upload />
        <input type="file" multiple accept="image/*" class="w11-exp-hidden-file" data-exp-upload-img />
        <div class="w11-exp-navbar" data-exp-navbar>
          <div class="w11-exp-nav-btns">
            <button type="button" class="w11-exp-icon-btn" data-exp-act="back" title="后退 (Alt+←)">${EXP_GLYPHS.back}</button>
            <button type="button" class="w11-exp-icon-btn" data-exp-act="forward" title="前进 (Alt+→)">${EXP_GLYPHS.forward}</button>
            <button type="button" class="w11-exp-icon-btn" data-exp-act="up" title="上移 (Alt+↑)">${EXP_GLYPHS.up}</button>
            <button type="button" class="w11-exp-icon-btn" data-exp-act="refresh" title="刷新 (F5)">${EXP_GLYPHS.refresh}</button>
          </div>
          <div class="w11-exp-addr-box" data-exp-addr-box></div>
          <div class="w11-exp-nav-splitter" data-exp-search-split></div>
          <div class="w11-exp-search-box" data-exp-search-box>
            <input type="text" class="w11-exp-search-input" data-exp-search-input autocomplete="off" spellcheck="false" />
            <button type="button" class="w11-exp-search-clear" data-exp-search-clear title="清除搜索" hidden>${EXP_GLYPHS.clear}</button>
            <span class="w11-exp-search-ico">${EXP_GLYPHS.search}</span>
          </div>
        </div>
        <div class="w11-exp-cmdbar" data-exp-cmdbar></div>
        <div class="w11-exp-workspace" data-exp-workspace>
          <aside class="w11-exp-navpane" data-exp-navpane></aside>
          <div class="w11-exp-splitter" data-exp-nav-split></div>
          <div class="w11-exp-main-wrap" data-exp-main-wrap>
            <div class="w11-exp-banner" data-exp-banner hidden></div>
            <main class="w11-exp-main" data-exp-main></main>
            <div class="w11-exp-marquee" data-exp-marquee></div>
            <div class="w11-exp-drop-overlay" data-exp-drop-overlay hidden>
              <div class="w11-exp-drop-card">
                <div class="w11-exp-drop-ico">${EXP_GLYPHS.upload}</div>
                <strong data-exp-drop-title>释放文件以上传到此文件夹</strong>
                <small>支持多文件同时导入图片、文档、音视频与 .wow 应用包</small>
              </div>
            </div>
          </div>
          <aside class="w11-exp-right-pane" data-exp-right-pane style="display:none"></aside>
        </div>
        <footer class="w11-exp-statusbar" data-exp-statusbar></footer>
      </div>
    `;

    const shellEl = container.querySelector<HTMLElement>('[data-exp-shell]')!;
    const addrBoxEl = shellEl.querySelector<HTMLElement>('[data-exp-addr-box]')!;
    const searchBoxEl = shellEl.querySelector<HTMLElement>('[data-exp-search-box]')!;
    const searchInputEl = shellEl.querySelector<HTMLInputElement>('[data-exp-search-input]')!;
    const searchClearEl = shellEl.querySelector<HTMLButtonElement>('[data-exp-search-clear]')!;
    const cmdbarEl = shellEl.querySelector<HTMLElement>('[data-exp-cmdbar]')!;
    const navpaneEl = shellEl.querySelector<HTMLElement>('[data-exp-navpane]')!;
    const mainWrapEl = shellEl.querySelector<HTMLElement>('[data-exp-main-wrap]')!;
    const bannerEl = shellEl.querySelector<HTMLElement>('[data-exp-banner]')!;
    const mainEl = shellEl.querySelector<HTMLElement>('[data-exp-main]')!;
    const marqueeEl = shellEl.querySelector<HTMLElement>('[data-exp-marquee]')!;
    const dropOverlayEl = shellEl.querySelector<HTMLElement>('[data-exp-drop-overlay]')!;
    const rightPaneEl = shellEl.querySelector<HTMLElement>('[data-exp-right-pane]')!;
    const statusbarEl = shellEl.querySelector<HTMLElement>('[data-exp-statusbar]')!;
    const uploadInputEl = shellEl.querySelector<HTMLInputElement>('[data-exp-upload]')!;
    const uploadImgInputEl = shellEl.querySelector<HTMLInputElement>('[data-exp-upload-img]')!;

    const menuCtrl = createMenuController(shellEl);

    // Mount Titlebar Tab Strip
    let tabbarEl: HTMLElement | null = null;
    if (titlebarEl) {
      const legacyTitle = titlebarEl.querySelector<HTMLElement>('.w11-win-title');
      if (legacyTitle) legacyTitle.style.display = 'none';
      tabbarEl = document.createElement('div');
      tabbarEl.className = 'w11-exp-tabbar';
      tabbarEl.setAttribute('data-exp-tabbar', '');
      const controls = titlebarEl.querySelector('.w11-win-controls');
      if (controls) titlebarEl.insertBefore(tabbarEl, controls);
      else titlebarEl.appendChild(tabbarEl);
    }

    function flashStatus(msg: string, durationMs = 3600) {
      operationStatus = msg;
      if (operationTimer !== null) window.clearTimeout(operationTimer);
      renderStatusBar();
      if (durationMs > 0) {
        operationTimer = window.setTimeout(() => {
          operationStatus = '';
          operationTimer = null;
          if (!destroyed) renderStatusBar();
        }, durationMs);
      }
    }

    function updatePrefs(patch: Partial<ExplorerPrefs>) {
      prefs = { ...prefs, ...patch };
      saveExplorerPrefs(prefs);
      renderAll();
    }

    function setTabSelection(tab: ExplorerTab, ids: string[], primary?: string | null, anchor?: string | null) {
      const unique = Array.from(new Set(ids));
      tab.selectedIds = unique;
      tab.primarySelectedId = primary !== undefined ? primary : (unique[unique.length - 1] ?? null);
      if (anchor !== undefined) tab.anchorId = anchor;
      else if (unique.length === 1) tab.anchorId = unique[0];
    }

    function getSelectedNodes(tab: ExplorerTab): ExpFsNode[] {
      return tab.selectedIds.map((id) => nodes[id]).filter((n): n is ExpFsNode => Boolean(n));
    }

    function copyTextToClipboard(text: string, label = '已复制路径到剪贴板') {
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text).then(
          () => flashStatus(label),
          () => flashStatus(text),
        );
      } else {
        flashStatus(text);
      }
    }

    /* ---------------- Navigation ---------------- */

    function navigateTo(nodeId: string, pushHistory = true) {
      const target = nodes[nodeId];
      if (!target) return;
      if (target.kind === 'file') {
        void openNode(nodeId);
        return;
      }

      const tab = getActiveTab();
      inlineRenameId = null;
      addressEditMode = false;
      tab.nodeId = nodeId;
      tab.selectedIds = [];
      tab.primarySelectedId = null;
      tab.anchorId = null;
      tab.searchQuery = '';
      tab.filterKind = 'all';

      if (pushHistory) {
        if (tab.history[tab.historyIndex] !== nodeId) {
          tab.history = tab.history.slice(0, tab.historyIndex + 1);
          tab.history.push(nodeId);
          tab.historyIndex = tab.history.length - 1;
        }
      }

      if (isDriveDNode(nodeId)) {
        const ds = vfs.getDriveDState();
        if (ds.status === 'ready') {
          void vfs.syncDriveDFolder(nodeId).then(() => {
            if (!destroyed) renderAll();
          });
        } else if (ds.status === 'needs-auth') {
          void authorizeDriveD();
        }
      } else {
        vfs.hydrateFolder(nodes, nodeId);
      }

      // Expand ancestor chain in nav tree if inside C: or D:
      let cur: ExpFsNode | undefined = target;
      const seen = new Set<string>();
      while (cur && cur.parentId && !seen.has(cur.id)) {
        seen.add(cur.id);
        expandedTree.add(cur.parentId);
        cur = nodes[cur.parentId];
      }

      mainEl.scrollTop = 0;
      renderAll();
    }

    function goBack() {
      const tab = getActiveTab();
      if (tab.historyIndex > 0) {
        tab.historyIndex--;
        navigateTo(tab.history[tab.historyIndex], false);
      }
    }

    function goForward() {
      const tab = getActiveTab();
      if (tab.historyIndex < tab.history.length - 1) {
        tab.historyIndex++;
        navigateTo(tab.history[tab.historyIndex], false);
      }
    }

    function goUp() {
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);
      if (loc.parentId && nodes[loc.parentId]) {
        navigateTo(loc.parentId, true);
      } else if (tab.nodeId !== 'home' && tab.nodeId !== 'this-pc') {
        navigateTo('this-pc', true);
      }
    }

    function refreshCurrent() {
      const tab = getActiveTab();
      if (isDriveDNode(tab.nodeId) && vfs.getDriveDState().status === 'ready') {
        void vfs.syncDriveDFolder(tab.nodeId).then(() => {
          if (!destroyed) renderAll();
        });
      } else if (tab.nodeId === 'this-pc') {
        void shell.refreshVirtualHardware(true).then(() => {
          if (!destroyed) renderAll();
        });
      } else {
        vfs.hydrateFolder(nodes, tab.nodeId);
        renderAll();
      }
      flashStatus('已刷新', 1600);
    }

    function openInNewTab(nodeId: string, switchTo = true) {
      const next = createTab(nodeId);
      tabs.push(next);
      if (switchTo) activeTabId = next.id;
      renderAll();
    }

    function closeTab(tabId: string) {
      if (tabs.length <= 1) {
        shell.closeWindow(ctx.wid);
        return;
      }
      const idx = tabs.findIndex((t) => t.id === tabId);
      if (idx < 0) return;
      tabs.splice(idx, 1);
      if (activeTabId === tabId) {
        activeTabId = tabs[Math.max(0, idx - 1)].id;
      }
      renderAll();
    }

    /* ---------------- File Operations ---------------- */

    async function mountDriveD() {
      try {
        const res = await vfs.mountDriveD();
        if (res.status === 'ready') {
          flashStatus(`已挂载宿主机目录“${res.volumeName ?? 'D:'}”为本地磁盘 (D:)`);
          expandedTree.add('this-pc');
        } else {
          flashStatus('已取消挂载 D 盘');
        }
        renderAll();
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : '挂载 D 盘失败');
      }
    }

    async function authorizeDriveD() {
      try {
        const res = await vfs.authorizeDriveD();
        if (res.status === 'ready') {
          flashStatus(`已重新授权本地磁盘 (D:)`);
        } else {
          flashStatus('未授予 D 盘读写权限');
        }
        renderAll();
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : '授权失败');
      }
    }

    async function unmountDriveD() {
      await vfs.unmountDriveD();
      for (const t of tabs) {
        if (isDriveDNode(t.nodeId)) {
          t.nodeId = 'this-pc';
          t.selectedIds = [];
          t.primarySelectedId = null;
        }
      }
      flashStatus('已安全卸载本地磁盘 (D:)');
      renderAll();
    }

    async function installWowPackage(nodeId: string) {
      const node = nodes[nodeId];
      if (installing || node?.kind !== 'file' || !/\.wow$/i.test(node.name)) return;
      installing = true;
      flashStatus(`正在安装 ${node.name}…`, 15000);
      try {
        const blob = await vfs.readFileBlob(nodeId);
        const trusted =
          deployment().mode === 'isolated' ||
          window.confirm('单域应用可访问桌面所在源。确认信任该应用包并安装？');
        if (!trusted) {
          flashStatus('已取消安装');
          return;
        }
        const { manifest } = await installArchive(await blob.arrayBuffer(), { kind: 'sideload', trusted });
        await registryChanged();
        flashStatus(`已成功安装应用：${manifest.name}`);
      } catch (err) {
        flashStatus(`安装失败：${err instanceof Error ? err.message : String(err)}`);
      } finally {
        installing = false;
      }
    }

    async function openNode(nodeId: string) {
      const node = nodes[nodeId];
      if (!node) return;
      const tab = getActiveTab();
      if (tab.nodeId === 'recycle-bin') {
        openProperties(nodeId);
        return;
      }

      if (node.kind !== 'file') {
        navigateTo(nodeId, true);
        return;
      }

      const filePath = safeNodePath(vfs, nodeId);
      recordRecentFile({
        nodeId: node.id,
        path: filePath,
        name: node.name,
        icon: node.icon,
        typeLabel: node.typeLabel,
      });

      const lower = node.name.toLowerCase();
      if (lower.endsWith('.wow')) {
        await installWowPackage(nodeId);
        return;
      }
      if (isImageFileName(node.name)) {
        openLightboxFor(nodeId);
        return;
      }
      if (lower === 'taskmgr.exe') {
        shell.openApp('task-manager');
        return;
      }
      if (lower === 'notepad.exe') {
        shell.openApp('notepad');
        return;
      }
      if (lower === 'explorer.exe') {
        shell.openApp('explorer');
        return;
      }
      if (lower === '设置.lnk') {
        shell.openApp('settings');
        return;
      }
      if (lower.endsWith('.lnk')) {
        const apps = shell.getInstalledApps();
        const stem = node.name.replace(/\.lnk$/i, '').toLowerCase();
        const matched = apps.find((a) => a.name.toLowerCase() === stem || a.id.toLowerCase() === stem);
        if (matched) {
          shell.openApp(matched.id);
          return;
        }
      }

      try {
        const opened = await shell.openFile(filePath);
        if (opened === null) {
          // Open preview pane so the user still gets instant feedback
          if (prefs.rightPane !== 'preview') {
            updatePrefs({ rightPane: 'preview' });
          }
          flashStatus(`已在右侧预览窗格打开 ${node.name}`);
        }
      } catch {
        flashStatus(`无法打开 ${node.name}`);
      }
    }

    function openLightboxFor(nodeId: string) {
      const tab = getActiveTab();
      const siblings =
        tab.nodeId === 'gallery'
          ? currentVisibleIds
          : currentVisibleIds.filter((id) => {
              const n = nodes[id];
              return n?.kind === 'file' && isImageFileName(n.name);
            });
      const cleanup = openExplorerLightbox(shellEl, vfs, nodeId, siblings.length ? siblings : [nodeId]);
      openCleanups.add(() => cleanup());
    }

    function openProperties(nodeId: string) {
      const node = nodes[nodeId];
      if (!node) return;
      const host = shellEl.closest<HTMLElement>('.w11-shell') ?? document.body;
      const close = openExplorerPropertiesDialog({
        hostContainer: host,
        vfs,
        getHardware: () => shell.getVirtualHardware(),
        getScanDelayMs: () => 180,
        node,
        onRenamed: () => renderAll(),
        onNotify: (title, body) => void shell.showNotification({ title, body }),
      });
      openCleanups.add(close);
    }

    async function createNewEntry(kind: 'folder' | 'file', desiredName?: string, initialText?: string) {
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);
      if (!loc.writable || tab.nodeId === 'home' || tab.nodeId === 'this-pc' || tab.nodeId === 'gallery' || tab.nodeId === 'recycle-bin') {
        flashStatus('当前位置不支持新建项目');
        return;
      }
      const created = await vfs.createEntryInNode(tab.nodeId, kind, desiredName);
      if (!created || destroyed) return;
      if (kind === 'file' && typeof initialText === 'string' && initialText.length > 0) {
        created.textContent = initialText;
        created.sizeBytes = new TextEncoder().encode(initialText).length;
      }
      if (kind === 'file') {
        recordRecentFile({
          nodeId: created.id,
          path: safeNodePath(vfs, created.id),
          name: created.name,
          icon: created.icon,
          typeLabel: created.typeLabel,
        });
      }
      setTabSelection(tab, [created.id], created.id, created.id);
      inlineRenameId = isDriveDNode(created.id) ? null : created.id;
      renderAll();
      if (inlineRenameId) focusInlineRenameInput();
    }

    async function uploadFilesToFolder(targetFolderId: string, fileList: FileList | File[]) {
      const files = Array.from(fileList);
      if (files.length === 0) return;
      const target = nodes[targetFolderId];
      if (!target || !target.writable || target.kind === 'file') {
        flashStatus('当前位置不可写入，请先进入桌面、文档、图片或 D 盘');
        return;
      }
      flashStatus(`正在导入 ${files.length} 个文件…`, 10000);
      const addedIds: string[] = [];
      let failed = 0;
      for (const file of files) {
        try {
          const imported = await vfs.importFile(targetFolderId, file);
          addedIds.push(imported.id);
          recordRecentFile({
            nodeId: imported.id,
            path: safeNodePath(vfs, imported.id),
            name: imported.name,
            icon: imported.icon,
            typeLabel: imported.typeLabel,
          });
        } catch {
          failed++;
        }
      }
      if (destroyed) return;
      const tab = getActiveTab();
      if (addedIds.length > 0 && tab.nodeId === targetFolderId) {
        setTabSelection(tab, addedIds, addedIds[addedIds.length - 1], addedIds[0]);
      }
      flashStatus(
        failed > 0
          ? `已导入 ${addedIds.length} 个文件，${failed} 个失败（可能同名）`
          : `已成功导入 ${addedIds.length} 个文件到“${target.name}”`,
      );
      renderAll();
    }

    function startInlineRename(nodeId: string) {
      const node = nodes[nodeId];
      if (!node || node.kind === 'drive' || node.kind === 'root') return;
      if (isDriveDNode(nodeId)) {
        flashStatus('浏览器安全沙箱暂不支持直接重命名宿主机 D 盘条目');
        return;
      }
      const tab = getActiveTab();
      if (tab.nodeId === 'recycle-bin') return;
      inlineRenameId = nodeId;
      renderMainPane();
      focusInlineRenameInput();
    }

    function focusInlineRenameInput() {
      requestAnimationFrame(() => {
        const input = mainEl.querySelector<HTMLInputElement>('[data-exp-inline-rename]');
        if (!input) return;
        input.focus();
        const val = input.value;
        const dot = val.lastIndexOf('.');
        const node = inlineRenameId ? nodes[inlineRenameId] : null;
        if (node?.kind === 'file' && dot > 0) {
          input.setSelectionRange(0, dot);
        } else {
          input.select();
        }
      });
    }

    async function commitInlineRename(nodeId: string, nextValue: string) {
      if (inlineRenameId !== nodeId) return;
      inlineRenameId = null;
      const res = await renameNodeInVfs(vfs, nodeId, nextValue);
      if (!res.ok) {
        flashStatus(res.error ?? '重命名失败');
      } else if (res.oldName && res.oldName !== nextValue.trim()) {
        pushUndo({ kind: 'rename', nodeId, oldName: res.oldName, newName: nextValue.trim() });
        flashStatus(`已重命名为“${nextValue.trim()}”`, 2200);
      }
      renderAll();
      shellEl.focus();
    }

    function cancelInlineRename() {
      if (!inlineRenameId) return;
      inlineRenameId = null;
      renderMainPane();
      shellEl.focus();
    }

    function copyOrCutSelected(mode: 'copy' | 'cut') {
      const tab = getActiveTab();
      const ids = tab.selectedIds.filter((id) => {
        const n = nodes[id];
        return n && n.kind !== 'drive' && n.kind !== 'root';
      });
      if (ids.length === 0 || tab.nodeId === 'recycle-bin') return;
      setExplorerClipboard({ mode, nodeIds: ids });
      flashStatus(mode === 'cut' ? `已剪切 ${ids.length} 个项目` : `已复制 ${ids.length} 个项目`, 2400);
      renderCommandBar();
      renderMainPane();
    }

    async function pasteInto(targetFolderId: string) {
      const clip = getExplorerClipboard();
      if (!clip || clip.nodeIds.length === 0) return;
      const res = await pasteOrMoveNodes(vfs, clip.nodeIds, targetFolderId, clip.mode);
      if (!res.ok) {
        flashStatus(res.error ?? '粘贴失败');
        return;
      }
      if (clip.mode === 'cut') {
        if (res.moves.length > 0) pushUndo({ kind: 'move', moves: res.moves });
        setExplorerClipboard(null);
      }
      flashStatus(`已${clip.mode === 'cut' ? '移动' : '粘贴'} ${res.count} 个项目`, 2400);
      renderAll();
    }

    async function deleteSelected(permanent = false) {
      const tab = getActiveTab();
      const ids = tab.selectedIds.filter((id) => {
        const n = nodes[id];
        return n && n.kind !== 'drive' && n.kind !== 'root';
      });
      if (ids.length === 0) return;

      // Inside Recycle Bin -> permanent delete with confirm
      if (tab.nodeId === 'recycle-bin') {
        showModal(shellEl, {
          title: '永久删除',
          width: 360,
          bodyHtml: `<p class="w11-tm-modal-text">确定要永久删除所选的 ${ids.length} 个项目吗？此操作无法撤销。</p>`,
          footerButtons: [
            { label: '取消', onClick: (_, close) => close() },
            {
              label: '永久删除',
              primary: true,
              onClick: async (_, close) => {
                close();
                for (const id of ids) await permanentlyDeleteRecycledItem(vfs, id);
                setTabSelection(tab, []);
                flashStatus(`已永久删除 ${ids.length} 个项目`);
                renderAll();
              },
            },
          ],
        });
        return;
      }

      const hasDriveD = ids.some((id) => isDriveDNode(id));
      if (permanent || hasDriveD) {
        showModal(shellEl, {
          title: hasDriveD ? '删除宿主机文件' : '永久删除',
          width: 380,
          bodyHtml: `<p class="w11-tm-modal-text">确定要永久删除所选的 ${ids.length} 个项目吗？${hasDriveD ? '（D 盘映射到宿主机真实目录，将直接永久删除）' : '此操作不会经过回收站且无法撤销。'}</p>`,
          footerButtons: [
            { label: '取消', onClick: (_, close) => close() },
            {
              label: '确定删除',
              primary: true,
              onClick: async (_, close) => {
                close();
                for (const id of ids) {
                  removeRecentFile(safeNodePath(vfs, id));
                  await vfs.deleteEntryByNodeId(id);
                }
                setTabSelection(tab, []);
                flashStatus(`已永久删除 ${ids.length} 个项目`);
                renderAll();
              },
            },
          ],
        });
        return;
      }

      // Soft delete to Recycle Bin!
      const recycledIds: string[] = [];
      for (const id of ids) {
        const rbId = moveNodeToRecycleBin(vfs, id);
        if (rbId) recycledIds.push(rbId);
      }
      if (recycledIds.length > 0) {
        pushUndo({ kind: 'recycle', recycleNodeIds: recycledIds });
        setTabSelection(tab, []);
        flashStatus(`已将 ${recycledIds.length} 个项目移至回收站（按 Ctrl+Z 可撤销）`);
        renderAll();
      }
    }

    async function performUndo() {
      const action = popUndo();
      if (!action) {
        flashStatus('没有可撤销的操作', 1600);
        return;
      }
      if (action.kind === 'rename') {
        const res = await renameNodeInVfs(vfs, action.nodeId, action.oldName);
        if (res.ok) flashStatus(`已撤销重命名，恢复为“${action.oldName}”`);
      } else if (action.kind === 'recycle') {
        let restored = 0;
        for (const rbId of action.recycleNodeIds) {
          if (restoreFromRecycleBin(vfs, rbId)) restored++;
        }
        flashStatus(`已撤销删除，还原 ${restored} 个项目`);
      } else if (action.kind === 'move') {
        for (const m of action.moves) {
          await pasteOrMoveNodes(vfs, [m.nodeId], m.oldParentId, 'cut');
        }
        flashStatus(`已撤销移动 ${action.moves.length} 个项目`);
      }
      renderAll();
    }

    /* ---------------- Sorting & Data Prep ---------------- */

    function compareNodes(a: ExpFsNode, b: ExpFsNode): number {
      const dir = prefs.sortDir === 'asc' ? 1 : -1;
      const aFolder = a.kind === 'folder' || a.kind === 'drive';
      const bFolder = b.kind === 'folder' || b.kind === 'drive';
      if (aFolder !== bFolder) return aFolder ? -1 : 1;

      if (prefs.sortKey === 'modified') {
        return a.modifiedText.localeCompare(b.modifiedText) * dir;
      }
      if (prefs.sortKey === 'type') {
        const c = a.typeLabel.localeCompare(b.typeLabel, 'zh-CN');
        if (c !== 0) return c * dir;
      }
      if (prefs.sortKey === 'size') {
        const diff = (a.sizeBytes ?? -1) - (b.sizeBytes ?? -1);
        if (diff !== 0) return diff * dir;
      }
      return a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) * dir;
    }

    function getDisplayItemsForTab(tab: ExplorerTab): {
      isSearch: boolean;
      items: Array<{ node: ExpFsNode; location?: string }>;
    } {
      const q = tab.searchQuery.trim();
      if (q.length > 0 || (tab.filterKind !== 'all' && tab.nodeId !== 'home' && tab.nodeId !== 'this-pc' && tab.nodeId !== 'gallery')) {
        const hits: SearchHit[] = searchSubtree(vfs, tab.nodeId, q, tab.filterKind);
        hits.sort((a, b) => compareNodes(a.node, b.node));
        return { isSearch: q.length > 0, items: hits };
      }

      const loc = getNode(tab.nodeId);
      vfs.hydrateFolder(nodes, loc.id);
      const list = (loc.children ?? [])
        .map((id) => nodes[id])
        .filter((n): n is ExpFsNode => Boolean(n))
        .filter((n) => matchesFilterKind(n, tab.filterKind))
        .sort(compareNodes)
        .map((node) => ({ node }));
      return { isSearch: false, items: list };
    }

    /* ---------------- Rendering ---------------- */

    function renderTabBar() {
      if (!tabbarEl) return;
      tabbarEl.innerHTML =
        tabs
          .map((t) => {
            const loc = getNode(t.nodeId);
            const active = t.id === activeTabId ? ' is-active' : '';
            return `
              <div class="w11-exp-tab${active}" data-exp-tab="${t.id}" title="${esc(loc.name)}">
                <span class="w11-exp-tab-icon">${renderNodeIconHtml(loc, 16)}</span>
                <span class="w11-exp-tab-title">${esc(loc.name)}</span>
                <button type="button" class="w11-exp-tab-close" data-exp-tab-close="${t.id}" title="关闭标签页 (Ctrl+W)">${EXP_GLYPHS.close}</button>
              </div>
            `;
          })
          .join('') +
        `<button type="button" class="w11-exp-tab-new" data-exp-tab-new title="新标签页 (Ctrl+T)">${EXP_GLYPHS.plus}</button>`;

      const activeLoc = getNode(getActiveTab().nodeId);
      shell.setWindowTitle(ctx.wid, activeLoc.name);
    }

    function getBreadcrumbChain(nodeId: string): ExpFsNode[] {
      if (nodeId === 'home' || nodeId === 'gallery' || nodeId === 'this-pc' || nodeId === 'recycle-bin') {
        return [getNode(nodeId)];
      }
      const chain: ExpFsNode[] = [];
      let cur: ExpFsNode | undefined = nodes[nodeId];
      const seen = new Set<string>();
      while (cur && !seen.has(cur.id)) {
        seen.add(cur.id);
        chain.unshift(cur);
        cur = cur.parentId ? nodes[cur.parentId] : undefined;
      }
      return chain;
    }

    function renderNavAndAddress() {
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);

      const backBtn = shellEl.querySelector<HTMLButtonElement>('[data-exp-act="back"]');
      const fwdBtn = shellEl.querySelector<HTMLButtonElement>('[data-exp-act="forward"]');
      const upBtn = shellEl.querySelector<HTMLButtonElement>('[data-exp-act="up"]');
      if (backBtn) backBtn.disabled = tab.historyIndex <= 0;
      if (fwdBtn) fwdBtn.disabled = tab.historyIndex >= tab.history.length - 1;
      if (upBtn) upBtn.disabled = tab.nodeId === 'home' || tab.nodeId === 'this-pc';

      searchBoxEl.style.width = `${searchWidth}px`;
      searchInputEl.placeholder = `在 ${loc.name} 中搜索`;
      if (document.activeElement !== searchInputEl && searchInputEl.value !== tab.searchQuery) {
        searchInputEl.value = tab.searchQuery;
      }
      searchClearEl.hidden = tab.searchQuery.length === 0;

      if (addressEditMode) {
        const curPath = safeNodePath(vfs, tab.nodeId);
        addrBoxEl.classList.add('is-editing');
        addrBoxEl.innerHTML = `
          <span class="w11-exp-addr-root-ico">${renderNodeIconHtml(loc, 15)}</span>
          <input type="text" class="w11-exp-addr-input" data-exp-addr-input value="${esc(curPath)}" spellcheck="false" autocomplete="off" />
        `;
        const input = addrBoxEl.querySelector<HTMLInputElement>('[data-exp-addr-input]');
        if (input) {
          input.focus();
          input.select();
          const commit = async () => {
            const val = input.value.trim();
            addressEditMode = false;
            if (val && val !== curPath) {
              const targetId = await resolveUserPathToNodeId(vfs, val);
              if (targetId) {
                navigateTo(targetId, true);
                return;
              }
              flashStatus(`找不到路径“${val}”`, 3200);
            }
            renderNavAndAddress();
          };
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commit();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              addressEditMode = false;
              renderNavAndAddress();
              shellEl.focus();
            }
          });
          input.addEventListener('blur', () => {
            if (addressEditMode) {
              addressEditMode = false;
              renderNavAndAddress();
            }
          });
        }
        return;
      }

      addrBoxEl.classList.remove('is-editing');
      const chain = getBreadcrumbChain(tab.nodeId);
      const rootIcon =
        tab.nodeId === 'home'
          ? EXP_GLYPHS.home
          : tab.nodeId === 'gallery'
            ? EXP_GLYPHS.gallery
            : EXP_GLYPHS.pcAddr;

      addrBoxEl.innerHTML = `
        <span class="w11-exp-addr-root-ico">${rootIcon}</span>
        <span class="w11-exp-addr-sep">${EXP_GLYPHS.chevRight}</span>
        <div class="w11-exp-addr-crumbs">
          ${chain
            .map((seg, idx) => {
              const hasSubfolders = (seg.children ?? []).some((cid) => {
                const c = nodes[cid];
                return c && (c.kind === 'folder' || c.kind === 'drive');
              });
              return `
                <button type="button" class="w11-exp-addr-crumb${idx === chain.length - 1 ? ' is-current' : ''}" data-exp-crumb="${esc(seg.id)}" data-exp-drop-target="${esc(seg.id)}">${esc(seg.name)}</button>
                ${
                  hasSubfolders || idx < chain.length - 1
                    ? `<button type="button" class="w11-exp-addr-chev" data-exp-crumb-menu="${esc(seg.id)}" title="显示子文件夹">${EXP_GLYPHS.chevRight}</button>`
                    : ''
                }
              `;
            })
            .join('')}
        </div>
        <div class="w11-exp-addr-empty-hit" data-exp-addr-edit title="点击输入路径 (Alt+D)"></div>
      `;
      const crumbsEl = addrBoxEl.querySelector<HTMLElement>('.w11-exp-addr-crumbs');
      if (crumbsEl) crumbsEl.scrollLeft = crumbsEl.scrollWidth;
    }

    function renderCommandBar() {
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);
      const selNodes = getSelectedNodes(tab);
      const hasSel = selNodes.length > 0;
      const singleSel = selNodes.length === 1 ? selNodes[0] : null;
      const inRecycle = tab.nodeId === 'recycle-bin';
      const inSpecial = tab.nodeId === 'home' || tab.nodeId === 'this-pc' || tab.nodeId === 'gallery' || inRecycle;
      const canNew = Boolean(loc.writable) && !inSpecial;
      const canMutate = !inRecycle && hasSel && selNodes.every((n) => n.kind !== 'drive' && n.kind !== 'root');
      const canRename = !inRecycle && singleSel !== null && singleSel.kind !== 'drive' && singleSel.kind !== 'root' && !isDriveDNode(singleSel.id);
      const canPaste = Boolean(getExplorerClipboard()?.nodeIds.length) && canNew;
      const canExport = !inRecycle && singleSel?.kind === 'file';
      const filterActive = tab.filterKind !== 'all';

      if (inRecycle) {
        const binCount = getRecycleBinCount(vfs);
        cmdbarEl.innerHTML = `
          <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="empty-bin" ${binCount === 0 ? 'disabled' : ''}>${EXP_GLYPHS.delete}<span>清空回收站</span></button>
          <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="restore-all" ${binCount === 0 ? 'disabled' : ''}>${EXP_GLYPHS.restore}<span>还原所有项目</span></button>
          <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="restore-sel" ${!hasSel ? 'disabled' : ''}>${EXP_GLYPHS.restore}<span>还原所选项目</span></button>
          <span class="w11-exp-cmd-sep"></span>
          <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="delete" title="永久删除" ${!hasSel ? 'disabled' : ''}>${EXP_GLYPHS.delete}</button>
          <span class="w11-exp-cmd-sep"></span>
          <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="sort">${EXP_GLYPHS.sort}<span>排序</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
          <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="view">${EXP_GLYPHS.view}<span>查看</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
          <div class="w11-exp-cmd-spacer"></div>
          <button type="button" class="w11-exp-cmd-btn${prefs.rightPane === 'details' ? ' is-toggled' : ''}" data-exp-cmd="toggle-details">${EXP_GLYPHS.detailsPane}<span>详细信息</span></button>
        `;
        return;
      }

      cmdbarEl.innerHTML = `
        <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="new" ${!canNew ? 'disabled' : ''}>${EXP_GLYPHS.newCircle}<span>新建</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
        <span class="w11-exp-cmd-sep"></span>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="cut" title="剪切 (Ctrl+X)" ${!canMutate ? 'disabled' : ''}>${EXP_GLYPHS.cut}</button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="copy" title="复制 (Ctrl+C)" ${!canMutate ? 'disabled' : ''}>${EXP_GLYPHS.copy}</button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="paste" title="粘贴 (Ctrl+V)" ${!canPaste ? 'disabled' : ''}>${EXP_GLYPHS.paste}</button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="rename" title="重命名 (F2)" ${!canRename ? 'disabled' : ''}>${EXP_GLYPHS.rename}</button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="export" title="下载导出到本机" ${!canExport ? 'disabled' : ''}>${EXP_GLYPHS.share}</button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="delete" title="删除 (Del)" ${!canMutate ? 'disabled' : ''}>${EXP_GLYPHS.delete}</button>
        <span class="w11-exp-cmd-sep"></span>
        <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="sort">${EXP_GLYPHS.sort}<span>排序</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
        <button type="button" class="w11-exp-cmd-btn" data-exp-cmd="view">${EXP_GLYPHS.view}<span>查看</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
        <button type="button" class="w11-exp-cmd-btn${filterActive ? ' is-toggled' : ''}" data-exp-cmd="filter">${EXP_GLYPHS.filter}<span>筛选器</span><span class="w11-exp-cmd-caret">${EXP_GLYPHS.chevDown}</span></button>
        <button type="button" class="w11-exp-cmd-btn is-icon-only" data-exp-cmd="more" title="查看更多">${EXP_GLYPHS.more}</button>
        <div class="w11-exp-cmd-spacer"></div>
        <button type="button" class="w11-exp-cmd-btn${prefs.rightPane === 'details' ? ' is-toggled' : ''}" data-exp-cmd="toggle-details" title="详细信息窗格 (Alt+Shift+P)">${EXP_GLYPHS.detailsPane}<span>详细信息</span></button>
      `;
    }

    function renderNavPane() {
      const tab = getActiveTab();
      navpaneEl.style.width = `${navWidth}px`;

      const navRow = (
        id: string,
        opts: { depth?: number; expandable?: boolean; pinned?: boolean; badge?: string } = {},
      ): string => {
        const node = nodes[id];
        if (!node) return '';
        const depth = opts.depth ?? 0;
        const active = tab.nodeId === id ? ' is-active' : '';
        const expanded = expandedTree.has(id);
        const padLeft = 8 + depth * 14;
        const dropAttr = node.writable || id === 'recycle-bin' ? ` data-exp-drop-target="${esc(id)}"` : '';
        return `
          <div class="w11-exp-nav-item${active}" style="padding-left:${padLeft}px" data-exp-nav="${esc(id)}"${dropAttr}>
            ${
              opts.expandable
                ? `<button type="button" class="w11-exp-nav-chev" data-exp-tree-toggle="${esc(id)}" aria-label="展开或折叠">${expanded ? EXP_GLYPHS.chevDown : EXP_GLYPHS.chevRight}</button>`
                : `<span class="w11-exp-nav-chev is-empty"></span>`
            }
            <span class="w11-exp-nav-ico">${renderNodeIconHtml(node, 16)}</span>
            <span class="w11-exp-nav-label">${esc(node.name)}</span>
            ${opts.badge ? `<span class="w11-exp-nav-badge">${esc(opts.badge)}</span>` : ''}
            ${opts.pinned ? `<span class="w11-exp-nav-pin" title="已固定到快速访问">${EXP_GLYPHS.pin}</span>` : ''}
          </div>
        `;
      };

      const renderDriveChildren = (driveId: string): string => {
        if (!expandedTree.has(driveId)) return '';
        const drv = nodes[driveId];
        if (!drv) return '';
        vfs.hydrateFolder(nodes, driveId);
        const subFolders = (drv.children ?? [])
          .map((cid) => nodes[cid])
          .filter((n): n is ExpFsNode => Boolean(n && n.kind === 'folder'))
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
          .slice(0, 40);
        return subFolders.map((f) => navRow(f.id, { depth: 2 })).join('');
      };

      const pinnedIds = prefs.pinnedFolderIds.filter((id) => Boolean(nodes[id]));
      const thisPcDrives = (nodes['this-pc']?.children ?? []).filter((id) => Boolean(nodes[id]));
      const binCount = getRecycleBinCount(vfs);

      navpaneEl.innerHTML = `
        <div class="w11-exp-nav-group">
          ${navRow('home')}
          ${navRow('gallery')}
        </div>
        <div class="w11-exp-nav-sep"></div>
        <div class="w11-exp-nav-group">
          ${pinnedIds.map((id) => navRow(id, { pinned: true })).join('')}
        </div>
        <div class="w11-exp-nav-sep"></div>
        <div class="w11-exp-nav-group">
          ${navRow('this-pc', { expandable: true })}
          ${
            expandedTree.has('this-pc')
              ? thisPcDrives
                  .map(
                    (drvId) =>
                      navRow(drvId, { depth: 1, expandable: true }) + renderDriveChildren(drvId),
                  )
                  .join('')
              : ''
          }
          ${navRow('recycle-bin', { badge: binCount > 0 ? String(binCount) : undefined })}
        </div>
      `;
    }

    function renderHomeView(tab: ExplorerTab): number {
      const pinnedNodes = prefs.pinnedFolderIds
        .map((id) => nodes[id])
        .filter((n): n is ExpFsNode => Boolean(n));

      const recentList = loadRecentFiles();
      const favList = loadFavorites();

      const activityHtml =
        tab.homeSubTab === 'recent'
          ? recentList.length > 0
            ? `
              <div class="w11-exp-home-list">
                ${recentList
                  .map((r) => {
                    const exists = Boolean(nodes[r.nodeId]);
                    const selected = tab.selectedIds.includes(r.nodeId) ? ' is-selected' : '';
                    return `
                      <div class="w11-exp-home-list-row${selected}${!exists ? ' is-stale' : ''}" data-exp-item="${esc(r.nodeId)}" data-exp-home-path="${esc(r.path)}">
                        <img src="${esc(r.icon)}" alt="" width="18" height="18" draggable="false" />
                        <span class="w11-exp-home-list-name">${esc(r.name)}</span>
                        <span class="w11-exp-home-list-path" title="${esc(r.path)}">${esc(r.path)}</span>
                        <span class="w11-exp-home-list-type">${esc(r.typeLabel)}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : `
              <div class="w11-exp-quick-empty">
                ${EXP_GLYPHS.emptyRecent}
                <p>你的最近活动将显示在此处</p>
                <small>打开、创建或导入的文件会自动出现在这里，方便快速续接</small>
              </div>
            `
          : favList.length > 0
            ? `
              <div class="w11-exp-home-list">
                ${favList
                  .map((f) => {
                    const selected = tab.selectedIds.includes(f.nodeId) ? ' is-selected' : '';
                    return `
                      <div class="w11-exp-home-list-row${selected}" data-exp-item="${esc(f.nodeId)}" data-exp-home-path="${esc(f.path)}">
                        <img src="${esc(f.icon)}" alt="" width="18" height="18" draggable="false" />
                        <span class="w11-exp-home-list-name">${esc(f.name)}</span>
                        <span class="w11-exp-home-list-path" title="${esc(f.path)}">${esc(f.path)}</span>
                        <span class="w11-exp-home-list-star" title="已收藏">${EXP_GLYPHS.starFill}</span>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            `
            : `
              <div class="w11-exp-quick-empty">
                <div class="w11-exp-quick-empty-star">${EXP_GLYPHS.star}</div>
                <p>尚未收藏任何文件或文件夹</p>
                <small>右键任意文件或在“详细信息”窗格中点击星标即可添加到收藏夹</small>
              </div>
            `;

      currentVisibleIds = pinnedNodes.map((n) => n.id);
      mainEl.innerHTML = `
        <div class="w11-exp-quick-access">
          <button type="button" class="w11-exp-section-toggle" data-exp-home-toggle="quick">
            <span class="w11-exp-section-chev">${tab.quickAccessCollapsed ? EXP_GLYPHS.chevRight : EXP_GLYPHS.chevDown}</span>
            <span>快速访问</span>
          </button>
          ${
            tab.quickAccessCollapsed
              ? ''
              : `
                <div class="w11-exp-quick-grid">
                  ${pinnedNodes
                    .map((n) => {
                      const sel = tab.selectedIds.includes(n.id) ? ' is-selected' : '';
                      return `
                        <button type="button" class="w11-exp-quick-tile${sel}" data-exp-item="${esc(n.id)}" data-exp-open="${esc(n.id)}" data-exp-drop-target="${esc(n.id)}">
                          <img src="${esc(n.icon)}" alt="" draggable="false" />
                          <span class="w11-exp-quick-tile-meta">
                            <strong>${esc(n.name)}</strong>
                            <small>本地存储</small>
                            <i class="w11-exp-quick-pin">${EXP_GLYPHS.pin}</i>
                          </span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              `
          }

          <div class="w11-exp-home-activity-head">
            <button type="button" class="w11-exp-section-chev-btn" data-exp-home-toggle="activity" aria-label="展开或折叠">
              ${tab.activityCollapsed ? EXP_GLYPHS.chevRight : EXP_GLYPHS.chevDown}
            </button>
            <div class="w11-exp-quick-actions" role="tablist">
              <button type="button" role="tab" class="${tab.homeSubTab === 'recent' ? 'is-active' : ''}" data-exp-home-tab="recent">
                <span class="w11-exp-qa-ico">${EXP_GLYPHS.clock}</span>
                <span>最近使用的文件${recentList.length > 0 ? ` (${recentList.length})` : ''}</span>
              </button>
              <button type="button" role="tab" class="${tab.homeSubTab === 'favorites' ? 'is-active' : ''}" data-exp-home-tab="favorites">
                <span class="w11-exp-qa-ico">${EXP_GLYPHS.star}</span>
                <span>收藏夹${favList.length > 0 ? ` (${favList.length})` : ''}</span>
              </button>
            </div>
          </div>
          ${tab.activityCollapsed ? '' : activityHtml}
        </div>
      `;

      return pinnedNodes.length;
    }

    function renderThisPcView(tab: ExplorerTab): number {
      const statsC = vfs.computeDiskCStats(shell.getVirtualHardware());
      const driveDState = vfs.getDriveDState();
      const driveNodes = (nodes['this-pc']?.children ?? [])
        .map((id) => nodes[id])
        .filter((n): n is ExpFsNode => Boolean(n));

      currentVisibleIds = driveNodes.map((n) => n.id);
      mainEl.innerHTML = `
        <div class="w11-exp-thispc-wrap">
          <button type="button" class="w11-exp-section-toggle" data-exp-home-toggle="devices">
            <span class="w11-exp-section-chev">${tab.devicesCollapsed ? EXP_GLYPHS.chevRight : EXP_GLYPHS.chevDown}</span>
            <span>设备和驱动器</span>
          </button>
          ${
            tab.devicesCollapsed
              ? ''
              : `
                <div class="w11-exp-drives-grid">
                  ${driveNodes
                    .map((drv) => {
                      const sel = tab.selectedIds.includes(drv.id) ? ' is-selected' : '';
                      if (drv.id === 'drive-c') {
                        return `
                          <button type="button" class="w11-exp-drive-tile${sel}" data-exp-item="drive-c" data-exp-open="drive-c" data-exp-drop-target="drive-c">
                            <span class="w11-exp-drive-ico"><img src="${esc(drv.icon)}" alt="" draggable="false" /></span>
                            <span class="w11-exp-drive-meta">
                              <span class="w11-exp-drive-title">${esc(drv.name)}</span>
                              <span class="w11-exp-drive-bar"><span class="w11-exp-drive-bar-fill${statsC.isWarn ? ' is-warn' : ''}" style="width:${Math.max(4, statsC.usedPct).toFixed(1)}%"></span></span>
                              <span class="w11-exp-drive-sub">${statsC.freeText} 可用，共 ${statsC.totalText}</span>
                            </span>
                          </button>
                        `;
                      }
                      const isNeedsAuth = driveDState.status === 'needs-auth';
                      return `
                        <button type="button" class="w11-exp-drive-tile${sel}" data-exp-item="drive-d" data-exp-open="drive-d" data-exp-drop-target="drive-d">
                          <span class="w11-exp-drive-ico"><img src="${esc(drv.icon)}" alt="" draggable="false" /></span>
                          <span class="w11-exp-drive-meta">
                            <span class="w11-exp-drive-title">${esc(drv.name)}</span>
                            <span class="w11-exp-drive-bar"><span class="w11-exp-drive-bar-fill" style="width:${isNeedsAuth ? '0' : '28'}%"></span></span>
                            <span class="w11-exp-drive-sub">${isNeedsAuth ? '等待重新授权宿主机目录' : `已挂载：${esc(driveDState.volumeName ?? '本地目录')}`}</span>
                          </span>
                        </button>
                      `;
                    })
                    .join('')}
                  ${
                    driveDState.status === 'unmounted'
                      ? `
                        <button type="button" class="w11-exp-drive-mount-card" data-exp-act="mount-d">
                          <span class="w11-exp-drive-mount-ico">${EXP_GLYPHS.drive}</span>
                          <span class="w11-exp-drive-meta">
                            <span class="w11-exp-drive-title">挂载本地目录为 D 盘</span>
                            <span class="w11-exp-drive-sub">直通读写宿主机真实文件夹</span>
                          </span>
                        </button>
                      `
                      : ''
                  }
                </div>
              `
          }
        </div>
      `;
      return driveNodes.length;
    }

    function buildDetailsRowsHtml(
      items: Array<{ node: ExpFsNode; location?: string }>,
      tab: ExplorerTab,
      showLocation: boolean,
      scrollTop: number,
      viewportHeight: number,
    ): { html: string; start: number; end: number } {
      const rowH = getDetailRowHeight();
      const total = items.length;
      const start = Math.max(0, Math.floor(scrollTop / rowH) - 10);
      const end = Math.min(total, Math.ceil((scrollTop + viewportHeight) / rowH) + 12);
      const topPad = start * rowH;
      const botPad = Math.max(0, (total - end) * rowH);
      const clip = getExplorerClipboard();
      const cutSet = clip?.mode === 'cut' ? new Set(clip.nodeIds) : null;
      const colSpan = (prefs.showCheckboxes ? 1 : 0) + (showLocation ? 5 : 4);

      const parts: string[] = [];
      if (topPad > 0) parts.push(`<tr class="w11-exp-spacer"><td colspan="${colSpan}" style="height:${topPad}px"></td></tr>`);

      for (let i = start; i < end; i++) {
        const { node, location } = items[i];
        const selected = tab.selectedIds.includes(node.id);
        const isCut = cutSet?.has(node.id) ?? false;
        const isRenaming = inlineRenameId === node.id;
        const displayName = getDisplayName(node, prefs.showExtensions);
        const dropAttr = node.kind === 'folder' && node.writable ? ` data-exp-drop-target="${esc(node.id)}"` : '';
        const dragAttr = tab.nodeId !== 'recycle-bin' && node.kind !== 'drive' && node.kind !== 'root' ? ' draggable="true"' : '';
        const recycledRec = tab.nodeId === 'recycle-bin' ? getRecycledRecord(node.id) : undefined;
        const locCol = recycledRec ? recycledRec.originalPath : (location ?? '');

        parts.push(`
          <tr class="w11-exp-details-row${selected ? ' is-selected' : ''}${isCut ? ' is-cut' : ''}" data-exp-item="${esc(node.id)}" data-exp-open="${esc(node.id)}"${dropAttr}${dragAttr}>
            ${
              prefs.showCheckboxes
                ? `<td class="w11-exp-col-chk"><input type="checkbox" class="w11-exp-row-chk" data-exp-chk="${esc(node.id)}" ${selected ? 'checked' : ''} /></td>`
                : ''
            }
            <td class="w11-exp-col-name">
              <span class="w11-exp-details-name">
                <img src="${esc(node.icon)}" alt="" draggable="false" />
                ${
                  isRenaming
                    ? `<input type="text" class="w11-exp-inline-input" data-exp-inline-rename="${esc(node.id)}" value="${esc(node.name)}" />`
                    : `<span class="w11-exp-item-label" data-exp-rename-hit="${esc(node.id)}">${esc(displayName)}</span>`
                }
              </span>
            </td>
            ${showLocation ? `<td class="w11-exp-col-loc" title="${esc(locCol)}">${esc(locCol)}</td>` : ''}
            <td>${esc(node.modifiedText || '')}</td>
            <td>${esc(node.typeLabel)}</td>
            <td style="text-align:right">${node.kind === 'file' ? esc(formatSizeColumn(node.sizeBytes)) : ''}</td>
          </tr>
        `);
      }

      if (botPad > 0) parts.push(`<tr class="w11-exp-spacer"><td colspan="${colSpan}" style="height:${botPad}px"></td></tr>`);
      return { html: parts.join(''), start, end };
    }

    function renderFolderItems(tab: ExplorerTab): number {
      const { isSearch, items } = getDisplayItemsForTab(tab);
      const inRecycle = tab.nodeId === 'recycle-bin';
      const showLocation = isSearch || inRecycle;
      currentVisibleIds = items.map((x) => x.node.id);

      // Contextual banner (Search / Filter / Recycle Bin)
      if (isSearch || tab.filterKind !== 'all') {
        const filterNames: Record<FilterKind, string> = {
          all: '全部',
          folder: '文件夹',
          doc: '文档与代码',
          image: '图像',
          app: '应用与脚本',
        };
        bannerEl.hidden = false;
        bannerEl.innerHTML = `
          <div class="w11-exp-banner-left">
            ${EXP_GLYPHS.search}
            <span>${isSearch ? `“${esc(tab.searchQuery)}” 的搜索结果` : `按类型筛选：${filterNames[tab.filterKind]}`}（共 ${items.length} 项）</span>
          </div>
          <div class="w11-exp-banner-chips">
            ${(['all', 'folder', 'doc', 'image', 'app'] as FilterKind[])
              .map(
                (k) =>
                  `<button type="button" class="w11-exp-filter-chip${tab.filterKind === k ? ' is-active' : ''}" data-exp-filter-chip="${k}">${filterNames[k]}</button>`,
              )
              .join('')}
            <button type="button" class="w11-exp-banner-clear" data-exp-clear-search>清除</button>
          </div>
        `;
      } else if (inRecycle) {
        bannerEl.hidden = false;
        bannerEl.innerHTML = `
          <div class="w11-exp-banner-left">
            ${EXP_GLYPHS.info}
            <span>回收站中的项目可随时还原到原路径，或永久清空释放空间。</span>
          </div>
        `;
      } else {
        bannerEl.hidden = true;
        bannerEl.innerHTML = '';
      }

      if (items.length === 0) {
        virtItems = [];
        const loc = getNode(tab.nodeId);
        mainEl.innerHTML = `
          <div class="w11-exp-empty-folder">
            <div class="w11-exp-empty-ico">${isSearch ? EXP_GLYPHS.search : EXP_GLYPHS.folderOpen}</div>
            <div>${isSearch ? '没有找到匹配的项目。' : inRecycle ? '回收站为空。' : '此文件夹为空。'}</div>
            ${
              !isSearch && !inRecycle && loc.writable
                ? `<div class="w11-exp-empty-hint">拖入本地文件或右键选择“新建”来开始使用</div>`
                : ''
            }
          </div>
        `;
        return 0;
      }

      const mode = prefs.viewMode;
      const clip = getExplorerClipboard();
      const cutSet = clip?.mode === 'cut' ? new Set(clip.nodeIds) : null;

      // Grouped rendering (when groupBy !== 'none' and not huge)
      if (prefs.groupBy !== 'none' && items.length <= 1500) {
        virtItems = [];
        const groups = new Map<string, Array<{ node: ExpFsNode; location?: string }>>();
        for (const entry of items) {
          const g = getGroupLabel(entry.node, prefs.groupBy);
          const list = groups.get(g) ?? [];
          list.push(entry);
          groups.set(g, list);
        }
        let html = '<div class="w11-exp-grouped-wrap">';
        for (const [label, groupEntries] of groups) {
          html += `
            <div class="w11-exp-group-block">
              <div class="w11-exp-group-title">${esc(label)} <span>(${groupEntries.length})</span></div>
              ${renderCardsOrSimpleRows(groupEntries, tab, mode, cutSet)}
            </div>
          `;
        }
        html += '</div>';
        mainEl.innerHTML = html;
        return items.length;
      }

      // Virtualized Details Table (handles 200k+ Windows files effortlessly)
      if (mode === 'details') {
        virtItems = items;
        const locKey = `${tab.id}:${tab.nodeId}:${tab.searchQuery}:${tab.filterKind}:${prefs.sortKey}:${prefs.sortDir}`;
        const sameLoc = virtLocationKey === locKey;
        const st = sameLoc ? mainEl.scrollTop : 0;
        const vh = mainEl.clientHeight > 0 ? mainEl.clientHeight : 560;
        virtLocationKey = locKey;
        const { html: rowsHtml, start, end } = buildDetailsRowsHtml(items, tab, showLocation, st, vh);
        virtLastStart = start;
        virtLastEnd = end;

        const sortGlyph = prefs.sortDir === 'asc' ? EXP_GLYPHS.chevUp : EXP_GLYPHS.chevDown;
        const thCell = (key: SortKey, label: string, width: number, alignRight = false) => `
          <th class="w11-exp-sortable-th${prefs.sortKey === key ? ' is-sorted' : ''}" style="width:${width}px${alignRight ? ';text-align:right' : ''}" data-exp-sort-col="${key}">
            ${prefs.sortKey === key ? `<span class="w11-exp-sort-caret">${sortGlyph}</span>` : ''}
            <span>${label}</span>
            <span class="w11-exp-col-resizer" data-exp-col-resize="${key}"></span>
          </th>
        `;

        mainEl.innerHTML = `
          <table class="w11-exp-details-table${prefs.compactMode ? ' is-compact' : ''}">
            <thead>
              <tr>
                ${prefs.showCheckboxes ? `<th class="w11-exp-col-chk"><input type="checkbox" class="w11-exp-row-chk" data-exp-chk-all ${tab.selectedIds.length === items.length && items.length > 0 ? 'checked' : ''} /></th>` : ''}
                ${thCell('name', '名称', colWidths.name)}
                ${showLocation ? `<th style="width:${colWidths.location}px">${inRecycle ? '原位置' : '所在文件夹'}</th>` : ''}
                ${thCell('modified', inRecycle ? '删除日期' : '修改日期', colWidths.modified)}
                ${thCell('type', '类型', colWidths.type)}
                ${thCell('size', '大小', colWidths.size, true)}
              </tr>
            </thead>
            <tbody data-exp-virt-tbody>${rowsHtml}</tbody>
          </table>
        `;
        return items.length;
      }

      virtItems = [];
      const capped = items.length > 2000 ? items.slice(0, 2000) : items;
      mainEl.innerHTML = renderCardsOrSimpleRows(capped, tab, mode, cutSet);
      return items.length;
    }

    function renderCardsOrSimpleRows(
      entries: Array<{ node: ExpFsNode; location?: string }>,
      tab: ExplorerTab,
      mode: ViewMode,
      cutSet: Set<string> | null,
    ): string {
      const modeCls =
        mode === 'extra-large'
          ? ' is-xlarge'
          : mode === 'large'
            ? ' is-large'
            : mode === 'small'
              ? ' is-small'
              : mode === 'list'
                ? ' is-list'
                : mode === 'tiles'
                  ? ' is-tiles'
                  : '';

      return `
        <div class="w11-exp-items-grid${modeCls}${prefs.compactMode ? ' is-compact' : ''}">
          ${entries
            .map(({ node }) => {
              const sel = tab.selectedIds.includes(node.id);
              const isCut = cutSet?.has(node.id) ?? false;
              const isRenaming = inlineRenameId === node.id;
              const displayName = getDisplayName(node, prefs.showExtensions);
              const dropAttr = node.kind === 'folder' && node.writable ? ` data-exp-drop-target="${esc(node.id)}"` : '';
              const dragAttr = tab.nodeId !== 'recycle-bin' && node.kind !== 'drive' && node.kind !== 'root' ? ' draggable="true"' : '';
              return `
                <div class="w11-exp-item-card${sel ? ' is-selected' : ''}${isCut ? ' is-cut' : ''}" data-exp-item="${esc(node.id)}" data-exp-open="${esc(node.id)}"${dropAttr}${dragAttr}>
                  ${
                    prefs.showCheckboxes
                      ? `<input type="checkbox" class="w11-exp-card-chk" data-exp-chk="${esc(node.id)}" ${sel ? 'checked' : ''} />`
                      : ''
                  }
                  <img src="${esc(node.icon)}" alt="" draggable="false" />
                  <div class="w11-exp-item-card-text">
                    ${
                      isRenaming
                        ? `<input type="text" class="w11-exp-inline-input" data-exp-inline-rename="${esc(node.id)}" value="${esc(node.name)}" />`
                        : `<span class="w11-exp-item-name" data-exp-rename-hit="${esc(node.id)}">${esc(displayName)}</span>`
                    }
                    ${
                      mode === 'tiles'
                        ? `<small class="w11-exp-item-sub">${esc(node.typeLabel)}${node.kind === 'file' && node.sizeBytes ? ` · ${formatSizeColumn(node.sizeBytes)}` : ''}</small>`
                        : ''
                    }
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    let lastVisibleCount = 0;

    function renderMainPane() {
      const tab = getActiveTab();
      galleryPool.revokeAll();

      if (tab.nodeId === 'home' && !tab.searchQuery.trim()) {
        bannerEl.hidden = true;
        virtItems = [];
        lastVisibleCount = renderHomeView(tab);
      } else if (tab.nodeId === 'this-pc' && !tab.searchQuery.trim()) {
        bannerEl.hidden = true;
        virtItems = [];
        lastVisibleCount = renderThisPcView(tab);
      } else if (tab.nodeId === 'gallery' && !tab.searchQuery.trim()) {
        bannerEl.hidden = true;
        virtItems = [];
        lastVisibleCount = renderGalleryView(
          mainEl,
          {
            vfs,
            selectedIds: new Set(tab.selectedIds),
            zoom: prefs.galleryZoom,
            pool: galleryPool,
            onSelect: (id, additive) => {
              if (additive) {
                const next = tab.selectedIds.includes(id)
                  ? tab.selectedIds.filter((x) => x !== id)
                  : [...tab.selectedIds, id];
                setTabSelection(tab, next, id);
              } else {
                setTabSelection(tab, [id], id, id);
              }
              syncSelectionOnly();
            },
            onZoomChange: (zoom) => {
              prefs = { ...prefs, galleryZoom: zoom };
              saveExplorerPrefs(prefs);
            },
            onImportPhotos: () => uploadImgInputEl.click(),
            onOpenLightbox: (id) => openLightboxFor(id),
            onItemContextMenu: (e, id) => openItemContextMenu(e, id),
          },
          galleryToken,
        );
        currentVisibleIds = Array.from(mainEl.querySelectorAll<HTMLElement>('[data-gal-id]')).map(
          (el) => el.dataset.galId!,
        );
      } else {
        lastVisibleCount = renderFolderItems(tab);
      }

      renderSidePane();
      renderStatusBar();
    }

    function renderSidePane() {
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);
      renderRightPane(
        rightPaneEl,
        prefs.rightPane,
        loc,
        getSelectedNodes(tab),
        lastVisibleCount,
        panePool,
        {
          vfs,
          getHardware: () => shell.getVirtualHardware(),
          onOpenNode: (id) => void openNode(id),
          onShowProperties: (id) => openProperties(id),
          onCopyPath: (path) => copyTextToClipboard(path),
          onMountDriveD: () => void mountDriveD(),
          onAuthorizeDriveD: () => void authorizeDriveD(),
          onUnmountDriveD: () => void unmountDriveD(),
          onRestoreRecycled: (rbId) => {
            if (restoreFromRecycleBin(vfs, rbId)) {
              setTabSelection(tab, []);
              flashStatus('已还原项目');
              renderAll();
            }
          },
          onOpenLightbox: (id) => openLightboxFor(id),
          onRefreshPane: () => {
            renderSidePane();
            if (tab.nodeId === 'home') renderMainPane();
          },
        },
        paneToken,
      );
    }

    function renderStatusBar() {
      const tab = getActiveTab();
      const selNodes = getSelectedNodes(tab);
      const selBytes = selNodes.reduce((sum, n) => sum + (n.kind === 'file' ? (n.sizeBytes ?? 0) : 0), 0);
      const isSpecial = tab.nodeId === 'home' || tab.nodeId === 'this-pc' || tab.nodeId === 'gallery';

      statusbarEl.innerHTML = `
        <div class="w11-exp-status-left">
          <span>${lastVisibleCount.toLocaleString()} 个项目</span>
          <span class="w11-exp-status-sep">|</span>
          ${
            selNodes.length > 0
              ? `<span>选中 ${selNodes.length} 个项目${selBytes > 0 ? ` (${formatBytes(selBytes)})` : ''}</span><span class="w11-exp-status-sep">|</span>`
              : ''
          }
          ${operationStatus ? `<span class="w11-exp-status-msg">${esc(operationStatus)}</span>` : ''}
        </div>
        <div class="w11-exp-status-views">
          <button type="button" class="w11-exp-view-btn${!isSpecial && prefs.viewMode === 'details' ? ' is-active' : ''}" data-exp-quick-view="details" title="详细信息视图">${EXP_GLYPHS.viewDetails}</button>
          <button type="button" class="w11-exp-view-btn${!isSpecial && prefs.viewMode === 'large' ? ' is-active' : ''}" data-exp-quick-view="large" title="大图标视图">${EXP_GLYPHS.viewGrid}</button>
        </div>
      `;
    }

    function syncSelectionOnly() {
      const tab = getActiveTab();
      const selSet = new Set(tab.selectedIds);
      mainEl.querySelectorAll<HTMLElement>('[data-exp-item], [data-gal-id]').forEach((el) => {
        const id = el.dataset.expItem ?? el.dataset.galId ?? '';
        const isSel = selSet.has(id);
        el.classList.toggle('is-selected', isSel);
        const chk = el.querySelector<HTMLInputElement>('[data-exp-chk]');
        if (chk) chk.checked = isSel;
      });
      const chkAll = mainEl.querySelector<HTMLInputElement>('[data-exp-chk-all]');
      if (chkAll) {
        chkAll.checked = currentVisibleIds.length > 0 && tab.selectedIds.length === currentVisibleIds.length;
      }
      renderCommandBar();
      renderSidePane();
      renderStatusBar();
    }

    function renderAll() {
      if (destroyed) return;
      renderTabBar();
      renderNavAndAddress();
      renderCommandBar();
      renderNavPane();
      renderMainPane();
    }

    /* ---------------- Menus ---------------- */

    function buildSortMenu(): OverlayMenuItem[] {
      const sortOpts: Array<{ key: SortKey; label: string }> = [
        { key: 'name', label: '名称' },
        { key: 'modified', label: '修改日期' },
        { key: 'type', label: '类型' },
        { key: 'size', label: '大小' },
      ];
      const groupOpts: Array<{ key: GroupBy; label: string }> = [
        { key: 'none', label: '(无)' },
        { key: 'type', label: '类型' },
        { key: 'modified', label: '修改日期' },
      ];
      return [
        ...sortOpts.map((o) => ({
          label: o.label,
          checked: prefs.sortKey === o.key,
          checkedType: 'radio' as const,
          onSelect: () => updatePrefs({ sortKey: o.key }),
        })),
        { type: 'divider' as const },
        {
          label: '递增',
          checked: prefs.sortDir === 'asc',
          checkedType: 'radio' as const,
          onSelect: () => updatePrefs({ sortDir: 'asc' }),
        },
        {
          label: '递减',
          checked: prefs.sortDir === 'desc',
          checkedType: 'radio' as const,
          onSelect: () => updatePrefs({ sortDir: 'desc' }),
        },
        { type: 'divider' as const },
        {
          label: '分组依据',
          submenu: groupOpts.map((g) => ({
            label: g.label,
            checked: prefs.groupBy === g.key,
            checkedType: 'radio' as const,
            onSelect: () => updatePrefs({ groupBy: g.key }),
          })),
        },
      ];
    }

    function buildViewMenu(): OverlayMenuItem[] {
      const modes: Array<{ key: ViewMode; label: string }> = [
        { key: 'extra-large', label: '超大图标' },
        { key: 'large', label: '大图标' },
        { key: 'medium', label: '中等图标' },
        { key: 'small', label: '小图标' },
        { key: 'list', label: '列表' },
        { key: 'details', label: '详细信息' },
        { key: 'tiles', label: '平铺' },
      ];
      return [
        ...modes.map((m) => ({
          label: m.label,
          checked: prefs.viewMode === m.key,
          checkedType: 'radio' as const,
          onSelect: () => updatePrefs({ viewMode: m.key }),
        })),
        { type: 'divider' as const },
        {
          label: '紧凑视图',
          checked: prefs.compactMode,
          onSelect: () => updatePrefs({ compactMode: !prefs.compactMode }),
        },
        {
          label: '显示',
          submenu: [
            {
              label: '详细信息窗格',
              shortcut: 'Alt+Shift+P',
              checked: prefs.rightPane === 'details',
              onSelect: () => updatePrefs({ rightPane: prefs.rightPane === 'details' ? 'none' : 'details' }),
            },
            {
              label: '预览窗格',
              shortcut: 'Alt+P',
              checked: prefs.rightPane === 'preview',
              onSelect: () => updatePrefs({ rightPane: prefs.rightPane === 'preview' ? 'none' : 'preview' }),
            },
            { type: 'divider' as const },
            {
              label: '项目复选框',
              checked: prefs.showCheckboxes,
              onSelect: () => updatePrefs({ showCheckboxes: !prefs.showCheckboxes }),
            },
            {
              label: '文件扩展名',
              checked: prefs.showExtensions,
              onSelect: () => updatePrefs({ showExtensions: !prefs.showExtensions }),
            },
          ],
        },
      ];
    }

    function openItemContextMenu(e: MouseEvent, itemId: string) {
      const tab = getActiveTab();
      const itemNode = nodes[itemId];
      if (!itemNode) return;
      if (!tab.selectedIds.includes(itemId)) {
        setTabSelection(tab, [itemId], itemId, itemId);
        syncSelectionOnly();
      }

      const selCount = tab.selectedIds.length;
      const inRecycle = tab.nodeId === 'recycle-bin';
      if (inRecycle) {
        menuCtrl.openAt(e.clientX, e.clientY, [
          {
            label: selCount > 1 ? `还原这 ${selCount} 个项目` : '还原',
            onSelect: () => {
              let c = 0;
              for (const id of [...tab.selectedIds]) if (restoreFromRecycleBin(vfs, id)) c++;
              setTabSelection(tab, []);
              flashStatus(`已还原 ${c} 个项目`);
              renderAll();
            },
          },
          { type: 'divider' },
          { label: '永久删除', shortcut: 'Del', onSelect: () => void deleteSelected(true) },
          { type: 'divider' },
          { label: '属性', shortcut: 'Alt+Enter', onSelect: () => openProperties(itemId) },
        ]);
        return;
      }

      const canMutate = itemNode.kind !== 'drive' && itemNode.kind !== 'root';
      const itemPath = safeNodePath(vfs, itemId);
      const isFav = isFavoritePath(itemPath);
      const isPinned = isPinnedFolder(itemId);
      const items: OverlayMenuItem[] = [];

      if (selCount === 1) {
        if (itemNode.kind === 'file' && /\.wow$/i.test(itemNode.name)) {
          items.push({ label: '安装应用包 (.wow)', disabled: installing, onSelect: () => void installWowPackage(itemId) });
        }
        items.push({ label: '打开', shortcut: 'Enter', onSelect: () => void openNode(itemId) });
        if (itemNode.kind === 'folder' || itemNode.kind === 'drive') {
          items.push({ label: '在新标签页中打开', onSelect: () => openInNewTab(itemId, true) });
        }
        if (itemNode.kind === 'file' && isImageFileName(itemNode.name)) {
          items.push({ label: '大图预览', onSelect: () => openLightboxFor(itemId) });
        }
        if (itemNode.kind === 'file') {
          items.push({ label: '下载到本机', onSelect: () => void downloadNodeToHost(vfs, itemId) });
        }
        if (itemNode.kind === 'folder') {
          items.push({
            label: isPinned ? '从快速访问取消固定' : '固定到快速访问',
            onSelect: () => {
              const pinned = togglePinnedFolder(itemId);
              prefs = loadExplorerPrefs();
              flashStatus(pinned ? `已固定“${itemNode.name}”到快速访问` : `已取消固定“${itemNode.name}”`);
              renderAll();
            },
          });
        }
        if (canMutate) {
          items.push({
            label: isFav ? '从收藏夹移除' : '添加到收藏夹',
            onSelect: () => {
              const fav = toggleFavorite({
                nodeId: itemNode.id,
                path: itemPath,
                name: itemNode.name,
                kind: itemNode.kind,
                icon: itemNode.icon,
                typeLabel: itemNode.typeLabel,
              });
              flashStatus(fav ? `已收藏“${itemNode.name}”` : `已取消收藏“${itemNode.name}”`);
              renderAll();
            },
          });
        }
        if (itemId === 'drive-d') {
          const ds = vfs.getDriveDState();
          if (ds.status === 'needs-auth') {
            items.push({ label: '重新授权本地磁盘 (D:)', onSelect: () => void authorizeDriveD() });
          }
          items.push({ label: '卸载本地磁盘 (D:)', onSelect: () => void unmountDriveD() });
        }
      }

      if (canMutate) {
        if (items.length) items.push({ type: 'divider' });
        items.push(
          { label: '剪切', shortcut: 'Ctrl+X', onSelect: () => copyOrCutSelected('cut') },
          { label: '复制', shortcut: 'Ctrl+C', onSelect: () => copyOrCutSelected('copy') },
          { label: '复制文件地址', onSelect: () => copyTextToClipboard(itemPath) },
        );
        if (selCount === 1 && !isDriveDNode(itemId)) {
          items.push({ label: '重命名', shortcut: 'F2', onSelect: () => startInlineRename(itemId) });
        }
        items.push(
          { type: 'divider' },
          { label: selCount > 1 ? `删除 (${selCount} 项)` : '删除', shortcut: 'Del', onSelect: () => void deleteSelected(false) },
          { label: '永久删除', shortcut: 'Shift+Del', onSelect: () => void deleteSelected(true) },
        );
      }

      if (selCount === 1) {
        items.push({ type: 'divider' }, { label: '属性', shortcut: 'Alt+Enter', onSelect: () => openProperties(itemId) });
      }

      menuCtrl.openAt(e.clientX, e.clientY, items);
    }

    /* ---------------- Event Listeners ---------------- */

    // Tab bar events
    tabbarEl?.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const closeBtn = target.closest<HTMLElement>('[data-exp-tab-close]');
      if (closeBtn?.dataset.expTabClose) {
        e.stopPropagation();
        closeTab(closeBtn.dataset.expTabClose);
        return;
      }
      if (target.closest('[data-exp-tab-new]')) {
        e.stopPropagation();
        openInNewTab('home', true);
        return;
      }
      const tabEl = target.closest<HTMLElement>('[data-exp-tab]');
      if (tabEl?.dataset.expTab) {
        activeTabId = tabEl.dataset.expTab;
        addressEditMode = false;
        inlineRenameId = null;
        renderAll();
      }
    });

    tabbarEl?.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const tabEl = (e.target as HTMLElement).closest<HTMLElement>('[data-exp-tab]');
      if (tabEl?.dataset.expTab) {
        e.preventDefault();
        closeTab(tabEl.dataset.expTab);
      }
    });

    tabbarEl?.addEventListener('contextmenu', (e) => {
      const tabEl = (e.target as HTMLElement).closest<HTMLElement>('[data-exp-tab]');
      if (!tabEl?.dataset.expTab) return;
      e.preventDefault();
      const tid = tabEl.dataset.expTab;
      const tabObj = tabs.find((t) => t.id === tid);
      if (!tabObj) return;
      menuCtrl.openAt(e.clientX, e.clientY, [
        { label: '复制标签页', onSelect: () => openInNewTab(tabObj.nodeId, true) },
        { label: '新建标签页', shortcut: 'Ctrl+T', onSelect: () => openInNewTab('home', true) },
        { type: 'divider' },
        {
          label: '关闭其他标签页',
          disabled: tabs.length <= 1,
          onSelect: () => {
            tabs.splice(0, tabs.length, tabObj);
            activeTabId = tabObj.id;
            renderAll();
          },
        },
        { label: '关闭标签页', shortcut: 'Ctrl+W', onSelect: () => closeTab(tid) },
      ]);
    });

    // Search input
    searchInputEl.addEventListener('input', () => {
      const tab = getActiveTab();
      tab.searchQuery = searchInputEl.value;
      searchClearEl.hidden = tab.searchQuery.length === 0;
      renderMainPane();
    });

    searchClearEl.addEventListener('click', () => {
      const tab = getActiveTab();
      tab.searchQuery = '';
      searchInputEl.value = '';
      searchClearEl.hidden = true;
      renderMainPane();
      searchInputEl.focus();
    });

    // Hidden file upload inputs
    uploadInputEl.addEventListener('change', () => {
      const tab = getActiveTab();
      if (uploadInputEl.files?.length) {
        void uploadFilesToFolder(tab.nodeId, uploadInputEl.files);
      }
      uploadInputEl.value = '';
    });

    uploadImgInputEl.addEventListener('change', () => {
      if (uploadImgInputEl.files?.length) {
        void uploadFilesToFolder('pictures', uploadImgInputEl.files);
      }
      uploadImgInputEl.value = '';
    });

    // Unified click delegation inside shell
    shellEl.addEventListener('click', (e) => {
      const me = e as MouseEvent;
      const target = me.target as HTMLElement;
      if (!target) return;

      // Ignore clicks inside inline rename input
      if (target.closest('[data-exp-inline-rename]')) return;

      // Nav buttons
      const actBtn = target.closest<HTMLElement>('[data-exp-act]');
      if (actBtn?.dataset.expAct) {
        const act = actBtn.dataset.expAct;
        if (act === 'back') goBack();
        else if (act === 'forward') goForward();
        else if (act === 'up') goUp();
        else if (act === 'refresh') refreshCurrent();
        else if (act === 'mount-d') void mountDriveD();
        return;
      }

      // Address bar edit / crumbs / crumb subfolder menu
      if (target.closest('[data-exp-addr-edit]')) {
        addressEditMode = true;
        renderNavAndAddress();
        return;
      }

      const crumbBtn = target.closest<HTMLElement>('[data-exp-crumb]');
      if (crumbBtn?.dataset.expCrumb) {
        navigateTo(crumbBtn.dataset.expCrumb, true);
        return;
      }

      const crumbMenuBtn = target.closest<HTMLElement>('[data-exp-crumb-menu]');
      if (crumbMenuBtn?.dataset.expCrumbMenu) {
        const segId = crumbMenuBtn.dataset.expCrumbMenu;
        const segNode = nodes[segId];
        if (!segNode) return;
        vfs.hydrateFolder(nodes, segId);
        const subFolders = (segNode.children ?? [])
          .map((cid) => nodes[cid])
          .filter((n): n is ExpFsNode => Boolean(n && (n.kind === 'folder' || n.kind === 'drive')))
          .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
          .slice(0, 32);
        const r = crumbMenuBtn.getBoundingClientRect();
        menuCtrl.openAt(
          r.left,
          r.bottom + 4,
          subFolders.length > 0
            ? subFolders.map((f) => ({
                label: f.name,
                checked: getActiveTab().nodeId === f.id,
                onSelect: () => navigateTo(f.id, true),
              }))
            : [{ label: '(无子文件夹)', disabled: true }],
        );
        return;
      }

      // Command bar buttons
      const cmdBtn = target.closest<HTMLElement>('[data-exp-cmd]');
      if (cmdBtn?.dataset.expCmd) {
        const cmd = cmdBtn.dataset.expCmd;
        const r = cmdBtn.getBoundingClientRect();
        const tab = getActiveTab();
        if (cmd === 'new') {
          menuCtrl.openAt(r.left, r.bottom + 4, [
            { label: '文件夹', shortcut: 'Ctrl+Shift+N', onSelect: () => void createNewEntry('folder') },
            { type: 'divider' },
            { label: '文本文档 (.txt)', onSelect: () => void createNewEntry('file', '新建文本文档.txt', '') },
            { label: 'Markdown 文档 (.md)', onSelect: () => void createNewEntry('file', '新建笔记.md', '# 新建笔记\r\n\r\n') },
            { label: 'JSON 配置文件 (.json)', onSelect: () => void createNewEntry('file', 'config.json', '{\r\n  "name": "WinOnWeb"\r\n}\r\n') },
            { type: 'divider' },
            { label: '上传本地文件…', onSelect: () => uploadInputEl.click() },
          ]);
        } else if (cmd === 'cut') {
          copyOrCutSelected('cut');
        } else if (cmd === 'copy') {
          copyOrCutSelected('copy');
        } else if (cmd === 'paste') {
          void pasteInto(tab.nodeId);
        } else if (cmd === 'rename') {
          if (tab.primarySelectedId) startInlineRename(tab.primarySelectedId);
        } else if (cmd === 'export') {
          if (tab.primarySelectedId) void downloadNodeToHost(vfs, tab.primarySelectedId);
        } else if (cmd === 'delete') {
          void deleteSelected(false);
        } else if (cmd === 'empty-bin') {
          showModal(shellEl, {
            title: '清空回收站',
            width: 360,
            bodyHtml: `<p class="w11-tm-modal-text">确定要永久清空回收站中的所有项目吗？此操作无法撤销。</p>`,
            footerButtons: [
              { label: '取消', onClick: (_, close) => close() },
              {
                label: '清空',
                primary: true,
                onClick: async (_, close) => {
                  close();
                  const count = await emptyRecycleBin(vfs);
                  setTabSelection(tab, []);
                  flashStatus(`已清空回收站（共 ${count} 项）`);
                  renderAll();
                },
              },
            ],
          });
        } else if (cmd === 'restore-all') {
          const ids = [...(nodes['recycle-bin']?.children ?? [])];
          let restored = 0;
          for (const id of ids) if (restoreFromRecycleBin(vfs, id)) restored++;
          setTabSelection(tab, []);
          flashStatus(`已还原全部 ${restored} 个项目`);
          renderAll();
        } else if (cmd === 'restore-sel') {
          let restored = 0;
          for (const id of [...tab.selectedIds]) if (restoreFromRecycleBin(vfs, id)) restored++;
          setTabSelection(tab, []);
          flashStatus(`已还原 ${restored} 个项目`);
          renderAll();
        } else if (cmd === 'sort') {
          menuCtrl.openAt(r.left, r.bottom + 4, buildSortMenu());
        } else if (cmd === 'view') {
          menuCtrl.openAt(r.left, r.bottom + 4, buildViewMenu());
        } else if (cmd === 'filter') {
          const filterOpts: Array<{ key: FilterKind; label: string }> = [
            { key: 'all', label: '全部项目' },
            { key: 'folder', label: '仅文件夹' },
            { key: 'doc', label: '文档与代码' },
            { key: 'image', label: '图像文件' },
            { key: 'app', label: '应用与脚本' },
          ];
          menuCtrl.openAt(
            r.left,
            r.bottom + 4,
            filterOpts.map((f) => ({
              label: f.label,
              checked: tab.filterKind === f.key,
              checkedType: 'radio' as const,
              onSelect: () => {
                tab.filterKind = f.key;
                renderCommandBar();
                renderMainPane();
              },
            })),
          );
        } else if (cmd === 'more') {
          const ds = vfs.getDriveDState();
          menuCtrl.openAt(r.left, r.bottom + 4, [
            { label: '撤销', shortcut: 'Ctrl+Z', disabled: !hasUndo(), onSelect: () => void performUndo() },
            { type: 'divider' },
            {
              label: '全选',
              shortcut: 'Ctrl+A',
              onSelect: () => {
                setTabSelection(tab, currentVisibleIds);
                syncSelectionOnly();
              },
            },
            {
              label: '反向选择',
              onSelect: () => {
                const cur = new Set(tab.selectedIds);
                setTabSelection(tab, currentVisibleIds.filter((id) => !cur.has(id)));
                syncSelectionOnly();
              },
            },
            { label: '复制当前文件夹路径', onSelect: () => copyTextToClipboard(safeNodePath(vfs, tab.nodeId)) },
            { type: 'divider' },
            ds.status === 'unmounted'
              ? { label: '挂载宿主机目录为 D 盘…', onSelect: () => void mountDriveD() }
              : ds.status === 'needs-auth'
                ? { label: '重新授权本地磁盘 (D:)', onSelect: () => void authorizeDriveD() }
                : { label: '卸载本地磁盘 (D:)', onSelect: () => void unmountDriveD() },
            {
              label: '属性',
              shortcut: 'Alt+Enter',
              onSelect: () => openProperties(tab.primarySelectedId ?? tab.nodeId),
            },
          ]);
        } else if (cmd === 'toggle-details') {
          updatePrefs({ rightPane: prefs.rightPane === 'details' ? 'none' : 'details' });
        }
        return;
      }

      // Tree toggle chevron
      const treeToggle = target.closest<HTMLElement>('[data-exp-tree-toggle]');
      if (treeToggle?.dataset.expTreeToggle) {
        e.stopPropagation();
        const id = treeToggle.dataset.expTreeToggle;
        if (expandedTree.has(id)) expandedTree.delete(id);
        else expandedTree.add(id);
        renderNavPane();
        return;
      }

      // Left nav item
      const navItem = target.closest<HTMLElement>('[data-exp-nav]');
      if (navItem?.dataset.expNav) {
        navigateTo(navItem.dataset.expNav, true);
        return;
      }

      // Home section collapse & tabs
      const homeToggle = target.closest<HTMLElement>('[data-exp-home-toggle]');
      if (homeToggle?.dataset.expHomeToggle) {
        const tab = getActiveTab();
        const which = homeToggle.dataset.expHomeToggle;
        if (which === 'quick') tab.quickAccessCollapsed = !tab.quickAccessCollapsed;
        else if (which === 'activity') tab.activityCollapsed = !tab.activityCollapsed;
        else if (which === 'devices') tab.devicesCollapsed = !tab.devicesCollapsed;
        renderMainPane();
        return;
      }

      const homeTabBtn = target.closest<HTMLElement>('[data-exp-home-tab]');
      if (homeTabBtn?.dataset.expHomeTab) {
        const tab = getActiveTab();
        tab.homeSubTab = homeTabBtn.dataset.expHomeTab === 'favorites' ? 'favorites' : 'recent';
        renderMainPane();
        return;
      }

      // Search filter chips & clear
      const filterChip = target.closest<HTMLElement>('[data-exp-filter-chip]');
      if (filterChip?.dataset.expFilterChip) {
        const tab = getActiveTab();
        tab.filterKind = filterChip.dataset.expFilterChip as FilterKind;
        renderCommandBar();
        renderMainPane();
        return;
      }
      if (target.closest('[data-exp-clear-search]')) {
        const tab = getActiveTab();
        tab.searchQuery = '';
        tab.filterKind = 'all';
        searchInputEl.value = '';
        searchClearEl.hidden = true;
        renderCommandBar();
        renderMainPane();
        return;
      }

      // Status bar quick view switch
      const qView = target.closest<HTMLElement>('[data-exp-quick-view]');
      if (qView?.dataset.expQuickView) {
        updatePrefs({ viewMode: qView.dataset.expQuickView as ViewMode });
        return;
      }

      // Details sortable column header
      const sortCol = target.closest<HTMLElement>('[data-exp-sort-col]');
      if (sortCol?.dataset.expSortCol && !target.closest('[data-exp-col-resize]')) {
        const key = sortCol.dataset.expSortCol as SortKey;
        const nextDir: SortDir = prefs.sortKey === key && prefs.sortDir === 'asc' ? 'desc' : 'asc';
        updatePrefs({ sortKey: key, sortDir: nextDir });
        return;
      }

      // Checkbox select all / individual
      const chkAll = target.closest<HTMLInputElement>('[data-exp-chk-all]');
      if (chkAll) {
        const tab = getActiveTab();
        setTabSelection(tab, chkAll.checked ? currentVisibleIds : []);
        syncSelectionOnly();
        return;
      }

      const rowChk = target.closest<HTMLInputElement>('[data-exp-chk]');
      if (rowChk?.dataset.expChk) {
        e.stopPropagation();
        const id = rowChk.dataset.expChk;
        const tab = getActiveTab();
        const next = rowChk.checked
          ? [...tab.selectedIds, id]
          : tab.selectedIds.filter((x) => x !== id);
        setTabSelection(tab, next, rowChk.checked ? id : (next[next.length - 1] ?? null));
        syncSelectionOnly();
        return;
      }

      // Item click (single / Ctrl / Shift range / slow-second-click inline rename!)
      const itemEl = target.closest<HTMLElement>('[data-exp-item]');
      if (itemEl?.dataset.expItem) {
        const id = itemEl.dataset.expItem;
        const tab = getActiveTab();
        const now = Date.now();

        if (me.shiftKey && tab.anchorId && currentVisibleIds.includes(tab.anchorId) && currentVisibleIds.includes(id)) {
          const a = currentVisibleIds.indexOf(tab.anchorId);
          const b = currentVisibleIds.indexOf(id);
          const [lo, hi] = a < b ? [a, b] : [b, a];
          setTabSelection(tab, currentVisibleIds.slice(lo, hi + 1), id, tab.anchorId);
        } else if (me.ctrlKey || me.metaKey) {
          const next = tab.selectedIds.includes(id)
            ? tab.selectedIds.filter((x) => x !== id)
            : [...tab.selectedIds, id];
          setTabSelection(tab, next, next.includes(id) ? id : (next[next.length - 1] ?? null), id);
        } else {
          // Slow second click directly on already-selected filename -> Windows inline rename!
          const hitLabel = target.closest('[data-exp-rename-hit]');
          if (
            hitLabel &&
            tab.selectedIds.length === 1 &&
            tab.selectedIds[0] === id &&
            lastClickSelect?.id === id &&
            now - lastClickSelect.time > 450 &&
            now - lastClickSelect.time < 2200
          ) {
            lastClickSelect = null;
            startInlineRename(id);
            return;
          }
          setTabSelection(tab, [id], id, id);
          lastClickSelect = { id, time: now };
        }
        syncSelectionOnly();
        return;
      }

      // Click on empty main canvas clears selection
      if (target.closest('[data-exp-main]')) {
        if (suppressNextMainClick) {
          suppressNextMainClick = false;
          return;
        }
        const tab = getActiveTab();
        if (tab.selectedIds.length > 0) {
          setTabSelection(tab, []);
          syncSelectionOnly();
        }
      }
    });

    // Double click to open item
    shellEl.addEventListener('dblclick', (e) => {
      const target = e.target as HTMLElement;
      if (target.closest('[data-exp-inline-rename]') || target.closest('input')) return;
      const openEl = target.closest<HTMLElement>('[data-exp-open]');
      if (openEl?.dataset.expOpen) {
        lastClickSelect = null;
        void openNode(openEl.dataset.expOpen);
        return;
      }
      const homeRow = target.closest<HTMLElement>('[data-exp-home-path]');
      if (homeRow) {
        const id = homeRow.dataset.expItem;
        const p = homeRow.dataset.expHomePath;
        if (id && nodes[id]) {
          void openNode(id);
        } else if (p) {
          void resolveUserPathToNodeId(vfs, p).then((resolved) => {
            if (resolved) void openNode(resolved);
            else flashStatus(`找不到文件：${p}`);
          });
        }
      }
    });

    // Inline rename commit/cancel listeners
    mainEl.addEventListener('keydown', (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>('[data-exp-inline-rename]');
      if (!input?.dataset.expInlineRename) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        void commitInlineRename(input.dataset.expInlineRename, input.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelInlineRename();
      }
    });

    mainEl.addEventListener('focusout', (e) => {
      const input = (e.target as HTMLElement).closest<HTMLInputElement>('[data-exp-inline-rename]');
      if (!input?.dataset.expInlineRename) return;
      void commitInlineRename(input.dataset.expInlineRename, input.value);
    });

    // Context Menus (Main Pane + Left Nav)
    shellEl.addEventListener('contextmenu', (e) => {
      const me = e as MouseEvent;
      const target = me.target as HTMLElement;
      if (!target) return;

      const navEl = target.closest<HTMLElement>('[data-exp-nav]');
      if (navEl?.dataset.expNav) {
        me.preventDefault();
        const navId = navEl.dataset.expNav;
        const navNode = nodes[navId];
        if (!navNode) return;
        const items: OverlayMenuItem[] = [
          { label: '打开', onSelect: () => navigateTo(navId, true) },
          { label: '在新标签页中打开', onSelect: () => openInNewTab(navId, true) },
        ];
        if (isPinnedFolder(navId)) {
          items.push({
            label: '从快速访问取消固定',
            onSelect: () => {
              togglePinnedFolder(navId);
              prefs = loadExplorerPrefs();
              renderAll();
            },
          });
        }
        if (navId === 'recycle-bin') {
          items.push(
            { type: 'divider' },
            {
              label: '清空回收站',
              disabled: getRecycleBinCount(vfs) === 0,
              onSelect: async () => {
                const count = await emptyRecycleBin(vfs);
                flashStatus(`已清空回收站（共 ${count} 项）`);
                renderAll();
              },
            },
          );
        }
        if (navId === 'drive-d') {
          items.push({ type: 'divider' }, { label: '卸载本地磁盘 (D:)', onSelect: () => void unmountDriveD() });
        }
        items.push({ type: 'divider' }, { label: '属性', onSelect: () => openProperties(navId) });
        menuCtrl.openAt(me.clientX, me.clientY, items);
        return;
      }

      if (!target.closest('[data-exp-main]')) return;
      me.preventDefault();

      const itemEl = target.closest<HTMLElement>('[data-exp-item]');
      if (itemEl?.dataset.expItem) {
        openItemContextMenu(me, itemEl.dataset.expItem);
        return;
      }

      // Blank canvas context menu
      const tab = getActiveTab();
      const loc = getNode(tab.nodeId);
      const canNew =
        Boolean(loc.writable) &&
        tab.nodeId !== 'home' &&
        tab.nodeId !== 'this-pc' &&
        tab.nodeId !== 'gallery' &&
        tab.nodeId !== 'recycle-bin';

      menuCtrl.openAt(me.clientX, me.clientY, [
        { label: '查看', submenu: buildViewMenu() },
        { label: '排序方式', submenu: buildSortMenu() },
        { label: '刷新', shortcut: 'F5', onSelect: refreshCurrent },
        { type: 'divider' },
        {
          label: '粘贴',
          shortcut: 'Ctrl+V',
          disabled: !canNew || !getExplorerClipboard()?.nodeIds.length,
          onSelect: () => void pasteInto(tab.nodeId),
        },
        { label: '撤销', shortcut: 'Ctrl+Z', disabled: !hasUndo(), onSelect: () => void performUndo() },
        ...(canNew
          ? [
              { type: 'divider' as const },
              {
                label: '新建',
                submenu: [
                  { label: '文件夹', onSelect: () => void createNewEntry('folder') },
                  { label: '文本文档 (.txt)', onSelect: () => void createNewEntry('file', '新建文本文档.txt', '') },
                  { label: 'Markdown 文档 (.md)', onSelect: () => void createNewEntry('file', '新建笔记.md', '# 新建笔记\r\n') },
                  { label: 'JSON 文件 (.json)', onSelect: () => void createNewEntry('file', 'data.json', '{}\r\n') },
                ],
              },
              { label: '上传本地文件…', onSelect: () => uploadInputEl.click() },
            ]
          : []),
        { type: 'divider' },
        { label: '复制文件夹路径', onSelect: () => copyTextToClipboard(safeNodePath(vfs, tab.nodeId)) },
        { label: '属性', shortcut: 'Alt+Enter', onSelect: () => openProperties(tab.nodeId) },
      ]);
    });

    /* ---------------- Full Keyboard Shortcuts ---------------- */

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (destroyed) return;
      if (winEl && !winEl.classList.contains('is-active')) return;
      const target = e.target as HTMLElement | null;
      if (target && !shellEl.contains(target) && target !== document.body && target !== winEl) return;
      handleKeyDown(e);
    };
    window.addEventListener('keydown', onWindowKeyDown);

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const inInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';

      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
        return;
      }
      if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        goUp();
        return;
      }
      if ((e.altKey && e.key.toLowerCase() === 'd') || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l')) {
        e.preventDefault();
        addressEditMode = true;
        renderNavAndAddress();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputEl.focus();
        searchInputEl.select();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
        e.preventDefault();
        openInNewTab('home', true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        closeTab(activeTabId);
        return;
      }
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        updatePrefs({ rightPane: prefs.rightPane === 'details' ? 'none' : 'details' });
        return;
      }
      if (e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        updatePrefs({ rightPane: prefs.rightPane === 'preview' ? 'none' : 'preview' });
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        refreshCurrent();
        return;
      }

      if (inInput) return;

      const tab = getActiveTab();

      if (e.key === 'F2' && tab.primarySelectedId) {
        e.preventDefault();
        startInlineRename(tab.primarySelectedId);
        return;
      }
      if (e.altKey && e.key === 'Enter') {
        e.preventDefault();
        openProperties(tab.primarySelectedId ?? tab.nodeId);
        return;
      }
      if (e.key === 'Enter' && tab.primarySelectedId) {
        e.preventDefault();
        void openNode(tab.primarySelectedId);
        return;
      }
      if (e.key === 'Backspace') {
        e.preventDefault();
        goBack();
        return;
      }
      if (e.key === 'Delete') {
        e.preventDefault();
        void deleteSelected(e.shiftKey);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setTabSelection(tab, currentVisibleIds);
        syncSelectionOnly();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copyOrCutSelected('copy');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        copyOrCutSelected('cut');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        void pasteInto(tab.nodeId);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void performUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void createNewEntry('folder');
        return;
      }

      // Arrow key navigation through items
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key) && currentVisibleIds.length > 0) {
        e.preventDefault();
        const curIdx = tab.primarySelectedId ? currentVisibleIds.indexOf(tab.primarySelectedId) : -1;
        const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx =
          curIdx < 0
            ? delta > 0
              ? 0
              : currentVisibleIds.length - 1
            : Math.max(0, Math.min(currentVisibleIds.length - 1, curIdx + delta));
        const nextId = currentVisibleIds[nextIdx];
        if (e.shiftKey && tab.anchorId && currentVisibleIds.includes(tab.anchorId)) {
          const a = currentVisibleIds.indexOf(tab.anchorId);
          const [lo, hi] = a < nextIdx ? [a, nextIdx] : [nextIdx, a];
          setTabSelection(tab, currentVisibleIds.slice(lo, hi + 1), nextId, tab.anchorId);
        } else {
          setTabSelection(tab, [nextId], nextId, nextId);
        }
        syncSelectionOnly();
        const el = mainEl.querySelector<HTMLElement>(`[data-exp-item="${CSS.escape(nextId)}"]`);
        el?.scrollIntoView({ block: 'nearest' });
      }
    }

    /* ---------------- Virtualized Scroll Listener ---------------- */

    mainEl.addEventListener('scroll', () => {
      if (virtItems.length === 0) return;
      const tbody = mainEl.querySelector<HTMLElement>('[data-exp-virt-tbody]');
      if (!tbody) return;
      const tab = getActiveTab();
      const showLocation = tab.searchQuery.trim().length > 0 || tab.nodeId === 'recycle-bin';
      const { html, start, end } = buildDetailsRowsHtml(
        virtItems,
        tab,
        showLocation,
        mainEl.scrollTop,
        mainEl.clientHeight || 560,
      );
      if (start !== virtLastStart || end !== virtLastEnd) {
        virtLastStart = start;
        virtLastEnd = end;
        tbody.innerHTML = html;
      }
    });

    /* ---------------- Marquee Box Selection ---------------- */

    mainEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (
        target.closest('[data-exp-item]') ||
        target.closest('[data-gal-id]') ||
        target.closest('button') ||
        target.closest('input') ||
        target.closest('thead')
      ) {
        return;
      }
      const tab = getActiveTab();
      if (tab.nodeId === 'home' || tab.nodeId === 'this-pc') return;

      const wrapRect = mainWrapEl.getBoundingClientRect();
      const startX = e.clientX - wrapRect.left;
      const startY = e.clientY - wrapRect.top;
      let active = false;

      const onMove = (ev: PointerEvent) => {
        const curX = Math.max(0, Math.min(wrapRect.width, ev.clientX - wrapRect.left));
        const curY = Math.max(0, Math.min(wrapRect.height, ev.clientY - wrapRect.top));
        if (!active && Math.hypot(curX - startX, curY - startY) < 6) return;
        active = true;
        suppressNextMainClick = true;

        const left = Math.min(startX, curX);
        const top = Math.min(startY, curY);
        const w = Math.abs(curX - startX);
        const h = Math.abs(curY - startY);
        marqueeEl.style.display = 'block';
        marqueeEl.style.left = `${left}px`;
        marqueeEl.style.top = `${top}px`;
        marqueeEl.style.width = `${w}px`;
        marqueeEl.style.height = `${h}px`;

        const mRect = marqueeEl.getBoundingClientRect();
        const hitIds: string[] = [];
        mainEl.querySelectorAll<HTMLElement>('[data-exp-item], [data-gal-id]').forEach((el) => {
          const r = el.getBoundingClientRect();
          const hit = !(r.right < mRect.left || r.left > mRect.right || r.bottom < mRect.top || r.top > mRect.bottom);
          if (hit) {
            const id = el.dataset.expItem ?? el.dataset.galId;
            if (id) hitIds.push(id);
          }
        });
        setTabSelection(tab, hitIds);
        syncSelectionOnly();
      };

      const onUp = () => {
        marqueeEl.style.display = 'none';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    /* ---------------- Internal & External Drag-and-Drop ---------------- */

    mainEl.addEventListener('dragstart', (e) => {
      const itemEl = (e.target as HTMLElement).closest<HTMLElement>('[data-exp-item]');
      if (!itemEl?.dataset.expItem) return;
      const id = itemEl.dataset.expItem;
      const tab = getActiveTab();
      draggingIds = tab.selectedIds.includes(id) ? [...tab.selectedIds] : [id];
      e.dataTransfer?.setData('application/x-wow-explorer-ids', JSON.stringify(draggingIds));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
    });

    mainEl.addEventListener('dragend', () => {
      draggingIds = [];
      shellEl.querySelectorAll('.is-drop-hover').forEach((el) => el.classList.remove('is-drop-hover'));
    });

    shellEl.addEventListener('dragover', (e) => {
      const target = e.target as HTMLElement;
      const dropTarget = target.closest<HTMLElement>('[data-exp-drop-target]');
      const isExternalFiles = Boolean(e.dataTransfer?.types.includes('Files')) && draggingIds.length === 0;

      if (draggingIds.length > 0 && dropTarget?.dataset.expDropTarget) {
        const destId = dropTarget.dataset.expDropTarget;
        if (!draggingIds.includes(destId)) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
          shellEl.querySelectorAll('.is-drop-hover').forEach((el) => {
            if (el !== dropTarget) el.classList.remove('is-drop-hover');
          });
          dropTarget.classList.add('is-drop-hover');
        }
        return;
      }

      if (isExternalFiles && target.closest('[data-exp-main-wrap]')) {
        const tab = getActiveTab();
        const destId = tab.nodeId === 'gallery' ? 'pictures' : tab.nodeId;
        const dest = nodes[destId];
        if (dest?.writable) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          const titleEl = dropOverlayEl.querySelector('[data-exp-drop-title]');
          if (titleEl) titleEl.textContent = `释放文件以上传到“${dest.name}”`;
          dropOverlayEl.hidden = false;
        }
      }
    });

    shellEl.addEventListener('dragenter', (e) => {
      if (e.dataTransfer?.types.includes('Files') && draggingIds.length === 0) {
        externalDragDepth++;
      }
    });

    shellEl.addEventListener('dragleave', (e) => {
      const dropTarget = (e.target as HTMLElement).closest<HTMLElement>('[data-exp-drop-target]');
      if (dropTarget) dropTarget.classList.remove('is-drop-hover');
      if (e.dataTransfer?.types.includes('Files') && draggingIds.length === 0) {
        externalDragDepth = Math.max(0, externalDragDepth - 1);
        if (externalDragDepth === 0) dropOverlayEl.hidden = true;
      }
    });

    shellEl.addEventListener('drop', (e) => {
      shellEl.querySelectorAll('.is-drop-hover').forEach((el) => el.classList.remove('is-drop-hover'));
      externalDragDepth = 0;
      dropOverlayEl.hidden = true;

      const target = e.target as HTMLElement;
      const dropTarget = target.closest<HTMLElement>('[data-exp-drop-target]');

      // Internal drag drop
      if (draggingIds.length > 0 && dropTarget?.dataset.expDropTarget) {
        e.preventDefault();
        const destId = dropTarget.dataset.expDropTarget;
        const ids = [...draggingIds];
        draggingIds = [];
        if (destId === 'recycle-bin') {
          const recycled: string[] = [];
          for (const id of ids) {
            const rbId = moveNodeToRecycleBin(vfs, id);
            if (rbId) recycled.push(rbId);
          }
          if (recycled.length > 0) {
            pushUndo({ kind: 'recycle', recycleNodeIds: recycled });
            setTabSelection(getActiveTab(), []);
            flashStatus(`已将 ${recycled.length} 个项目移至回收站`);
            renderAll();
          }
          return;
        }
        const mode = e.ctrlKey ? 'copy' : 'cut';
        void pasteOrMoveNodes(vfs, ids, destId, mode).then((res) => {
          if (res.ok) {
            if (mode === 'cut' && res.moves.length > 0) pushUndo({ kind: 'move', moves: res.moves });
            flashStatus(`已${mode === 'copy' ? '复制' : '移动'} ${res.count} 个项目到“${nodes[destId]?.name ?? ''}”`);
            renderAll();
          }
        });
        return;
      }

      // External OS multi-file drop
      if (e.dataTransfer?.files?.length) {
        e.preventDefault();
        const tab = getActiveTab();
        const destId = dropTarget?.dataset.expDropTarget ?? (tab.nodeId === 'gallery' ? 'pictures' : tab.nodeId);
        void uploadFilesToFolder(destId, e.dataTransfer.files);
      }
    });

    /* ---------------- Resizable Splitters & Details Columns ---------------- */

    shellEl.addEventListener('pointerdown', (e) => {
      const target = e.target as HTMLElement;

      if (target.closest('[data-exp-nav-split]')) {
        e.preventDefault();
        const startX = e.clientX;
        const orig = navWidth;
        const onMove = (ev: PointerEvent) => {
          navWidth = Math.max(150, Math.min(340, orig + ev.clientX - startX));
          navpaneEl.style.width = `${navWidth}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      if (target.closest('[data-exp-search-split]')) {
        e.preventDefault();
        const startX = e.clientX;
        const orig = searchWidth;
        const onMove = (ev: PointerEvent) => {
          searchWidth = Math.max(150, Math.min(460, orig - (ev.clientX - startX)));
          searchBoxEl.style.width = `${searchWidth}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return;
      }

      const colResizer = target.closest<HTMLElement>('[data-exp-col-resize]');
      if (colResizer?.dataset.expColResize) {
        e.preventDefault();
        e.stopPropagation();
        const colKey = colResizer.dataset.expColResize as keyof typeof colWidths;
        const startX = e.clientX;
        const orig = colWidths[colKey] ?? 140;
        const th = colResizer.parentElement as HTMLElement | null;
        const onMove = (ev: PointerEvent) => {
          colWidths[colKey] = Math.max(72, Math.min(620, orig + ev.clientX - startX));
          if (th) th.style.width = `${colWidths[colKey]}px`;
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      }
    });

    /* ---------------- Subscriptions & Boot ---------------- */

    const unsubFs = vfs.subscribeFs(() => {
      if (!destroyed) renderAll();
    });
    const unsubStore = subscribeExplorerStore(() => {
      if (!destroyed) {
        prefs = loadExplorerPrefs();
        renderAll();
      }
    });

    // Hydrate full Windows C: skeleton & restore saved Drive D / uploads lazily
    void vfs.restoreUploads().then(() => {
      if (!destroyed) renderAll();
    });
    void vfs.restoreDriveDStatus().then(() => {
      if (!destroyed) renderAll();
    });
    void vfs.loadFullSkeleton(nodes).then((merged) => {
      if (merged && !destroyed) renderAll();
    });

    renderAll();

    return {
      onThemeChange() {
        renderAll();
      },
      destroy() {
        destroyed = true;
        window.removeEventListener('keydown', onWindowKeyDown);
        if (operationTimer !== null) window.clearTimeout(operationTimer);
        unsubFs();
        unsubStore();
        menuCtrl.destroy();
        panePool.revokeAll();
        galleryPool.revokeAll();
        for (const fn of openCleanups) {
          try {
            fn();
          } catch {
            // ignore
          }
        }
        openCleanups.clear();
        tabbarEl?.remove();
        if (titlebarEl) {
          const legacyTitle = titlebarEl.querySelector<HTMLElement>('.w11-win-title');
          if (legacyTitle) legacyTitle.style.display = '';
        }
      },
    };
  },
};
