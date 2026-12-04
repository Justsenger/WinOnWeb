import type { ExpFsNode } from '../../system/win11-fs-skeleton';
import type { VirtualStorageService } from '../../system/virtual-storage';
import type { VirtualHardwareSnapshot } from '../../../../wow/hal/hardware';
import { EXP_GLYPHS } from './explorer-icons';
import type { RightPaneMode } from './explorer-types';
import { getRecycledRecord, isFavoritePath, toggleFavorite } from './explorer-store';
import {
  downloadNodeToHost,
  formatBytes,
  isAudioFileName,
  isImageFileName,
  isPdfFileName,
  isTextFileName,
  isVideoFileName,
  safeNodePath,
} from './explorer-vfs-helpers';

export interface RightPaneCallbacks {
  vfs: VirtualStorageService;
  getHardware: () => VirtualHardwareSnapshot | null;
  onOpenNode: (nodeId: string) => void;
  onShowProperties: (nodeId: string) => void;
  onCopyPath: (path: string) => void;
  onMountDriveD: () => void;
  onAuthorizeDriveD: () => void;
  onUnmountDriveD: () => void;
  onRestoreRecycled: (recycleNodeId: string) => void;
  onOpenLightbox: (nodeId: string) => void;
  onRefreshPane: () => void;
}

export class ExplorerBlobUrlPool {
  private urls = new Set<string>();

  create(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    return url;
  }

  revokeAll(): void {
    for (const url of this.urls) {
      URL.revokeObjectURL(url);
    }
    this.urls.clear();
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHeroIcon(node: ExpFsNode): string {
  if (node.id === 'home') return `<div class="w11-exp-dp-hero-svg">${EXP_GLYPHS.homeHero}</div>`;
  if (node.id === 'gallery') return `<div class="w11-exp-dp-hero-svg">${EXP_GLYPHS.galleryHero}</div>`;
  return `<img class="w11-exp-dp-hero-img" src="${escapeHtml(node.icon)}" alt="" draggable="false" />`;
}

export function renderRightPane(
  paneEl: HTMLElement,
  mode: RightPaneMode,
  currentFolder: ExpFsNode,
  selectedNodes: ExpFsNode[],
  visibleCount: number,
  pool: ExplorerBlobUrlPool,
  cb: RightPaneCallbacks,
  renderToken: { current: number },
): void {
  pool.revokeAll();
  const token = ++renderToken.current;

  if (mode === 'none') {
    paneEl.style.display = 'none';
    paneEl.innerHTML = '';
    return;
  }

  paneEl.style.display = 'flex';
  paneEl.classList.toggle('is-preview-mode', mode === 'preview');

  const single = selectedNodes.length === 1 ? selectedNodes[0] : null;

  if (mode === 'preview') {
    renderPreviewPane(paneEl, single, selectedNodes.length, pool, cb, renderToken, token);
    return;
  }

  // Details Pane (1:1 Win11 24H2 Details Pane)
  if (selectedNodes.length > 1) {
    const totalSize = selectedNodes.reduce((acc, n) => acc + (n.sizeBytes ?? 0), 0);
    const folderCount = selectedNodes.filter((n) => n.kind === 'folder').length;
    const fileCount = selectedNodes.length - folderCount;
    paneEl.innerHTML = `
      <div class="w11-exp-dp-hero">
        <div class="w11-exp-dp-multi-stack">
          ${selectedNodes
            .slice(0, 3)
            .map(
              (n, i) =>
                `<img class="w11-exp-dp-stack-ico" style="--idx:${i}" src="${escapeHtml(n.icon)}" alt="" draggable="false" />`,
            )
            .join('')}
        </div>
      </div>
      <div class="w11-exp-dp-body">
        <div class="w11-exp-dp-title">已选择 ${selectedNodes.length} 个项目</div>
        <div class="w11-exp-dp-section-head">详细信息</div>
        <div class="w11-exp-dp-meta">
          <span>包含</span><strong>${fileCount > 0 ? `${fileCount} 个文件` : ''}${fileCount > 0 && folderCount > 0 ? '，' : ''}${folderCount > 0 ? `${folderCount} 个文件夹` : ''}</strong>
          ${totalSize > 0 ? `<span>已知大小</span><strong>${formatBytes(totalSize)}</strong>` : ''}
          <span>所在位置</span><strong title="${escapeHtml(safeNodePath(cb.vfs, currentFolder.id))}">${escapeHtml(safeNodePath(cb.vfs, currentFolder.id))}</strong>
        </div>
      </div>
    `;
    return;
  }

  const target = single ?? currentFolder;
  const targetPath = safeNodePath(cb.vfs, target.id);
  const isFav = isFavoritePath(targetPath);
  const recycledRec = currentFolder.id === 'recycle-bin' && single ? getRecycledRecord(single.id) : undefined;

  if (!single) {
    // No selection — show current folder hero + Win11 info card (matches VM screenshot steps/982 & 985!)
    paneEl.innerHTML = `
      <div class="w11-exp-dp-hero">
        ${renderHeroIcon(currentFolder)}
      </div>
      <div class="w11-exp-dp-body">
        <div class="w11-exp-dp-title">${escapeHtml(currentFolder.name)} (${visibleCount} 个项目)</div>
        <div class="w11-exp-dp-tip-card">
          <span class="w11-exp-dp-tip-ico">${EXP_GLYPHS.info}</span>
          <span>选择单个文件或文件夹以查看详细信息、快捷操作和实时预览。</span>
        </div>
      </div>
    `;
    return;
  }

  // Single item selected — authentic Win11 24H2 Details Pane (matches VM screenshot steps/992!)
  const driveStatsHtml =
    target.id === 'drive-c'
      ? (() => {
          const stats = cb.vfs.computeDiskCStats(cb.getHardware());
          return `
            <div class="w11-exp-dp-drive-box">
              <div class="w11-exp-dp-drive-bar"><div class="w11-exp-dp-drive-fill${stats.isWarn ? ' is-warn' : ''}" style="width:${Math.max(4, stats.usedPct).toFixed(1)}%"></div></div>
              <div class="w11-exp-dp-drive-caption">${stats.freeText} 可用，共 ${stats.totalText}</div>
            </div>
          `;
        })()
      : '';

  const parentLoc = recycledRec
    ? recycledRec.originalPath
    : target.parentId
      ? safeNodePath(cb.vfs, target.parentId)
      : '此电脑';

  const canFav = target.kind === 'file' || target.kind === 'folder';
  const canDownload = target.kind === 'file' && !recycledRec;

  paneEl.innerHTML = `
    <div class="w11-exp-dp-hero" data-dp-hero>
      ${renderHeroIcon(target)}
    </div>
    <div class="w11-exp-dp-body">
      <div class="w11-exp-dp-title-row">
        <div class="w11-exp-dp-title" title="${escapeHtml(target.name)}">${escapeHtml(target.name)}</div>
        ${
          canFav && !recycledRec
            ? `<button type="button" class="w11-exp-dp-star-btn${isFav ? ' is-fav' : ''}" data-dp-action="fav" title="${isFav ? '从收藏夹移除' : '添加到收藏夹'}">${isFav ? EXP_GLYPHS.starFill : EXP_GLYPHS.star}</button>`
            : ''
        }
      </div>
      ${driveStatsHtml}
      <div class="w11-exp-dp-section-head">详细信息</div>
      <div class="w11-exp-dp-meta">
        <span>类型</span><strong>${escapeHtml(target.typeLabel)}</strong>
        ${target.kind === 'file' ? `<span>大小</span><strong>${formatBytes(target.sizeBytes ?? 0)}</strong>` : ''}
        ${target.kind === 'folder' && target.children ? `<span>直接子项</span><strong>${target.children.length} 个项目</strong>` : ''}
        <span>${recycledRec ? '原位置' : '文件位置'}</span><strong title="${escapeHtml(parentLoc)}">${escapeHtml(parentLoc)}</strong>
        <span>${recycledRec ? '删除日期' : '修改日期'}</span><strong>${escapeHtml(target.modifiedText || '-')}</strong>
      </div>
      <div class="w11-exp-dp-actions">
        ${
          recycledRec
            ? `<button type="button" class="w11-exp-dp-btn is-accent" data-dp-action="restore">${EXP_GLYPHS.restore}<span>还原</span></button>`
            : `<button type="button" class="w11-exp-dp-btn" data-dp-action="open">${EXP_GLYPHS.folderOpen}<span>打开</span></button>`
        }
        ${canDownload ? `<button type="button" class="w11-exp-dp-btn" data-dp-action="download">${EXP_GLYPHS.download}<span>下载</span></button>` : ''}
        ${!recycledRec ? `<button type="button" class="w11-exp-dp-btn" data-dp-action="copy-path">${EXP_GLYPHS.copyPath}<span>复制路径</span></button>` : ''}
        <button type="button" class="w11-exp-dp-btn" data-dp-action="props">${EXP_GLYPHS.info}<span>属性</span></button>
      </div>
      ${
        target.id === 'drive-d'
          ? `<div class="w11-exp-dp-actions">
              ${
                cb.vfs.getDriveDState().status === 'needs-auth'
                  ? `<button type="button" class="w11-exp-dp-btn is-accent" data-dp-action="auth-d"><span>重新授权 D 盘</span></button>`
                  : `<button type="button" class="w11-exp-dp-btn" data-dp-action="unmount-d"><span>卸载 D 盘</span></button>`
              }
            </div>`
          : ''
      }
    </div>
  `;

  paneEl.querySelectorAll<HTMLButtonElement>('[data-dp-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.dpAction;
      if (act === 'open') cb.onOpenNode(target.id);
      else if (act === 'props') cb.onShowProperties(target.id);
      else if (act === 'copy-path') cb.onCopyPath(targetPath);
      else if (act === 'download') void downloadNodeToHost(cb.vfs, target.id);
      else if (act === 'restore') cb.onRestoreRecycled(target.id);
      else if (act === 'auth-d') cb.onAuthorizeDriveD();
      else if (act === 'unmount-d') cb.onUnmountDriveD();
      else if (act === 'fav') {
        toggleFavorite({
          nodeId: target.id,
          path: targetPath,
          name: target.name,
          kind: target.kind,
          icon: target.icon,
          typeLabel: target.typeLabel,
        });
        cb.onRefreshPane();
      }
    });
  });

  // Live image thumbnail inside Details Pane hero when an image file is selected!
  if (target.kind === 'file' && isImageFileName(target.name) && !recycledRec) {
    void cb.vfs
      .readFileBlob(target.id)
      .then((blob) => {
        if (renderToken.current !== token) return;
        const hero = paneEl.querySelector<HTMLElement>('[data-dp-hero]');
        if (!hero) return;
        const url = pool.create(blob);
        hero.innerHTML = `<img class="w11-exp-dp-thumb" src="${url}" alt="${escapeHtml(target.name)}" draggable="false" title="点击查看大图" />`;
        hero.querySelector('img')?.addEventListener('click', () => cb.onOpenLightbox(target.id));
      })
      .catch(() => {});
  }
}

function renderPreviewPane(
  paneEl: HTMLElement,
  single: ExpFsNode | null,
  selectedCount: number,
  pool: ExplorerBlobUrlPool,
  cb: RightPaneCallbacks,
  renderToken: { current: number },
  token: number,
): void {
  if (!single) {
    paneEl.innerHTML = `
      <div class="w11-exp-pv-empty">
        <div class="w11-exp-pv-empty-ico">${EXP_GLYPHS.previewPane}</div>
        <div>${selectedCount > 1 ? `已选择 ${selectedCount} 个项目` : '选择要预览的文件。'}</div>
      </div>
    `;
    return;
  }

  if (single.kind !== 'file') {
    paneEl.innerHTML = `
      <div class="w11-exp-pv-empty">
        <img src="${escapeHtml(single.icon)}" alt="" width="56" height="56" draggable="false" />
        <div class="w11-exp-pv-name">${escapeHtml(single.name)}</div>
        <div class="w11-exp-pv-sub">无法预览文件夹，双击以打开。</div>
      </div>
    `;
    return;
  }

  paneEl.innerHTML = `
    <div class="w11-exp-pv-header">
      <div class="w11-exp-pv-title" title="${escapeHtml(single.name)}">${escapeHtml(single.name)}</div>
      <div class="w11-exp-pv-hdr-actions">
        <button type="button" class="w11-exp-pv-hdr-btn" data-pv-act="open" title="打开">${EXP_GLYPHS.openNewTab}</button>
        <button type="button" class="w11-exp-pv-hdr-btn" data-pv-act="download" title="下载">${EXP_GLYPHS.download}</button>
      </div>
    </div>
    <div class="w11-exp-pv-stage" data-pv-stage>
      <div class="w11-exp-pv-loading">正在加载预览…</div>
    </div>
  `;

  paneEl.querySelector('[data-pv-act="open"]')?.addEventListener('click', () => cb.onOpenNode(single.id));
  paneEl.querySelector('[data-pv-act="download"]')?.addEventListener('click', () => void downloadNodeToHost(cb.vfs, single.id));

  const stage = paneEl.querySelector<HTMLElement>('[data-pv-stage]');
  if (!stage) return;

  void cb.vfs
    .readFileBlob(single.id)
    .then(async (blob) => {
      if (renderToken.current !== token) return;
      if (isImageFileName(single.name)) {
        const url = pool.create(blob);
        stage.innerHTML = `<div class="w11-exp-pv-img-wrap"><img src="${url}" alt="${escapeHtml(single.name)}" draggable="false" /><div class="w11-exp-pv-img-meta" data-pv-dim>${formatBytes(blob.size)}</div></div>`;
        const img = stage.querySelector('img');
        img?.addEventListener('load', () => {
          const meta = stage.querySelector('[data-pv-dim]');
          if (meta) meta.textContent = `${img.naturalWidth} × ${img.naturalHeight} · ${formatBytes(blob.size)}`;
        });
        img?.addEventListener('click', () => cb.onOpenLightbox(single.id));
        return;
      }
      if (isAudioFileName(single.name)) {
        const url = pool.create(blob);
        stage.innerHTML = `
          <div class="w11-exp-pv-media-card">
            <img src="${escapeHtml(single.icon)}" alt="" width="56" height="56" draggable="false" />
            <div class="w11-exp-pv-name">${escapeHtml(single.name)}</div>
            <audio class="w11-exp-pv-audio" controls src="${url}"></audio>
          </div>
        `;
        return;
      }
      if (isVideoFileName(single.name)) {
        const url = pool.create(blob);
        stage.innerHTML = `<video class="w11-exp-pv-video" controls src="${url}"></video>`;
        return;
      }
      if (isPdfFileName(single.name)) {
        const url = pool.create(blob);
        stage.innerHTML = `<iframe class="w11-exp-pv-pdf" src="${url}" title="${escapeHtml(single.name)}"></iframe>`;
        return;
      }
      if (isTextFileName(single.name) || blob.type.startsWith('text/')) {
        const sliced = blob.slice(0, 64 * 1024);
        const text = await sliced.text();
        if (renderToken.current !== token) return;
        const truncated = blob.size > 64 * 1024;
        stage.innerHTML = `
          <pre class="w11-exp-pv-code">${escapeHtml(text || '(空文件)')}${truncated ? '\n\n… (仅预览前 64 KB)' : ''}</pre>
        `;
        return;
      }
      stage.innerHTML = `
        <div class="w11-exp-pv-empty">
          <img src="${escapeHtml(single.icon)}" alt="" width="52" height="52" draggable="false" />
          <div class="w11-exp-pv-name">${escapeHtml(single.name)}</div>
          <div class="w11-exp-pv-sub">${escapeHtml(single.typeLabel)} · ${formatBytes(blob.size)}</div>
          <div class="w11-exp-pv-sub">此文件格式不支持内置预览。</div>
        </div>
      `;
    })
    .catch(() => {
      if (renderToken.current !== token) return;
      stage.innerHTML = `
        <div class="w11-exp-pv-empty">
          <img src="${escapeHtml(single.icon)}" alt="" width="52" height="52" draggable="false" />
          <div class="w11-exp-pv-name">${escapeHtml(single.name)}</div>
          <div class="w11-exp-pv-sub">${escapeHtml(single.typeLabel)}${single.sizeBytes ? ` · ${formatBytes(single.sizeBytes)}` : ''}</div>
          <div class="w11-exp-pv-sub">系统骨架文件暂无二进制内容，可打开文本或导入本地文件以实时预览。</div>
        </div>
      `;
    });
}
