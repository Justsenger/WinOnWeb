import { getAppIconSvg, UI_ICONS } from './icons';
import { getManifestById } from './registry';
import type { createContextMenu } from './context-menu';
import type { DesktopContext } from './desktop-context';

export function createTaskbar(
  context: DesktopContext,
  { closeContextMenu, openContextMenu }: ReturnType<typeof createContextMenu>,
) {
  const {
    store,
    taskbarEl,
    taskbarAppsEl,
    startSearchEl,
    clockTimeEl,
    clockDateEl,
    imeBtnEl,
    sendToInstance,
    getViewport,
    launchShellItem,
    escapeHtml,
    root,
  } = context;

  // Real browser battery detection (hide battery on desktop PCs without a physical battery)
  let realBatteryLevel: number | null = null;
  let realBatteryCharging = false;
  const navWithBattery = typeof navigator !== 'undefined'
    ? (navigator as Navigator & {
        getBattery?: () => Promise<{
          level: number;
          charging: boolean;
          chargingTime: number;
          dischargingTime: number;
          addEventListener?: (t: string, fn: () => void) => void;
        }>;
      })
    : null;
  if (navWithBattery?.getBattery) {
    void navWithBattery.getBattery().then((bat) => {
      const syncBat = () => {
        // Desktop browsers with no battery always report level===1, charging===true,
        // chargingTime===0, dischargingTime===Infinity. Hide battery UI on desktops just like real Win11!
        const isDesktopNoBattery =
          bat.charging &&
          bat.level >= 1 &&
          bat.chargingTime === 0 &&
          !Number.isFinite(bat.dischargingTime);
        if (isDesktopNoBattery) {
          realBatteryLevel = null;
          realBatteryCharging = false;
        } else {
          realBatteryLevel = Math.round(bat.level * 100);
          realBatteryCharging = Boolean(bat.charging);
        }
        syncTrayTelemetry();
      };
      syncBat();
      bat.addEventListener?.('levelchange', syncBat);
      bat.addEventListener?.('chargingchange', syncBat);
    }).catch(() => {});
  }

  function syncTrayTelemetry() {
    const netIco = taskbarEl.querySelector<HTMLElement>('[data-tray-net-ico]');
    if (netIco) {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      netIco.innerHTML = online ? UI_ICONS.wifi : UI_ICONS.offlineGlyph;
      netIco.title = online ? '已联机' : '离线';
    }
    const volIco = taskbarEl.querySelector<HTMLElement>('[data-tray-vol-ico]');
    if (volIco) {
      const muted = store.state.muted || store.state.volume === 0;
      if (muted) {
        volIco.innerHTML = UI_ICONS.volumeMute;
      } else if (store.state.volume <= 33) {
        volIco.innerHTML = UI_ICONS.volume1;
      } else if (store.state.volume <= 66) {
        volIco.innerHTML = UI_ICONS.volume2;
      } else {
        volIco.innerHTML = UI_ICONS.volume;
      }
    }
    const batWrap = taskbarEl.querySelector<HTMLElement>('[data-tray-bat-wrap]');
    const qsBatWrap = root.querySelector<HTMLElement>('.w11-qs-battery');
    const qsBat = root.querySelector<HTMLElement>('[data-qs-battery-text]');
    const qsBatIco = root.querySelector<HTMLElement>('[data-qs-battery-ico]');
    if (batWrap) {
      batWrap.hidden = realBatteryLevel === null;
      if (realBatteryLevel !== null) {
        batWrap.innerHTML = realBatteryCharging ? UI_ICONS.batteryCharging : UI_ICONS.battery;
      }
    }
    if (qsBatWrap && qsBat && qsBatIco) {
      if (realBatteryLevel !== null) {
        qsBatWrap.hidden = false;
        qsBatIco.innerHTML = realBatteryCharging ? UI_ICONS.batteryCharging : UI_ICONS.battery;
        qsBat.textContent = `${realBatteryLevel}%`;
      } else {
        qsBatWrap.hidden = true;
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', syncTrayTelemetry);
    window.addEventListener('offline', syncTrayTelemetry);
  }

  // Taskbar Hover Window Preview Card (100% real live open-window preview)
  const previewEl = document.createElement('div');
  previewEl.className = 'w11-tb-preview';
  previewEl.hidden = true;
  root.appendChild(previewEl);

  let previewHideTimer = 0;
  let previewAppId: string | null = null;

  function hidePreview() {
    previewAppId = null;
    previewEl.classList.remove('is-open');
    previewEl.hidden = true;
  }

  function scheduleHidePreview() {
    window.clearTimeout(previewHideTimer);
    previewHideTimer = window.setTimeout(hidePreview, 180);
  }

  function showPreviewForApp(appId: string, anchorBtn: HTMLElement) {
    const wins = store.state.windows.filter((w) => w.appId === appId);
    if (wins.length === 0) {
      hidePreview();
      return;
    }
    window.clearTimeout(previewHideTimer);
    previewAppId = appId;
    const manifest = getManifestById(appId);
    previewEl.innerHTML = wins
      .map((w) => {
        const isActive = !w.minimized && store.state.activeWid === w.wid;
        return `
          <div class="w11-tb-preview-card${isActive ? ' is-active' : ''}" data-preview-wid="${w.wid}">
            <div class="w11-tb-preview-head">
              <span class="w11-tb-preview-ico">${getAppIconSvg(w.iconKey, 14)}</span>
              <span class="w11-tb-preview-title">${escapeHtml(w.title || manifest?.name || appId)}</span>
              <button type="button" class="w11-tb-preview-close" data-preview-close="${w.wid}" aria-label="关闭窗口">${UI_ICONS.close}</button>
            </div>
            <div class="w11-tb-preview-thumb">
              <div class="w11-tb-preview-chrome"><span></span><span></span><span></span></div>
              <div class="w11-tb-preview-icon-hero">${getAppIconSvg(w.iconKey, 34)}</div>
              <div class="w11-tb-preview-meta">${w.minimized ? '已最小化' : `${Math.round(w.width)} × ${Math.round(w.height)}`}</div>
            </div>
          </div>
        `;
      })
      .join('');

    previewEl.hidden = false;
    const shellRect = root.getBoundingClientRect();
    const btnRect = anchorBtn.getBoundingClientRect();
    const scaleX = root.offsetWidth > 0 ? shellRect.width / root.offsetWidth : 1;
    const centerX = (btnRect.left + btnRect.width / 2 - shellRect.left) / (scaleX || 1);
    const cardW = previewEl.offsetWidth || 210;
    const vw = getViewport().width;
    const clampedLeft = Math.max(12, Math.min(vw - cardW - 12, centerX - cardW / 2));
    previewEl.style.left = `${clampedLeft}px`;
    requestAnimationFrame(() => previewEl.classList.add('is-open'));
  }

  previewEl.addEventListener('pointerenter', () => window.clearTimeout(previewHideTimer));
  previewEl.addEventListener('pointerleave', scheduleHidePreview);
  previewEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const closeBtn = target.closest<HTMLElement>('[data-preview-close]');
    if (closeBtn) {
      e.stopPropagation();
      store.closeWindow(Number(closeBtn.dataset.previewClose));
      hidePreview();
      return;
    }
    const card = target.closest<HTMLElement>('[data-preview-wid]');
    if (card) {
      const wid = Number(card.dataset.previewWid);
      const win = store.state.windows.find((w) => w.wid === wid);
      if (win) {
        win.minimized = false;
        store.focusWindow(wid);
      }
      hidePreview();
    }
  });

  function renderTaskbar() {
    const startBtn = taskbarEl.querySelector<HTMLElement>('[data-taskbar-start]');
    startBtn?.classList.toggle('is-active', store.state.activeFlyout === 'start');

    const trayQuickBtn = taskbarEl.querySelector<HTMLElement>('[data-taskbar-quick]');
    trayQuickBtn?.classList.toggle('is-active', store.state.activeFlyout === 'quickSettings');

    const clockBtn = taskbarEl.querySelector<HTMLElement>('[data-taskbar-clock]');
    clockBtn?.classList.toggle('is-active', store.state.activeFlyout === 'calendar');

    const overflowBtn = taskbarEl.querySelector<HTMLElement>('[data-taskbar-overflow]');
    const hasOverflowItems = context.trayOverflowEl.children.length > 0;
    if (overflowBtn) {
      overflowBtn.hidden = !hasOverflowItems;
      overflowBtn.classList.toggle('is-active', hasOverflowItems && store.state.activeFlyout === 'trayOverflow');
    }

    imeBtnEl.textContent = store.state.imeMode;
    syncTrayTelemetry();

    // 100% honest Browser-OS taskbar: pinned real apps + any currently open apps (zero dead placeholders)
    const orderedIds: string[] = [];
    for (const id of ['explorer', 'browser', 'app-store', 'task-manager', ...store.state.pinnedTaskbarIds]) {
      if (!orderedIds.includes(id) && getManifestById(id)) orderedIds.push(id);
    }
    store.state.windows.forEach((win) => {
      if (!orderedIds.includes(win.appId)) orderedIds.push(win.appId);
    });

    taskbarAppsEl.innerHTML = '';
    orderedIds.forEach((appId) => {
      const manifest = getManifestById(appId);
      if (!manifest) return;
      const win = store.state.windows.find((w) => w.appId === appId);
      const isOpen = Boolean(win);
      const isFocused = Boolean(win && !win.minimized && store.state.activeWid === win.wid);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `w11-tb-item${isOpen ? ' is-open' : ''}${isFocused ? ' is-focused' : ''}`;
      btn.dataset.tbApp = appId;
      btn.title = manifest.name;
      btn.innerHTML = `
        <span class="w11-tb-glyph">${getAppIconSvg(manifest.iconKey, 24)}</span>
        <span class="w11-tb-indicator"></span>
      `;
      if (isOpen) {
        btn.addEventListener('pointerenter', () => showPreviewForApp(appId, btn));
        btn.addEventListener('pointerleave', scheduleHidePreview);
      }
      taskbarAppsEl.appendChild(btn);
    });

    if (previewAppId && !store.state.windows.some((w) => w.appId === previewAppId)) {
      hidePreview();
    }
  }

  const LOCK_DAYS_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function updateClock() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    clockTimeEl.textContent = `${hh}:${mm}`;
    clockDateEl.textContent = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;

    const lockTimeEl = root.querySelector<HTMLElement>('[data-lock-time]');
    const lockDateEl = root.querySelector<HTMLElement>('[data-lock-date]');
    if (lockTimeEl) lockTimeEl.textContent = `${now.getHours()}:${mm}`;
    if (lockDateEl)
      lockDateEl.textContent = `${now.getMonth() + 1}月${now.getDate()}日, ${LOCK_DAYS_ZH[now.getDay()]}`;
  }

  taskbarEl.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if ((e.target as HTMLElement).closest('button, .w11-taskbar-tray')) return;
    openContextMenu(
      e.clientX,
      e.clientY,
      [
        {
          label: '任务管理器',
          icon: '<i class="w11-menu-task-manager"></i>',
          onSelect: () => launchShellItem('task-manager'),
        },
        { type: 'divider' },
        {
          label: '个性化设置',
          icon: '<i class="w11-menu-taskbar-settings"></i>',
          onSelect: () => {
            const wid = launchShellItem('settings', { page: 'personalization' });
            const view = store.state.windows.find((w) => w.wid === wid);
            if (view) sendToInstance(view.instanceId, 'navigate', 'personalization');
          },
        },
      ],
      'taskbar',
    );
  });

  taskbarEl.addEventListener('click', (e) => {
    closeContextMenu();
    hidePreview();
    const target = e.target as HTMLElement;

    if (target.closest('[data-taskbar-start]')) {
      store.setActiveFlyout('start');
      return;
    }
    if (target.closest('[data-taskbar-search]')) {
      store.state.activeFlyout = 'start';
      store.notify();
      window.setTimeout(() => startSearchEl.focus(), 30);
      return;
    }
    if (target.closest('[data-taskbar-quick]')) {
      store.setActiveFlyout('quickSettings');
      return;
    }
    if (target.closest('[data-taskbar-clock]')) {
      store.setActiveFlyout('calendar');
      return;
    }
    if (target.closest('[data-taskbar-overflow]')) {
      store.setActiveFlyout('trayOverflow');
      return;
    }
    if (target.closest('[data-ime-btn]')) {
      store.toggleIme();
      return;
    }
    if (target.closest('[data-show-desktop]')) {
      store.toggleShowDesktop();
      return;
    }
    const tbApp = target.closest<HTMLElement>('[data-tb-app]');
    if (tbApp?.dataset.tbApp) {
      const manifest = getManifestById(tbApp.dataset.tbApp);
      if (manifest?.runtime === 'command') {
        launchShellItem(manifest.id);
      } else {
        store.toggleTaskbarApp(tbApp.dataset.tbApp, getViewport());
      }
    }
  });

  return { renderTaskbar, updateClock };
}
