import './browser.css';
import { getAccountState } from '../../../wow/kernel/account';
import type { ThemeMode, WinAppHostContext, WinAppLifecycle, WinAppModule } from '../types';

type SearchEngineId = 'bing' | 'duckduckgo' | 'baidu' | 'wikipedia';
type NtpBgId = 'dune' | 'bloom' | 'aurora' | 'clean';
type EdgeThemePref = 'system' | 'dark' | 'light';
type OpenFlyout = null | 'tab-actions' | 'site-info' | 'star-edit' | 'favorites' | 'history' | 'menu' | 'ntp-settings';

interface BookmarkItem {
  title: string;
  url: string;
}

interface HistoryEntry {
  title: string;
  url: string;
  visitedAt: number;
}

interface BrowserPrefs {
  theme: EdgeThemePref;
  searchEngine: SearchEngineId;
  ntpBg: NtpBgId;
  showFavBar: boolean;
  showQuickLinks: boolean;
}

interface BrowserTab {
  id: number;
  title: string;
  url: string; // '' = new tab; 'edge://settings' | 'edge://favorites' | 'edge://history' | https://... | /...
  history: string[];
  historyIndex: number;
  pinned: boolean;
  loading: boolean;
  zoom: number;
  paneEl: HTMLElement;
  frameEl: HTMLIFrameElement | null;
}

const BOOKMARKS_KEY = 'bookmarks:v2';
const HISTORY_KEY = 'history:v1';
const PREFS_KEY = 'browser-prefs:v1';

const DEFAULT_BOOKMARKS: BookmarkItem[] = [
  { title: '哔哩哔哩', url: 'https://www.bilibili.com/' },
  { title: '维基百科', url: 'https://zh.wikipedia.org/wiki/Wikipedia:%E9%A6%96%E9%A1%B5' },
  { title: 'Bing 搜索', url: 'https://cn.bing.com/' },
  { title: 'MDN 文档', url: 'https://developer.mozilla.org/zh-CN/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'WOW 协议演示', url: '/demo-app' },
];

const DEFAULT_PREFS: BrowserPrefs = {
  theme: 'system',
  searchEngine: 'bing',
  ntpBg: 'dune',
  showFavBar: true,
  showQuickLinks: true,
};

const SEARCH_ENGINES: Record<SearchEngineId, { label: string; template: (q: string) => string }> = {
  bing: { label: 'Bing', template: (q) => `https://cn.bing.com/search?q=${encodeURIComponent(q)}` },
  duckduckgo: { label: 'DuckDuckGo', template: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  baidu: { label: '百度', template: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}` },
  wikipedia: { label: '维基百科', template: (q) => `https://zh.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}` },
};

const ED_ICONS = {
  chevronDown: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 6L8 10.5L12.5 6" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  plus: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3V13M3 8H13" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  close: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  back: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3.4M7.4 4L3.4 8L7.4 12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  forward: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8H12.6M8.6 4L12.6 8L8.6 12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  reload: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8A5 5 0 1 1 11.4 4.3M11.6 2.5V4.8H9.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  home: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 7.4L8 2.8L13.5 7.4V13.2H9.8V9.6H6.2V13.2H2.5V7.4Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
  search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.35"/><path d="M10.5 10.5L13.8 13.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  lock: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.4" stroke="currentColor" stroke-width="1.25"/><path d="M5.5 7V5.2C5.5 3.8 6.6 2.7 8 2.7C9.4 2.7 10.5 3.8 10.5 5.2V7" stroke="currentColor" stroke-width="1.25"/></svg>`,
  star: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.2L9.7 5.8L13.6 6.3L10.7 9L11.5 12.9L8 11L4.5 12.9L5.3 9L2.4 6.3L6.3 5.8L8 2.2Z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/></svg>`,
  starFilled: `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 2L9.8 5.7L13.8 6.2L10.9 9L11.6 13L8 11.1L4.4 13L5.1 9L2.2 6.2L6.2 5.7L8 2Z"/></svg>`,
  favHub: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.2 2.6L7.4 5.2L10.2 5.6L8.2 7.5L8.7 10.3L6.2 8.9L3.7 10.3L4.2 7.5L2.2 5.6L5 5.2L6.2 2.6Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M10.5 10.2H14M10.5 12.8H14M3 12.8H8.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  history: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.2 8A4.8 4.8 0 1 0 4.6 4.6L2.8 6.4M2.8 3.6V6.4H5.6" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 5.2V8.2L10.1 9.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  split: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.6" width="12" height="10.8" rx="1.8" stroke="currentColor" stroke-width="1.25"/><path d="M8 2.6V13.4" stroke="currentColor" stroke-width="1.25"/></svg>`,
  external: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9.4 2.8H13.2V6.6M13 3L7.2 8.8M11.6 9.4V12.2C11.6 12.8 11.1 13.2 10.5 13.2H3.8C3.2 13.2 2.8 12.8 2.8 12.2V5.5C2.8 4.9 3.2 4.4 3.8 4.4H6.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  more: `<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3.2" cy="8" r="1.2"/><circle cx="8" cy="8" r="1.2"/><circle cx="12.8" cy="8" r="1.2"/></svg>`,
  user: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="5.6" r="2.5" stroke="currentColor" stroke-width="1.25"/><path d="M3.4 13.2C4.1 10.9 5.8 9.7 8 9.7C10.2 9.7 11.9 10.9 12.6 13.2" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  gear: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="2.7" stroke="currentColor" stroke-width="1.35"/><path d="M10 2.5V4.2M10 15.8V17.5M2.5 10H4.2M15.8 10H17.5M4.7 4.7L5.9 5.9M14.1 14.1L15.3 15.3M15.3 4.7L14.1 5.9M5.9 14.1L4.7 15.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 4.4H13M6.2 4.4V3.1C6.2 2.8 6.5 2.5 6.8 2.5H9.2C9.5 2.5 9.8 2.8 9.8 3.1V4.4M4.4 4.4L5 12.6C5 13.1 5.4 13.5 5.9 13.5H10.1C10.6 13.5 11 13.1 11 12.6L11.6 4.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  minus: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8H12.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  fullscreen: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5.5 2.8H2.8V5.5M10.5 2.8H13.2V5.5M5.5 13.2H2.8V10.5M10.5 13.2H13.2V10.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  tabNew: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10" rx="1.8" stroke="currentColor" stroke-width="1.25"/><path d="M8 5.8V10.2M5.8 8H10.2" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  print: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4.5 5.5V2.8H11.5V5.5M4.5 11H3C2.5 11 2 10.5 2 10V6.5C2 6 2.5 5.5 3 5.5H13C13.5 5.5 14 6 14 6.5V10C14 10.5 13.5 11 13 11H11.5M4.5 9.2H11.5V13.2H4.5V9.2Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  globe: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.6" stroke="currentColor" stroke-width="1.25"/><path d="M2.6 8H13.4M8 2.4C9.5 4 10.3 6 10.3 8C10.3 10 9.5 12 8 13.6C6.5 12 5.7 10 5.7 8C5.7 6 6.5 4 8 2.4Z" stroke="currentColor" stroke-width="1.1"/></svg>`,
  newTabGlyph: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10" rx="2" stroke="currentColor" stroke-width="1.25"/><path d="M2.2 6.2H13.8" stroke="currentColor" stroke-width="1.2"/></svg>`,
};

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function hashColor(str: string): string {
  const palette = ['#2d8cf0', '#00a884', '#7c5dfa', '#e6674a', '#d99b26', '#ec4899', '#0ea5e9'];
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return palette[Math.abs(h) % palette.length];
}

/** Crisp brand/monogram SVG favicons (ZERO emojis!) */
function renderSiteIcon(url: string, size = 16): string {
  const u = url.toLowerCase();
  if (!u || u === 'edge://newtab') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2.6" stroke="currentColor" stroke-width="1.5"/><path d="M2.5 7.5H17.5" stroke="currentColor" stroke-width="1.4"/></svg>`;
  }
  if (u.startsWith('edge://')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" fill="#0078D4"/><path d="M6.2 10.6C6.2 8.2 8 6.4 10.4 6.4C12.6 6.4 14 7.7 14 9.5H8.2C8.4 11 9.5 11.8 11 11.8C12 11.8 12.8 11.4 13.4 10.9L14.2 12.1C13.3 13 12.1 13.5 10.7 13.5C8 13.5 6.2 11.9 6.2 10.6Z" fill="#FFFFFF"/></svg>`;
  }
  if (u.includes('bilibili.com')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#FB7299"/><path d="M8.5 6.5L10.5 8.5M15.5 6.5L13.5 8.5" stroke="#FFF" stroke-width="1.6" stroke-linecap="round"/><rect x="5.5" y="8.5" width="13" height="9" rx="2.4" fill="#FFF"/><circle cx="9.6" cy="12.8" r="1.2" fill="#FB7299"/><circle cx="14.4" cy="12.8" r="1.2" fill="#FB7299"/></svg>`;
  }
  if (u.includes('wikipedia.org')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#F4F5F7"/><text x="12" y="16.5" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="13.5" fill="#1F2328">W</text></svg>`;
  }
  if (u.includes('bing.com')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#008373"/><path d="M8.5 6L11.2 7V14.2L15.4 11.8L13.2 10.8L14.2 8.7L18 10.2V13.8L11.2 17.8L8.5 16.2V6Z" fill="#FFF"/></svg>`;
  }
  if (u.includes('mozilla.org')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#1B6AC9"/><text x="12" y="16" text-anchor="middle" font-family="Segoe UI,sans-serif" font-weight="700" font-size="11.5" fill="#FFF">M</text></svg>`;
  }
  if (u.includes('github.com')) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#24292F"/><path d="M12 6.2C8.8 6.2 6.2 8.8 6.2 12C6.2 14.6 7.9 16.7 10.2 17.5C10.5 17.5 10.6 17.4 10.6 17.2V15.9C9 16.2 8.6 15.1 8.6 15.1C8.3 14.4 7.9 14.2 7.9 14.2C7.4 13.8 8 13.8 8 13.8C8.6 13.9 9 14.5 9 14.5C9.5 15.4 10.4 15.1 10.7 15C10.7 14.6 10.9 14.3 11.1 14.1C9.8 14 8.4 13.5 8.4 11.2C8.4 10.6 8.6 10.1 9 9.7C8.9 9.5 8.7 9 9.1 8.2C9.1 8.2 9.6 8 10.6 8.8C11.1 8.6 11.5 8.6 12 8.6C12.5 8.6 13 8.6 13.4 8.8C14.4 8 14.9 8.2 14.9 8.2C15.3 9 15.1 9.5 15 9.7C15.4 10.1 15.6 10.6 15.6 11.2C15.6 13.5 14.2 14 12.9 14.1C13.1 14.3 13.3 14.7 13.3 15.3V17.2C13.3 17.4 13.4 17.5 13.7 17.5C16.1 16.7 17.8 14.6 17.8 12C17.8 8.8 15.2 6.2 12 6.2Z" fill="#FFF"/></svg>`;
  }
  if (u === '/demo-app') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="#F59E0B"/><path d="M13.2 5.5L7.5 13H12L10.8 18.5L16.5 11H12L13.2 5.5Z" fill="#FFF"/></svg>`;
  }

  let label = 'W';
  try {
    const host = new URL(url, window.location.origin).hostname.replace(/^www\./, '');
    label = (host[0] || 'W').toUpperCase();
  } catch {
    label = 'W';
  }
  const color = hashColor(url);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" fill="${color}"/><text x="12" y="16" text-anchor="middle" font-family="Segoe UI,sans-serif" font-weight="700" font-size="12" fill="#FFF">${esc(label)}</text></svg>`;
}

function labelFromUrl(url: string): string {
  if (!url) return '新建标签页';
  if (url === 'edge://settings') return '设置';
  if (url === 'edge://favorites') return '收藏夹';
  if (url === 'edge://history') return '历史记录';
  if (url === '/demo-app') return 'WOW 协议演示';
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}

function formatHistoryTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const browserApp: WinAppModule = {
  mount(ctx: WinAppHostContext): WinAppLifecycle {
    const { container, shell, wid, launchArgs } = ctx;
    const hostWindow = container.closest<HTMLElement>('.w11-window');
    const titlebar = hostWindow?.querySelector<HTMLElement>('.w11-win-titlebar');
    const originalTitle = titlebar?.querySelector<HTMLElement>('.w11-win-title');
    let titleContent: HTMLElement | null = null;

    let tabSeq = 1;
    let activeTabId = 0;
    let splitTabId: number | null = null;
    const tabs: BrowserTab[] = [];
    const closedTabs: Array<{ title: string; url: string }> = [];

    let openFlyout: OpenFlyout = null;
    let flyoutFilter = '';
    let tabContextMenu: { tabId: number; x: number; y: number } | null = null;
    let showAddShortcutModal = false;
    let draftShortcutTitle = '';
    let draftShortcutUrl = '';
    let starEditTitle = '';

    function loadBookmarks(): BookmarkItem[] {
      const saved = shell.getAppData<BookmarkItem[]>(BOOKMARKS_KEY);
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.filter((b) => b && typeof b.title === 'string' && typeof b.url === 'string');
      }
      return [...DEFAULT_BOOKMARKS];
    }

    function loadHistory(): HistoryEntry[] {
      const saved = shell.getAppData<HistoryEntry[]>(HISTORY_KEY);
      return Array.isArray(saved) ? saved.slice(0, 120) : [];
    }

    function loadPrefs(): BrowserPrefs {
      const saved = shell.getAppData<Partial<BrowserPrefs>>(PREFS_KEY);
      return { ...DEFAULT_PREFS, ...(saved || {}) };
    }

    let bookmarks = loadBookmarks();
    let historyList = loadHistory();
    let prefs = loadPrefs();

    function saveBookmarks() {
      shell.setAppData(BOOKMARKS_KEY, bookmarks);
    }

    function saveHistory() {
      shell.setAppData(HISTORY_KEY, historyList.slice(0, 120));
    }

    function savePrefs() {
      shell.setAppData(PREFS_KEY, prefs);
    }

    function normalizeAddress(raw: string): string {
      const input = raw.trim();
      if (!input) return '';
      if (input === 'edge://newtab' || input === 'about:blank') return '';
      if (/^edge:\/\/(settings|favorites|history)$/i.test(input)) return input.toLowerCase();
      if (input.startsWith('/')) return input;
      if (/^https?:\/\//i.test(input)) return input;
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(input) || /^localhost(:\d+)?(\/.*)?$/i.test(input)) {
        return `https://${input}`;
      }
      return SEARCH_ENGINES[prefs.searchEngine].template(input);
    }

    function recordHistory(title: string, url: string) {
      if (!url || url.startsWith('edge://')) return;
      historyList = [{ title, url, visitedAt: Date.now() }, ...historyList.filter((h) => h.url !== url)].slice(0, 120);
      saveHistory();
    }

    function applyThemeAttribute() {
      if (!hostWindow) return;
      if (prefs.theme === 'system') hostWindow.removeAttribute('data-ed-theme');
      else hostWindow.setAttribute('data-ed-theme', prefs.theme);
    }

    function getActiveTab(): BrowserTab | undefined {
      return tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    }

    function updateWindowTitle() {
      const active = getActiveTab();
      shell.setWindowTitle(wid, active ? `${active.title} - 浏览器` : '浏览器');
    }

    // Build persistent DOM skeleton (so web iframes NEVER reload when chrome/menus update!)
    const root = document.createElement('div');
    root.className = 'ed-root';

    const toolbarEl = document.createElement('div');
    toolbarEl.className = 'ed-toolbar';

    const favbarEl = document.createElement('div');
    favbarEl.className = 'ed-favbar';

    const stageEl = document.createElement('div');
    stageEl.className = 'ed-stage';

    const loadingBarEl = document.createElement('div');
    loadingBarEl.className = 'ed-loading-bar';
    stageEl.append(loadingBarEl);

    const overlayLayerEl = document.createElement('div');
    root.append(toolbarEl, favbarEl, stageEl, overlayLayerEl);
    container.replaceChildren(root);

    // Inject Edge Tabbed Titlebar into hostWindow titlebar
    if (titlebar) {
      originalTitle?.style.setProperty('display', 'none');
      titleContent = document.createElement('div');
      titleContent.className = 'ed-titlebar';
      const controls = titlebar.querySelector('.w11-win-controls');
      titlebar.insertBefore(titleContent, controls);
    }

    function renderTitlebar() {
      if (!titleContent) return;
      const ordered = [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
      titleContent.innerHTML = `
        <button type="button" class="ed-tab-actions-btn${openFlyout === 'tab-actions' ? ' is-open' : ''}" data-ed-flyout="tab-actions" title="标签页操作" aria-label="标签页操作">${ED_ICONS.chevronDown}</button>
        <div class="ed-tabs-strip" role="tablist" aria-label="浏览器标签页">
          ${ordered
            .map((t) => {
              const isActive = t.id === activeTabId;
              const isSplit = splitTabId === t.id;
              return `
                <div class="ed-tab${isActive ? ' is-active' : ''}${t.pinned ? ' is-pinned' : ''}" role="tab" aria-selected="${isActive}" data-ed-tab="${t.id}" title="${esc(t.url || t.title)}">
                  <span class="ed-tab-ico">${t.loading ? '<i class="ed-tab-spin"></i>' : renderSiteIcon(t.url, 15)}</span>
                  ${t.pinned ? '' : `<span class="ed-tab-title">${esc(t.title)}${isSplit ? ' · 分屏' : ''}</span>`}
                  ${
                    t.pinned
                      ? ''
                      : `<button type="button" class="ed-tab-close" data-ed-close-tab="${t.id}" aria-label="关闭标签页">${ED_ICONS.close}</button>`
                  }
                </div>
              `;
            })
            .join('')}
        </div>
        <button type="button" class="ed-tab-add" data-ed-new-tab title="新建标签页 (Ctrl+T)" aria-label="新建标签页">${ED_ICONS.plus}</button>
      `;
    }

    function renderToolbar() {
      const tab = getActiveTab();
      const canBack = Boolean(tab && tab.historyIndex > 0);
      const canForward = Boolean(tab && tab.historyIndex < tab.history.length - 1);
      const isWeb = Boolean(tab?.url && !tab.url.startsWith('edge://'));
      const isStarred = Boolean(tab?.url && bookmarks.some((b) => b.url === tab.url));
      const siteGlyph = !tab?.url
        ? ED_ICONS.search
        : tab.url.startsWith('edge://')
          ? renderSiteIcon('edge://settings', 15)
          : ED_ICONS.lock;
      const account = getAccountState();

      const focusedOmni = document.activeElement?.matches('[data-ed-omnibox-input]') ?? false;
      const prevOmniVal = focusedOmni && document.activeElement instanceof HTMLInputElement ? document.activeElement.value : null;

      toolbarEl.innerHTML = `
        <button type="button" class="ed-tb-btn" data-ed-cmd="back" ${canBack ? '' : 'disabled'} title="后退 (Alt+Left)" aria-label="后退">${ED_ICONS.back}</button>
        <button type="button" class="ed-tb-btn" data-ed-cmd="forward" ${canForward ? '' : 'disabled'} title="前进 (Alt+Right)" aria-label="前进">${ED_ICONS.forward}</button>
        <button type="button" class="ed-tb-btn" data-ed-cmd="reload" ${tab?.url ? '' : 'disabled'} title="${tab?.loading ? '停止' : '刷新 (Ctrl+R)'}" aria-label="刷新">${tab?.loading ? ED_ICONS.close : ED_ICONS.reload}</button>
        <button type="button" class="ed-tb-btn" data-ed-cmd="home" title="新建标签页" aria-label="起始页">${ED_ICONS.home}</button>

        <form class="ed-omnibox" data-ed-omnibox-form>
          <button type="button" class="ed-omni-icon-btn" data-ed-flyout="site-info" title="查看站点信息" aria-label="站点信息">${siteGlyph}</button>
          <input type="text" class="ed-omni-input" data-ed-omnibox-input value="${esc(prevOmniVal ?? (tab?.url || ''))}" placeholder="搜索或输入 Web 地址" autocomplete="off" />
          ${tab && tab.zoom !== 100 ? `<button type="button" class="ed-zoom-pill" data-ed-cmd="zoom-reset" title="点击还原 100%">${tab.zoom}%</button>` : ''}
          ${
            tab?.url && !tab.url.startsWith('edge://')
              ? `<button type="button" class="ed-omni-icon-btn${isStarred ? ' is-starred' : ''}" data-ed-cmd="toggle-star" title="${isStarred ? '编辑收藏夹' : '将此页添加到收藏夹'}" aria-label="收藏">${isStarred ? ED_ICONS.starFilled : ED_ICONS.star}</button>`
              : ''
          }
        </form>

        <button type="button" class="ed-tb-btn${openFlyout === 'favorites' ? ' is-open' : ''}" data-ed-flyout="favorites" title="收藏夹 (Ctrl+Shift+O)" aria-label="收藏夹">${ED_ICONS.favHub}</button>
        <button type="button" class="ed-tb-btn${openFlyout === 'history' ? ' is-open' : ''}" data-ed-flyout="history" title="历史记录 (Ctrl+H)" aria-label="历史记录">${ED_ICONS.history}</button>
        <button type="button" class="ed-tb-btn${splitTabId !== null ? ' is-active' : ''}" data-ed-cmd="toggle-split" title="分屏视图 (Ctrl+Shift+2)" aria-label="分屏视图">${ED_ICONS.split}</button>
        <button type="button" class="ed-tb-btn" data-ed-cmd="open-external" ${isWeb ? '' : 'disabled'} title="在系统浏览器新标签页打开" aria-label="外部打开">${ED_ICONS.external}</button>
        <button type="button" class="ed-profile-btn" data-ed-open-settings title="${esc(account.username)} · 浏览器设置" aria-label="配置文件">${ED_ICONS.user}</button>
        <button type="button" class="ed-tb-btn${openFlyout === 'menu' ? ' is-open' : ''}" data-ed-flyout="menu" title="设置及其他" aria-label="更多菜单">${ED_ICONS.more}</button>
      `;

      loadingBarEl.classList.toggle('is-loading', Boolean(tab?.loading));
      updateWindowTitle();
    }

    function renderFavBar() {
      favbarEl.classList.toggle('is-hidden', !prefs.showFavBar);
      if (!prefs.showFavBar) return;
      favbarEl.innerHTML = `
        ${bookmarks
          .map(
            (bm, idx) => `
            <button type="button" class="ed-fav-item" data-ed-open-url="${esc(bm.url)}" data-ed-bm-idx="${idx}" title="${esc(bm.url)}">
              ${renderSiteIcon(bm.url, 15)}
              <span>${esc(bm.title)}</span>
            </button>
          `,
          )
          .join('')}
        <button type="button" class="ed-fav-manage" data-ed-open-url="edge://favorites">管理收藏夹</button>
      `;
    }

    function renderOverlays() {
      const tab = getActiveTab();
      let html = '';

      if (openFlyout === 'tab-actions') {
        html += `
          <div class="ed-flyout is-left" role="menu">
            <div class="ed-flyout-head">
              <strong>标签页操作</strong>
              <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
            </div>
            <div class="ed-flyout-body">
              <button type="button" class="ed-menu-item" data-ed-new-tab><span class="ed-menu-ico">${ED_ICONS.tabNew}</span><span class="ed-menu-label">新建标签页</span><span class="ed-menu-key">Ctrl+T</span></button>
              <button type="button" class="ed-menu-item" data-ed-cmd="reopen-closed" ${closedTabs.length === 0 ? 'disabled' : ''}><span class="ed-menu-ico">${ED_ICONS.history}</span><span class="ed-menu-label">重新打开关闭的标签页</span><span class="ed-menu-key">Ctrl+Shift+T</span></button>
              <button type="button" class="ed-menu-item" data-ed-cmd="toggle-split"><span class="ed-menu-ico">${ED_ICONS.split}</span><span class="ed-menu-label">${splitTabId !== null ? '退出分屏视图' : '开启分屏视图'}</span><span class="ed-menu-key">Ctrl+Shift+2</span></button>
              <div class="ed-menu-sep"></div>
              <div style="padding:4px 10px;font-size:11px;color:var(--ed-text-ter);">打开的标签页 (${tabs.length})</div>
              ${tabs
                .map(
                  (t) => `
                  <button type="button" class="ed-menu-item" data-ed-tab="${t.id}">
                    <span class="ed-menu-ico">${renderSiteIcon(t.url, 14)}</span>
                    <span class="ed-menu-label">${esc(t.title)}</span>
                  </button>
                `,
                )
                .join('')}
            </div>
          </div>
        `;
      } else if (openFlyout === 'site-info' && tab) {
        let hostText = '新建标签页';
        let securityText = 'WinOnWeb 内部受信任页面';
        if (tab.url && !tab.url.startsWith('edge://')) {
          try {
            const p = new URL(tab.url, window.location.origin);
            hostText = p.hostname || tab.url;
            securityText =
              p.origin === window.location.origin
                ? '同源受信任应用页'
                : p.protocol === 'https:'
                  ? 'HTTPS 加密连接 · 隔离访客态 iframe 沙盒'
                  : '普通 HTTP 连接';
          } catch {
            hostText = tab.url;
          }
        }
        html += `
          <div class="ed-flyout is-siteinfo">
            <div class="ed-flyout-head">
              <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(hostText)}</strong>
              <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
            </div>
            <div class="ed-flyout-body" style="padding:12px 14px;gap:10px;">
              <div style="font-size:12px;color:var(--ed-text-sec);line-height:1.55;">${esc(securityText)}</div>
              ${
                tab.url && !tab.url.startsWith('edge://')
                  ? `<div style="font-size:11.5px;color:var(--ed-text-ter);line-height:1.5;">部分外部网站通过 X-Frame-Options / CSP 禁止内嵌显示，若页面空白可点击下方按钮在宿主浏览器打开。</div>
                     <div style="display:flex;gap:8px;margin-top:4px;">
                       <button type="button" class="w11-ctrl-btn is-accent" data-ed-cmd="open-external" style="flex:1;">在外部浏览器打开</button>
                       <button type="button" class="w11-ctrl-btn" data-ed-cmd="copy-url">复制链接</button>
                     </div>`
                  : ''
              }
            </div>
          </div>
        `;
      } else if (openFlyout === 'star-edit' && tab?.url) {
        html += `
          <div class="ed-flyout" style="width:300px;">
            <div class="ed-flyout-head">
              <strong>已添加收藏夹</strong>
              <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
            </div>
            <div class="ed-flyout-body" style="padding:12px 14px;gap:10px;">
              <label class="ed-field">
                <span>名称</span>
                <input type="text" data-ed-star-title value="${esc(starEditTitle)}" />
              </label>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
                <button type="button" class="w11-ctrl-btn" data-ed-cmd="remove-star">删除</button>
                <button type="button" class="w11-ctrl-btn is-accent" data-ed-cmd="save-star">完成</button>
              </div>
            </div>
          </div>
        `;
      } else if (openFlyout === 'favorites') {
        const q = flyoutFilter.trim().toLowerCase();
        const filtered = bookmarks.filter(
          (b) => !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q),
        );
        html += `
          <div class="ed-flyout">
            <div class="ed-flyout-head">
              <strong>收藏夹</strong>
              <div style="display:flex;gap:2px;">
                <button type="button" class="ed-tb-btn" data-ed-open-url="edge://favorites" title="管理收藏夹">${ED_ICONS.more}</button>
                <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
              </div>
            </div>
            <input type="text" class="ed-flyout-search" data-ed-flyout-search value="${esc(flyoutFilter)}" placeholder="搜索收藏夹" />
            <div class="ed-flyout-body">
              ${
                filtered.length > 0
                  ? filtered
                      .map(
                        (bm) => `
                        <button type="button" class="ed-menu-item" data-ed-open-url="${esc(bm.url)}">
                          <span class="ed-menu-ico">${renderSiteIcon(bm.url, 15)}</span>
                          <span class="ed-menu-label">${esc(bm.title)}</span>
                        </button>
                      `,
                      )
                      .join('')
                  : `<div style="padding:20px;text-align:center;font-size:12px;color:var(--ed-text-ter);">暂无匹配收藏</div>`
              }
            </div>
          </div>
        `;
      } else if (openFlyout === 'history') {
        const q = flyoutFilter.trim().toLowerCase();
        const filtered = historyList.filter(
          (h) => !q || h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q),
        );
        html += `
          <div class="ed-flyout">
            <div class="ed-flyout-head">
              <strong>历史记录</strong>
              <div style="display:flex;gap:2px;">
                <button type="button" class="ed-tb-btn" data-ed-cmd="clear-history" title="清除历史记录">${ED_ICONS.trash}</button>
                <button type="button" class="ed-tb-btn" data-ed-open-url="edge://history" title="全部历史记录">${ED_ICONS.more}</button>
                <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
              </div>
            </div>
            <input type="text" class="ed-flyout-search" data-ed-flyout-search value="${esc(flyoutFilter)}" placeholder="搜索历史记录" />
            <div class="ed-flyout-body">
              ${
                filtered.length > 0
                  ? filtered
                      .slice(0, 24)
                      .map(
                        (h) => `
                        <button type="button" class="ed-menu-item" data-ed-open-url="${esc(h.url)}" title="${esc(h.url)}">
                          <span class="ed-menu-ico">${renderSiteIcon(h.url, 15)}</span>
                          <span class="ed-menu-label">${esc(h.title)}</span>
                          <span class="ed-menu-key">${formatHistoryTime(h.visitedAt)}</span>
                        </button>
                      `,
                      )
                      .join('')
                  : `<div style="padding:20px;text-align:center;font-size:12px;color:var(--ed-text-ter);">暂无浏览历史</div>`
              }
            </div>
          </div>
        `;
      } else if (openFlyout === 'menu') {
        const z = tab?.zoom ?? 100;
        html += `
          <div class="ed-flyout is-menu" role="menu">
            <button type="button" class="ed-menu-item" data-ed-new-tab><span class="ed-menu-ico">${ED_ICONS.tabNew}</span><span class="ed-menu-label">新建标签页</span><span class="ed-menu-key">Ctrl+T</span></button>
            <button type="button" class="ed-menu-item" data-ed-cmd="new-window"><span class="ed-menu-ico">${ED_ICONS.newTabGlyph}</span><span class="ed-menu-label">新建窗口</span><span class="ed-menu-key">Ctrl+N</span></button>
            <div class="ed-menu-sep"></div>
            <div class="ed-zoom-row">
              <span class="ed-menu-ico">${ED_ICONS.search}</span>
              <span>缩放</span>
              <div class="ed-zoom-controls">
                <button type="button" data-ed-cmd="zoom-out" title="缩小">${ED_ICONS.minus}</button>
                <span data-ed-cmd="zoom-reset" title="还原 100%">${z}%</span>
                <button type="button" data-ed-cmd="zoom-in" title="放大">${ED_ICONS.plus}</button>
                <button type="button" data-ed-cmd="toggle-fullscreen" title="全屏">${ED_ICONS.fullscreen}</button>
              </div>
            </div>
            <div class="ed-menu-sep"></div>
            <button type="button" class="ed-menu-item" data-ed-open-url="edge://favorites"><span class="ed-menu-ico">${ED_ICONS.star}</span><span class="ed-menu-label">收藏夹</span><span class="ed-menu-key">Ctrl+Shift+O</span></button>
            <button type="button" class="ed-menu-item" data-ed-open-url="edge://history"><span class="ed-menu-ico">${ED_ICONS.history}</span><span class="ed-menu-label">历史记录</span><span class="ed-menu-key">Ctrl+H</span></button>
            <button type="button" class="ed-menu-item" data-ed-cmd="toggle-favbar"><span class="ed-menu-ico">${ED_ICONS.favHub}</span><span class="ed-menu-label">${prefs.showFavBar ? '隐藏收藏夹栏' : '显示收藏夹栏'}</span><span class="ed-menu-key">Ctrl+Shift+B</span></button>
            <div class="ed-menu-sep"></div>
            <button type="button" class="ed-menu-item" data-ed-cmd="toggle-split"><span class="ed-menu-ico">${ED_ICONS.split}</span><span class="ed-menu-label">${splitTabId !== null ? '关闭分屏' : '分屏'}</span><span class="ed-menu-key">Ctrl+Shift+2</span></button>
            <button type="button" class="ed-menu-item" data-ed-cmd="clear-history"><span class="ed-menu-ico">${ED_ICONS.trash}</span><span class="ed-menu-label">删除浏览数据</span></button>
            <button type="button" class="ed-menu-item" data-ed-cmd="open-external" ${tab?.url && !tab.url.startsWith('edge://') ? '' : 'disabled'}><span class="ed-menu-ico">${ED_ICONS.external}</span><span class="ed-menu-label">在外部浏览器打开</span></button>
            <div class="ed-menu-sep"></div>
            <button type="button" class="ed-menu-item" data-ed-open-url="edge://settings"><span class="ed-menu-ico">${ED_ICONS.gear}</span><span class="ed-menu-label">设置</span></button>
            <button type="button" class="ed-menu-item" data-ed-cmd="close-window"><span class="ed-menu-ico">${ED_ICONS.close}</span><span class="ed-menu-label">关闭浏览器</span></button>
          </div>
        `;
      } else if (openFlyout === 'ntp-settings') {
        const bgOpts: Array<{ id: NtpBgId; label: string }> = [
          { id: 'dune', label: '黄昏沙丘' },
          { id: 'bloom', label: 'Win11 Bloom' },
          { id: 'aurora', label: '极光夜空' },
          { id: 'clean', label: '纯净极简' },
        ];
        html += `
          <div class="ed-flyout" style="top:96px;right:18px;width:296px;">
            <div class="ed-flyout-head">
              <strong>页面设置</strong>
              <button type="button" class="ed-tb-btn" data-ed-close-flyout aria-label="关闭">${ED_ICONS.close}</button>
            </div>
            <div class="ed-flyout-body" style="padding:12px 14px;gap:12px;">
              <div>
                <div style="font-size:12px;color:var(--ed-text-sec);margin-bottom:6px;">背景风格</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                  ${bgOpts
                    .map(
                      (b) =>
                        `<button type="button" class="w11-ctrl-btn${prefs.ntpBg === b.id ? ' is-accent' : ''}" data-ed-set-ntp-bg="${b.id}" style="height:30px;font-size:12px;">${b.label}</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <label style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;">
                <span>显示快捷方式</span>
                <input type="checkbox" data-ed-toggle-ql ${prefs.showQuickLinks ? 'checked' : ''} style="accent-color:var(--win-accent);" />
              </label>
              <label style="display:flex;align-items:center;justify-content:space-between;font-size:12.5px;">
                <span>显示收藏夹栏</span>
                <input type="checkbox" data-ed-toggle-favbar-chk ${prefs.showFavBar ? 'checked' : ''} style="accent-color:var(--win-accent);" />
              </label>
            </div>
          </div>
        `;
      }

      if (showAddShortcutModal) {
        html += `
          <div class="ed-modal-backdrop" data-ed-modal-backdrop>
            <div class="ed-modal" role="dialog" aria-modal="true" aria-label="添加快捷方式">
              <div class="ed-modal-body">
                <h3>添加快捷方式</h3>
                <label class="ed-field">
                  <span>名称</span>
                  <input type="text" data-ed-draft-title value="${esc(draftShortcutTitle)}" placeholder="例如 GitHub" />
                </label>
                <label class="ed-field">
                  <span>URL</span>
                  <input type="text" data-ed-draft-url value="${esc(draftShortcutUrl)}" placeholder="https://github.com" />
                </label>
              </div>
              <div class="ed-modal-foot">
                <button type="button" class="w11-ctrl-btn" data-ed-close-modal>取消</button>
                <button type="button" class="w11-ctrl-btn is-accent" data-ed-submit-shortcut>添加</button>
              </div>
            </div>
          </div>
        `;
      }

      if (tabContextMenu) {
        const ct = tabs.find((t) => t.id === tabContextMenu?.tabId);
        if (ct) {
          html += `
            <div class="ed-ctx-menu" style="left:${tabContextMenu.x}px;top:${tabContextMenu.y}px;" role="menu">
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="reload" data-ed-ctx-id="${ct.id}" ${ct.url ? '' : 'disabled'}><span class="ed-menu-label">刷新</span></button>
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="duplicate" data-ed-ctx-id="${ct.id}"><span class="ed-menu-label">复制标签页</span></button>
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="pin" data-ed-ctx-id="${ct.id}"><span class="ed-menu-label">${ct.pinned ? '取消固定标签页' : '固定标签页'}</span></button>
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="split" data-ed-ctx-id="${ct.id}"><span class="ed-menu-label">在分屏中打开</span></button>
              <div class="ed-menu-sep"></div>
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="close" data-ed-ctx-id="${ct.id}"><span class="ed-menu-label">关闭标签页</span></button>
              <button type="button" class="ed-menu-item" data-ed-tab-ctx="close-others" data-ed-ctx-id="${ct.id}" ${tabs.length <= 1 ? 'disabled' : ''}><span class="ed-menu-label">关闭其他标签页</span></button>
            </div>
          `;
        }
      }

      overlayLayerEl.innerHTML = html;
      const flySearch = overlayLayerEl.querySelector<HTMLInputElement>('[data-ed-flyout-search]');
      if (flySearch && flyoutFilter) {
        flySearch.focus();
        flySearch.setSelectionRange(flyoutFilter.length, flyoutFilter.length);
      }
    }

    function renderNtpIntoPane(tab: BrowserTab) {
      tab.frameEl = null;
      tab.loading = false;
      const engine = SEARCH_ENGINES[prefs.searchEngine];
      tab.paneEl.innerHTML = `
        <div class="ed-ntp" data-ntp-bg="${prefs.ntpBg}">
          <button type="button" class="ed-ntp-gear" data-ed-flyout="ntp-settings" title="页面设置" aria-label="页面设置">${ED_ICONS.gear}</button>
          <div class="ed-ntp-center">
            <form class="ed-ntp-search" data-ed-ntp-form="${tab.id}">
              <span class="ed-ntp-search-ico">${ED_ICONS.search}</span>
              <input type="text" data-ed-ntp-input placeholder="搜索 Web 或输入网址" autocomplete="off" />
              <button type="button" class="ed-engine-pill" data-ed-cycle-engine title="点击切换搜索引擎">${esc(engine.label)}</button>
            </form>
            ${
              prefs.showQuickLinks
                ? `<div class="ed-quick-row">
                    ${bookmarks
                      .map(
                        (bm, idx) => `
                        <div class="ed-ql-tile" data-ed-open-url="${esc(bm.url)}" data-ed-in-tab="${tab.id}" title="${esc(bm.url)}">
                          <button type="button" class="ed-ql-del" data-ed-del-bm="${idx}" title="移除快捷方式" aria-label="移除">${ED_ICONS.close}</button>
                          <span class="ed-ql-box">${renderSiteIcon(bm.url, 24)}</span>
                          <span class="ed-ql-name">${esc(bm.title)}</span>
                        </div>
                      `,
                      )
                      .join('')}
                    <button type="button" class="ed-ql-tile" data-ed-open-add-shortcut title="添加快捷方式">
                      <span class="ed-ql-box">${ED_ICONS.plus}</span>
                      <span class="ed-ql-name">添加快捷方式</span>
                    </button>
                  </div>`
                : ''
            }
          </div>
        </div>
      `;
    }

    function renderInternalPage(tab: BrowserTab, url: string) {
      tab.frameEl = null;
      tab.loading = false;

      if (url === 'edge://settings') {
        tab.paneEl.innerHTML = `
          <div class="ed-internal">
            <div class="ed-internal-inner">
              <div class="ed-internal-head"><h1>设置</h1></div>
              <div class="ed-set-card">
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>外观主题</strong><small>自定义浏览器的浅色或深色界面</small></div>
                  <div class="ed-seg">
                    <button type="button" class="${prefs.theme === 'system' ? 'is-active' : ''}" data-ed-set-theme="system">系统默认</button>
                    <button type="button" class="${prefs.theme === 'light' ? 'is-active' : ''}" data-ed-set-theme="light">浅色</button>
                    <button type="button" class="${prefs.theme === 'dark' ? 'is-active' : ''}" data-ed-set-theme="dark">深色</button>
                  </div>
                </div>
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>地址栏搜索引擎</strong><small>在地址栏与新标签页直接输入关键词时使用的搜索引擎</small></div>
                  <select class="ed-select" data-ed-set-engine>
                    ${(Object.keys(SEARCH_ENGINES) as SearchEngineId[])
                      .map(
                        (id) => `<option value="${id}" ${prefs.searchEngine === id ? 'selected' : ''}>${SEARCH_ENGINES[id].label}</option>`,
                      )
                      .join('')}
                  </select>
                </div>
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>新标签页背景</strong><small>选择打开新标签页时展示的视觉主题</small></div>
                  <select class="ed-select" data-ed-set-ntp-select>
                    <option value="dune" ${prefs.ntpBg === 'dune' ? 'selected' : ''}>黄昏沙丘</option>
                    <option value="bloom" ${prefs.ntpBg === 'bloom' ? 'selected' : ''}>Win11 Bloom</option>
                    <option value="aurora" ${prefs.ntpBg === 'aurora' ? 'selected' : ''}>极光夜空</option>
                    <option value="clean" ${prefs.ntpBg === 'clean' ? 'selected' : ''}>纯净极简</option>
                  </select>
                </div>
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>收藏夹栏</strong><small>始终在地址栏下方显示收藏夹栏 (Ctrl+Shift+B)</small></div>
                  <button type="button" class="w11-ctrl-btn" data-ed-cmd="toggle-favbar">${prefs.showFavBar ? '已开启' : '已关闭'}</button>
                </div>
              </div>
              <div class="ed-set-card">
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>清除浏览历史</strong><small>当前共保存 ${historyList.length} 条本地历史记录</small></div>
                  <button type="button" class="w11-ctrl-btn" data-ed-cmd="clear-history">立即清除</button>
                </div>
                <div class="ed-set-row">
                  <div class="ed-set-copy"><strong>关于浏览器</strong><small>WinOnWeb 浏览器 · Edge 风格多标签内核，支持分屏视图与隔离访客态浏览</small></div>
                  <span style="font-size:12px;color:var(--ed-text-ter);">v2.0</span>
                </div>
              </div>
            </div>
          </div>
        `;
        return;
      }

      if (url === 'edge://favorites') {
        tab.paneEl.innerHTML = `
          <div class="ed-internal">
            <div class="ed-internal-inner">
              <div class="ed-internal-head">
                <h1>收藏夹</h1>
                <button type="button" class="w11-ctrl-btn is-accent" data-ed-open-add-shortcut>添加收藏</button>
              </div>
              <div class="ed-set-card">
                ${
                  bookmarks.length > 0
                    ? bookmarks
                        .map(
                          (bm, idx) => `
                          <div class="ed-list-row" data-ed-open-url="${esc(bm.url)}">
                            ${renderSiteIcon(bm.url, 20)}
                            <div class="ed-list-meta"><strong>${esc(bm.title)}</strong><small>${esc(bm.url)}</small></div>
                            <button type="button" class="ed-tb-btn" data-ed-del-bm="${idx}" title="删除">${ED_ICONS.trash}</button>
                          </div>
                        `,
                        )
                        .join('')
                    : `<div style="padding:36px;text-align:center;color:var(--ed-text-ter);font-size:13px;">收藏夹为空</div>`
                }
              </div>
            </div>
          </div>
        `;
        return;
      }

      // edge://history
      tab.paneEl.innerHTML = `
        <div class="ed-internal">
          <div class="ed-internal-inner">
            <div class="ed-internal-head">
              <h1>历史记录</h1>
              <button type="button" class="w11-ctrl-btn" data-ed-cmd="clear-history">清除浏览历史</button>
            </div>
            <div class="ed-set-card">
              ${
                historyList.length > 0
                  ? historyList
                      .map(
                        (h) => `
                        <div class="ed-list-row" data-ed-open-url="${esc(h.url)}">
                          ${renderSiteIcon(h.url, 18)}
                          <div class="ed-list-meta"><strong>${esc(h.title)}</strong><small>${esc(h.url)}</small></div>
                          <span style="font-size:12px;color:var(--ed-text-ter);">${formatHistoryTime(h.visitedAt)}</span>
                        </div>
                      `,
                      )
                      .join('')
                  : `<div style="padding:36px;text-align:center;color:var(--ed-text-ter);font-size:13px;">暂无浏览历史</div>`
              }
            </div>
          </div>
        </div>
      `;
    }

    function applyFrameZoom(tab: BrowserTab) {
      if (!tab.frameEl) return;
      const scale = tab.zoom / 100;
      if (tab.zoom === 100) {
        tab.frameEl.style.transform = '';
        tab.frameEl.style.width = '100%';
        tab.frameEl.style.height = '100%';
      } else {
        tab.frameEl.style.transform = `scale(${scale})`;
        tab.frameEl.style.width = `${100 / scale}%`;
        tab.frameEl.style.height = `${100 / scale}%`;
      }
    }

    function renderWebIntoPane(tab: BrowserTab, url: string) {
      const wrap = document.createElement('div');
      wrap.className = 'ed-frame-wrap';

      const frame = document.createElement('iframe');
      frame.className = 'ed-frame';
      try {
        if (new URL(url, window.location.origin).origin !== window.location.origin) {
          frame.setAttribute('credentialless', '');
        }
      } catch {}
      frame.setAttribute('referrerpolicy', 'no-referrer-when-downgrade');
      frame.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; clipboard-read; clipboard-write');

      tab.loading = true;
      frame.addEventListener('load', () => {
        tab.loading = false;
        renderTitlebar();
        if (tab.id === activeTabId) renderToolbar();
      });
      frame.src = url;

      wrap.append(frame);
      tab.frameEl = frame;
      tab.paneEl.replaceChildren(wrap);
      applyFrameZoom(tab);
    }

    function syncStageLayout() {
      const hasValidSplit = splitTabId !== null && splitTabId !== activeTabId && tabs.some((t) => t.id === splitTabId);
      if (!hasValidSplit) splitTabId = null;
      stageEl.classList.toggle('is-split', Boolean(hasValidSplit));

      tabs.forEach((t) => {
        t.paneEl.classList.remove('is-active', 'is-split-left', 'is-split-right', 'is-split-focused');
        if (hasValidSplit) {
          if (t.id === activeTabId) {
            t.paneEl.classList.add('is-split-left', 'is-split-focused');
          } else if (t.id === splitTabId) {
            t.paneEl.classList.add('is-split-right');
          }
        } else if (t.id === activeTabId) {
          t.paneEl.classList.add('is-active');
        }
      });
    }

    function refreshAllNtpAndInternalPanes() {
      for (const t of tabs) {
        if (!t.url) renderNtpIntoPane(t);
        else if (t.url.startsWith('edge://')) renderInternalPage(t, t.url);
      }
    }

    function applyUrlToTab(tab: BrowserTab, url: string) {
      tab.url = url;
      tab.title = labelFromUrl(url);
      if (!url) {
        renderNtpIntoPane(tab);
      } else if (url.startsWith('edge://')) {
        renderInternalPage(tab, url);
      } else {
        renderWebIntoPane(tab, url);
        recordHistory(tab.title, url);
      }
      renderTitlebar();
      if (tab.id === activeTabId) renderToolbar();
    }

    function navigateTab(tab: BrowserTab, rawUrl: string) {
      const url = normalizeAddress(rawUrl);
      if (tab.history[tab.historyIndex] !== url) {
        tab.history = tab.history.slice(0, tab.historyIndex + 1);
        tab.history.push(url);
        tab.historyIndex = tab.history.length - 1;
      }
      applyUrlToTab(tab, url);
    }

    function createTab(initialUrl: string, activate = true): BrowserTab {
      const paneEl = document.createElement('div');
      paneEl.className = 'ed-pane';
      paneEl.dataset.edPaneTab = String(tabSeq);
      paneEl.addEventListener('pointerdown', () => {
        if (splitTabId !== null && activeTabId !== tab.id) {
          activeTabId = tab.id;
          syncStageLayout();
          renderTitlebar();
          renderToolbar();
        }
      });
      stageEl.append(paneEl);

      const url = normalizeAddress(initialUrl);
      const tab: BrowserTab = {
        id: tabSeq++,
        title: labelFromUrl(url),
        url,
        history: [url],
        historyIndex: 0,
        pinned: false,
        loading: false,
        zoom: 100,
        paneEl,
        frameEl: null,
      };
      tabs.push(tab);
      applyUrlToTab(tab, url);
      if (activate) selectTab(tab.id);
      else renderTitlebar();
      return tab;
    }

    function selectTab(id: number) {
      if (splitTabId === id) {
        splitTabId = activeTabId !== id ? activeTabId : null;
      }
      activeTabId = id;
      syncStageLayout();
      renderTitlebar();
      renderToolbar();
    }

    function closeTab(id: number) {
      const idx = tabs.findIndex((t) => t.id === id);
      if (idx === -1) return;
      const [removed] = tabs.splice(idx, 1);
      if (removed.url) {
        closedTabs.unshift({ title: removed.title, url: removed.url });
        if (closedTabs.length > 15) closedTabs.pop();
      }
      if (removed.frameEl) {
        try {
          removed.frameEl.src = 'about:blank';
        } catch {}
      }
      removed.paneEl.remove();
      if (splitTabId === id) splitTabId = null;

      if (tabs.length === 0) {
        createTab('', true);
        return;
      }
      if (activeTabId === id) {
        const fallback = tabs[Math.min(idx, tabs.length - 1)];
        selectTab(fallback.id);
      } else {
        syncStageLayout();
        renderTitlebar();
        renderToolbar();
      }
    }

    function toggleSplitScreen(secondaryId?: number) {
      const active = getActiveTab();
      if (!active) return;
      if (splitTabId !== null && !secondaryId) {
        splitTabId = null;
        syncStageLayout();
        renderTitlebar();
        renderToolbar();
        return;
      }
      let partner = secondaryId && secondaryId !== active.id ? tabs.find((t) => t.id === secondaryId) : undefined;
      if (!partner) partner = tabs.find((t) => t.id !== active.id);
      if (!partner) partner = createTab('', false);
      splitTabId = partner.id;
      syncStageLayout();
      renderTitlebar();
      renderToolbar();
    }

    function runCommand(cmd: string) {
      const tab = getActiveTab();
      openFlyout = null;

      if (cmd === 'back' && tab && tab.historyIndex > 0) {
        tab.historyIndex -= 1;
        applyUrlToTab(tab, tab.history[tab.historyIndex]);
      } else if (cmd === 'forward' && tab && tab.historyIndex < tab.history.length - 1) {
        tab.historyIndex += 1;
        applyUrlToTab(tab, tab.history[tab.historyIndex]);
      } else if (cmd === 'reload' && tab?.url) {
        if (tab.loading && tab.frameEl) {
          tab.loading = false;
          try {
            tab.frameEl.src = 'about:blank';
          } catch {}
        } else {
          applyUrlToTab(tab, tab.url);
        }
      } else if (cmd === 'home' && tab) {
        navigateTab(tab, '');
      } else if (cmd === 'toggle-star' && tab?.url && !tab.url.startsWith('edge://')) {
        const existing = bookmarks.find((b) => b.url === tab.url);
        if (!existing) {
          bookmarks.push({ title: tab.title, url: tab.url });
          saveBookmarks();
          renderFavBar();
          refreshAllNtpAndInternalPanes();
        }
        starEditTitle = existing?.title ?? tab.title;
        openFlyout = 'star-edit';
      } else if (cmd === 'save-star' && tab?.url) {
        const bm = bookmarks.find((b) => b.url === tab.url);
        if (bm && starEditTitle.trim()) {
          bm.title = starEditTitle.trim();
          saveBookmarks();
          renderFavBar();
          refreshAllNtpAndInternalPanes();
        }
      } else if (cmd === 'remove-star' && tab?.url) {
        bookmarks = bookmarks.filter((b) => b.url !== tab.url);
        saveBookmarks();
        renderFavBar();
        refreshAllNtpAndInternalPanes();
      } else if (cmd === 'open-external' && tab?.url && !tab.url.startsWith('edge://')) {
        window.open(tab.url, '_blank', 'noopener,noreferrer');
      } else if (cmd === 'copy-url' && tab?.url) {
        void navigator.clipboard?.writeText(tab.url).catch(() => {});
      } else if (cmd === 'toggle-favbar') {
        prefs = { ...prefs, showFavBar: !prefs.showFavBar };
        savePrefs();
        renderFavBar();
        refreshAllNtpAndInternalPanes();
      } else if (cmd === 'toggle-split') {
        toggleSplitScreen();
      } else if (cmd === 'reopen-closed' && closedTabs.length > 0) {
        const last = closedTabs.shift()!;
        createTab(last.url, true);
      } else if (cmd === 'new-window') {
        shell.openApp('browser');
      } else if (cmd === 'close-window') {
        shell.closeWindow(wid);
        return;
      } else if (cmd === 'clear-history') {
        historyList = [];
        saveHistory();
        refreshAllNtpAndInternalPanes();
      } else if (cmd === 'zoom-in' && tab) {
        tab.zoom = Math.min(200, tab.zoom + 10);
        applyFrameZoom(tab);
      } else if (cmd === 'zoom-out' && tab) {
        tab.zoom = Math.max(50, tab.zoom - 10);
        applyFrameZoom(tab);
      } else if (cmd === 'zoom-reset' && tab) {
        tab.zoom = 100;
        applyFrameZoom(tab);
      } else if (cmd === 'toggle-fullscreen') {
        root.dispatchEvent(new CustomEvent('w11-window-fullscreen', { bubbles: true, detail: 'toggle' }));
      }

      renderTitlebar();
      renderToolbar();
      renderOverlays();
    }

    function handleRootClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (tabContextMenu && !target.closest('.ed-ctx-menu')) {
        tabContextMenu = null;
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-close-flyout]')) {
        openFlyout = null;
        flyoutFilter = '';
        renderTitlebar();
        renderToolbar();
        renderOverlays();
        return;
      }

      const flyBtn = target.closest<HTMLElement>('[data-ed-flyout]');
      if (flyBtn?.dataset.edFlyout) {
        event.stopPropagation();
        const next = flyBtn.dataset.edFlyout as OpenFlyout;
        openFlyout = openFlyout === next ? null : next;
        flyoutFilter = '';
        renderTitlebar();
        renderToolbar();
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-new-tab]')) {
        openFlyout = null;
        createTab('', true);
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-open-settings]')) {
        openFlyout = null;
        const tab = getActiveTab();
        if (tab) navigateTab(tab, 'edge://settings');
        renderOverlays();
        return;
      }

      const delBm = target.closest<HTMLElement>('[data-ed-del-bm]');
      if (delBm?.dataset.edDelBm !== undefined) {
        event.stopPropagation();
        const idx = Number(delBm.dataset.edDelBm);
        if (Number.isInteger(idx) && idx >= 0 && idx < bookmarks.length) {
          bookmarks.splice(idx, 1);
          saveBookmarks();
          renderFavBar();
          refreshAllNtpAndInternalPanes();
          renderToolbar();
        }
        return;
      }

      if (target.closest('[data-ed-open-add-shortcut]')) {
        openFlyout = null;
        draftShortcutTitle = '';
        draftShortcutUrl = '';
        showAddShortcutModal = true;
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-close-modal]') || target.matches('[data-ed-modal-backdrop]')) {
        showAddShortcutModal = false;
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-submit-shortcut]')) {
        const cleanUrl = normalizeAddress(draftShortcutUrl);
        if (cleanUrl) {
          bookmarks.push({ title: draftShortcutTitle.trim() || labelFromUrl(cleanUrl), url: cleanUrl });
          saveBookmarks();
          renderFavBar();
          refreshAllNtpAndInternalPanes();
        }
        showAddShortcutModal = false;
        renderOverlays();
        return;
      }

      if (target.closest('[data-ed-cycle-engine]')) {
        const order: SearchEngineId[] = ['bing', 'duckduckgo', 'baidu', 'wikipedia'];
        const next = order[(order.indexOf(prefs.searchEngine) + 1) % order.length];
        prefs = { ...prefs, searchEngine: next };
        savePrefs();
        refreshAllNtpAndInternalPanes();
        return;
      }

      const setNtpBg = target.closest<HTMLElement>('[data-ed-set-ntp-bg]');
      if (setNtpBg?.dataset.edSetNtpBg) {
        prefs = { ...prefs, ntpBg: setNtpBg.dataset.edSetNtpBg as NtpBgId };
        savePrefs();
        refreshAllNtpAndInternalPanes();
        renderOverlays();
        return;
      }

      const setTheme = target.closest<HTMLElement>('[data-ed-set-theme]');
      if (setTheme?.dataset.edSetTheme) {
        prefs = { ...prefs, theme: setTheme.dataset.edSetTheme as EdgeThemePref };
        savePrefs();
        applyThemeAttribute();
        refreshAllNtpAndInternalPanes();
        return;
      }

      const tabCtx = target.closest<HTMLElement>('[data-ed-tab-ctx]');
      if (tabCtx?.dataset.edTabCtx && tabCtx.dataset.edCtxId) {
        const act = tabCtx.dataset.edTabCtx;
        const id = Number(tabCtx.dataset.edCtxId);
        const targetTab = tabs.find((t) => t.id === id);
        tabContextMenu = null;
        if (targetTab) {
          if (act === 'reload' && targetTab.url) applyUrlToTab(targetTab, targetTab.url);
          else if (act === 'duplicate') createTab(targetTab.url, true);
          else if (act === 'pin') { targetTab.pinned = !targetTab.pinned; renderTitlebar(); }
          else if (act === 'split') toggleSplitScreen(targetTab.id);
          else if (act === 'close') closeTab(targetTab.id);
          else if (act === 'close-others') {
            tabs.filter((t) => t.id !== targetTab.id && !t.pinned).map((t) => t.id).forEach(closeTab);
          }
        }
        renderOverlays();
        return;
      }

      const cmdBtn = target.closest<HTMLElement>('[data-ed-cmd]');
      if (cmdBtn?.dataset.edCmd) {
        runCommand(cmdBtn.dataset.edCmd);
        return;
      }

      const tabPick = target.closest<HTMLElement>('[data-ed-tab]');
      if (tabPick?.dataset.edTab) {
        openFlyout = null;
        selectTab(Number(tabPick.dataset.edTab));
        renderOverlays();
        return;
      }

      const openUrl = target.closest<HTMLElement>('[data-ed-open-url]');
      if (openUrl?.dataset.edOpenUrl !== undefined) {
        openFlyout = null;
        const inTabId = openUrl.dataset.edInTab ? Number(openUrl.dataset.edInTab) : activeTabId;
        const destTab = tabs.find((t) => t.id === inTabId) ?? getActiveTab();
        if (destTab) navigateTab(destTab, openUrl.dataset.edOpenUrl);
        renderOverlays();
        return;
      }

      if (openFlyout && !target.closest('.ed-flyout')) {
        openFlyout = null;
        flyoutFilter = '';
        renderTitlebar();
        renderToolbar();
        renderOverlays();
      }
    }

    function handleRootSubmit(event: Event) {
      const form = event.target as HTMLFormElement | null;
      if (!form) return;
      if (form.matches('[data-ed-omnibox-form]')) {
        event.preventDefault();
        const inp = form.querySelector<HTMLInputElement>('[data-ed-omnibox-input]');
        const tab = getActiveTab();
        if (tab && inp) {
          navigateTab(tab, inp.value);
          inp.blur();
        }
      } else if (form.matches('[data-ed-ntp-form]')) {
        event.preventDefault();
        const inp = form.querySelector<HTMLInputElement>('[data-ed-ntp-input]');
        const id = Number(form.dataset.edNtpForm);
        const tab = tabs.find((t) => t.id === id) ?? getActiveTab();
        if (tab && inp?.value.trim()) {
          navigateTab(tab, inp.value);
        }
      }
    }

    function handleRootInput(event: Event) {
      const t = event.target as HTMLElement | null;
      if (!(t instanceof HTMLInputElement)) return;
      if (t.dataset.edFlyoutSearch !== undefined) {
        flyoutFilter = t.value;
        renderOverlays();
      } else if (t.dataset.edStarTitle !== undefined) {
        starEditTitle = t.value;
      } else if (t.dataset.edDraftTitle !== undefined) {
        draftShortcutTitle = t.value;
      } else if (t.dataset.edDraftUrl !== undefined) {
        draftShortcutUrl = t.value;
      }
    }

    function handleRootChange(event: Event) {
      const t = event.target as HTMLElement | null;
      if (!t) return;
      if (t instanceof HTMLInputElement && t.dataset.edToggleQl !== undefined) {
        prefs = { ...prefs, showQuickLinks: t.checked };
        savePrefs();
        refreshAllNtpAndInternalPanes();
      } else if (t instanceof HTMLInputElement && t.dataset.edToggleFavbarChk !== undefined) {
        prefs = { ...prefs, showFavBar: t.checked };
        savePrefs();
        renderFavBar();
      } else if (t instanceof HTMLSelectElement && t.dataset.edSetEngine !== undefined) {
        prefs = { ...prefs, searchEngine: t.value as SearchEngineId };
        savePrefs();
        refreshAllNtpAndInternalPanes();
      } else if (t instanceof HTMLSelectElement && t.dataset.edSetNtpSelect !== undefined) {
        prefs = { ...prefs, ntpBg: t.value as NtpBgId };
        savePrefs();
        refreshAllNtpAndInternalPanes();
      }
    }

    function handleTitlebarClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const flyBtn = target.closest<HTMLElement>('[data-ed-flyout]');
      if (flyBtn?.dataset.edFlyout) {
        event.stopPropagation();
        const next = flyBtn.dataset.edFlyout as OpenFlyout;
        openFlyout = openFlyout === next ? null : next;
        renderTitlebar();
        renderOverlays();
        return;
      }
      if (target.closest('[data-ed-new-tab]')) {
        event.stopPropagation();
        createTab('', true);
        return;
      }
      const closeBtn = target.closest<HTMLElement>('[data-ed-close-tab]');
      if (closeBtn?.dataset.edCloseTab) {
        event.stopPropagation();
        closeTab(Number(closeBtn.dataset.edCloseTab));
        return;
      }
      const tabEl = target.closest<HTMLElement>('[data-ed-tab]');
      if (tabEl?.dataset.edTab) {
        selectTab(Number(tabEl.dataset.edTab));
      }
    }

    function handleTitlebarAuxClick(event: MouseEvent) {
      if (event.button !== 1) return;
      const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-ed-tab]');
      if (tabEl?.dataset.edTab) {
        event.preventDefault();
        closeTab(Number(tabEl.dataset.edTab));
      }
    }

    function handleTitlebarContextMenu(event: MouseEvent) {
      const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-ed-tab]');
      if (!tabEl?.dataset.edTab) return;
      event.preventDefault();
      event.stopPropagation();
      openFlyout = null;
      tabContextMenu = { tabId: Number(tabEl.dataset.edTab), x: event.clientX, y: event.clientY };
      renderOverlays();
    }

    function handleTitlebarDblClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('[data-ed-tab]') || target.closest('button')) return;
      event.stopPropagation();
      createTab('', true);
    }

    function handleKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (openFlyout || tabContextMenu || showAddShortcutModal) {
          openFlyout = null;
          tabContextMenu = null;
          showAddShortcutModal = false;
          renderTitlebar();
          renderToolbar();
          renderOverlays();
          return;
        }
      }
      const mod = event.ctrlKey || event.metaKey;
      const k = event.key.toLowerCase();
      if (mod && event.shiftKey && k === 't') { event.preventDefault(); runCommand('reopen-closed'); return; }
      if (mod && event.shiftKey && k === 'b') { event.preventDefault(); runCommand('toggle-favbar'); return; }
      if (mod && event.shiftKey && k === 'o') { event.preventDefault(); openFlyout = 'favorites'; renderToolbar(); renderOverlays(); return; }
      if (mod && event.shiftKey && event.key === '2') { event.preventDefault(); runCommand('toggle-split'); return; }
      if (mod && !event.shiftKey && !event.altKey) {
        if (k === 't') { event.preventDefault(); createTab('', true); return; }
        if (k === 'w') { event.preventDefault(); const t = getActiveTab(); if (t) closeTab(t.id); return; }
        if (k === 'l') {
          event.preventDefault();
          const inp = toolbarEl.querySelector<HTMLInputElement>('[data-ed-omnibox-input]');
          inp?.focus();
          inp?.select();
          return;
        }
        if (k === 'r') { event.preventDefault(); runCommand('reload'); return; }
        if (k === 'h') { event.preventDefault(); openFlyout = 'history'; renderToolbar(); renderOverlays(); return; }
        if (k === 'n') { event.preventDefault(); runCommand('new-window'); return; }
        if (k === '=' || k === '+') { event.preventDefault(); runCommand('zoom-in'); return; }
        if (k === '-') { event.preventDefault(); runCommand('zoom-out'); return; }
        if (k === '0') { event.preventDefault(); runCommand('zoom-reset'); return; }
      }
      if (event.key === 'F5') { event.preventDefault(); runCommand('reload'); }
    }

    root.addEventListener('click', handleRootClick);
    root.addEventListener('submit', handleRootSubmit);
    root.addEventListener('input', handleRootInput);
    root.addEventListener('change', handleRootChange);
    hostWindow?.addEventListener('keydown', handleKeydown);
    titleContent?.addEventListener('click', handleTitlebarClick);
    titleContent?.addEventListener('auxclick', handleTitlebarAuxClick);
    titleContent?.addEventListener('contextmenu', handleTitlebarContextMenu);
    titleContent?.addEventListener('dblclick', handleTitlebarDblClick);

    applyThemeAttribute();
    renderFavBar();
    const initialUrl = typeof launchArgs?.url === 'string' ? launchArgs.url : '';
    createTab(initialUrl, true);
    renderOverlays();

    return {
      onThemeChange(_theme: ThemeMode) {
        applyThemeAttribute();
      },
      destroy() {
        tabs.forEach((t) => {
          if (t.frameEl) {
            try {
              t.frameEl.src = 'about:blank';
            } catch {}
          }
        });
        tabs.length = 0;
        hostWindow?.removeAttribute('data-ed-theme');
        root.removeEventListener('click', handleRootClick);
        root.removeEventListener('submit', handleRootSubmit);
        root.removeEventListener('input', handleRootInput);
        root.removeEventListener('change', handleRootChange);
        hostWindow?.removeEventListener('keydown', handleKeydown);
        titleContent?.removeEventListener('click', handleTitlebarClick);
        titleContent?.removeEventListener('auxclick', handleTitlebarAuxClick);
        titleContent?.removeEventListener('contextmenu', handleTitlebarContextMenu);
        titleContent?.removeEventListener('dblclick', handleTitlebarDblClick);
        titleContent?.remove();
        originalTitle?.style.removeProperty('display');
        container.replaceChildren();
      },
    };
  },
};
