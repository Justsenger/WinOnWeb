import type { ExpFsNode } from '../../system/win11-fs-skeleton';
import { getFileMetaByName } from '../../system/win11-fs-skeleton';
import type { VirtualStorageService } from '../../system/virtual-storage';
import type { FilterKind } from './explorer-types';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico', 'avif']);
const TEXT_EXTS = new Set([
  'txt', 'md', 'markdown', 'json', 'xml', 'yaml', 'yml', 'ini', 'cfg', 'conf', 'inf', 'log',
  'csv', 'tsv', 'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'css', 'scss', 'html', 'htm',
  'ps1', 'bat', 'cmd', 'sh', 'py', 'cs', 'cpp', 'c', 'h', 'rs', 'go', 'sql', 'env', 'hosts',
]);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'ogv', 'mov', 'mkv']);
const PDF_EXTS = new Set(['pdf']);
const APP_EXTS = new Set(['wow', 'exe', 'lnk', 'msi', 'bat', 'cmd', 'ps1']);

export function getFileExt(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

export function isImageFileName(name: string): boolean {
  return IMAGE_EXTS.has(getFileExt(name));
}

export function isTextFileName(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower === 'hosts' || lower === 'services' || lower === 'readme' || lower === 'license') return true;
  return TEXT_EXTS.has(getFileExt(name));
}

export function isAudioFileName(name: string): boolean {
  return AUDIO_EXTS.has(getFileExt(name));
}

export function isVideoFileName(name: string): boolean {
  return VIDEO_EXTS.has(getFileExt(name));
}

export function isPdfFileName(name: string): boolean {
  return PDF_EXTS.has(getFileExt(name));
}

export function isDriveDNode(nodeId: string): boolean {
  return nodeId === 'drive-d' || nodeId.startsWith('drive-d/');
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSizeColumn(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes === 0) return '0 KB';
  if (bytes < 1024) return '1 KB';
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024).toLocaleString()} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatNowDate(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function safeNodePath(vfs: VirtualStorageService, nodeId: string): string {
  const nodes = vfs.getSharedTree();
  if (nodeId === 'home') return '主文件夹';
  if (nodeId === 'gallery') return '图库';
  if (nodeId === 'recycle-bin') return '回收站';
  if (nodeId === 'this-pc') return '此电脑';
  try {
    return vfs.getNodePath(nodeId);
  } catch {
    return nodes[nodeId]?.name ?? nodeId;
  }
}

export function matchesFilterKind(node: ExpFsNode, filter: FilterKind): boolean {
  if (filter === 'all') return true;
  if (filter === 'folder') return node.kind === 'folder' || node.kind === 'drive';
  if (node.kind !== 'file') return false;
  const ext = getFileExt(node.name);
  if (filter === 'image') return IMAGE_EXTS.has(ext);
  if (filter === 'doc') return TEXT_EXTS.has(ext) || PDF_EXTS.has(ext);
  if (filter === 'app') return APP_EXTS.has(ext);
  return true;
}

const VIRTUAL_ALIASES: Record<string, string> = {
  '主文件夹': 'home',
  home: 'home',
  '图库': 'gallery',
  gallery: 'gallery',
  '此电脑': 'this-pc',
  'this pc': 'this-pc',
  'this-pc': 'this-pc',
  '回收站': 'recycle-bin',
  'recycle bin': 'recycle-bin',
  'recycle-bin': 'recycle-bin',
  '桌面': 'desktop',
  desktop: 'desktop',
  '下载': 'downloads',
  downloads: 'downloads',
  '文档': 'documents',
  documents: 'documents',
  '图片': 'pictures',
  pictures: 'pictures',
  '音乐': 'music',
  music: 'music',
  '视频': 'videos',
  videos: 'videos',
};

/**
 * Resolves a user-entered Windows path (e.g. `C:\Windows\System32`, `D:\docs`, `桌面`)
 * to its VFS nodeId. Returns null if the path does not exist.
 */
export async function resolveUserPathToNodeId(
  vfs: VirtualStorageService,
  rawInput: string,
): Promise<string | null> {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const alias = VIRTUAL_ALIASES[trimmed.toLowerCase()];
  if (alias && vfs.getSharedTree()[alias]) return alias;

  const normalized = trimmed.replace(/\//g, '\\').replace(/\\+$/, '');
  const driveMatch = /^([cd]):(.*)$/i.exec(normalized);
  if (!driveMatch) return null;

  const drive = driveMatch[1].toUpperCase();
  const rest = driveMatch[2].replace(/^\\+/, '');
  const segments = rest ? rest.split('\\').filter(Boolean) : [];
  const nodes = vfs.getSharedTree();

  if (drive === 'D') {
    const dState = vfs.getDriveDState();
    if (dState.status !== 'ready') return null;
    let curId = 'drive-d';
    for (const seg of segments) {
      await vfs.syncDriveDFolder(curId);
      const curNode = nodes[curId];
      const match = (curNode?.children ?? [])
        .map((id) => nodes[id])
        .find((n) => n && n.name.toLowerCase() === seg.toLowerCase());
      if (!match) return null;
      curId = match.id;
    }
    return curId;
  }

  let cur = nodes['drive-c'];
  if (!cur) return null;
  for (const seg of segments) {
    vfs.hydrateFolder(nodes, cur.id);
    const match = (cur.children ?? [])
      .map((id) => nodes[id])
      .find((n) => n && n.name.toLowerCase() === seg.toLowerCase());
    if (!match) return null;
    cur = match;
  }
  return cur.id;
}

export function validateEntryName(name: string): string | null {
  const clean = name.trim();
  if (!clean) return '名称不能为空';
  if (/[\\/:*?"<>|]/.test(clean) || /^\.{1,2}$/.test(clean)) {
    return '名称不能包含 \\ / : * ? " < > |';
  }
  return null;
}

export async function renameNodeInVfs(
  vfs: VirtualStorageService,
  nodeId: string,
  desiredName: string,
): Promise<{ ok: boolean; error?: string; oldName?: string }> {
  const clean = desiredName.trim();
  const err = validateEntryName(clean);
  if (err) return { ok: false, error: err };

  const nodes = vfs.getSharedTree();
  const node = nodes[nodeId];
  if (!node || node.kind === 'drive' || node.kind === 'root') {
    return { ok: false, error: '此系统项不支持重命名' };
  }
  if (isDriveDNode(nodeId)) {
    return { ok: false, error: '当前浏览器安全接口暂不支持直接重命名 D 盘宿主机条目' };
  }
  const parent = node.parentId ? nodes[node.parentId] : undefined;
  if (!parent) return { ok: false, error: '找不到上级目录' };
  if (node.name === clean) return { ok: true, oldName: node.name };

  const clash = (parent.children ?? []).some(
    (cid) => cid !== nodeId && nodes[cid]?.name.toLowerCase() === clean.toLowerCase(),
  );
  if (clash) return { ok: false, error: `此位置已存在名为“${clean}”的项目` };

  const oldName = node.name;
  const oldPath = safeNodePath(vfs, nodeId);
  node.name = clean;
  node.modifiedText = formatNowDate();
  if (node.kind === 'file') {
    const meta = getFileMetaByName(clean);
    node.icon = meta.icon;
    node.typeLabel = meta.typeLabel;
  }
  if (node.uploadedFile || node.kind === 'folder') {
    await vfs.relocateUploads(oldPath, safeNodePath(vfs, nodeId)).catch(() => {});
  }
  vfs.emitFsChange();
  return { ok: true, oldName };
}

export function isDescendantOrSelf(
  nodes: Record<string, ExpFsNode>,
  ancestorId: string,
  candidateId: string,
): boolean {
  let cur: ExpFsNode | undefined = nodes[candidateId];
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    if (cur.id === ancestorId) return true;
    seen.add(cur.id);
    cur = cur.parentId ? nodes[cur.parentId] : undefined;
  }
  return false;
}

export async function pasteOrMoveNodes(
  vfs: VirtualStorageService,
  sourceIds: string[],
  targetFolderId: string,
  mode: 'copy' | 'cut',
): Promise<{
  ok: boolean;
  count: number;
  error?: string;
  moves: Array<{ nodeId: string; oldParentId: string; newParentId: string }>;
}> {
  const nodes = vfs.getSharedTree();
  const target = nodes[targetFolderId];
  if (!target || !target.writable || target.kind === 'file') {
    return { ok: false, count: 0, error: '目标文件夹不可写', moves: [] };
  }

  let count = 0;
  const moves: Array<{ nodeId: string; oldParentId: string; newParentId: string }> = [];

  const dedupeName = (base: string, isFile: boolean): string => {
    const existing = new Set((target.children ?? []).map((id) => nodes[id]?.name.toLowerCase()));
    if (!existing.has(base.toLowerCase())) return base;
    const dot = base.lastIndexOf('.');
    const hasExt = isFile && dot > 0;
    const stem = hasExt ? base.slice(0, dot) : base;
    const ext = hasExt ? base.slice(dot) : '';
    let candidate = `${stem} - 副本${ext}`;
    let idx = 2;
    while (existing.has(candidate.toLowerCase())) {
      candidate = `${stem} - 副本 (${idx++})${ext}`;
    }
    return candidate;
  };

  for (const srcId of sourceIds) {
    const src = nodes[srcId];
    if (!src || src.kind === 'drive' || src.kind === 'root') continue;
    if (src.kind === 'folder' && isDescendantOrSelf(nodes, srcId, targetFolderId)) {
      continue;
    }

    // Moving within C:
    if (mode === 'cut' && !isDriveDNode(srcId) && !isDriveDNode(targetFolderId)) {
      if (src.parentId === targetFolderId) continue;
      const oldParentId = src.parentId;
      const oldParent = oldParentId ? nodes[oldParentId] : undefined;
      const oldPath = safeNodePath(vfs, srcId);
      const nextName = dedupeName(src.name, src.kind === 'file');
      if (oldParent?.children) {
        oldParent.children = oldParent.children.filter((id) => id !== srcId);
      }
      src.name = nextName;
      src.parentId = targetFolderId;
      src.modifiedText = formatNowDate();
      target.children = [...(target.children ?? []), srcId];
      if (src.uploadedFile || src.kind === 'folder') {
        await vfs.relocateUploads(oldPath, safeNodePath(vfs, srcId)).catch(() => {});
      }
      if (oldParentId) {
        moves.push({ nodeId: srcId, oldParentId, newParentId: targetFolderId });
      }
      count++;
      continue;
    }

    // Copy or cross-drive transfer for files
    if (src.kind === 'file') {
      const nextName = dedupeName(src.name, true);
      try {
        const blob = await vfs.readFileBlob(srcId);
        const file = new File([blob], nextName, { type: blob.type || 'application/octet-stream' });
        await vfs.importFile(targetFolderId, file);
        if (mode === 'cut') await vfs.deleteEntryByNodeId(srcId);
        count++;
        continue;
      } catch {
        // Fallback for skeleton files without real blob content
        const created = await vfs.createEntryInNode(targetFolderId, 'file', nextName);
        if (created) {
          created.sizeBytes = src.sizeBytes ?? 0;
          created.typeLabel = src.typeLabel;
          created.icon = src.icon;
          if (typeof src.textContent === 'string') created.textContent = src.textContent;
          if (mode === 'cut') await vfs.deleteEntryByNodeId(srcId);
          count++;
        }
      }
      continue;
    }

    // Copy folder (recursive on C:)
    if (src.kind === 'folder') {
      const nextName = dedupeName(src.name, false);
      const created = await vfs.createEntryInNode(targetFolderId, 'folder', nextName);
      if (created) {
        vfs.hydrateFolder(nodes, srcId);
        const childIds = [...(src.children ?? [])];
        if (childIds.length > 0 && childIds.length <= 200) {
          await pasteOrMoveNodes(vfs, childIds, created.id, 'copy');
        }
        if (mode === 'cut') await vfs.deleteEntryByNodeId(srcId);
        count++;
      }
    }
  }

  vfs.emitFsChange();
  return { ok: count > 0, count, moves };
}

export async function downloadNodeToHost(vfs: VirtualStorageService, nodeId: string): Promise<boolean> {
  const node = vfs.getSharedTree()[nodeId];
  if (!node || node.kind !== 'file') return false;
  let blob: Blob;
  try {
    blob = await vfs.readFileBlob(nodeId);
  } catch {
    blob = new Blob(
      [
        `[WinOnWeb 文件导出]\r\n文件名: ${node.name}\r\n类型: ${node.typeLabel}\r\n大小: ${node.sizeBytes ?? 0} 字节\r\n`,
      ],
      { type: 'text/plain;charset=utf-8' },
    );
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = node.name;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
  return true;
}

export interface SearchHit {
  node: ExpFsNode;
  location: string;
}

/**
 * Recursive breadth-first search under `rootNodeId` (bounded so huge system trees remain instant).
 */
export function searchSubtree(
  vfs: VirtualStorageService,
  rootNodeId: string,
  query: string,
  filterKind: FilterKind,
  maxResults = 240,
): SearchHit[] {
  const nodes = vfs.getSharedTree();
  const q = query.trim().toLowerCase();
  const hits: SearchHit[] = [];

  const startIds =
    rootNodeId === 'home'
      ? ['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos']
      : rootNodeId === 'this-pc'
        ? (nodes['this-pc']?.children ?? [])
        : [rootNodeId];

  const queue: Array<{ id: string; depth: number }> = startIds.map((id) => ({ id, depth: 0 }));
  const visited = new Set<string>();
  let scanned = 0;
  const MAX_SCAN = 12000;

  while (queue.length > 0 && hits.length < maxResults && scanned < MAX_SCAN) {
    const cur = queue.shift()!;
    if (visited.has(cur.id)) continue;
    visited.add(cur.id);
    const folder = nodes[cur.id];
    if (!folder) continue;
    vfs.hydrateFolder(nodes, cur.id);

    for (const cid of folder.children ?? []) {
      const child = nodes[cid];
      if (!child) continue;
      scanned++;
      const matchesName = !q || child.name.toLowerCase().includes(q) || child.typeLabel.toLowerCase().includes(q);
      if (matchesName && matchesFilterKind(child, filterKind)) {
        hits.push({
          node: child,
          location: safeNodePath(vfs, cur.id),
        });
        if (hits.length >= maxResults) break;
      }
      if ((child.kind === 'folder' || child.kind === 'drive') && cur.depth < 6) {
        queue.push({ id: cid, depth: cur.depth + 1 });
      }
      if (scanned >= MAX_SCAN) break;
    }
  }

  return hits;
}

export interface GalleryPhotoItem {
  node: ExpFsNode;
  folderName: string;
  dateGroup: string;
}

/**
 * Collects all real image files across user libraries and mounted Drive D for the Gallery wall.
 */
export function collectGalleryPhotos(vfs: VirtualStorageService): GalleryPhotoItem[] {
  const nodes = vfs.getSharedTree();
  const roots = ['pictures', 'desktop', 'downloads', 'documents', 'drive-d'].filter((id) => Boolean(nodes[id]));
  const items: GalleryPhotoItem[] = [];
  const seen = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = roots.map((id) => ({ id, depth: 0 }));

  while (queue.length > 0 && items.length < 300) {
    const { id, depth } = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const folder = nodes[id];
    if (!folder) continue;
    vfs.hydrateFolder(nodes, id);

    for (const cid of folder.children ?? []) {
      const child = nodes[cid];
      if (!child) continue;
      if (child.kind === 'file' && isImageFileName(child.name)) {
        const dayKey = (child.modifiedText || '').split(' ')[0] || '最近';
        items.push({
          node: child,
          folderName: folder.name,
          dateGroup: dayKey,
        });
      } else if (child.kind === 'folder' && depth < 3) {
        queue.push({ id: cid, depth: depth + 1 });
      }
    }
  }

  // Also include the built-in Windows Wallpaper sample if it has a real URL or uploaded images exist
  return items.sort((a, b) => (b.node.modifiedText || '').localeCompare(a.node.modifiedText || ''));
}

export function getGroupLabel(node: ExpFsNode, groupBy: 'type' | 'modified'): string {
  if (groupBy === 'type') {
    return node.kind === 'folder' ? '文件夹' : node.typeLabel || '其他文件';
  }
  const datePart = (node.modifiedText || '').split(' ')[0];
  if (!datePart) return '较早';
  const today = formatNowDate().split(' ')[0];
  if (datePart === today) return '今天';
  const [y, m] = datePart.split('/');
  if (y && m) return `${y} 年 ${Number(m)} 月`;
  return datePart;
}
