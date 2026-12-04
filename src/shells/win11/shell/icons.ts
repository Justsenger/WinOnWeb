import { getWinDesktopHostConfig } from '../host-config';
import { getWowIconUrl } from './wow-store';
export { UI_ICONS } from '../shared/ui-icons';

const PNG_ICON_MAP: Record<string, string> = {
  start: '/win11/icons/start.png',
  'this-pc': '/win11/icons/this-pc.png',
  'recycle-bin': '/win11/icons/recycle-bin.png',
  'control-panel': '/win11/icons/control-panel.png',
  explorer: '/win11/icons/explorer.png',
  settings: '/win11/icons/settings.png',
  'task-manager': '/win11/icons/task-manager.png',
  terminal: '/win11/icons/terminal.png',
  survivalcraft: '/packages/survivalcraft-icon.webp',
};

let fsGradSeq = 0;

if (typeof customElements !== 'undefined' && !customElements.get('wow-package-icon')) {
  customElements.define('wow-package-icon', class extends HTMLElement {
    async connectedCallback() {
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;pointer-events:none';
      try {
        image.src = await getWowIconUrl(this.dataset.app!, this.dataset.version!, decodeURIComponent(this.dataset.path!));
        try { await image.decode(); } finally { URL.revokeObjectURL(image.src); }
        if (this.isConnected) this.replaceChildren(image);
      } catch {
        // Leave the fallback visible if the installed icon is missing or invalid.
      }
    }
  });
}

/**
 * 渲染 Windows 11 / Fluent 3D 质感应用与系统图标。
 */
export function getAppIconSvg(key: string, size = 32): string {
  if (key.startsWith('wow:')) {
    const [, appId, version, ...pathParts] = key.split(':');
    const iconPath = pathParts.join(':') || 'icon.svg';
    const fallback = appId === 'magic-tower' ? '🏯' : appId === 'cf-lite' ? '🎯' : appId === 'ouro-lite' ? '🐍' : '🎮';
    return `<wow-package-icon aria-hidden="true" data-version="${encodeURIComponent(version)}" data-app="${encodeURIComponent(appId)}" data-path="${encodeURIComponent(iconPath)}" style="width:${size}px;height:${size}px;display:grid;place-items:center;font-size:${Math.max(14, Math.round(size * 0.54))}px;line-height:1">${fallback}</wow-package-icon>`;
  }
  const src = getWinDesktopHostConfig().icons?.[key] ?? PNG_ICON_MAP[key];
  if (src) {
    return `<img src="${src}" width="${size}" height="${size}" alt="" draggable="false" loading="eager" decoding="async" style="width:${size}px;height:${size}px;object-fit:contain;display:block;pointer-events:none;" />`;
  }

  const id = ++fsGradSeq;

  if (key === 'storage-lab') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="slTop${id}" x1="6" y1="8" x2="42" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#80DCFF"/>
          <stop offset="55%" stop-color="#2296F3"/>
          <stop offset="100%" stop-color="#0E5DB8"/>
        </linearGradient>
        <linearGradient id="slBase${id}" x1="6" y1="26" x2="42" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#2D3B4E"/>
          <stop offset="100%" stop-color="#17212E"/>
        </linearGradient>
      </defs>
      <rect x="5" y="9" width="38" height="23" rx="6" fill="url(#slTop${id})"/>
      <rect x="5.6" y="9.6" width="36.8" height="21.8" rx="5.4" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="1.2"/>
      <rect x="5" y="25" width="38" height="14" rx="5" fill="url(#slBase${id})"/>
      <rect x="5.6" y="25.6" width="36.8" height="12.8" rx="4.4" stroke="#FFFFFF" stroke-opacity="0.18" stroke-width="1"/>
      <circle cx="13" cy="32" r="2.4" fill="#5CE68A"/>
      <rect x="20" y="30.8" width="16" height="2.4" rx="1.2" fill="#7DD3FC" fill-opacity="0.85"/>
      <path d="M24 13.5V21.5M20 17.5H28" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
    </svg>`;
  }

  if (key === 'fullscreen') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="fsBg${id}" x1="6" y1="5" x2="42" y2="43" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#58CEFF"/>
          <stop offset="48%" stop-color="#188AE8"/>
          <stop offset="100%" stop-color="#0B4AA6"/>
        </linearGradient>
        <linearGradient id="fsGlass${id}" x1="14" y1="14" x2="34" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.10"/>
        </linearGradient>
      </defs>
      <rect x="5" y="5" width="38" height="38" rx="10" fill="url(#fsBg${id})"/>
      <rect x="5.6" y="5.6" width="36.8" height="36.8" rx="9.4" stroke="#FFFFFF" stroke-opacity="0.32" stroke-width="1.2"/>
      <rect x="13" y="13" width="22" height="22" rx="5" fill="url(#fsGlass${id})" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="1"/>
      <path d="M18.5 11.5H12.8C12.1 11.5 11.5 12.1 11.5 12.8V18.5M29.5 11.5H35.2C35.9 11.5 36.5 12.1 36.5 12.8V18.5M18.5 36.5H12.8C12.1 36.5 11.5 35.9 11.5 35.2V29.5M29.5 36.5H35.2C35.9 36.5 36.5 35.9 36.5 35.2V29.5" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }

  if (key === 'notepad') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="npPaper${id}" x1="10" y1="12" x2="38" y2="43" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#F7FAFF"/>
          <stop offset="100%" stop-color="#CBD9EC"/>
        </linearGradient>
        <linearGradient id="npHead${id}" x1="9" y1="6" x2="39" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#58CEFF"/>
          <stop offset="100%" stop-color="#0E6FD4"/>
        </linearGradient>
      </defs>
      <rect x="9" y="10" width="30" height="33" rx="5" fill="url(#npPaper${id})"/>
      <path d="M9 14C9 11.2 11.2 9 14 9H34C36.8 9 39 11.2 39 14V18H9V14Z" fill="url(#npHead${id})"/>
      <rect x="14.5" y="5.5" width="3.2" height="7" rx="1.6" fill="#0B5CAD"/>
      <rect x="22.4" y="5.5" width="3.2" height="7" rx="1.6" fill="#0B5CAD"/>
      <rect x="30.3" y="5.5" width="3.2" height="7" rx="1.6" fill="#0B5CAD"/>
      <rect x="14.5" y="23" width="19" height="2.6" rx="1.3" fill="#2A74C8" fill-opacity="0.72"/>
      <rect x="14.5" y="29" width="19" height="2.6" rx="1.3" fill="#2A74C8" fill-opacity="0.52"/>
      <rect x="14.5" y="35" width="12" height="2.6" rx="1.3" fill="#2A74C8" fill-opacity="0.45"/>
    </svg>`;
  }

  if (key === 'app-store') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="stBag${id}" x1="7" y1="13" x2="41" y2="43" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFFFFF"/>
          <stop offset="100%" stop-color="#D4E2F2"/>
        </linearGradient>
        <linearGradient id="stHandle${id}" x1="16" y1="6" x2="32" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#8AD8FF"/>
          <stop offset="100%" stop-color="#1E82E6"/>
        </linearGradient>
      </defs>
      <path d="M17 15V11.5C17 8.46 19.46 6 22.5 6H25.5C28.54 6 31 8.46 31 11.5V15" stroke="url(#stHandle${id})" stroke-width="3.2" stroke-linecap="round"/>
      <rect x="6" y="13" width="36" height="29" rx="6" fill="url(#stBag${id})"/>
      <rect x="6.6" y="13.6" width="34.8" height="27.8" rx="5.4" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="1.2"/>
      <rect x="15.5" y="20" width="7.6" height="7.6" rx="1.4" fill="#F25022"/>
      <rect x="24.9" y="20" width="7.6" height="7.6" rx="1.4" fill="#7FBA00"/>
      <rect x="15.5" y="29.4" width="7.6" height="7.6" rx="1.4" fill="#00A4EF"/>
      <rect x="24.9" y="29.4" width="7.6" height="7.6" rx="1.4" fill="#FFB900"/>
    </svg>`;
  }

  if (key === 'browser') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="brA${id}" x1="6" y1="6" x2="42" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#48D4FF"/>
          <stop offset="52%" stop-color="#0E8EE6"/>
          <stop offset="100%" stop-color="#1854B8"/>
        </linearGradient>
        <linearGradient id="brB${id}" x1="8" y1="22" x2="40" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#5CE8A0"/>
          <stop offset="55%" stop-color="#1AB9E8"/>
          <stop offset="100%" stop-color="#0B66C2"/>
        </linearGradient>
      </defs>
      <path d="M41.2 28.6C39.4 29.6 37 30.2 34.4 30.2C27.4 30.2 21.8 25.2 21.8 19C21.8 17 22.6 15.2 24 13.8C27.6 13.8 30.8 16 32.2 19C37 19.2 41.2 22.2 42 26.2C42 25.4 42.2 24.6 42.2 23.8C42.2 13.8 34 5.8 24 5.8C14.6 5.8 7 12.8 6 21.8C9.4 16.8 15.4 13.8 22.2 13.8C22.8 13.8 23.4 13.8 24 13.8C18.8 15.6 15.2 20.4 15.2 26.2C15.2 33.6 21.2 39.4 28.8 39.4C34 39.4 38.6 36.6 41.2 32.4C41.8 31.2 42 29.8 41.2 28.6Z" fill="url(#brA${id})"/>
      <path d="M6 24C6 34 14 42.2 24 42.2C31 42.2 37 38.2 40 32.4C37 34.4 33.4 35.6 29.4 35.6C21.6 35.6 15.4 29.6 15.4 22.2C15.4 18.8 16.8 15.6 19.2 13.4C12 14.8 6 20.2 6 24Z" fill="url(#brB${id})"/>
    </svg>`;
  }

  if (key === 'touch-keyboard') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="tkb${id}" x1="4" y1="10" x2="44" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#48C9FF"/>
          <stop offset="100%" stop-color="#0B60BC"/>
        </linearGradient>
      </defs>
      <rect x="4" y="10" width="40" height="28" rx="6" fill="url(#tkb${id})"/>
      <rect x="4.6" y="10.6" width="38.8" height="26.8" rx="5.4" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1.2"/>
      <rect x="9" y="16" width="5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="16" y="16" width="5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="23" y="16" width="5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="30" y="16" width="9" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.72"/>
      <rect x="9" y="23" width="6.5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.82"/>
      <rect x="17.5" y="23" width="5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="24.5" y="23" width="5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.94"/>
      <rect x="31.5" y="23" width="7.5" height="4.5" rx="1.2" fill="#FFFFFF" fill-opacity="0.82"/>
      <rect x="15" y="30" width="18" height="4" rx="1.4" fill="#FFFFFF" fill-opacity="0.96"/>
    </svg>`;
  }

  if (key === 'magnifier') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="mag${id}" x1="5" y1="8" x2="37" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#6AD3FF"/>
          <stop offset="100%" stop-color="#0E63C4"/>
        </linearGradient>
      </defs>
      <rect x="5" y="8" width="32" height="24" rx="5" fill="url(#mag${id})"/>
      <rect x="5.6" y="8.6" width="30.8" height="22.8" rx="4.4" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="1.2"/>
      <circle cx="29" cy="27" r="10.5" fill="#EAF6FF" stroke="#0B5CAD" stroke-width="3"/>
      <path d="M25.5 27H32.5M29 23.5V30.5" stroke="#0B5CAD" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M36.8 34.8L43 41" stroke="#0B5CAD" stroke-width="3.8" stroke-linecap="round"/>
    </svg>`;
  }

  return `<svg width="${size}" height="${size}" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <rect x="6" y="6" width="36" height="36" rx="9" fill="#0078D4"/>
    <rect x="14" y="14" width="20" height="20" rx="4" fill="#60CDFF" fill-opacity="0.88"/>
  </svg>`;
}
