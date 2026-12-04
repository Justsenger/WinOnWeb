import { preferences } from '../../../../wow/hal/storage';
import type { ExpFsNode } from '../../system/win11-fs-skeleton';
import type { VirtualStorageService } from '../../system/virtual-storage';
import type {
  ExplorerClipboard,
  ExplorerPrefs,
  FavoriteEntry,
  RecentFileEntry,
  RecycledItemRecord,
  UndoAction,
} from './explorer-types';

const PREFS_KEY = 'explorer:prefs:v2';
const RECENT_KEY = 'explorer:recent:v2';
const FAVORITES_KEY = 'explorer:favorites:v2';

const DEFAULT_PINNED = ['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos'];

const DEFAULT_PREFS: ExplorerPrefs = {
  viewMode: 'details',
  sortKey: 'name',
  sortDir: 'asc',
  groupBy: 'none',
  rightPane: 'none',
  compactMode: false,
  showCheckboxes: false,
  showExtensions: true,
  pinnedFolderIds: [...DEFAULT_PINNED],
  galleryZoom: 168,
};

const storeListeners = new Set<() => void>();
let sharedClipboard: ExplorerClipboard | null = null;
const recycledRecords = new Map<string, RecycledItemRecord>();
const undoStack: UndoAction[] = [];

function notifyStore() {
  for (const fn of storeListeners) {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeExplorerStore(fn: () => void): () => void {
  storeListeners.add(fn);
  return () => storeListeners.delete(fn);
}

export function getExplorerClipboard(): ExplorerClipboard | null {
  return sharedClipboard;
}

export function setExplorerClipboard(next: ExplorerClipboard | null): void {
  sharedClipboard = next;
  notifyStore();
}

export function loadExplorerPrefs(): ExplorerPrefs {
  try {
    const raw = preferences.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS, pinnedFolderIds: [...DEFAULT_PINNED] };
    const parsed = JSON.parse(raw) as Partial<ExplorerPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      pinnedFolderIds:
        Array.isArray(parsed.pinnedFolderIds) && parsed.pinnedFolderIds.length > 0
          ? parsed.pinnedFolderIds.filter((id): id is string => typeof id === 'string')
          : [...DEFAULT_PINNED],
      galleryZoom:
        typeof parsed.galleryZoom === 'number' && parsed.galleryZoom >= 110 && parsed.galleryZoom <= 280
          ? parsed.galleryZoom
          : DEFAULT_PREFS.galleryZoom,
    };
  } catch {
    return { ...DEFAULT_PREFS, pinnedFolderIds: [...DEFAULT_PINNED] };
  }
}

export function saveExplorerPrefs(prefs: ExplorerPrefs): void {
  try {
    preferences.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
  notifyStore();
}

export function togglePinnedFolder(folderId: string): boolean {
  const prefs = loadExplorerPrefs();
  const idx = prefs.pinnedFolderIds.indexOf(folderId);
  let pinned = false;
  if (idx >= 0) {
    prefs.pinnedFolderIds.splice(idx, 1);
    pinned = false;
  } else {
    prefs.pinnedFolderIds.push(folderId);
    pinned = true;
  }
  saveExplorerPrefs(prefs);
  return pinned;
}

export function isPinnedFolder(folderId: string): boolean {
  return loadExplorerPrefs().pinnedFolderIds.includes(folderId);
}

export function loadRecentFiles(): RecentFileEntry[] {
  try {
    const raw = preferences.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRecentFile(entry: Omit<RecentFileEntry, 'accessedAt'>): void {
  const list = loadRecentFiles().filter((item) => item.path.toLowerCase() !== entry.path.toLowerCase());
  list.unshift({ ...entry, accessedAt: Date.now() });
  try {
    preferences.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 32)));
  } catch {
    // ignore
  }
  notifyStore();
}

export function removeRecentFile(path: string): void {
  const list = loadRecentFiles().filter((item) => item.path.toLowerCase() !== path.toLowerCase());
  try {
    preferences.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
  notifyStore();
}

export function loadFavorites(): FavoriteEntry[] {
  try {
    const raw = preferences.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isFavoritePath(path: string): boolean {
  const lower = path.toLowerCase();
  return loadFavorites().some((item) => item.path.toLowerCase() === lower);
}

export function toggleFavorite(entry: Omit<FavoriteEntry, 'addedAt'>): boolean {
  const list = loadFavorites();
  const lower = entry.path.toLowerCase();
  const idx = list.findIndex((item) => item.path.toLowerCase() === lower);
  let favored = false;
  if (idx >= 0) {
    list.splice(idx, 1);
    favored = false;
  } else {
    list.unshift({ ...entry, addedAt: Date.now() });
    favored = true;
  }
  try {
    preferences.setItem(FAVORITES_KEY, JSON.stringify(list.slice(0, 64)));
  } catch {
    // ignore
  }
  notifyStore();
  return favored;
}

export function pushUndo(action: UndoAction): void {
  undoStack.push(action);
  if (undoStack.length > 24) undoStack.shift();
}

export function popUndo(): UndoAction | null {
  return undoStack.pop() ?? null;
}

export function hasUndo(): boolean {
  return undoStack.length > 0;
}

/* ---------------- Shared Recycle Bin ---------------- */

function formatNow(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function getRecycledRecord(recycleNodeId: string): RecycledItemRecord | undefined {
  return recycledRecords.get(recycleNodeId);
}

export function getRecycleBinCount(vfs: VirtualStorageService): number {
  const nodes = vfs.getSharedTree();
  return nodes['recycle-bin']?.children?.length ?? 0;
}

export function moveNodeToRecycleBin(vfs: VirtualStorageService, nodeId: string): string | null {
  const nodes = vfs.getSharedTree();
  const node = nodes[nodeId];
  if (!node || node.kind === 'drive' || node.kind === 'root' || nodeId.startsWith('drive-d')) return null;
  const parentId = node.parentId;
  if (!parentId || !nodes[parentId]) return null;
  const bin = nodes['recycle-bin'];
  if (!bin) return null;

  let origPath = node.name;
  try {
    origPath = vfs.getNodePath(nodeId);
  } catch {
    origPath = node.name;
  }

  const parent = nodes[parentId];
  parent.children = (parent.children ?? []).filter((cid) => cid !== nodeId);

  const recycleId = `rb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const deletedAtText = formatNow();
  recycledRecords.set(recycleId, {
    recycleNodeId: recycleId,
    originalNodeId: nodeId,
    originalParentId: parentId,
    originalPath: origPath,
    deletedAtText,
    originalNode: { ...node, kind: node.kind },
  });

  // Keep original subtree alive under recycleId alias so restore is instant & lossless
  nodes[recycleId] = {
    ...node,
    id: recycleId,
    parentId: 'recycle-bin',
    modifiedText: deletedAtText,
    writable: false,
  };
  bin.children = [...(bin.children ?? []), recycleId];
  delete nodes[nodeId];
  vfs.emitFsChange();
  notifyStore();
  return recycleId;
}

export function restoreFromRecycleBin(vfs: VirtualStorageService, recycleNodeId: string): boolean {
  const rec = recycledRecords.get(recycleNodeId);
  const nodes = vfs.getSharedTree();
  const bin = nodes['recycle-bin'];
  if (!rec || !bin) return false;

  const targetParent = nodes[rec.originalParentId] ?? nodes['desktop'];
  if (!targetParent) return false;

  // Deduplicate name if something with the same name was created in the meantime
  const existingNames = new Set((targetParent.children ?? []).map((id) => nodes[id]?.name.toLowerCase()));
  let restoredName = rec.originalNode.name;
  if (existingNames.has(restoredName.toLowerCase())) {
    const dot = restoredName.lastIndexOf('.');
    const hasExt = rec.originalNode.kind === 'file' && dot > 0;
    const stem = hasExt ? restoredName.slice(0, dot) : restoredName;
    const ext = hasExt ? restoredName.slice(dot) : '';
    let n = 2;
    while (existingNames.has(`${stem} (${n})${ext}`.toLowerCase())) n++;
    restoredName = `${stem} (${n})${ext}`;
  }

  const restoredId = rec.originalNodeId;
  nodes[restoredId] = {
    ...rec.originalNode,
    id: restoredId,
    name: restoredName,
    parentId: targetParent.id,
  };
  // Re-point direct children parentId back to restoredId if folder
  for (const cid of nodes[restoredId].children ?? []) {
    if (nodes[cid]) nodes[cid].parentId = restoredId;
  }
  targetParent.children = [...(targetParent.children ?? []), restoredId];
  bin.children = (bin.children ?? []).filter((id) => id !== recycleNodeId);
  delete nodes[recycleNodeId];
  recycledRecords.delete(recycleNodeId);
  vfs.emitFsChange();
  notifyStore();
  return true;
}

export async function emptyRecycleBin(vfs: VirtualStorageService): Promise<number> {
  const nodes = vfs.getSharedTree();
  const bin = nodes['recycle-bin'];
  if (!bin || !bin.children?.length) return 0;
  const ids = [...bin.children];
  for (const rbId of ids) {
    const rec = recycledRecords.get(rbId);
    if (rec?.originalNode.uploadedFile || rec?.originalNode.kind === 'folder') {
      await vfs.relocateUploads(rec.originalPath).catch(() => {});
    }
    delete nodes[rbId];
    recycledRecords.delete(rbId);
  }
  bin.children = [];
  vfs.emitFsChange();
  notifyStore();
  return ids.length;
}

export async function permanentlyDeleteRecycledItem(vfs: VirtualStorageService, recycleNodeId: string): Promise<boolean> {
  const nodes = vfs.getSharedTree();
  const bin = nodes['recycle-bin'];
  if (!bin) return false;
  const rec = recycledRecords.get(recycleNodeId);
  if (rec?.originalNode.uploadedFile || rec?.originalNode.kind === 'folder') {
    await vfs.relocateUploads(rec.originalPath).catch(() => {});
  }
  bin.children = (bin.children ?? []).filter((id) => id !== recycleNodeId);
  delete nodes[recycleNodeId];
  recycledRecords.delete(recycleNodeId);
  vfs.emitFsChange();
  notifyStore();
  return true;
}

export function getDisplayName(node: ExpFsNode, showExtensions: boolean): string {
  if (showExtensions || node.kind !== 'file') return node.name;
  const dot = node.name.lastIndexOf('.');
  if (dot <= 0) return node.name;
  return node.name.slice(0, dot);
}
