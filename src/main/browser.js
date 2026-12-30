// The window and its tabs. Each web page is its own view, laid over the app's own screen (top bars and side panel).
import { BrowserWindow, WebContentsView, session, Menu, clipboard, shell, app, screen } from 'electron';
import path from 'node:path';
import { Page } from './page.js';
import { load, save } from './store.js';

export const SIZE = { strip: 42, bar: 52, marks: 38, find: 48, note: 46, panel: 324 };
const EDGE = 4;   // the coloured frame around a page an AI is using
export const INNER = { start: 'New tab', connect: 'Plug in an AI', activity: 'What AIs did', history: 'History', downloads: 'Downloads', bookmarks: 'Bookmarks', settings: 'Settings' };
export const ENGINES = { Google: 'https://www.google.com/search?q=', DuckDuckGo: 'https://duckduckgo.com/?q=', Bing: 'https://www.bing.com/search?q=' };
const TWO = /^(com|co|net|org|gov|edu|ac|asn|id|or|ne|go|gob|nom|ltd|plc|sch)$/, SHARED = /\.(github\.io|web\.app|pages\.dev|vercel\.app|netlify\.app|workers\.dev|onrender\.com|herokuapp\.com|blogspot\.com|wordpress\.com|wixsite\.com|myshopify\.com|azurewebsites\.net|cloudfront\.net|amazonaws\.com|firebaseapp\.com|glitch\.me|replit\.app|ngrok\.io|trycloudflare\.com)$/;

export class Browser {
  constructor({ ui, settings, guard, changed, visit, say, dev }) {
    Object.assign(this, { ui, settings, guard, changed, visit, say, dev });
    this.tabs = []; this.active = null; this.n = 0; this.closed = []; this.panel = true; this.find = null; this.note = null; this.full = false; this.pop = false; this.risky = new Set(); this.dropped = new Map();
    const w = load('window.json', { width: 1360, height: 860 });
    this.win = new BrowserWindow({ width: w.width, height: w.height, x: w.x, y: w.y, minWidth: 940, minHeight: 600, show: false, backgroundColor: '#ffffff', title: 'Plug Browser', icon: path.join(ui, 'icon.png'),
      titleBarStyle: 'hidden', ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 14, y: 14 } } : { titleBarOverlay: { color: '#e9edf2', symbolColor: '#17202b', height: SIZE.strip } }),
      webPreferences: { preload: path.join(ui, 'preload.cjs'), partition: 'ui', sandbox: true, contextIsolation: true, spellcheck: false } });
    if (w.max) this.win.maximize();
    this.win.setMenuBarVisibility(false);
    this.win.loadFile(path.join(ui, 'index.html'));
    this.mine = new Set(); const keepOut = wc => { this.mine.add(wc); wc.on('will-navigate', e => e.preventDefault()); wc.setWindowOpenHandler(() => ({ action: 'deny' })); }; keepOut(this.win.webContents); this.keepOut = keepOut;
    const own = this.own = file => { const v = new WebContentsView({ webPreferences: { preload: path.join(ui, 'preload.cjs'), partition: 'ui', sandbox: true, contextIsolation: true } }); v.setBackgroundColor('#00000000'); v.webContents.loadFile(path.join(ui, file)); keepOut(v.webContents); return v; };
    this.over = own('over.html'); this.drop = own('drop.html'); this.hand = own('hand.html');
    this.win.once('ready-to-show', () => { if (!process.env.PLUG_HIDDEN) this.win.show(); });
    const re = () => { this.layout(); this.keepWindow(); }; this.win.on('resize', re); this.win.on('move', () => this.keepWindow()); this.win.on('maximize', re); this.win.on('unmaximize', re);
    this.win.on('enter-full-screen', () => this.layout()); this.win.on('leave-full-screen', () => this.layout());
  }
  /// Brings the window up, wherever it was.
  open() { const w = this.win; if (w.isDestroyed()) return; if (w.isMinimized()) w.restore(); w.show(); w.focus(); }
  away() { return !this.win.isDestroyed() && !this.win.isVisible(); }
  /// Windows only draws pages of a window that is up. So for a picture while the window is minimised or closed to the clock, the page goes for a moment to a see-through window of its own that takes no clicks and no typing. The real window isn't touched.
  async peek(t, work) {
    if (!this.away() && !this.win.isMinimized()) return work();
    const { width, height } = t.view.getBounds(), wait = ms => new Promise(r => setTimeout(r, ms)); this.stage ||= new BrowserWindow({ show: false, frame: false, focusable: false, skipTaskbar: true, opacity: 0, title: '', hasShadow: false, enableLargerThanScreen: true, webPreferences: { partition: 'ui', sandbox: true } }); const s = this.stage;
    while (this.staged) await wait(30); this.staged = t;   // one page at a time
    const fit = async (h, ms) => { s.setContentSize(width, h); t.view.setBounds({ x: 0, y: 0, width, height: h }); await wait(ms); };
    try { s.setIgnoreMouseEvents(true); s.contentView.addChildView(t.view); t.view.setVisible(true); s.showInactive(); await fit(height, 150); return await work({ tall: h => fit(h, 400) }); }
    finally { this.staged = null; t.seen = undefined; if (!s.isDestroyed()) s.hide(); if (!t.gone && t.view && !this.win.isDestroyed()) { this.win.contentView.addChildView(t.view, 0); this.layout(); } }
  }
  keepWindow() { if (this.win.isMinimized() || this.win.isFullScreen()) return; const max = this.win.isMaximized(); save('window.json', { ...(max ? load('window.json', { width: 1360, height: 860 }) : this.win.getBounds()), max }); }

  // ---- addresses
  address(t) {
    t = String(t || '').trim(); if (!t) return '';
    if (/^(https?|file|view-source|about|chrome|data|blob|javascript|ftp):/i.test(t)) return t;
    if (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?([/?#]|$)/i.test(t)) return 'http://' + t;
    if (/^[^\s/?#]+\.[a-z\u00a1-\uffff-]{2,}(:\d+)?([/?#].*)?$/i.test(t) && !/@/.test(t.split('/')[0])) return 'https://' + t;
    return (ENGINES[this.settings().search] || ENGINES.Google) + encodeURIComponent(t);
  }
  siteOf(url) { try { const u = new URL(url); return u.host.replace(/^www\./, '') || u.protocol.replace(':', ''); } catch { return ''; } }
  base(url) { try { const u = new URL(url), h = u.hostname; if (/^[\d.]+$|:|^localhost$/.test(h) || SHARED.test(h)) return u.protocol + h + ':' + u.port; const p = h.split('.'); return p.slice(p.length > 2 && TWO.test(p.at(-2)) && p.at(-1).length === 2 ? -3 : -2).join('.'); } catch { return url; } }
  sameSite(a, b) { return this.base(a) === this.base(b); }

  // ---- tabs
  get(id) { return this.tabs.find(t => t.id === id); }
  now() { return this.get(this.active); }
  /// May an AI see this tab at all?
  allowed(t) { return t.kind === 'page' && !t.gone && (t.space === 'ai' || t.shared || this.settings().ai_sees === 'all'); }
  make({ url = '', inner = null, space = 'me', owner = null, from = null, at = null, show = true, contents = null, asleep = false } = {}) {
    const t = { id: ++this.n, kind: inner ? 'inner' : 'page', inner, space, owner, from, shared: false, title: inner ? INNER[inner] : '', url: '', icon: '', loading: false, error: null, console: [], made: Date.now(), touched: 0, zoom: 1, used: Date.now() };
    this.tabs.splice(at ?? this.tabs.length, 0, t);
    if (asleep) { t.nap = { entries: [{ url, title: this.siteOf(url) }], index: 0 }; t.url = url; } else {
    if (!inner) this.fill(t, contents);
    if (url) this.go(t, url); }
    if (show || !this.active && !asleep) this.show(t.id); else this.layout();
    return t;
  }
  fill(t, contents) {
    t.kind = 'page'; t.inner = null;
    t.view = new WebContentsView({ ...(contents ? { webContents: contents } : {}), webPreferences: { session: this.space(t.space), sandbox: true, contextIsolation: true, nodeIntegration: false, safeDialogs: true, plugins: true, spellcheck: true, backgroundThrottling: false, focusOnNavigation: false } });
    t.view.setBackgroundColor('#ffffff'); t.wc = t.view.webContents; t.page = new Page(t.wc); t.page.moved = (x, y) => this.point(t, x, y); t.page.lend = work => t.page.frames.size && this.staged !== t ? this.peek(t, work) : work();
    this.wire(t);
  }
  /// The window was closed to the clock, so nothing of the person's should be left playing out of sight.
  hush() { for (const t of this.tabs) if (t.space === 'me' && t.wc?.isCurrentlyAudible()) for (const f of t.wc.mainFrame.framesInSubtree) f.executeJavaScript('document.querySelectorAll("video,audio").forEach(m => m.pause())').catch(() => {}); }

  // ---- light mode: which tabs it covers, and putting ones nobody has used for a while to sleep
  /// 'ai' covers the AIs' own tabs, 'all' covers every tab. A tab whose pictures were asked for loads everything.
  light(t) { const l = this.settings().light; return !!t && (l === 'all' || l === 'ai' && t.space === 'ai'); }
  pictures(t) { if (!t?.wc) return; t.pictures = true; t.error = null; this.layout(); this.changed(); return t.wc.reload(); }
  /// The page goes and its memory with it; the tab stays, with its back and forward, and loads again when it is shown or an AI uses it.
  async sleep(t) {
    if (!t.wc || t.nap || t.error || !/^https?:/.test(t.url)) return false; const wc = t.wc, busy = () => t.gone || t.wc !== wc || t.id === this.active || t.loading || this.busy(t) || this.inUse(t); if (busy()) return false;
    if (await this.typed(t) || busy()) return false;   // never while something typed would be lost
    const h = wc.navigationHistory; t.nap = { entries: h.getAllEntries(), index: h.getActiveIndex(), refs: t.page.next }; try { t.page.detach(); } catch {} this.win.contentView.removeChildView(t.view); t.view = t.wc = t.page = null; t.seen = undefined; wc.close(); this.changed(); return true;
  }
  /// Fills a sleeping tab again. go: false when a new address is about to be opened in it anyway.
  wake(t, go = true) { if (!t?.nap) return; const n = t.nap; t.nap = null; this.fill(t); t.quiet = true; this.layout(); this.changed(); t.page.next = n.refs || 1; if (go) return t.wc.navigationHistory.restore({ entries: n.entries, index: n.index }).catch(() => {}); }
  rest(after = 5 * 60000) { const now = Date.now(); for (const t of this.tabs) if (this.light(t) && t.kind === 'page' && now - Math.max(t.used || 0, t.busy || 0, t.made) > after) this.sleep(t); }
  /// Something is going on in the tab that would be cut off: a download, a question, sound, a pop-up box.
  inUse(t) { return !!t.fetching || this.guard.asks.some(q => q.tab === t.id) || !!t.wc && (t.wc.isCurrentlyAudible() || t.wc.isDevToolsOpened() || !!t.page.dialog); }
  /// Is something typed or chosen in it that isn't sent yet? A page that can't answer counts as yes.
  async typed(t) { const wc = t.wc; if (!wc || t.error) return false; if (wc.isLoadingMainFrame()) return true; return wc.executeJavaScriptInIsolatedWorld(991, [{ code: `[...document.querySelectorAll('input,textarea,select,[contenteditable]')].some(e=>e.isContentEditable?e.textContent.trim():e.tagName==='SELECT'?[...e.options].some(o=>o.selected!==o.defaultSelected)&&e.selectedIndex>0:/^(checkbox|radio)$/.test(e.type)?e.checked!==e.defaultChecked:e.type!=='hidden'&&e.value!==e.defaultValue)` }]).catch(() => true); }

  // ---- closing tabs nobody has used for the seconds the person chose
  /// An AI's tab in front only counts as looked at once the person has picked it, clicked, scrolled or typed in it: the browser may have put it there by itself.
  due(t) {
    const s = this.settings(), now = Date.now(), ai = t.space === 'ai' || !!t.owner; if (t.gone || !s.close_idle || !ai && s.close_which !== 'all') return false;
    if (t.id === this.active && (!ai || t.picked && !this.away() && !this.win.isMinimized()) || this.guard.stopped || now - (t.busy || 0) < 2000 || this.inUse(t)) { t.kept = now; return false; }
    return now - Math.max(t.used, t.busy || 0, t.kept || 0, this.idleFrom || 0) >= s.close_after * 1000;
  }
  idle() {
    if (this.settings().close_idle) for (const t of [...this.tabs]) if (!t.leaving && this.due(t)) {
      t.leaving = true; const ai = t.space === 'ai' || !!t.owner;   // what an AI left in a box is no loss, what the person typed is
      (ai && !t.hands ? Promise.resolve(false) : this.typed(t)).then(typed => { t.leaving = false; if (typed) t.kept = Date.now(); else if (this.due(t)) { if (this.allowed(t)) { this.dropped.set(t.id, t.url); if (this.dropped.size > 300) this.dropped.delete(this.dropped.keys().next().value); } this.close(t.id); } });
    }
  }
  space(s) { return session.fromPartition(s === 'ai' ? 'persist:ai' : 'persist:me'); }
  wire(t) {
    const wc = t.wc, tell = () => this.changed();
    wc.on('page-title-updated', (_e, title) => { t.title = title; this.visit?.(t, true); tell(); });
    wc.on('page-favicon-updated', (_e, all) => { t.icon = all.find(u => /^(https?|data):/.test(u)) || ''; tell(); });
    wc.on('did-start-loading', () => { t.loading = true; tell(); }); wc.on('did-stop-loading', () => { t.loading = false; if (wc.getURL() && wc.getURL() !== 'about:blank') { t.quiet = false; t.title ||= wc.getTitle(); } tell(); });
    const went = (_e, url) => { if (url === 'about:blank' && (!t.url || t.quiet)) return; const was = t.url; t.url = url; t.error = null; if (was && !this.sameSite(was, url)) t.icon = ''; if (t.shared && !this.sameSite(t.sharedFor, url)) { t.shared = false; t.page.detach(); if (this.active === t.id) this.tell('The AI can\'t see this tab any more, because it moved to another site.'); } this.layout(); if (!t.quiet) this.visit?.(t); tell(); };
    wc.on('did-navigate', (e, url) => { t.loads = (t.loads || 0) + 1; if (!t.quiet) { t.icon = ''; t.title = ''; } t.console = []; went(e, url); }); wc.on('did-navigate-in-page', (e, url, main) => main && went(e, url));
    wc.on('did-fail-load', (_e, code, why, url, main) => {
      if (!main || code === -3) return;
      if (t.typed && /^https:/.test(url) && [-100, -101, -102, -104, -107, -118, -324].includes(code)) { t.typed = false; return void wc.loadURL(url.replace(/^https:/, 'http:')).catch(() => {}); }   // an address typed without http goes to https first
      t.url = url; t.error = { code, url, cert: code <= -200 && code > -220, text: plain(code, why) }; t.title = this.siteOf(url); this.layout(); tell();
    });
    wc.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit') return; t.error = { code: 0, url: t.url, text: 'The page crashed. Try it again.' }; t.page.on = false; this.layout(); tell(); });
    wc.on('console-message', e => { if (e.level === 'debug') return; t.console.push({ level: e.level, text: String(e.message).slice(0, 600) }); if (t.console.length > 60) t.console.shift(); });
    wc.on('found-in-page', (_e, r) => { if (this.find && this.active === t.id) { this.find.at = r.activeMatchOrdinal; this.find.of = r.matches; tell(); } });
    wc.on('enter-html-full-screen', () => { this.full = true; this.layout(); tell(); }); wc.on('leave-html-full-screen', () => { this.full = false; this.layout(); tell(); });
    wc.on('input-event', (_e, i) => { if (/^(mouseDown|mouseWheel|touchStart)$/.test(i.type) && !this.busy(t)) t.picked = true; if (/^(mouseDown|rawKeyDown|keyDown|touchStart|gestureTap)$/.test(i.type)) t.touched = Date.now(); });
    wc.on('focus', () => this.hideDrop()); wc.on('context-menu', (_e, p) => this.menu(t, p));
    wc.on('destroyed', () => { if (!t.gone && t.wc === wc && !this.win.isDestroyed()) this.close(t.id); });
    wc.on('will-prevent-unload', e => { e.preventDefault(); });   // leave the page, as the person or the AI asked
    const other = (e, url) => { if (/^(https?|about|blob|data|view-source|chrome-extension|chrome-error):/i.test(url) || (/^file:/i.test(url) && t.space === 'me' && !t.shared && !t.page.on)) return; e.preventDefault(); if (/^(file|chrome|devtools|javascript):/i.test(url)) return; if (t.space === 'ai' || Date.now() - t.touched > 3000) return; this.outside?.(t, url); };
    wc.on('will-navigate', e => other(e, e.url)); wc.on('will-redirect', e => other(e, e.url)); wc.on('will-frame-navigate', e => { if (!e.isMainFrame) other(e, e.url); });
    wc.setWindowOpenHandler(d => {
      if (!/^(https?|about|blob|data):/i.test(d.url || 'about:blank')) { if (d.url) other({ preventDefault() {} }, d.url); return { action: 'deny' }; }
      if (Date.now() - t.touched > 3000) { this.tell(`${this.siteOf(t.url)} tried to open a pop-up.`, { label: 'Open it', url: d.url, space: t.space }); return { action: 'deny' }; }
      const back = d.disposition === 'background-tab';
      return { action: 'allow', createWindow: options => {
        const f = this.make({ space: t.space, owner: t.owner, from: t.id, at: this.tabs.indexOf(t) + 1, contents: options.webContents, show: !back && this.active === t.id }); f.shared = t.shared; f.sharedFor = t.sharedFor; f.page.born = true;
        if (!options.webContents) this.go(f, d.url);   // a link that keeps the two pages strangers to each other: nothing has been opened yet
        return f.wc;
      } };
    });
  }
  go(t, url, typed = false) {
    if (t.kind === 'inner') this.fill(t); if (t.nap) this.wake(t, false); t.quiet = false;
    t.error = null; t.typed = typed; t.title = t.title || this.siteOf(url); if (!t.url) t.url = url; this.layout(); this.changed();
    return t.wc.loadURL(url).catch(() => {});   // what went wrong comes through did-fail-load
  }
  show(id) {
    const t = this.get(id); if (!t) return; this.wake(t); const last = this.now(); if (last && last !== t) { last.used = Date.now(); last.picked = false; } if (this.find) this.stopFind(); this.full = false;
    this.active = id; t.used = Date.now(); if (this.note?.once !== id) this.note = this.note?.keep ? this.note : null; this.layout();
    if (t.kind === 'page' && !t.error) t.wc.focus(); else this.win.webContents.focus(); this.changed();
  }
  close(id) {
    const i = this.tabs.findIndex(t => t.id === id), t = this.tabs[i]; if (!t) return; t.gone = true;
    if (t.kind === 'page' && t.url && t.space === 'me') { this.closed.push({ url: t.url, at: i }); if (this.closed.length > 25) this.closed.shift(); }
    this.tabs.splice(i, 1); this.guard.asks.filter(q => q.tab === id).forEach(q => this.guard.reply(q.id, false));
    if (this.active === id) { const n = this.get(t.from) || this.tabs[i] || this.tabs[i - 1]; this.active = null; if (n) this.show(n.id); else this.make({ inner: 'start' }); }
    if (t.view) { try { t.page.detach(); } catch {} this.win.contentView.removeChildView(t.view); try { t.wc.close(); } catch {} }
    this.layout(); this.changed();
  }
  reopen() { const c = this.closed.pop(); if (c) this.make({ url: c.url, at: Math.min(c.at, this.tabs.length) }); }
  inner(name) { const a = this.now(), had = this.tabs.find(t => t.inner === name && name !== 'start'); if (had) return this.show(had.id); if (a?.kind === 'inner' && a.inner === 'start') { a.inner = name; a.title = INNER[name]; this.changed(); this.layout(); } else this.make({ inner: name, at: this.tabs.indexOf(a) + 1 }); }
  move(id, to) { const i = this.tabs.findIndex(t => t.id === id); if (i < 0) return; const [t] = this.tabs.splice(i, 1); this.tabs.splice(Math.max(0, Math.min(to, this.tabs.length)), 0, t); this.changed(); }
  share(t, on) { if (t.kind !== 'page' || t.space === 'ai') return; t.shared = on; t.sharedFor = t.url; if (!on && t.page) { t.page.detach(); this.guard.asks.filter(q => q.tab === t.id).forEach(q => this.guard.reply(q.id, false)); } this.layout(); this.changed(); }

  // ---- where everything sits
  busy(t) { return !!t && !!t.busy && Date.now() - t.busy < 6000; }
  /// The size inside the window. Minimised it has none, so the last one counts and pages keep their shape.
  whole() { if (!this.win.isMinimized() || !this.inside) this.inside = this.win.getContentBounds(); return this.inside; }
  frame() {   // the part of the window that shows the page
    const { width, height } = this.whole(); if (this.full) return { x: 0, y: 0, width, height };
    const s = this.settings(); let y = SIZE.strip + SIZE.bar; if (s.show_bookmarks) y += SIZE.marks; if (this.find) y += SIZE.find; if (this.note) y += SIZE.note;
    return { x: 0, y, width: width - (this.panel ? SIZE.panel : 0), height: height - y };
  }
  layout() {
    if (this.win.isDestroyed()) return; const f = this.frame(), v = this.win.contentView, a = this.now(), whole = this.whole(), order = [];
    const front = a?.view && !a.error;
    for (const t of this.tabs) {
      if (!t.view || this.staged === t) continue; const top = front && t === a, e = !this.full && this.allowed(t) ? EDGE : 0;
      // a page an AI works in stays drawn while the person uses another tab: underneath it, or beside the window when one of the app's own screens is showing
      const b = { x: (top || front ? f.x : whole.width + 10) + e, y: f.y + e, width: Math.max(50, f.width - 2 * e), height: Math.max(50, f.height - 2 * e) }, was = t.view.getBounds();
      if (['x', 'y', 'width', 'height'].some(k => was[k] !== b[k])) t.view.setBounds(b);
      const see = !!(top || t.page.on); if (t.seen !== see) { t.view.setVisible(see); t.seen = see; }
      if (!top) order.push(t.view);
    }
    if (front && this.staged !== a) order.push(a.view); if (this.pointer) order.push(this.hand); if (this.said?.high && !this.full) { const w = Math.min(560, f.width - 40); this.saidBox.setBounds({ x: Math.round(f.x + (f.width - w) / 2), y: f.y + f.height - this.said.high - 14, width: w, height: this.said.high }); order.push(this.saidBox); } if (this.dropOpen) order.push(this.drop); if (this.pop) order.push(this.over);
    if (this.pop) this.over.setBounds({ x: 0, y: 0, width: whole.width, height: whole.height });
    // only touch the pile when it has changed, because moving a view takes the typing cursor away from it
    const have = v.children; for (const c of have) if (!order.includes(c)) v.removeChildView(c);
    const from = order.findIndex((c, i) => v.children[i] !== c); if (from >= 0) order.slice(from).forEach(c => v.addChildView(c));
  }
  point(t, x, y) {
    if (this.active !== t.id || t.error || this.pop) return; const b = t.view.getBounds(); const px = Math.round(b.x + x * t.wc.getZoomFactor()), py = Math.round(b.y + y * t.wc.getZoomFactor());
    this.hand.setBounds({ x: px - 3, y: py - 3, width: 150, height: 44 }); if (!this.pointer) { this.pointer = true; this.hand.webContents.send('say', 'who', this.guard.ais.find(x => this.guard.live.get(x.id)?.tab === t.id)?.name || 'AI'); this.layout(); }
    clearTimeout(this.handTimer); this.handTimer = setTimeout(() => { this.pointer = false; this.layout(); }, 1600);
  }
  /// An AI's words to the person, in a small box at the bottom of the page. Says whether they can see it now.
  async sayFor(name, id, text) {
    if (this.strip?.isVisible()) { this.bar(name, null, text); return true; }
    if (this.away() || this.win.isMinimized() || this.full) return false;
    if (!this.saidBox) { this.saidBox = this.own('said.html'); this.saidReady = new Promise(r => this.saidBox.webContents.once('did-finish-load', r)); }
    await this.saidReady; if (this.win.isDestroyed()) return false; this.said = { ai: id, at: Date.now(), read: 6000 + text.length * 60, high: this.said?.high || 0 }; this.saidBox.webContents.send('say', 'said', { name, text }); return true;
  }
  /// While an AI works in the person's other apps, a small bar over them says so, with a Stop button. Called with nothing it goes away.
  async bar(name, where, words) {
    if (!name) { this.barAt = 0; this.strip?.hide(); return; } this.barAt = Date.now(); const b = this.barHas = { ...(this.barHas?.name === name ? this.barHas : {}), name, ...(where ? { where } : {}), ...(words ? { words, until: Date.now() + 6000 + words.length * 60 } : {}) }; if (b.until < Date.now()) b.words = '';
    if (!this.strip) {
      const s = this.strip = new BrowserWindow({ show: false, width: 520, height: 92, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, title: '', webPreferences: { preload: path.join(this.ui, 'preload.cjs'), partition: 'ui', sandbox: true, contextIsolation: true } });
      this.keepOut(s.webContents); s.setAlwaysOnTop(true, 'pop-up-menu'); this.barReady = s.loadFile(path.join(this.ui, 'bar.html'));
    }
    await this.barReady; if (!this.barAt || this.strip.isDestroyed()) return; const w = screen.getPrimaryDisplay().workArea; if (!this.strip.isVisible()) { this.strip.setBounds({ x: Math.round(w.x + (w.width - 520) / 2), y: w.y + w.height - 100, width: 520, height: 92 }); this.strip.showInactive(); }
    this.strip.webContents.send('say', 'bar', this.barHas);
  }
  barFade() { if (this.barAt && Date.now() - this.barAt > 10000 && !(this.barHas.until > Date.now()) && !this.guard.asks.some(q => !q.tab)) this.bar(); }
  saidSize(h) { if (!this.said) return; this.said.high = Math.min(400, Math.max(40, Math.ceil(+h) || 0)); this.layout(); }
  unsay() { if (!this.said) return; this.said = null; this.layout(); }
  /// The words stay while the AI works, long enough to read, and a minute at most.
  fade() { const s = this.said; if (!s) return; const now = Date.now(), l = this.guard.live.get(s.ai) || {}; if (now - s.at > 60000 || now - s.at > s.read && !l.working && now - (l.at || 0) > 12000) this.unsay(); }
  tell(text, button = null, keep = false) { this.note = { text, button, keep, once: this.active }; this.layout(); this.changed(); }
  hideNote() { this.note = null; this.layout(); this.changed(); }

  // ---- find in page
  startFind() { const t = this.now(); if (t?.kind !== 'page' || t.error) return; this.find = this.find || { text: '', at: 0, of: 0 }; this.layout(); this.changed(); this.win.webContents.focus(); this.say('find'); }
  doFind(text, back = false, again = false) { const t = this.now(); if (!this.find || !t?.wc) return; this.find.text = text; if (!text) { t.wc.stopFindInPage('clearSelection'); this.find.at = this.find.of = 0; this.changed(); } else t.wc.findInPage(text, { forward: !back, findNext: !again }); }
  stopFind() { const t = this.now(); this.find = null; try { t?.wc?.stopFindInPage('keepSelection'); } catch {} this.layout(); this.changed(); }
  zoom(step) { const t = this.now(); if (!t?.wc) return; const all = [.25, .33, .5, .67, .75, .8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5], i = all.findIndex(z => Math.abs(z - t.wc.getZoomFactor()) < .02); t.zoom = step === 0 ? 1 : all[Math.max(0, Math.min(all.length - 1, (i < 0 ? 7 : i) + step))]; t.wc.setZoomFactor(t.zoom); this.changed(); }

  // ---- suggestions under the address box
  showDrop(items, x, width) { if (!items.length) return this.hideDrop(); this.dropOpen = true; this.drop.setBounds({ x: Math.round(x) - 12, y: SIZE.strip + SIZE.bar - 6, width: Math.round(width) + 24, height: items.length * 40 + 30 }); this.layout(); this.drop.webContents.send('say', 'drop', items); }
  hideDrop() { if (!this.dropOpen) return; this.dropOpen = false; this.layout(); }

  menu(t, p) {
    const wc = t.wc, m = [], add = (label, click, more = {}) => m.push({ label, click, ...more }), line = () => m.length && m.at(-1).type !== 'separator' && m.push({ type: 'separator' });
    const open = (url, show) => this.make({ url, space: t.space, owner: t.owner, from: t.id, at: this.tabs.indexOf(t) + 1, show });
    for (const s of p.dictionarySuggestions || []) add(s, () => wc.replaceMisspelling(s)); if (p.misspelledWord) { add('Add to dictionary', () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord)); line(); }
    if (/^https?:/.test(p.linkURL)) { add('Open link in new tab', () => open(p.linkURL, false)); add('Copy link', () => clipboard.writeText(p.linkURL)); add('Save link as...', () => { t.ask = true; wc.downloadURL(p.linkURL); }); line(); }
    if (p.mediaType === 'image') { add('Open picture in new tab', () => open(p.srcURL, true), { enabled: /^https?:/.test(p.srcURL) }); add('Copy picture', () => wc.copyImageAt(p.x, p.y)); add('Save picture as...', () => { t.ask = true; wc.downloadURL(p.srcURL); }); line(); }
    if (p.isEditable) { m.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'pasteAndMatchStyle', label: 'Paste as plain text' }, { role: 'selectAll' }); line(); }
    else if (p.selectionText.trim()) { add('Copy', () => wc.copy()); const s = p.selectionText.trim(); add(`Search for "${s.slice(0, 30)}${s.length > 30 ? '...' : ''}"`, () => open((ENGINES[this.settings().search] || ENGINES.Google) + encodeURIComponent(s), true)); line(); }
    if (!p.linkURL && !p.isEditable && p.mediaType === 'none') { add('Back', () => wc.navigationHistory.goBack(), { enabled: wc.navigationHistory.canGoBack() }); add('Forward', () => wc.navigationHistory.goForward(), { enabled: wc.navigationHistory.canGoForward() }); add('Reload', () => wc.reload()); line(); add('Print...', () => wc.print()); add('Save page as...', () => this.savePage(t)); line(); }
    if (t.space === 'me') { add(t.shared ? 'Stop letting AI use this tab' : 'Let AI use this tab', () => this.share(t, !t.shared)); line(); }
    add('Inspect', () => { wc.inspectElement(p.x, p.y); });
    Menu.buildFromTemplate(m).popup({ window: this.win });
  }
  savePage(t) { t.ask = true; t.wc.downloadURL(t.url); }
}

export function plain(code, why) {
  if (code === -105 || code === -137) return 'There\'s no site at that address. Check the spelling.';
  if (code === -106 || code === -21) return 'This PC isn\'t connected to the internet.';
  if ([-102, -104, -109].includes(code)) return 'The site isn\'t answering. It may be switched off or down.';
  if ([-7, -118].includes(code)) return 'The site took too long to answer.';
  if ([-100, -101, -324].includes(code)) return 'The site hung up before the page arrived.';
  if (code <= -200 && code > -220) return 'This site can\'t prove it is who it says it is, so someone could be listening in or pretending to be it.';
  if (code === -310) return 'The site keeps sending the page round in circles.';
  if (code === -20 || code === -27) return 'That page was blocked.';
  if (code === -6) return 'There\'s no file at that address.';
  return 'The page didn\'t open (' + String(why || code).replace(/^ERR_/, '').toLowerCase().replaceAll('_', ' ') + ').';
}
