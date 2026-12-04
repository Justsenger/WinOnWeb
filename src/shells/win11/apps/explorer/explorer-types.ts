export type ViewMode = 'extra-large' | 'large' | 'medium' | 'small' | 'list' | 'details' | 'tiles';
export type SortKey = 'name' | 'modified' | 'type' | 'size';
export type SortDir = 'asc' | 'desc';
export type GroupBy = 'none' | 'type' | 'modified';
export type RightPaneMode = 'none' | 'details' | 'preview';
export type HomeSubTab = 'recent' | 'favorites';
export type FilterKind = 'all' | 'folder' | 'doc' | 'image' | 'app';

export interface ExplorerTab {
  id: string;
  nodeId: string;
  history: string[];
  historyIndex: number;
  selectedIds: string[];
  primarySelectedId: string | null;
  anchorId: string | null;
  searchQuery: string;
  filterKind: FilterKind;
  homeSubTab: HomeSubTab;
  quickAccessCollapsed: boolean;
  activityCollapsed: boolean;
  devicesCollapsed: boolean;
}

export interface ExplorerClipboard {
  mode: 'copy' | 'cut';
  nodeIds: string[];
}

export interface RecentFileEntry {
  nodeId: string;
  path: string;
  name: string;
  icon: string;
  typeLabel: string;
  accessedAt: number;
}

export interface FavoriteEntry {
  nodeId: string;
  path: string;
  name: string;
  kind: 'folder' | 'file' | 'drive' | 'root';
  icon: string;
  typeLabel: string;
  addedAt: number;
}

export interface RecycledItemRecord {
  recycleNodeId: string;
  originalNodeId: string;
  originalParentId: string;
  originalPath: string;
  deletedAtText: string;
  originalNode: {
    id: string;
    name: string;
    kind: 'folder' | 'file';
    icon: string;
    parentId?: string;
    typeLabel: string;
    sizeBytes?: number;
    modifiedText: string;
    writable?: boolean;
    children?: string[];
    textContent?: string;
    uploadedFile?: Blob;
  };
}

export interface ExplorerPrefs {
  viewMode: ViewMode;
  sortKey: SortKey;
  sortDir: SortDir;
  groupBy: GroupBy;
  rightPane: RightPaneMode;
  compactMode: boolean;
  showCheckboxes: boolean;
  showExtensions: boolean;
  pinnedFolderIds: string[];
  galleryZoom: number;
}

export type UndoAction =
  | { kind: 'rename'; nodeId: string; oldName: string; newName: string }
  | { kind: 'move'; moves: Array<{ nodeId: string; oldParentId: string; newParentId: string }> }
  | { kind: 'recycle'; recycleNodeIds: string[] };
