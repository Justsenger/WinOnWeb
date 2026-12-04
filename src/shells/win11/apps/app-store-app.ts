import './app-store.css';
import type { InstalledPackage } from '../../../wow/contracts';
import { getAccountState } from '../../../wow/kernel/account';
import { installPackage, listPackages } from '../../../wow/kernel/package-security';
import { deployment } from '../../../wow/hal/vhost';
import { refreshGrants } from '../shell/permissions';
import { registryChanged } from '../shell/registry';
import type {
  WinAppCapability,
  WinAppHostContext,
  WinAppLifecycle,
  WinAppManifest,
  WinAppModule,
} from '../types';

type StoreTab = 'home' | 'apps' | 'games' | 'downloads' | 'library';
type LibraryFilter = 'all' | 'app' | 'game' | 'system';

interface CatalogGame {
  id: string;
  name: string;
  category?: string;
  publisher?: string;
  tagline?: string;
  description: string;
  source?: string;
  icon?: string;
  iconUrl?: string;
  coverUrl?: string;
  accent?: string;
  sizeBytes?: number;
  version?: string;
  requiresIsolation?: boolean;
  sha256?: string;
  packageFile?: string;
  isFlagship?: boolean;
}

interface StoreDetailTarget {
  kind: 'catalog' | 'installed';
  id: string;
}

const FLAGSHIP_SURVIVALCRAFT: CatalogGame = {
  id: 'survivalcraft-api',
  name: '生存战争',
  category: '沙盒生存',
  publisher: 'Candy Rufus Games / API 社区',
  tagline: '在荒野中采集资源、搭建庇护所，活过第一个夜晚。',
  description:
    '经典 3D 方块荒野生存沙盒，完整移植到浏览器独立运行。自由探索无限地形、采集矿物、打造工具、建造庇护所并应对昼夜与天气变化，支持本地世界持久化存档。',
  source: 'https://gitee.com/SC-Kindred/SurvivalcraftApi',
  iconUrl: '/packages/survivalcraft-icon.webp',
  coverUrl: '/packages/survivalcraft-cover.jpg',
  accent: '#3b9eff',
  sizeBytes: 71272442,
  version: '1.9.5-aot',
  packageFile: 'survivalcraft-api.wow',
  isFlagship: true,
};

const STORE_ICONS = {
  back: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3.2M7.2 4L3.2 8L7.2 12" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 10.5L14 14" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  close: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 4L12 12M12 4L4 12" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  user: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="5.5" r="2.7" stroke="currentColor" stroke-width="1.25"/><path d="M3.2 13.4C3.9 10.9 5.7 9.7 8 9.7C10.3 9.7 12.1 10.9 12.8 13.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  chevronRight: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronLeft: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronUp: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 10L8 5.5L12.5 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronDown: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 6L8 10.5L12.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  homeOutline: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10.4L12 3.8L20 10.4V19.2C20 19.86 19.46 20.4 18.8 20.4H14.5V14.4H9.5V20.4H5.2C4.54 20.4 4 19.86 4 19.2V10.4Z" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"/></svg>`,
  homeFilled: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 10.4L12 3.4L20.5 10.4V19.2C20.5 20.08 19.78 20.8 18.9 20.8H14.4V14.6C14.4 14.16 14.04 13.8 13.6 13.8H10.4C9.96 13.8 9.6 14.16 9.6 14.6V20.8H5.1C4.22 20.8 3.5 20.08 3.5 19.2V10.4Z" fill="currentColor"/></svg>`,
  appsOutline: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="6.8" height="6.8" rx="1.5" stroke="currentColor" stroke-width="1.5"/><rect x="13.2" y="4" width="6.8" height="6.8" rx="1.5" stroke="currentColor" stroke-width="1.5"/><rect x="4" y="13.2" width="6.8" height="6.8" rx="1.5" stroke="currentColor" stroke-width="1.5"/><rect x="13.2" y="13.2" width="6.8" height="6.8" rx="1.5" stroke="currentColor" stroke-width="1.5"/></svg>`,
  appsFilled: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.8" y="3.8" width="7.2" height="7.2" rx="1.8" fill="currentColor"/><rect x="13" y="3.8" width="7.2" height="7.2" rx="1.8" fill="currentColor"/><rect x="3.8" y="13" width="7.2" height="7.2" rx="1.8" fill="currentColor"/><rect x="13" y="13" width="7.2" height="7.2" rx="1.8" fill="currentColor"/></svg>`,
  gamesOutline: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6.8 7.5H17.2C19.4 7.5 21 9.3 21 11.6L20.4 16.4C20.2 18 18.8 19.1 17.3 18.9C16.4 18.8 15.6 18.3 15.1 17.6L13.9 15.8H10.1L8.9 17.6C8.4 18.3 7.6 18.8 6.7 18.9C5.2 19.1 3.8 18 3.6 16.4L3 11.6C3 9.3 4.6 7.5 6.8 7.5Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 10.6V13.8M6.4 12.2H9.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="15.8" cy="11.2" r="0.9" fill="currentColor"/><circle cx="17.6" cy="13" r="0.9" fill="currentColor"/></svg>`,
  gamesFilled: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6.8 7.2H17.2C19.6 7.2 21.3 9.2 21.2 11.7L20.6 16.5C20.3 18.3 18.7 19.5 17 19.2C16 19 15.2 18.4 14.7 17.6L13.6 16H10.4L9.3 17.6C8.8 18.4 8 19 7 19.2C5.3 19.5 3.7 18.3 3.4 16.5L2.8 11.7C2.7 9.2 4.4 7.2 6.8 7.2Z" fill="currentColor"/><path d="M8 10.4V13.6M6.4 12H9.6" stroke="#181818" stroke-width="1.7" stroke-linecap="round"/><circle cx="15.6" cy="11" r="1" fill="#181818"/><circle cx="17.5" cy="12.9" r="1" fill="#181818"/></svg>`,
  downloadsOutline: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4.5V14.5M12 14.5L8.3 10.8M12 14.5L15.7 10.8" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.8 16.2V17.6C4.8 18.7 5.7 19.6 6.8 19.6H17.2C18.3 19.6 19.2 18.7 19.2 17.6V16.2" stroke="currentColor" stroke-width="1.55" stroke-linecap="round"/></svg>`,
  downloadsFilled: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.8C12.5 3.8 12.9 4.2 12.9 4.7V12.6L15.6 9.9C15.95 9.55 16.52 9.55 16.87 9.9C17.22 10.25 17.22 10.82 16.87 11.17L12.64 15.4C12.29 15.75 11.71 15.75 11.36 15.4L7.13 11.17C6.78 10.82 6.78 10.25 7.13 9.9C7.48 9.55 8.05 9.55 8.4 9.9L11.1 12.6V4.7C11.1 4.2 11.5 3.8 12 3.8Z" fill="currentColor"/><rect x="4.5" y="17.5" width="15" height="2.4" rx="1.2" fill="currentColor"/></svg>`,
  libraryOutline: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4.5" y="4.5" width="3.5" height="15" rx="1" stroke="currentColor" stroke-width="1.45"/><rect x="10.2" y="4.5" width="3.5" height="15" rx="1" stroke="currentColor" stroke-width="1.45"/><path d="M16.2 5.4L19.6 4.7L21.7 18.8L18.3 19.5L16.2 5.4Z" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"/></svg>`,
  libraryFilled: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4.2" y="4.2" width="3.8" height="15.6" rx="1.2" fill="currentColor"/><rect x="10" y="4.2" width="3.8" height="15.6" rx="1.2" fill="currentColor"/><path d="M15.8 5.2L19.5 4.4L21.9 18.8L18.2 19.6L15.8 5.2Z" fill="currentColor"/></svg>`,
  cloudGet: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M6.2 14.5H5.5C3.8 14.5 2.5 13.2 2.5 11.5C2.5 10 3.6 8.8 5.1 8.6C5.6 6.2 7.7 4.5 10.2 4.5C13 4.5 15.2 6.6 15.4 9.3C16.7 9.6 17.5 10.7 17.5 12C17.5 13.4 16.4 14.5 15 14.5H13.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><path d="M10 9.5V16M10 16L7.8 13.8M10 16L12.2 13.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  shield: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.5L16.2 5V9.6C16.2 13.5 13.6 16.4 10 17.6C6.4 16.4 3.8 13.5 3.8 9.6V5L10 2.5Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
  infoDot: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor"/><path d="M8 7.2V11.2M8 5V5.6" stroke="#081726" stroke-width="1.5" stroke-linecap="round"/></svg>`,
  more: `<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3.2" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="12.8" cy="8" r="1.25"/></svg>`,
  package: `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.6L16.8 6.2V13.8L10 17.4L3.2 13.8V6.2L10 2.6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M3.4 6.4L10 10L16.6 6.4M10 10V17.2" stroke="currentColor" stroke-width="1.35"/></svg>`,
  plus: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3V13M3 8H13" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/></svg>`,
  external: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M9.5 2.8H13.2V6.5M13 3L7.2 8.8M11.6 9.4V12.2C11.6 12.8 11.1 13.2 10.5 13.2H3.8C3.2 13.2 2.8 12.8 2.8 12.2V5.5C2.8 4.9 3.2 4.4 3.8 4.4H6.6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  downloadSm: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.6V10.4M8 10.4L5.2 7.6M8 10.4L10.8 7.6M3 13H13" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 4.4H13M6.2 4.4V3.1C6.2 2.8 6.5 2.5 6.8 2.5H9.2C9.5 2.5 9.8 2.8 9.8 3.1V4.4M4.4 4.4L5 12.6C5 13.1 5.4 13.5 5.9 13.5H10.1C10.6 13.5 11 13.1 11 12.6L11.6 4.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  globe: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="5.8" stroke="currentColor" stroke-width="1.25"/><path d="M2.5 8H13.5M8 2.3C9.6 4 10.4 6 10.4 8C10.4 10 9.6 12 8 13.7C6.4 12 5.6 10 5.6 8C5.6 6 6.4 4 8 2.3Z" stroke="currentColor" stroke-width="1.15"/></svg>`,
  sort: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M5.2 3V13M5.2 3L3 5.2M5.2 3L7.4 5.2M10.8 13V3M10.8 13L8.6 10.8M10.8 13L13 10.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatDate(iso?: string): string {
  if (!iso) return '已安装';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '已安装';
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function formatTimeHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function validateSafeAppUrl(raw: string): string | null {
  const val = raw.trim();
  if (!val) return null;
  if (val.startsWith('/') && new URL(val, location.href).origin === location.origin) return val;
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

function ambientBackdrop(accent = '#4cc2ff'): string {
  return `radial-gradient(circle at 82% 24%, ${accent}55 0%, transparent 56%), radial-gradient(circle at 18% 82%, ${accent}34 0%, transparent 52%), linear-gradient(135deg, #161d29 0%, #101620 100%)`;
}

function categoryLabel(app: WinAppManifest): string {
  if (app.category === 'game') return '游戏';
  if (app.category === 'system') return '系统组件';
  if (app.category === 'utility') return '实用工具';
  return '应用';
}

export const appStoreApp: WinAppModule = {
  mount(ctx: WinAppHostContext): WinAppLifecycle {
    const { container, shell } = ctx;
    const hostWindow = container.closest<HTMLElement>('.w11-window');
    const titlebar = hostWindow?.querySelector<HTMLElement>('.w11-win-titlebar');
    const originalTitle = titlebar?.querySelector<HTMLElement>('.w11-win-title');
    let titleContent: HTMLElement | null = null;

    let activeTab: StoreTab = 'home';
    let detailTarget: StoreDetailTarget | null = null;
    let navHistory: Array<{ tab: StoreTab; detail: StoreDetailTarget | null }> = [];
    let globalQuery = '';
    let homeCategory = '全部';
    let gamesCategory = '全部游戏';
    let appsCategory = '全部应用';
    let libraryFilter: LibraryFilter = 'all';
    let libraryQuery = '';
    let librarySort: 'status' | 'name' = 'status';
    let managedExpanded = true;
    let openPopoverId: string | null = null;
    let showWebAppModal = false;

    let catalogGames: CatalogGame[] = [];
    let installedPackageMap = new Map<string, InstalledPackage>();
    let heroIndex = 0;
    let heroPaused = false;
    let checkingUpdates = false;
    let lastCheckedLabel = '';

    // Non-layout-shifting floating error toast only
    let floatError = '';
    let floatErrorTimer: number | null = null;

    let activeInstallId: string | null = null;
    let progress: { name: string; loaded: number; total: number } | undefined;
    let wowBusy = false;

    let draftId = 'wow-eco-demo';
    let draftName = '生态能力测试台';
    let draftUrl = '/demo-app';
    let draftDesc = '自定义外部网页应用。';
    let draftOnDesktop = true;

    const catalogRequest = new AbortController();

    function setFloatError(msg: string) {
      floatError = msg;
      if (floatErrorTimer !== null) window.clearTimeout(floatErrorTimer);
      floatErrorTimer = window.setTimeout(() => {
        floatError = '';
        render();
      }, 5000);
    }

    function allCatalogItems(): CatalogGame[] {
      return [FLAGSHIP_SURVIVALCRAFT, ...catalogGames];
    }

    function findCatalogByInstalledId(appId: string): CatalogGame | undefined {
      if (appId.startsWith('official-')) {
        const cid = appId.slice('official-'.length);
        return allCatalogItems().find((c) => c.id === cid);
      }
      // Match sideloaded survivalcraft by name/id if present
      if (appId.includes('survivalcraft')) return FLAGSHIP_SURVIVALCRAFT;
      return undefined;
    }

    function getInstalledCatalogApp(catalogId: string, apps: readonly WinAppManifest[]): WinAppManifest | undefined {
      return apps.find((a) => a.id === `official-${catalogId}`);
    }

    function hasSurvivalcraftUpdate(installed?: WinAppManifest): boolean {
      return Boolean(installed && (!installed.telemetry?.version || installed.telemetry.version === '1.9.5.1'));
    }

    function heroSlides(): CatalogGame[] {
      const preferredIds = ['survivalcraft-api', 'luanti', 'tinystrike', 'classicube', 'ouro'];
      const map = new Map(allCatalogItems().map((item) => [item.id, item]));
      const slides = preferredIds.map((id) => map.get(id)).filter((x): x is CatalogGame => Boolean(x));
      return slides.length > 0 ? slides : [FLAGSHIP_SURVIVALCRAFT];
    }

    // Mount integrated Microsoft Store Titlebar
    if (titlebar) {
      originalTitle?.style.setProperty('display', 'none');
      titleContent = document.createElement('div');
      titleContent.className = 'ms-titlebar';
      const account = getAccountState();
      titleContent.innerHTML = `
        <button type="button" class="ms-tb-back is-hidden" data-ms-back aria-label="返回" title="返回">${STORE_ICONS.back}</button>
        <div class="ms-tb-brand">
          <span class="ms-tb-brand-icon">${shell.renderAppIcon('app-store', 18)}</span>
          <span class="ms-tb-brand-name">应用商店</span>
        </div>
        <label class="ms-tb-search" aria-label="搜索应用、游戏等">
          <input type="text" data-ms-global-search placeholder="搜索应用、游戏等" autocomplete="off" />
          <button type="button" class="ms-tb-search-clear" data-ms-clear-search aria-label="清除搜索" hidden>${STORE_ICONS.close}</button>
          <span class="ms-tb-search-btn" aria-hidden="true">${STORE_ICONS.search}</span>
        </label>
        <button type="button" class="ms-tb-account" data-ms-open-account title="${esc(account.username)} · 本地账户" aria-label="账户">${STORE_ICONS.user}</button>
      `;
      const controls = titlebar.querySelector('.w11-win-controls');
      titlebar.insertBefore(titleContent, controls);
    }

    function syncTitlebar() {
      if (!titleContent) return;
      const backBtn = titleContent.querySelector<HTMLButtonElement>('[data-ms-back]');
      if (backBtn) {
        const showBack = Boolean(detailTarget || globalQuery.trim());
        backBtn.classList.toggle('is-hidden', !showBack);
      }
      const clearBtn = titleContent.querySelector<HTMLButtonElement>('[data-ms-clear-search]');
      if (clearBtn) clearBtn.hidden = !globalQuery;
      const input = titleContent.querySelector<HTMLInputElement>('[data-ms-global-search]');
      if (input && input.value !== globalQuery) input.value = globalQuery;
    }

    function navigateToTab(tab: StoreTab) {
      openPopoverId = null;
      if (globalQuery) globalQuery = '';
      if (detailTarget || activeTab !== tab) {
        navHistory = [];
        detailTarget = null;
        activeTab = tab;
      }
      render();
      container.querySelector<HTMLElement>('[data-ms-canvas]')?.scrollTo({ top: 0 });
    }

    function openDetail(target: StoreDetailTarget) {
      openPopoverId = null;
      navHistory.push({ tab: activeTab, detail: detailTarget });
      detailTarget = target;
      render();
      container.querySelector<HTMLElement>('[data-ms-canvas]')?.scrollTo({ top: 0 });
    }

    function goBack() {
      openPopoverId = null;
      if (globalQuery.trim()) {
        globalQuery = '';
        render();
        return;
      }
      const prev = navHistory.pop();
      if (prev) {
        activeTab = prev.tab;
        detailTarget = prev.detail;
      } else {
        detailTarget = null;
      }
      render();
    }

    async function refreshPackageRecords() {
      try {
        const recs = await listPackages();
        installedPackageMap = new Map(recs.map((r) => [r.id, r]));
      } catch {
        // Ignore storage read hiccups
      }
    }

    async function fetchCatalog(manual = false) {
      if (manual) {
        checkingUpdates = true;
        render();
      }
      try {
        const response = await fetch('/packages/catalog.json', {
          cache: 'no-cache',
          signal: catalogRequest.signal,
        });
        if (!response.ok) throw new Error('无法读取应用商店目录');
        const list = (await response.json()) as CatalogGame[];
        catalogGames = Array.isArray(list) ? list : [];
        lastCheckedLabel = formatTimeHHMM(new Date());
      } catch {
        if (catalogRequest.signal.aborted) return;
        setFloatError('应用目录加载失败，请检查网络连接后重试。');
      } finally {
        checkingUpdates = false;
        render();
      }
    }

    function paintProgress() {
      const fills = container.querySelectorAll<HTMLElement>('[data-ms-progress-fill]');
      const labels = container.querySelectorAll<HTMLElement>('[data-ms-progress-label]');
      const ctaLabels = container.querySelectorAll<HTMLElement>('[data-ms-installing-label]');
      if (!progress) return;
      const { loaded, total } = progress;
      const mib = (b: number) => (b / 1048576).toFixed(1);
      const pct = total > 0 ? Math.min(100, Math.floor((loaded / total) * 100)) : -1;

      fills.forEach((el) => {
        if (pct >= 0) {
          el.classList.remove('is-indeterminate');
          el.style.width = `${pct}%`;
        } else {
          el.classList.add('is-indeterminate');
        }
      });

      const text =
        pct >= 0
          ? `正在下载 ${pct}% (${mib(loaded)} / ${mib(total)} MB)`
          : loaded
            ? `已接收 ${mib(loaded)} MB`
            : '正在连接…';
      labels.forEach((el) => {
        el.textContent = text;
      });
      ctaLabels.forEach((el) => {
        el.textContent = pct >= 0 ? `正在下载 ${pct}%` : '正在下载…';
      });
    }

    function downloadPackage(file: string): Promise<ArrayBuffer> {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('GET', `/packages/${file}`);
        request.responseType = 'arraybuffer';
        request.onprogress = (event) => {
          if (!progress) return;
          progress.loaded = event.loaded;
          progress.total = event.lengthComputable ? event.total : 0;
          paintProgress();
        };
        request.onerror = () => reject(new Error('下载中断，请检查网络后重试。'));
        request.onload = () => {
          if (request.status === 200) resolve(request.response);
          else reject(new Error(`下载失败（HTTP ${request.status}）`));
        };
        request.send();
      });
    }

    async function installWow(name: string, source: File | string) {
      if (wowBusy) return;
      wowBusy = true;
      const catalogId = typeof source === 'string' ? source.replace(/\.wow$/, '') : '';
      activeInstallId = catalogId || '__local__';
      try {
        if (typeof source === 'string') {
          progress = { name, loaded: 0, total: 0 };
        }
        render();

        const bytes = typeof source === 'string' ? await downloadPackage(source) : await source.arrayBuffer();
        progress = undefined;
        render();

        let digest = catalogGames.find((g) => g.id === catalogId)?.sha256;
        if (catalogId === 'survivalcraft-api' && !digest) {
          const response = await fetch('/packages/survivalcraft-api.sha256');
          if (response.ok) digest = (await response.text()).trim();
        }
        if (typeof source === 'string' && !digest) {
          throw new Error('商店未提供此版本的可信校验摘要');
        }
        const trusted =
          deployment().mode === 'isolated' ||
          typeof source === 'string' ||
          window.confirm('单域模式下，侧载应用可访问桌面所在源。请仅在你信任此 .wow 包的来源时继续安装。');
        if (!trusted) return;

        const result = await installPackage(
          bytes,
          typeof source === 'string'
            ? { kind: 'catalog', id: catalogId, sha256: digest! }
            : { kind: 'sideload', trusted },
        );
        await Promise.all([registryChanged(), refreshGrants(), refreshPackageRecords()]);
        void shell
          .showNotification({ title: '应用已安装', body: `${result.manifest.name} 已准备就绪` })
          .catch(() => {});
        shell.openApp(result.id);
      } catch (error) {
        setFloatError(error instanceof Error ? error.message : '安装失败，请重试。');
      } finally {
        progress = undefined;
        activeInstallId = null;
        wowBusy = false;
        render();
      }
    }

    async function installCustomWebApp() {
      const safeUrl = validateSafeAppUrl(draftUrl);
      const cleanId = draftId.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
      const cleanName = draftName.trim();
      if (!cleanId || !cleanName) {
        setFloatError('请填写合法的应用标识和显示名称。');
        render();
        return;
      }
      if (!safeUrl) {
        setFloatError('入口地址仅支持同源路径（如 /demo-app）或 HTTPS 网址。');
        render();
        return;
      }

      const defaultCaps: WinAppCapability[] = ['theme', 'volume', 'focus', 'visibility', 'window-control'];
      const manifest: WinAppManifest = {
        id: cleanId,
        name: cleanName,
        iconKey: 'browser',
        description: draftDesc.trim() || `${cleanName}（网页应用）`,
        category: 'app',
        runtime: 'iframe',
        onDesktop: draftOnDesktop,
        pinnedToStart: true,
        pinnedToTaskbar: false,
        window: {
          defaultWidth: 920,
          defaultHeight: 620,
          minWidth: 480,
          minHeight: 360,
        },
        iframe: { entryUrl: safeUrl },
        capabilities: defaultCaps,
        source: 'user',
        telemetry: {
          publisher: '自定义网页应用',
          estimatedMemMb: 54.0,
        },
      };

      await shell.installUserApp(manifest);
      showWebAppModal = false;
      void shell.showNotification({ title: '应用已添加', body: `${cleanName} 已添加到开始菜单` }).catch(() => {});
      render();
    }

    function renderCatalogIcon(item: CatalogGame, sizeClass = 'ms-card-icon'): string {
      if (item.iconUrl) {
        const darkPlate =
          item.id === 'h5mota-51' || item.id === 'h5mota-xinxin'
            ? ` style="background:linear-gradient(145deg,#3b2a18,#1a130c);"`
            : '';
        return `<span class="${sizeClass}"${darkPlate}><img src="${esc(item.iconUrl)}" alt="" loading="lazy" decoding="async" draggable="false" /></span>`;
      }
      return `<span class="${sizeClass}" style="background:${esc(item.accent || '#4cc2ff')}28;color:${esc(item.accent || '#4cc2ff')};font-size:20px;font-weight:700;">${esc(item.name.slice(0, 1))}</span>`;
    }

    function renderAppOrCatalogRowIcon(app: WinAppManifest, size = 26): string {
      const cat = findCatalogByInstalledId(app.id);
      if (cat?.iconUrl) {
        return renderCatalogIcon(cat, 'ms-row-ico');
      }
      return `<span class="ms-row-ico is-padded">${shell.renderAppIcon(app.iconKey, size)}</span>`;
    }

    function renderCatalogBadge(item: CatalogGame, apps: readonly WinAppManifest[]): string {
      const installed = getInstalledCatalogApp(item.id, apps);
      if (activeInstallId === item.id) {
        return `<span class="ms-price-pill is-update" data-ms-installing-label>正在下载…</span>`;
      }
      if (installed && item.id === 'survivalcraft-api' && hasSurvivalcraftUpdate(installed)) {
        return `<span class="ms-price-pill is-update">有更新</span>`;
      }
      if (installed) {
        return `<span class="ms-price-pill is-installed">已安装</span>`;
      }
      return `<span class="ms-price-pill">免费下载</span>`;
    }

    function renderCatalogCard(item: CatalogGame, apps: readonly WinAppManifest[]): string {
      return `
        <button type="button" class="ms-app-card" data-ms-open-catalog="${esc(item.id)}">
          ${renderCatalogIcon(item, 'ms-card-icon')}
          <div class="ms-card-meta">
            <span class="ms-card-name">${esc(item.name)}</span>
            <span class="ms-card-sub">${esc(item.category || '游戏')}</span>
            <div class="ms-card-foot">${renderCatalogBadge(item, apps)}</div>
          </div>
        </button>
      `;
    }

    function renderPosterCard(item: CatalogGame, apps: readonly WinAppManifest[]): string {
      const artStyle = item.coverUrl
        ? `background-image: linear-gradient(180deg, rgba(10,14,22,0.16), rgba(10,14,22,0.52)), url('${esc(item.coverUrl)}');`
        : `background: ${ambientBackdrop(item.accent)};`;
      return `
        <button type="button" class="ms-poster-card" data-ms-open-catalog="${esc(item.id)}">
          <div class="ms-poster-art" style="${artStyle}">
            ${
              !item.coverUrl && item.iconUrl
                ? `<span class="ms-poster-center-ico"><img src="${esc(item.iconUrl)}" alt="" loading="lazy" decoding="async" draggable="false" /></span>`
                : ''
            }
          </div>
          <div class="ms-poster-body">
            <strong>${esc(item.name)}</strong>
            <small>${esc(item.category || '游戏')}</small>
            <div class="ms-poster-foot">${renderCatalogBadge(item, apps)}</div>
          </div>
        </button>
      `;
    }

    function renderInstalledAppCard(app: WinAppManifest): string {
      const cat = findCatalogByInstalledId(app.id);
      const iconHtml = cat?.iconUrl
        ? renderCatalogIcon(cat, 'ms-card-icon')
        : `<span class="ms-card-icon is-padded">${shell.renderAppIcon(app.iconKey, 40)}</span>`;
      return `
        <button type="button" class="ms-app-card" data-ms-open-app="${esc(app.id)}">
          ${iconHtml}
          <div class="ms-card-meta">
            <span class="ms-card-name">${esc(app.name)}</span>
            <span class="ms-card-sub">${esc(categoryLabel(app))}</span>
            <div class="ms-card-foot"><span class="ms-price-pill is-installed">已安装</span></div>
          </div>
        </button>
      `;
    }

    function renderHeroBento(apps: readonly WinAppManifest[], mode: 'home' | 'games'): string {
      const slides = heroSlides();
      const safeIdx = heroIndex % slides.length;
      const current = slides[safeIdx] ?? FLAGSHIP_SURVIVALCRAFT;
      const installedCurrent = getInstalledCatalogApp(current.id, apps);
      const isInstallingCurrent = activeInstallId === current.id;
      const currentNeedsUpdate = current.id === 'survivalcraft-api' && hasSurvivalcraftUpdate(installedCurrent);

      const heroBg = current.coverUrl
        ? `background-image: url('${esc(current.coverUrl)}');`
        : `background: ${ambientBackdrop(current.accent)};`;

      // Exact single frosted glass button like real Microsoft Store Hero
      const singleCtaHtml = isInstallingCurrent
        ? `<button type="button" class="ms-hero-cta" disabled><span data-ms-installing-label>正在下载…</span></button>`
        : currentNeedsUpdate
          ? `<button type="button" class="ms-hero-cta" data-ms-install-id="${esc(current.id)}" ${wowBusy ? 'disabled' : ''}>更新</button>`
          : installedCurrent
            ? `<button type="button" class="ms-hero-cta" data-ms-launch="${esc(installedCurrent.id)}">打开</button>`
            : `<button type="button" class="ms-hero-cta" data-ms-install-id="${esc(current.id)}" ${wowBusy ? 'disabled' : ''}>免费获取</button>`;

      const others = allCatalogItems().filter((g) => g.id !== current.id);
      const spotMain =
        (mode === 'home'
          ? others.find((g) => g.id === 'luanti') ?? others.find((g) => g.id === 'classicube')
          : others.find((g) => g.id === 'tinystrike') ?? others.find((g) => g.id === 'luanti')) ?? others[0];
      const remaining = others.filter((g) => g.id !== spotMain?.id);
      const miniA = remaining.find((g) => g.id === 'tinystrike' || g.id === 'hexgl') ?? remaining[0];
      const miniB =
        remaining.find((g) => g.id !== miniA?.id && (g.id === 'h5mota-xinxin' || g.id === 'ouro' || g.id === 'classicube')) ??
        remaining[1];

      const spotMainInstalled = spotMain ? getInstalledCatalogApp(spotMain.id, apps) : undefined;
      const spotMainInstalling = spotMain && activeInstallId === spotMain.id;

      return `
        <div class="ms-bento">
          <div class="ms-hero-wrap">
            <div class="ms-hero" style="${heroBg}" data-ms-hero-card data-ms-open-catalog="${esc(current.id)}">
              ${
                !current.coverUrl && current.iconUrl
                  ? `<span class="ms-hero-art-icon"><img src="${esc(current.iconUrl)}" alt="" draggable="false" /></span>`
                  : ''
              }
              <div class="ms-hero-copy">
                <span class="ms-hero-pill">${esc(current.category || '精选游戏')}${current.sizeBytes ? ` · ${esc(formatSize(current.sizeBytes))}` : ''}</span>
                <h1>${esc(current.name)}</h1>
                <p>${esc(current.tagline || current.description)}</p>
                ${singleCtaHtml}
              </div>
              ${
                slides.length > 1
                  ? `<button type="button" class="ms-hero-nav is-prev" data-ms-hero-step="-1" aria-label="上一项">${STORE_ICONS.chevronLeft}</button>
                     <button type="button" class="ms-hero-nav is-next" data-ms-hero-step="1" aria-label="下一项">${STORE_ICONS.chevronRight}</button>`
                  : ''
              }
            </div>
            ${
              slides.length > 1
                ? `<div class="ms-hero-dots" role="tablist" aria-label="精选轮播">
                    ${slides
                      .map(
                        (slide, i) =>
                          `<button type="button" class="ms-hero-dot${i === safeIdx ? ' is-active' : ''}" data-ms-hero-dot="${i}" aria-label="${esc(slide.name)}"></button>`,
                      )
                      .join('')}
                  </div>`
                : ''
            }
          </div>
          ${
            spotMain
              ? `<div class="ms-bento-side">
                  <div class="ms-spot-main" style="background:${ambientBackdrop(spotMain.accent)}" data-ms-open-catalog="${esc(spotMain.id)}">
                    <div class="ms-spot-main-copy">
                      <strong>${esc(spotMain.name)}</strong>
                      <span>${esc(spotMain.tagline || spotMain.description)}</span>
                      ${
                        spotMainInstalling
                          ? `<button type="button" class="ms-spot-main-cta" disabled><span data-ms-installing-label>下载中…</span></button>`
                          : spotMainInstalled
                            ? `<button type="button" class="ms-spot-main-cta" data-ms-launch="${esc(spotMainInstalled.id)}">打开</button>`
                            : `<button type="button" class="ms-spot-main-cta" data-ms-install-id="${esc(spotMain.id)}" ${wowBusy ? 'disabled' : ''}>安装</button>`
                      }
                    </div>
                    ${
                      spotMain.iconUrl
                        ? `<span class="ms-spot-main-ico"><img src="${esc(spotMain.iconUrl)}" alt="" draggable="false" /></span>`
                        : ''
                    }
                  </div>
                  <div class="ms-spot-pair">
                    ${[miniA, miniB]
                      .filter((x): x is CatalogGame => Boolean(x))
                      .map((mini) => {
                        const bg = mini.coverUrl
                          ? `background-image: url('${esc(mini.coverUrl)}');`
                          : `background: ${ambientBackdrop(mini.accent)};`;
                        return `
                          <div class="ms-spot-mini" style="${bg}" data-ms-open-catalog="${esc(mini.id)}">
                            ${
                              !mini.coverUrl && mini.iconUrl
                                ? `<span class="ms-spot-mini-bg-ico"><img src="${esc(mini.iconUrl)}" alt="" draggable="false" /></span>`
                                : ''
                            }
                            <strong>${esc(mini.name)}</strong>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </div>
      `;
    }

    function renderHomePage(apps: readonly WinAppManifest[]): string {
      const items = allCatalogItems();
      const categories = ['全部', ...Array.from(new Set(items.map((i) => i.category || '游戏')))];
      const filteredGames = homeCategory === '全部' ? items : items.filter((i) => (i.category || '游戏') === homeCategory);
      const builtinApps = apps.filter(
        (a) =>
          a.runtime !== 'command' &&
          a.category !== 'game' &&
          a.id !== 'app-store' &&
          a.id !== 'this-pc' &&
          a.id !== 'recycle-bin',
      );

      return `
        ${renderHeroBento(apps, 'home')}
        <div class="ms-chips-bar" role="tablist" aria-label="快捷分类">
          ${categories
            .map(
              (cat) => `
              <button type="button" class="ms-chip${homeCategory === cat ? ' is-active' : ''}" data-ms-home-cat="${esc(cat)}">
                <span>${esc(cat)}</span>
              </button>
            `,
            )
            .join('')}
        </div>
        <section class="ms-section">
          <div class="ms-section-head">
            <button type="button" class="ms-section-link" data-ms-tab="games">
              <span>${homeCategory === '全部' ? '精选游戏' : esc(homeCategory)}</span>
              ${STORE_ICONS.chevronRight}
            </button>
          </div>
          <div class="ms-card-grid">
            ${filteredGames.map((item) => renderCatalogCard(item, apps)).join('')}
          </div>
        </section>
        ${
          homeCategory === '全部' && builtinApps.length > 0
            ? `<section class="ms-section">
                <div class="ms-section-head">
                  <button type="button" class="ms-section-link" data-ms-tab="apps">
                    <span>装机必备</span>
                    ${STORE_ICONS.chevronRight}
                  </button>
                </div>
                <div class="ms-card-grid">
                  ${builtinApps.slice(0, 8).map((app) => renderInstalledAppCard(app)).join('')}
                </div>
              </section>`
            : ''
        }
      `;
    }

    function renderAppsPage(apps: readonly WinAppManifest[]): string {
      const allNonGameApps = apps.filter(
        (a) =>
          a.runtime !== 'command' &&
          a.category !== 'game' &&
          a.id !== 'app-store' &&
          a.id !== 'this-pc' &&
          a.id !== 'recycle-bin',
      );
      const browserApp = allNonGameApps.find((a) => a.id === 'browser') ?? allNonGameApps[0];
      const explorerApp = allNonGameApps.find((a) => a.id === 'explorer') ?? allNonGameApps[1];
      const notepadApp = allNonGameApps.find((a) => a.id === 'notepad') ?? allNonGameApps[2];
      const taskMgrApp = allNonGameApps.find((a) => a.id === 'task-manager') ?? allNonGameApps[3];

      const catOptions = ['全部应用', '应用', '实用工具', '系统组件'];
      const filtered =
        appsCategory === '全部应用'
          ? allNonGameApps
          : allNonGameApps.filter((a) => categoryLabel(a) === appsCategory);

      return `
        ${
          browserApp
            ? `<div class="ms-bento">
                <div class="ms-hero-wrap">
                  <div class="ms-hero" style="background:${ambientBackdrop('#2596ff')}" data-ms-open-app="${esc(browserApp.id)}">
                    <span class="ms-hero-art-icon">${shell.renderAppIcon(browserApp.iconKey, 108)}</span>
                    <div class="ms-hero-copy">
                      <span class="ms-hero-pill">${esc(categoryLabel(browserApp))}</span>
                      <h1>${esc(browserApp.name)}</h1>
                      <p>${esc(browserApp.description)}</p>
                      <button type="button" class="ms-hero-cta" data-ms-launch="${esc(browserApp.id)}">打开</button>
                    </div>
                  </div>
                </div>
                <div class="ms-bento-side">
                  ${
                    explorerApp
                      ? `<div class="ms-spot-main" style="background:${ambientBackdrop('#e0a63b')}" data-ms-open-app="${esc(explorerApp.id)}">
                          <div class="ms-spot-main-copy">
                            <strong>${esc(explorerApp.name)}</strong>
                            <span>${esc(explorerApp.description)}</span>
                            <button type="button" class="ms-spot-main-cta" data-ms-launch="${esc(explorerApp.id)}">打开</button>
                          </div>
                          <span class="ms-spot-main-ico">${shell.renderAppIcon(explorerApp.iconKey, 58)}</span>
                        </div>`
                      : ''
                  }
                  <div class="ms-spot-pair">
                    ${[notepadApp, taskMgrApp]
                      .filter((x): x is WinAppManifest => Boolean(x))
                      .map(
                        (mini, idx) => `
                        <div class="ms-spot-mini" style="background:${ambientBackdrop(idx === 0 ? '#3b9eff' : '#43c59e')}" data-ms-open-app="${esc(mini.id)}">
                          <span class="ms-spot-mini-bg-ico">${shell.renderAppIcon(mini.iconKey, 30)}</span>
                          <strong>${esc(mini.name)}</strong>
                        </div>
                      `,
                      )
                      .join('')}
                  </div>
                </div>
              </div>`
            : ''
        }
        <div class="ms-chips-bar is-left" role="tablist" aria-label="应用分类">
          ${catOptions
            .map(
              (cat) => `
              <button type="button" class="ms-chip${appsCategory === cat ? ' is-active' : ''}" data-ms-apps-cat="${esc(cat)}">
                <span>${esc(cat)}</span>
              </button>
            `,
            )
            .join('')}
        </div>
        <section class="ms-section">
          <div class="ms-section-head">
            <h2 class="ms-section-title">热门应用</h2>
          </div>
          <div class="ms-card-grid">
            ${filtered.map((app) => renderInstalledAppCard(app)).join('')}
          </div>
        </section>
      `;
    }

    function renderGamesPage(apps: readonly WinAppManifest[]): string {
      const items = allCatalogItems();
      const categories = ['全部游戏', ...Array.from(new Set(items.map((i) => i.category || '游戏')))];
      const filtered =
        gamesCategory === '全部游戏' ? items : items.filter((i) => (i.category || '游戏') === gamesCategory);

      return `
        ${renderHeroBento(apps, 'games')}
        <div class="ms-chips-bar is-left" role="tablist" aria-label="游戏分类">
          ${categories
            .map(
              (cat) => `
              <button type="button" class="ms-chip${gamesCategory === cat ? ' is-active' : ''}" data-ms-games-cat="${esc(cat)}">
                <span>${esc(cat)}</span>
              </button>
            `,
            )
            .join('')}
        </div>
        <section class="ms-section">
          <div class="ms-section-head">
            <h2 class="ms-section-title">热门游戏</h2>
          </div>
          <div class="ms-poster-grid">
            ${filtered.map((item) => renderPosterCard(item, apps)).join('')}
          </div>
        </section>
      `;
    }

    function renderDetailPage(apps: readonly WinAppManifest[]): string {
      if (!detailTarget) return '';
      if (detailTarget.kind === 'catalog') {
        const item = allCatalogItems().find((g) => g.id === detailTarget?.id);
        if (!item) return `<div class="ms-page"><div class="ms-empty"><strong>未找到该应用</strong></div></div>`;

        const installed = getInstalledCatalogApp(item.id, apps);
        const pkgRecord = installed ? installedPackageMap.get(installed.id) : undefined;
        const isInstalling = activeInstallId === item.id;
        const needsUpdate = item.id === 'survivalcraft-api' && hasSurvivalcraftUpdate(installed);
        const packageFile = item.packageFile || `${item.id}.wow`;
        const related = allCatalogItems()
          .filter((g) => g.id !== item.id)
          .slice(0, 5);

        const primaryAction = isInstalling
          ? `<button type="button" class="ms-detail-primary" disabled><span data-ms-installing-label>正在下载…</span></button>`
          : needsUpdate
            ? `<button type="button" class="ms-detail-primary" data-ms-install-id="${esc(item.id)}" ${wowBusy ? 'disabled' : ''}>更新</button>`
            : installed
              ? `<button type="button" class="ms-detail-primary" data-ms-launch="${esc(installed.id)}">打开</button>`
              : `<button type="button" class="ms-detail-primary" data-ms-install-id="${esc(item.id)}" ${wowBusy ? 'disabled' : ''}>获取</button>`;

        const previewStyle = item.coverUrl
          ? `background-image: url('${esc(item.coverUrl)}');`
          : `background: ${ambientBackdrop(item.accent)};`;

        return `
          <div class="ms-detail-hero" style="--detail-accent:${esc(item.accent || '#4cc2ff')}">
            <div class="ms-detail-hero-inner">
              <div class="ms-detail-top">
                ${renderCatalogIcon(item, 'ms-detail-icon')}
                <div class="ms-detail-heading">
                  <h1>${esc(item.name)}</h1>
                  <div class="ms-detail-pub">${esc(item.publisher || 'WinOnWeb 开源社区')}</div>
                  <div class="ms-detail-facts">
                    <span>${esc(item.category || '游戏')}</span>
                    ${item.sizeBytes ? `<i class="ms-detail-sep"></i><span>${esc(formatSize(item.sizeBytes))}</span>` : ''}
                    ${item.version ? `<i class="ms-detail-sep"></i><span>版本 ${esc(item.version)}</span>` : ''}
                    <i class="ms-detail-sep"></i>
                    <span>${item.requiresIsolation ? '多线程 Wasm' : '离线可运行'}</span>
                  </div>
                </div>
              </div>
              <p class="ms-detail-summary">${esc(item.description)}</p>
              <div class="ms-detail-actions">
                ${primaryAction}
                <a class="ms-detail-icon-btn" href="/packages/${esc(packageFile)}" download title="下载离线 .wow 安装包">
                  ${STORE_ICONS.downloadSm}
                  <span>下载安装包</span>
                </a>
                ${
                  item.source
                    ? `<a class="ms-detail-icon-btn" href="${esc(item.source)}" target="_blank" rel="noopener noreferrer" title="查看上游项目来源">
                        ${STORE_ICONS.external}
                        <span>作品来源</span>
                      </a>`
                    : ''
                }
                ${
                  installed
                    ? `<button type="button" class="ms-detail-icon-btn is-danger" data-ms-uninstall="${esc(installed.id)}">
                        ${STORE_ICONS.trash}
                        <span>卸载</span>
                      </button>`
                    : ''
                }
              </div>
              ${
                isInstalling
                  ? `<div style="max-width:360px;margin-top:12px;display:flex;flex-direction:column;gap:5px;">
                      <div class="ms-progress-track"><div class="ms-progress-fill is-indeterminate" data-ms-progress-fill></div></div>
                      <span data-ms-progress-label style="font-size:11.5px;color:var(--win-text-secondary);">正在连接…</span>
                    </div>`
                  : ''
              }
              <div class="ms-detail-footnote">
                由 WinOnWeb 应用商店提供，安装前自动执行 SHA-256 完整性校验${pkgRecord ? `，已安装于 ${formatDate(pkgRecord.installedAt)}` : ''}
              </div>
            </div>
          </div>
          <div class="ms-detail-body">
            <div class="ms-detail-main">
              <section class="ms-panel-card">
                <div class="ms-panel-card-head"><span>预览</span></div>
                <div class="ms-panel-card-body">
                  <div class="ms-detail-preview-banner" style="${previewStyle}">
                    <span>${esc(item.tagline || item.description)}</span>
                  </div>
                </div>
              </section>
              <section class="ms-panel-card">
                <div class="ms-panel-card-head"><span>说明</span></div>
                <div class="ms-panel-card-body">
                  ${esc(item.description)}
                  <div style="margin-top:10px;color:var(--win-text-tertiary);font-size:12px;">
                    ${
                      item.requiresIsolation
                        ? '本应用包含多线程 WebAssembly 引擎，需在跨源隔离环境（COOP/COEP）下获得最佳体验。'
                        : '首次安装后将缓存至浏览器本地应用存储，断网情况下仍可直接冷启动运行。'
                    }
                  </div>
                </div>
              </section>
              <section class="ms-panel-card">
                <div class="ms-panel-card-head"><span>其他信息</span></div>
                <div class="ms-panel-card-body">
                  <div class="ms-spec-grid">
                    <div class="ms-spec-item"><label>发布者</label><span>${esc(item.publisher || '开源社区')}</span></div>
                    <div class="ms-spec-item"><label>分类</label><span>${esc(item.category || '游戏')}</span></div>
                    <div class="ms-spec-item"><label>安装包大小</label><span>${esc(formatSize(item.sizeBytes) || '在线获取')}</span></div>
                    <div class="ms-spec-item"><label>版本</label><span>${esc(item.version || '最新版')}</span></div>
                    <div class="ms-spec-item">
                      <label>SHA-256 校验摘要</label>
                      <span class="ms-spec-mono" title="${esc(item.sha256 || '在线校验')}">${esc(item.sha256 ? `${item.sha256.slice(0, 20)}…` : '下载时自动校验')}</span>
                    </div>
                    ${
                      item.source
                        ? `<div class="ms-spec-item"><label>项目主页</label><a href="${esc(item.source)}" target="_blank" rel="noopener noreferrer">${esc(item.source)}</a></div>`
                        : ''
                    }
                  </div>
                </div>
              </section>
            </div>
            <aside class="ms-detail-side">
              <h3 class="ms-detail-side-title">发现更多 ${STORE_ICONS.chevronRight}</h3>
              ${related
                .map(
                  (rel) => `
                  <button type="button" class="ms-related-item" data-ms-open-catalog="${esc(rel.id)}">
                    ${renderCatalogIcon(rel, 'ms-related-ico')}
                    <div class="ms-related-copy">
                      <strong>${esc(rel.name)}</strong>
                      <small>${esc(rel.category || '游戏')}</small>
                    </div>
                    ${renderCatalogBadge(rel, apps)}
                  </button>
                `,
                )
                .join('')}
            </aside>
          </div>
        `;
      }

      const app = apps.find((a) => a.id === detailTarget?.id);
      if (!app) return `<div class="ms-page"><div class="ms-empty"><strong>未找到该应用</strong></div></div>`;
      const pkgRecord = installedPackageMap.get(app.id);
      const relatedCatalog = allCatalogItems().slice(0, 5);
      const matchedCat = findCatalogByInstalledId(app.id);

      return `
        <div class="ms-detail-hero" style="--detail-accent: var(--win-accent)">
          <div class="ms-detail-hero-inner">
            <div class="ms-detail-top">
              ${
                matchedCat?.iconUrl
                  ? renderCatalogIcon(matchedCat, 'ms-detail-icon')
                  : `<span class="ms-detail-icon is-padded">${shell.renderAppIcon(app.iconKey, 56)}</span>`
              }
              <div class="ms-detail-heading">
                <h1>${esc(app.name)}</h1>
                <div class="ms-detail-pub">${esc(app.telemetry?.publisher || 'WinOnWeb')}</div>
                <div class="ms-detail-facts">
                  <span>${esc(categoryLabel(app))}</span>
                  <i class="ms-detail-sep"></i>
                  <span>${app.source === 'user' ? '用户安装' : app.source === 'host' ? '宿主提供' : '系统内置'}</span>
                  ${pkgRecord ? `<i class="ms-detail-sep"></i><span>${esc(formatSize(pkgRecord.size))}</span>` : ''}
                </div>
              </div>
            </div>
            <p class="ms-detail-summary">${esc(app.description)}</p>
            <div class="ms-detail-actions">
              <button type="button" class="ms-detail-primary" data-ms-launch="${esc(app.id)}">打开</button>
              ${
                app.source === 'user'
                  ? `<button type="button" class="ms-detail-icon-btn is-danger" data-ms-uninstall="${esc(app.id)}">${STORE_ICONS.trash}<span>卸载</span></button>`
                  : ''
              }
            </div>
          </div>
        </div>
        <div class="ms-detail-body">
          <div class="ms-detail-main">
            <section class="ms-panel-card">
              <div class="ms-panel-card-head"><span>说明</span></div>
              <div class="ms-panel-card-body">${esc(app.description)}</div>
            </section>
            <section class="ms-panel-card">
              <div class="ms-panel-card-head"><span>应用信息</span></div>
              <div class="ms-panel-card-body">
                <div class="ms-spec-grid">
                  <div class="ms-spec-item"><label>应用标识</label><span class="ms-spec-mono">${esc(app.id)}</span></div>
                  <div class="ms-spec-item"><label>运行模式</label><span>${app.runtime === 'iframe' ? '独立沙盒容器' : '原生内置模块'}</span></div>
                  <div class="ms-spec-item"><label>发布者</label><span>${esc(app.telemetry?.publisher || 'WinOnWeb')}</span></div>
                  <div class="ms-spec-item"><label>安装状态</label><span>${pkgRecord ? `已于 ${formatDate(pkgRecord.installedAt)} 安装` : '已就绪'}</span></div>
                </div>
              </div>
            </section>
          </div>
          <aside class="ms-detail-side">
            <h3 class="ms-detail-side-title">发现更多 ${STORE_ICONS.chevronRight}</h3>
            ${relatedCatalog
              .map(
                (rel) => `
                <button type="button" class="ms-related-item" data-ms-open-catalog="${esc(rel.id)}">
                  ${renderCatalogIcon(rel, 'ms-related-ico')}
                  <div class="ms-related-copy">
                    <strong>${esc(rel.name)}</strong>
                    <small>${esc(rel.category || '游戏')}</small>
                  </div>
                  ${renderCatalogBadge(rel, apps)}
                </button>
              `,
              )
              .join('')}
          </aside>
        </div>
      `;
    }

    // 1:1 Aligned with Real Microsoft Store "更新和下载" (VM step 248)
    function renderDownloadsPage(apps: readonly WinAppManifest[]): string {
      const scInstalled = getInstalledCatalogApp('survivalcraft-api', apps);
      const updates: CatalogGame[] =
        scInstalled && hasSurvivalcraftUpdate(scInstalled) ? [FLAGSHIP_SURVIVALCRAFT] : [];
      const activeCount = (progress ? 1 : 0) + updates.length;

      // Sort recently installed/updated packages by installedAt descending
      const recentInstalled = apps
        .filter((a) => a.source === 'user' && a.runtime !== 'command')
        .sort((a, b) => {
          const ta = installedPackageMap.get(a.id)?.installedAt ?? '';
          const tb = installedPackageMap.get(b.id)?.installedAt ?? '';
          return tb.localeCompare(ta);
        });

      return `
        <div class="ms-page-header">
          <div>
            <h1>更新和下载</h1>
            <p>通过单击“检查更新”、“全部更新”或“更新”下载并安装应用更新</p>
          </div>
          <button type="button" class="w11-ctrl-btn is-accent" data-ms-check-updates ${checkingUpdates ? 'disabled' : ''}>
            ${checkingUpdates ? '正在检查…' : '检查更新'}
          </button>
        </div>

        <section class="ms-expander">
          <div class="ms-expander-head">
            <div class="ms-expander-left">
              <span class="ms-expander-shield">${STORE_ICONS.shield}</span>
              <div class="ms-expander-title">
                <strong>由应用商店管理${activeCount > 0 ? ` (${activeCount})` : ''}</strong>
                <small>${
                  activeCount > 0
                    ? '应用商店无缝下载和更新以获得最佳性能'
                    : lastCheckedLabel
                      ? `所有应用均为最新版本 · 上次检查 ${lastCheckedLabel}`
                      : '所有应用均为最新版本，支持将 .wow 安装包直接拖入窗口安装'
                }</small>
              </div>
            </div>
            ${
              activeCount > 0
                ? `<div class="ms-expander-right">
                    ${
                      updates.length > 0
                        ? `<button type="button" class="ms-row-btn" data-ms-install-id="${esc(updates[0].id)}" ${wowBusy ? 'disabled' : ''}>全部更新</button>`
                        : ''
                    }
                    <button type="button" class="ms-expander-toggle" data-ms-toggle-managed aria-label="展开或收起">
                      ${managedExpanded ? STORE_ICONS.chevronUp : STORE_ICONS.chevronDown}
                    </button>
                  </div>`
                : ''
            }
          </div>
          ${
            activeCount > 0 && managedExpanded
              ? `<div class="ms-expander-body">
                  ${
                    progress
                      ? `<div class="ms-expander-row">
                          <div class="ms-row-main">
                            <span class="ms-row-ico">${STORE_ICONS.downloadsOutline}</span>
                            <div class="ms-row-text">
                              <strong>${esc(progress.name)}</strong>
                              <small data-ms-progress-label>正在连接…</small>
                            </div>
                          </div>
                          <span class="ms-row-col">下载中</span>
                          <div style="min-width:130px;">
                            <div class="ms-progress-track"><div class="ms-progress-fill is-indeterminate" data-ms-progress-fill></div></div>
                          </div>
                          <div class="ms-row-actions">
                            <button type="button" class="ms-row-btn" disabled>安装中</button>
                          </div>
                        </div>`
                      : ''
                  }
                  ${updates
                    .map(
                      (u) => `
                      <div class="ms-expander-row">
                        <div class="ms-row-main" data-ms-open-catalog="${esc(u.id)}">
                          ${renderCatalogIcon(u, 'ms-row-ico')}
                          <div class="ms-row-text">
                            <strong>${esc(u.name)}</strong>
                            <small>${esc(u.publisher || 'WOW 应用商店')}</small>
                          </div>
                        </div>
                        <span class="ms-row-col">${esc(u.category || '游戏')}</span>
                        <span class="ms-status-badge">${STORE_ICONS.infoDot}<span>可用更新 ${esc(u.version || '')}</span></span>
                        <div class="ms-row-actions">
                          <button type="button" class="ms-row-btn" data-ms-install-id="${esc(u.id)}" ${wowBusy ? 'disabled' : ''}>更新</button>
                        </div>
                      </div>
                    `,
                    )
                    .join('')}
                </div>`
              : ''
          }
        </section>

        <section class="ms-section">
          <div class="ms-section-head">
            <h2 class="ms-section-title">最近的更新</h2>
          </div>
          ${
            recentInstalled.length > 0
              ? `<div class="ms-list">
                  ${recentInstalled
                    .map((app) => {
                      const rec = installedPackageMap.get(app.id);
                      const catalogMatch = findCatalogByInstalledId(app.id);
                      const openAttr = catalogMatch
                        ? `data-ms-open-catalog="${esc(catalogMatch.id)}"`
                        : `data-ms-open-app="${esc(app.id)}"`;
                      const menuKey = `dl:${app.id}`;
                      const menuOpen = openPopoverId === menuKey;

                      return `
                        <div class="ms-row">
                          <div class="ms-row-main" ${openAttr}>
                            ${renderAppOrCatalogRowIcon(app)}
                            <div class="ms-row-text">
                              <strong>${esc(app.name)}</strong>
                              <small>${esc(app.telemetry?.publisher || 'WOW 应用商店')}</small>
                            </div>
                          </div>
                          <span class="ms-row-col">${esc(categoryLabel(app))}</span>
                          <span class="ms-row-col">${rec ? `已于 ${formatDate(rec.installedAt)} 安装` : '最近安装'}</span>
                          <div class="ms-row-actions">
                            <button type="button" class="ms-row-btn" data-ms-launch="${esc(app.id)}">打开</button>
                            <button type="button" class="ms-row-more" data-ms-popover-toggle="${esc(menuKey)}" aria-label="更多操作">${STORE_ICONS.more}</button>
                            ${
                              menuOpen
                                ? `<div class="ms-popover-menu">
                                    <button type="button" class="ms-popover-item" ${openAttr}>查看详情</button>
                                    <button type="button" class="ms-popover-item is-danger" data-ms-uninstall="${esc(app.id)}">${STORE_ICONS.trash}<span>卸载</span></button>
                                  </div>`
                                : ''
                            }
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : `<div class="ms-empty">
                  <strong>近期没有下载或更新记录</strong>
                  <p>从主页获取应用或游戏后，安装与更新历史将显示在这里。</p>
                </div>`
          }
        </section>
      `;
    }

    // 1:1 Aligned with Real Microsoft Store "库" (VM step 137)
    function renderLibraryPage(apps: readonly WinAppManifest[]): string {
      type LibEntry = {
        key: string;
        name: string;
        publisher: string;
        bucket: 'app' | 'game' | 'system';
        bucketLabel: string;
        statusText: string;
        installedApp?: WinAppManifest;
        catalogItem?: CatalogGame;
      };

      const entries: LibEntry[] = [];
      const seenAppIds = new Set<string>();

      for (const item of allCatalogItems()) {
        const installed = getInstalledCatalogApp(item.id, apps);
        if (installed) seenAppIds.add(installed.id);
        const rec = installed ? installedPackageMap.get(installed.id) : undefined;
        entries.push({
          key: `cat:${item.id}`,
          name: item.name,
          publisher: item.publisher || 'WOW 应用商店',
          bucket: 'game',
          bucketLabel: '游戏',
          statusText: installed ? (rec ? `获取于 ${formatDate(rec.installedAt)}` : '已获取') : '可从商店获取',
          installedApp: installed,
          catalogItem: item,
        });
      }

      for (const app of apps) {
        if (seenAppIds.has(app.id) || app.runtime === 'command' || app.id === 'this-pc' || app.id === 'recycle-bin') {
          continue;
        }
        const rec = installedPackageMap.get(app.id);
        const bucket: 'app' | 'game' | 'system' =
          app.category === 'game' ? 'game' : app.category === 'system' ? 'system' : 'app';
        entries.push({
          key: `app:${app.id}`,
          name: app.name,
          publisher: app.telemetry?.publisher || 'WinOnWeb',
          bucket,
          bucketLabel: categoryLabel(app),
          statusText: rec ? `获取于 ${formatDate(rec.installedAt)}` : '很久以前获取',
          installedApp: app,
        });
      }

      const q = libraryQuery.trim().toLowerCase();
      const filtered = entries
        .filter((e) => (libraryFilter === 'all' ? true : e.bucket === libraryFilter))
        .filter(
          (e) =>
            !q ||
            e.name.toLowerCase().includes(q) ||
            e.publisher.toLowerCase().includes(q) ||
            e.bucketLabel.toLowerCase().includes(q),
        )
        .sort((a, b) => {
          if (librarySort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
          const aInst = a.installedApp ? 0 : 1;
          const bInst = b.installedApp ? 0 : 1;
          return aInst - bInst || a.name.localeCompare(b.name, 'zh-CN');
        });

      // Exact pill order from real Microsoft Store VM screenshot: 全部 / 应用 / 游戏 / 系统组件
      const pills: Array<{ id: LibraryFilter; label: string }> = [
        { id: 'all', label: '全部' },
        { id: 'app', label: '应用' },
        { id: 'game', label: '游戏' },
        { id: 'system', label: '系统组件' },
      ];

      const importMenuOpen = openPopoverId === '__lib_import__';

      return `
        <div class="ms-page-header" style="margin-bottom:14px;">
          <div><h1>库</h1></div>
        </div>
        <div class="ms-lib-toolbar">
          <div class="ms-pill-tabs" role="tablist" aria-label="库筛选">
            ${pills
              .map(
                (p) =>
                  `<button type="button" class="ms-pill-tab${libraryFilter === p.id ? ' is-active' : ''}" data-ms-lib-filter="${p.id}">${p.label}</button>`,
              )
              .join('')}
          </div>
          <div class="ms-lib-tools">
            <label class="ms-inline-search" aria-label="筛选库">
              <input type="text" data-ms-lib-search value="${esc(libraryQuery)}" placeholder="搜索" autocomplete="off" />
              ${STORE_ICONS.search}
            </label>
            <button type="button" class="w11-ctrl-btn" data-ms-lib-sort title="排序：${librarySort === 'status' ? '按安装状态' : '按名称'}" style="height:30px;padding:0 10px;">
              ${STORE_ICONS.sort}
            </button>
            <button type="button" class="w11-ctrl-btn" data-ms-popover-toggle="__lib_import__" title="安装本地包或网页应用" style="height:30px;padding:0 10px;">
              ${STORE_ICONS.plus}
            </button>
            ${
              importMenuOpen
                ? `<div class="ms-popover-menu">
                    <button type="button" class="ms-popover-item" data-ms-pick-wow>${STORE_ICONS.package}<span>导入本地 .wow 安装包</span></button>
                    <button type="button" class="ms-popover-item" data-ms-open-webapp-modal>${STORE_ICONS.globe}<span>添加自定义网页应用</span></button>
                  </div>`
                : ''
            }
          </div>
        </div>
        ${
          filtered.length > 0
            ? `<div class="ms-list">
                ${filtered
                  .map((entry) => {
                    const iconHtml = entry.catalogItem
                      ? renderCatalogIcon(entry.catalogItem, 'ms-row-ico')
                      : renderAppOrCatalogRowIcon(entry.installedApp!);
                    const openAttr = entry.catalogItem
                      ? `data-ms-open-catalog="${esc(entry.catalogItem.id)}"`
                      : `data-ms-open-app="${esc(entry.installedApp!.id)}"`;
                    const isInstalling = entry.catalogItem && activeInstallId === entry.catalogItem.id;
                    const needsUpdate =
                      entry.catalogItem?.id === 'survivalcraft-api' &&
                      hasSurvivalcraftUpdate(entry.installedApp);

                    const actionBtn = isInstalling
                      ? `<button type="button" class="ms-row-btn" disabled><span data-ms-installing-label>下载中…</span></button>`
                      : needsUpdate
                        ? `<button type="button" class="ms-row-btn is-accent" data-ms-install-id="survivalcraft-api" ${wowBusy ? 'disabled' : ''}>更新</button>`
                        : entry.installedApp
                          ? `<button type="button" class="ms-row-btn" data-ms-launch="${esc(entry.installedApp.id)}">打开</button>`
                          : `<button type="button" class="ms-row-btn" data-ms-install-id="${esc(entry.catalogItem!.id)}" ${wowBusy ? 'disabled' : ''} aria-label="获取${esc(entry.name)}" title="下载并安装">${STORE_ICONS.cloudGet}</button>`;

                    const menuOpen = openPopoverId === entry.key;
                    const pkgFile = entry.catalogItem ? entry.catalogItem.packageFile || `${entry.catalogItem.id}.wow` : '';

                    return `
                      <div class="ms-row">
                        <div class="ms-row-main" ${openAttr}>
                          ${iconHtml}
                          <div class="ms-row-text">
                            <strong>${esc(entry.name)}</strong>
                            <small>${esc(entry.publisher)}</small>
                          </div>
                        </div>
                        <span class="ms-row-col">${esc(entry.bucketLabel)}</span>
                        <span class="ms-row-col">${esc(entry.statusText)}</span>
                        <div class="ms-row-actions">
                          ${actionBtn}
                          <button type="button" class="ms-row-more" data-ms-popover-toggle="${esc(entry.key)}" aria-label="更多操作">${STORE_ICONS.more}</button>
                          ${
                            menuOpen
                              ? `<div class="ms-popover-menu">
                                  <button type="button" class="ms-popover-item" ${openAttr}>查看详情</button>
                                  ${
                                    entry.catalogItem
                                      ? `<a class="ms-popover-item" href="/packages/${esc(pkgFile)}" download>${STORE_ICONS.downloadSm}<span>下载 .wow 安装包</span></a>`
                                      : ''
                                  }
                                  ${
                                    entry.installedApp?.source === 'user'
                                      ? `<button type="button" class="ms-popover-item is-danger" data-ms-uninstall="${esc(entry.installedApp.id)}">${STORE_ICONS.trash}<span>卸载</span></button>`
                                      : ''
                                  }
                                </div>`
                              : ''
                          }
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div class="ms-empty"><strong>没有匹配的应用</strong><p>尝试切换筛选条件或更改搜索关键词。</p></div>`
        }
      `;
    }

    function renderSearchResults(apps: readonly WinAppManifest[]): string {
      const q = globalQuery.trim().toLowerCase();
      const matchedCatalog = allCatalogItems().filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          (g.category || '').toLowerCase().includes(q) ||
          (g.publisher || '').toLowerCase().includes(q) ||
          g.description.toLowerCase().includes(q),
      );
      const matchedApps = apps.filter(
        (a) =>
          a.runtime !== 'command' &&
          !a.id.startsWith('official-') &&
          a.id !== 'app-store' &&
          a.id !== 'this-pc' &&
          a.id !== 'recycle-bin' &&
          (a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)),
      );
      const total = matchedCatalog.length + matchedApps.length;

      return `
        <div class="ms-page-header">
          <div>
            <h1>“${esc(globalQuery.trim())}”的搜索结果</h1>
            <p>找到 ${total} 个相关应用和游戏</p>
          </div>
        </div>
        ${
          total === 0
            ? `<div class="ms-empty"><strong>未找到匹配内容</strong><p>请尝试搜索其他游戏名称、分类或系统应用，如“生存战争”“魔塔”“浏览器”。</p></div>`
            : `${
                matchedCatalog.length > 0
                  ? `<section class="ms-section">
                      <div class="ms-section-head"><h2 class="ms-section-title">商店游戏</h2></div>
                      <div class="ms-card-grid">${matchedCatalog.map((i) => renderCatalogCard(i, apps)).join('')}</div>
                    </section>`
                  : ''
              }
              ${
                matchedApps.length > 0
                  ? `<section class="ms-section">
                      <div class="ms-section-head"><h2 class="ms-section-title">系统与应用</h2></div>
                      <div class="ms-card-grid">${matchedApps.map((a) => renderInstalledAppCard(a)).join('')}</div>
                    </section>`
                  : ''
              }`
        }
      `;
    }

    function renderWebAppModal(): string {
      if (!showWebAppModal) return '';
      return `
        <div class="ms-modal-backdrop" data-ms-modal-backdrop>
          <div class="ms-modal" role="dialog" aria-modal="true" aria-label="添加网页应用">
            <div class="ms-modal-body">
              <h3>添加自定义网页应用</h3>
              <p>将同源路径或受信任的 HTTPS 站点安装为独立窗口应用。</p>
              <div class="ms-field-row">
                <label class="ms-field">
                  <span>应用标识</span>
                  <input type="text" data-ms-draft="id" value="${esc(draftId)}" placeholder="my-web-app" />
                </label>
                <label class="ms-field">
                  <span>显示名称</span>
                  <input type="text" data-ms-draft="name" value="${esc(draftName)}" placeholder="我的应用" />
                </label>
              </div>
              <label class="ms-field">
                <span>入口地址（同源 /路径 或 https:// 网址）</span>
                <input type="text" data-ms-draft="url" value="${esc(draftUrl)}" placeholder="https://example.com" />
              </label>
              <label class="ms-field">
                <span>简介</span>
                <input type="text" data-ms-draft="desc" value="${esc(draftDesc)}" placeholder="简短介绍应用功能" />
              </label>
              <label class="ms-check-row">
                <input type="checkbox" data-ms-draft-desktop ${draftOnDesktop ? 'checked' : ''} />
                <span>同时在桌面创建快捷图标</span>
              </label>
            </div>
            <div class="ms-modal-footer">
              <button type="button" class="w11-ctrl-btn" data-ms-close-modal>取消</button>
              <button type="button" class="w11-ctrl-btn is-accent" data-ms-submit-webapp>${STORE_ICONS.globe}<span>安装应用</span></button>
            </div>
          </div>
        </div>
      `;
    }

    function render() {
      const apps = shell.getInstalledApps();
      const scInstalled = getInstalledCatalogApp('survivalcraft-api', apps);
      const hasDownloadBadge = Boolean(progress || (scInstalled && hasSurvivalcraftUpdate(scInstalled)));
      const inSearch = Boolean(globalQuery.trim());
      const isDetail = Boolean(!inSearch && detailTarget);

      syncTitlebar();

      const railItem = (
        id: StoreTab,
        label: string,
        outlineIcon: string,
        filledIcon: string,
        showDot = false,
      ) => {
        const active = !inSearch && !detailTarget && activeTab === id;
        return `
          <button type="button" class="ms-rail-btn${active ? ' is-active' : ''}" data-ms-tab="${id}" title="${label}" aria-label="${label}" aria-current="${active ? 'page' : 'false'}">
            <span class="ms-rail-icon">
              ${active ? filledIcon : outlineIcon}
              ${showDot ? '<i class="ms-rail-dot" aria-hidden="true"></i>' : ''}
            </span>
            <span class="ms-rail-label">${label}</span>
          </button>
        `;
      };

      let contentHtml = '';
      if (inSearch) {
        contentHtml = renderSearchResults(apps);
      } else if (isDetail) {
        contentHtml = renderDetailPage(apps);
      } else if (activeTab === 'home') {
        contentHtml = renderHomePage(apps);
      } else if (activeTab === 'apps') {
        contentHtml = renderAppsPage(apps);
      } else if (activeTab === 'games') {
        contentHtml = renderGamesPage(apps);
      } else if (activeTab === 'downloads') {
        contentHtml = renderDownloadsPage(apps);
      } else {
        contentHtml = renderLibraryPage(apps);
      }

      const prevScroll = container.querySelector<HTMLElement>('[data-ms-canvas]')?.scrollTop ?? 0;
      const focusedLibSearch = document.activeElement?.matches('[data-ms-lib-search]') ?? false;
      const libSelStart =
        focusedLibSearch && document.activeElement instanceof HTMLInputElement
          ? document.activeElement.selectionStart
          : null;

      container.innerHTML = `
        <div class="ms-shell" data-ms-shell>
          <aside class="ms-rail" aria-label="应用商店导航">
            <div class="ms-rail-group">
              ${railItem('home', '主页', STORE_ICONS.homeOutline, STORE_ICONS.homeFilled)}
              ${railItem('apps', '应用', STORE_ICONS.appsOutline, STORE_ICONS.appsFilled)}
              ${railItem('games', '游戏', STORE_ICONS.gamesOutline, STORE_ICONS.gamesFilled)}
            </div>
            <div class="ms-rail-group is-bottom">
              ${railItem('downloads', '下载', STORE_ICONS.downloadsOutline, STORE_ICONS.downloadsFilled, hasDownloadBadge)}
              ${railItem('library', '库', STORE_ICONS.libraryOutline, STORE_ICONS.libraryFilled)}
            </div>
          </aside>
          <main class="ms-canvas" data-ms-canvas>
            <div class="ms-page${isDetail ? ' is-detail' : ''}">
              ${contentHtml}
            </div>
          </main>
          <input type="file" accept=".wow,application/octet-stream" data-ms-wow-file hidden />
          <div class="ms-drop-overlay" aria-hidden="true">
            ${STORE_ICONS.package}
            <strong>松开以安装 .wow 应用包</strong>
            <span>安装包将解压至本地应用存储并添加到桌面</span>
          </div>
          ${
            floatError
              ? `<div class="ms-float-toast" role="alert">
                  <span>${esc(floatError)}</span>
                  <button type="button" data-ms-dismiss-error aria-label="关闭提示">${STORE_ICONS.close}</button>
                </div>`
              : ''
          }
          ${renderWebAppModal()}
        </div>
      `;

      const canvas = container.querySelector<HTMLElement>('[data-ms-canvas]');
      if (canvas) canvas.scrollTop = prevScroll;
      if (focusedLibSearch) {
        const nextInput = container.querySelector<HTMLInputElement>('[data-ms-lib-search]');
        if (nextInput) {
          nextInput.focus();
          if (libSelStart !== null) nextInput.setSelectionRange(libSelStart, libSelStart);
        }
      }
      paintProgress();
    }

    function triggerWowPicker() {
      openPopoverId = null;
      container.querySelector<HTMLInputElement>('[data-ms-wow-file]')?.click();
    }

    async function handleClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (openPopoverId && !target.closest('[data-ms-popover-toggle]') && !target.closest('.ms-popover-menu')) {
        openPopoverId = null;
        render();
        return;
      }

      if (target.closest('[data-ms-dismiss-error]')) {
        floatError = '';
        render();
        return;
      }

      const tabBtn = target.closest<HTMLElement>('[data-ms-tab]');
      if (tabBtn?.dataset.msTab) {
        navigateToTab(tabBtn.dataset.msTab as StoreTab);
        return;
      }

      if (target.closest('[data-ms-toggle-managed]')) {
        managedExpanded = !managedExpanded;
        render();
        return;
      }

      const heroStep = target.closest<HTMLElement>('[data-ms-hero-step]');
      if (heroStep?.dataset.msHeroStep) {
        event.stopPropagation();
        const slides = heroSlides();
        const delta = Number(heroStep.dataset.msHeroStep) || 1;
        heroIndex = (heroIndex + delta + slides.length) % slides.length;
        render();
        return;
      }

      const heroDot = target.closest<HTMLElement>('[data-ms-hero-dot]');
      if (heroDot?.dataset.msHeroDot !== undefined) {
        heroIndex = Number(heroDot.dataset.msHeroDot) || 0;
        render();
        return;
      }

      const installBtn = target.closest<HTMLElement>('[data-ms-install-id]');
      if (installBtn?.dataset.msInstallId) {
        event.stopPropagation();
        const id = installBtn.dataset.msInstallId;
        const item = allCatalogItems().find((g) => g.id === id);
        if (item) {
          void installWow(item.name, item.packageFile || `${item.id}.wow`);
        }
        return;
      }

      const launchBtn = target.closest<HTMLElement>('[data-ms-launch]');
      if (launchBtn?.dataset.msLaunch) {
        event.stopPropagation();
        shell.openApp(launchBtn.dataset.msLaunch);
        return;
      }

      const uninstallBtn = target.closest<HTMLElement>('[data-ms-uninstall]');
      if (uninstallBtn?.dataset.msUninstall) {
        event.stopPropagation();
        const id = uninstallBtn.dataset.msUninstall;
        openPopoverId = null;
        if (await shell.uninstallUserApp(id)) {
          await refreshPackageRecords();
          if (detailTarget?.kind === 'installed' && detailTarget.id === id) {
            detailTarget = null;
          }
          render();
        }
        return;
      }

      const popoverToggle = target.closest<HTMLElement>('[data-ms-popover-toggle]');
      if (popoverToggle?.dataset.msPopoverToggle) {
        event.stopPropagation();
        const key = popoverToggle.dataset.msPopoverToggle;
        openPopoverId = openPopoverId === key ? null : key;
        render();
        return;
      }

      const homeCat = target.closest<HTMLElement>('[data-ms-home-cat]');
      if (homeCat?.dataset.msHomeCat) {
        homeCategory = homeCat.dataset.msHomeCat;
        render();
        return;
      }

      const appsCat = target.closest<HTMLElement>('[data-ms-apps-cat]');
      if (appsCat?.dataset.msAppsCat) {
        appsCategory = appsCat.dataset.msAppsCat;
        render();
        return;
      }

      const gamesCat = target.closest<HTMLElement>('[data-ms-games-cat]');
      if (gamesCat?.dataset.msGamesCat) {
        gamesCategory = gamesCat.dataset.msGamesCat;
        render();
        return;
      }

      const libFilterBtn = target.closest<HTMLElement>('[data-ms-lib-filter]');
      if (libFilterBtn?.dataset.msLibFilter) {
        libraryFilter = libFilterBtn.dataset.msLibFilter as LibraryFilter;
        render();
        return;
      }

      if (target.closest('[data-ms-lib-sort]')) {
        librarySort = librarySort === 'status' ? 'name' : 'status';
        render();
        return;
      }

      if (target.closest('[data-ms-check-updates]')) {
        void fetchCatalog(true);
        return;
      }

      if (target.closest('[data-ms-pick-wow]')) {
        triggerWowPicker();
        return;
      }

      if (target.closest('[data-ms-open-webapp-modal]')) {
        openPopoverId = null;
        showWebAppModal = true;
        render();
        return;
      }

      if (target.closest('[data-ms-close-modal]') || target.matches('[data-ms-modal-backdrop]')) {
        showWebAppModal = false;
        render();
        return;
      }

      if (target.closest('[data-ms-submit-webapp]')) {
        await installCustomWebApp();
        return;
      }

      const openCatalog = target.closest<HTMLElement>('[data-ms-open-catalog]');
      if (openCatalog?.dataset.msOpenCatalog) {
        openDetail({ kind: 'catalog', id: openCatalog.dataset.msOpenCatalog });
        return;
      }

      const openApp = target.closest<HTMLElement>('[data-ms-open-app]');
      if (openApp?.dataset.msOpenApp) {
        openDetail({ kind: 'installed', id: openApp.dataset.msOpenApp });
      }
    }

    function handleInput(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target instanceof HTMLInputElement && target.dataset.msLibSearch !== undefined) {
        libraryQuery = target.value;
        render();
        return;
      }
      if (target instanceof HTMLInputElement && target.dataset.msDraft) {
        if (target.dataset.msDraft === 'id') draftId = target.value;
        else if (target.dataset.msDraft === 'name') draftName = target.value;
        else if (target.dataset.msDraft === 'url') draftUrl = target.value;
        else if (target.dataset.msDraft === 'desc') draftDesc = target.value;
      }
    }

    function handleChange(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target instanceof HTMLInputElement && target.dataset.msWowFile !== undefined && target.files?.[0]) {
        const file = target.files[0];
        target.value = '';
        void installWow(file.name, file);
      } else if (target instanceof HTMLInputElement && target.dataset.msDraftDesktop !== undefined) {
        draftOnDesktop = target.checked;
      }
    }

    function handleTitlebarClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-ms-back]')) {
        goBack();
      } else if (target.closest('[data-ms-clear-search]')) {
        globalQuery = '';
        render();
      } else if (target.closest('[data-ms-open-account]')) {
        shell.openApp('settings', { page: 'accounts' });
      }
    }

    function handleTitlebarInput(event: Event) {
      const target = event.target as HTMLInputElement | null;
      if (!target?.matches('[data-ms-global-search]')) return;
      globalQuery = target.value;
      render();
    }

    function handleTitlebarKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape' && globalQuery) {
        globalQuery = '';
        render();
      }
    }

    // Drag & drop .wow package installation
    let dragDepth = 0;
    function handleDragEnter(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      dragDepth += 1;
      container.querySelector('[data-ms-shell]')?.classList.add('is-dragging');
    }

    function handleDragOver(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }

    function handleDragLeave(event: DragEvent) {
      if (!event.dataTransfer?.types.includes('Files')) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        container.querySelector('[data-ms-shell]')?.classList.remove('is-dragging');
      }
    }

    function handleDrop(event: DragEvent) {
      event.preventDefault();
      dragDepth = 0;
      container.querySelector('[data-ms-shell]')?.classList.remove('is-dragging');
      const file = Array.from(event.dataTransfer?.files ?? []).find((f) =>
        f.name.toLowerCase().endsWith('.wow'),
      );
      if (file) {
        void installWow(file.name, file);
      } else if (event.dataTransfer?.files?.length) {
        setFloatError('仅支持拖放安装 .wow 格式应用包。');
        render();
      }
    }

    function handlePointerOver(event: Event) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-ms-hero-card]')) heroPaused = true;
    }

    function handlePointerOut(event: Event) {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-ms-hero-card]')) heroPaused = false;
    }

    const heroTimer = window.setInterval(() => {
      if (heroPaused || detailTarget || globalQuery.trim() || showWebAppModal) return;
      if (activeTab !== 'home' && activeTab !== 'games') return;
      const slides = heroSlides();
      if (slides.length <= 1) return;
      heroIndex = (heroIndex + 1) % slides.length;
      render();
    }, 7000);

    const openWowInstaller = () => {
      navigateToTab('library');
      window.setTimeout(() => triggerWowPicker(), 30);
    };

    const unsubReg = shell.subscribeRegistry(() => {
      void refreshPackageRecords().then(() => render());
    });

    window.addEventListener('w11-open-wow-installer', openWowInstaller);
    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('dragenter', handleDragEnter);
    container.addEventListener('dragover', handleDragOver);
    container.addEventListener('dragleave', handleDragLeave);
    container.addEventListener('drop', handleDrop);
    container.addEventListener('pointerover', handlePointerOver);
    container.addEventListener('pointerout', handlePointerOut);
    titleContent?.addEventListener('click', handleTitlebarClick);
    titleContent?.addEventListener('input', handleTitlebarInput);
    titleContent?.addEventListener('keydown', handleTitlebarKeydown);

    void refreshPackageRecords().then(() => render());
    void fetchCatalog(false);
    render();

    return {
      destroy: () => {
        window.clearInterval(heroTimer);
        if (floatErrorTimer !== null) window.clearTimeout(floatErrorTimer);
        catalogRequest.abort();
        unsubReg();
        window.removeEventListener('w11-open-wow-installer', openWowInstaller);
        container.removeEventListener('click', handleClick);
        container.removeEventListener('input', handleInput);
        container.removeEventListener('change', handleChange);
        container.removeEventListener('dragenter', handleDragEnter);
        container.removeEventListener('dragover', handleDragOver);
        container.removeEventListener('dragleave', handleDragLeave);
        container.removeEventListener('drop', handleDrop);
        container.removeEventListener('pointerover', handlePointerOver);
        container.removeEventListener('pointerout', handlePointerOut);
        titleContent?.removeEventListener('click', handleTitlebarClick);
        titleContent?.removeEventListener('input', handleTitlebarInput);
        titleContent?.removeEventListener('keydown', handleTitlebarKeydown);
        titleContent?.remove();
        originalTitle?.style.removeProperty('display');
      },
    };
  },
};
