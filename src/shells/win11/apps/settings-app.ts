import './settings-app.css';
import { getAccountState, resetAccountOobe, subscribeAccount } from '../../../wow/kernel/account';
import { ACCENT_PRESETS, WALLPAPER_PRESETS } from '../shell/mica-engine';
import { UI_ICONS } from '../shared/ui-icons';
import { magnifierController } from './magnifier-app';
import { touchKeyboardController } from './touch-keyboard-app';
import type { DesktopIconSize, WinAppHostContext, WinAppLifecycle, WinAppModule } from '../types';

type SettingsSection = 'home' | 'system' | 'personalization' | 'storage' | 'apps' | 'accounts';

const NAV_SVGS: Record<SettingsSection, string> = {
  home: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3.2 9.4L10 3.4L16.8 9.4V16.4C16.8 17 16.3 17.5 15.7 17.5H12.2V12.5H7.8V17.5H4.3C3.7 17.5 3.2 17 3.2 16.4V9.4Z" fill="#F28C28"/><path d="M2.2 9.8L10 3L17.8 9.8" stroke="#FFB357" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><rect x="8.3" y="12.5" width="3.4" height="5" rx="0.6" fill="#202020"/></svg>`,
  system: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.2" y="3.2" width="15.6" height="10.8" rx="1.8" fill="#1BA4E6"/><rect x="3.4" y="4.4" width="13.2" height="8.4" rx="1" fill="#50CEFF"/><path d="M7.5 16.8H12.5M10 14V16.8" stroke="#9AA4B2" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  personalization: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M14.2 3.2L16.8 5.8L9.6 13L7 10.4L14.2 3.2Z" fill="#E89D6D"/><path d="M7 10.4L9.6 13C8.5 15 6.4 16.4 3.8 16.4C4.2 14 5.2 11.7 7 10.4Z" fill="#38BDF8"/></svg>`,
  storage: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.4" y="4.6" width="15.2" height="10.8" rx="2.4" fill="#2A84DC"/><rect x="3.4" y="10.8" width="13.2" height="3.6" rx="1.2" fill="#0F2A46"/><circle cx="6.2" cy="12.6" r="1.1" fill="#5CE68A"/><rect x="9.2" y="12" width="5.8" height="1.2" rx="0.6" fill="#80DCFF"/></svg>`,
  apps: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1.4" fill="#60CDFF"/><rect x="11" y="3" width="6" height="6" rx="1.4" fill="#2A84DC"/><rect x="3" y="11" width="6" height="6" rx="1.4" fill="#2A84DC"/><rect x="11" y="11" width="6" height="6" rx="1.4" fill="#8B9BB0"/></svg>`,
  accounts: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="6.6" r="3.4" fill="#22C4B2"/><path d="M4.2 16.6C4.9 13.2 7.1 11.4 10 11.4C12.9 11.4 15.1 13.2 15.8 16.6C14.2 17.5 12.2 18 10 18C7.8 18 5.8 17.5 4.2 16.6Z" fill="#189E8F"/></svg>`,
};

const GLYPHS = {
  back: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3.2M7.2 4L3.2 8L7.2 12" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevron: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.8L10.4 8L6 12.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  display: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="10.2" rx="1.6" stroke="currentColor" stroke-width="1.35"/><path d="M7.5 16.5H12.5M10 13.8V16.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  sound: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3.2 7.8H6L10 4.5V15.5L6 12.2H3.2V7.8Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M12.8 7.2C14 8.5 14 11.5 12.8 12.8M15 5.3C17 7.6 17 12.4 15 14.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  palette: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.3"/><circle cx="7.4" cy="8" r="1.1" fill="currentColor"/><circle cx="10.2" cy="6.6" r="1.1" fill="currentColor"/><circle cx="12.8" cy="8.2" r="1.1" fill="currentColor"/><circle cx="12.6" cy="11.6" r="1.2" fill="currentColor"/></svg>`,
  sparkle: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="3" y="3" width="9.5" height="9.5" rx="2.2" stroke="currentColor" stroke-width="1.3"/><rect x="7.5" y="7.5" width="9.5" height="9.5" rx="2.2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.3"/></svg>`,
  disk: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.6" y="4.8" width="14.8" height="10.4" rx="2" stroke="currentColor" stroke-width="1.3"/><path d="M3 11.4H17" stroke="currentColor" stroke-width="1.2"/><circle cx="6" cy="13.2" r="0.9" fill="currentColor"/></svg>`,
  shield: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 2.5L16.2 5V9.6C16.2 13.5 13.6 16.4 10 17.6C6.4 16.4 3.8 13.5 3.8 9.6V5L10 2.5Z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>`,
} as const;

const NAV_ITEMS: Array<{ id: SettingsSection; label: string }> = [
  { id: 'home', label: '主页' },
  { id: 'system', label: '系统' },
  { id: 'personalization', label: '个性化' },
  { id: 'storage', label: '存储' },
  { id: 'apps', label: '应用' },
  { id: 'accounts', label: '账户' },
];

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return '不可用';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export const settingsApp: WinAppModule = {
  mount(ctx: WinAppHostContext): WinAppLifecycle {
    const { container, shell } = ctx;
    const hostWindow = container.closest<HTMLElement>('.w11-window');
    const titlebar = hostWindow?.querySelector<HTMLElement>('.w11-win-titlebar');
    const originalTitle = titlebar?.querySelector<HTMLElement>('.w11-win-title');
    let titleContent: HTMLElement | null = null;
    const requestedPage = typeof ctx.launchArgs?.page === 'string' ? ctx.launchArgs.page : '';
    let section: SettingsSection =
      requestedPage === 'taskbar' || requestedPage === 'personalization'
        ? 'personalization'
        : requestedPage === 'system'
          ? 'system'
          : requestedPage === 'storage'
            ? 'storage'
            : requestedPage === 'apps'
              ? 'apps'
              : requestedPage === 'accounts'
                ? 'accounts'
                : 'home';
    let deviceName = shell.getMachineName() || 'WINONWEB-PC';
    let searchQuery = '';

    if (titlebar) {
      originalTitle?.style.setProperty('display', 'none');
      titleContent = document.createElement('div');
      titleContent.className = 'w11-settings-titlebar-content';
      titleContent.innerHTML = `
        <button type="button" class="w11-settings-back" data-settings-back aria-label="返回">${GLYPHS.back}</button>
        <span class="w11-settings-title">设置</span>
        <label class="w11-settings-search" aria-label="查找设置">
          <span class="w11-settings-search-icon">${UI_ICONS.searchSmall}</span>
          <input data-settings-search placeholder="查找设置" autocomplete="off" />
        </label>
      `;
      const controls = titlebar.querySelector('.w11-win-controls');
      titlebar.insertBefore(titleContent, controls);
    }

    function getActiveWallpaperPreviewStyle(): string {
      const wpId = shell.getWallpaperId();
      const theme = shell.getTheme();
      if (wpId === 'auto') {
        return `background: url('/win11/wallpapers/bloom-${theme}.webp') center/cover;`;
      }
      const preset = WALLPAPER_PRESETS.find((p) => p.id === wpId);
      if (preset) {
        return preset.kind === 'gradient'
          ? `background: ${preset.preview};`
          : `background: url('${preset.preview}') center/cover;`;
      }
      return `background: url('/win11/wallpapers/bloom-${theme}.webp') center/cover;`;
    }

    function renderNav(): string {
      const idx = Math.max(0, NAV_ITEMS.findIndex((i) => i.id === section));
      return `
        <div class="w11-settings-nav-wrap" style="--nav-idx:${idx}">
          <span class="w11-settings-nav-pill" aria-hidden="true"></span>
          ${NAV_ITEMS.map(
            (item) => `
            <button type="button" class="w11-settings-nav-item${section === item.id ? ' is-active' : ''}" data-settings-nav="${item.id}">
              <span class="w11-settings-nav-icon">${NAV_SVGS[item.id]}</span>
              <span>${esc(item.label)}</span>
            </button>
          `,
          ).join('')}
        </div>
      `;
    }

    function homeHtml(): string {
      const hw = shell.getVirtualHardware();
      const cores = hw.cpu.logicalCores || navigator.hardwareConcurrency || 4;
      const memText = hw.memory.realDeviceGb ? `${hw.memory.realDeviceGb} GB` : '浏览器受管内存';
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      const installedCount = shell.getInstalledApps().length;
      return `
        <h1>主页</h1>
        <div class="w11-settings-device-row">
          <div class="w11-settings-device-image" style="${getActiveWallpaperPreviewStyle()}"></div>
          <div class="w11-settings-device-copy">
            <strong>${esc(deviceName)}</strong>
            <span>WinOnWeb Browser OS · ${cores} 逻辑核心 · ${esc(memText)}</span>
            <button type="button" data-settings-rename>重命名设备</button>
          </div>
        </div>
        <div class="w11-settings-status-row">
          <button type="button" class="w11-settings-status-card" data-settings-nav="system">
            <span class="status-glyph">${online ? UI_ICONS.wifi : UI_ICONS.offlineGlyph}</span>
            <span><strong>网络状态</strong><small>${online ? '浏览器已联机' : '当前离线'}</small></span>
          </button>
          <button type="button" class="w11-settings-status-card" data-settings-nav="storage">
            <span class="status-glyph">${NAV_SVGS.storage}</span>
            <span><strong>OPFS 虚拟磁盘</strong><small>${formatBytes(hw.storage.probe?.usageBytes)} / ${formatBytes(hw.storage.probe?.quotaBytes)}</small></span>
          </button>
        </div>
        <section class="w11-settings-recommend-card">
          <header><h2>快速访问设置</h2><p>所有控制项均在当前浏览器 OS 实时生效</p></header>
          <button type="button" data-settings-nav="personalization"><span class="recommend-glyph">${GLYPHS.palette}</span><span>主题、壁纸、强调色与 Mica 材质</span><b>${GLYPHS.chevron}</b></button>
          <button type="button" data-settings-nav="system"><span class="recommend-glyph">${GLYPHS.display}</span><span>显示亮度、夜间护眼、声音与全屏</span><b>${GLYPHS.chevron}</b></button>
          <button type="button" data-settings-nav="storage"><span class="recommend-glyph">${GLYPHS.disk}</span><span>存储配额与本机目录 D 盘挂载</span><b>${GLYPHS.chevron}</b></button>
          <button type="button" data-settings-nav="apps"><span class="recommend-glyph">${NAV_SVGS.apps}</span><span>已安装的应用（${installedCount} 个）</span><b>${GLYPHS.chevron}</b></button>
        </section>
      `;
    }

    function systemHtml(): string {
      const brightness = shell.getBrightness();
      const nightLight = shell.getNightLight();
      const volume = shell.getVolume();
      const muted = shell.getMuted();
      const isFs = shell.isFullscreen();
      const magOpen = magnifierController.isOpen();
      const tkbOpen = touchKeyboardController.isOpen();
      return `
        <h1>系统</h1>
        <p class="w11-settings-section-description">显示滤镜、声音、全屏沉浸与辅助工具</p>
        <div class="w11-settings-section-cards">
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${GLYPHS.display}</span>
            <span class="w11-settings-card-copy"><strong>屏幕亮度</strong><small>当前亮度 ${brightness}%</small></span>
            <input type="range" class="w11-settings-range" min="10" max="100" value="${brightness}" data-set-brightness aria-label="屏幕亮度" />
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.brightness}</span>
            <span class="w11-settings-card-copy"><strong>夜间护眼滤镜</strong><small>启用暖色调柔光遮罩以减少夜间刺眼蓝光</small></span>
            <label class="w11-switch">
              <span>${nightLight ? '开' : '关'}</span>
              <input type="checkbox" role="switch" data-toggle-nightlight ${nightLight ? 'checked' : ''} aria-label="夜间护眼滤镜" />
            </label>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${muted ? UI_ICONS.volumeMute : GLYPHS.sound}</span>
            <span class="w11-settings-card-copy"><strong>系统音量</strong><small>${muted ? '已静音' : `当前音量 ${volume}%`}</small></span>
            <div class="w11-settings-inline-row">
              <input type="range" class="w11-settings-range" min="0" max="100" value="${volume}" data-set-volume aria-label="系统音量" />
              <button type="button" class="w11-ctrl-btn" data-action="toggle-mute">${muted ? '取消静音' : '静音'}</button>
            </div>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.fullscreenGlyph}</span>
            <span class="w11-settings-card-copy"><strong>全屏沉浸模式</strong><small>让当前浏览器设备完整铺满 WinOnWeb 桌面</small></span>
            <button type="button" class="w11-ctrl-btn${isFs ? ' is-accent' : ''}" data-action="toggle-fullscreen">${isFs ? '退出全屏' : '进入全屏'}</button>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.magnifierGlyph}</span>
            <span class="w11-settings-card-copy"><strong>内置辅助工具</strong><small>随时唤起放大镜或屏幕触摸键盘</small></span>
            <div class="w11-settings-inline-row">
              <button type="button" class="w11-ctrl-btn${magOpen ? ' is-accent' : ''}" data-action="toggle-magnifier">${magOpen ? '关闭放大镜' : '打开放大镜'}</button>
              <button type="button" class="w11-ctrl-btn${tkbOpen ? ' is-accent' : ''}" data-action="toggle-tkb">${tkbOpen ? '关闭屏幕键盘' : '屏幕键盘'}</button>
            </div>
          </div>
        </div>
      `;
    }

    function personalizationHtml(): string {
      const theme = shell.getTheme();
      const accentId = shell.getAccentColor();
      const micaEnabled = shell.getMicaEnabled();
      const wallpaperId = shell.getWallpaperId();
      const iconSize = shell.getIconSize();
      return `
        <h1>个性化</h1>
        <p class="w11-settings-section-description">实时定制 Mica 材质、动态强调色、壁纸与桌面外观</p>
        <div class="w11-settings-section-cards">
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.moon}</span>
            <span class="w11-settings-card-copy"><strong>色彩外观</strong><small>切换深色与浅色两套完整 Fluent 材质与阴影</small></span>
            <div class="w11-pill-group">
              <button type="button" class="w11-ctrl-btn${theme === 'dark' ? ' is-accent' : ''}" data-action="theme-dark">深色</button>
              <button type="button" class="w11-ctrl-btn${theme === 'light' ? ' is-accent' : ''}" data-action="theme-light">浅色</button>
            </div>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${GLYPHS.sparkle}</span>
            <span class="w11-settings-card-copy"><strong>Mica 与 Acrylic 光学材质</strong><small>激活窗口采样桌面壁纸色光，浮层叠加微噪点磨砂</small></span>
            <label class="w11-switch">
              <span>${micaEnabled ? '开' : '关'}</span>
              <input type="checkbox" role="switch" data-toggle-mica ${micaEnabled ? 'checked' : ''} aria-label="Mica 与 Acrylic 光学材质" />
            </label>
          </div>
          <div class="w11-settings-section-card is-block">
            <div class="w11-settings-block-head">
              <span class="w11-settings-card-ico">${GLYPHS.palette}</span>
              <span class="w11-settings-card-copy"><strong>系统强调色</strong><small>即时联动全系统按钮、指示条、滑块与选中高亮</small></span>
            </div>
            <div class="w11-accent-grid">
              ${ACCENT_PRESETS.map(
                (p) => `
                <button type="button" class="w11-accent-swatch${accentId === p.id ? ' is-active' : ''}" data-set-accent="${p.id}" title="${esc(p.label)}" aria-label="${esc(p.label)}">
                  <span style="background:${p.swatch}"></span>
                </button>
              `,
              ).join('')}
            </div>
          </div>
          <div class="w11-settings-section-card is-block">
            <div class="w11-settings-block-head">
              <span class="w11-settings-card-ico">${GLYPHS.display}</span>
              <span class="w11-settings-card-copy"><strong>桌面壁纸</strong><small>切换壁纸时自动重新采样生成对应的 Mica 窗口透色</small></span>
              <label class="w11-ctrl-btn w11-wp-upload-btn">
                浏览图片...
                <input type="file" accept="image/*" hidden data-upload-wallpaper />
              </label>
            </div>
            <div class="w11-wp-grid">
              ${WALLPAPER_PRESETS.map((wp) => {
                const bg = wp.kind === 'gradient' ? `background:${wp.preview}` : `background:url('${wp.preview}') center/cover`;
                return `
                  <button type="button" class="w11-wp-tile${wallpaperId === wp.id ? ' is-active' : ''}" data-set-wp="${wp.id}" title="${esc(wp.label)}">
                    <span class="w11-wp-thumb" style="${bg}"></span>
                    <small>${esc(wp.label)}</small>
                  </button>
                `;
              }).join('')}
            </div>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.view}</span>
            <span class="w11-settings-card-copy"><strong>桌面图标大小</strong><small>调整桌面网格尺寸与图标密度</small></span>
            <div class="w11-pill-group">
              <button type="button" class="w11-ctrl-btn${iconSize === 'large' ? ' is-accent' : ''}" data-action="icon-large">大</button>
              <button type="button" class="w11-ctrl-btn${iconSize === 'medium' ? ' is-accent' : ''}" data-action="icon-medium">中</button>
              <button type="button" class="w11-ctrl-btn${iconSize === 'small' ? ' is-accent' : ''}" data-action="icon-small">小</button>
            </div>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.refresh}</span>
            <span class="w11-settings-card-copy"><strong>重置桌面布局</strong><small>恢复默认图标位置、主题与任务栏固定项</small></span>
            <button type="button" class="w11-ctrl-btn" data-action="reset-layout">重置</button>
          </div>
        </div>
      `;
    }

    function storageHtml(): string {
      const hw = shell.getVirtualHardware();
      const vfs = shell.getVirtualStorage();
      const dState = vfs.getDriveDState();
      const usage = hw.storage.probe?.usageBytes ?? 0;
      const quota = hw.storage.probe?.quotaBytes ?? 0;
      const pct = quota > 0 ? Math.min(100, Math.max(1, (usage / quota) * 100)) : 0;
      return `
        <h1>存储</h1>
        <p class="w11-settings-section-description">浏览器 OPFS 虚拟系统盘与本机目录挂载管理</p>
        <div class="w11-settings-section-cards">
          <div class="w11-settings-section-card is-block">
            <div class="w11-settings-block-head">
              <span class="w11-settings-card-ico">${GLYPHS.disk}</span>
              <span class="w11-settings-card-copy"><strong>虚拟系统盘 (C:) · OPFS</strong><small>已用 ${formatBytes(usage)}，配额 ${formatBytes(quota)}</small></span>
              <button type="button" class="w11-ctrl-btn" data-action="refresh-storage">刷新配额</button>
            </div>
            <div class="w11-storage-bar"><div class="w11-storage-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${UI_ICONS.folder}</span>
            <span class="w11-settings-card-copy"><strong>本机数据盘 (D:)</strong><small>${dState.status === 'ready' ? `已挂载：${dState.displayName || '本机目录'}` : dState.status === 'needs-auth' ? '已记住目录，待授权访问' : '未挂载本机文件夹'}</small></span>
            <div class="w11-settings-inline-row">
              <button type="button" class="w11-ctrl-btn is-accent" data-action="mount-d">${dState.status === 'unmounted' ? '挂载本地目录...' : '更换目录...'}</button>
              ${dState.status !== 'unmounted' ? '<button type="button" class="w11-ctrl-btn" data-action="unmount-d">弹出</button>' : ''}
            </div>
          </div>
          <button type="button" class="w11-settings-section-card" data-open-app="storage-lab">
            <span class="w11-settings-card-ico">${NAV_SVGS.storage}</span>
            <span class="w11-settings-card-copy"><strong>打开存储扩容实验</strong><small>测试持久化申请、大块写入与文件系统基准</small></span>
            <b>${GLYPHS.chevron}</b>
          </button>
        </div>
      `;
    }

    function appsHtml(): string {
      const apps = shell.getInstalledApps();
      return `
        <h1>应用</h1>
        <p class="w11-settings-section-description">已安装的系统组件、内置工具与 .wow 扩展包（共 ${apps.length} 项）</p>
        <div class="w11-settings-section-cards">
          <button type="button" class="w11-settings-section-card" data-open-app="app-store">
            <span class="w11-settings-card-ico">${NAV_SVGS.apps}</span>
            <span class="w11-settings-card-copy"><strong>打开应用中心</strong><small>安装 .wow 应用包、管理 Capability 权限与文件关联</small></span>
            <b>${GLYPHS.chevron}</b>
          </button>
          ${apps
            .map(
              (app) => `
            <div class="w11-settings-section-card is-interactive">
              <span class="w11-settings-card-ico">${shell.renderAppIcon(app.iconKey, 24)}</span>
              <span class="w11-settings-card-copy">
                <strong>${esc(app.name)}</strong>
                <small>${esc(app.description)}</small>
              </span>
              <button type="button" class="w11-ctrl-btn" data-open-app="${esc(app.id)}">打开</button>
            </div>
          `,
            )
            .join('')}
        </div>
      `;
    }

    function accountsHtml(): string {
      const account = getAccountState();
      return `
        <h1>账户</h1>
        <p class="w11-settings-section-description">当前浏览器本地会话账户与初始化向导</p>
        <div class="w11-settings-section-cards">
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${NAV_SVGS.accounts}</span>
            <span class="w11-settings-card-copy"><strong>${esc(account.username)}</strong><small>本地账户 · ${account.hasPassword ? '已启用登录密码保护' : '无密码快速登录'}</small></span>
          </div>
          <div class="w11-settings-section-card is-interactive">
            <span class="w11-settings-card-ico">${GLYPHS.shield}</span>
            <span class="w11-settings-card-copy"><strong>重新运行 OOBE 初始化向导</strong><small>清除当前账户记录并在刷新后重新设置用户名与密码</small></span>
            <button type="button" class="w11-ctrl-btn" data-action="reset-oobe">重置向导</button>
          </div>
        </div>
      `;
    }

    function renderMainContent(): string {
      const q = searchQuery.trim().toLowerCase();
      if (q) {
        const allEntries: Array<{ sec: SettingsSection; title: string; sub: string }> = [
          { sec: 'personalization', title: '深色 / 浅色外观', sub: '个性化 · 色彩外观' },
          { sec: 'personalization', title: 'Mica 与 Acrylic 光学材质', sub: '个性化 · 透明与透色效果' },
          { sec: 'personalization', title: '系统强调色', sub: '个性化 · 动态主题色' },
          { sec: 'personalization', title: '桌面壁纸与自定义图片', sub: '个性化 · 背景' },
          { sec: 'personalization', title: '桌面图标大小', sub: '个性化 · 网格密度' },
          { sec: 'system', title: '屏幕亮度与夜间护眼', sub: '系统 · 显示' },
          { sec: 'system', title: '系统音量与静音', sub: '系统 · 声音' },
          { sec: 'system', title: '全屏沉浸模式', sub: '系统 · 全屏体验' },
          { sec: 'storage', title: 'OPFS 虚拟磁盘与 D 盘挂载', sub: '存储 · 存储管理' },
          { sec: 'apps', title: '已安装的应用与 .wow 包', sub: '应用 · 应用管理' },
          { sec: 'accounts', title: '本地账户与 OOBE 向导', sub: '账户 · 登录' },
        ];
        const hits = allEntries.filter((h) => h.title.toLowerCase().includes(q) || h.sub.toLowerCase().includes(q));
        return `
          <h1>搜索结果</h1>
          <div class="w11-settings-section-cards">
            ${
              hits.length > 0
                ? hits
                    .map(
                      (h) => `
                  <button type="button" class="w11-settings-section-card" data-settings-nav="${h.sec}">
                    <span class="w11-settings-card-ico">${NAV_SVGS[h.sec]}</span>
                    <span class="w11-settings-card-copy"><strong>${esc(h.title)}</strong><small>${esc(h.sub)}</small></span>
                    <b>${GLYPHS.chevron}</b>
                  </button>
                `,
                    )
                    .join('')
                : `<p class="w11-settings-section-description">未找到与“${esc(searchQuery)}”相关的设置项。</p>`
            }
          </div>
        `;
      }
      if (section === 'home') return homeHtml();
      if (section === 'system') return systemHtml();
      if (section === 'personalization') return personalizationHtml();
      if (section === 'storage') return storageHtml();
      if (section === 'apps') return appsHtml();
      return accountsHtml();
    }

    function render() {
      const theme = shell.getTheme();
      const account = getAccountState();
      container.innerHTML = `
        <div class="w11-settings-shell" data-settings-theme="${theme}">
          <aside class="w11-settings-sidebar">
            <button type="button" class="w11-settings-user-card" data-settings-nav="accounts">
              <span class="w11-settings-avatar"><i></i></span>
              <span><strong>${esc(account.username)}</strong><small>本地账户</small></span>
            </button>
            <nav>${renderNav()}</nav>
          </aside>
          <main class="w11-settings-main" data-settings-main>${renderMainContent()}</main>
        </div>
      `;
    }

    function onClick(event: Event) {
      const target = event.target as HTMLElement | null;
      const openAppBtn = target?.closest<HTMLElement>('[data-open-app]');
      if (openAppBtn?.dataset.openApp) {
        shell.openApp(openAppBtn.dataset.openApp);
        return;
      }
      const accentBtn = target?.closest<HTMLElement>('[data-set-accent]');
      if (accentBtn?.dataset.setAccent) {
        shell.setAccentColor(accentBtn.dataset.setAccent);
        render();
        return;
      }
      const wpBtn = target?.closest<HTMLElement>('[data-set-wp]');
      if (wpBtn?.dataset.setWp) {
        const id = wpBtn.dataset.setWp;
        const preset = WALLPAPER_PRESETS.find((p) => p.id === id);
        if (preset?.recommendedTheme) shell.setTheme(preset.recommendedTheme);
        shell.setWallpaper(id);
        render();
        return;
      }
      const navTarget = target?.closest<HTMLElement>('[data-settings-nav]');
      if (navTarget) {
        searchQuery = '';
        const sInput = titleContent?.querySelector<HTMLInputElement>('[data-settings-search]');
        if (sInput) sInput.value = '';
        section = (navTarget.dataset.settingsNav as SettingsSection) ?? 'home';
        render();
        return;
      }
      const action = target?.closest<HTMLElement>('[data-action]')?.dataset.action;
      if (action === 'theme-dark' || action === 'theme-light') {
        shell.setTheme(action.slice(6) as 'dark' | 'light');
      } else if (action?.startsWith('icon-')) {
        shell.setIconSize(action.slice(5) as DesktopIconSize);
      } else if (action === 'toggle-mute') {
        shell.setMuted(!shell.getMuted());
      } else if (action === 'toggle-fullscreen') {
        shell.toggleFullscreen();
        window.setTimeout(render, 120);
      } else if (action === 'toggle-magnifier') {
        magnifierController.toggle();
        render();
      } else if (action === 'toggle-tkb') {
        touchKeyboardController.toggle();
        render();
      } else if (action === 'reset-layout') {
        shell.resetDesktopLayout();
      } else if (action === 'refresh-storage') {
        void shell.refreshVirtualStorage().then(render);
      } else if (action === 'mount-d') {
        void shell.getVirtualStorage().mountDriveD().then(render);
      } else if (action === 'unmount-d') {
        void shell.getVirtualStorage().unmountDriveD().then(render);
      } else if (action === 'reset-oobe') {
        resetAccountOobe();
        void shell.showNotification({ title: 'OOBE 向导已重置', body: '刷新页面后将重新进入初始化向导。' }).catch(() => {});
        render();
      } else if (target?.closest('[data-settings-back]')) {
        section = 'home';
        render();
      } else if (target?.closest('[data-settings-rename]')) {
        const next = window.prompt('重命名设备', deviceName);
        if (next?.trim()) {
          deviceName = next.trim();
          render();
        }
      }
    }

    function onInput(event: Event) {
      const target = event.target as HTMLInputElement | null;
      if (!target) return;
      if (target.matches('[data-settings-search]')) {
        searchQuery = target.value;
        const mainEl = container.querySelector<HTMLElement>('[data-settings-main]');
        if (mainEl) mainEl.innerHTML = renderMainContent();
      } else if (target.matches('[data-set-brightness]')) {
        shell.setBrightness(Number(target.value));
        const sub = target.closest('.w11-settings-section-card')?.querySelector('small');
        if (sub) sub.textContent = `当前亮度 ${target.value}%`;
      } else if (target.matches('[data-set-volume]')) {
        shell.setVolume(Number(target.value));
        const sub = target.closest('.w11-settings-section-card')?.querySelector('small');
        if (sub) sub.textContent = `当前音量 ${target.value}%`;
      }
    }

    function onChange(event: Event) {
      const target = event.target as HTMLInputElement | null;
      if (!target) return;
      if (target.matches('[data-toggle-nightlight]')) {
        shell.setNightLight(target.checked);
      } else if (target.matches('[data-toggle-mica]')) {
        shell.setMicaEnabled(target.checked);
      } else if (target.matches('[data-upload-wallpaper]')) {
        const file = target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            shell.setWallpaper('custom', reader.result);
            render();
          }
        };
        reader.readAsDataURL(file);
      }
    }

    const unsubAccount = subscribeAccount(() => render());
    container.addEventListener('click', onClick);
    container.addEventListener('input', onInput);
    container.addEventListener('change', onChange);
    titleContent?.addEventListener('click', onClick);
    titleContent?.addEventListener('input', onInput);
    render();

    return {
      onMessage(channel, page) {
        if (channel === 'navigate' && typeof page === 'string') {
          if (page === 'taskbar' || page === 'personalization') section = 'personalization';
          else if (page === 'system' || page === 'storage' || page === 'apps' || page === 'accounts' || page === 'home') {
            section = page;
          }
          render();
        }
      },
      onThemeChange: render,
      onShellPrefsChange: render,
      destroy: () => {
        unsubAccount();
        container.removeEventListener('click', onClick);
        container.removeEventListener('input', onInput);
        container.removeEventListener('change', onChange);
        titleContent?.removeEventListener('click', onClick);
        titleContent?.removeEventListener('input', onInput);
        titleContent?.remove();
        if (originalTitle) originalTitle.style.removeProperty('display');
      },
    };
  },
};
