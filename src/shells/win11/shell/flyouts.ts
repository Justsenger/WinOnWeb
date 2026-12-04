import { isHostFullscreen } from '../../../wow/hal/platform';
import { magnifierController } from '../apps/magnifier-app';
import { getAppIconSvg, UI_ICONS } from './icons';
import { getAppRegistry } from './registry';
import type { createLockScreen } from './lock-screen';
import type { DesktopContext } from './desktop-context';

const LUNAR_DAYS = [
  '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const LUNAR_MONTH_MAP: Record<string, string> = {
  一月: '正月',
  十一月: '冬月',
  十二月: '腊月',
};

let lunarFormatter: Intl.DateTimeFormat | null = null;
try {
  lunarFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' });
} catch {
  lunarFormatter = null;
}

function getLunarInfo(date: Date): { full: string; cell: string } {
  if (!lunarFormatter) return { full: '', cell: '' };
  try {
    const parts = lunarFormatter.formatToParts(date);
    const rawMonth = parts.find((p) => p.type === 'month')?.value ?? '';
    const monthLabel = LUNAR_MONTH_MAP[rawMonth] ?? rawMonth;
    const dayNum = Number(parts.find((p) => p.type === 'day')?.value ?? 0);
    const dayLabel = LUNAR_DAYS[dayNum] ?? (dayNum ? String(dayNum) : '');
    const full = `${rawMonth}${dayLabel}`;
    const cell = dayNum === 1 ? monthLabel : dayLabel;
    return { full, cell };
  } catch {
    return { full: '', cell: '' };
  }
}

function formatDateKey(y: number, m: number, d: number): string {
  return `${y}-${m + 1}-${d}`;
}

export function createFlyouts(context: DesktopContext, lockController: ReturnType<typeof createLockScreen>) {
  const {
    store,
    startMenuEl,
    startSearchEl,
    startGridEl,
    quickSettingsEl,
    calendarFlyoutEl,
    trayOverflowEl,
    notificationLog,
    clearNotifications,
    showDesktopToast,
    toggleDesktopFullscreen,
    escapeHtml,
    getViewport,
    launchShellItem,
    sendToInstance,
  } = context;

  let searchQuery = '';
  let showAllApps = false;
  let calMonthOffset = 0;
  let calViewMode: 'days' | 'months' | 'years' = 'days';
  let calCollapsed = false;
  let selectedDateKey: string | null = null;
  let dndEnabled = false;

  // Real Focus Timer state (matches Win11 Calendar Focus footer)
  let focusMinutes = 30;
  let focusRemainingSec = 0;
  let focusTimerId: number | null = null;

  function stopFocusTimer(notifyDone = false) {
    if (focusTimerId !== null) {
      window.clearInterval(focusTimerId);
      focusTimerId = null;
    }
    focusRemainingSec = 0;
    if (notifyDone) {
      showDesktopToast('时钟', '专注时段已完成', `已完成 ${focusMinutes} 分钟专注计时`);
    }
    if (store.state.activeFlyout === 'calendar') renderCalendarFlyout();
  }

  function startFocusTimer() {
    if (focusTimerId !== null) {
      stopFocusTimer(false);
      return;
    }
    focusRemainingSec = focusMinutes * 60;
    focusTimerId = window.setInterval(() => {
      focusRemainingSec -= 1;
      if (focusRemainingSec <= 0) {
        stopFocusTimer(true);
        return;
      }
      if (store.state.activeFlyout === 'calendar') {
        const label = calendarFlyoutEl.querySelector<HTMLElement>('[data-focus-display]');
        if (label) {
          const mm = String(Math.floor(focusRemainingSec / 60)).padStart(2, '0');
          const ss = String(focusRemainingSec % 60).padStart(2, '0');
          label.textContent = `${mm}:${ss}`;
        }
      }
    }, 1000);
    renderCalendarFlyout();
  }

  function renderStartMenu() {
    const open = store.state.activeFlyout === 'start';
    startMenuEl.classList.toggle('is-open', open);
    if (!open) {
      showAllApps = false;
      const pm = startMenuEl.querySelector<HTMLElement>('[data-start-power-menu]');
      const um = startMenuEl.querySelector<HTMLElement>('[data-start-user-menu]');
      if (pm) pm.hidden = true;
      if (um) um.hidden = true;
    }

    const q = searchQuery.trim().toLowerCase();
    const allApps = getAppRegistry();
    const list = allApps.filter((app) => {
      if (q) {
        return (
          app.name.toLowerCase().includes(q) ||
          app.id.toLowerCase().includes(q) ||
          app.description.toLowerCase().includes(q)
        );
      }
      return showAllApps ? true : app.pinnedToStart !== false;
    });

    const titleEl = startMenuEl.querySelector<HTMLElement>('[data-start-section-title]');
    const allBtn = startMenuEl.querySelector<HTMLButtonElement>('[data-start-all-toggle]');
    if (titleEl) {
      titleEl.textContent = q ? '搜索结果' : showAllApps ? '所有应用' : '已固定';
    }
    if (allBtn) {
      allBtn.hidden = Boolean(q);
      allBtn.innerHTML = showAllApps
        ? '<span aria-hidden="true">‹</span><span>返回</span>'
        : '<span>所有应用</span><span aria-hidden="true">›</span>';
    }

    startGridEl.innerHTML = '';
    startGridEl.classList.toggle('is-all-list', !q && showAllApps);
    if (list.length === 0) {
      startGridEl.innerHTML = `<div class="w11-start-empty">未找到匹配的应用</div>`;
    } else {
      list.forEach((app) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = !q && showAllApps ? 'w11-start-list-item' : 'w11-start-item';
        btn.dataset.launchApp = app.id;
        const iconEl = document.createElement('span');
        iconEl.className = 'w11-start-item__icon';
        iconEl.innerHTML = getAppIconSvg(app.iconKey, !q && showAllApps ? 24 : 32);
        const nameEl = document.createElement('span');
        nameEl.className = 'w11-start-item__name';
        nameEl.textContent = app.name;
        btn.append(iconEl, nameEl);
        startGridEl.appendChild(btn);
      });
    }

    const recSection = startMenuEl.querySelector<HTMLElement>('[data-start-recommended-section]');
    const recGrid = startMenuEl.querySelector<HTMLElement>('[data-start-recommended]');
    if (recSection && recGrid) {
      const hideRec = Boolean(q) || showAllApps;
      recSection.hidden = hideRec;
      if (!hideRec) {
        const recentHistory = store.getAppUsageHistory().apps;
        const fallbackIds = ['explorer', 'settings', 'notepad', 'browser', 'app-store', 'task-manager'];
        const recItems: Array<{ id: string; name: string; iconKey: string; sub: string }> = [];
        const seen = new Set<string>();
        for (const item of [...recentHistory].reverse()) {
          if (seen.has(item.id) || recItems.length >= 6) break;
          seen.add(item.id);
          const live = allApps.find((a) => a.id === item.id);
          recItems.push({
            id: item.id,
            name: live?.name ?? item.name,
            iconKey: live?.iconKey ?? item.iconKey,
            sub: '最近使用',
          });
        }
        for (const fid of fallbackIds) {
          if (recItems.length >= 6) break;
          if (seen.has(fid)) continue;
          const app = allApps.find((a) => a.id === fid);
          if (!app) continue;
          seen.add(fid);
          recItems.push({
            id: app.id,
            name: app.name,
            iconKey: app.iconKey,
            sub: app.category === 'system' ? '系统核心' : '常用工具',
          });
        }
        recGrid.innerHTML = '';
        recItems.forEach((item) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'w11-start-rec-item';
          btn.dataset.launchApp = item.id;
          const ico = document.createElement('span');
          ico.className = 'w11-start-rec-item__icon';
          ico.innerHTML = getAppIconSvg(item.iconKey, 28);
          const meta = document.createElement('span');
          meta.className = 'w11-start-rec-item__meta';
          const title = document.createElement('strong');
          title.textContent = item.name;
          const sub = document.createElement('small');
          sub.textContent = item.sub;
          meta.append(title, sub);
          btn.append(ico, meta);
          recGrid.appendChild(btn);
        });
      }
    }
  }

  function renderQuickSettings() {
    const open = store.state.activeFlyout === 'quickSettings';
    quickSettingsEl.classList.toggle('is-open', open);

    // 100% real working Browser-OS toggles
    const toggleMap: Record<string, boolean> = {
      theme: store.state.theme === 'dark',
      nightLight: store.state.toggles.nightLight,
      fullscreen: isHostFullscreen(),
      mica: store.state.micaEnabled,
      mute: store.state.muted || store.state.volume === 0,
      magnifier: magnifierController.isOpen(),
    };

    quickSettingsEl.querySelectorAll<HTMLElement>('[data-qs-toggle]').forEach((el) => {
      const key = el.dataset.qsToggle ?? '';
      el.classList.toggle('is-active', Boolean(toggleMap[key]));
    });

    const brightInput = quickSettingsEl.querySelector<HTMLInputElement>('[data-qs-brightness]');
    if (brightInput) {
      brightInput.value = String(store.state.brightness);
      const pct = ((store.state.brightness - 10) / 90) * 100;
      brightInput.style.setProperty('--track-pct', `${pct}%`);
    }
    const volInput = quickSettingsEl.querySelector<HTMLInputElement>('[data-qs-volume]');
    if (volInput) {
      const effectiveVol = store.state.muted ? 0 : store.state.volume;
      volInput.value = String(effectiveVol);
      volInput.style.setProperty('--track-pct', `${effectiveVol}%`);
    }
    const volBtn = quickSettingsEl.querySelector<HTMLElement>('[data-qs-vol-mute-btn]');
    if (volBtn) {
      const muted = store.state.muted || store.state.volume === 0;
      if (muted) {
        volBtn.innerHTML = UI_ICONS.volumeMute;
      } else if (store.state.volume <= 33) {
        volBtn.innerHTML = UI_ICONS.volume1;
      } else if (store.state.volume <= 66) {
        volBtn.innerHTML = UI_ICONS.volume2;
      } else {
        volBtn.innerHTML = UI_ICONS.volume;
      }
    }
  }

  function renderCalendarFlyout() {
    const open = store.state.activeFlyout === 'calendar';
    calendarFlyoutEl.classList.toggle('is-open', open);
    if (!open) {
      calMonthOffset = 0;
      calViewMode = 'days';
      return;
    }

    const now = new Date();
    const viewDate = new Date(now.getFullYear(), now.getMonth() + calMonthOffset, 1);
    const year = viewDate.getFullYear();
    const month = viewDate.getMonth();
    const todayKey = formatDateKey(now.getFullYear(), now.getMonth(), now.getDate());
    const todayLunar = getLunarInfo(now);

    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDate = new Date(year, month, 0);
    const prevYear = prevMonthDate.getFullYear();
    const prevMonth = prevMonthDate.getMonth();
    const daysInPrev = prevMonthDate.getDate();
    const nextMonthDate = new Date(year, month + 1, 1);
    const nextYear = nextMonthDate.getFullYear();
    const nextMonth = nextMonthDate.getMonth();

    const makeCell = (cy: number, cm: number, cd: number, muted: boolean) => {
      const key = formatDateKey(cy, cm, cd);
      const isToday = key === todayKey;
      const isSelected = !isToday && selectedDateKey === key;
      const lunar = getLunarInfo(new Date(cy, cm, cd)).cell;
      const cls = [
        'w11-cal-day',
        muted ? 'is-muted' : '',
        isToday ? 'is-today' : '',
        isSelected ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<button type="button" class="${cls}" data-cal-day="${key}"><span class="w11-cal-day__num">${cd}</span>${lunar ? `<span class="w11-cal-day__lunar">${lunar}</span>` : ''}</button>`;
    };

    const cells: string[] = [];
    for (let i = firstWeekday - 1; i >= 0; i -= 1) {
      cells.push(makeCell(prevYear, prevMonth, daysInPrev - i, true));
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(makeCell(year, month, d, false));
    }
    let nextD = 1;
    while (cells.length < 42) {
      cells.push(makeCell(nextYear, nextMonth, nextD, true));
      nextD += 1;
    }

    const weekdayNames = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    const notifHtml =
      notificationLog.length > 0
        ? notificationLog
            .map(
              (n) => `
          <div class="w11-nc-item">
            <div class="w11-nc-item-head">
              <span>${escapeHtml(n.source)}</span>
              <time>${escapeHtml(n.time)}</time>
            </div>
            <strong>${escapeHtml(n.title)}</strong>
            ${n.body ? `<p>${escapeHtml(n.body)}</p>` : ''}
          </div>
        `,
            )
            .join('')
        : `<div class="w11-nc-empty">${dndEnabled ? '已开启勿扰模式' : '没有新通知'}</div>`;

    const isFocusing = focusTimerId !== null;
    const focusDisplay = isFocusing
      ? `${String(Math.floor(focusRemainingSec / 60)).padStart(2, '0')}:${String(focusRemainingSec % 60).padStart(2, '0')}`
      : `<strong>${focusMinutes}</strong> 分钟`;

    const decadeStart = Math.floor(year / 10) * 10;
    const calHeadingLabel =
      calViewMode === 'days'
        ? `${year}年${month + 1}月`
        : calViewMode === 'months'
          ? `${year}年`
          : `${decadeStart} - ${decadeStart + 9}`;

    let calBodyContentHtml = '';
    if (calViewMode === 'days') {
      calBodyContentHtml = `
        <div class="w11-cal-weekdays">
          <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
        </div>
        <div class="w11-cal-grid">${cells.join('')}</div>
      `;
    } else if (calViewMode === 'months') {
      const mCells: string[] = [];
      for (let m = 0; m < 16; m += 1) {
        const isNextYr = m >= 12;
        const targetY = isNextYr ? year + 1 : year;
        const targetM = m % 12;
        const isCurrent = targetY === now.getFullYear() && targetM === now.getMonth();
        mCells.push(
          `<button type="button" class="w11-cal-zoom-cell${isNextYr ? ' is-muted' : ''}${isCurrent ? ' is-today' : ''}" data-cal-pick-month="${targetY}-${targetM}">${targetM + 1}月</button>`,
        );
      }
      calBodyContentHtml = `<div class="w11-cal-zoom-grid">${mCells.join('')}</div>`;
    } else {
      const yCells: string[] = [];
      for (let y = decadeStart - 1; y < decadeStart + 15; y += 1) {
        const isOut = y < decadeStart || y > decadeStart + 9;
        const isCurrent = y === now.getFullYear();
        yCells.push(
          `<button type="button" class="w11-cal-zoom-cell${isOut ? ' is-muted' : ''}${isCurrent ? ' is-today' : ''}" data-cal-pick-year="${y}">${y}</button>`,
        );
      }
      calBodyContentHtml = `<div class="w11-cal-zoom-grid">${yCells.join('')}</div>`;
    }

    calendarFlyoutEl.innerHTML = `
      <div class="w11-nc-card-shell">
        <div class="w11-nc-head">
          <span class="w11-nc-title">通知</span>
          <div class="w11-nc-actions">
            ${notificationLog.length > 0 ? '<button type="button" class="w11-nc-clear" data-nc-clear>全部清除</button>' : ''}
            <button type="button" class="w11-cal-sq-btn is-sm${dndEnabled ? ' is-active' : ''}" data-nc-dnd title="${dndEnabled ? '关闭勿扰' : '勿扰模式'}" aria-label="勿扰模式">${UI_ICONS.dnd}</button>
          </div>
        </div>
        <div class="w11-nc-list">${notifHtml}</div>
      </div>
      <div class="w11-cal-card-shell${calCollapsed ? ' is-collapsed' : ''}">
        <div class="w11-cal-top">
          <button type="button" class="w11-cal-top-dates" data-cal-jump-today title="返回今天">
            <span class="w11-cal-today">${now.getMonth() + 1}月${now.getDate()}日, ${weekdayNames[now.getDay()]}</span>
            ${todayLunar.full ? `<span class="w11-cal-lunar-full">${todayLunar.full}</span>` : ''}
          </button>
          <button type="button" class="w11-cal-sq-btn" data-cal-collapse title="${calCollapsed ? '展开日历' : '折叠日历'}" aria-label="${calCollapsed ? '展开日历' : '折叠日历'}">${calCollapsed ? UI_ICONS.chevronUp : UI_ICONS.chevronDown}</button>
        </div>
        ${
          calCollapsed
            ? ''
            : `
          <div class="w11-cal-body" data-cal-body>
            <div class="w11-cal-month-bar">
              <button type="button" class="w11-cal-month" data-cal-zoom-out ${calViewMode === 'years' ? 'disabled' : ''}>${calHeadingLabel}</button>
              <div class="w11-cal-nav">
                <button type="button" class="w11-cal-nav-btn" data-cal-prev title="${calViewMode === 'days' ? '上个月' : calViewMode === 'months' ? '上一年' : '上一个十年'}" aria-label="向上翻页">${UI_ICONS.caretUp}</button>
                <button type="button" class="w11-cal-nav-btn" data-cal-next title="${calViewMode === 'days' ? '下个月' : calViewMode === 'months' ? '下一年' : '下一个十年'}" aria-label="向下翻页">${UI_ICONS.caretDown}</button>
              </div>
            </div>
            ${calBodyContentHtml}
          </div>
        `
        }
        <div class="w11-cal-focus">
          <div class="w11-cal-focus-stepper">
            <button type="button" class="w11-cal-sq-btn" data-focus-dec ${isFocusing || focusMinutes <= 15 ? 'disabled' : ''} aria-label="减少专注时长">${UI_ICONS.minus}</button>
            <span class="w11-cal-focus-mins" data-focus-display>${focusDisplay}</span>
            <button type="button" class="w11-cal-sq-btn" data-focus-inc ${isFocusing || focusMinutes >= 120 ? 'disabled' : ''} aria-label="增加专注时长">${UI_ICONS.plus}</button>
          </div>
          <button type="button" class="w11-cal-focus-btn${isFocusing ? ' is-running' : ''}" data-focus-toggle>
            <span class="w11-cal-focus-btn__ico">${isFocusing ? UI_ICONS.pause : UI_ICONS.play}</span>
            <span>${isFocusing ? '结束专注' : '开始专注'}</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderTrayOverflow() {
    const hasItems = trayOverflowEl.children.length > 0;
    trayOverflowEl.classList.toggle('is-open', hasItems && store.state.activeFlyout === 'trayOverflow');
  }

  startSearchEl.addEventListener('input', () => {
    searchQuery = startSearchEl.value;
    renderStartMenu();
  });

  startMenuEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-start-all-toggle]')) {
      showAllApps = !showAllApps;
      renderStartMenu();
      return;
    }
    const appBtn = target.closest<HTMLElement>('[data-launch-app]');
    if (appBtn?.dataset.launchApp) {
      searchQuery = '';
      startSearchEl.value = '';
      store.closeFlyouts();
      launchShellItem(appBtn.dataset.launchApp);
      return;
    }
    const startUserBtn = target.closest<HTMLElement>('[data-start-user-btn]');
    if (startUserBtn) {
      const userMenu = startMenuEl.querySelector<HTMLElement>('[data-start-user-menu]');
      const powerMenu = startMenuEl.querySelector<HTMLElement>('[data-start-power-menu]');
      if (powerMenu) powerMenu.hidden = true;
      if (userMenu) {
        userMenu.hidden = !userMenu.hidden;
        startUserBtn.setAttribute('aria-expanded', String(!userMenu.hidden));
      }
      return;
    }
    const userActionBtn = target.closest<HTMLElement>('[data-user-action]');
    if (userActionBtn) {
      const action = userActionBtn.dataset.userAction;
      const userMenu = startMenuEl.querySelector<HTMLElement>('[data-start-user-menu]');
      if (userMenu) userMenu.hidden = true;
      store.closeFlyouts();
      if (action === 'signout') {
        lockController.showLock('signin');
      } else if (action === 'manage-account') {
        const wid = launchShellItem('settings', { page: 'accounts' });
        const view = store.state.windows.find((w) => w.wid === wid);
        if (view) sendToInstance(view.instanceId, 'navigate', 'accounts');
      }
      return;
    }
    const startPowerBtn = target.closest<HTMLElement>('[data-start-power]');
    if (startPowerBtn) {
      const menu = startMenuEl.querySelector<HTMLElement>('[data-start-power-menu]');
      const userMenu = startMenuEl.querySelector<HTMLElement>('[data-start-user-menu]');
      if (userMenu) userMenu.hidden = true;
      if (menu) {
        menu.hidden = !menu.hidden;
        startPowerBtn.setAttribute('aria-expanded', String(!menu.hidden));
      }
      return;
    }
    const powerActionBtn = target.closest<HTMLElement>('[data-power-action]');
    if (powerActionBtn) {
      const action = powerActionBtn.dataset.powerAction;
      const menu = startMenuEl.querySelector<HTMLElement>('[data-start-power-menu]');
      if (menu) menu.hidden = true;
      store.closeFlyouts();
      if (action === 'lock' || action === 'sleep') {
        lockController.showLock('locked');
      } else if (action === 'restart') {
        lockController.restartCycle();
      }
      return;
    }
    const menu = startMenuEl.querySelector<HTMLElement>('[data-start-power-menu]');
    if (menu && !menu.hidden && !target.closest('.w11-start-power-wrap')) {
      menu.hidden = true;
    }
    const userMenu = startMenuEl.querySelector<HTMLElement>('[data-start-user-menu]');
    if (userMenu && !userMenu.hidden && !target.closest('.w11-start-user-wrap')) {
      userMenu.hidden = true;
    }
  });

  quickSettingsEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const toggleBtn = target.closest<HTMLElement>('[data-qs-toggle]');
    if (toggleBtn) {
      const key = toggleBtn.dataset.qsToggle;
      if (key === 'theme') {
        store.setTheme(store.state.theme === 'dark' ? 'light' : 'dark');
      } else if (key === 'nightLight') {
        store.setNightLight(!store.state.toggles.nightLight);
      } else if (key === 'fullscreen') {
        toggleDesktopFullscreen();
        window.setTimeout(renderQuickSettings, 120);
      } else if (key === 'mica') {
        store.setMicaEnabled(!store.state.micaEnabled);
      } else if (key === 'mute') {
        store.setMuted(!store.state.muted);
      } else if (key === 'magnifier') {
        magnifierController.toggle();
        renderQuickSettings();
      }
      return;
    }
    if (target.closest('[data-qs-vol-mute-btn]')) {
      store.setMuted(!store.state.muted);
      return;
    }
    if (target.closest('[data-qs-audio-mixer]')) {
      store.closeFlyouts();
      const wid = launchShellItem('settings', { page: 'system' });
      const view = store.state.windows.find((w) => w.wid === wid);
      if (view) sendToInstance(view.instanceId, 'navigate', 'system');
      return;
    }
    if (target.closest('[data-qs-open-settings]')) {
      store.closeFlyouts();
      store.openApp('settings', getViewport());
    }
  });

  quickSettingsEl.addEventListener('input', (e) => {
    const target = e.target as HTMLInputElement;
    if (target.matches('[data-qs-brightness]')) {
      store.setBrightness(Number(target.value));
    } else if (target.matches('[data-qs-volume]')) {
      const nextVol = Number(target.value);
      if (nextVol > 0 && store.state.muted) store.setMuted(false);
      store.setVolume(nextVol);
    }
  });

  calendarFlyoutEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const step = calViewMode === 'days' ? 1 : calViewMode === 'months' ? 12 : 120;
    if (target.closest('[data-nc-clear]')) {
      clearNotifications();
      renderCalendarFlyout();
    } else if (target.closest('[data-nc-dnd]')) {
      dndEnabled = !dndEnabled;
      renderCalendarFlyout();
    } else if (target.closest('[data-cal-jump-today]')) {
      calMonthOffset = 0;
      calViewMode = 'days';
      selectedDateKey = null;
      if (calCollapsed) calCollapsed = false;
      renderCalendarFlyout();
    } else if (target.closest('[data-cal-collapse]')) {
      calCollapsed = !calCollapsed;
      renderCalendarFlyout();
    } else if (target.closest('[data-cal-zoom-out]')) {
      calViewMode = calViewMode === 'days' ? 'months' : 'years';
      renderCalendarFlyout();
    } else if (target.closest('[data-cal-prev]')) {
      calMonthOffset -= step;
      renderCalendarFlyout();
    } else if (target.closest('[data-cal-next]')) {
      calMonthOffset += step;
      renderCalendarFlyout();
    } else if (target.closest('[data-focus-dec]')) {
      focusMinutes = Math.max(15, focusMinutes - 15);
      renderCalendarFlyout();
    } else if (target.closest('[data-focus-inc]')) {
      focusMinutes = Math.min(120, focusMinutes + 15);
      renderCalendarFlyout();
    } else if (target.closest('[data-focus-toggle]')) {
      startFocusTimer();
    } else {
      const pickMonth = target.closest<HTMLElement>('[data-cal-pick-month]');
      if (pickMonth?.dataset.calPickMonth) {
        const [py, pm] = pickMonth.dataset.calPickMonth.split('-').map(Number);
        const now = new Date();
        calMonthOffset = (py - now.getFullYear()) * 12 + (pm - now.getMonth());
        calViewMode = 'days';
        renderCalendarFlyout();
        return;
      }
      const pickYear = target.closest<HTMLElement>('[data-cal-pick-year]');
      if (pickYear?.dataset.calPickYear) {
        const py = Number(pickYear.dataset.calPickYear);
        const now = new Date();
        const curView = new Date(now.getFullYear(), now.getMonth() + calMonthOffset, 1);
        calMonthOffset = (py - now.getFullYear()) * 12 + (curView.getMonth() - now.getMonth());
        calViewMode = 'months';
        renderCalendarFlyout();
        return;
      }
      const dayBtn = target.closest<HTMLElement>('[data-cal-day]');
      if (dayBtn?.dataset.calDay) {
        selectedDateKey = dayBtn.dataset.calDay;
        renderCalendarFlyout();
      }
    }
  });

  let lastWheelAt = 0;
  calendarFlyoutEl.addEventListener(
    'wheel',
    (e) => {
      if (!((e.target as HTMLElement | null)?.closest('[data-cal-body]'))) return;
      e.preventDefault();
      const nowMs = Date.now();
      if (nowMs - lastWheelAt < 140) return;
      lastWheelAt = nowMs;
      const step = calViewMode === 'days' ? 1 : calViewMode === 'months' ? 12 : 120;
      calMonthOffset += e.deltaY > 0 ? step : -step;
      renderCalendarFlyout();
    },
    { passive: false },
  );

  trayOverflowEl.addEventListener('click', (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>('[data-tray-launch]');
    if (item?.dataset.trayLaunch) {
      store.closeFlyouts();
      launchShellItem(item.dataset.trayLaunch);
    }
  });

  magnifierController.subscribe(() => {
    if (store.state.activeFlyout === 'quickSettings') renderQuickSettings();
  });

  document.addEventListener('fullscreenchange', () => {
    if (store.state.activeFlyout === 'quickSettings') renderQuickSettings();
  });

  return { renderStartMenu, renderQuickSettings, renderCalendarFlyout, renderTrayOverflow };
}
