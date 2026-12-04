import './notepad.css';
import { createIsolatedAppStorage } from '../shell/app-storage';
import type { WinAppHostContext, WinAppLifecycle, WinAppModule } from '../types';

type EolMode = 'CRLF' | 'LF' | 'CR';
type DocMode = 'plain' | 'markdown';
type NotepadTheme = 'system' | 'dark' | 'light';
type FontStyleMode = 'normal' | 'italic' | 'bold' | 'bold-italic';
type OpenMenu = null | 'file' | 'edit' | 'view' | 'heading' | 'list' | 'eol';

interface NotepadPrefs {
  theme: NotepadTheme;
  fontFamily: string;
  fontStyle: FontStyleMode;
  fontSize: number;
  wordWrap: boolean;
  showStatusBar: boolean;
  showFormatBar: boolean;
  openMode: 'tab' | 'window';
  restoreSession: boolean;
  recentFiles: string[];
}

interface NotepadTab {
  id: string;
  title: string;
  path: string | null;
  text: string;
  dirty: boolean;
  eol: EolMode;
  mode: DocMode;
  mdPreview: boolean;
  selStart: number;
  selEnd: number;
  scrollTop: number;
  undoStack: string[];
  redoStack: string[];
  handle: Awaited<ReturnType<WinAppHostContext['shell']['openVirtualFile']>> | null;
  generation: number;
}

interface PersistedTab {
  title: string;
  path: string | null;
  text: string;
  dirty: boolean;
  eol: EolMode;
  mode: DocMode;
}

const PREFS_KEY = 'wow.notepad.prefs.v1';
const SESSION_KEY = 'wow.notepad.session.v1';
const SUPPORTED_EXTS = ['.txt', '.md', '.json', '.log', '.ini', '.cfg', '.xml', '.ps1', '.bat', '.cmd'];

const DEFAULT_PREFS: NotepadPrefs = {
  theme: 'system',
  fontFamily: 'Cascadia Mono',
  fontStyle: 'normal',
  fontSize: 14,
  wordWrap: true,
  showStatusBar: true,
  showFormatBar: true,
  openMode: 'tab',
  restoreSession: true,
  recentFiles: [],
};

const FONT_FAMILIES: Array<{ value: string; label: string; stack: string }> = [
  { value: 'Cascadia Mono', label: 'Cascadia Mono', stack: `'Cascadia Mono', 'Consolas', 'Microsoft YaHei UI', monospace` },
  { value: 'Consolas', label: 'Consolas', stack: `'Consolas', 'Cascadia Mono', 'Microsoft YaHei UI', monospace` },
  { value: 'Segoe UI', label: 'Segoe UI Variable', stack: `'Segoe UI Variable Text', 'Segoe UI', 'Microsoft YaHei UI', sans-serif` },
  { value: 'Microsoft YaHei UI', label: '微软雅黑', stack: `'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif` },
  { value: 'Courier New', label: 'Courier New', stack: `'Courier New', 'Consolas', monospace` },
];

const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 36, 48];

const NP_ICONS = {
  plus: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3V13M3 8H13" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  close: `<svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  back: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3.2M7.2 4L3.2 8L7.2 12" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  gear: `<svg width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="2.7" stroke="currentColor" stroke-width="1.35"/><path d="M10 2.5V4.2M10 15.8V17.5M2.5 10H4.2M15.8 10H17.5M4.7 4.7L5.9 5.9M14.1 14.1L15.3 15.3M15.3 4.7L14.1 5.9M5.9 14.1L4.7 15.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>`,
  chevronDown: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 6L8 10.5L12.5 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronUp: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 10L8 5.5L12.5 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevronRight: `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  check: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8.4L6.4 11.8L13 4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  arrowUp: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 12.8V3.2M4.2 7L8 3.2L11.8 7" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  arrowDown: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.2V12.8M4.2 9L8 12.8L11.8 9" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  list: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="3" cy="4" r="1" fill="currentColor"/><path d="M6 4H13.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="3" cy="8" r="1" fill="currentColor"/><path d="M6 8H13.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="3" cy="12" r="1" fill="currentColor"/><path d="M6 12H13.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  link: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.6 9.4L9.4 6.6M5.2 10.8L4 12C2.9 13.1 1.1 13.1 0 12" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0"/><path d="M6.4 9.6L9.6 6.4M7.2 4.6L8.8 3C9.9 1.9 11.7 1.9 12.8 3C13.9 4.1 13.9 5.9 12.8 7L11.2 8.6M8.8 11.4L7.2 13C6.1 14.1 4.3 14.1 3.2 13C2.1 11.9 2.1 10.1 3.2 9L4.8 7.4" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>`,
  table: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5" stroke="currentColor" stroke-width="1.25"/><path d="M2 6.2H14M2 9.8H14M6.5 2.5V13.5" stroke="currentColor" stroke-width="1.1"/></svg>`,
  clearFmt: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 12.5L6.2 3.5H7.8L11 12.5M4.2 9.6H9.8M10.5 9.5L14 13M14 9.5L10.5 13" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  preview: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.6" stroke="currentColor" stroke-width="1.25"/><path d="M8 2.5V13.5" stroke="currentColor" stroke-width="1.2"/></svg>`,
  palette: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="7.2" stroke="currentColor" stroke-width="1.3"/><circle cx="7.4" cy="8" r="1" fill="currentColor"/><circle cx="10.2" cy="6.6" r="1" fill="currentColor"/><circle cx="12.8" cy="8.2" r="1" fill="currentColor"/><circle cx="12.6" cy="11.6" r="1.1" fill="currentColor"/></svg>`,
  font: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3.5 15.5L7.6 4.5H9.2L13.3 15.5M5 11.8H11.8M14 15.5V9.5C14 8.5 14.8 7.8 15.8 7.8C16.8 7.8 17.5 8.5 17.5 9.5V15.5M14 12.2H17.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  wrap: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M3.5 5.5H16.5M3.5 10H13.5C15.2 10 16.5 11.2 16.5 12.8C16.5 14.3 15.2 15.5 13.5 15.5H10.5M10.5 15.5L12.5 13.5M10.5 15.5L12.5 17.5M3.5 15H7.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  format: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.5 15.5L14.8 5.2M12.2 4.2L15.8 7.8M4 16L6.6 15.4L4.6 13.4L4 16Z" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  openDoc: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="3.5" y="3.5" width="13" height="13" rx="2" stroke="currentColor" stroke-width="1.3"/><path d="M3.5 7.5H16.5M8.5 3.5V7.5" stroke="currentColor" stroke-width="1.2"/></svg>`,
  history: `<svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4.5 10A5.5 5.5 0 1 0 6.2 6L4 8.2M4 4.8V8.2H7.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 7.2V10.4L12.2 11.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>`,
};

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const notepadKv = createIsolatedAppStorage('notepad');

function loadPrefs(): NotepadPrefs {
  try {
    const parsed = notepadKv.get<Partial<NotepadPrefs>>(PREFS_KEY);
    if (!parsed) return { ...DEFAULT_PREFS };
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      recentFiles: Array.isArray(parsed.recentFiles) ? parsed.recentFiles.slice(0, 8) : [],
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs: NotepadPrefs) {
  try {
    notepadKv.set(PREFS_KEY, prefs);
  } catch {
    // Ignore storage quota errors
  }
}

function detectEol(raw: string): EolMode {
  if (raw.includes('\r\n')) return 'CRLF';
  if (raw.includes('\n')) return 'LF';
  if (raw.includes('\r')) return 'CR';
  return 'CRLF';
}

function normalizeText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function serializeWithEol(text: string, eol: EolMode): string {
  const norm = normalizeText(text);
  if (eol === 'CRLF') return norm.replace(/\n/g, '\r\n');
  if (eol === 'CR') return norm.replace(/\n/g, '\r');
  return norm;
}

function eolLabel(eol: EolMode): string {
  if (eol === 'CRLF') return 'Windows (CRLF)';
  if (eol === 'LF') return 'Unix (LF)';
  return 'Macintosh (CR)';
}

function getFontStack(family: string): string {
  return FONT_FAMILIES.find((f) => f.value === family)?.stack ?? FONT_FAMILIES[0].stack;
}

function formatDateTimeNow(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/** Safe Markdown renderer (HTML-escapes raw text first to prevent XSS). */
function renderMarkdownSafe(source: string): string {
  const lines = normalizeText(source).split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeLines: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  const formatInline = (raw: string): string => {
    let s = esc(raw);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      closeLists();
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        out.push(`<pre><code>${esc(codeLines.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    // Simple Markdown table detection
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1])) {
      closeLists();
      const splitRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = splitRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      i--;
      out.push(
        `<table><thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join('')}</tr></thead><tbody>${bodyRows
          .map((r) => `<tr>${r.map((c) => `<td>${formatInline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      closeLists();
      const level = heading[1].length;
      out.push(`<h${level}>${formatInline(heading[2])}</h${level}>`);
      continue;
    }

    const quote = line.match(/^>\s?(.*)$/);
    if (quote) {
      closeLists();
      out.push(`<blockquote>${formatInline(quote[1])}</blockquote>`);
      continue;
    }

    const ul = line.match(/^\s*[-*+]\s+(.*)$/);
    if (ul) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      const task = ul[1].match(/^\[([ xX])\]\s+(.*)$/);
      if (task) {
        out.push(`<li>${task[1].toLowerCase() === 'x' ? '☑ ' : '☐ '}${formatInline(task[2])}</li>`);
      } else {
        out.push(`<li>${formatInline(ul[1])}</li>`);
      }
      continue;
    }

    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ol) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${formatInline(ol[1])}</li>`);
      continue;
    }

    if (line.trim() === '') {
      closeLists();
      continue;
    }

    closeLists();
    out.push(`<p>${formatInline(line)}</p>`);
  }

  closeLists();
  if (inCode) {
    out.push(`<pre><code>${esc(codeLines.join('\n'))}</code></pre>`);
  }
  return out.length > 0 ? out.join('') : `<p style="color:var(--np-text-ter);">暂无 Markdown 内容</p>`;
}

let tabSeq = 1;

function createBlankTab(mode: DocMode = 'plain'): NotepadTab {
  return {
    id: `np-tab-${tabSeq++}`,
    title: '无标题',
    path: null,
    text: '',
    dirty: false,
    eol: 'CRLF',
    mode,
    mdPreview: false,
    selStart: 0,
    selEnd: 0,
    scrollTop: 0,
    undoStack: [],
    redoStack: [],
    handle: null,
    generation: 0,
  };
}

export const notepadApp: WinAppModule = {
  mount(ctx: WinAppHostContext): WinAppLifecycle {
    const { container, shell, wid } = ctx;
    const hostWindow = container.closest<HTMLElement>('.w11-window');
    const titlebar = hostWindow?.querySelector<HTMLElement>('.w11-win-titlebar');
    const originalTitle = titlebar?.querySelector<HTMLElement>('.w11-win-title');
    let titleContent: HTMLElement | null = null;

    let prefs = loadPrefs();
    let tabs: NotepadTab[] = [];
    let activeTabId = '';
    let inSettings = false;
    let themeExpanded = false;
    let fontExpanded = true;

    let zoom = 100;
    let openMenu: OpenMenu = null;
    let tabContextMenu: { tabId: string; x: number; y: number } | null = null;

    // Find & Replace state
    let findOpen = false;
    let replaceExpanded = false;
    let findQuery = '';
    let replaceText = '';
    let matchCase = false;
    let wholeWord = false;
    let wrapAround = true;
    let findMatches: Array<{ start: number; end: number }> = [];
    let activeMatchIndex = -1;

    // Modals
    let goToOpen = false;
    let goToValue = '1';
    let closeConfirmTabId: string | null = null;

    let sessionSaveTimer: number | null = null;

    // Initialize tabs (restore session if enabled & no explicit openPath)
    const initialPath = typeof ctx.launchArgs?.openPath === 'string' ? ctx.launchArgs.openPath : null;
    if (!initialPath && prefs.restoreSession) {
      try {
        const saved = notepadKv.get<PersistedTab[]>(SESSION_KEY);
        if (Array.isArray(saved) && saved.length > 0) {
          tabs = saved.slice(0, 12).map((s) => ({
            ...createBlankTab(s.mode === 'markdown' ? 'markdown' : 'plain'),
            title: s.title || '无标题',
            path: s.path || null,
            text: typeof s.text === 'string' ? s.text : '',
            dirty: Boolean(s.dirty),
            eol: s.eol === 'LF' || s.eol === 'CR' ? s.eol : 'CRLF',
          }));
        }
      } catch {
        // Fallback to blank tab
      }
    }
    if (tabs.length === 0) {
      tabs = [createBlankTab('plain')];
    }
    activeTabId = tabs[0].id;

    function getActiveTab(): NotepadTab {
      return tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    }

    function applyThemeAttribute() {
      if (!hostWindow) return;
      if (prefs.theme === 'system') hostWindow.removeAttribute('data-np-theme');
      else hostWindow.setAttribute('data-np-theme', prefs.theme);
    }

    function scheduleSessionPersist() {
      if (!prefs.restoreSession) return;
      if (sessionSaveTimer !== null) window.clearTimeout(sessionSaveTimer);
      sessionSaveTimer = window.setTimeout(() => {
        try {
          const payload: PersistedTab[] = tabs.map((t) => ({
            title: t.title,
            path: t.path,
            text: t.text,
            dirty: t.dirty,
            eol: t.eol,
            mode: t.mode,
          }));
          notepadKv.set(SESSION_KEY, payload);
        } catch {
          // Ignore quota issues
        }
      }, 400);
    }

    function addRecentFile(path: string) {
      const next = [path, ...prefs.recentFiles.filter((p) => p !== path)].slice(0, 8);
      prefs = { ...prefs, recentFiles: next };
      savePrefs(prefs);
    }

    function captureEditorSnapshot() {
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (!ed) return;
      const tab = getActiveTab();
      tab.selStart = ed.selectionStart ?? 0;
      tab.selEnd = ed.selectionEnd ?? 0;
      tab.scrollTop = ed.scrollTop;
    }

    function syncWindowTitle() {
      const tab = getActiveTab();
      shell.setWindowTitle(wid, `${tab.dirty ? '*' : ''}${tab.title} - 记事本`);
    }

    // Inject Tabbed Titlebar into hostWindow titlebar
    if (titlebar) {
      originalTitle?.style.setProperty('display', 'none');
      titleContent = document.createElement('div');
      titleContent.className = 'np-titlebar';
      const controls = titlebar.querySelector('.w11-win-controls');
      titlebar.insertBefore(titleContent, controls);
    }

    function renderTitlebar() {
      if (!titleContent) return;
      if (inSettings) {
        titleContent.className = 'np-titlebar is-settings';
        titleContent.innerHTML = `
          <button type="button" class="np-tb-back" data-np-exit-settings aria-label="返回编辑器" title="返回">${NP_ICONS.back}</button>
          <span class="np-tb-appicon">${shell.renderAppIcon('notepad', 16)}</span>
          <span class="np-tb-settings-title">记事本</span>
        `;
        return;
      }

      titleContent.className = 'np-titlebar';
      titleContent.innerHTML = `
        <span class="np-tb-appicon">${shell.renderAppIcon('notepad', 16)}</span>
        <div class="np-tabs-strip" role="tablist" aria-label="打开的文档">
          ${tabs
            .map((t) => {
              const isActive = t.id === activeTabId;
              return `
                <div class="np-tab${isActive ? ' is-active' : ''}${t.dirty ? ' is-dirty' : ''}" role="tab" aria-selected="${isActive}" data-np-tab="${t.id}" title="${esc(t.path || t.title)}">
                  <span class="np-tab-label">${esc(t.title)}</span>
                  <button type="button" class="np-tab-close" data-np-close-tab="${t.id}" aria-label="关闭 ${esc(t.title)}">
                    ${t.dirty ? '<span class="np-tab-dot"></span>' : ''}
                    <span class="np-tab-x">${NP_ICONS.close}</span>
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
        <button type="button" class="np-tab-add" data-np-new-tab title="新建标签页 (Ctrl+N)" aria-label="新建标签页">${NP_ICONS.plus}</button>
      `;
    }

    function syncTabDirtyDom(tab: NotepadTab) {
      const tabEl = titleContent?.querySelector<HTMLElement>(`[data-np-tab="${tab.id}"]`);
      if (!tabEl) return;
      const hadDirty = tabEl.classList.contains('is-dirty');
      if (hadDirty !== tab.dirty) {
        renderTitlebar();
      }
    }

    function computeMatches(text: string): Array<{ start: number; end: number }> {
      if (!findQuery) return [];
      const matches: Array<{ start: number; end: number }> = [];
      const hay = matchCase ? text : text.toLowerCase();
      const needle = matchCase ? findQuery : findQuery.toLowerCase();
      if (!needle) return [];
      let pos = 0;
      const wordChar = /[\p{L}\p{N}_]/u;
      while (pos <= hay.length - needle.length) {
        const idx = hay.indexOf(needle, pos);
        if (idx === -1) break;
        const end = idx + needle.length;
        let ok = true;
        if (wholeWord) {
          const before = idx > 0 ? text[idx - 1] : '';
          const after = end < text.length ? text[end] : '';
          if ((before && wordChar.test(before)) || (after && wordChar.test(after))) ok = false;
        }
        if (ok) matches.push({ start: idx, end });
        pos = idx + Math.max(1, needle.length);
      }
      return matches;
    }

    function updateMatchCounterDom() {
      const tab = getActiveTab();
      findMatches = computeMatches(tab.text);
      if (findMatches.length === 0) activeMatchIndex = -1;
      else if (activeMatchIndex >= findMatches.length) activeMatchIndex = 0;
      const counter = container.querySelector<HTMLElement>('[data-np-find-count]');
      if (counter) {
        if (!findQuery) counter.textContent = '';
        else if (findMatches.length === 0) counter.textContent = '无结果';
        else counter.textContent = `${activeMatchIndex >= 0 ? activeMatchIndex + 1 : 1} / ${findMatches.length}`;
      }
    }

    function scrollEditorToIndex(ed: HTMLTextAreaElement, index: number) {
      const before = ed.value.slice(0, index);
      const lineIdx = before.split('\n').length - 1;
      const computed = window.getComputedStyle(ed);
      const lineH = parseFloat(computed.lineHeight) || 22;
      const targetTop = Math.max(0, lineIdx * lineH - ed.clientHeight * 0.35);
      ed.scrollTop = targetTop;
    }

    function jumpToMatch(direction: 1 | -1) {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      findMatches = computeMatches(tab.text);
      if (findMatches.length === 0) {
        activeMatchIndex = -1;
        updateMatchCounterDom();
        return;
      }

      const cursor = ed ? (direction === 1 ? ed.selectionEnd : ed.selectionStart) : tab.selStart;
      let nextIdx = -1;
      if (direction === 1) {
        nextIdx = findMatches.findIndex((m) => m.start >= cursor);
        if (nextIdx === -1) nextIdx = wrapAround ? 0 : findMatches.length - 1;
      } else {
        for (let i = findMatches.length - 1; i >= 0; i--) {
          if (findMatches[i].end <= cursor && !(ed && findMatches[i].start === ed.selectionStart && findMatches[i].end === ed.selectionEnd)) {
            nextIdx = i;
            break;
          }
        }
        if (nextIdx === -1) nextIdx = wrapAround ? findMatches.length - 1 : 0;
      }

      activeMatchIndex = nextIdx;
      const m = findMatches[nextIdx];
      if (ed && m) {
        ed.focus();
        ed.setSelectionRange(m.start, m.end);
        scrollEditorToIndex(ed, m.start);
        tab.selStart = m.start;
        tab.selEnd = m.end;
        syncStatusBar();
      }
      updateMatchCounterDom();
    }

    function pushUndo(tab: NotepadTab) {
      tab.undoStack.push(tab.text);
      if (tab.undoStack.length > 80) tab.undoStack.shift();
      tab.redoStack = [];
    }

    function replaceCurrentMatch() {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (!findQuery || !ed) return;
      findMatches = computeMatches(tab.text);
      if (findMatches.length === 0) return;

      const curSel = tab.text.slice(ed.selectionStart, ed.selectionEnd);
      const isSelectedMatch = matchCase ? curSel === findQuery : curSel.toLowerCase() === findQuery.toLowerCase();
      if (!isSelectedMatch) {
        jumpToMatch(1);
        return;
      }

      pushUndo(tab);
      const start = ed.selectionStart;
      const end = ed.selectionEnd;
      tab.text = tab.text.slice(0, start) + replaceText + tab.text.slice(end);
      tab.dirty = true;
      ed.value = tab.text;
      const afterPos = start + replaceText.length;
      ed.setSelectionRange(afterPos, afterPos);
      tab.selStart = afterPos;
      tab.selEnd = afterPos;
      syncTabDirtyDom(tab);
      syncWindowTitle();
      syncStatusBar();
      syncMdPreview();
      scheduleSessionPersist();
      jumpToMatch(1);
    }

    function replaceAllMatches() {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (!findQuery) return;
      const matches = computeMatches(tab.text);
      if (matches.length === 0) return;

      pushUndo(tab);
      let out = '';
      let last = 0;
      for (const m of matches) {
        out += tab.text.slice(last, m.start) + replaceText;
        last = m.end;
      }
      out += tab.text.slice(last);
      tab.text = out;
      tab.dirty = true;
      if (ed) {
        ed.value = out;
        ed.setSelectionRange(0, 0);
      }
      syncTabDirtyDom(tab);
      syncWindowTitle();
      syncStatusBar();
      syncMdPreview();
      updateMatchCounterDom();
      scheduleSessionPersist();
    }

    function applyMarkdownAction(kind: string) {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (!ed) return;
      const start = ed.selectionStart ?? 0;
      const end = ed.selectionEnd ?? start;
      const selected = tab.text.slice(start, end);

      pushUndo(tab);
      let replacement = selected;
      let nextStart = start;
      let nextEnd = end;

      const wrapPair = (prefix: string, suffix: string, placeholder: string) => {
        if (selected.startsWith(prefix) && selected.endsWith(suffix) && selected.length >= prefix.length + suffix.length) {
          replacement = selected.slice(prefix.length, selected.length - suffix.length);
          nextStart = start;
          nextEnd = start + replacement.length;
        } else {
          const core = selected || placeholder;
          replacement = `${prefix}${core}${suffix}`;
          nextStart = start + prefix.length;
          nextEnd = nextStart + core.length;
        }
      };

      const prefixLines = (prefix: string, numbered = false) => {
        const lineStart = tab.text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const lineEndRaw = tab.text.indexOf('\n', end);
        const lineEnd = lineEndRaw === -1 ? tab.text.length : lineEndRaw;
        const block = tab.text.slice(lineStart, lineEnd);
        const nextBlock = block
          .split('\n')
          .map((l, idx) => (numbered ? `${idx + 1}. ${l}` : `${prefix}${l}`))
          .join('\n');
        tab.text = tab.text.slice(0, lineStart) + nextBlock + tab.text.slice(lineEnd);
        tab.mode = 'markdown';
        tab.dirty = true;
        ed.value = tab.text;
        ed.focus();
        ed.setSelectionRange(lineStart, lineStart + nextBlock.length);
        tab.selStart = lineStart;
        tab.selEnd = lineStart + nextBlock.length;
        syncTabDirtyDom(tab);
        syncWindowTitle();
        syncStatusBar();
        syncMdPreview();
        scheduleSessionPersist();
      };

      if (kind === 'h1') { prefixLines('# '); return; }
      if (kind === 'h2') { prefixLines('## '); return; }
      if (kind === 'h3') { prefixLines('### '); return; }
      if (kind === 'quote') { prefixLines('> '); return; }
      if (kind === 'ul') { prefixLines('- '); return; }
      if (kind === 'ol') { prefixLines('', true); return; }
      if (kind === 'todo') { prefixLines('- [ ] '); return; }

      if (kind === 'bold') wrapPair('**', '**', '粗体文本');
      else if (kind === 'italic') wrapPair('*', '*', '斜体文本');
      else if (kind === 'strike') wrapPair('~~', '~~', '删除线文本');
      else if (kind === 'code') wrapPair('```\n', '\n```', '代码内容');
      else if (kind === 'link') {
        const label = selected || '链接标题';
        replacement = `[${label}](https://)`;
        nextStart = start + label.length + 3;
        nextEnd = nextStart + 8;
      } else if (kind === 'table') {
        replacement = `\n| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n`;
        nextStart = start + 1;
        nextEnd = start + replacement.length;
      } else if (kind === 'clear') {
        const target = selected || tab.text;
        const cleaned = target
          .replace(/^#{1,6}\s+/gm, '')
          .replace(/^>\s?/gm, '')
          .replace(/^[-*+]\s+(\[[ xX]\]\s+)?/gm, '')
          .replace(/\*\*(.+?)\*\*/g, '$1')
          .replace(/\*(.+?)\*/g, '$1')
          .replace(/~~(.+?)~~/g, '$1')
          .replace(/`([^`]+)`/g, '$1');
        if (!selected) {
          tab.text = cleaned;
          ed.value = cleaned;
          tab.dirty = true;
          syncTabDirtyDom(tab);
          syncWindowTitle();
          syncStatusBar();
          syncMdPreview();
          scheduleSessionPersist();
          return;
        }
        replacement = cleaned;
        nextStart = start;
        nextEnd = start + replacement.length;
      }

      tab.text = tab.text.slice(0, start) + replacement + tab.text.slice(end);
      tab.mode = 'markdown';
      tab.dirty = true;
      ed.value = tab.text;
      ed.focus();
      ed.setSelectionRange(nextStart, nextEnd);
      tab.selStart = nextStart;
      tab.selEnd = nextEnd;
      syncTabDirtyDom(tab);
      syncWindowTitle();
      syncStatusBar();
      syncMdPreview();
      scheduleSessionPersist();
    }

    function syncMdPreview() {
      const preview = container.querySelector<HTMLElement>('[data-np-md-preview]');
      if (!preview) return;
      preview.innerHTML = renderMarkdownSafe(getActiveTab().text);
    }

    function syncStatusBar() {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      const posStart = ed ? (ed.selectionStart ?? 0) : tab.selStart;
      const posEnd = ed ? (ed.selectionEnd ?? posStart) : tab.selEnd;
      const before = tab.text.slice(0, posStart);
      const lines = before.split('\n');
      const lineNum = lines.length;
      const colNum = (lines[lines.length - 1]?.length ?? 0) + 1;
      const selLen = Math.abs(posEnd - posStart);

      const posEl = container.querySelector<HTMLElement>('[data-np-sb-pos]');
      if (posEl) posEl.textContent = `行 ${lineNum}，列 ${colNum}`;

      const countEl = container.querySelector<HTMLElement>('[data-np-sb-count]');
      if (countEl) {
        countEl.textContent = selLen > 0 ? `已选 ${selLen} 个字符，共 ${tab.text.length} 个字符` : `${tab.text.length} 个字符`;
      }

      const modeEl = container.querySelector<HTMLElement>('[data-np-sb-mode]');
      if (modeEl) modeEl.textContent = tab.mode === 'markdown' ? 'Markdown' : '纯文本';

      const zoomEl = container.querySelector<HTMLElement>('[data-np-sb-zoom]');
      if (zoomEl) zoomEl.textContent = `${zoom}%`;

      const eolEl = container.querySelector<HTMLElement>('[data-np-sb-eol]');
      if (eolEl) eolEl.textContent = eolLabel(tab.eol);
    }

    function getEditorStyleString(): string {
      const px = Math.round(prefs.fontSize * (zoom / 100));
      const weight = prefs.fontStyle === 'bold' || prefs.fontStyle === 'bold-italic' ? '700' : '400';
      const style = prefs.fontStyle === 'italic' || prefs.fontStyle === 'bold-italic' ? 'italic' : 'normal';
      return `font-family:${getFontStack(prefs.fontFamily)};font-size:${px}px;font-weight:${weight};font-style:${style};`;
    }

    function addTab(mode: DocMode = 'plain') {
      captureEditorSnapshot();
      const next = createBlankTab(mode);
      tabs.push(next);
      activeTabId = next.id;
      inSettings = false;
      openMenu = null;
      scheduleSessionPersist();
      render();
      container.querySelector<HTMLTextAreaElement>('[data-np-editor]')?.focus();
    }

    function switchTab(id: string) {
      if (id === activeTabId && !inSettings) return;
      captureEditorSnapshot();
      activeTabId = id;
      inSettings = false;
      openMenu = null;
      render();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (ed) {
        const t = getActiveTab();
        ed.focus();
        ed.setSelectionRange(t.selStart, t.selEnd);
        ed.scrollTop = t.scrollTop;
      }
    }

    function forceCloseTab(id: string) {
      const idx = tabs.findIndex((t) => t.id === id);
      if (idx === -1) return;
      const [removed] = tabs.splice(idx, 1);
      removed.generation++;
      removed.handle?.close();
      if (tabs.length === 0) {
        const fresh = createBlankTab('plain');
        tabs.push(fresh);
        activeTabId = fresh.id;
      } else if (activeTabId === id) {
        activeTabId = tabs[Math.max(0, idx - 1)].id;
      }
      closeConfirmTabId = null;
      scheduleSessionPersist();
      render();
    }

    function requestCloseTab(id: string) {
      const tab = tabs.find((t) => t.id === id);
      if (!tab) return;
      if (tab.dirty && tab.text.length > 0) {
        closeConfirmTabId = id;
        render();
        return;
      }
      forceCloseTab(id);
    }

    async function loadFileIntoTab(path: string, targetTab?: NotepadTab) {
      let tab = targetTab ?? getActiveTab();
      // If active tab has content and isn't the same file, open in a fresh tab (just like Win11 Notepad!)
      if (!targetTab && (tab.text.length > 0 || tab.path) && tab.path !== path) {
        const existing = tabs.find((t) => t.path === path);
        if (existing) {
          switchTab(existing.id);
          return;
        }
        tab = createBlankTab(path.toLowerCase().endsWith('.md') ? 'markdown' : 'plain');
        tabs.push(tab);
        activeTabId = tab.id;
      }

      const req = ++tab.generation;
      try {
        const next = await shell.openVirtualFile(path);
        let res;
        try {
          res = await next.read();
        } finally {
          if (!res || req !== tab.generation) next.close();
        }
        if (req !== tab.generation) return;
        tab.handle?.close();
        tab.handle = next;
        tab.path = res.path;
        tab.title = res.name;
        tab.eol = detectEol(res.content);
        tab.text = normalizeText(res.content);
        tab.mode = res.name.toLowerCase().endsWith('.md') ? 'markdown' : 'plain';
        tab.dirty = false;
        tab.undoStack = [];
        tab.redoStack = [];
        tab.selStart = 0;
        tab.selEnd = 0;
        tab.scrollTop = 0;
        inSettings = false;
        addRecentFile(res.path);
        scheduleSessionPersist();
        render();
      } catch (err) {
        if (req !== tab.generation) return;
        void shell
          .showNotification({
            title: '记事本无法打开文件',
            body: err instanceof Error ? err.message : String(err),
          })
          .catch(() => {});
      }
    }

    async function saveTab(tab: NotepadTab, forceSaveAs = false): Promise<boolean> {
      let targetPath = forceSaveAs ? null : tab.path;
      let targetName = tab.title;
      if (!targetPath) {
        const defaultName =
          tab.title === '无标题'
            ? tab.mode === 'markdown'
              ? '无标题.md'
              : '无标题.txt'
            : tab.title;
        const picked = await shell.showSaveFileDialog({
          defaultFileName: defaultName,
          initialPath: 'C:\\Users\\Administrator\\桌面',
        });
        if (!picked) return false;
        targetPath = picked.path;
        targetName = picked.name;
      }

      const req = ++tab.generation;
      try {
        const serialized = serializeWithEol(tab.text, tab.eol);
        const res = await shell.writeVirtualFile(targetPath, serialized);
        if (req !== tab.generation) return false;
        if (res.path !== tab.path || !tab.handle) {
          const next = await shell.openVirtualFile(res.path);
          if (req !== tab.generation) {
            next.close();
            return false;
          }
          tab.handle?.close();
          tab.handle = next;
        }
        tab.path = res.path;
        tab.title = res.name || targetName;
        tab.dirty = false;
        addRecentFile(res.path);
        scheduleSessionPersist();
        renderTitlebar();
        syncWindowTitle();
        return true;
      } catch (err) {
        void shell
          .showNotification({
            title: '记事本保存失败',
            body: err instanceof Error ? err.message : String(err),
          })
          .catch(() => {});
        return false;
      }
    }

    async function openFilePicker() {
      try {
        const picked = await shell.showOpenFileDialog({ extensions: SUPPORTED_EXTS });
        if (!picked) return;
        if (prefs.openMode === 'window' && (getActiveTab().text.length > 0 || getActiveTab().path)) {
          shell.openApp('notepad', { openPath: picked.path });
          return;
        }
        await loadFileIntoTab(picked.path);
      } catch {
        // User cancelled or dialog unavailable
      }
    }

    function insertTextAtCursor(snippet: string) {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (!ed) return;
      pushUndo(tab);
      const start = ed.selectionStart ?? tab.text.length;
      const end = ed.selectionEnd ?? start;
      tab.text = tab.text.slice(0, start) + snippet + tab.text.slice(end);
      tab.dirty = true;
      ed.value = tab.text;
      const nextPos = start + snippet.length;
      ed.focus();
      ed.setSelectionRange(nextPos, nextPos);
      tab.selStart = nextPos;
      tab.selEnd = nextPos;
      syncTabDirtyDom(tab);
      syncWindowTitle();
      syncStatusBar();
      syncMdPreview();
      scheduleSessionPersist();
    }

    function openFindBar(expandReplace: boolean) {
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (ed && ed.selectionEnd > ed.selectionStart) {
        const sel = tab.text.slice(ed.selectionStart, ed.selectionEnd);
        if (!sel.includes('\n') && sel.length <= 80) findQuery = sel;
      }
      findOpen = true;
      replaceExpanded = expandReplace;
      inSettings = false;
      openMenu = null;
      render();
      window.setTimeout(() => {
        const inp = container.querySelector<HTMLInputElement>('[data-np-find-input]');
        inp?.focus();
        inp?.select();
      }, 0);
    }

    function executeGoToLine() {
      const n = Math.max(1, parseInt(goToValue, 10) || 1);
      const tab = getActiveTab();
      const lines = tab.text.split('\n');
      const clamped = Math.min(n, lines.length);
      let offset = 0;
      for (let i = 0; i < clamped - 1; i++) offset += lines[i].length + 1;
      goToOpen = false;
      tab.selStart = offset;
      tab.selEnd = offset;
      render();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (ed) {
        ed.focus();
        ed.setSelectionRange(offset, offset);
        scrollEditorToIndex(ed, offset);
        syncStatusBar();
      }
    }

    function printDocument() {
      const tab = getActiveTab();
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      if (doc) {
        doc.open();
        doc.write(
          `<!doctype html><html><head><title>${esc(tab.title)}</title><style>body{font-family:${getFontStack(prefs.fontFamily)};font-size:${prefs.fontSize}px;white-space:pre-wrap;margin:24px;color:#000;}</style></head><body>${esc(tab.text)}</body></html>`,
        );
        doc.close();
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      }
      window.setTimeout(() => frame.remove(), 1500);
    }

    function renderMenuDropdown(): string {
      const tab = getActiveTab();
      if (openMenu === 'file') {
        return `
          <div class="np-dropdown" role="menu">
            <button type="button" class="np-dd-item" data-np-cmd="new-tab"><span class="np-dd-label">新建标签页</span><span class="np-dd-key">Ctrl+N</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="new-window"><span class="np-dd-label">新建窗口</span><span class="np-dd-key">Ctrl+Shift+N</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="new-md-tab"><span class="np-dd-label">“新建 Markdown”选项卡</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="open"><span class="np-dd-label">打开</span><span class="np-dd-key">Ctrl+O</span></button>
            <div class="np-dd-sub">
              <button type="button" class="np-dd-item"><span class="np-dd-label">最近使用</span>${NP_ICONS.chevronRight}</button>
              <div class="np-dd-submenu">
                ${
                  prefs.recentFiles.length > 0
                    ? prefs.recentFiles
                        .map((p) => {
                          const name = p.split(/[\\/]/).pop() || p;
                          return `<button type="button" class="np-dd-item" data-np-open-recent="${esc(p)}" title="${esc(p)}"><span class="np-dd-label">${esc(name)}</span></button>`;
                        })
                        .join('')
                    : `<button type="button" class="np-dd-item" disabled><span class="np-dd-label">暂无最近文件</span></button>`
                }
              </div>
            </div>
            <button type="button" class="np-dd-item" data-np-cmd="save"><span class="np-dd-label">保存</span><span class="np-dd-key">Ctrl+S</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="save-as"><span class="np-dd-label">另存为</span><span class="np-dd-key">Ctrl+Shift+S</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="save-all"><span class="np-dd-label">全部保存</span><span class="np-dd-key">Ctrl+Alt+S</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="print"><span class="np-dd-label">打印</span><span class="np-dd-key">Ctrl+P</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="close-tab"><span class="np-dd-label">关闭选项卡</span><span class="np-dd-key">Ctrl+W</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="close-window"><span class="np-dd-label">关闭窗口</span><span class="np-dd-key">Ctrl+Shift+W</span></button>
          </div>
        `;
      }

      if (openMenu === 'edit') {
        return `
          <div class="np-dropdown" role="menu">
            <button type="button" class="np-dd-item" data-np-cmd="undo" ${tab.undoStack.length === 0 ? 'disabled' : ''}><span class="np-dd-label">撤销</span><span class="np-dd-key">Ctrl+Z</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="redo" ${tab.redoStack.length === 0 ? 'disabled' : ''}><span class="np-dd-label">重做</span><span class="np-dd-key">Ctrl+Y</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="cut"><span class="np-dd-label">剪切</span><span class="np-dd-key">Ctrl+X</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="copy"><span class="np-dd-label">复制</span><span class="np-dd-key">Ctrl+C</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="paste"><span class="np-dd-label">粘贴</span><span class="np-dd-key">Ctrl+V</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="delete"><span class="np-dd-label">删除</span><span class="np-dd-key">Del</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="find"><span class="np-dd-label">查找</span><span class="np-dd-key">Ctrl+F</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="find-next"><span class="np-dd-label">查找下一个</span><span class="np-dd-key">F3</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="find-prev"><span class="np-dd-label">查找上一个</span><span class="np-dd-key">Shift+F3</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="replace"><span class="np-dd-label">替换</span><span class="np-dd-key">Ctrl+H</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="goto"><span class="np-dd-label">转到</span><span class="np-dd-key">Ctrl+G</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="select-all"><span class="np-dd-label">全选</span><span class="np-dd-key">Ctrl+A</span></button>
            <button type="button" class="np-dd-item" data-np-cmd="time-date"><span class="np-dd-label">时间/日期</span><span class="np-dd-key">F5</span></button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="open-font"><span class="np-dd-label">字体</span></button>
          </div>
        `;
      }

      if (openMenu === 'view') {
        return `
          <div class="np-dropdown" role="menu">
            <div class="np-dd-sub">
              <button type="button" class="np-dd-item"><span class="np-dd-check"></span><span class="np-dd-label">缩放</span>${NP_ICONS.chevronRight}</button>
              <div class="np-dd-submenu">
                <button type="button" class="np-dd-item" data-np-cmd="zoom-in"><span class="np-dd-label">放大</span><span class="np-dd-key">Ctrl++</span></button>
                <button type="button" class="np-dd-item" data-np-cmd="zoom-out"><span class="np-dd-label">缩小</span><span class="np-dd-key">Ctrl+-</span></button>
                <button type="button" class="np-dd-item" data-np-cmd="zoom-reset"><span class="np-dd-label">还原默认缩放</span><span class="np-dd-key">Ctrl+0</span></button>
              </div>
            </div>
            <button type="button" class="np-dd-item" data-np-cmd="toggle-statusbar">
              <span class="np-dd-check">${prefs.showStatusBar ? NP_ICONS.check : ''}</span>
              <span class="np-dd-label">状态栏</span>
            </button>
            <button type="button" class="np-dd-item" data-np-cmd="toggle-wrap">
              <span class="np-dd-check">${prefs.wordWrap ? NP_ICONS.check : ''}</span>
              <span class="np-dd-label">自动换行</span>
            </button>
            <div class="np-dd-sep"></div>
            <button type="button" class="np-dd-item" data-np-cmd="toggle-md-preview">
              <span class="np-dd-check">${tab.mdPreview ? NP_ICONS.check : ''}</span>
              <span class="np-dd-label">Markdown 分栏预览</span>
            </button>
          </div>
        `;
      }

      return '';
    }

    function renderSettingsView(): string {
      const themeLabel = prefs.theme === 'dark' ? '深色' : prefs.theme === 'light' ? '浅色' : '使用系统设置';
      const styleLabel =
        prefs.fontStyle === 'bold'
          ? '粗体'
          : prefs.fontStyle === 'italic'
            ? '斜体'
            : prefs.fontStyle === 'bold-italic'
              ? '粗斜体'
              : '常规';
      const fontPreviewStyle = `font-family:${getFontStack(prefs.fontFamily)};font-size:${Math.min(32, prefs.fontSize)}px;font-weight:${
        prefs.fontStyle === 'bold' || prefs.fontStyle === 'bold-italic' ? '700' : '400'
      };font-style:${prefs.fontStyle === 'italic' || prefs.fontStyle === 'bold-italic' ? 'italic' : 'normal'};`;

      return `
        <div class="np-settings-page">
          <h1 class="np-settings-header">设置</h1>
          <div class="np-settings-grid">
            <div class="np-settings-col">
              <div class="np-settings-group-title">外观</div>
              <div class="np-set-card">
                <div class="np-set-row is-clickable" data-np-toggle-theme-exp>
                  <span class="np-set-ico">${NP_ICONS.palette}</span>
                  <div class="np-set-copy">
                    <strong>应用主题</strong>
                    <small>选择要显示的应用主题（当前：${themeLabel}）</small>
                  </div>
                  ${themeExpanded ? NP_ICONS.chevronUp : NP_ICONS.chevronDown}
                </div>
                ${
                  themeExpanded
                    ? `<div class="np-set-body">
                        <label class="np-radio-item"><input type="radio" name="npTheme" data-np-set-theme="light" ${prefs.theme === 'light' ? 'checked' : ''} /><span>浅色</span></label>
                        <label class="np-radio-item"><input type="radio" name="npTheme" data-np-set-theme="dark" ${prefs.theme === 'dark' ? 'checked' : ''} /><span>深色</span></label>
                        <label class="np-radio-item"><input type="radio" name="npTheme" data-np-set-theme="system" ${prefs.theme === 'system' ? 'checked' : ''} /><span>使用系统设置</span></label>
                      </div>`
                    : ''
                }
              </div>

              <div class="np-settings-group-title">文本格式</div>
              <div class="np-set-card">
                <div class="np-set-row is-clickable" data-np-toggle-font-exp>
                  <span class="np-set-ico">${NP_ICONS.font}</span>
                  <div class="np-set-copy">
                    <strong>字体</strong>
                    <small>${esc(prefs.fontFamily)} · ${styleLabel} · ${prefs.fontSize} px</small>
                  </div>
                  ${fontExpanded ? NP_ICONS.chevronUp : NP_ICONS.chevronDown}
                </div>
                ${
                  fontExpanded
                    ? `<div class="np-set-body">
                        <div class="np-font-controls">
                          <select class="np-select" data-np-font-family aria-label="字体系列">
                            ${FONT_FAMILIES.map((f) => `<option value="${esc(f.value)}" ${prefs.fontFamily === f.value ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}
                          </select>
                          <select class="np-select" data-np-font-style aria-label="字体样式">
                            <option value="normal" ${prefs.fontStyle === 'normal' ? 'selected' : ''}>常规</option>
                            <option value="italic" ${prefs.fontStyle === 'italic' ? 'selected' : ''}>斜体</option>
                            <option value="bold" ${prefs.fontStyle === 'bold' ? 'selected' : ''}>粗体</option>
                            <option value="bold-italic" ${prefs.fontStyle === 'bold-italic' ? 'selected' : ''}>粗斜体</option>
                          </select>
                          <select class="np-select" data-np-font-size aria-label="字号">
                            ${FONT_SIZES.map((s) => `<option value="${s}" ${prefs.fontSize === s ? 'selected' : ''}>${s}</option>`).join('')}
                          </select>
                        </div>
                        <div class="np-font-preview" style="${fontPreviewStyle}">AaBbYyZz 0123456789 记事本示例文本</div>
                      </div>`
                    : ''
                }
              </div>

              <div class="np-set-card">
                <div class="np-set-row">
                  <span class="np-set-ico">${NP_ICONS.wrap}</span>
                  <div class="np-set-copy">
                    <strong>自动换行</strong>
                    <small>默认情况下，在窗口中调整文本</small>
                  </div>
                  <label class="np-switch-wrap" data-np-toggle-wrap-pref>
                    <span class="np-switch${prefs.wordWrap ? ' is-on' : ''}" role="switch" aria-checked="${prefs.wordWrap}"></span>
                    <span>${prefs.wordWrap ? '开' : '关'}</span>
                  </label>
                </div>
              </div>

              <div class="np-set-card">
                <div class="np-set-row">
                  <span class="np-set-ico">${NP_ICONS.format}</span>
                  <div class="np-set-copy">
                    <strong>格式设置</strong>
                    <small>在菜单栏中显示轻量 Markdown 排版工具栏</small>
                  </div>
                  <label class="np-switch-wrap" data-np-toggle-fmt-pref>
                    <span class="np-switch${prefs.showFormatBar ? ' is-on' : ''}" role="switch" aria-checked="${prefs.showFormatBar}"></span>
                    <span>${prefs.showFormatBar ? '开' : '关'}</span>
                  </label>
                </div>
              </div>

              <div class="np-settings-group-title">打开记事本</div>
              <div class="np-set-card">
                <div class="np-set-row">
                  <span class="np-set-ico">${NP_ICONS.openDoc}</span>
                  <div class="np-set-copy">
                    <strong>打开文件</strong>
                    <small>选择从对话框打开新文件时的默认位置</small>
                  </div>
                  <select class="np-select" data-np-open-mode aria-label="打开文件方式">
                    <option value="tab" ${prefs.openMode === 'tab' ? 'selected' : ''}>在新选项卡中打开</option>
                    <option value="window" ${prefs.openMode === 'window' ? 'selected' : ''}>在新窗口中打开</option>
                  </select>
                </div>
              </div>

              <div class="np-set-card">
                <div class="np-set-row">
                  <span class="np-set-ico">${NP_ICONS.history}</span>
                  <div class="np-set-copy">
                    <strong>启动记事本时</strong>
                    <small>自动保留并恢复上次会话中的选项卡与未保存草稿</small>
                  </div>
                  <label class="np-switch-wrap" data-np-toggle-session-pref>
                    <span class="np-switch${prefs.restoreSession ? ' is-on' : ''}" role="switch" aria-checked="${prefs.restoreSession}"></span>
                    <span>${prefs.restoreSession ? '开' : '关'}</span>
                  </label>
                </div>
              </div>
            </div>

            <aside class="np-about-col">
              <h3>关于此应用</h3>
              <p>WinOnWeb 记事本 11.2609<br/>纯浏览器多标签文本与 Markdown 编辑器，完整接入虚拟磁盘 C: 与本地挂载盘 D:。</p>
              <div class="np-shortcut-list">
                <div><span>新建标签页</span><kbd>Ctrl+N</kbd></div>
                <div><span>打开 / 保存</span><kbd>Ctrl+O / S</kbd></div>
                <div><span>查找 / 替换</span><kbd>Ctrl+F / H</kbd></div>
                <div><span>转到指定行</span><kbd>Ctrl+G</kbd></div>
                <div><span>插入时间日期</span><kbd>F5</kbd></div>
                <div><span>缩放文本</span><kbd>Ctrl + / - / 0</kbd></div>
                <div><span>关闭选项卡</span><kbd>Ctrl+W</kbd></div>
              </div>
            </aside>
          </div>
        </div>
      `;
    }

    function renderFindBar(): string {
      if (!findOpen) return '';
      return `
        <div class="np-find-bar" role="region" aria-label="查找和替换">
          <div class="np-find-row">
            <button type="button" class="np-find-expand" data-np-toggle-replace title="${replaceExpanded ? '收起替换' : '展开替换'}" aria-label="切换替换">
              ${replaceExpanded ? NP_ICONS.chevronUp : NP_ICONS.chevronDown}
            </button>
            <div class="np-find-input-wrap">
              <input type="text" data-np-find-input value="${esc(findQuery)}" placeholder="查找" autocomplete="off" />
              <span class="np-find-count" data-np-find-count></span>
            </div>
            <button type="button" class="np-find-btn" data-np-find-prev title="查找上一个 (Shift+F3)" aria-label="查找上一个">${NP_ICONS.arrowUp}</button>
            <button type="button" class="np-find-btn" data-np-find-next title="查找下一个 (F3)" aria-label="查找下一个">${NP_ICONS.arrowDown}</button>
            <button type="button" class="np-find-btn${matchCase ? ' is-on' : ''}" data-np-find-case title="区分大小写">Aa</button>
            <button type="button" class="np-find-btn${wholeWord ? ' is-on' : ''}" data-np-find-word title="全字匹配">ab</button>
            <button type="button" class="np-find-btn" data-np-find-close title="关闭 (Esc)" aria-label="关闭查找">${NP_ICONS.close}</button>
          </div>
          ${
            replaceExpanded
              ? `<div class="np-find-row">
                  <span style="width:28px;flex-shrink:0;"></span>
                  <div class="np-find-input-wrap">
                    <input type="text" data-np-replace-input value="${esc(replaceText)}" placeholder="替换" autocomplete="off" />
                  </div>
                  <button type="button" class="np-find-btn is-pill" data-np-replace-one>替换</button>
                  <button type="button" class="np-find-btn is-pill" data-np-replace-all>全部替换</button>
                </div>`
              : ''
          }
        </div>
      `;
    }

    function renderDialogs(): string {
      if (goToOpen) {
        return `
          <div class="np-dialog-backdrop" data-np-dialog-backdrop>
            <div class="np-dialog" role="dialog" aria-modal="true" aria-label="转到行">
              <div class="np-dialog-body">
                <h3>转到行</h3>
                <p>输入行号（1 - ${getActiveTab().text.split('\n').length}）：</p>
                <input type="number" min="1" class="np-dialog-input" data-np-goto-input value="${esc(goToValue)}" />
              </div>
              <div class="np-dialog-footer">
                <button type="button" class="w11-ctrl-btn is-accent" data-np-goto-submit>转到</button>
                <button type="button" class="w11-ctrl-btn" data-np-dialog-cancel>取消</button>
              </div>
            </div>
          </div>
        `;
      }

      if (closeConfirmTabId) {
        const target = tabs.find((t) => t.id === closeConfirmTabId);
        const name = target?.title ?? '无标题';
        return `
          <div class="np-dialog-backdrop" data-np-dialog-backdrop>
            <div class="np-dialog" role="dialog" aria-modal="true" aria-label="记事本">
              <div class="np-dialog-body">
                <h3>记事本</h3>
                <p>是否要保存对“${esc(name)}”的更改？</p>
              </div>
              <div class="np-dialog-footer">
                <button type="button" class="w11-ctrl-btn is-accent" data-np-confirm-save>保存</button>
                <button type="button" class="w11-ctrl-btn" data-np-confirm-discard>不保存</button>
                <button type="button" class="w11-ctrl-btn" data-np-dialog-cancel>取消</button>
              </div>
            </div>
          </div>
        `;
      }

      return '';
    }

    function renderTabContextMenu(): string {
      if (!tabContextMenu) return '';
      const tab = tabs.find((t) => t.id === tabContextMenu?.tabId);
      if (!tab) return '';
      return `
        <div class="np-ctx-menu" style="left:${tabContextMenu.x}px;top:${tabContextMenu.y}px;" role="menu">
          <button type="button" class="np-dd-item" data-np-ctx="close" data-np-ctx-id="${tab.id}"><span class="np-dd-label">关闭选项卡</span></button>
          <button type="button" class="np-dd-item" data-np-ctx="close-others" data-np-ctx-id="${tab.id}" ${tabs.length <= 1 ? 'disabled' : ''}><span class="np-dd-label">关闭其他选项卡</span></button>
          <button type="button" class="np-dd-item" data-np-ctx="close-right" data-np-ctx-id="${tab.id}"><span class="np-dd-label">关闭右侧选项卡</span></button>
          ${
            tab.path
              ? `<div class="np-dd-sep"></div>
                 <button type="button" class="np-dd-item" data-np-ctx="copy-path" data-np-ctx-id="${tab.id}"><span class="np-dd-label">复制文件路径</span></button>`
              : ''
          }
        </div>
      `;
    }

    function render() {
      applyThemeAttribute();
      renderTitlebar();
      syncWindowTitle();

      const tab = getActiveTab();
      if (inSettings) {
        container.innerHTML = `<div class="np-root">${renderSettingsView()}</div>`;
        return;
      }

      const menuDropdown = renderMenuDropdown();

      container.innerHTML = `
        <div class="np-root">
          <div class="np-menubar" role="menubar">
            <div class="np-menu-group">
              <div style="position:relative;">
                <button type="button" class="np-menu-trigger${openMenu === 'file' ? ' is-open' : ''}" data-np-menu="file">文件</button>
                ${openMenu === 'file' ? menuDropdown : ''}
              </div>
              <div style="position:relative;">
                <button type="button" class="np-menu-trigger${openMenu === 'edit' ? ' is-open' : ''}" data-np-menu="edit">编辑</button>
                ${openMenu === 'edit' ? menuDropdown : ''}
              </div>
              <div style="position:relative;">
                <button type="button" class="np-menu-trigger${openMenu === 'view' ? ' is-open' : ''}" data-np-menu="view">查看</button>
                ${openMenu === 'view' ? menuDropdown : ''}
              </div>
            </div>

            ${
              prefs.showFormatBar
                ? `<div class="np-fmt-bar" aria-label="格式工具栏">
                    <div style="position:relative;">
                      <button type="button" class="np-fmt-btn${openMenu === 'heading' ? ' is-open' : ''}" data-np-menu="heading" title="标题与区块">
                        <span style="font-weight:600;font-size:12px;">H1</span>${NP_ICONS.chevronDown}
                      </button>
                      ${
                        openMenu === 'heading'
                          ? `<div class="np-dropdown is-compact">
                              <button type="button" class="np-dd-item" data-np-fmt="h1"><span class="np-dd-label" style="font-weight:700;font-size:15px;">标题 1</span></button>
                              <button type="button" class="np-dd-item" data-np-fmt="h2"><span class="np-dd-label" style="font-weight:600;font-size:13.5px;">标题 2</span></button>
                              <button type="button" class="np-dd-item" data-np-fmt="h3"><span class="np-dd-label" style="font-weight:600;font-size:12.5px;">标题 3</span></button>
                              <div class="np-dd-sep"></div>
                              <button type="button" class="np-dd-item" data-np-fmt="quote"><span class="np-dd-label">引用</span></button>
                              <button type="button" class="np-dd-item" data-np-fmt="code"><span class="np-dd-label">代码块</span></button>
                            </div>`
                          : ''
                      }
                    </div>
                    <div style="position:relative;">
                      <button type="button" class="np-fmt-btn${openMenu === 'list' ? ' is-open' : ''}" data-np-menu="list" title="列表">
                        ${NP_ICONS.list}${NP_ICONS.chevronDown}
                      </button>
                      ${
                        openMenu === 'list'
                          ? `<div class="np-dropdown is-compact">
                              <button type="button" class="np-dd-item" data-np-fmt="ul"><span class="np-dd-label">项目符号列表</span></button>
                              <button type="button" class="np-dd-item" data-np-fmt="ol"><span class="np-dd-label">编号列表</span></button>
                              <button type="button" class="np-dd-item" data-np-fmt="todo"><span class="np-dd-label">任务清单</span></button>
                            </div>`
                          : ''
                      }
                    </div>
                    <button type="button" class="np-fmt-btn" data-np-fmt="bold" title="粗体 (Ctrl+B)"><strong style="font-size:13px;">B</strong></button>
                    <button type="button" class="np-fmt-btn" data-np-fmt="italic" title="斜体 (Ctrl+I)"><em style="font-family:Georgia,serif;font-size:13.5px;">I</em></button>
                    <button type="button" class="np-fmt-btn" data-np-fmt="strike" title="删除线"><span style="text-decoration:line-through;font-size:12.5px;">S</span></button>
                    <button type="button" class="np-fmt-btn" data-np-fmt="link" title="插入链接">${NP_ICONS.link}</button>
                    <button type="button" class="np-fmt-btn" data-np-fmt="table" title="插入表格">${NP_ICONS.table}</button>
                    <button type="button" class="np-fmt-btn" data-np-fmt="clear" title="清除格式">${NP_ICONS.clearFmt}</button>
                  </div>`
                : ''
            }

            <div class="np-menubar-right">
              ${
                tab.mode === 'markdown'
                  ? `<button type="button" class="np-icon-btn${tab.mdPreview ? ' is-active' : ''}" data-np-cmd="toggle-md-preview" title="切换 Markdown 分栏预览" aria-label="Markdown 预览">${NP_ICONS.preview}</button>`
                  : ''
              }
              <button type="button" class="np-icon-btn" data-np-open-settings title="设置" aria-label="设置">${NP_ICONS.gear}</button>
            </div>
          </div>

          <div class="np-stage${tab.mdPreview ? ' is-split' : ''}">
            ${renderFindBar()}
            <textarea
              data-np-editor
              class="np-editor ${prefs.wordWrap ? 'is-wrap' : 'no-wrap'}"
              spellcheck="false"
              style="${getEditorStyleString()}"
            ></textarea>
            ${
              tab.mdPreview
                ? `<div class="np-md-preview" data-np-md-preview>${renderMarkdownSafe(tab.text)}</div>`
                : ''
            }
          </div>

          ${
            prefs.showStatusBar
              ? `<footer class="np-statusbar">
                  <div class="np-sb-left">
                    <button type="button" class="np-sb-cell is-btn" data-np-cmd="goto" title="转到指定行 (Ctrl+G)" data-np-sb-pos>行 1，列 1</button>
                    <span class="np-sb-sep"></span>
                    <span class="np-sb-cell" data-np-sb-count>0 个字符</span>
                    <span class="np-sb-sep"></span>
                    <button type="button" class="np-sb-cell is-btn" data-np-toggle-mode title="切换纯文本 / Markdown 模式" data-np-sb-mode>${tab.mode === 'markdown' ? 'Markdown' : '纯文本'}</button>
                  </div>
                  <div class="np-sb-right">
                    <button type="button" class="np-sb-cell is-btn" data-np-cmd="zoom-reset" title="点击还原 100% 缩放" data-np-sb-zoom>${zoom}%</button>
                    <span class="np-sb-sep"></span>
                    <div style="position:relative;">
                      <button type="button" class="np-sb-cell is-btn" data-np-menu="eol" title="切换换行符格式" data-np-sb-eol>${eolLabel(tab.eol)}</button>
                      ${
                        openMenu === 'eol'
                          ? `<div class="np-dropdown is-compact is-up">
                              <button type="button" class="np-dd-item" data-np-set-eol="CRLF"><span class="np-dd-check">${tab.eol === 'CRLF' ? NP_ICONS.check : ''}</span><span class="np-dd-label">Windows (CRLF)</span></button>
                              <button type="button" class="np-dd-item" data-np-set-eol="LF"><span class="np-dd-check">${tab.eol === 'LF' ? NP_ICONS.check : ''}</span><span class="np-dd-label">Unix (LF)</span></button>
                              <button type="button" class="np-dd-item" data-np-set-eol="CR"><span class="np-dd-check">${tab.eol === 'CR' ? NP_ICONS.check : ''}</span><span class="np-dd-label">Macintosh (CR)</span></button>
                            </div>`
                          : ''
                      }
                    </div>
                    <span class="np-sb-sep"></span>
                    <span class="np-sb-cell">UTF-8</span>
                  </div>
                </footer>`
              : ''
          }
          ${renderDialogs()}
          ${renderTabContextMenu()}
        </div>
      `;

      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
      if (ed) {
        ed.value = tab.text;
        ed.scrollTop = tab.scrollTop;
        ed.addEventListener('input', () => {
          const cur = getActiveTab();
          if (cur.undoStack[cur.undoStack.length - 1] !== cur.text) {
            cur.undoStack.push(cur.text);
            if (cur.undoStack.length > 80) cur.undoStack.shift();
            cur.redoStack = [];
          }
          cur.text = ed.value;
          cur.selStart = ed.selectionStart ?? 0;
          cur.selEnd = ed.selectionEnd ?? 0;
          if (!cur.dirty) {
            cur.dirty = true;
            syncTabDirtyDom(cur);
            syncWindowTitle();
          }
          syncStatusBar();
          if (cur.mdPreview) syncMdPreview();
          if (findOpen) updateMatchCounterDom();
          scheduleSessionPersist();
        });
        ed.addEventListener('keyup', syncStatusBar);
        ed.addEventListener('click', () => {
          if (openMenu) {
            openMenu = null;
            captureEditorSnapshot();
            render();
            return;
          }
          syncStatusBar();
        });
        ed.addEventListener('select', syncStatusBar);
        ed.addEventListener('wheel', (ev) => {
          if (!ev.ctrlKey) return;
          ev.preventDefault();
          zoom = Math.max(50, Math.min(300, zoom + (ev.deltaY < 0 ? 10 : -10)));
          ed.style.fontSize = `${Math.round(prefs.fontSize * (zoom / 100))}px`;
          syncStatusBar();
        }, { passive: false });
      }

      syncStatusBar();
      if (findOpen) updateMatchCounterDom();
    }

    async function runCommand(cmd: string) {
      openMenu = null;
      const tab = getActiveTab();
      const ed = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');

      if (cmd === 'new-tab') { addTab('plain'); return; }
      if (cmd === 'new-md-tab') { addTab('markdown'); return; }
      if (cmd === 'new-window') { shell.openApp('notepad'); return; }
      if (cmd === 'open') { await openFilePicker(); return; }
      if (cmd === 'save') { await saveTab(tab, false); render(); return; }
      if (cmd === 'save-as') { await saveTab(tab, true); render(); return; }
      if (cmd === 'save-all') {
        for (const t of tabs) {
          if (t.dirty) await saveTab(t, false);
        }
        render();
        return;
      }
      if (cmd === 'print') { printDocument(); return; }
      if (cmd === 'close-tab') { requestCloseTab(tab.id); return; }
      if (cmd === 'close-window') { shell.closeWindow(wid); return; }

      if (cmd === 'undo' && tab.undoStack.length > 0) {
        tab.redoStack.push(tab.text);
        tab.text = tab.undoStack.pop()!;
        tab.dirty = true;
        render();
        return;
      }
      if (cmd === 'redo' && tab.redoStack.length > 0) {
        tab.undoStack.push(tab.text);
        tab.text = tab.redoStack.pop()!;
        tab.dirty = true;
        render();
        return;
      }
      if (cmd === 'cut' && ed) {
        const s = ed.selectionStart, e = ed.selectionEnd;
        if (e > s) {
          void navigator.clipboard?.writeText(tab.text.slice(s, e)).catch(() => {});
          pushUndo(tab);
          tab.text = tab.text.slice(0, s) + tab.text.slice(e);
          tab.dirty = true;
          tab.selStart = s;
          tab.selEnd = s;
          render();
        }
        return;
      }
      if (cmd === 'copy' && ed) {
        const s = ed.selectionStart, e = ed.selectionEnd;
        if (e > s) void navigator.clipboard?.writeText(tab.text.slice(s, e)).catch(() => {});
        render();
        return;
      }
      if (cmd === 'paste') {
        try {
          const clip = await navigator.clipboard.readText();
          if (clip) insertTextAtCursor(clip);
        } catch {
          // Clipboard permission denied
        }
        return;
      }
      if (cmd === 'delete' && ed) {
        const s = ed.selectionStart, e = ed.selectionEnd;
        if (e > s) {
          pushUndo(tab);
          tab.text = tab.text.slice(0, s) + tab.text.slice(e);
          tab.dirty = true;
          tab.selStart = s;
          tab.selEnd = s;
          render();
        }
        return;
      }
      if (cmd === 'find') { openFindBar(false); return; }
      if (cmd === 'replace') { openFindBar(true); return; }
      if (cmd === 'find-next') { if (!findOpen) openFindBar(false); else jumpToMatch(1); return; }
      if (cmd === 'find-prev') { if (!findOpen) openFindBar(false); else jumpToMatch(-1); return; }
      if (cmd === 'goto') {
        const curLine = tab.text.slice(0, ed?.selectionStart ?? tab.selStart).split('\n').length;
        goToValue = String(curLine);
        goToOpen = true;
        render();
        window.setTimeout(() => {
          const inp = container.querySelector<HTMLInputElement>('[data-np-goto-input]');
          inp?.focus();
          inp?.select();
        }, 0);
        return;
      }
      if (cmd === 'select-all') {
        render();
        const nextEd = container.querySelector<HTMLTextAreaElement>('[data-np-editor]');
        if (nextEd) {
          nextEd.focus();
          nextEd.select();
          syncStatusBar();
        }
        return;
      }
      if (cmd === 'time-date') {
        render();
        insertTextAtCursor(formatDateTimeNow());
        return;
      }
      if (cmd === 'open-font') {
        captureEditorSnapshot();
        inSettings = true;
        fontExpanded = true;
        render();
        return;
      }
      if (cmd === 'zoom-in') { zoom = Math.min(300, zoom + 10); render(); return; }
      if (cmd === 'zoom-out') { zoom = Math.max(50, zoom - 10); render(); return; }
      if (cmd === 'zoom-reset') { zoom = 100; render(); return; }
      if (cmd === 'toggle-statusbar') {
        prefs = { ...prefs, showStatusBar: !prefs.showStatusBar };
        savePrefs(prefs);
        render();
        return;
      }
      if (cmd === 'toggle-wrap') {
        prefs = { ...prefs, wordWrap: !prefs.wordWrap };
        savePrefs(prefs);
        render();
        return;
      }
      if (cmd === 'toggle-md-preview') {
        tab.mode = 'markdown';
        tab.mdPreview = !tab.mdPreview;
        render();
      }
    }

    async function handleContainerClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      if (tabContextMenu && !target.closest('.np-ctx-menu')) {
        tabContextMenu = null;
        render();
        return;
      }

      const menuBtn = target.closest<HTMLElement>('[data-np-menu]');
      if (menuBtn?.dataset.npMenu) {
        event.stopPropagation();
        captureEditorSnapshot();
        const next = menuBtn.dataset.npMenu as OpenMenu;
        openMenu = openMenu === next ? null : next;
        render();
        return;
      }

      const cmdBtn = target.closest<HTMLElement>('[data-np-cmd]');
      if (cmdBtn?.dataset.npCmd) {
        await runCommand(cmdBtn.dataset.npCmd);
        return;
      }

      const recentBtn = target.closest<HTMLElement>('[data-np-open-recent]');
      if (recentBtn?.dataset.npOpenRecent) {
        openMenu = null;
        await loadFileIntoTab(recentBtn.dataset.npOpenRecent);
        return;
      }

      const fmtBtn = target.closest<HTMLElement>('[data-np-fmt]');
      if (fmtBtn?.dataset.npFmt) {
        openMenu = null;
        applyMarkdownAction(fmtBtn.dataset.npFmt);
        if (container.querySelector('.np-dropdown')) render();
        return;
      }

      const eolBtn = target.closest<HTMLElement>('[data-np-set-eol]');
      if (eolBtn?.dataset.npSetEol) {
        const tab = getActiveTab();
        tab.eol = eolBtn.dataset.npSetEol as EolMode;
        tab.dirty = true;
        openMenu = null;
        scheduleSessionPersist();
        render();
        return;
      }

      if (target.closest('[data-np-toggle-mode]')) {
        const tab = getActiveTab();
        tab.mode = tab.mode === 'markdown' ? 'plain' : 'markdown';
        if (tab.mode === 'plain') tab.mdPreview = false;
        scheduleSessionPersist();
        render();
        return;
      }

      if (target.closest('[data-np-open-settings]')) {
        captureEditorSnapshot();
        openMenu = null;
        inSettings = true;
        render();
        return;
      }

      // Settings page interactions
      if (target.closest('[data-np-toggle-theme-exp]')) {
        themeExpanded = !themeExpanded;
        render();
        return;
      }
      if (target.closest('[data-np-toggle-font-exp]')) {
        fontExpanded = !fontExpanded;
        render();
        return;
      }
      if (target.closest('[data-np-toggle-wrap-pref]')) {
        prefs = { ...prefs, wordWrap: !prefs.wordWrap };
        savePrefs(prefs);
        render();
        return;
      }
      if (target.closest('[data-np-toggle-fmt-pref]')) {
        prefs = { ...prefs, showFormatBar: !prefs.showFormatBar };
        savePrefs(prefs);
        render();
        return;
      }
      if (target.closest('[data-np-toggle-session-pref]')) {
        prefs = { ...prefs, restoreSession: !prefs.restoreSession };
        savePrefs(prefs);
        if (!prefs.restoreSession) notepadKv.remove(SESSION_KEY);
        else scheduleSessionPersist();
        render();
        return;
      }

      // Find & Replace controls
      if (target.closest('[data-np-toggle-replace]')) {
        replaceExpanded = !replaceExpanded;
        render();
        return;
      }
      if (target.closest('[data-np-find-next]')) { jumpToMatch(1); return; }
      if (target.closest('[data-np-find-prev]')) { jumpToMatch(-1); return; }
      if (target.closest('[data-np-find-case]')) {
        matchCase = !matchCase;
        render();
        updateMatchCounterDom();
        return;
      }
      if (target.closest('[data-np-find-word]')) {
        wholeWord = !wholeWord;
        render();
        updateMatchCounterDom();
        return;
      }
      if (target.closest('[data-np-find-close]')) {
        findOpen = false;
        render();
        container.querySelector<HTMLTextAreaElement>('[data-np-editor]')?.focus();
        return;
      }
      if (target.closest('[data-np-replace-one]')) { replaceCurrentMatch(); return; }
      if (target.closest('[data-np-replace-all]')) { replaceAllMatches(); return; }

      // Dialogs
      if (target.closest('[data-np-goto-submit]')) { executeGoToLine(); return; }
      if (target.closest('[data-np-confirm-save]') && closeConfirmTabId) {
        const t = tabs.find((x) => x.id === closeConfirmTabId);
        if (t && (await saveTab(t, false))) forceCloseTab(t.id);
        return;
      }
      if (target.closest('[data-np-confirm-discard]') && closeConfirmTabId) {
        forceCloseTab(closeConfirmTabId);
        return;
      }
      if (target.closest('[data-np-dialog-cancel]') || target.matches('[data-np-dialog-backdrop]')) {
        goToOpen = false;
        closeConfirmTabId = null;
        render();
        return;
      }

      // Tab context menu actions
      const ctxItem = target.closest<HTMLElement>('[data-np-ctx]');
      if (ctxItem?.dataset.npCtx && ctxItem.dataset.npCtxId) {
        const act = ctxItem.dataset.npCtx;
        const id = ctxItem.dataset.npCtxId;
        tabContextMenu = null;
        if (act === 'close') {
          requestCloseTab(id);
        } else if (act === 'close-others') {
          const keep = tabs.find((t) => t.id === id);
          if (keep) {
            tabs.filter((t) => t.id !== id).forEach((t) => t.handle?.close());
            tabs = [keep];
            activeTabId = keep.id;
            scheduleSessionPersist();
            render();
          }
        } else if (act === 'close-right') {
          const idx = tabs.findIndex((t) => t.id === id);
          if (idx >= 0) {
            tabs.slice(idx + 1).forEach((t) => t.handle?.close());
            tabs = tabs.slice(0, idx + 1);
            if (!tabs.some((t) => t.id === activeTabId)) activeTabId = id;
            scheduleSessionPersist();
            render();
          }
        } else if (act === 'copy-path') {
          const t = tabs.find((x) => x.id === id);
          if (t?.path) void navigator.clipboard?.writeText(t.path).catch(() => {});
          render();
        }
        return;
      }

      // Close open menu if clicking elsewhere
      if (openMenu && !target.closest('.np-dropdown')) {
        openMenu = null;
        captureEditorSnapshot();
        render();
      }
    }

    function handleContainerMouseover(event: Event) {
      if (!openMenu || openMenu === 'eol' || openMenu === 'heading' || openMenu === 'list') return;
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-np-menu]');
      const next = target?.dataset.npMenu;
      if (next && (next === 'file' || next === 'edit' || next === 'view') && next !== openMenu) {
        captureEditorSnapshot();
        openMenu = next;
        render();
      }
    }

    function handleContainerInput(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target instanceof HTMLInputElement && target.dataset.npFindInput !== undefined) {
        findQuery = target.value;
        activeMatchIndex = -1;
        updateMatchCounterDom();
      } else if (target instanceof HTMLInputElement && target.dataset.npReplaceInput !== undefined) {
        replaceText = target.value;
      } else if (target instanceof HTMLInputElement && target.dataset.npGotoInput !== undefined) {
        goToValue = target.value;
      }
    }

    function handleContainerChange(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target instanceof HTMLInputElement && target.dataset.npSetTheme) {
        prefs = { ...prefs, theme: target.dataset.npSetTheme as NotepadTheme };
        savePrefs(prefs);
        render();
      } else if (target instanceof HTMLSelectElement && target.dataset.npFontFamily !== undefined) {
        prefs = { ...prefs, fontFamily: target.value };
        savePrefs(prefs);
        render();
      } else if (target instanceof HTMLSelectElement && target.dataset.npFontStyle !== undefined) {
        prefs = { ...prefs, fontStyle: target.value as FontStyleMode };
        savePrefs(prefs);
        render();
      } else if (target instanceof HTMLSelectElement && target.dataset.npFontSize !== undefined) {
        prefs = { ...prefs, fontSize: Number(target.value) || 14 };
        savePrefs(prefs);
        render();
      } else if (target instanceof HTMLSelectElement && target.dataset.npOpenMode !== undefined) {
        prefs = { ...prefs, openMode: target.value === 'window' ? 'window' : 'tab' };
        savePrefs(prefs);
        render();
      }
    }

    function handleTitlebarClick(event: Event) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-np-exit-settings]')) {
        inSettings = false;
        render();
        return;
      }
      if (target.closest('[data-np-new-tab]')) {
        event.stopPropagation();
        addTab('plain');
        return;
      }
      const closeBtn = target.closest<HTMLElement>('[data-np-close-tab]');
      if (closeBtn?.dataset.npCloseTab) {
        event.stopPropagation();
        requestCloseTab(closeBtn.dataset.npCloseTab);
        return;
      }
      const tabEl = target.closest<HTMLElement>('[data-np-tab]');
      if (tabEl?.dataset.npTab) {
        switchTab(tabEl.dataset.npTab);
      }
    }

    function handleTitlebarAuxClick(event: MouseEvent) {
      if (event.button !== 1) return;
      const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-np-tab]');
      if (tabEl?.dataset.npTab) {
        event.preventDefault();
        requestCloseTab(tabEl.dataset.npTab);
      }
    }

    function handleTitlebarContextMenu(event: MouseEvent) {
      const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-np-tab]');
      if (!tabEl?.dataset.npTab) return;
      event.preventDefault();
      event.stopPropagation();
      tabContextMenu = { tabId: tabEl.dataset.npTab, x: event.clientX, y: event.clientY };
      render();
    }

    function handleTitlebarDblClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target || target.closest('[data-np-tab]') || target.closest('button')) return;
      if (!inSettings) {
        event.stopPropagation();
        addTab('plain');
      }
    }

    function handleKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (tabContextMenu) { tabContextMenu = null; render(); return; }
        if (openMenu) { openMenu = null; render(); return; }
        if (goToOpen || closeConfirmTabId) { goToOpen = false; closeConfirmTabId = null; render(); return; }
        if (findOpen) { findOpen = false; render(); container.querySelector<HTMLTextAreaElement>('[data-np-editor]')?.focus(); return; }
        if (inSettings) { inSettings = false; render(); return; }
      }

      if (goToOpen && event.key === 'Enter') {
        event.preventDefault();
        executeGoToLine();
        return;
      }

      if (findOpen && (event.target as HTMLElement | null)?.matches('[data-np-find-input]')) {
        if (event.key === 'Enter') {
          event.preventDefault();
          jumpToMatch(event.shiftKey ? -1 : 1);
          return;
        }
      }

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && event.shiftKey && key === 'n') { event.preventDefault(); void runCommand('new-window'); return; }
      if (mod && event.shiftKey && key === 's') { event.preventDefault(); void runCommand('save-as'); return; }
      if (mod && event.altKey && key === 's') { event.preventDefault(); void runCommand('save-all'); return; }
      if (mod && event.shiftKey && key === 'w') { event.preventDefault(); void runCommand('close-window'); return; }

      if (mod && !event.shiftKey && !event.altKey) {
        if (key === 'n' || key === 't') { event.preventDefault(); void runCommand('new-tab'); return; }
        if (key === 'o') { event.preventDefault(); void runCommand('open'); return; }
        if (key === 's') { event.preventDefault(); void runCommand('save'); return; }
        if (key === 'w') { event.preventDefault(); void runCommand('close-tab'); return; }
        if (key === 'f') { event.preventDefault(); openFindBar(false); return; }
        if (key === 'h') { event.preventDefault(); openFindBar(true); return; }
        if (key === 'g') { event.preventDefault(); void runCommand('goto'); return; }
        if (key === 'p') { event.preventDefault(); printDocument(); return; }
        if (key === '=' || key === '+') { event.preventDefault(); void runCommand('zoom-in'); return; }
        if (key === '-') { event.preventDefault(); void runCommand('zoom-out'); return; }
        if (key === '0') { event.preventDefault(); void runCommand('zoom-reset'); return; }
        if (key === 'b' && prefs.showFormatBar && !inSettings) { event.preventDefault(); applyMarkdownAction('bold'); return; }
        if (key === 'i' && prefs.showFormatBar && !inSettings) { event.preventDefault(); applyMarkdownAction('italic'); return; }
      }

      if (event.key === 'F3') {
        event.preventDefault();
        if (!findOpen) openFindBar(false);
        else jumpToMatch(event.shiftKey ? -1 : 1);
        return;
      }
      if (event.key === 'F5') {
        event.preventDefault();
        if (!inSettings) insertTextAtCursor(formatDateTimeNow());
      }
    }

    container.addEventListener('click', handleContainerClick);
    container.addEventListener('mouseover', handleContainerMouseover);
    container.addEventListener('input', handleContainerInput);
    container.addEventListener('change', handleContainerChange);
    hostWindow?.addEventListener('keydown', handleKeydown);
    titleContent?.addEventListener('click', handleTitlebarClick);
    titleContent?.addEventListener('auxclick', handleTitlebarAuxClick);
    titleContent?.addEventListener('contextmenu', handleTitlebarContextMenu);
    titleContent?.addEventListener('dblclick', handleTitlebarDblClick);

    render();

    if (initialPath) {
      void loadFileIntoTab(initialPath, tabs[0]);
    }

    return {
      onMessage: (channel, payload) => {
        if (channel === 'notepad:append' && typeof payload === 'string') {
          const tab = getActiveTab();
          pushUndo(tab);
          tab.text = tab.text ? `${tab.text}\n${payload}` : payload;
          tab.dirty = true;
          scheduleSessionPersist();
          render();
        } else if (channel === 'notepad:open' && typeof payload === 'string') {
          void loadFileIntoTab(payload);
        }
      },
      onAppRequest: (method, payload) => {
        const tab = getActiveTab();
        if (method === 'notepad.getText') {
          return { path: tab.path, fileName: tab.title, text: tab.text, dirty: tab.dirty };
        }
        if (method === 'notepad.appendText') {
          const line = typeof payload === 'string' ? payload : JSON.stringify(payload ?? '');
          pushUndo(tab);
          tab.text = tab.text ? `${tab.text}\n${line}` : line;
          tab.dirty = true;
          scheduleSessionPersist();
          render();
          return { ok: true, length: tab.text.length };
        }
        if (method === 'notepad.setText' && typeof payload === 'string') {
          pushUndo(tab);
          tab.text = payload;
          tab.dirty = true;
          scheduleSessionPersist();
          render();
          return { ok: true, length: tab.text.length };
        }
        throw new Error(`记事本不支持协同方法：${method}`);
      },
      destroy: () => {
        if (sessionSaveTimer !== null) window.clearTimeout(sessionSaveTimer);
        for (const t of tabs) {
          t.generation++;
          t.handle?.close();
        }
        hostWindow?.removeAttribute('data-np-theme');
        container.removeEventListener('click', handleContainerClick);
        container.removeEventListener('mouseover', handleContainerMouseover);
        container.removeEventListener('input', handleContainerInput);
        container.removeEventListener('change', handleContainerChange);
        hostWindow?.removeEventListener('keydown', handleKeydown);
        titleContent?.removeEventListener('click', handleTitlebarClick);
        titleContent?.removeEventListener('auxclick', handleTitlebarAuxClick);
        titleContent?.removeEventListener('contextmenu', handleTitlebarContextMenu);
        titleContent?.removeEventListener('dblclick', handleTitlebarDblClick);
        titleContent?.remove();
        originalTitle?.style.removeProperty('display');
      },
    };
  },
};
