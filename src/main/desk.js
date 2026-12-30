// The person's other apps. plug-desk.exe reads and works their windows the way a screen reader does, so no picture of the screen is ever taken.
// This side decides what an AI may touch: never Plug Browser itself, password managers or command windows, and any other app only after the person has said yes.
import { spawn, execFile } from 'node:child_process';
import readline from 'node:readline';
import path from 'node:path';
import { Trouble } from './page.js';
import { pressing } from './risk.js';

const SHELLS = /^(cmd|powershell|powershell_ise|pwsh|windowsterminal|openconsole|conhost|wt|wsl|wslhost|bash|mintty|alacritty|wezterm-gui|tabby|hyper|regedit|mmc|taskmgr|gpedit)\.exe$/i;
const SAFES = /^(1password|bitwarden|keepass|keepassxc|dashlane|lastpass|protonpass|nordpass|enpass|roboform|credentialuibroker|consent|logonui|lockapp|securityhealthhost|securityhealthsystray)\.exe$/i, VAULT = /\b(vault|password manager|passwords|windows security|credential manager)\b/i;
const SHELL_NAMES = /power ?shell|command prompt|\bterminal\b|\bcmd\b|registry|\bbash\b|\bwsl\b|task manager|\brun\b$/i;
/// On top of the words that always get a question (risk.js), the ones that matter in Windows' own boxes.
const HARD = /\b(don('|’)?t save|(replace|overwrite) (the|all|this|\d|files?|anyway)|overwrite|empty recycle bin|uninstall|format (disk|drive|\w:)|shut ?down|restart|sign out|log ?off|factory|move to (the )?(recycle )?bin|run as admin\w*|run anyway|install|start \w+ing|rename (all|files|\d))\b/i;
const RUNS = /Type: (Application|Shortcut|Windows (Batch|Command|Installer|PowerShell|Script)\b|.*\b(Script|Installer|Screen saver|Registration)\b)|\.(exe|bat|cmd|msi|ps1|vbs|js|lnk|reg|scr|com|jar)\b/i;
const sleep = ms => new Promise(r => setTimeout(r, ms)), quote = s => '"' + String(s).slice(0, 60) + (String(s).length > 60 ? '…' : '') + '"';

export class Desk {
  constructor({ file, on, root, note }) { Object.assign(this, { file, on, root: (root || '').toLowerCase(), note }); this.can = !!file; this.waits = new Map(); this.n = 0; this.nums = new Map(); this.allowed = new Map(); this.where = new Map(); }
  /// Starts plug-desk the first time it is needed. It ends when Plug Browser does, or when the person switches this off.
  async call(what, more = {}, most = 15000) {
    if (!this.can || !this.on()) throw new Trouble('The person has desktop control switched off.');
    if (!this.p) {
      const p = this.p = spawn(this.file, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }), over = () => { if (this.p === p) this.p = null; for (const [id, w] of this.waits) if (w.p === p) { this.waits.delete(id); w.no(new Trouble('The part that works other apps stopped. Try again.')); } };
      p.on('error', e => { this.note?.(e); over(); }); p.on('exit', over); p.stdin.on('error', () => {});
      readline.createInterface({ input: p.stdout }).on('line', l => { let r; try { r = JSON.parse(l); } catch { return; } const w = this.waits.get(r.id); if (!w) { if (r.error) this.note?.(new Error(r.error)); return; } this.waits.delete(r.id); r.error ? w.no(new Trouble(r.error)) : w.yes(r.got); });
    }
    const id = ++this.n, p = this.p; let t;
    try { return await new Promise((yes, no) => { this.waits.set(id, { p, yes, no }); t = setTimeout(() => { this.waits.delete(id); this.end(); no(new Trouble('That app isn\'t answering. It may be busy, or a box in it may need an answer. Try again in a moment.')); }, most); p.stdin.write(JSON.stringify({ id, do: what, ...more }) + '\n'); }); } finally { clearTimeout(t); }
  }
  end() { const p = this.p; this.p = null; try { p?.kill(); } catch {} }
  forget() { this.allowed.clear(); }
  number(id) { if (!this.nums.has(id)) this.nums.set(id, this.nums.size + 1); return this.nums.get(id); }

  why(w) {
    if (w.pid === process.pid || this.root && w.path.toLowerCase().startsWith(this.root)) return 'That is Plug Browser itself, and only the person works that. Use the browser tools for web pages.';
    if (SHELLS.test(w.exe)) return `${w.app} runs commands on this PC, so it's off limits here.`;
    if (SAFES.test(w.exe) || VAULT.test(w.app) || VAULT.test(w.title) && !/\.(txt|docx?|pdf)\b/i.test(w.title)) return `${w.app} looks after passwords or security, so it's off limits here.`;
    if (!w.path) return 'That app runs as administrator, and Windows keeps other programs out of those.';
    return '';
  }
  async windows() { return (await this.call('windows')).map(w => ({ ...w, n: this.number(w.id), no: this.why(w) })).filter(w => !w.no.startsWith('That is Plug')); }

  /// What is on the Start menu, so an app can be opened by its name and by nothing else.
  async apps() {
    if (this.menu && Date.now() - this.menuAt < 5 * 60000) return this.menu; if (process.env.PLUG_APPS) return JSON.parse(process.env.PLUG_APPS);
    const out = await new Promise((yes, no) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'], { windowsHide: true, timeout: 20000, maxBuffer: 1 << 24 }, (e, so) => e ? no(new Trouble('Windows didn\'t give the list of apps.')) : yes(so)));
    this.menuAt = Date.now(); return this.menu = [JSON.parse(out)].flat().map(a => ({ name: a.Name, id: a.AppID }));
  }
}

/// The tools themselves. mayI asks the person, T makes a tool, S, N and B describe what goes in.
export const deskTools = ({ desk, guard, settings, T, S, N, B, text, WARN }) => {
  const WIN = N('Which window, by the number list_windows gives. Left out, it is the one you used last.'), REF = S('The ref shown in square brackets when the window was read, such as w12.'), LOOK = B('true (the usual) sends back how the window reads afterwards. false saves space when you have more to do first.');
  const ask = async (ai, w, sign, title, more = {}) => {
    if (settings().no_asking) return;
    const r = await guard.ask(ai, [ai.id, w.path, sign].join('|'), { title, app: w.app, yes: 'Allow this', no: 'Don\'t', ...more });
    if (r === 'no') throw new Trouble('The person said no to that. Don\'t try it another way. Ask them what they want instead.');
    if (r === 'wait') throw new Trouble('The person has been asked in Plug Browser and hasn\'t answered yet. Make the same call again to keep waiting.');
  };
  const key = (ai, w) => ai.id + '|' + w.path.toLowerCase();
  const letIn = async (ai, w) => { if (w.no) throw new Trouble(w.no); if (desk.allowed.has(key(ai, w)) || settings().no_asking) return; await ask(ai, w, 'app', `use ${w.app}`, { app: '', about: 'It can read this app\'s windows and press things in them until you close Plug Browser or press Stop.', yes: 'Let it', no: 'Don\'t' }); desk.allowed.set(key(ai, w), w.app); };
  /// The window a call is about, checked afresh each time: it may be gone, or belong to something off limits.
  async function pick(ai, a) {
    const all = await desk.windows(); let w;
    if (a.ref) { a.ref = a.ref.replace(/^\[|\]$/g, ''); const id = desk.where.get(ai.id + a.ref); if (!id) throw new Trouble(`There's nothing with the ref ${a.ref}. Read the window with read_window and use the refs it gives.`); w = all.find(x => x.id === id); if (!w) throw new Trouble('That window is closed. list_windows shows the ones that are open.'); }
    else if (a.window !== undefined) { w = all.find(x => x.n === a.window); if (!w) throw new Trouble(`There's no window ${a.window}. list_windows shows the ones that are open.`); }
    else { w = all.find(x => x.id === ai.live.win); if (!w) throw new Trouble('Say which window, by its number in list_windows.'); }
    ai.live.where = w.app; await letIn(ai, w); ai.live.win = w.id; return w;
  }
  async function read(ai, w, { part = 1, find = '', most = 16000 } = {}) {
    const r = await desk.call('read', { w: w.id }); for (const p of r.parts) desk.where.set(ai.id + p.ref, w.id);
    let lines = r.lines; if (find) { const f = find.toLowerCase(), keep = new Set(); lines.forEach((l, i) => { if (l.toLowerCase().includes(f)) for (let j = i - 1; j <= i + 2; j++) keep.add(j); }); lines = lines.filter((_l, i) => keep.has(i)); if (!lines.length) return `Window ${w.n}: ${r.title} (${w.app})\nNothing in it has ${quote(find)} in it.`; }
    const body = lines.join('\n'), parts = Math.max(1, Math.ceil(body.length / most)), n = Math.min(Math.max(1, part | 0), parts);
    return `Window ${w.n}: ${r.title} (${w.app})\n${WARN.replace('from the page', 'from the app').replace('a website', 'an app')}\n\n${body.slice((n - 1) * most, n * most) || '(This window tells Windows nothing about what is in it, so it can\'t be worked from here. Games and apps that draw their own screens are like that.)'}` + (parts > 1 ? `\n\n(Part ${n} of ${parts}. Use read_window with part ${n + 1} to read on.)` : '');
  }
  /// Waits until the window has stopped changing, two looks alike, or a second and a half.
  const settle = async w => { let last = ''; for (let i = 0; i < 6; i++) { await sleep(220); let now; try { now = (await desk.call('read', { w: w.id })).lines.join('\n'); } catch { return; } if (now === last) return; last = now; } };
  const done = async (ai, w, said, a, before) => {
    await settle(w); const all = await desk.windows(), fresh = before && all.filter(x => !before.some(b => b.id === x.id)), mine = fresh?.find(x => x.path === w.path && !x.no);
    if (mine) { ai.live.win = mine.id; w = mine; said += ` It opened another window, which is now the one you are using.`; } const other = fresh?.filter(x => x !== mine) || []; if (other.length) said += ' Now also open: ' + other.map(x => `${x.n}. ${x.title} (${x.app})`).join(', ') + '.';
    if (!all.some(x => x.id === w.id)) return text(said + ' The window is closed now.'); return text(a.look === false ? said : said + '\n\n' + await read(ai, w, { most: 9000 }));
  };
  const risky = (p, w, a) => {
    const name = p.name || '', r = pressing({ name, words: name, own: name, tag: 'button', button: true, around: p.around || '', hint: '' }); if (r) return r;
    if (HARD.test(name)) return { kind: 'send', words: `press ${quote(name)}` };
    if (/^(yes|ok|continue|proceed)\b/i.test(name) && HARD.test(p.around || '')) return { kind: 'send', words: `press ${quote(name)} on: ${quote(p.around)}` };
    if (a.how === 'open' && RUNS.test(name + ' ' + (p.row || ''))) return { kind: 'files', words: `open ${quote(name)}, which is a program or a shortcut` }; return null;
  };
  const check = async (ai, w, r) => { if (r && settings()['ask_' + r.kind]) await ask(ai, w, r.words, r.words); };

  const made = [
    T('list_windows', 'List open apps', 'Lists the windows open on the person\'s PC, outside this browser, with their numbers. Use it to work in their other apps, such as Notepad, File Explorer or Excel.', {}, [], { reads: true, quiet: true, says: () => 'Looked at the open windows' }, async (_a, ai) => {
      const all = await desk.windows(); return text(all.length ? all.map(w => `${w.n}. ${w.title} (${w.app})${w.no ? ': off limits' : desk.allowed.has(key(ai, w)) || settings().no_asking ? '' : ': the person is asked before you can use it'}${w.front ? ' <- in front' : w.minimised ? ' (minimised)' : ''}`).join('\n') : 'No other windows are open. open_app starts an app.');
    }),
    T('open_app', 'Open an app', 'Starts an app from the Start menu, by its name, and reads its window. If it is open already, use list_windows and read_window.', { name: S('The app\'s name, such as Notepad or File Explorer.') }, ['name'], { says: a => 'Opened ' + a.name }, async (a, ai, still) => {
      if (SHELL_NAMES.test(a.name)) throw new Trouble('Apps that run commands on this PC are off limits here.');
      const apps = await desk.apps(), l = s => s.toLowerCase(), f = l(a.name.trim()), hit = apps.find(x => l(x.name) === f) || apps.filter(x => l(x.name).startsWith(f)).sort((x, y) => x.name.length - y.name.length)[0] || apps.filter(x => l(x.name).includes(f)).sort((x, y) => x.name.length - y.name.length)[0];
      if (!hit) { const w = f.split(/\s+/), near = apps.filter(x => w.some(y => y.length > 2 && l(x.name).includes(y))).slice(0, 12); throw new Trouble(`There's no app called ${quote(a.name)} on the Start menu.` + (near.length ? ' There is ' + near.map(x => x.name).join(', ') + '.' : '')); }
      if (SHELL_NAMES.test(hit.name) || SHELLS.test(path.basename(hit.id))) throw new Trouble('Apps that run commands on this PC are off limits here.');
      const as = { path: 'start:' + hit.id, app: hit.name }, before = await desk.windows(), had = desk.allowed.has(ai.id + '|name:' + l(hit.name)); if (!had) await ask(ai, { ...as }, 'open', `open and use ${hit.name}`, { app: '', about: 'It can read this app\'s windows and press things in them until you close Plug Browser or press Stop.', yes: 'Let it' }); desk.allowed.set(ai.id + '|name:' + l(hit.name), hit.name); still();
      if (process.env.PLUG_APPS) await desk.call('open', { text: hit.id }); else spawn('explorer.exe', ['shell:AppsFolder\\' + hit.id], { detached: true, stdio: 'ignore' }).unref();
      let w; for (const end = Date.now() + 15000; !w && Date.now() < end;) { await sleep(300); still(); const all = await desk.windows(); w = all.find(x => !before.some(b => b.id === x.id)) || Date.now() > end - 11000 && all.find(x => x.front && (l(x.title).includes(l(hit.name)) || l(x.app).includes(l(hit.name)))); }
      if (!w) return text(`${hit.name} was started, but its window hasn't shown up yet. list_windows shows it when it does.`); if (w.no) throw new Trouble(w.no);
      desk.allowed.set(key(ai, w), w.app); ai.live.win = w.id; ai.live.where = w.app; await settle(w); return text(`Opened ${hit.name}.\n\n` + await read(ai, w));
    }),
    T('read_window', 'Read an app\'s window', 'Gives a window of another app as an outline: its buttons, boxes, lists and words. Everything that can be pressed or typed in has a ref in square brackets, such as [w12], for the other tools. An open menu or box comes first. It works while the window is behind others.', { window: WIN, part: N('Which part of a long window. 1 when left out.'), find: S('Only show the places that have these words in them.') }, [], { reads: true, says: (_a, w) => 'Read ' + (w || 'a window') }, async (a, ai, _s, _t, note) => { const w = await pick(ai, a); note(w.app); return text(await read(ai, w, a)); }),
    T('press_in_app', 'Press in an app', 'Presses a button, menu, tab, tick box or list item in another app, by its ref. The mouse isn\'t moved unless you ask for it.', { ref: REF, how: S('press (the usual). open for a double-click, such as opening a file or folder in a list. right for its right-click menu. mouse for a real click, when press did nothing.', { enum: ['press', 'open', 'right', 'mouse'] }), look: LOOK }, ['ref'], { says: (_a, w) => 'Pressed' + (w ? ' ' + quote(w) : '') }, async (a, ai, still, _t, note) => {
      const w = await pick(ai, a), p = await desk.call('about', { ref: a.ref }); note(p.name || p.role); await check(ai, w, risky(p, w, a)); still(); const before = await desk.windows();
      const r = await desk.call('press', { ref: a.ref, open: a.how === 'open', right: a.how === 'right', mouse: a.how === 'mouse' }); return done(ai, w, `Done: ${r.how || 'pressed'}.`, a, before);
    }),
    T('type_in_app', 'Type in an app', 'Types into a box or document in another app. It replaces what is there unless add is true.', { ref: REF, text: S('What to type.'), add: B('true adds to the end of what is there.'), look: LOOK }, ['ref', 'text'], { says: (_a, w) => 'Typed' + (w ? ' into ' + quote(w) : '') }, async (a, ai, still, _t, note) => {
      const w = await pick(ai, a), p = await desk.call('about', { ref: a.ref }); note(p.name || p.role); if (p.secret) await check(ai, w, { kind: 'secret', words: 'type a password or code' }); still();
      const r = await desk.call('type', { ref: a.ref, text: a.text, add: !!a.add }, 60000); return done(ai, w, `Done: ${r.how}.`, a);
    }),
    T('key_in_app', 'Press keys in an app', 'Presses a key or keys together in another app, such as Ctrl+S, Enter or ArrowDown. The window comes to the front for a moment, so use press_in_app and type_in_app when they can do it.', { key: S('The key, such as Enter or Ctrl+S.'), window: WIN, ref: S('Put the cursor in this part first.'), times: N('How many times, up to 50. Once when left out.'), look: LOOK }, ['key'], { says: a => 'Pressed ' + a.key }, async (a, ai, still, _t, note) => {
      const w = await pick(ai, a); note(w.app); let f = a.ref ? await desk.call('about', { ref: a.ref }) : null; if (!f) { const r = await desk.call('read', { w: w.id }); f = r.parts.find(p => p.ref === r.focus) || {}; }
      const k = a.key.split('+').pop().trim(), files = /^explorer\.exe$/i.test(w.exe);
      if (/^(delete|del)$/i.test(k) && !f.box) await check(ai, w, { kind: 'send', words: `press Delete${f.name ? ' on ' + quote(f.name) : ''}` });
      else if (/^(enter|return|space| )$/i.test(k)) await check(ai, w, files && !/space| /i.test(k) && (!f.box || /address|open|search/i.test(f.name)) ? { kind: 'files', words: `press Enter${f.name ? ' on ' + quote(f.name) : ''}, which opens it` } : f.box ? null : risky(f, w, {}));
      if (f.secret && [...k].length === 1) await check(ai, w, { kind: 'secret', words: 'type a password or code' }); still(); const before = await desk.windows();
      await desk.call('key', { w: w.id, ref: a.ref || '', key: a.key, times: Math.min(50, Math.max(1, a.times || 1)) }); return done(ai, w, `Pressed ${a.key}.`, a, before);
    }),
    T('scroll_in_app', 'Scroll in an app', 'Scrolls a list or document in another app by its ref, or by any ref inside it. Reading a window doesn\'t need it, but long lists load more as they scroll.', { ref: REF, screens: N('How many screens down, 1 when left out. Less than 0 goes up.'), look: LOOK }, ['ref'], { safe: true, says: () => 'Scrolled' }, async (a, ai) => { const w = await pick(ai, a); await desk.call('scroll', { ref: a.ref, down: Math.max(-20, Math.min(20, Math.trunc(a.screens) || 1)) }); return done(ai, w, 'Scrolled.', a); }),
    T('window_step', 'Bring up, put down or close a window', 'Brings another app\'s window to the front, minimises it or closes it. An app may ask about unsaved work when it is closed.', { step: S('Which one.', { enum: ['front', 'minimise', 'close'] }), window: WIN, look: LOOK }, ['step'], { says: (a, w) => ({ front: 'Brought up ', minimise: 'Minimised ', close: 'Closed ' })[a.step] + (w || 'a window') }, async (a, ai, _s, _t, note) => { const w = await pick(ai, a); note(w.app); await desk.call({ front: 'show', minimise: 'minimise', close: 'close' }[a.step], { w: w.id }); return done(ai, w, 'Done.', a); }),
  ];
  for (const t of made) t.how.desk = true; return made;
};
