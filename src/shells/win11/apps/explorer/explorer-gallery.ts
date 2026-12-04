import type { VirtualStorageService } from '../../system/virtual-storage';
import { EXP_GLYPHS } from './explorer-icons';
import { ExplorerBlobUrlPool } from './explorer-panes';
import { collectGalleryPhotos, downloadNodeToHost, formatBytes } from './explorer-vfs-helpers';

export interface GalleryRenderCallbacks {
  vfs: VirtualStorageService;
  selectedIds: Set<string>;
  zoom: number;
  pool: ExplorerBlobUrlPool;
  onSelect: (nodeId: string, additive: boolean) => void;
  onZoomChange: (zoom: number) => void;
  onImportPhotos: () => void;
  onOpenLightbox: (nodeId: string) => void;
  onItemContextMenu: (e: MouseEvent, nodeId: string) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderGalleryView(
  mainEl: HTMLElement,
  cb: GalleryRenderCallbacks,
  renderToken: { current: number },
): number {
  cb.pool.revokeAll();
  const token = ++renderToken.current;
  const photos = collectGalleryPhotos(cb.vfs);

  if (photos.length === 0) {
    mainEl.innerHTML = `
      <div class="w11-exp-gallery-shell">
        <div class="w11-exp-gallery-bar">
          <div class="w11-exp-gallery-title">${EXP_GLYPHS.galleryColored}<span>所有照片</span></div>
          <button type="button" class="w11-ctrl-btn is-accent" data-gal-import>${EXP_GLYPHS.upload}<span>导入本地图片</span></button>
        </div>
        <div class="w11-exp-gallery-empty">
          <div class="w11-exp-gallery-empty-ico">${EXP_GLYPHS.galleryHero}</div>
          <h3>图库中暂无照片</h3>
          <p>将图片拖入“图片”“桌面”或“下载”文件夹，或点击下方按钮从本机导入 JPG / PNG / WebP / SVG 图像。</p>
          <button type="button" class="w11-ctrl-btn is-accent" data-gal-import>${EXP_GLYPHS.upload}<span>从本机导入图片到“图片”文件夹</span></button>
        </div>
      </div>
    `;
    mainEl.querySelectorAll('[data-gal-import]').forEach((btn) =>
      btn.addEventListener('click', () => cb.onImportPhotos()),
    );
    return 0;
  }

  // Group photos by date
  const groups = new Map<string, typeof photos>();
  for (const item of photos) {
    const arr = groups.get(item.dateGroup) ?? [];
    arr.push(item);
    groups.set(item.dateGroup, arr);
  }

  let sectionsHtml = '';
  for (const [dateLabel, items] of groups) {
    sectionsHtml += `
      <div class="w11-exp-gallery-section">
        <div class="w11-exp-gallery-date">${escapeHtml(dateLabel)} <span>(${items.length})</span></div>
        <div class="w11-exp-gallery-grid" style="--gal-size:${cb.zoom}px">
          ${items
            .map(
              (item) => `
              <button type="button" class="w11-exp-gallery-tile${cb.selectedIds.has(item.node.id) ? ' is-selected' : ''}" data-gal-id="${escapeHtml(item.node.id)}" title="${escapeHtml(item.node.name)} (${escapeHtml(item.folderName)})">
                <div class="w11-exp-gallery-thumb" data-gal-thumb="${escapeHtml(item.node.id)}">
                  <img src="${escapeHtml(item.node.icon)}" alt="" class="is-placeholder" draggable="false" />
                </div>
                <div class="w11-exp-gallery-meta">
                  <strong>${escapeHtml(item.node.name)}</strong>
                  <small>${escapeHtml(item.folderName)}${item.node.sizeBytes ? ` · ${formatBytes(item.node.sizeBytes)}` : ''}</small>
                </div>
              </button>
            `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  mainEl.innerHTML = `
    <div class="w11-exp-gallery-shell">
      <div class="w11-exp-gallery-bar">
        <div class="w11-exp-gallery-title">${EXP_GLYPHS.galleryColored}<span>所有照片</span><small>${photos.length} 张</small></div>
        <div class="w11-exp-gallery-tools">
          <label class="w11-exp-gallery-zoom" title="缩略图大小">
            ${EXP_GLYPHS.zoomIn}
            <input type="range" min="116" max="260" step="12" value="${cb.zoom}" data-gal-zoom />
          </label>
          <button type="button" class="w11-ctrl-btn" data-gal-import>${EXP_GLYPHS.upload}<span>导入图片</span></button>
        </div>
      </div>
      ${sectionsHtml}
    </div>
  `;

  mainEl.querySelector('[data-gal-import]')?.addEventListener('click', () => cb.onImportPhotos());
  const zoomInput = mainEl.querySelector<HTMLInputElement>('[data-gal-zoom]');
  zoomInput?.addEventListener('input', () => {
    const val = Number(zoomInput.value);
    mainEl.querySelectorAll<HTMLElement>('.w11-exp-gallery-grid').forEach((g) => {
      g.style.setProperty('--gal-size', `${val}px`);
    });
    cb.onZoomChange(val);
  });

  mainEl.querySelectorAll<HTMLButtonElement>('[data-gal-id]').forEach((tile) => {
    const id = tile.dataset.galId!;
    tile.addEventListener('click', (e) => {
      e.stopPropagation();
      cb.onSelect(id, e.ctrlKey || e.metaKey);
    });
    tile.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      cb.onOpenLightbox(id);
    });
    tile.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cb.onItemContextMenu(e, id);
    });
  });

  // Stream real Blob thumbnails asynchronously
  for (const item of photos) {
    void cb.vfs
      .readFileBlob(item.node.id)
      .then((blob) => {
        if (renderToken.current !== token) return;
        const wrap = mainEl.querySelector<HTMLElement>(`[data-gal-thumb="${CSS.escape(item.node.id)}"]`);
        if (!wrap) return;
        const url = cb.pool.create(blob);
        wrap.innerHTML = `<img src="${url}" alt="${escapeHtml(item.node.name)}" loading="lazy" draggable="false" />`;
      })
      .catch(() => {});
  }

  return photos.length;
}

export function openExplorerLightbox(
  hostEl: HTMLElement,
  vfs: VirtualStorageService,
  startNodeId: string,
  siblingImageIds: string[],
): () => void {
  const list = siblingImageIds.includes(startNodeId) ? siblingImageIds : [startNodeId];
  let idx = Math.max(0, list.indexOf(startNodeId));
  let zoom = 1;
  let activeUrl: string | null = null;

  const backdrop = document.createElement('div');
  backdrop.className = 'w11-exp-lightbox';

  const cleanupUrl = () => {
    if (activeUrl) {
      URL.revokeObjectURL(activeUrl);
      activeUrl = null;
    }
  };

  const close = () => {
    cleanupUrl();
    window.removeEventListener('keydown', onKey);
    backdrop.remove();
  };

  const renderSlide = async () => {
    cleanupUrl();
    zoom = 1;
    const nodeId = list[idx];
    const node = vfs.getSharedTree()[nodeId];
    if (!node) {
      close();
      return;
    }
    backdrop.innerHTML = `
      <div class="w11-exp-lb-top">
        <div class="w11-exp-lb-title">${escapeHtml(node.name)} <span>${list.length > 1 ? `(${idx + 1}/${list.length})` : ''}</span></div>
        <div class="w11-exp-lb-actions">
          <button type="button" class="w11-exp-lb-btn" data-lb="zoom-out" title="缩小">−</button>
          <span class="w11-exp-lb-zoom-lbl" data-lb-zoom>100%</span>
          <button type="button" class="w11-exp-lb-btn" data-lb="zoom-in" title="放大">+</button>
          <button type="button" class="w11-exp-lb-btn" data-lb="download" title="下载">${EXP_GLYPHS.download}</button>
          <button type="button" class="w11-exp-lb-btn" data-lb="close" title="关闭">${EXP_GLYPHS.close}</button>
        </div>
      </div>
      <div class="w11-exp-lb-stage">
        ${list.length > 1 ? `<button type="button" class="w11-exp-lb-nav is-prev" data-lb="prev" aria-label="上一张">${EXP_GLYPHS.back}</button>` : ''}
        <div class="w11-exp-lb-img-box" data-lb-box><div class="w11-exp-pv-loading">加载中…</div></div>
        ${list.length > 1 ? `<button type="button" class="w11-exp-lb-nav is-next" data-lb="next" aria-label="下一张">${EXP_GLYPHS.forward}</button>` : ''}
      </div>
    `;

    backdrop.querySelector('[data-lb="close"]')?.addEventListener('click', close);
    backdrop.querySelector('[data-lb="download"]')?.addEventListener('click', () => void downloadNodeToHost(vfs, nodeId));
    backdrop.querySelector('[data-lb="prev"]')?.addEventListener('click', () => {
      idx = (idx - 1 + list.length) % list.length;
      void renderSlide();
    });
    backdrop.querySelector('[data-lb="next"]')?.addEventListener('click', () => {
      idx = (idx + 1) % list.length;
      void renderSlide();
    });
    const applyZoom = (next: number) => {
      zoom = Math.max(0.25, Math.min(4, next));
      const img = backdrop.querySelector<HTMLImageElement>('.w11-exp-lb-img');
      const lbl = backdrop.querySelector<HTMLElement>('[data-lb-zoom]');
      if (img) img.style.transform = `scale(${zoom})`;
      if (lbl) lbl.textContent = `${Math.round(zoom * 100)}%`;
    };
    backdrop.querySelector('[data-lb="zoom-in"]')?.addEventListener('click', () => applyZoom(zoom + 0.25));
    backdrop.querySelector('[data-lb="zoom-out"]')?.addEventListener('click', () => applyZoom(zoom - 0.25));

    try {
      const blob = await vfs.readFileBlob(nodeId);
      activeUrl = URL.createObjectURL(blob);
      const box = backdrop.querySelector('[data-lb-box]');
      if (box) {
        box.innerHTML = `<img class="w11-exp-lb-img" src="${activeUrl}" alt="${escapeHtml(node.name)}" draggable="false" />`;
      }
    } catch {
      const box = backdrop.querySelector('[data-lb-box]');
      if (box) box.innerHTML = `<div class="w11-exp-pv-sub">无法加载此图像的预览内容。</div>`;
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'ArrowLeft' && list.length > 1) {
      e.preventDefault();
      idx = (idx - 1 + list.length) % list.length;
      void renderSlide();
    } else if (e.key === 'ArrowRight' && list.length > 1) {
      e.preventDefault();
      idx = (idx + 1) % list.length;
      void renderSlide();
    }
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || (e.target as HTMLElement).classList.contains('w11-exp-lb-stage')) {
      close();
    }
  });

  window.addEventListener('keydown', onKey);
  hostEl.appendChild(backdrop);
  void renderSlide();
  return close;
}
