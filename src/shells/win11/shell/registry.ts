import { preferences } from '../../../wow/hal/storage';
import { listPackages, removePackage } from '../../../wow/kernel/package-security';
import { records, putRecord } from '../../../wow/hal/storage';
import { packageApp } from './wow-store';
import { getWinDesktopHostConfig } from '../host-config';
export { hasAppCapability } from '../types';
import type { WinAppManifest } from '../types';

const FILE_ASSOC_KEY = 'file-assoc:v1';

const DEFAULT_FILE_ASSOCIATIONS: Record<string, string> = {
  '.txt': 'notepad',
  '.md': 'notepad',
  '.json': 'notepad',
  '.log': 'notepad',
  '.ini': 'notepad',
  '.cfg': 'notepad',
  '.xml': 'notepad',
  '.ps1': 'notepad',
  '.bat': 'notepad',
  '.cmd': 'notepad',
};

const registryListeners = new Set<() => void>();

function notifyRegistryChange() {
  registryListeners.forEach((fn) => fn());
}

let users: WinAppManifest[] = [];
let packages: WinAppManifest[] = [];
const changes = typeof BroadcastChannel === 'undefined' || typeof window === 'undefined' ? null : new BroadcastChannel('wow:registry');
export async function refreshRegistry() {
  [packages,users] = await Promise.all([listPackages().then(rows=>rows.map(packageApp)),records<WinAppManifest>('links')]);
  notifyRegistryChange();
}
export async function registryChanged() { await refreshRegistry(); changes?.postMessage(true); }
changes?.addEventListener('message', () => void refreshRegistry());
function readFileAssocMap(): Record<string, string> {
  try {
    const raw = preferences.getItem(FILE_ASSOC_KEY);
    if (!raw) return { ...DEFAULT_FILE_ASSOCIATIONS };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? { ...DEFAULT_FILE_ASSOCIATIONS, ...(parsed as Record<string, string>) }
      : { ...DEFAULT_FILE_ASSOCIATIONS };
  } catch {
    return { ...DEFAULT_FILE_ASSOCIATIONS };
  }
}

function writeFileAssocMap(map: Record<string, string>): void {
  try {
    preferences.setItem(FILE_ASSOC_KEY, JSON.stringify(map));
  } catch {}
}

/**
 * Web 桌面应用注册表（Manifest）。
 * 内置系统应用声明在此维护；第三方宿主应用通过 configureWinDesktopHost() 动态注入。
 */
export const CORE_APP_REGISTRY: WinAppManifest[] = [
  {
    id: 'this-pc',
    name: '此电脑',
    iconKey: 'this-pc',
    description: '管理驱动器、系统信息与设备连接。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 940,
      defaultHeight: 640,
      defaultX: 120,
      defaultY: 36,
      minWidth: 680,
      minHeight: 440,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'hardware-probe', 'virtual-fs', 'window-control', 'shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 48.5,
    },
  },
  {
    id: 'recycle-bin',
    name: '回收站',
    iconKey: 'recycle-bin',
    description: '查看与还原已删除的桌面项目。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: false,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 780,
      defaultHeight: 480,
      minWidth: 400,
      minHeight: 280,
    },
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 36.2,
    },
  },
  {
    id: 'control-panel',
    name: '控制面板',
    iconKey: 'control-panel',
    description: '查看与更改传统的 Windows 系统控制项。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 820,
      defaultHeight: 520,
      minWidth: 420,
      minHeight: 300,
    },
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 52.0,
    },
  },
  {
    id: 'explorer',
    name: '文件资源管理器',
    iconKey: 'explorer',
    description: '浏览本地文件与快速访问目录。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: true,
    window: {
      defaultWidth: 940,
      defaultHeight: 640,
      defaultX: 120,
      defaultY: 36,
      minWidth: 680,
      minHeight: 440,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'hardware-probe', 'virtual-fs', 'window-control', 'shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 78.4,
    },
  },
  {
    id: 'settings',
    name: '设置',
    iconKey: 'settings',
    description: '调整桌面外观、主题与图标显示。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 980,
      defaultHeight: 660,
      defaultX: 84,
      defaultY: 32,
      minWidth: 640,
      minHeight: 440,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'volume', 'shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 64.0,
    },
  },
  {
    id: 'task-manager',
    name: '任务管理器',
    iconKey: 'task-manager',
    description: '查看当前桌面窗口进程与设备硬件探测状态。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: true,
    window: {
      defaultWidth: 1024,
      defaultHeight: 740,
      minWidth: 640,
      minHeight: 440,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'hardware-probe', 'shell-control', 'window-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 86.5,
    },
  },
  {
    id: 'terminal',
    name: '终端',
    iconKey: 'terminal',
    description: 'Windows 终端命令行外壳占位。',
    category: 'utility',
    runtime: 'builtin',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 820,
      defaultHeight: 500,
      minWidth: 420,
      minHeight: 280,
    },
    telemetry: {
      publisher: 'Microsoft Corporation',
      estimatedMemMb: 58.0,
    },
  },
  {
    id: 'fullscreen',
    name: '全屏体验',
    iconKey: 'fullscreen',
    description: '切换浏览器全屏，获得沉浸式 Windows 11 桌面体验。',
    category: 'system',
    runtime: 'command',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    capabilities: ['shell-control'],
    getDynamicLabel: ({ isFullscreen }) => (isFullscreen ? '退出全屏' : '全屏体验'),
  },
  {
    id: 'storage-lab',
    name: '存储扩容实验',
    iconKey: 'storage-lab',
    description: '实测 OPFS 配额机制、持久化申请、块文件写入与本机目录挂载。',
    category: 'utility',
    runtime: 'builtin',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    window: {
      defaultWidth: 880,
      defaultHeight: 620,
      minWidth: 560,
      minHeight: 420,
    },
    capabilities: ['theme', 'hardware-probe', 'virtual-fs', 'shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'WHATWG Storage Lab',
      estimatedMemMb: 42.0,
    },
  },
  {
    id: 'notepad',
    name: '记事本',
    iconKey: 'notepad',
    description: '多标签页纯文本与 Markdown 编辑器，支持查找替换、自定义字体与 C:/D: 虚拟磁盘读写。',
    category: 'utility',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    singleton: false,
    window: {
      defaultWidth: 880,
      defaultHeight: 580,
      minWidth: 480,
      minHeight: 340,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'virtual-fs', 'notifications', 'app-messaging'],
    supportedExtensions: ['.txt', '.md', '.json', '.log', '.ini', '.cfg', '.xml', '.ps1', '.bat', '.cmd'],
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 28.0,
    },
  },
  {
    id: 'app-store',
    name: '应用商店',
    iconKey: 'app-store',
    description: '发现、获取并管理 WinOnWeb 游戏、应用与本地 .wow 应用包。',
    category: 'system',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: true,
    window: {
      defaultWidth: 1080,
      defaultHeight: 680,
      defaultX: 76,
      defaultY: 28,
      minWidth: 620,
      minHeight: 440,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'shell-control', 'notifications'],
    systemTrusted: true,
    telemetry: {
      publisher: 'WinOnWeb Ecosystem',
      estimatedMemMb: 46.0,
    },
  },
  {
    id: 'browser',
    name: '浏览器',
    iconKey: 'browser',
    description: 'Microsoft Edge 风格多标签页浏览器，支持分屏视图、收藏夹、历史记录与内置设置页。',
    category: 'app',
    runtime: 'builtin',
    onDesktop: true,
    pinnedToStart: true,
    pinnedToTaskbar: true,
    singleton: false,
    window: {
      defaultWidth: 1080,
      defaultHeight: 680,
      defaultX: 88,
      defaultY: 28,
      minWidth: 560,
      minHeight: 400,
      seamlessTitlebar: true,
    },
    capabilities: ['theme', 'window-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'WinOnWeb',
      estimatedMemMb: 92.0,
    },
  },
  {
    id: 'touch-keyboard',
    name: '屏幕键盘',
    iconKey: 'touch-keyboard',
    description: 'Windows 11 Fluent 虚拟触控键盘，自适应桌面与手机端，内置拼音候选、表情与剪贴板历史。',
    category: 'utility',
    runtime: 'command',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    capabilities: ['shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 24.0,
    },
  },
  {
    id: 'magnifier',
    name: '放大镜',
    iconKey: 'magnifier',
    description: '系统级屏幕缩放工具，支持 100%-400% 缩放、指针跟随、触控平移、颜色反转与朗读。',
    category: 'utility',
    runtime: 'command',
    onDesktop: false,
    pinnedToStart: true,
    pinnedToTaskbar: false,
    capabilities: ['shell-control'],
    systemTrusted: true,
    telemetry: {
      publisher: 'Microsoft Windows',
      estimatedMemMb: 22.0,
    },
  },
];

export const APP_REGISTRY = CORE_APP_REGISTRY;

export function getAppRegistry(): WinAppManifest[] {
  const byId = new Map<string, WinAppManifest>();
  for (const app of CORE_APP_REGISTRY) byId.set(app.id, { ...app, source: 'core' });
  for (const app of getWinDesktopHostConfig().apps ?? []) { if (!byId.has(app.id) && !/^(local|official|link)-/.test(app.id)) byId.set(app.id, { ...app, source: 'host' }); }
  for (const app of [...packages,...users]) if (!byId.has(app.id)) byId.set(app.id, { ...app, systemTrusted:false, source: 'user' });
  return [...byId.values()];
}

export function getManifestById(appId: string): WinAppManifest | undefined {
  return getAppRegistry().find((app) => app.id === appId);
}

export async function installUserApp(manifest: WinAppManifest) {
  const clean: WinAppManifest = {
    ...manifest,
    id:'link-' + crypto.randomUUID(), runtime:'iframe', systemTrusted:false,
    source: 'user',
  };
  await putRecord('links',clean.id,clean);
  if (clean.supportedExtensions && clean.supportedExtensions.length > 0) {
    const assoc = readFileAssocMap();
    for (const rawExt of clean.supportedExtensions) {
      const ext = rawExt.startsWith('.') ? rawExt.toLowerCase() : `.${rawExt.toLowerCase()}`;
      if (!assoc[ext]) assoc[ext] = clean.id;
    }
    writeFileAssocMap(assoc);
  }
  await registryChanged();
  return clean.id;
}

export async function uninstallUserApp(appId: string) {
  if (getManifestById(appId)?.source !== 'user') return false;
  await removePackage(appId);
  const assoc = readFileAssocMap();
  let assocChanged = false;
  for (const [ext, target] of Object.entries(assoc)) {
    if (target === appId) {
      if (DEFAULT_FILE_ASSOCIATIONS[ext]) assoc[ext] = DEFAULT_FILE_ASSOCIATIONS[ext];
      else delete assoc[ext];
      assocChanged = true;
    }
  }
  if (assocChanged) writeFileAssocMap(assoc);
  await registryChanged();
  return true;
}

export function getFileAssociations(): Record<string, string> {
  return readFileAssocMap();
}

export function setFileAssociation(ext: string, appId: string): void {
  const normalized = ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`;
  const assoc = readFileAssocMap();
  assoc[normalized] = appId;
  writeFileAssocMap(assoc);
  notifyRegistryChange();
}

export function resolveAppForFile(fileName: string): string | null {
  const dot = fileName.lastIndexOf('.');
  if (dot === -1 || dot === fileName.length - 1) return null;
  const ext = fileName.slice(dot).toLowerCase();
  const map = readFileAssocMap();
  const candidate = map[ext];
  if (candidate && getManifestById(candidate)) return candidate;
  const matchedApp = getAppRegistry().find((a) => a.supportedExtensions?.some((e) => e.toLowerCase() === ext));
  return matchedApp?.id ?? null;
}

export function subscribeRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

export function getAppDisplayName(
  manifest: WinAppManifest,
  ctx: { isFullscreen: boolean },
): string {
  return manifest.getDynamicLabel ? manifest.getDynamicLabel(ctx) : manifest.name;
}
