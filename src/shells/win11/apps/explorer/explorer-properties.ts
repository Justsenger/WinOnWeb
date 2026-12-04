import type { ExpFsNode } from '../../system/win11-fs-skeleton';
import type { VirtualStorageService } from '../../system/virtual-storage';
import type { VirtualHardwareSnapshot } from '../../../../wow/hal/hardware';
import { EXP_GLYPHS } from './explorer-icons';
import { formatBytes, isDriveDNode, renameNodeInVfs, safeNodePath } from './explorer-vfs-helpers';

export interface PropertiesDialogOptions {
  hostContainer: HTMLElement;
  vfs: VirtualStorageService;
  getHardware: () => VirtualHardwareSnapshot | null;
  getScanDelayMs: () => number;
  node: ExpFsNode;
  onRenamed?: () => void;
  onNotify?: (title: string, body: string) => void;
}

let propZ = 99982;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatExactSize(bytes: number): string {
  const readable =
    bytes >= 1024 ** 3
      ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
      : bytes >= 1024 ** 2
        ? `${(bytes / 1024 ** 2).toFixed(2)} MB`
        : bytes >= 1024
          ? `${(bytes / 1024).toFixed(2)} KB`
          : `${bytes} 字节`;
  return `${readable} (${bytes.toLocaleString()} 字节)`;
}

export function openExplorerPropertiesDialog(opts: PropertiesDialogOptions): () => void {
  const { hostContainer, vfs, node } = opts;
  const nodes = vfs.getSharedTree();

  const overlay = document.createElement('div');
  overlay.className = 'w11-prop-window';
  overlay.style.zIndex = String(++propZ);

  const canRename = node.kind !== 'drive' && node.kind !== 'root' && !isDriveDNode(node.id);
  const fullPath = safeNodePath(vfs, node.id);
  const parentLoc = node.parentId ? safeNodePath(vfs, node.parentId) : '此电脑';
  const isFolder = node.kind === 'folder';
  const isDriveC = node.id === 'drive-c';
  const isDriveD = node.id === 'drive-d';

  let activeTab: 'general' | 'details' = 'general';
  let cancelScan: (() => void) | null = null;
  let dirtyName = node.name;
  let scanSizeText = isFolder ? '正在计算…' : formatExactSize(node.sizeBytes ?? 0);
  let scanDiskText = isFolder ? '正在计算…' : formatExactSize(vfs.calcNtfsDiskBytes(node.sizeBytes ?? 0));
  let scanContainsText = isFolder ? '0 个文件，0 个文件夹' : '';

  const close = () => {
    if (cancelScan) {
      cancelScan();
      cancelScan = null;
    }
    overlay.remove();
  };

  const applyRename = async (): Promise<boolean> => {
    if (!canRename || dirtyName.trim() === node.name) return true;
    const res = await renameNodeInVfs(vfs, node.id, dirtyName);
    if (!res.ok) {
      opts.onNotify?.('无法重命名', res.error ?? '重命名失败');
      return false;
    }
    opts.onRenamed?.();
    return true;
  };

  const renderPanel = () => {
    const panel = overlay.querySelector<HTMLElement>('[data-prop-panel]');
    if (!panel) return;

    if (activeTab === 'details') {
      panel.innerHTML = `
        <div class="w11-prop-details-list">
          <div class="w11-prop-details-row"><span>名称</span><strong>${escapeHtml(node.name)}</strong></div>
          <div class="w11-prop-details-row"><span>类型</span><strong>${escapeHtml(node.typeLabel)}</strong></div>
          <div class="w11-prop-details-row"><span>完整路径</span><strong title="${escapeHtml(fullPath)}">${escapeHtml(fullPath)}</strong></div>
          <div class="w11-prop-details-row"><span>修改日期</span><strong>${escapeHtml(node.modifiedText || '-')}</strong></div>
          <div class="w11-prop-details-row"><span>大小</span><strong>${isFolder ? scanSizeText : formatBytes(node.sizeBytes ?? 0)}</strong></div>
          <div class="w11-prop-details-row"><span>可写状态</span><strong>${node.writable || node.kind === 'file' ? '可读写' : '只读'}</strong></div>
          <div class="w11-prop-details-row"><span>存储后端</span><strong>${isDriveDNode(node.id) ? '宿主机真实目录 (FSA)' : node.uploadedFile ? '浏览器持久化上传 (IndexedDB)' : '系统虚拟卷 (C:)'}</strong></div>
        </div>
      `;
      return;
    }

    if (isDriveC) {
      const stats = vfs.computeDiskCStats(opts.getHardware());
      panel.innerHTML = `
        <div class="w11-prop-head">
          <img src="${escapeHtml(node.icon)}" alt="" draggable="false" />
          <div class="w11-prop-namebox">本地磁盘 (C:)</div>
        </div>
        <div class="w11-prop-sep"></div>
        <div class="w11-prop-grid">
          <div class="w11-prop-lbl">类型:</div><div class="w11-prop-val">本地磁盘</div>
          <div class="w11-prop-lbl">文件系统:</div><div class="w11-prop-val">NTFS (WinOnWeb VFS)</div>
          <div class="w11-prop-lbl">已用空间:</div><div class="w11-prop-val">${formatExactSize(stats.usedBytes)}</div>
          <div class="w11-prop-lbl">可用空间:</div><div class="w11-prop-val">${formatExactSize(stats.freeBytes)}</div>
          <div class="w11-prop-lbl">总容量:</div><div class="w11-prop-val">${formatExactSize(stats.totalBytes)}</div>
        </div>
        <div class="w11-prop-sep"></div>
        <div class="w11-prop-drive-visual">
          <div class="w11-prop-drive-bar"><div class="w11-prop-drive-bar-fill${stats.isWarn ? ' is-warn' : ''}" style="width:${Math.max(4, stats.usedPct).toFixed(1)}%"></div></div>
          <div class="w11-prop-drive-legend">
            <span><i class="is-used"></i>已用 ${stats.usedText}</span>
            <span><i class="is-free"></i>可用 ${stats.freeText}</span>
          </div>
        </div>
      `;
      return;
    }

    if (isDriveD) {
      const ds = vfs.getDriveDState();
      panel.innerHTML = `
        <div class="w11-prop-head">
          <img src="${escapeHtml(node.icon)}" alt="" draggable="false" />
          <div class="w11-prop-namebox">${escapeHtml(node.name)}</div>
        </div>
        <div class="w11-prop-sep"></div>
        <div class="w11-prop-grid">
          <div class="w11-prop-lbl">类型:</div><div class="w11-prop-val">宿主机挂载卷</div>
          <div class="w11-prop-lbl">映射目录:</div><div class="w11-prop-val">${escapeHtml(ds.volumeName ?? '未挂载')}</div>
          <div class="w11-prop-lbl">状态:</div><div class="w11-prop-val">${ds.status === 'ready' ? '已授权可读写' : ds.status === 'needs-auth' ? '等待重新授权' : '未挂载'}</div>
        </div>
      `;
      return;
    }

    panel.innerHTML = `
      <div class="w11-prop-head">
        <img src="${escapeHtml(node.icon)}" alt="" draggable="false" />
        ${
          canRename
            ? `<input type="text" class="w11-prop-name-input" data-prop-name value="${escapeHtml(dirtyName)}" />`
            : `<div class="w11-prop-namebox">${escapeHtml(node.name)}</div>`
        }
      </div>
      <div class="w11-prop-sep"></div>
      <div class="w11-prop-grid">
        <div class="w11-prop-lbl">类型:</div><div class="w11-prop-val">${escapeHtml(node.typeLabel)}</div>
        <div class="w11-prop-lbl">位置:</div><div class="w11-prop-val">${escapeHtml(parentLoc)}</div>
        <div class="w11-prop-lbl">大小:</div><div class="w11-prop-val" data-prop-size>${escapeHtml(scanSizeText)}</div>
        <div class="w11-prop-lbl">占用空间:</div><div class="w11-prop-val" data-prop-disk>${escapeHtml(scanDiskText)}</div>
        ${isFolder ? `<div class="w11-prop-lbl">包含:</div><div class="w11-prop-val" data-prop-contains>${escapeHtml(scanContainsText)}</div>` : ''}
      </div>
      <div class="w11-prop-sep"></div>
      <div class="w11-prop-grid">
        <div class="w11-prop-lbl">修改时间:</div><div class="w11-prop-val">${escapeHtml(node.modifiedText || '-')}</div>
        <div class="w11-prop-lbl">属性:</div>
        <div class="w11-prop-attrs-wrap">
          <div class="w11-prop-check-row">
            <span class="w11-prop-tri ${node.writable || node.kind === 'file' ? '' : 'is-checked'}">${node.writable || node.kind === 'file' ? '' : EXP_GLYPHS.check}</span>
            <span>只读</span>
          </div>
        </div>
      </div>
    `;

    const nameInput = panel.querySelector<HTMLInputElement>('[data-prop-name]');
    const applyBtn = overlay.querySelector<HTMLButtonElement>('[data-prop-btn="apply"]');
    nameInput?.addEventListener('input', () => {
      dirtyName = nameInput.value;
      if (applyBtn) applyBtn.disabled = dirtyName.trim() === node.name;
    });
  };

  overlay.innerHTML = `
    <div class="w11-prop-titlebar" data-prop-drag>
      <div class="w11-prop-title-left">
        <img src="${escapeHtml(node.icon)}" alt="" draggable="false" />
        <span class="w11-prop-title-text">${escapeHtml(node.name)} 属性</span>
      </div>
      <button type="button" class="w11-prop-close" data-prop-close aria-label="关闭">${EXP_GLYPHS.close}</button>
    </div>
    <div class="w11-prop-body">
      <div class="w11-prop-tabs">
        <button type="button" class="w11-prop-tab is-active" data-prop-tab="general">常规</button>
        <button type="button" class="w11-prop-tab" data-prop-tab="details">详细信息</button>
      </div>
      <div class="w11-prop-panel" data-prop-panel></div>
      <div class="w11-prop-footer">
        <button type="button" class="w11-prop-btn is-primary" data-prop-btn="ok">确定</button>
        <button type="button" class="w11-prop-btn" data-prop-btn="cancel">取消</button>
        <button type="button" class="w11-prop-btn" data-prop-btn="apply" disabled>应用(A)</button>
      </div>
    </div>
  `;

  hostContainer.appendChild(overlay);
  const rect = hostContainer.getBoundingClientRect();
  const left = Math.max(12, Math.round(rect.left + (rect.width - 382) / 2));
  const top = Math.max(12, Math.round(rect.top + Math.max(24, (rect.height - 468) / 2)));
  overlay.style.left = `${left}px`;
  overlay.style.top = `${top}px`;

  renderPanel();

  if (isFolder) {
    cancelScan = vfs.scanFolderStatsAsync(
      nodes,
      node.id,
      (stats) => {
        scanSizeText = formatExactSize(stats.totalBytes);
        scanDiskText = formatExactSize(stats.diskBytes);
        scanContainsText = `${stats.files.toLocaleString()} 个文件，${stats.folders.toLocaleString()} 个文件夹`;
        const sizeEl = overlay.querySelector('[data-prop-size]');
        const diskEl = overlay.querySelector('[data-prop-disk]');
        const containsEl = overlay.querySelector('[data-prop-contains]');
        if (sizeEl) sizeEl.textContent = scanSizeText;
        if (diskEl) diskEl.textContent = scanDiskText;
        if (containsEl) containsEl.textContent = scanContainsText;
      },
      opts.getScanDelayMs,
    );
  }

  overlay.addEventListener('pointerdown', () => {
    overlay.style.zIndex = String(++propZ);
  });

  // Draggable titlebar
  const dragBar = overlay.querySelector<HTMLElement>('[data-prop-drag]');
  dragBar?.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origL = overlay.offsetLeft;
    const origT = overlay.offsetTop;
    const onMove = (ev: PointerEvent) => {
      overlay.style.left = `${Math.max(0, origL + ev.clientX - startX)}px`;
      overlay.style.top = `${Math.max(0, origT + ev.clientY - startY)}px`;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  });

  overlay.querySelector('[data-prop-close]')?.addEventListener('click', close);
  overlay.querySelector('[data-prop-btn="cancel"]')?.addEventListener('click', close);
  overlay.querySelector('[data-prop-btn="ok"]')?.addEventListener('click', async () => {
    if (await applyRename()) close();
  });
  overlay.querySelector('[data-prop-btn="apply"]')?.addEventListener('click', async () => {
    const ok = await applyRename();
    const applyBtn = overlay.querySelector<HTMLButtonElement>('[data-prop-btn="apply"]');
    if (ok && applyBtn) {
      applyBtn.disabled = true;
      const titleEl = overlay.querySelector('.w11-prop-title-text');
      if (titleEl) titleEl.textContent = `${node.name} 属性`;
    }
  });

  overlay.querySelectorAll<HTMLButtonElement>('[data-prop-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      activeTab = tabBtn.dataset.propTab === 'details' ? 'details' : 'general';
      overlay.querySelectorAll('[data-prop-tab]').forEach((el) => el.classList.toggle('is-active', el === tabBtn));
      renderPanel();
    });
  });

  return close;
}
