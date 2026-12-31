import { app, ipcMain, net, session, shell, Menu, dialog, clipboard, nativeTheme } from 'electron';
import { Corner } from './corner.js';
import path from 'node:path';
import nfs from 'node:fs';
import { setDir, load, save, flush, Log, writeWhole, inDir } from './store.js';
import { Guard } from './guard.js';
import { Browser, INNER, SIZE, ENGINES } from './browser.js';
import { tools as makeTools } from './tools.js';
import { startMcp, HOW } from './mcp.js';
import { Memory } from './memory.js';
import { Connect, APPS } from './connect.js';
import { Engine, useFs, dress } from './engine.js';
import { Update } from './update.js';
import { Desk } from './desk.js';
import { runTrial } from './trial.js';
import { mac, bundle, settled, menu, swap } from './mac.js';

const ofs = require('original-fs'); useFs(ofs);
const VERSION = app.getVersion(), UI = path.join(__dirname, 'ui'), packed = app.isPackaged, win32 = process.platform === 'win32';
const flag = n => { const a = process.argv.find(x => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : null; };
const trial = flag('trial');
app.setName('Plug Browser'); if (win32) { app.setAppUserModelId('MikesModdingWorkshop.PlugBrowser'); app.setToastActivatorCLSID?.('{6C0B7B6E-5E0F-4B52-9D0B-3C7A51E2F8A4}'); }   // Windows shows notifications under these; the installer writes the first one down
const data = trial ? path.join(path.dirname(trial), 'trial-data') : process.env.PLUG_DATA || path.join(app.getPath('appData'), 'Plug Browser');
app.setPath('userData', data); setDir(data);
app.userAgentFallback = app.userAgentFallback.replace(/ Electron\/\S+/, '').replace(/(\(KHTML, like Gecko\)) .*?(Chrome\/\d+)[\d.]*/, '$1 $2.0.0.0');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');   // a covered window keeps drawing, so an AI can work while the person does something else
nativeTheme.themeSource = 'light'; if (!mac) Menu.setApplicationMenu(null);
process.on('unhandledRejection', e => note(e)); process.on('uncaughtException', e => note(e));
function note(e) { try { nfs.appendFileSync(inDir('problems.txt'), new Date().toISOString() + ' ' + (e?.stack || e) + '\n'); } catch {} if (process.env.PLUG_DATA) console.error(e); }

if (process.argv.includes('--dress')) dress(path.dirname(process.execPath), { version: VERSION, icon: path.join(process.resourcesPath, 'plug.ico'), inside: true }).then(() => app.exit(0), e => { note(e); app.exit(3); });   // the installer asks for this once
else if (trial) app.whenReady().then(() => runTrial(trial));
else if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) app.quit();   // with --quit the copy that is open closes itself too
else if (process.argv.includes('--unplug')) app.whenReady().then(async () => {   // the uninstaller asks for this, so no AI app is left pointing at nothing
  const c = new Connect({ guard: new Guard(() => {}), helper: () => '', changed: () => {} }); await c.look(); for (const a of c.list()) if (a.on) await c.unplug(a.id).catch(() => {}); app.quit();
});
else app.whenReady().then(async () => { if (!mac || await settled()) start(); }).catch(note);

function start() {
  const settings = load('settings.json', { search: 'Google', home: '', show_bookmarks: true, reopen: true, save_history: true, tray: true, ai_sees: 'own', ask_pay: true, ask_send: true, ask_secret: true, ask_files: true, no_asking: false, notify: true, ai_notes: true, desktop: false, ai_scripts: false, follow: true, site_memory: true, light: 'off', close_idle: false, close_after: 60, close_which: 'ai', port: 47870, welcomed: false });
  const marks = load('bookmarks.json', { list: [] }), history = new Log('history.jsonl'); history.trim();
  let downloads = load('downloads.json', { list: [] }).list; downloads.forEach(d => { if (d.state === 'going') d.state = 'stopped'; }); const items = new Map();
  let browser, mcp = { port: 0 }, pops = [], timer = null, quitting = false;
  const changed = () => { if (!timer) timer = setTimeout(() => { timer = null; push(); }, 40); };
  const guard = new Guard(changed);
  const setting = () => settings, keep = () => { save('settings.json', settings); changed(); };

  // ---- pages the person visited (an AI's own tabs are kept out of History, and nothing is written while the person has it switched off)
  const visit = (t, title) => { if (!settings.save_history || t.space !== 'me' || !/^https?:/.test(t.url)) return; const l = visit.last; if (title) { if (l?.url === t.url && t.title && l.title !== t.title) { l.title = t.title; clearTimeout(visit.t); visit.t = setTimeout(done, 1500); } return; } done(); visit.last = { at: Date.now(), url: t.url, title: t.title }; visit.t = setTimeout(done, 1500); };
  const done = () => { clearTimeout(visit.t); if (visit.last && !visit.last.kept) { const { at, url, title } = visit.last; history.add({ at, url, title }); visit.last.kept = true; hist = null; } };
  let hist = null; const past = () => hist ||= history.all().reverse();

  // ---- the person's own pop-ups: permission, sign-in box, outside programs, the welcome
  const popup = card => new Promise(r => { pops.push({ ...card, id: Math.random().toString(36).slice(2), r }); nextPop(); });
  const nextPop = () => { browser.pop = pops.length > 0; browser.layout(); if (pops.length) { const { r, ...c } = pops[0]; browser.over.webContents.send('say', 'card', c); browser.over.webContents.focus(); } };
  const popDone = (id, answer) => { const i = pops.findIndex(p => p.id === id); if (i < 0) return; const [p] = pops.splice(i, 1); p.r(answer); nextPop(); if (!pops.length) { const t = browser.now(); (t?.wc && !t.error ? t.wc : browser.win.webContents).focus(); } };

  browser = new Browser({ ui: UI, settings: setting, guard, changed, visit, say: (...a) => browser.win.webContents.send('say', ...a) });
  browser.outside = async (t, url) => { const kind = url.split(':')[0]; if (await popup({ title: 'Open another program?', text: `${browser.siteOf(t.url)} wants to open a program on this PC with a "${kind}" link.`, yes: 'Open it', no: 'Don\'t' })) shell.openExternal(url).catch(() => {}); };

  // ---- each of the two sets of cookies: the person's and the AIs'
  for (const who of ['me', 'ai']) {
    const ses = browser.space(who), tabOf = wc => browser.tabs.find(t => t.wc === wc);
    ses.setUserAgent(app.userAgentFallback);
    const words = { media: 'use your camera or microphone', geolocation: 'know where you are', notifications: 'show you notifications', midi: 'use your music devices', midiSysex: 'use your music devices', 'clipboard-read': 'read what you copied', 'display-capture': 'record your screen', hid: 'use a device', serial: 'use a device', usb: 'use a device', pointerLock: '', fullscreen: '', 'clipboard-sanitized-write': '', keyboardLock: '' };
    const allowed = load('permissions.json', {});
    ses.setPermissionRequestHandler(async (wc, what, ok, d) => {
      const t = tabOf(wc); if (words[what] === '') return ok(true); if (!words[what] || !t || who === 'ai' || t.shared) return ok(false);
      const from = browser.siteOf(d.requestingUrl || t.url), k = from + ' ' + what; if (k in allowed) return ok(allowed[k]);
      const a = await popup({ title: `Let ${from} ${words[what]}?`, text: 'The site asked for this just now. Your answer is remembered for this site.', yes: 'Allow', no: 'Don\'t allow' }); allowed[k] = !!a; save('permissions.json', allowed); ok(!!a);
    });
    ses.setPermissionCheckHandler((wc, what, from) => { if (words[what] === '') return true; try { return who === 'me' && allowed[browser.siteOf(from) + ' ' + what] === true; } catch { return false; } });
    ses.setCertificateVerifyProc((r, ok) => ok(browser.risky.has(who + r.hostname) ? 0 : -3));
    ses.on('will-download', (_e, item, wc) => {
      const t = tabOf(wc), folder = settings.downloads || app.getPath('downloads'), clean = (item.getFilename() || 'download').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '') || 'download', { name, ext } = path.parse(clean);
      if (t?.ask) { t.ask = false; item.setSaveDialogOptions({ defaultPath: path.join(folder, clean) }); }
      else { let p = path.join(folder, clean); for (let i = 1; nfs.existsSync(p) || downloads.some(d => d.path === p && d.state === 'going'); i++) p = path.join(folder, `${name} (${i})${ext}`); item.setSavePath(p); }
      const d = { id: Date.now() + '-' + (++guard.n), at: Date.now(), name: clean, url: item.getURL(), path: item.getSavePath(), got: 0, size: item.getTotalBytes(), state: 'going', ai: who === 'ai' || !!t?.shared };
      downloads.unshift(d); downloads.length = Math.min(downloads.length, 300); items.set(d.id, item); if (t) t.fetching = (t.fetching || 0) + 1;
      const upd = () => { d.path = item.getSavePath() || d.path; d.name = path.basename(d.path || clean); d.got = item.getReceivedBytes(); d.size = item.getTotalBytes(); changed(); };
      item.on('updated', upd); item.on('done', (_x, s) => { if (t) t.fetching--; upd(); d.state = s === 'completed' ? 'done' : 'stopped'; items.delete(d.id); save('downloads.json', { list: downloads }); changed(); if (d.state === 'done') browser.tell(`${d.name} is downloaded.`, { label: 'Show downloads', inner: 'downloads' }); });
      if (t && !t.url && t.from) browser.close(t.id);   // a tab that only came to fetch a file
      changed();
    });
  }
  // ---- light mode leaves out what weighs most: pictures, video and sound, and web fonts
  const light = () => { for (const who of ['me', 'ai']) { const on = settings.light === 'all' || settings.light === 'ai' && who === 'ai'; browser.space(who).webRequest.onBeforeRequest(...(on ? [{ urls: ['http://*/*', 'https://*/*'], types: ['image', 'media', 'font'] }, (d, ok) => { const t = browser.tabs.find(x => x.wc?.id === d.webContentsId); ok({ cancel: !!t && !t.pictures }); }] : [null])); } };
  light(); setInterval(() => browser.rest(), 30000); setInterval(() => { browser.idle(); browser.fade(); browser.barFade(); }, 1000);
  app.on('login', (e, wc, _d, info, ok) => { const t = browser.tabs.find(x => x.wc === wc); if (!t || t.space === 'ai') return; e.preventDefault(); popup({ title: `${info.host} wants a user name and password`, text: info.realm ? `It says: ${String(info.realm).slice(0, 120)}` : '', fields: [{ id: 'user', label: 'User name' }, { id: 'pass', label: 'Password', secret: true }], yes: 'Sign in', no: 'Cancel' }).then(a => a ? ok(a.user, a.pass) : ok()); });

  // ---- the AI side
  let words; const guide = () => words ||= nfs.readFileSync(path.join(__dirname, 'AGENTS.md'), 'utf8');
  const memory = new Memory({ base: u => browser.base(u), on: () => settings.site_memory }); memory.tidy();
  let made = '', list; const tools = () => { const k = [settings.ai_scripts, settings.site_memory, settings.light, settings.ai_notes, settings.desktop].join(); if (made !== k) { made = k; list = makeTools({ browser, guard, settings: setting, downloads: () => downloads, memory, guide, desk }); } return list; };
  const locks = new Map(), went = id => { if (browser.dropped.has(id)) throw new Error(`Tab ${id} closed by itself, because nobody had used it for a while (the person has that switched on). open_page brings it back${browser.dropped.get(id) ? ': ' + browser.dropped.get(id) : '.'}`); };
  const run = async (who, tool, args, signal) => {
    const live = guard.live.get(who.id) || {}; guard.live.set(who.id, live); const ai = { id: who.id, name: who.name, live };
    let tab = null, words = '', out;
    return guard.within(ai, signal, async still => {
      if (tool.inputSchema.properties.tab || tool.how.opens) {
        if (args.tab !== undefined) { tab = browser.get(args.tab); if (!tab) went(args.tab); if (!tab || !browser.allowed(tab)) throw new Error(`You have no tab ${args.tab}. list_tabs shows the ones you can use.`); }
        else { tab = browser.get(live.tab); if (tab && !browser.allowed(tab)) tab = null; if (!tab && !tool.how.opens) { went(live.tab); const s = browser.tabs.filter(t => browser.allowed(t) && (t.shared || t.owner === ai.id)); tab = s.find(t => t.shared) || s.at(-1); } }
        if (tool.how.opens && args.tab === undefined && (args.new_tab || !tab || tab.shared && !browser.sameSite(browser.address(args.url), tab.url))) {
          const now = browser.now(), look = settings.follow && (now?.inner === 'start' || (now && now.space === 'ai')); tab = browser.make({ space: settings.ai_sees === 'all' ? 'me' : 'ai', owner: ai.id, show: look }); if (now?.inner === 'start' && look && browser.tabs.length > 2) { /* the person's empty tab stays */ }
        }
        if (!tab) throw new Error('You have no tab open yet. Use open_page first.');
        live.tab = tab.id; tab.kept = Date.now();
      }
      // one step at a time in each tab
      const k = tab?.id ?? 'none', before = locks.get(k) || Promise.resolve(); let free; const mine = new Promise(r => { free = r; }); locks.set(k, before.then(() => mine)); 
      try {
        await before; still(); if (tab?.gone) went(tab.id);
        if (tab?.nap) await Promise.race([browser.wake(tab, !tool.how.opens), new Promise(r => setTimeout(r, 12000))]); still(); if (tab) { await tab.page.attach(); tab.busy = Date.now(); browser.layout(); }
        live.doing = tool.how.says(args, ''); live.where = tab ? browser.siteOf(tab.url) : ''; live.desk = !!tool.how.desk; live.working = true; changed(); if (live.desk) browser.bar(ai.name, 'Looking at your apps');
        const beat = setInterval(() => { if (tab) tab.busy = Date.now(); }, 1000);
        try { out = await tool.work(args, ai, still, tab, w => { words = w; }); } finally { clearInterval(beat); }
        if (!tool.how.quiet) guard.did(ai, tool.how.says(args, words), tab ? browser.siteOf(tab.url) : live.where || '', true, tab?.id);
        return out;
      } catch (e) { if (!tool.how.quiet && !/hasn't answered yet/.test(e.message)) guard.did(ai, tool.how.says(args, words) + ' (didn\'t work)', tab ? browser.siteOf(tab.url) : live.where || '', false, tab?.id); throw e; }
      finally { if (live.desk) browser.bar(ai.name, live.where ? `In ${live.where}` : 'Looking at your apps'); live.working = false; live.at = Date.now(); if (tab && !tab.gone) { tab.busy = Date.now(); setTimeout(changed, 6200); } free(); changed(); }
    });
  };
  guard.onAsk = q => {
    if (!browser.panel) { browser.panel = true; browser.layout(); } if (browser.win.isFocused()) return; if (!browser.away()) browser.win.flashFrame(true);
    if (settings.notify) corner.tell(q.person ? `${q.name} needs you` : `${q.name} wants to ${q.title}`, `${q.person ? q.title.replace(/[.!?]*$/, '. ') : q.site ? `On ${q.site}. ` : q.app ? `In ${q.app}. ` : ''}Click here to answer.`, { ask: q, go: () => { if (browser.get(q.tab)) actions.show(q.tab); } }); };
  browser.win.on('focus', () => browser.win.flashFrame(false));

  // ---- closing the window leaves Plug Browser on by the clock, so AIs can go on using it
  const corner = new Corner({ browser, on: () => settings.tray, guard, icon: mac ? path.join(UI, 'trayTemplate.png') : win32 && packed ? path.join(process.resourcesPath, 'plug.ico') : path.join(UI, 'icon.png'), back: path.join(UI, 'icon.png'), quit: () => { leave(); app.quit(); } });
  const away = () => { done(); keepTabs(); memory.flush(); flush(); browser.hush(); if (!settings.tray_told) { settings.tray_told = true; keep(); corner.tell('Plug Browser is still on', 'AIs can keep using it. To open it again, click its icon by the clock (it may be under the ^ arrow). Right-click the icon to close it.'); } };

  // where the helper the AI apps start is, and what it needs to find this browser
  const root = !packed ? null : mac ? bundle() : path.resolve(path.dirname(process.execPath), '..', '..'), helper = () => process.env.PLUG_HELPER || (mac && root ? path.join(root, 'Contents', 'MacOS', 'plug-mcp') : path.join(root || path.resolve(__dirname, '..'), win32 ? 'plug-mcp.exe' : 'plug-mcp'));
  const desk = new Desk({ file: process.env.PLUG_DESK || (win32 && root ? path.join(root, 'plug-desk.exe') : ''), on: () => settings.desktop, root, note });
  guard.onStop = () => { browser.unsay(); browser.bar(); desk.forget(); }; app.on('quit', () => desk.end());
  const connect = new Connect({ guard, helper, changed });
  const tellHelper = () => writeWhole(inDir('socket.json'), JSON.stringify({ port: mcp.port, version: VERSION, launcher: !root ? '' : mac ? root : path.join(root, win32 ? 'Plug Browser.exe' : 'plug-browser'), info: mcp.info, how: HOW, tools: mcp.list(), keys: Object.fromEntries(guard.ais.map(a => [a.id, a.key])) }));
  const guardKeep = guard.keep.bind(guard); guard.keep = () => { guardKeep(); if (mcp.list) tellHelper(); };

  const get = async url => { const r = await net.fetch(url); return { status: r.status, body: await r.text() }; };
  const fetchTo = async (url, file, progress) => { const r = await net.fetch(url); if (r.status !== 200) throw new Error('the download didn\'t start'); const size = +r.headers.get('content-length') || 0, f = ofs.createWriteStream(file); let got = 0; for await (const c of r.body) { got += c.length; if (!f.write(c)) await new Promise(y => f.once('drain', y)); if (size) progress(got / size); } await new Promise((y, n) => { f.end(y); f.on('error', n); }); if (size && got < size) throw new Error('the download stopped early'); };
  const engine = new Engine({ root: root && nfs.existsSync(path.join(root, 'engine')) ? root : null, have: process.versions.electron, version: VERSION, icon: path.join(process.resourcesPath, 'plug.ico'), get, fetchTo, changed, args: process.env.PLUG_ARGS ? process.env.PLUG_ARGS.split(' ') : [] });
  setTimeout(() => { try { engine.good(); } catch (e) { note(e); } }, 8000); setTimeout(() => engine.check(), 60000); setInterval(() => engine.check(), 6 * 3600000);
  const update = new Update({ on: packed && (mac || win32 && !!engine.root), version: VERSION, get, fetchTo, swap, changed: () => { changed(); const s = update.state; if (s.say === 'ready' && update.told !== s.version) { update.told = s.version; browser.tell(`Plug Browser ${s.version} is out. You have ${VERSION}.`, { label: 'Update now', update: true }, true); if (corner.hidden()) corner.tell(`Plug Browser ${s.version} is out`, 'Click here to open Plug Browser, then press Update.'); } }, from: process.env.PLUG_UPDATE_FROM });
  if (update.on) { update.tidy(); setTimeout(() => update.check(true), 5000); setInterval(() => update.check(true), 6 * 3600000); }
  if (settings.updating) { const v = settings.updating; delete settings.updating; save('settings.json', settings); setTimeout(() => browser.tell(v === VERSION ? `Plug Browser is now ${VERSION}.` : `The update to ${v} didn't finish, so you still have ${VERSION}. You can try it again in Settings.`, null, true), 1500); }
  app.on('quit', () => update.run()); app.on('before-quit', () => corner.hush());

  // ---- what the app's own screens show
  const push = () => {
    if (browser.win.isDestroyed()) return; corner.draw(); const a = browser.now(), nav = a?.wc?.navigationHistory, now = Date.now();
    const ais = guard.ais.map(x => { const l = guard.live.get(x.id) || {}; return { id: x.id, name: x.name, used: x.used || 0, doing: l.working ? l.doing : '', where: l.where || '', desk: !!l.desk, tab: browser.get(l.tab) ? l.tab : null, on: !!l.at && now - l.at < 10 * 60000, app: APPS.some(p => p.id === x.id) }; });
    browser.win.webContents.send('say', 'state', {
      size: SIZE, version: VERSION, chrome: process.versions.chrome, test: /beta|alpha/.test(process.versions.electron) ? process.versions.electron : '', full: browser.full, panel: browser.panel, find: browser.find, note: browser.note, frame: browser.frame(), left: process.platform !== 'win32',
      tabs: browser.tabs.map(t => ({ id: t.id, title: t.title || (t.url ? browser.siteOf(t.url) : t.inner ? INNER[t.inner] : 'New tab'), icon: t.icon, loading: t.loading, inner: t.inner, ai: t.space === 'ai' || !!t.owner, shared: t.shared, busy: browser.busy(t), nap: !!t.nap })), active: browser.active,
      now: a && { id: a.id, kind: a.kind, inner: a.inner, url: a.inner || a.url === 'about:blank' ? '' : a.url, title: a.title, error: a.error, loading: a.loading, back: !!nav?.canGoBack(), forward: !!nav?.canGoForward(), zoom: a.wc ? Math.round(a.wc.getZoomFactor() * 100) : 100, ai: a.space === 'ai' || !!a.owner, seen: browser.allowed(a), shared: a.shared, bare: browser.light(a) && !a.pictures && a.kind === 'page', busy: browser.busy(a), marked: marks.list.some(m => m.url === a.url) },
      marks: marks.list, settings, engines: Object.keys(ENGINES), stopped: guard.stopped, ais, asks: guard.asks.map(({ waits, sign, ...q }) => q), feed: guard.feed, downloads: downloads.slice(0, 200), sites: memory.count(), port: mcp.port, tray: corner.can, desk: desk.can, engine: engine.root ? engine.state : { off: true }, update: update.state, folder: settings.downloads || app.getPath('downloads'),
    });
  };

  const leave = () => { quitting = true; keepTabs(); memory.flush(); flush(); };
  const pageOnly = f => (...x) => { const t = browser.now(); if (t?.wc) return f(t, ...x); };
  const actions = {
    ready: () => push(),
    go: text => { const t = browser.now(), url = browser.address(text); if (!url || !t) return; t.picked = true; browser.hideDrop(); if (/^(javascript|data):/i.test(url)) return; browser.go(t, url, !/^[a-z-]+:/i.test(text.trim())); t.wc.focus(); },
    open: (url, show = true) => { browser.make({ url: browser.address(url), show }); }, back: pageOnly(t => t.wc.navigationHistory.goBack()), forward: pageOnly(t => t.wc.navigationHistory.goForward()),
    reload: pageOnly(t => { if (t.error) { t.error = null; browser.layout(); t.wc.loadURL(t.url).catch(() => {}); } else t.wc.reload(); }), hard: pageOnly(t => t.wc.reloadIgnoringCache()), halt: pageOnly(t => t.wc.stop()),
    pictures: pageOnly(t => browser.pictures(t)), rest: ms => browser.rest(ms),
    home: () => { const t = browser.now(); if (settings.home) actions.go(settings.home); else browser.make({ inner: 'start' }); void t; },
    show: id => { browser.show(id); const t = browser.get(id); if (t) t.picked = true; }, idle: () => browser.idle(), close: id => browser.close(id ?? browser.active), tab: () => { browser.make({ inner: 'start' }); browser.win.webContents.focus(); browser.say('address'); }, reopen: () => browser.reopen(), move: (id, to) => browser.move(id, to),
    inner: name => { if (INNER[name]) browser.inner(name); }, step: n => { const i = browser.tabs.findIndex(t => t.id === browser.active), l = browser.tabs.length; actions.show(browser.tabs[(i + n + l) % l].id); }, nth: n => { const t = n === 9 ? browser.tabs.at(-1) : browser.tabs[n - 1]; if (t) actions.show(t.id); },
    mark: () => { const t = browser.now(); if (!/^https?:/.test(t?.url || '')) return; const i = marks.list.findIndex(m => m.url === t.url); if (i >= 0) marks.list.splice(i, 1); else marks.list.push({ url: t.url, title: t.title || browser.siteOf(t.url), icon: /^https?:/.test(t.icon) ? t.icon : '' }); save('bookmarks.json', marks); changed(); },
    unmark: url => { marks.list = marks.list.filter(m => m.url !== url); save('bookmarks.json', marks); changed(); }, rename: (url, title) => { const m = marks.list.find(x => x.url === url); if (m && title.trim()) m.title = title.trim().slice(0, 200); save('bookmarks.json', marks); changed(); },
    zoom: n => browser.zoom(n), print: pageOnly(t => t.wc.print()), save: pageOnly(t => browser.savePage(t)), tools: pageOnly(t => t.wc.toggleDevTools()), full: () => browser.win.setFullScreen(!browser.win.isFullScreen()),
    find: () => browser.startFind(), findText: (t, back, again) => browser.doFind(t, back, again), findStop: () => { browser.stopFind(); browser.now()?.wc?.focus(); },
    panel: () => { browser.panel = !browser.panel; browser.layout(); changed(); }, noteStop: () => browser.hideNote(), noteDo: () => { const b = browser.note?.button; browser.note = null; browser.layout(); changed(); if (b?.url) browser.make({ url: b.url, space: b.space }); if (b?.inner) browser.inner(b.inner); if (b?.restart) actions.restart(); if (b?.update) actions.update(); },
    share: on => { const t = browser.now(); if (t) browser.share(t, on); }, saidSize: h => browser.saidSize(h), saidStop: () => { browser.unsay(); const t = browser.now(); if (t?.wc && !t.error) t.wc.focus(); }, notice: () => corner.notice && { title: corner.notice.title, body: corner.notice.body, pressed: !!corner.notice.pressed, shown: !!corner.notice.shown }, tryNotice: () => { corner.tell('This is what it looks like', 'You get one when an AI needs you. Click it to open Plug Browser.'); browser.tell('Sent. If it didn\'t show, open Windows Settings > System > Notifications, turn them on and switch off Do not disturb.'); },
    stop: () => { guard.stop(); }, carryOn: () => guard.go(), answer: (id, ok) => guard.reply(id, ok), watch: id => actions.show(id),
    set: (k, v) => { if (!(k in settings) && k !== 'downloads') return; if (k === 'close_after') v = Math.min(86400, Math.max(5, Math.round(+v) || 60)); if (k.startsWith('close_')) browser.idleFrom = Date.now(); settings[k] = v; if (k === 'no_asking' && v) guard.asks.filter(q => !q.person).forEach(q => guard.reply(q.id, true)); if (k === 'ai_sees' && v === 'own') for (const t of browser.tabs) if (t.page?.on && !browser.allowed(t)) t.page.detach(); keep(); browser.layout(); if (k === 'save_history') { done(); visit.last = null; } if (k === 'reopen') keepTabs(); if (k === 'desktop' && !v) { desk.forget(); desk.end(); browser.bar(); } if (k === 'light') { light(); for (const t of browser.tabs) t.pictures = false; } if (['ai_scripts', 'site_memory', 'light', 'ai_notes', 'desktop'].includes(k)) tellHelper(); },
    folder: async () => { const r = await dialog.showOpenDialog(browser.win, { properties: ['openDirectory', 'createDirectory'], defaultPath: settings.downloads || app.getPath('downloads') }); if (r.filePaths[0]) { settings.downloads = r.filePaths[0]; keep(); } },
    apps: async () => { await connect.look(); return connect.list(); }, plug: async id => { try { await connect.plug(id); return {}; } catch (e) { return { bad: e.message }; } }, unplug: id => connect.unplug(id),
    other: name => { name = String(name || '').trim().slice(0, 40) || 'My AI'; const id = 'own-' + Math.random().toString(36).slice(2, 8); guard.plug(id, name); return actions.link(id); },
    link: id => { const a = guard.ais.find(x => x.id === id); return a && { id, name: a.name, url: `http://127.0.0.1:${mcp.port}/mcp`, key: a.key, whole: `http://127.0.0.1:${mcp.port}/mcp/${a.key}`, json: JSON.stringify({ mcpServers: { 'plug-browser': connect.entry(id) } }, null, 2) }; },
    forgetSites: async () => { if (await popup({ title: 'Forget every site?', text: 'AIs start from scratch on each site and learn it again as they go. Your bookmarks and history stay.', yes: 'Forget them', no: 'Keep them' })) { memory.forget(); changed(); } },
    guideCopy: () => clipboard.writeText(guide()), guideSave: () => { const dir = settings.downloads || app.getPath('downloads'); let f = path.join(dir, 'AGENTS.md'); for (let i = 1; nfs.existsSync(f); i++) f = path.join(dir, `AGENTS (${i}).md`); try { nfs.writeFileSync(f, guide()); browser.tell(`Saved as ${path.basename(f)} in ${dir}.`); if (!process.env.PLUG_DATA) shell.showItemInFolder(f); } catch { browser.tell(`It couldn't be saved in ${dir}.`); } },
    copy: t => clipboard.writeText(String(t)),
    history: q => { done(); const w = String(q || '').toLowerCase(); return past().filter(h => !w || h.url.toLowerCase().includes(w) || (h.title || '').toLowerCase().includes(w)).slice(0, 400); },
    forget: at => { done(); visit.last = null; history.replace(at === 'all' ? [] : history.all().filter(h => h.at !== at)); hist = null; }, activity: () => guard.log.all().reverse().slice(0, 1000), forgetActivity: () => { guard.log.replace([]); guard.feed = []; changed(); },
    clear: async who => { if (!await popup({ title: who === 'ai' ? 'Sign the AI\'s tabs out of everything?' : 'Sign out of every site?', text: who === 'ai' ? 'This clears the cookies and saved data in the AI\'s own tabs. Yours stay.' : 'This clears cookies and saved data in your tabs, so you\'ll need to sign in to sites again. Bookmarks and history stay.', yes: 'Clear it', no: 'Keep it' })) return; const s = browser.space(who); await s.clearStorageData(); await s.clearCache(); browser.tell('Done. Sites start fresh from now on.'); },
    suggest: (text, x, width) => { const q = String(text || '').trim().toLowerCase(); if (!q) return browser.hideDrop(); const seen = new Set(), got = []; for (const h of [...marks.list.map(m => ({ ...m, star: true })), ...past()]) { if (got.length >= 6) break; const bare = h.url.replace(/^https?:\/\/(www\.)?/, ''); if (seen.has(bare) || !(bare.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q))) continue; seen.add(bare); got.push({ url: h.url, title: h.title || bare, sub: bare, star: h.star }); } browser.showDrop([{ search: true, title: text.trim(), sub: /^\S+\.\S+$/.test(q) ? 'Go to this address' : 'Search ' + settings.search, url: text.trim() }, ...got], x, width); return got.length + 1; },
    dropPick: i => browser.drop.webContents.send('say', 'pick', i), dropGo: url => { browser.hideDrop(); actions.go(url); }, dropText: t => browser.say('typed', t), dropStop: () => browser.hideDrop(),
    fileOpen: id => { const d = downloads.find(x => x.id === id); if (d?.state === 'done') return shell.openPath(d.path); }, fileShow: id => { const d = downloads.find(x => x.id === id); if (d) shell.showItemInFolder(d.path); }, fileStop: id => items.get(id)?.cancel(), fileForget: id => { items.get(id)?.cancel(); downloads = downloads.filter(x => x.id !== id); save('downloads.json', { list: downloads }); changed(); },
    risk: () => { const t = browser.now(); if (!t?.error?.cert || t.space === 'ai') return; browser.risky.add(t.space + new URL(t.error.url).hostname); t.error = null; browser.layout(); t.wc.loadURL(t.url).catch(() => {}); },
    popDone: (id, a) => popDone(id, a), welcomed: () => { settings.welcomed = true; keep(); }, welcome: () => welcome(), look: () => engine.check(), lookUpdate: () => update.check(), update: () => { if (browser.note?.button?.update) browser.hideNote(); update.install(() => { settings.updating = update.found.version; save('settings.json', settings); leave(); app.quit(); }); },
    restart: () => { leave(); const l = root && !mac && path.join(root, win32 ? 'Plug Browser.exe' : 'plug-browser'); if (l && nfs.existsSync(l)) app.relaunch({ execPath: l, args: [] }); else app.relaunch(); app.quit(); },
  };
  const ours = wc => browser.mine.has(wc);
  ipcMain.handle('do', (e, what, ...a) => { if (!ours(e.sender) || e.senderFrame !== e.sender.mainFrame || !Object.hasOwn(actions, what)) throw new Error('no'); return actions[what](...a); });

  // ---- keys that work anywhere in the window. The page gets every other key.
  const KEYS = { 'c+t': () => actions.tab(), 'c+w': () => actions.close(), 'c+f4': () => actions.close(), 'c+s+t': () => browser.reopen(), 'c+l': () => { browser.win.webContents.focus(); browser.say('address'); }, 'a+d': () => { browser.win.webContents.focus(); browser.say('address'); }, 'c+r': () => actions.reload(), f5: () => actions.reload(), 'c+s+r': () => actions.hard(), 'c+f5': () => actions.hard(), 'c+f': () => browser.startFind(), 'c+tab': () => actions.step(1), 'c+s+tab': () => actions.step(-1), 'c+pagedown': () => actions.step(1), 'c+pageup': () => actions.step(-1),
    'a+arrowleft': () => actions.back(), 'a+arrowright': () => actions.forward(), 'a+home': () => actions.home(), 'c+d': () => actions.mark(), 'c+h': () => browser.inner('history'), 'c+j': () => browser.inner('downloads'), 'c+p': () => actions.print(), 'c+s': () => actions.save(), 'c+=': () => browser.zoom(1), 'c++': () => browser.zoom(1), 'c+s++': () => browser.zoom(1), 'c+-': () => browser.zoom(-1), 'c+0': () => browser.zoom(0), f11: () => actions.full(), f12: () => actions.tools(), 'c+s+i': () => actions.tools(), 'c+s+x': () => { guard.stopped ? guard.go() : guard.stop(); }, 'c+n': () => actions.tab() };
  for (let i = 1; i <= 9; i++) KEYS['c+' + i] = () => actions.nth(i);
  if (mac) { for (const k of ['c+h', 'c+j']) delete KEYS[k]; for (const k of Object.keys(KEYS)) if (k.startsWith('a+') || /^f\d/.test(k)) delete KEYS[k]; Object.assign(KEYS, { 'c+[': () => actions.back(), 'c+]': () => actions.forward(), 'c+s+{': () => actions.step(-1), 'c+s+[': () => actions.step(-1), 'c+s+}': () => actions.step(1), 'c+s+]': () => actions.step(1), 'c+y': () => browser.inner('history'), 'c+s+j': () => browser.inner('downloads') }); menu(actions); }   // the keys Mac browsers use. Control and Option keep doing what they do in Mac text boxes
  const hear = (wc, t) => wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return; if (i.key === 'Escape' && (browser.find || browser.dropOpen) && !browser.pop) { browser.hideDrop(); if (browser.find) actions.findStop(); return; }
    if (t?.page?.on && Date.now() - (t.aiKey || 0) < 400) return;   // the AI's own key presses stay in the page
    if (t) t.hands = t.picked = true; else if (browser.now()) browser.now().picked = true;
    const k = [(mac ? i.meta || i.control && i.key === 'Tab' : i.control || i.meta) && 'c', i.alt && 'a', i.shift && 's', i.key.toLowerCase()].filter(Boolean).join('+'); if (Object.hasOwn(KEYS, k) && !browser.pop) { e.preventDefault(); KEYS[k](); }
  });
  hear(browser.win.webContents); const fill = browser.fill.bind(browser); browser.fill = (t, c) => { fill(t, c); hear(t.wc, t); const p = t.page.press.bind(t.page); t.page.press = k => { t.aiKey = Date.now(); return p(k); }; };

  const welcome = () => popup({ welcome: true });
  const keepTabs = () => save('tabs.json', { list: !settings.reopen ? [] : browser.tabs.filter(t => t.kind === 'page' && t.space === 'me' && !t.owner && /^https?:/.test(t.url)).map(t => ({ url: t.url, title: t.title, on: t.id === browser.active })) }, true);
  const asked = argv => argv.slice(1).filter(a => /^https?:\/\//i.test(a) || (/\.(html?|pdf|svg)$/i.test(a) && nfs.existsSync(a))).map(a => /^https?:/i.test(a) ? a : require('node:url').pathToFileURL(path.resolve(a)).href);
  app.on('second-instance', (_e, argv) => { if (argv.includes('--quit')) { leave(); return void app.quit(); } try { engine.up(); } catch {} browser.open(); for (const u of asked(argv)) browser.make({ url: u }); });
  const old = settings.reopen ? load('tabs.json', { list: [] }).list : []; for (const o of old) browser.make({ url: o.url, show: false, asleep: settings.light === 'all' }).title = o.title; const on = old.findIndex(o => o.on); if (on >= 0) browser.show(browser.tabs[on].id); else if (old.length && !browser.active) browser.show(browser.tabs[0].id);
  for (const u of asked(process.argv)) browser.make({ url: u }); if (!browser.tabs.length) browser.make({ inner: 'start' });
  setInterval(() => { if (!quitting) keepTabs(); }, 20000);
  let screens = 0; const up = () => { if (++screens === 2) { push(); try { engine.up(); } catch (e) { note(e); } if (!settings.welcomed) welcome(); } }; browser.win.webContents.once('did-finish-load', up); browser.over.webContents.once('did-finish-load', up);
  browser.win.on('close', e => { if (!quitting && corner.icon) { e.preventDefault(); const hide = () => browser.win.hide(); if (!browser.win.isFullScreen()) hide(); else { if (mac) browser.win.once('leave-full-screen', () => setTimeout(hide, 100)); browser.win.setFullScreen(false); if (!mac) hide(); } return away(); } if (!quitting) { quitting = true; keepTabs(); } done(); memory.flush(); flush(); try { writeWhole(inDir('socket.json'), JSON.stringify({ ...JSON.parse(nfs.readFileSync(inDir('socket.json'), 'utf8')), port: 0 })); } catch {} }); browser.win.on('closed', () => app.quit());
  app.on('before-quit', () => { if (!quitting) leave(); }); app.on('activate', () => browser.open()); browser.win.on('session-end', () => leave());
  if (win32 && root) browser.win.setAppDetails({ appId: 'MikesModdingWorkshop.PlugBrowser', appIconPath: path.join(root, 'Plug Browser.exe'), appIconIndex: 0, relaunchCommand: `"${path.join(root, 'Plug Browser.exe')}"`, relaunchDisplayName: 'Plug Browser' });

  startMcp({ guard, tools, run, version: VERSION, port: settings.port, log: note }).then(m => { mcp = m; tellHelper(); if (!m.port) browser.tell('AIs can\'t plug in right now, because Windows wouldn\'t give Plug Browser a place to listen. Restarting the PC usually fixes that.', null, true); changed(); });
  if (packed && engine.root) { const c = engine.changed; let said = false; engine.changed = () => { c(); if (engine.state.ready && !said) { said = true; browser.tell(`Chromium ${engine.state.ready} is ready. It starts being used when Plug Browser restarts.`, { label: 'Restart now', restart: true }, true); } }; }
}
