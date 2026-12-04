import { applyAccentTheme, renderMicaTexture, WALLPAPER_PRESETS } from './mica-engine';
import type { ShellState } from './store';

export const WALLPAPERS: Record<'dark' | 'light', string> = {
  dark: '/win11/wallpapers/bloom-dark.webp',
  light: '/win11/wallpapers/bloom-light.webp',
};

export function createWallpaper(
  root: HTMLElement,
  store: { state: ShellState },
  themeChanged: (theme: ShellState['theme']) => void,
) {
  let lastRenderedTheme: string | null = null;
  let lastVisualSig: string | null = null;
  let micaRenderGen = 0;

  const wallpaperEl = root.querySelector<HTMLElement>('[data-wallpaper]')!;
  const brightnessOverlayEl = root.querySelector<HTMLElement>('[data-brightness-overlay]')!;
  const nightLightOverlayEl = root.querySelector<HTMLElement>('[data-nightlight-overlay]')!;

  function renderWallpaper() {
    const { theme, accentId, wallpaperId, customWallpaper, micaEnabled } = store.state;
    const sig = `${theme}|${accentId}|${wallpaperId}|${customWallpaper ? customWallpaper.length : 0}|${micaEnabled ? 1 : 0}`;
    if (lastVisualSig === sig) return;
    lastVisualSig = sig;

    document.documentElement.setAttribute('data-theme', theme);
    root.dataset.mica = micaEnabled ? 'on' : 'off';
    applyAccentTheme(accentId, theme);

    let micaSource: { kind: 'image'; url: string } | { kind: 'gradient'; presetId: string };
    if (wallpaperId === 'custom' && customWallpaper) {
      wallpaperEl.style.backgroundImage = `url("${customWallpaper}")`;
      micaSource = { kind: 'image', url: customWallpaper };
    } else {
      const preset = WALLPAPER_PRESETS.find((p) => p.id === wallpaperId);
      if (preset && preset.id !== 'auto') {
        if (preset.kind === 'gradient') {
          wallpaperEl.style.backgroundImage = preset.value;
          micaSource = { kind: 'gradient', presetId: preset.id };
        } else {
          wallpaperEl.style.backgroundImage = `url("${preset.value}")`;
          micaSource = { kind: 'image', url: preset.value };
        }
      } else {
        const url = WALLPAPERS[theme];
        wallpaperEl.style.backgroundImage = `url("${url}")`;
        micaSource = { kind: 'image', url };
      }
    }

    if (micaEnabled) {
      const gen = ++micaRenderGen;
      void renderMicaTexture(micaSource, theme).then((dataUrl) => {
        if (gen !== micaRenderGen || !dataUrl) return;
        root.style.setProperty('--wow-mica-img', `url("${dataUrl}")`);
      });
    } else {
      root.style.removeProperty('--wow-mica-img');
    }

    if (lastRenderedTheme !== theme) {
      lastRenderedTheme = theme;
      themeChanged(theme);
    }
  }

  function renderOverlays() {
    const dimOpacity = ((100 - store.state.brightness) / 100) * 0.90;
    brightnessOverlayEl.style.opacity = dimOpacity.toFixed(3);
    nightLightOverlayEl.style.opacity = store.state.toggles.nightLight ? '0.24' : '0';
  }

  return { renderWallpaper, renderOverlays };
}
