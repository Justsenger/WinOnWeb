import type { ThemeMode } from '../types';

export interface AccentPreset {
  id: string;
  label: string;
  swatch: string;
  dark: { accent: string; hover: string; pressed: string; text: string; subtle: string };
  light: { accent: string; hover: string; pressed: string; text: string; subtle: string };
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  {
    id: 'sky',
    label: '默认天蓝',
    swatch: '#4cc2ff',
    dark: { accent: '#4cc2ff', hover: '#60cdff', pressed: '#3aa8e0', text: '#001a29', subtle: 'rgba(76, 194, 255, 0.16)' },
    light: { accent: '#0067c0', hover: '#005fb8', pressed: '#00529e', text: '#ffffff', subtle: 'rgba(0, 103, 192, 0.12)' },
  },
  {
    id: 'cobalt',
    label: '钴蓝',
    swatch: '#6b9eff',
    dark: { accent: '#6b9eff', hover: '#82aeff', pressed: '#5386e8', text: '#061533', subtle: 'rgba(107, 158, 255, 0.16)' },
    light: { accent: '#2563eb', hover: '#1d4ed8', pressed: '#1e40af', text: '#ffffff', subtle: 'rgba(37, 99, 235, 0.12)' },
  },
  {
    id: 'violet',
    label: '星云紫',
    swatch: '#b388ff',
    dark: { accent: '#b388ff', hover: '#c29eff', pressed: '#9b6ef0', text: '#1c0738', subtle: 'rgba(179, 136, 255, 0.16)' },
    light: { accent: '#6d28d9', hover: '#5b21b6', pressed: '#4c1d95', text: '#ffffff', subtle: 'rgba(109, 40, 217, 0.12)' },
  },
  {
    id: 'orchid',
    label: '兰花粉',
    swatch: '#f472b6',
    dark: { accent: '#f472b6', hover: '#f78cc3', pressed: '#db589b', text: '#2e051a', subtle: 'rgba(244, 114, 182, 0.16)' },
    light: { accent: '#be185d', hover: '#9d174d', pressed: '#831843', text: '#ffffff', subtle: 'rgba(190, 24, 93, 0.12)' },
  },
  {
    id: 'coral',
    label: '珊瑚橙',
    swatch: '#fb923c',
    dark: { accent: '#fb923c', hover: '#fca75e', pressed: '#e07a24', text: '#2b1200', subtle: 'rgba(251, 146, 60, 0.16)' },
    light: { accent: '#c2410c', hover: '#9a3412', pressed: '#7c2d12', text: '#ffffff', subtle: 'rgba(194, 65, 12, 0.12)' },
  },
  {
    id: 'teal',
    label: '深海青',
    swatch: '#2dd4bf',
    dark: { accent: '#2dd4bf', hover: '#4ee0cd', pressed: '#1ab8a4', text: '#02231e', subtle: 'rgba(45, 212, 191, 0.16)' },
    light: { accent: '#0f766e', hover: '#115e59', pressed: '#134e4a', text: '#ffffff', subtle: 'rgba(15, 118, 110, 0.12)' },
  },
  {
    id: 'emerald',
    label: '森翠绿',
    swatch: '#4ade80',
    dark: { accent: '#4ade80', hover: '#6be698', pressed: '#32c268', text: '#042610', subtle: 'rgba(74, 222, 128, 0.16)' },
    light: { accent: '#15803d', hover: '#166534', pressed: '#14532d', text: '#ffffff', subtle: 'rgba(21, 128, 61, 0.12)' },
  },
  {
    id: 'slate',
    label: '钛金灰',
    swatch: '#cbd5e1',
    dark: { accent: '#cbd5e1', hover: '#e2e8f0', pressed: '#94a3b8', text: '#0f172a', subtle: 'rgba(203, 213, 225, 0.16)' },
    light: { accent: '#475569', hover: '#334155', pressed: '#1e293b', text: '#ffffff', subtle: 'rgba(71, 85, 105, 0.12)' },
  },
] as const;

export interface WallpaperPreset {
  id: string;
  label: string;
  kind: 'image' | 'gradient';
  preview: string;
  value: string;
  recommendedTheme?: ThemeMode;
}

export const WALLPAPER_PRESETS: readonly WallpaperPreset[] = [
  {
    id: 'auto',
    label: 'Bloom（随主题切换）',
    kind: 'image',
    preview: '/win11/wallpapers/bloom-dark.webp',
    value: 'auto',
  },
  {
    id: 'bloom-dark',
    label: 'Bloom 深蓝',
    kind: 'image',
    preview: '/win11/wallpapers/bloom-dark.webp',
    value: '/win11/wallpapers/bloom-dark.webp',
    recommendedTheme: 'dark',
  },
  {
    id: 'bloom-light',
    label: 'Bloom 浅蓝',
    kind: 'image',
    preview: '/win11/wallpapers/bloom-light.webp',
    value: '/win11/wallpapers/bloom-light.webp',
    recommendedTheme: 'light',
  },
  {
    id: 'aurora-dusk',
    label: '极光靛蓝',
    kind: 'gradient',
    preview: 'radial-gradient(ellipse 75% 65% at 24% 25%, #2b59c3 0%, transparent 62%), radial-gradient(ellipse 68% 60% at 78% 72%, #7c3aed 0%, transparent 60%), radial-gradient(ellipse 60% 55% at 62% 20%, #0ea5e9 0%, transparent 58%), linear-gradient(140deg, #060b18 0%, #0d1630 52%, #130f26 100%)',
    value: 'radial-gradient(ellipse 75% 65% at 24% 25%, #2b59c3 0%, transparent 62%), radial-gradient(ellipse 68% 60% at 78% 72%, #7c3aed 0%, transparent 60%), radial-gradient(ellipse 60% 55% at 62% 20%, #0ea5e9 0%, transparent 58%), linear-gradient(140deg, #060b18 0%, #0d1630 52%, #130f26 100%)',
    recommendedTheme: 'dark',
  },
  {
    id: 'amber-silk',
    label: '琥珀暖光',
    kind: 'gradient',
    preview: 'radial-gradient(ellipse 70% 60% at 30% 30%, #ea580c 0%, transparent 62%), radial-gradient(ellipse 75% 65% at 74% 68%, #9333ea 0%, transparent 62%), radial-gradient(ellipse 50% 50% at 72% 22%, #f59e0b 0%, transparent 55%), linear-gradient(145deg, #160c08 0%, #1c1018 55%, #120b1a 100%)',
    value: 'radial-gradient(ellipse 70% 60% at 30% 30%, #ea580c 0%, transparent 62%), radial-gradient(ellipse 75% 65% at 74% 68%, #9333ea 0%, transparent 62%), radial-gradient(ellipse 50% 50% at 72% 22%, #f59e0b 0%, transparent 55%), linear-gradient(145deg, #160c08 0%, #1c1018 55%, #120b1a 100%)',
    recommendedTheme: 'dark',
  },
  {
    id: 'nordic-mist',
    label: '晨雾瓷白',
    kind: 'gradient',
    preview: 'radial-gradient(ellipse 65% 58% at 22% 24%, #93c5fd 0%, transparent 64%), radial-gradient(ellipse 70% 60% at 80% 76%, #c4b5fd 0%, transparent 64%), radial-gradient(ellipse 55% 50% at 68% 20%, #a5f3fc 0%, transparent 58%), linear-gradient(135deg, #e2ebf8 0%, #eef2fb 50%, #e5e9f7 100%)',
    value: 'radial-gradient(ellipse 65% 58% at 22% 24%, #93c5fd 0%, transparent 64%), radial-gradient(ellipse 70% 60% at 80% 76%, #c4b5fd 0%, transparent 64%), radial-gradient(ellipse 55% 50% at 68% 20%, #a5f3fc 0%, transparent 58%), linear-gradient(135deg, #e2ebf8 0%, #eef2fb 50%, #e5e9f7 100%)',
    recommendedTheme: 'light',
  },
];

export function applyAccentTheme(accentId: string, theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const preset = ACCENT_PRESETS.find((p) => p.id === accentId) ?? ACCENT_PRESETS[0];
  const palette = theme === 'light' ? preset.light : preset.dark;
  const style = document.documentElement.style;
  style.setProperty('--win-accent', palette.accent);
  style.setProperty('--win-accent-hover', palette.hover);
  style.setProperty('--win-accent-pressed', palette.pressed);
  style.setProperty('--win-accent-text', palette.text);
  style.setProperty('--win-accent-subtle', palette.subtle);
}

const micaCache = new Map<string, string>();

/**
 * Generates a true Windows 11 Mica surface texture from the active wallpaper:
 * samples ONLY the desktop wallpaper (never underlying windows), applies heavy Gaussian blur,
 * saturation boost, and WinUI 3 Luminosity + Tint compositing so active windows glide across
 * the wallpaper at 60fps with an authentic silky satin sheen.
 */
export async function renderMicaTexture(
  source: { kind: 'image'; url: string } | { kind: 'gradient'; presetId: string },
  theme: ThemeMode,
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${theme}:${source.kind === 'image' ? source.url : source.presetId}`;
  const cached = micaCache.get(cacheKey);
  if (cached) return cached;

  const w = 384;
  const h = 216;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    if (source.kind === 'image') {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = source.url;
      });
      // Cover-fit crop + heavy blur + high saturation (Win11 Mica luminosity recipe)
      const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
      const canRatio = w / h;
      let sx = 0;
      let sy = 0;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      if (imgRatio > canRatio) {
        sw = img.naturalHeight * canRatio;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / canRatio;
        sy = (img.naturalHeight - sh) / 2;
      }
      ctx.save();
      ctx.filter = theme === 'dark'
        ? 'blur(26px) saturate(1.95) brightness(0.92)'
        : 'blur(28px) saturate(1.55) brightness(1.08)';
      ctx.drawImage(img, sx, sy, sw, sh, -28, -28, w + 56, h + 56);
      ctx.restore();
    } else {
      // Render smooth radial blobs matching the gradient presets
      const isDark = theme === 'dark';
      ctx.fillStyle = isDark ? '#0e1320' : '#e8eef8';
      ctx.fillRect(0, 0, w, h);
      const blobs =
        source.presetId === 'amber-silk'
          ? [
              { x: 0.3, y: 0.3, r: 0.55, c: 'rgba(234, 88, 12, 0.72)' },
              { x: 0.74, y: 0.68, r: 0.6, c: 'rgba(147, 51, 234, 0.68)' },
              { x: 0.72, y: 0.22, r: 0.42, c: 'rgba(245, 158, 11, 0.55)' },
            ]
          : source.presetId === 'nordic-mist'
            ? [
                { x: 0.22, y: 0.24, r: 0.55, c: 'rgba(147, 197, 253, 0.78)' },
                { x: 0.8, y: 0.76, r: 0.6, c: 'rgba(196, 181, 253, 0.74)' },
                { x: 0.68, y: 0.2, r: 0.45, c: 'rgba(165, 243, 252, 0.68)' },
              ]
            : [
                { x: 0.24, y: 0.25, r: 0.55, c: 'rgba(43, 89, 195, 0.78)' },
                { x: 0.78, y: 0.72, r: 0.6, c: 'rgba(124, 58, 237, 0.72)' },
                { x: 0.62, y: 0.2, r: 0.45, c: 'rgba(14, 165, 233, 0.65)' },
              ];
      for (const b of blobs) {
        const g = ctx.createRadialGradient(w * b.x, h * b.y, 0, w * b.x, h * b.y, w * b.r);
        g.addColorStop(0, b.c);
        g.addColorStop(1, 'transparent');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // WinUI 3 Mica Tint + Luminosity veil (tuned so the wallpaper hue is unmistakably felt yet text contrast is razor-sharp)
    ctx.fillStyle = theme === 'dark' ? 'rgba(26, 28, 34, 0.68)' : 'rgba(244, 246, 250, 0.74)';
    ctx.fillRect(0, 0, w, h);

    // Subtle top ambient sheen
    const sheen = ctx.createLinearGradient(0, 0, 0, h);
    if (theme === 'dark') {
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
      sheen.addColorStop(1, 'rgba(0, 0, 0, 0.08)');
    } else {
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      sheen.addColorStop(1, 'rgba(200, 210, 230, 0.06)');
    }
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, w, h);

    const dataUrl = canvas.toDataURL('image/webp', 0.86);
    micaCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}
